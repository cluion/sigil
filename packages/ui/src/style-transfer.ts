import {
  createId,
  findNode,
  getEffectiveStyle,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { findComponentPath } from './component-path.js'
import type { CommandPaletteItem } from './command-palette.js'
import { uiText } from './i18n.js'
import { appliedStylesMessage, deviceLabel } from './style-device.js'
import { openStyleTransferDialog } from './style-transfer-dialog.js'
import { openStyleBrush } from './style-brush.js'
import { createStylePresetLibrary } from './style-preset-library.js'
import { createStylePresets, type StylePreset } from './style-presets.js'
import { copyComponentStyles, styleSnapshot, type StyleSnapshot } from './style-transfer-targets.js'
import {
  styleTransferChanges,
  styleTransferGroup,
  styleTransferGroupLabels,
  type StyleTransferGroup,
} from './style-transfer-values.js'

/** @inline */
export type PrepareStyleBrush = () => void | ((returnToPanel: boolean) => void)

export interface StylePresetCommands {
  items(): CommandPaletteItem[]
  matches(id: string): boolean
  load(id: string, selectionId: string): Promise<boolean>
}

const presetCommandPrefix = 'style-preset:'

// Shared geometry also applies when the embedded SDK has no host stylesheet.
const scopeStyles = `
.sigil-style-transfer-scope[hidden],.sigil-style-transfer-groups[hidden] {display:none;}
.sigil-style-transfer-actions button[hidden] {display:none;}
.sigil-style-transfer-actions :is([data-style-transfer=batch],[data-style-transfer=brush]) {min-block-size:44px;}
.sigil-style-transfer-actions:not(:has([data-style-transfer=brush]:not([hidden]))) [data-style-transfer=batch] {grid-column:1/-1;}
.sigil-style-transfer-toggle {display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;inline-size:100%;min-block-size:32px;
  border:0;border-radius:4px;padding:4px;text-align:start;color:inherit;background:transparent;font:inherit;cursor:pointer;}
.sigil-style-transfer-count {margin-inline-start:auto;font-size:.8125rem;overflow-wrap:anywhere;}
.sigil-style-transfer-groups {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,7.25rem),1fr));column-gap:8px;}
.sigil-style-transfer-option {box-sizing:border-box;display:flex;align-items:center;gap:8px;min-block-size:32px;padding:2px 4px;
  border-radius:4px;overflow-wrap:anywhere;cursor:pointer;}
.sigil-style-transfer-option input {flex:none;inline-size:16px;block-size:16px;margin:0;}
.sigil-style-transfer-toggle:focus-visible,.sigil-style-transfer-option:has(input:focus-visible) {
  outline:2px solid var(--sigil-color-accent,currentColor);outline-offset:-2px;}
@media (max-width:640px),(pointer:coarse) {
  .sigil-style-transfer-actions button,.sigil-style-transfer-toggle,.sigil-style-transfer-option {min-block-size:44px;}
}
`

export function createStyleTransfer(
  engine: Engine,
  options: {
    i18n?: I18n
    richText?: Pick<RichTextResolver, 'supports'>
    canvasFrame?: HTMLIFrameElement
    prepareStyleBrush?: PrepareStyleBrush
    stylePresetStorageKey?: string | false
    onStylePresetsChange?(): void
  } = {},
  onApplied?: () => void,
) {
  const { i18n, richText, canvasFrame } = options
  let destroyed = false
  let snapshot: StyleSnapshot | null = null
  let expanded = false
  let disposeView: (() => void) | undefined
  let restoreFocus: string | undefined
  let announce: ((target: string, device: ResponsiveDevice, text: string) => void) | undefined
  let live:
    | {
        id: string
        device: ResponsiveDevice
        button: HTMLButtonElement
        brushButton: HTMLButtonElement
        refreshActions(): void
        load(preset: StylePreset): void
      }
    | undefined
  let dialog: { id: string; device: ResponsiveDevice; close(): void } | undefined
  let brush: { id: string; device: ResponsiveDevice; close(): void } | undefined
  let store: ReturnType<typeof createStylePresets> | undefined
  let storeOwner: Window | null | undefined
  const library = createStylePresetLibrary({
    i18n,
    getDraft() {
      if (!snapshot?.selected.size) return
      const { device, values, selected } = snapshot
      return {
        device,
        values: Object.fromEntries(
          Object.entries(values).filter(([key]) => selected.has(styleTransferGroup(key))),
        ),
      }
    },
    onUse: (preset) => live?.load(preset),
    onLoadStateChange: () => live?.refreshActions(),
  })

  function presetStore(doc: Document) {
    if (!store || storeOwner !== doc.defaultView) {
      store?.destroy()
      storeOwner = doc.defaultView
      store = createStylePresets(storeOwner, options.stylePresetStorageKey, () => {
        library.refresh()
        options.onStylePresetsChange?.()
      })
    }
    return store
  }

  function presetCommands(doc: Document): StylePresetCommands {
    return {
      items() {
        if (destroyed || !engine.getSelection()) return []
        const presets = presetStore(doc)
        const mode = presets.mode()
        if (mode !== 'persistent' && mode !== 'session') return []
        const locale =
          (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
        const fallback = /^en(?:-|$)/i.test(locale)
          ? 'Load preset “{name}” · {device}'
          : '載入預設「{name}」 · {device}'
        return presets.list().map((preset) => ({
          id: presetCommandPrefix + preset.id,
          label: describe('style.preset_palette_load', fallback, preset.name, preset.device),
          keywords: [preset.name, 'style preset', '樣式預設'],
          searchOnly: true,
        }))
      },
      matches: (id) => id.startsWith(presetCommandPrefix),
      async load(id, selectionId) {
        if (
          destroyed ||
          live?.id !== selectionId ||
          engine.getSelection() !== selectionId ||
          !id.startsWith(presetCommandPrefix)
        )
          return false
        return library.loadFromCommand(id.slice(presetCommandPrefix.length))
      },
    }
  }

  function canApply(id: string, device: ResponsiveDevice): boolean {
    return (
      !destroyed &&
      live?.id === id &&
      live.device === device &&
      engine.getSelection() === id &&
      live.button.isConnected &&
      !live.button.disabled &&
      !live.button.closest('[hidden],[inert]')
    )
  }

  function brushContext(id: string, device: ResponsiveDevice): boolean {
    return !destroyed && live?.id === id && live.device === device && engine.getSelection() === id
  }

  function detach(): void {
    restoreFocus = undefined
    library.detach()
    disposeView?.()
    disposeView = undefined
    announce = undefined
    live = undefined
    const open = dialog
    if (open)
      queueMicrotask(() => {
        if (dialog === open && !canApply(open.id, open.device)) open.close()
      })
    const painting = brush
    if (painting)
      queueMicrotask(() => {
        if (brush === painting && !brushContext(painting.id, painting.device)) painting.close()
      })
  }

  function describe(key: string, fallback: string, name: string, device: ResponsiveDevice): string {
    return uiText(i18n, key, fallback).replace(/\{(name|device)\}/g, (_, field: string) =>
      field === 'name' ? name : deviceLabel(device, i18n),
    )
  }

  function mount(container: HTMLElement, node: ComponentNode, device: ResponsiveDevice): void {
    if (destroyed) return
    if (disposeView) detach()
    const doc = container.ownerDocument
    const listeners = new AbortController()
    const { signal } = listeners
    const view = doc.createElement('div')
    view.className = 'sigil-style-transfer'
    const actions = doc.createElement('div')
    actions.className = 'sigil-style-transfer-actions'
    function action(id: string, label: string): HTMLButtonElement {
      const button = doc.createElement('button')
      button.type = 'button'
      button.className = 'sigil-btn sigil-btn--ghost'
      button.dataset.styleTransfer = id
      button.textContent = label
      actions.appendChild(button)
      return button
    }
    const copy = action('copy', uiText(i18n, 'style.copy', '複製樣式'))
    const apply = action('apply', uiText(i18n, 'style.apply', '套用樣式'))
    const batch = action('batch', uiText(i18n, 'style.apply_multiple', '套用至多個元件'))
    batch.setAttribute('aria-haspopup', 'dialog')
    const paint = action('brush', uiText(i18n, 'style.brush', '在畫布刷樣式'))
    live = {
      id: node.id,
      device,
      button: batch,
      brushButton: paint,
      refreshActions: () => refreshActions(selected()),
      load(preset) {
        const current = selected()
        if (!current) return
        snapshot = styleSnapshot(preset.name, preset.device, preset.values)
        status.textContent = ''
        refresh(current)
        ;(apply.disabled ? batch : apply).focus()
      },
    }
    const feedback = doc.createElement('div')
    feedback.className = 'sigil-style-transfer-feedback'
    feedback.setAttribute('role', 'status')
    const source = doc.createElement('p')
    source.className = 'sigil-style-transfer-source'
    source.id = `sigil-style-source-${createId()}`
    const status = doc.createElement('p')
    status.className = 'sigil-style-transfer-status'
    feedback.append(source, status)
    const style = doc.createElement('style')
    style.textContent = scopeStyles
    const scope = doc.createElement('div')
    scope.className = 'sigil-style-transfer-scope'
    const toggle = doc.createElement('button')
    toggle.type = 'button'
    toggle.className = 'sigil-style-transfer-toggle'
    toggle.dataset.styleTransfer = 'scope'
    const marker = doc.createElement('span')
    marker.setAttribute('aria-hidden', 'true')
    const caption = doc.createElement('span')
    caption.id = source.id + '-scope'
    caption.textContent = uiText(i18n, 'style.transfer_scope', '套用範圍')
    const count = doc.createElement('span')
    count.className = 'sigil-style-transfer-count'
    count.id = source.id + '-count'
    count.setAttribute('aria-live', 'polite')
    count.setAttribute('aria-atomic', 'true')
    const groups = doc.createElement('div')
    groups.className = 'sigil-style-transfer-groups'
    groups.id = source.id + '-groups'
    groups.setAttribute('role', 'group')
    groups.setAttribute('aria-labelledby', caption.id)
    toggle.setAttribute('aria-controls', groups.id)
    toggle.setAttribute('aria-labelledby', caption.id)
    toggle.setAttribute('aria-describedby', count.id)
    toggle.append(marker, caption, count)
    scope.append(toggle, groups)
    view.append(style, actions, feedback, scope)
    container.appendChild(view)
    library.mount(view, presetStore(doc))
    let displayed: StyleSnapshot | null = null
    const checkboxes = new Map<StyleTransferGroup, HTMLInputElement>()
    function renderScope() {
      scope.hidden = !snapshot
      if (!snapshot) return
      if (displayed !== snapshot) {
        groups.replaceChildren()
        checkboxes.clear()
        for (const group of snapshot.groups) {
          const label = doc.createElement('label')
          label.className = 'sigil-style-transfer-option'
          const input = doc.createElement('input')
          input.type = 'checkbox'
          input.dataset.styleGroup = group
          input.checked = snapshot.selected.has(group)
          label.append(
            input,
            uiText(i18n, 'style.transfer_group.' + group, styleTransferGroupLabels[group][0]),
          )
          checkboxes.set(group, input)
          groups.append(label)
        }
        displayed = snapshot
      }
      toggle.setAttribute('aria-expanded', String(expanded))
      marker.textContent = expanded ? '▾' : '▸'
      groups.hidden = !expanded
      const text = uiText(i18n, 'style.transfer_selected', '已選 {selected}/{total} 類')
        .replaceAll('{selected}', String(snapshot.selected.size))
        .replaceAll('{total}', String(snapshot.groups.length))
      if (count.textContent !== text) count.textContent = text
    }
    toggle.addEventListener(
      'click',
      () => {
        if (!snapshot || toggle.disabled) return
        expanded = !expanded
        renderScope()
      },
      { signal },
    )
    groups.addEventListener(
      'change',
      (event) => {
        const input = event.target as HTMLInputElement | null
        const group = input?.dataset?.styleGroup as StyleTransferGroup | undefined
        if (!snapshot || !input || input.disabled || !group || checkboxes.get(group) !== input)
          return
        if (input.checked) snapshot.selected.add(group)
        else snapshot.selected.delete(group)
        status.textContent = ''
        refresh(selected())
      },
      { signal },
    )
    function selected(): ComponentNode | null {
      return engine.getSelection() === node.id ? findNode(engine.getTree(), node.id) : null
    }
    function lockedBranch(): boolean {
      return findComponentPath(engine.getTree(), node.id).some((entry) => entry.locked)
    }
    function refreshActions(current: ComponentNode | null): void {
      const loading = library.loading
      const hasStyle = current && Object.keys(getEffectiveStyle(current, device)).length
      copy.disabled = loading || !hasStyle
      copy.title = hasStyle ? '' : uiText(i18n, 'style.no_styles', '目前裝置沒有可複製的樣式')
      apply.disabled = loading || !current || !snapshot?.selected.size || lockedBranch()
      batch.hidden = !snapshot
      batch.disabled = loading || !current || !snapshot?.selected.size
      paint.hidden = !snapshot || !canvasFrame?.closest('.sigil-canvas-host')
      paint.disabled = batch.disabled
      toggle.disabled = loading
      for (const checkbox of checkboxes.values()) checkbox.disabled = loading
    }
    function refresh(current: ComponentNode | null): void {
      renderScope()
      refreshActions(current)
      apply.setAttribute('aria-describedby', snapshot ? source.id + ' ' + count.id : source.id)
      batch.setAttribute('aria-describedby', source.id + ' ' + count.id)
      paint.setAttribute('aria-describedby', source.id + ' ' + count.id)
      const text = snapshot
        ? describe(
            snapshot.id === undefined ? 'style.loaded_preset' : 'style.copied_from',
            snapshot.id === undefined
              ? '已載入樣式預設「{name}」 · {device}'
              : '已複製「{name}」的{device}樣式',
            snapshot.name,
            snapshot.device,
          )
        : copy.title
      if (source.textContent !== text) source.textContent = text
      library.refresh()
    }
    announce = (id, targetDevice, text) => {
      if (id === node.id && targetDevice === device) status.textContent = text
    }
    copy.addEventListener(
      'click',
      () => {
        const current = selected()
        if (!current || copy.disabled) return
        const copied = copyComponentStyles(current, device, {
          i18n,
          richText,
          root: current === engine.getTree(),
        })
        if (!copied) return
        snapshot = copied
        status.textContent = ''
        refresh(current)
      },
      { signal },
    )
    function appliedToTargets(count: number): void {
      if (live?.button === batch) onApplied?.()
      announce?.(node.id, device, appliedStylesMessage(count, device, i18n))
    }
    paint.addEventListener(
      'click',
      () => {
        if (
          brush ||
          dialog ||
          !canvasFrame ||
          !snapshot?.selected.size ||
          !canApply(node.id, device) ||
          paint.hidden
        )
          return
        const finishWorkspace = options.prepareStyleBrush?.()
        function finish(count: number, returnFocus: boolean): void {
          brush = undefined
          const current = brushContext(node.id, device)
          if (count && current) appliedToTargets(count)
          finishWorkspace?.(returnFocus && current)
          const trigger = live?.brushButton
          if (
            returnFocus &&
            current &&
            trigger?.isConnected &&
            !trigger.closest('[hidden],[inert]')
          )
            trigger.focus({ preventScroll: true })
        }
        try {
          const handle = openStyleBrush({
            frame: canvasFrame,
            engine,
            device,
            i18n,
            richText,
            snapshot: { ...snapshot, selected: new Set(snapshot.selected) },
            canApply: () => brushContext(node.id, device),
            onClose: finish,
          })
          if (handle) {
            brush = { id: node.id, device, close: handle.close }
            return
          }
        } catch {
          // Restore the inspector after an unavailable canvas.
        }
        finish(0, true)
        announce?.(
          node.id,
          device,
          uiText(i18n, 'style.brush_unavailable', '目前無法在畫布刷樣式。'),
        )
      },
      { signal },
    )
    batch.addEventListener(
      'click',
      () => {
        if (dialog || !snapshot || !canApply(node.id, device)) return
        const mount =
          container.closest<HTMLElement>('.sigil-inspector-wrap,.sigil-sdk-settings') ??
          container.closest<HTMLElement>('.sigil-inspector') ??
          doc.body
        try {
          let closed = false
          const handle = openStyleTransferDialog({
            engine,
            mount,
            device,
            canvasFrame,
            trigger: batch,
            getTrigger: () => live?.button,
            i18n,
            richText,
            snapshot: { ...snapshot, selected: new Set(snapshot.selected) },
            canApply: () => canApply(node.id, device),
            onClose() {
              closed = true
              dialog = undefined
            },
            onApplied(count) {
              if (!canApply(node.id, device)) return
              appliedToTargets(count)
            },
          })
          if (!closed) dialog = { id: node.id, device, close: handle.close }
        } catch {
          status.textContent = uiText(
            i18n,
            'style.open_multiple_failed',
            '無法開啟批次套用樣式，請再試一次。',
          )
        }
      },
      { signal },
    )
    apply.addEventListener(
      'click',
      () => {
        const current = selected()
        if (apply.disabled || !snapshot?.selected.size || !current || lockedBranch()) return
        const changes = styleTransferChanges(snapshot.values, current, device, snapshot.selected)
        if (!Object.keys(changes).length) {
          status.textContent = uiText(i18n, 'style.already_matches', '樣式已相同')
          return
        }
        engine.update(current.id, {
          ...(device === 'desktop'
            ? { style: changes }
            : { responsiveStyles: { [device]: changes } }),
          appendStyleDeclarations: true,
        })
        if (destroyed) return
        onApplied?.()
        announce?.(
          current.id,
          device,
          describe(
            'style.applied_to',
            '已套用至「{name}」的{device}樣式',
            current.name?.trim() || current.type,
            device,
          ),
        )
      },
      { signal },
    )
    const unsubscribe = engine.subscribe((event) => {
      if (event.type !== 'patch' || event.patch.type !== 'update') return
      const { style, responsiveStyles, locked } = event.patch
      if (locked !== undefined || (event.patch.id === node.id && (style || responsiveStyles))) {
        status.textContent = ''
        refresh(selected())
      }
    })
    refresh(node)
    const controls = new Map<string, HTMLButtonElement | HTMLInputElement>([
      ['copy', copy],
      ['apply', apply],
      ['batch', batch],
      ['brush', paint],
    ])
    if (snapshot) controls.set('scope', toggle)
    if (expanded) for (const [group, input] of checkboxes) controls.set(group, input)
    const focused = restoreFocus && controls.get(restoreFocus)
    if (focused) {
      const next = focused.disabled
        ? [copy, apply, toggle].find((button) => !button.disabled && !button.closest('[hidden]'))
        : focused
      if (!next) view.tabIndex = -1
      ;(next ?? view).focus({ preventScroll: true })
    }
    restoreFocus = undefined
    disposeView = () => {
      const active = doc.activeElement as HTMLElement | null
      if (active && view.contains(active))
        restoreFocus = active.dataset.styleTransfer ?? active.dataset.styleGroup
      listeners.abort()
      unsubscribe()
      view.remove()
    }
  }
  return {
    mount,
    presetCommands,
    detach,
    destroy() {
      destroyed = true
      brush?.close()
      dialog?.close()
      detach()
      library.destroy()
      store?.destroy()
      snapshot = null
    },
  }
}
