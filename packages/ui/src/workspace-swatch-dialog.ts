import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { copyPlainText } from './clipboard-text.js'
import type { ColorPins } from './color-pins.js'
import { subscribeLocale, uiText } from './i18n.js'
import { createPinnedColorPalette } from './pinned-color-palette.js'
import { createSavedColorPairPanel, savedColorPairStyles } from './saved-color-pair-panel.js'
import type { ColorPair } from './saved-color-pairs.js'
import {
  canPreviewSwatchApplication,
  openSwatchApplication,
  swatchApplicationStyles,
  type SwatchApplicationOptions,
  type SwatchPair,
} from './swatch-application.js'
import { createSwatchContrastPanel, swatchContrastStyles } from './swatch-contrast-panel.js'

const captions = {
  title: ['工作區色票', 'Workspace swatches'],
  close: ['關閉', 'Close'],
  copied: ['已複製 {color}。', 'Copied {color}.'],
  manual: ['請複製已選取的色值。', 'Copy the selected color value.'],
  code: ['色值', 'Color value'],
  contrast: ['檢查配色對比', 'Check color contrast'],
  pairs: ['已儲存配色', 'Saved color pairs'],
} as const

const styles = `
.sigil-workspace-swatch-dialog {--swatch-text:var(--sigil-color-text,#172033);
  --swatch-paper:var(--sigil-color-surface,#fff);--swatch-line:var(--sigil-color-border-strong,#94a3b8);
  --swatch-accent:var(--sigil-color-focus,#4338ca);color-scheme:light;
  box-sizing:border-box;inline-size:min(36rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  overflow:hidden;padding:0;border:1px solid var(--swatch-line);border-radius:12px;
  background:var(--swatch-paper);color:var(--swatch-text);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 16px 56px #0f172a35;}
.sigil-theme-dark .sigil-workspace-swatch-dialog {--swatch-text:var(--sigil-color-text,#f1f5f9);
  --swatch-paper:var(--sigil-color-surface,#1e293b);--swatch-line:var(--sigil-color-border-strong,#64748b);
  --swatch-accent:var(--sigil-color-focus,#a5b4fc);color-scheme:dark;}
.sigil-workspace-swatch-dialog::backdrop {background:#0f172a70;}
.sigil-workspace-swatch-dialog-shell {display:flex;flex-direction:column;max-block-size:calc(100dvh - 26px);}
.sigil-workspace-swatch-dialog header {display:flex;flex:none;align-items:center;justify-content:space-between;
  gap:8px;padding:10px 14px;border-block-end:1px solid var(--swatch-line);}
.sigil-workspace-swatch-dialog h2 {margin:0;font-size:1.125rem;}
.sigil-workspace-swatch-dialog-body {padding:10px 14px 14px;min-block-size:0;overflow:auto;
  overscroll-behavior:contain;scroll-padding-block:8px;}
.sigil-workspace-swatch-manager > p {margin:0 0 8px;overflow-wrap:anywhere;}
.sigil-workspace-swatch-manager > .sigil-swatch-contrast-actions {margin-block-end:8px;}
.sigil-workspace-swatch-dialog [hidden],.sigil-workspace-swatch-dialog [role=status]:empty {display:none;}
.sigil-workspace-swatch-dialog :is(button,input,textarea,select) {box-sizing:border-box;min-block-size:44px;
  min-inline-size:0;padding:6px 9px;font:inherit;color:inherit;background:var(--swatch-paper);
  border:1px solid var(--swatch-line);border-radius:6px;}
.sigil-workspace-swatch-dialog button {cursor:pointer;}
.sigil-workspace-swatch-dialog button:disabled {opacity:.55;cursor:default;}
.sigil-workspace-swatch-dialog input {font-size:16px;}
.sigil-workspace-swatch-dialog :is(button,input,textarea,select):focus-visible {outline:2px solid var(--swatch-accent);outline-offset:1px;}
.sigil-workspace-swatch-copy {display:grid;gap:4px;min-inline-size:0;margin-block-end:8px;}
`

