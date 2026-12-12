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
import {
  createStylePresetLibrary,
  type PresetPreviewSelection,
  type PresetPreviewStatus,
} from './style-preset-library.js'
import { createStylePresets, type StylePreset } from './style-presets.js'
import {
  copyComponentStyles,
  styleSnapshot,
  writeStyleTransferChanges,
  type StyleSnapshot,
  type StyleTransferSnapshot,
} from './style-transfer-targets.js'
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
.sigil-style-transfer-scope [data-style-transfer=preview] {inline-size:100%;min-block-size:44px;margin-block-start:4px;}
.sigil-style-transfer-scope [data-style-transfer=preview][hidden] {display:none;}
.sigil-style-transfer-actions :is([data-style-transfer=batch],[data-style-transfer=brush]) {min-block-size:44px;}
.sigil-style-transfer-actions:not(:has([data-style-transfer=brush]:not([hidden]))) [data-style-transfer=batch] {grid-column:1/-1;}
.sigil-style-transfer-toggle {display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;inline-size:100%;min-block-size:32px;
  border:0;border-radius:4px;padding:4px;text-align:start;color:inherit;background:transparent;font:inherit;cursor:pointer;}
.sigil-style-transfer-count {margin-inline-start:auto;font-size:.8125rem;overflow-wrap:anywhere;}
.sigil-style-transfer-groups {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,7.25rem),1fr));column-gap:8px;}
.sigil-style-transfer-option {box-sizing:border-box;display:flex;align-items:center;gap:8px;min-block-size:32px;padding:2px 4px;
  border-radius:4px;overflow-wrap:anywhere;cursor:pointer;}
