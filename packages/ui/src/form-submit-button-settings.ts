import {
  createId,
  findComponentPath,
  isFormSubmissionAction,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { documentTag } from './component-path.js'
import {
  attachmentDeliveryIssue,
  defaultFormEncoding,
  fileFormEncoding,
  formEncoding,
  formMethod,
  hasNamedFileFields,
  isNativeSubmitter,
  type FormMethod,
} from './form-attachment-delivery.js'
import { formSettingsStyles } from './form-settings-styles.js'
import { uiText } from './i18n.js'
import { attribute, attributeKey } from './link-destination.js'
import { nativeFormControlLabel } from './preview-form-validation.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'

const copy = {
  title: ['送出按鈕設定', 'Submit button settings'],
  method: ['提交方式', 'Submission method'],
  encoding: ['提交編碼', 'Submission encoding'],
  url: ['提交網址', 'Submission URL'],
  useUrl: ['使用個別提交網址', 'Use a custom submission URL'],
  urlHint: ['留空會送往目前頁面。', 'Leave blank to submit to the current page.'],
  currentPage: ['目前頁面', 'Current page'],
  inherited: ['沿用表單（{value}）', 'Inherit from form ({value})'],
  get: ['GET（查詢）', 'GET (query parameters)'],
  post: ['POST（收件）', 'POST (collect responses)'],
  dialog: ['不送出資料（dialog）', 'Do not submit data (dialog)'],
  standard: ['一般表單', 'Standard form data'],
  files: ['含檔案（multipart/form-data）', 'With files (multipart/form-data)'],
  plain: ['純文字（text/plain）', 'Plain text (text/plain)'],
  skipValidation: ['按此按鈕時略過欄位驗證', 'Skip validation for this button'],
  formSkipsValidation: ['表單本身已設定略過驗證。', 'This form already skips validation.'],
  attachmentIssue: ['這個按鈕會省略附件內容。', 'This button omits file contents.'],
  fixAttachments: ['修正附件提交', 'Fix attachment submission'],
  reset: ['全部沿用表單', 'Inherit all form settings'],
  invalidAction: [
    '請輸入以 / 開頭的站內路徑或完整的 HTTP(S) 網址。',
    'Enter a site path starting with / or a full HTTP(S) URL.',
  ],
  stale: [
    '送出按鈕或表單已變更。請關閉後重新開啟。',
    'The button or form changed. Close and reopen the dialog.',
  ],
  failed: ['無法套用送出按鈕設定，請再試一次。', 'Could not apply the button settings. Try again.'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用按鈕設定', 'Apply button settings'],
} as const

type Translate = (key: keyof typeof copy) => string
const encodings = {
  [defaultFormEncoding]: 'standard',
  [fileFormEncoding]: 'files',
  'text/plain': 'plain',
} as const
const managed = (node: ComponentNode) =>
  isOpaqueComponent(node, {}) || attribute(node, 'is') !== undefined

function canHaveButtonSettings(node: ComponentNode) {
  if (managed(node)) return false
  const type = attribute(node, 'type')?.toLowerCase()
  const tag = documentTag(node) || (node.type === 'button' ? 'button' : '')
  return tag === 'button'
    ? type !== 'button' && type !== 'reset'
    : tag === 'input' && (type === 'submit' || type === 'image')
}

function readButton(engine: Engine, frame: HTMLIFrameElement, id: string) {
  const root = engine.getTree()
  const path = findComponentPath(root, id)
  const node = path.at(-1)
  const doc = frame.contentDocument
  const target = doc?.querySelector(`[data-sigil-id="${CSS.escape(id)}"]`)
  if (!node || !doc || !canHaveButtonSettings(node) || !isNativeSubmitter(target)) return
  const form = target.form!
  const formId = Element.prototype.getAttribute.call(form, 'data-sigil-id')
  const owner = formId ? findComponentPath(root, formId).at(-1) : undefined
  if (!owner || documentTag(owner) !== 'form' || managed(owner)) return
  return {
    target,
    node,
    form,
    formId,
    locked: path.some((ancestor) => ancestor.locked || managed(ancestor)),
    inheritedMethod: formMethod(attribute(owner, 'method')),
    inheritedEncoding: formEncoding(attribute(owner, 'enctype')),
    inheritedUrl: attribute(owner, 'action') ?? '',
    inheritedSkip: attribute(owner, 'novalidate') !== undefined,
    hasAttachments: hasNamedFileFields(doc, form),
  }
}

export function canEditSubmitButtonSettings(engine: Engine, frame: HTMLIFrameElement, id: string) {
  const state = readButton(engine, frame, id)
  return !!state && !state.locked
}

export function createSubmitButtonSettings(
  engine: Engine,
  node: ComponentNode,
  container: HTMLElement,
  frame: HTMLIFrameElement | undefined,
  i18n?: I18n,
) {
  if (!frame || !canHaveButtonSettings(node)) return
  const doc = container.ownerDocument
  const mount = container.closest<HTMLElement>('.sigil-app,.sigil-sdk') ?? doc.body
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn'
  button.dataset.submitButtonSettingsFor = node.id
  button.setAttribute('aria-haspopup', 'dialog')
  activatePreviewButtonOnTap(button)
  const t: Translate = (key) => {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'submit_button_settings.' + key,
      copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  let active: ReturnType<typeof openSettings> | undefined
  let disposed = false
  function availability() {
    if (disposed) return
    const state = readButton(engine, frame!, node.id)
    button.hidden = !state
    button.disabled = !state || state.locked
  }
  function refreshLocale() {
    button.textContent = t('title')
    active?.refresh()
  }
  button.addEventListener('click', () => {
    if (active || engine.getSelection() !== node.id) return
    const state = readButton(engine, frame, node.id)
    if (!state || state.locked) return
    active = openSettings(engine, frame, mount, state, t, () => (active = undefined))
  })
  const stop = engine.subscribe((event) => {
    if (event.type === 'tree' || event.type === 'patch') queueMicrotask(availability)
  })
  frame.addEventListener('load', availability)
  refreshLocale()
  availability()
  container.append(button)
  return {
    refreshLocale,
    destroy() {
      disposed = true
      stop()
      frame.removeEventListener('load', availability)
      active?.dispose()
    },
  }
}

function openSettings(
  engine: Engine,
  frame: HTMLIFrameElement,
  mount: HTMLElement,
  original: NonNullable<ReturnType<typeof readButton>>,
  t: Translate,
  onClose: () => void,
) {
  const { node } = original
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-form-settings-dialog sigil-submit-button-settings'
  const sheet = doc.createElement('style')
  sheet.textContent =
    formSettingsStyles +
    `
.sigil-form-settings-dialog .sigil-submit-button-warning {
  padding:8px; border-inline-start:3px solid var(--sigil-color-warning,#b45309);
  border-radius:6px; background:var(--sigil-color-surface-2,var(--chrome-tint,#64748b1a));
}
@media(max-width:420px) {
  .sigil-submit-button-settings .sigil-submit-reset { flex:1 0 100%; }
}
`
  const form = doc.createElement('form')
  const title = doc.createElement('h2')
  title.id = 'sigil-submit-button-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const name = doc.createElement('p')
  name.textContent =
    nativeFormControlLabel(original.target) ||
    original.target.textContent?.trim() ||
    attribute(node, 'alt') ||
    attribute(node, 'value') ||
    ''
  name.hidden = !name.textContent
  form.append(title, name)

  const captions = new Map<keyof typeof copy, Text>()
  function labeled<T extends HTMLSelectElement | HTMLInputElement>(
    parent: HTMLElement,
    key: keyof typeof copy,
    control: T,
  ) {
    const label = doc.createElement('label')
    const caption = doc.createTextNode('')
    captions.set(key, caption)
    if (control.type === 'checkbox') label.append(control, caption)
    else label.append(caption, control)
    parent.append(label)
    return control
  }
  function select(parent: HTMLElement, key: keyof typeof copy, choices: Iterable<string>) {
    const control = labeled(parent, key, doc.createElement('select'))
    for (const value of ['', ...choices]) {
      const choice = doc.createElement('option')
      choice.value = value
      control.add(choice)
    }
    return control
  }
  function checkbox(parent: HTMLElement, key: keyof typeof copy) {
    const control = doc.createElement('input')
    control.type = 'checkbox'
    return labeled(parent, key, control)
  }
  const methods = ['get', 'post', 'dialog'] as const
  const method = select(form, 'method', methods)
  const delivery = doc.createElement('section')
  const ownUrl = checkbox(delivery, 'useUrl')
  const url = labeled(delivery, 'url', doc.createElement('input'))
  const urlHint = doc.createElement('p')
  urlHint.id = title.id + '-url-hint'
  url.inputMode = 'url'
  url.autocomplete = 'off'
  url.autocapitalize = 'none'
  url.spellcheck = false
  delivery.append(urlHint)
  const encoding = select(delivery, 'encoding', Object.keys(encodings))
  form.append(delivery)
  const skip = checkbox(form, 'skipValidation')
  const skipHint = doc.createElement('p')
  skipHint.id = title.id + '-skip-hint'
  skip.setAttribute('aria-describedby', skipHint.id)
  const warning = doc.createElement('section')
  warning.className = 'sigil-submit-button-warning'
  const attachmentMessage = doc.createElement('p')
  const status = doc.createElement('p')
  status.id = title.id + '-status'
  status.setAttribute('role', 'status')
  url.setAttribute('aria-describedby', `${urlHint.id} ${status.id}`)
  const footer = doc.createElement('footer')
  function button(parent: HTMLElement, type: 'button' | 'submit' = 'button') {
    const control = doc.createElement('button')
    control.type = type
    activatePreviewButtonOnTap(control)
    parent.append(control)
    return control
  }
  warning.append(attachmentMessage)
  const fix = button(warning)
  const reset = button(footer)
  reset.className = 'sigil-submit-reset'
  const cancel = button(footer)
  const apply = button(footer, 'submit')
  form.append(skipHint, warning, status, footer)
  dialog.append(sheet, form)

  const rawMethod = attribute(node, 'formmethod')
  const rawEncoding = attribute(node, 'formenctype')
  const rawUrl = attribute(node, 'formaction')
  const initialMethod = rawMethod === undefined ? '' : formMethod(rawMethod)
  const initialEncoding = rawEncoding === undefined ? '' : formEncoding(rawEncoding)
  const initialSkip = attribute(node, 'formnovalidate') !== undefined
  method.value = initialMethod
  encoding.value = initialEncoding
  ownUrl.checked = rawUrl !== undefined
  url.value = rawUrl ?? ''
  skip.checked = initialSkip

  let current = original
  let closed = false
  let stale = false
  let failed = false
  let applying = false
  let composing = false
  function draft() {
    const changes = new Map<string, string | undefined>()
    const destination = ownUrl.checked
      ? url.value === rawUrl
        ? rawUrl
        : url.value.trim()
      : undefined
    if (method.value !== initialMethod) changes.set('formmethod', method.value || undefined)
    if (encoding.value !== initialEncoding) changes.set('formenctype', encoding.value || undefined)
    if (destination !== rawUrl) changes.set('formaction', destination)
    if (skip.checked !== initialSkip) changes.set('formnovalidate', skip.checked ? '' : undefined)
    return {
      changes,
      invalid: !!destination && destination !== rawUrl && !isFormSubmissionAction(destination),
      effectiveMethod: (method.value || current.inheritedMethod) as FormMethod,
      effectiveEncoding: encoding.value || current.inheritedEncoding,
    }
  }
  function refresh() {
    const { changes, invalid, effectiveMethod, effectiveEncoding } = draft()
    title.textContent = t('title')
    for (const [key, caption] of captions) caption.data = t(key)
    const inherited = (value: string) => t('inherited').replace('{value}', () => value)
    method.options[0]!.textContent = inherited(t(current.inheritedMethod))
    methods.forEach((value, index) => {
      method.options[index + 1]!.textContent = t(value)
    })
    encoding.options[0]!.textContent = inherited(t(encodings[current.inheritedEncoding]))
    Object.values(encodings).forEach((key, index) => {
      encoding.options[index + 1]!.textContent = t(key)
    })
    delivery.hidden = effectiveMethod === 'dialog'
    if (encoding.parentElement) encoding.parentElement.hidden = effectiveMethod !== 'post'
    if (url.parentElement) url.parentElement.hidden = !ownUrl.checked
    urlHint.hidden = !ownUrl.checked
    urlHint.textContent = t('urlHint')
    url.placeholder = current.inheritedUrl || t('currentPage')
    url.setAttribute('aria-invalid', String(!stale && invalid))
    skipHint.hidden = !current.inheritedSkip
    skipHint.textContent = current.inheritedSkip ? t('formSkipsValidation') : ''
    warning.hidden =
      !current.hasAttachments || !attachmentDeliveryIssue(effectiveMethod, effectiveEncoding, {})
    attachmentMessage.textContent = t('attachmentIssue')
    fix.textContent = t('fixAttachments')
    reset.textContent = t('reset')
    cancel.textContent = t('cancel')
    apply.textContent = t('apply')
    for (const control of [method, ownUrl, url, encoding, skip, fix]) control.disabled = stale
    reset.disabled = stale || !(method.value || ownUrl.checked || encoding.value || skip.checked)
    apply.disabled = stale || composing || invalid || !changes.size
    status.textContent = stale
      ? t('stale')
      : failed
        ? t('failed')
        : invalid
          ? t('invalidAction')
          : ''
  }
  function sync() {
    const next = readButton(engine, frame, node.id)
    if (
      !next ||
      next.locked ||
      next.node !== node ||
      next.form !== original.form ||
      next.formId !== original.formId ||
      engine.getSelection() !== node.id
    )
      stale = true
    else current = next
    refresh()
    return !stale
  }
  function close(restore: boolean) {
    if (closed) return
    closed = true
    stop()
    dialog.close()
    dialog.remove()
    onClose()
    if (restore) {
      Array.from(mount.querySelectorAll<HTMLButtonElement>('[data-submit-button-settings-for]'))
        .find(
          (trigger) =>
            trigger.dataset.submitButtonSettingsFor === node.id &&
            !trigger.closest('[hidden],[inert]'),
        )
        ?.focus({ preventScroll: true })
    }
  }
  function onEdit() {
    failed = false
    refresh()
  }
  form.addEventListener('input', onEdit)
  form.addEventListener('change', onEdit)
  form.addEventListener('compositionstart', () => {
    composing = true
    refresh()
  })
  form.addEventListener('compositionend', () => {
    composing = false
    onEdit()
  })
  cancel.addEventListener('click', () => close(true))
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing) close(true)
  })
  reset.addEventListener('click', () => {
    method.value = encoding.value = ''
    ownUrl.checked = skip.checked = false
    onEdit()
    method.focus()
  })
  fix.addEventListener('click', () => {
    if (!sync() || warning.hidden) return
    const { effectiveMethod, effectiveEncoding } = draft()
    if (effectiveMethod !== 'post') method.value = current.inheritedMethod === 'post' ? '' : 'post'
    if (effectiveEncoding !== fileFormEncoding)
      encoding.value = current.inheritedEncoding === fileFormEncoding ? '' : fileFormEncoding
    onEdit()
    encoding.focus()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (applying || !sync() || apply.disabled) return
    const { changes } = draft()
    const attributes: Record<string, string> = {}
    const removeAttributes: string[] = []
    for (const [name, value] of changes) {
      const key = attributeKey(node, name)
      if (value === undefined) removeAttributes.push(key)
      else attributes[key] = value
    }
    applying = true
    try {
      engine.update(node.id, { attributes, removeAttributes })
    } catch {
      failed = true
      refresh()
      return
    } finally {
      applying = false
    }
    close(true)
  })
  const stop = engine.subscribe((event) => {
    if (event.type === 'patch' || event.type === 'tree' || event.type === 'selection') {
      queueMicrotask(() => {
        if (!closed && !applying) sync()
      })
    }
  })
  refresh()
  mount.append(dialog)
  dialog.showModal()
  method.focus()
  return {
    refresh,
    dispose: () => {
      if (!applying) close(false)
    },
  }
}