export function openWorkspaceSwatchDialog({
  mount,
  pins,
  i18n,
  application,
  getTrigger,
  onClose,
}: {
  mount: HTMLElement
  pins: ColorPins
  i18n?: I18n
  application?: SwatchApplicationOptions
  getTrigger(): HTMLElement
  onClose(): void
}) {
  const doc = mount.ownerDocument
  const openingElement = doc.activeElement
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-workspace-swatch-dialog'
  const style = doc.createElement('style')
  style.textContent = styles + swatchContrastStyles + swatchApplicationStyles + savedColorPairStyles
  const shell = doc.createElement('div')
  shell.className = 'sigil-workspace-swatch-dialog-shell'
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-workspace-swatch-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  header.append(title, dismiss)
  const body = doc.createElement('div')
  body.className = 'sigil-workspace-swatch-dialog-body'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const manual = doc.createElement('label')
  manual.className = 'sigil-workspace-swatch-copy'
  manual.hidden = true
  const manualCaption = doc.createElement('span')
  const code = doc.createElement('input')
  code.type = 'text'
  code.readOnly = true
  code.dir = 'ltr'
  manual.append(manualCaption, code)
  const palette = createPinnedColorPalette(dismiss, pins, { i18n, manage: true, choose: copy })
  const manager = doc.createElement('div')
  manager.className = 'sigil-workspace-swatch-manager'
  const compare = doc.createElement('button')
  compare.type = 'button'
  const browsePairs = doc.createElement('button')
  browsePairs.type = 'button'
  const tools = doc.createElement('div')
  tools.className = 'sigil-swatch-contrast-actions'
  tools.append(compare, browsePairs)
  const previewMount = doc.createElement('div')
  previewMount.hidden = true
  const contrast = createSwatchContrastPanel(
    doc,
    pins,
    i18n,
    () => showContrast(false),
    (pair) => showPairs('contrast', pair),
    application && {
      available: () => canPreviewSwatchApplication(application),
      preview: showApplication,
    },
  )
  const library = createSavedColorPairPanel(doc, pins.pairs, i18n, {
    back: leavePairs,
    load(pair) {
      library.close()
      showContrast(true)
      contrast.loadPair(pair)
    },
  })
  manager.append(tools, status, manual, palette.element)
  body.append(manager, contrast.element, previewMount, library.element)
  shell.append(header, body)
  dialog.append(style, shell)
  let closed = false
  let request = 0
  let closePreview: (() => void) | undefined
  let pairOrigin: 'manager' | 'contrast' = 'manager'

  function t(key: keyof typeof captions, color = '') {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'workspace_swatch.' + key,
      captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace('{color}', () => color)
  }

  function translate() {
    title.textContent = t('title')
    dismiss.textContent = t('close')
    manualCaption.textContent = t('code')
    compare.textContent = t('contrast')
    browsePairs.textContent = t('pairs')
    syncBrowsePairs()
    palette.refreshLocale()
    contrast.refresh()
    library.refresh()
  }

  function syncBrowsePairs() {
    browsePairs.hidden = pins.pairs.list().length === 0
  }

  function showPairs(origin: typeof pairOrigin, pair?: ColorPair) {
    clearCopy()
    pairOrigin = origin
    manager.hidden = contrast.element.hidden = true
    library.open(pair)
  }

  function leavePairs() {
    library.close()
    if (pairOrigin === 'contrast') {
      contrast.element.hidden = false
      contrast.refresh()
      contrast.focusPairs()
    } else {
      manager.hidden = false
      ;(browsePairs.hidden ? compare : browsePairs).focus()
    }
  }

  function showContrast(open: boolean) {
    clearCopy()
    manager.hidden = open
    contrast.element.hidden = !open
    if (open) {
      contrast.refresh()
      contrast.focus()
    } else compare.focus()
  }

  function leaveApplication() {
    closePreview?.()
    closePreview = undefined
    previewMount.hidden = true
    contrast.element.hidden = false
    contrast.refresh()
    contrast.focusApplication()
  }

  function showApplication(values: SwatchPair) {
    if (!application || closePreview) return
    contrast.element.hidden = true
    previewMount.hidden = false
    closePreview = openSwatchApplication(
      previewMount,
      {
        ...application,
        onApplied(colors) {
          for (const color of new Set(colors)) pins.recordRecent(color)
          close()
          application.onApplied(colors)
        },
      },
      values,
      i18n,
      leaveApplication,
    )
    if (!closePreview) {
      leaveApplication()
      contrast.reportApplicationUnavailable()
    }
  }

  function clearCopy() {
    request++
    manual.hidden = true
    status.textContent = ''
  }

  async function copy(value: string) {
    const current = ++request
    const origin = doc.activeElement
    manual.hidden = true
    status.textContent = ''
    const copied = await copyPlainText(doc, value)
    if (closed || current !== request) return
    status.textContent = copied ? t('copied', value) : t('manual')
    if (!copied) {
      code.value = value
      manual.hidden = false
      if (doc.activeElement === origin) {
        code.focus()
        code.select()
      }
    }
  }

  function close(restoreFocus = true) {
    if (closed) return
    closed = true
    stopLocale()
    stopApplication?.()
    stopPairs()
    closePreview?.()
    palette.destroy()
    contrast.destroy()
    library.destroy()
    dialog.close()
    dialog.remove()
    onClose()
    if (restoreFocus) {
      const trigger =
        openingElement instanceof HTMLElement &&
        mount.contains(openingElement) &&
        openingElement.isConnected &&
        !openingElement.matches(':disabled') &&
        !openingElement.closest('[hidden],[inert]')
          ? openingElement
          : getTrigger()
      trigger.focus({ preventScroll: true })
    }
  }

  const stopLocale = subscribeLocale(i18n, translate)
  const stopApplication = application?.engine.subscribe(contrast.updateApplication)
  const stopPairs = pins.pairs.subscribe(syncBrowsePairs)
  palette.element.addEventListener('click', clearCopy, { capture: true })
  palette.element.addEventListener('input', clearCopy)
  compare.addEventListener('click', () => showContrast(true))
  browsePairs.addEventListener('click', () => showPairs('manager'))
  dismiss.addEventListener('click', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (closePreview) leaveApplication()
    else if (!library.element.hidden) leavePairs()
    else if (contrast.element.hidden) close()
    else showContrast(false)
  })
  dialog.addEventListener('close', () => close())
  mount.append(dialog)
  translate()
  palette.setOpen(true)
  dialog.showModal()
  palette.focus()
  return close
}