.sigil-style-transfer-option input {flex:none;inline-size:16px;block-size:16px;margin:0;}
.sigil-style-transfer-declarations {margin-block-start:6px;min-inline-size:0;}
.sigil-style-transfer-declarations > summary {display:list-item;min-block-size:44px;align-content:center;padding:3px 4px;cursor:pointer;font-size:.875rem;}
.sigil-style-transfer-declaration {display:grid;grid-template-columns:16px minmax(0,1fr);align-items:start;gap:2px 8px;
  min-block-size:44px;padding:6px 4px;border-block-start:1px solid var(--sigil-color-border,#cbd5e1);cursor:pointer;overflow-wrap:anywhere;}
.sigil-style-transfer-declaration input {inline-size:16px;block-size:16px;margin:2px 0 0;}
.sigil-style-transfer-declaration-values {grid-column:2;display:grid;gap:2px;font-size:.8125rem;color:var(--sigil-color-muted,#475569);}
.sigil-style-transfer-declaration-values code {white-space:pre-wrap;}
.sigil-style-transfer-declaration:has(input:focus-visible),.sigil-style-transfer-declarations > summary:focus-visible {
  outline:2px solid var(--sigil-color-accent,currentColor);outline-offset:-2px;}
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
  const included = new Set<string>()
  let expanded = false
  let declarationsExpanded = false
  let disposeView: (() => void) | undefined
  let restoreFocus: string | undefined
  let announce: ((target: string, device: ResponsiveDevice, text: string) => void) | undefined
  let live:
    | {
        id: string
        device: ResponsiveDevice
        button: HTMLButtonElement
        previewButton: HTMLButtonElement
        applyButton: HTMLButtonElement
        brushButton: HTMLButtonElement
        refreshActions(): void
        load(preset: StylePreset): void
        previewPresetStatus(preset: StylePreset): PresetPreviewStatus | undefined
        previewPreset(selection: PresetPreviewSelection, trigger: HTMLButtonElement): void
      }
    | undefined
  let dialog: { isCurrent(): boolean; close(): void } | undefined
  let brush: { id: string; device: ResponsiveDevice; close(): void } | undefined
  let store: ReturnType<typeof createStylePresets> | undefined
  let storeOwner: Window | null | undefined

  function setSnapshot(next: StyleSnapshot) {
    snapshot = next
    included.clear()
    for (const key of Object.keys(next.values)) included.add(key)
  }

  function selectedStyle(adjustableGroups = false): StyleSnapshot | undefined {
    if (!snapshot || !included.size) return
    const { id, name, device, values } = snapshot
    const entries = Object.entries(values)
    const selected = entries.filter(([key]) => included.has(key))
    const style = styleSnapshot(name, device, Object.fromEntries(selected), id)
    if (!adjustableGroups) return style
    return {
      ...style,
      groups: snapshot.groups,
      values: Object.fromEntries(
        entries.filter(
          ([key]) => included.has(key) || !style.selected.has(styleTransferGroup(key)),
        ),
      ),
    }
  }

  const library = createStylePresetLibrary({
    i18n,
    getDraft() {
      const selection = selectedStyle()
      if (selection) return { device: selection.device, values: selection.values }
    },
    onUse: (preset) => live?.load(preset),
    preview: canvasFrame && {
      status: (preset) => live?.previewPresetStatus(preset),
      open: (selection, trigger) => live?.previewPreset(selection, trigger),
    },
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

  function matchesSelection(id: string, device: ResponsiveDevice): boolean {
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
        if (dialog === open && !open.isCurrent()) open.close()
      })
    const painting = brush
    if (painting)
      queueMicrotask(() => {
        if (brush === painting && !matchesSelection(painting.id, painting.device)) painting.close()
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
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const english = /^en(?:-|$)/i.test(locale)
    const text = (key: string, zh: string, en: string) =>
      uiText(i18n, 'style.' + key, english ? en : zh)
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
    const inspect = action('preview', uiText(i18n, 'style.preview_one_open', '預覽套用效果'))
    inspect.setAttribute('aria-haspopup', 'dialog')
    const batch = action('batch', uiText(i18n, 'style.apply_multiple', '套用至多個元件'))
    batch.setAttribute('aria-haspopup', 'dialog')
    const paint = action('brush', uiText(i18n, 'style.brush', '在畫布刷樣式'))
    live = {
      id: node.id,
      device,
      button: batch,
      previewButton: inspect,
      applyButton: apply,
      brushButton: paint,
      refreshActions: () => refreshActions(selected()),
      load(preset) {
        const current = selected()
        if (!current) return
        setSnapshot(styleSnapshot(preset.name, preset.device, preset.values))
        status.textContent = ''
        refresh(current)
        ;(apply.disabled ? batch : apply).focus()
      },
      previewPresetStatus(preset) {
        const current = selected()
        if (!current) return
        if (lockedBranch()) return 'locked'
        const source = styleSnapshot(preset.name, preset.device, preset.values)
        return Object.keys(styleTransferChanges(source.values, current, device, source.selected))
          .length
          ? 'ready'
          : 'same'
      },
      previewPreset: (selection, trigger) => openTransfer(trigger, true, selection),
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
    const declarations = doc.createElement('details')
    declarations.className = 'sigil-style-transfer-declarations'
    declarations.open = declarationsExpanded
    const declarationSummary = doc.createElement('summary')
    declarationSummary.dataset.styleTransfer = 'declarations'
    const declarationRows = doc.createElement('div')
    declarations.append(declarationSummary, declarationRows)
    scope.append(toggle, groups, declarations, inspect)
    view.append(style, actions, feedback, scope)
    container.appendChild(view)
    library.mount(view, presetStore(doc))
    let displayed: StyleSnapshot | null = null
    let declarationsSource: StyleSnapshot | null = null
    const checkboxes = new Map<StyleTransferGroup, HTMLInputElement>()
    const groupKeys = new Map<StyleTransferGroup, string[]>()
    const properties = new Map<string, { input: HTMLInputElement; current: HTMLElement }>()

    function renderDeclarations(current: ComponentNode | null) {
      if (!snapshot || !expanded || !declarations.open) return
      if (declarationsSource !== snapshot) {
        const fragment = doc.createDocumentFragment()
        properties.clear()
        for (const [index, [key, value]] of Object.entries(snapshot.values).entries()) {
          const label = doc.createElement('label')
          label.className = 'sigil-style-transfer-declaration'
          const input = doc.createElement('input')
          input.type = 'checkbox'
          input.dataset.styleDeclaration = key
          const name = doc.createElement('code')
          name.id = `${source.id}-css-${index}`
          name.textContent = key
          const values = doc.createElement('span')
          values.className = 'sigil-style-transfer-declaration-values'
          values.id = name.id + '-values'
          const before = doc.createElement('span')
          const after = doc.createElement('span')
          const currentValue = doc.createElement('code')
          const incoming = doc.createElement('code')
          incoming.textContent = value
          before.append(text('declaration_current', '目前 ', 'Current '), currentValue)
          after.append(text('declaration_source', '來源 ', 'Source '), incoming)
          values.append(before, after)
          input.setAttribute('aria-labelledby', name.id)
          input.setAttribute('aria-describedby', values.id)
          label.append(input, name, values)
          properties.set(key, { input, current: currentValue })
          fragment.append(label)
        }
        declarationRows.replaceChildren(fragment)
        declarationsSource = snapshot
      }
      const values = current ? getEffectiveStyle(current, device) : {}
      const unset = text('declaration_unset', '未設定', 'Unset')
      for (const [key, property] of properties) {
        property.input.checked = included.has(key)
        const current = Object.hasOwn(values, key) ? values[key]! : unset
        if (property.current.textContent !== current) property.current.textContent = current
      }
    }

    function renderScope(current: ComponentNode | null) {
      scope.hidden = !snapshot
      if (!snapshot) return
      if (displayed !== snapshot) {
        groups.replaceChildren()
        checkboxes.clear()
        groupKeys.clear()
        for (const key of Object.keys(snapshot.values)) {
          const group = styleTransferGroup(key)
          const keys = groupKeys.get(group)
          if (keys) keys.push(key)
          else groupKeys.set(group, [key])
        }
        for (const group of snapshot.groups) {
          const label = doc.createElement('label')
          label.className = 'sigil-style-transfer-option'
          const input = doc.createElement('input')
          input.type = 'checkbox'
          input.dataset.styleGroup = group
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
      declarations.hidden = !expanded
      let selectedGroups = 0
      for (const [group, input] of checkboxes) {
        const keys = groupKeys.get(group)!
        const count = keys.filter((key) => included.has(key)).length
        input.checked = count === keys.length
        input.indeterminate = count > 0 && !input.checked
        if (count) selectedGroups++
      }
      const groupCount = uiText(i18n, 'style.transfer_selected', '已選 {selected}/{total} 類')
        .replaceAll('{selected}', String(selectedGroups))
        .replaceAll('{total}', String(snapshot.groups.length))
      if (count.textContent !== groupCount) count.textContent = groupCount
      declarationSummary.textContent = text(
        'transfer_declarations',
        '逐項勾選 CSS 宣告（{count}）',
        'Choose CSS declarations ({count})',
      ).replace('{count}', String(included.size))
      renderDeclarations(current)
    }
    toggle.addEventListener(
      'click',
      () => {
        if (!snapshot || toggle.disabled) return
        expanded = !expanded
        renderScope(selected())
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
        for (const key of groupKeys.get(group)!) {
          if (input.checked) included.add(key)
          else included.delete(key)
        }
        status.textContent = ''
        refresh(selected())
      },
      { signal },
    )
    declarations.addEventListener(
      'toggle',
      () => {
        declarationsExpanded = declarations.open
        renderDeclarations(selected())
        for (const { input } of properties.values()) input.disabled = library.loading
      },
      { signal },
    )
    declarationRows.addEventListener(
      'change',
      (event) => {
        const input = event.target as HTMLInputElement
        const key = input.dataset.styleDeclaration
        if (
          !key ||
          input.disabled ||
          properties.get(key)?.input !== input ||
          declarationsSource !== snapshot
        )
          return
        if (input.checked) included.add(key)
        else included.delete(key)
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
      const selection = selectedStyle()
      const hasStyle = current && Object.keys(getEffectiveStyle(current, device)).length
      copy.disabled = loading || !hasStyle
      copy.title = hasStyle ? '' : uiText(i18n, 'style.no_styles', '目前裝置沒有可複製的樣式')
      apply.disabled = loading || !current || !selection || lockedBranch()
      inspect.hidden = !snapshot || !canvasFrame
      inspect.disabled =
        apply.disabled ||
        !current ||
        !selection ||
        !Object.keys(styleTransferChanges(selection.values, current, device, selection.selected))
          .length
      batch.hidden = !snapshot
      batch.disabled = loading || !current || !selection
      paint.hidden = !snapshot || !canvasFrame?.closest('.sigil-canvas-host')
      paint.disabled = batch.disabled
      toggle.disabled = loading
      for (const checkbox of checkboxes.values()) checkbox.disabled = loading
      for (const { input } of properties.values()) input.disabled = loading
    }
    function refresh(current: ComponentNode | null): void {
      renderScope(current)
      refreshActions(current)
      apply.setAttribute('aria-describedby', snapshot ? source.id + ' ' + count.id : source.id)
      inspect.setAttribute('aria-describedby', source.id + ' ' + count.id)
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
        setSnapshot(copied)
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
        const selection = selectedStyle(true)
        if (
          brush ||
          dialog ||
          !canvasFrame ||
          !selection ||
          !canApply(node.id, device) ||
          paint.hidden
        )
          return
        const finishWorkspace = options.prepareStyleBrush?.()
        function finish(count: number, returnFocus: boolean): void {
          brush = undefined
          const current = matchesSelection(node.id, device)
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
            snapshot: selection,
            canApply: () => matchesSelection(node.id, device),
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
    function openTransfer(
      trigger: HTMLButtonElement,
      previewSelection = false,
      presetPreview?: PresetPreviewSelection,
    ) {
      const preset = presetPreview?.preset
      const selection = preset
        ? styleSnapshot(preset.name, preset.device, preset.values)
        : selectedStyle()
      const isCurrent = preset
        ? () => matchesSelection(node.id, device)
        : () => canApply(node.id, device)
      if (dialog || brush || !selection || trigger.disabled || !isCurrent()) return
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
          trigger,
          getTrigger: () => {
            if (preset) return library.previewFocusTarget()
            if (!previewSelection || !live) return live?.button
            if (!live.previewButton.disabled) return live.previewButton
            return live.applyButton.disabled ? live.button : live.applyButton
          },
          ...(previewSelection && { previewTargetId: node.id }),
          ...(presetPreview &&
            presetPreview.candidates.length > 1 && {
              presetChoices: {
                selected: presetPreview.preset.id,
                entries: presetPreview.candidates.map((candidate) => ({
                  id: candidate.id,
                  snapshot: styleSnapshot(candidate.name, candidate.device, candidate.values),
                })),
                onApplied: library.selectPreviewedPreset,
              },
            }),
          i18n,
          richText,
          snapshot: selection,
          canApply: isCurrent,
          onClose() {
            closed = true
            dialog = undefined
          },
          onApplied(count) {
            if (!isCurrent()) return
            appliedToTargets(count)
          },
        })
        if (!closed) dialog = { isCurrent, close: handle.close }
      } catch {
        status.textContent = previewSelection
          ? uiText(i18n, 'style.open_preview_failed', '無法開啟樣式預覽。')
          : uiText(i18n, 'style.open_multiple_failed', '無法開啟批次套用樣式，請再試一次。')
      }
    }
    batch.addEventListener('click', () => openTransfer(batch), { signal })
    inspect.addEventListener('click', () => openTransfer(inspect, true), { signal })
    apply.addEventListener(
      'click',
      () => {
        const current = selected()
        const selection = selectedStyle()
        if (apply.disabled || !selection || !current || lockedBranch()) return
        const changes = styleTransferChanges(selection.values, current, device, selection.selected)
        if (!Object.keys(changes).length) {
          status.textContent = uiText(i18n, 'style.already_matches', '樣式已相同')
          return
        }
        writeStyleTransferChanges(engine, current.id, device, changes)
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
    const controls = new Map<string, HTMLElement>([
      ['copy', copy],
      ['apply', apply],
      ['preview', inspect],
      ['batch', batch],
      ['brush', paint],
    ])
    if (snapshot) controls.set('scope', toggle)
    if (expanded) for (const [group, input] of checkboxes) controls.set(group, input)
    if (expanded) controls.set('declarations', declarationSummary)
    if (expanded && declarations.open)
      for (const [key, { input }] of properties) controls.set('css:' + key, input)
    const focused = restoreFocus && controls.get(restoreFocus)
    if (focused) {
      const next = focused.matches(':disabled')
        ? [copy, apply, toggle].find((button) => !button.disabled && !button.closest('[hidden]'))
        : focused
      if (!next) view.tabIndex = -1
      ;(next ?? view).focus({ preventScroll: true })
    }
    restoreFocus = undefined
    disposeView = () => {
      const active = doc.activeElement as HTMLElement | null
      if (active && view.contains(active))
        restoreFocus =
          active.dataset.styleTransfer ??
          active.dataset.styleGroup ??
          (active.dataset.styleDeclaration ? 'css:' + active.dataset.styleDeclaration : undefined)
      listeners.abort()
      unsubscribe()
      view.remove()
    }
  }
  return {
    mount,
    presetCommands,
    readCopiedStyles(): StyleTransferSnapshot | undefined {
      return selectedStyle()
    },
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
