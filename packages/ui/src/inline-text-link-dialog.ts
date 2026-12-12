import {
  createId,
  type Engine,
  type I18n,
  type PageLinkCatalog,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { destination, linkKind } from './link-destination.js'
import { createPageLinkAction } from './page-link-picker.js'

import type { InlineLinkSection } from './inline-link-sections.js'
import type { createLinkRepairPreview, SectionLocation } from './link-repair-preview.js'

interface TextLinkDialogOptions {
  i18n?: I18n
  text: string
  sectionChoices?(): readonly InlineLinkSection[]
  sectionPreview?: {
    canvasFrame: HTMLIFrameElement
    engine: Engine
    getDevice(): ResponsiveDevice
  }
  linkPages?: PageLinkCatalog
  onApply(href: string, newTab: boolean, targetId?: string): boolean
  onApplied?(): void
  onCancel(): void
}

const css = `
.sigil-text-link-dialog {
  --link-paper:var(--sigil-color-surface,#fff); --link-ink:var(--sigil-color-text,#172033);
  --link-muted:var(--sigil-color-muted,#475569); --link-rule:var(--sigil-color-border-strong,#94a3b8);
  --link-accent:var(--sigil-color-accent,#4f46e5); --link-error:#b91c1c;
  box-sizing:border-box; width:min(24rem,calc(100% - 24px)); max-height:calc(100dvh - 24px);
  margin:auto; padding:20px; overflow:auto; overscroll-behavior:contain;
  border:1px solid var(--link-rule); border-radius:var(--sigil-radius-md,10px);
  background:var(--link-paper); color:var(--link-ink); box-shadow:0 16px 48px #0f172a42;
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-theme-dark .sigil-text-link-dialog {
  color-scheme:dark; --link-paper:var(--sigil-color-surface,#1e293b); --link-ink:var(--sigil-color-text,#f1f5f9);
  --link-muted:var(--sigil-color-muted,#bdcadd); --link-rule:var(--sigil-color-border-strong,#64748b);
  --link-accent:var(--sigil-color-accent,#a5b4fc); --link-error:#fca5a5;
}
.sigil-text-link-dialog::backdrop { background:#0f172a70; }
.sigil-text-link-dialog h2 { margin:0 0 12px; font-size:1.2rem; }
.sigil-text-link-dialog dl { border-inline-start:3px solid var(--link-accent); margin:0 0 16px; padding-inline-start:10px; }
.sigil-text-link-dialog dt { color:var(--link-muted); font-size:.85em; }
.sigil-text-link-dialog dd { margin:2px 0 0; max-height:5.8em; overflow:auto; overflow-wrap:anywhere; white-space:pre-wrap; }
.sigil-text-link-dialog label { display:block; font-weight:600; }
.sigil-text-link-dialog :is(input[type=text],input[type=search],select,button) { box-sizing:border-box; min-height:44px; border:1px solid var(--link-rule);
  border-radius:6px; padding:6px 12px; background:var(--link-paper); color:inherit; font:inherit; }
.sigil-text-link-dialog :is(input[type=text],input[type=search],select) { width:100%; min-width:0; margin:4px 0 0; font-size:16px; }
.sigil-text-link-dialog .sigil-section-select { position:relative; }
.sigil-text-link-dialog select { appearance:none; -webkit-appearance:none; height:44px; padding-inline-end:34px; }
.sigil-text-link-dialog .sigil-section-select::after {
  content:''; position:absolute; inset-inline-end:14px; top:calc(50% - 4px); width:7px; height:7px;
  border:solid currentColor; border-width:0 1.5px 1.5px 0; transform:rotate(45deg); pointer-events:none;
}
.sigil-text-link-dialog .sigil-link-search { margin-block-end:10px; }
.sigil-text-link-dialog [role=status] { color:var(--link-muted); font-size:.9em; }
.sigil-text-link-dialog [data-link-section-preview] { margin-block-start:8px; }
.sigil-text-link-dialog summary {
  box-sizing:border-box; min-height:44px; padding:10px 12px; border:1px solid var(--link-rule); border-radius:6px;
  color:var(--link-accent); font-weight:600; cursor:pointer;
}
.sigil-text-link-dialog .sigil-link-repair-preview-controls {
  display:flex; flex-wrap:wrap; align-items:end; gap:8px; margin-block:8px;
}
.sigil-text-link-dialog .sigil-link-repair-preview-controls label { flex:1 1 7rem; }
.sigil-text-link-dialog .sigil-link-repair-preview-controls select { appearance:auto; padding-inline-end:6px; }
.sigil-text-link-dialog .sigil-link-repair-preview-canvas:not(:empty) {
  height:clamp(140px,30dvh,250px); overflow:hidden; border:1px solid var(--link-rule); border-radius:6px;
}
.sigil-text-link-dialog .sigil-link-options { display:flex; flex-wrap:wrap; align-items:center; gap:0 12px; justify-content:space-between; }
.sigil-text-link-dialog button[data-switch-destination] { padding-inline:0; border-color:transparent; background:transparent;
  color:var(--link-accent); text-decoration:underline; text-underline-offset:3px; }
.sigil-text-link-dialog label:has(input[type=checkbox]):not([hidden]) { display:flex; align-items:center; gap:8px; min-height:44px; font-weight:400; }
.sigil-text-link-dialog input[type=checkbox] { margin:0; accent-color:var(--link-accent); }
.sigil-text-link-dialog [role=alert] { color:var(--link-error); margin:4px 0; }
.sigil-text-link-dialog [role=alert]:empty { display:none; }
.sigil-text-link-dialog input[aria-invalid=true] { border-color:var(--link-error); }
.sigil-text-link-dialog footer { display:flex; justify-content:flex-end; flex-wrap:wrap; gap:8px; margin-block-start:6px; }
.sigil-text-link-dialog button { cursor:pointer; font-weight:600; }
.sigil-text-link-dialog button[type=submit] { background:var(--link-accent); border-color:var(--link-accent); color:var(--link-paper); }
.sigil-text-link-dialog button:disabled { opacity:.55; cursor:default; }
.sigil-text-link-dialog :is(button,input,select,summary):focus-visible { outline:2px solid var(--sigil-color-focus,var(--link-accent)); outline-offset:1px; }
.sigil-text-link-dialog [hidden] { display:none; }
`

export function openTextLinkDialog(mount: HTMLElement, options: TextLinkDialogOptions) {
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-text-link-dialog'
  const style = doc.createElement('style')
  style.textContent = css
  const title = doc.createElement('h2')
  title.id = 'sigil-text-link-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const selection = doc.createElement('dl')
  const caption = doc.createElement('dt')
  const selectedText = doc.createElement('dd')
  selectedText.textContent = options.text
  selection.append(caption, selectedText)
  const form = doc.createElement('form')
  form.noValidate = true
  const address = doc.createElement('label')
  const input = doc.createElement('input')
  input.type = 'text'
  input.id = title.id + '-address'
  input.inputMode = 'url'
  input.autocomplete = 'off'
  input.autocapitalize = 'off'
  input.spellcheck = false
  input.placeholder = 'https://…'
  input.required = true
  const filterField = doc.createElement('div')
  filterField.className = 'sigil-link-search'
  filterField.hidden = true
  const filterLabel = doc.createElement('label')
  const filter = doc.createElement('input')
  filter.type = 'search'
  filter.autocomplete = 'off'
  filter.id = title.id + '-search'
  filterLabel.htmlFor = filter.id
  const count = doc.createElement('span')
  count.setAttribute('role', 'status')
  filterField.append(filterLabel, filter, count)
  const section = doc.createElement('select')
  section.id = title.id + '-section'
  filter.setAttribute('aria-controls', section.id)
  const sectionField = doc.createElement('div')
  sectionField.className = 'sigil-section-select'
  sectionField.hidden = true
  sectionField.append(section)
  const placeholder = doc.createElement('option')
  placeholder.value = ''
  section.append(placeholder)
  const previewHost = doc.createElement('details')
  previewHost.dataset.linkSectionPreview = ''
  previewHost.hidden = true
  const previewSummary = doc.createElement('summary')
  const previewStatus = doc.createElement('p')
  previewStatus.setAttribute('role', 'status')
  previewStatus.hidden = true
  previewHost.append(previewSummary, previewStatus)
  const switchDestination = doc.createElement('button')
  switchDestination.type = 'button'
  switchDestination.dataset.switchDestination = ''
  const error = doc.createElement('p')
  error.id = title.id + '-error'
  error.setAttribute('role', 'alert')
  input.setAttribute('aria-describedby', error.id)
  section.setAttribute('aria-describedby', error.id)
  const tabLabel = doc.createElement('label')
  const newTab = doc.createElement('input')
  newTab.type = 'checkbox'
  const tabCaption = doc.createElement('span')
  tabLabel.append(newTab, tabCaption)
  const footer = doc.createElement('footer')
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'submit'
  footer.append(cancel, apply)
  const controls = doc.createElement('div')
  controls.className = 'sigil-link-options'
  const events = new AbortController()
  if (options.sectionChoices) controls.append(switchDestination)
  const pagePicker =
    options.linkPages &&
    createPageLinkAction(doc, options.linkPages, options.i18n, events.signal, (href) => {
      if (closed || choosingSection) return
      input.value = href
      newTab.disabled = false
      problem = undefined
      input.removeAttribute('aria-invalid')
      translate()
      input.focus()
    })
  if (pagePicker) controls.append(pagePicker)
  controls.append(tabLabel)
  form.append(address, input, sectionField, previewHost, error, controls, footer)
  dialog.append(style, title, selection, form)
  mount.append(dialog)

  let closed = false
  let composing = false
  let choosingSection = false
  let choices: readonly InlineLinkSection[] = []
  let preview: ReturnType<typeof createLinkRepairPreview> | undefined
  let previewTarget: SectionLocation | undefined
  let previewLoading = false
  let unsubscribePreview: (() => void) | undefined
  let problem: 'address' | 'selection' | undefined
  function firstControl() {
    if (!choosingSection) return input
    return filterField.hidden ? section : filter
  }
  function fillSections() {
    const query = filter.value.trim().normalize('NFKC').toLowerCase()
    const selected = section.value
    const fragment = doc.createDocumentFragment()
    for (const choice of choices) {
      if (query) {
        const name = choice.anchor ? choice.label + ' #' + choice.anchor : choice.label
        if (!name.normalize('NFKC').toLowerCase().includes(query)) continue
      }
      const option = doc.createElement('option')
      option.value = choice.id
      option.textContent = choice.label
      fragment.append(option)
    }
    section.replaceChildren(placeholder, fragment)
    section.value = selected
    if (section.selectedIndex < 0) section.value = ''
    apply.disabled = !section.value
  }
  function updatePreviewTarget() {
    const selected =
      options.sectionPreview &&
      choosingSection &&
      choices.find((choice) => choice.id === section.value)
    const next = selected && selected.devices?.length ? selected : undefined
    previewHost.hidden = !next
    if (!next) previewHost.open = false
    if (previewTarget?.id === next?.id) return
    previewTarget = next?.devices && { mode: 'section', id: next.id, devices: next.devices }
    preview?.show(previewTarget)
    if (previewHost.open && previewTarget) preview?.expand()
  }
  function translate() {
    const t = (key: string, fallback: string) => uiText(options.i18n, key, fallback)
    const locale =
      (options.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const en = /^en(?:-|$)/i.test(locale)
    title.textContent = t('link.add', '加入連結')
    caption.textContent = t('link.selected_text', '連結文字')
    address.textContent = choosingSection
      ? t('link.section', '連到頁內區段')
      : t('link.address', '連結網址')
    address.htmlFor = choosingSection ? section.id : input.id
    filterLabel.textContent = t('link.search_sections', '搜尋區段')
    const matches = section.options.length - 1
    count.textContent = filter.value.trim()
      ? t('link.section_matches', '找到 {count} 個區段').replace('{count}', String(matches))
      : ''
    switchDestination.textContent = choosingSection
      ? t('link.enter_address', '輸入網址')
      : t('link.choose_section', '選擇頁內區段')
    placeholder.textContent = matches
      ? t('link.choose', '選擇區段…')
      : choices.length
        ? t('link.no_matching_sections', '找不到符合的區段')
        : t('link.no_sections', '此頁沒有可連結的區段')
    if (!preview)
      previewSummary.textContent = t(
        'link_repair.preview_section',
        en ? 'Preview page section' : '預覽頁內區段',
      )
    if (!previewStatus.hidden)
      previewStatus.textContent = previewLoading
        ? t(
            'link_repair.preview_loading',
            en ? 'Opening destination preview…' : '正在開啟目的地預覽…',
          )
        : t(
            'link_repair.preview_unavailable',
            en ? 'The destination preview is unavailable.' : '目前無法開啟目的地預覽。',
          )
    tabCaption.textContent = t('link.new_tab', '在新分頁開啟')
    cancel.textContent = t('move.cancel', '取消')
    apply.textContent = t('link.apply', '套用')
    error.textContent =
      problem === 'address'
        ? t('link.invalid_destination', '請輸入完整網址、站內路徑或頁內錨點。')
        : problem === 'selection'
          ? t('link.selection_unavailable', '無法在這段文字建立連結。請取消後重新選取。')
          : ''
  }
  const unsubscribe = subscribeLocale(options.i18n, () => {
    translate()
    preview?.show(previewTarget)
  })
  function destroy() {
    if (closed) return
    closed = true
    events.abort()
    unsubscribePreview?.()
    preview?.destroy()
    unsubscribe()
    if (dialog.open) dialog.close()
    dialog.remove()
  }
  function dismiss() {
    if (closed || composing) return
    destroy()
    options.onCancel()
  }
  cancel.addEventListener('click', dismiss)
  switchDestination.addEventListener('click', () => {
    if (closed || composing || !options.sectionChoices) return
    choosingSection = !choosingSection
    filterField.hidden = true
    if (choosingSection) {
      choices = options.sectionChoices()
      filterField.hidden = choices.length <= 20
      if (filterField.hidden) filter.value = ''
      fillSections()
    }
    updatePreviewTarget()
    if (filterField.hidden) filterField.remove()
    else address.before(filterField)
    input.hidden = tabLabel.hidden = choosingSection
    if (pagePicker) pagePicker.hidden = choosingSection
    sectionField.hidden = !choosingSection
    apply.disabled = choosingSection && !section.value
    problem = undefined
    input.removeAttribute('aria-invalid')
    translate()
    firstControl().focus()
  })
  filter.addEventListener('input', () => {
    fillSections()
    updatePreviewTarget()
    translate()
  })
  section.addEventListener('change', () => {
    apply.disabled = choosingSection && !section.value
    updatePreviewTarget()
  })
  previewHost.addEventListener(
    'toggle',
    async () => {
      const config = options.sectionPreview
      if (!config || !previewTarget || !previewHost.open || previewLoading || preview) return
      previewLoading = true
      previewStatus.hidden = false
      translate()
      try {
        const { createLinkRepairPreview } = await import('./link-repair-preview.js')
        previewStatus.hidden = true
        if (closed || !previewTarget || !previewHost.open) return
        preview = createLinkRepairPreview(
          config.canvasFrame,
          config.engine,
          options.i18n,
          config.getDevice,
          {
            kind: 'section',
            element: previewHost,
          },
        )
        preview.show(previewTarget)
        preview.expand()
        unsubscribePreview = config.engine.subscribe((event) => {
          if (event.type === 'patch' || event.type === 'tree') preview?.refresh()
        })
      } catch {
        previewStatus.hidden = false
      } finally {
        previewLoading = false
        if (!closed) translate()
      }
    },
    { signal: events.signal },
  )
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    dismiss()
  })
  dialog.addEventListener('close', dismiss)
  dialog.addEventListener('compositionstart', () => {
    composing = true
  })
  dialog.addEventListener('compositionend', () => {
    composing = false
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || composing || event.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (previewHost.open) {
        previewHost.open = false
        previewSummary.focus()
      } else dismiss()
    } else if ((event.key === 'Enter' || event.key === 'ArrowDown') && event.target === filter) {
      event.preventDefault()
      section.focus()
    } else if (event.key === 'Tab') {
      const first = firstControl()
      const last = apply.disabled ? cancel : apply
      if (event.shiftKey && doc.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && doc.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
  })
  input.addEventListener('input', () => {
    newTab.disabled = linkKind(input.value.trim()) !== 'url'
    if (newTab.disabled) newTab.checked = false
    if (problem === 'address') {
      problem = undefined
      input.removeAttribute('aria-invalid')
      translate()
    }
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (closed || composing) return
    const href = choosingSection ? '' : destination('url', input.value)
    if (href === undefined) {
      problem = 'address'
      translate()
      input.setAttribute('aria-invalid', 'true')
      input.focus()
      return
    }
    if (choosingSection && !section.value) {
      section.focus()
      return
    }
    const applied = choosingSection
      ? options.onApply('', false, section.value)
      : options.onApply(href, newTab.checked && linkKind(href) === 'url')
    if (!applied) {
      problem = 'selection'
      translate()
      cancel.focus()
      return
    }
    destroy()
    options.onApplied?.()
  })
  translate()
  dialog.showModal()
  input.focus({ preventScroll: true })
  return { destroy }
}
