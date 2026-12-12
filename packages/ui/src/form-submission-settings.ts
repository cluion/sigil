import {
  createId,
  findComponentPath,
  isFormSubmissionAction,
  type ComponentNode,
  type ComponentUpdate,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { documentTag } from './component-path.js'
import {
  attachmentDeliveryIssue,
  attachmentSubmitRoutes,
  defaultFormEncoding,
  fileFormEncoding,
  formEncoding,
  formMethod,
  type FormMethod,
} from './form-attachment-delivery.js'
import { formSettingsStyles } from './form-settings-styles.js'
import type { CanvasHandle } from './canvas.js'
import { createFormFieldOrderButton } from './form-field-order.js'
import { createFormFieldsButton } from './form-fields-overview.js'
import { createSubmitButtonSettings } from './form-submit-button-settings.js'
import { uiText } from './i18n.js'
import { attribute, attributeKey } from './link-destination.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'

const copy = {
  title: ['表單提交設定', 'Form submission settings'],
  method: ['提交方式', 'Submission method'],
  previewOnly: ['僅在畫布試填', 'Canvas testing only'],
  testAvailable: ['可在畫布試填', 'Canvas testing available'],
  closeDialog: ['關閉對話框', 'Close the dialog'],
  post: ['POST（收件）', 'POST (collect responses)'],
  get: ['GET（查詢）', 'GET (query parameters)'],
  action: ['提交網址', 'Submission URL'],
  actionHint: [
    '發布後送往這個網址。畫布預覽會在本機模擬提交。',
    'Published forms submit to this URL. Canvas preview simulates the submission locally.',
  ],
  actionExample: ['例如 /registrations', 'For example, /registrations'],
  encoding: ['提交編碼', 'Submission encoding'],
  urlEncoded: ['一般表單（預設）', 'Standard form data (default)'],
  multipart: ['含檔案（multipart/form-data）', 'With files (multipart/form-data)'],
  plain: ['純文字（text/plain）', 'Plain text (text/plain)'],
  encodingHint: [
    '收附件時請選「含檔案」，並使用支援檔案上傳的接收網址。',
    'To receive attachments, choose “With files” and use a submission URL that accepts uploads.',
  ],
  attachmentRisk: [
    '附件內容需要透過 POST 與 multipart/form-data 送出。',
    'File contents require POST with multipart/form-data.',
  ],
  attachmentOverride: [
    '下列按鈕的個別設定會省略附件內容',
    'These buttons override the form settings and omit file contents',
  ],
  unnamedSubmit: ['未命名的送出按鈕', 'Unnamed submit button'],
  moreSubmit: ['另有 {count} 個按鈕', '{count} more buttons'],
  useAttachmentEncoding: ['改為含檔案的 POST', 'Use POST with files'],
  currentPage: ['目前頁面', 'Current page'],
  invalidAction: [
    '請輸入以 / 開頭的站內路徑或完整的 HTTP(S) 網址。',
    'Enter a site path starting with / or a full HTTP(S) URL.',
  ],
  overrides: [
    '部分送出按鈕有個別的提交設定。',
    'Some submit buttons have their own submission settings.',
  ],
  previewBlocked: [
    '請先移除送出按鈕上的 HTTP 提交方式，再切換成僅在畫布試填。',
    'Remove the HTTP method overrides from the submit buttons to switch to canvas testing only.',
  ],
  stale: [
    '表單設定已變更。請關閉後重新開啟。',
    'The form settings changed. Close and reopen the dialog.',
  ],
  locked: ['請先解鎖表單或它的上層。', 'Unlock the form or its parent to edit it.'],
  failed: ['無法套用提交設定，請再試一次。', 'Could not apply the submission settings. Try again.'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用提交設定', 'Apply settings'],
} as const

type Text = (key: keyof typeof copy) => string
const encodings = {
  [defaultFormEncoding]: 'urlEncoded',
  [fileFormEncoding]: 'multipart',
  'text/plain': 'plain',
} as const

function nativeTag(node: ComponentNode) {
  if (node.shortcode || node.type === 'shortcode' || node.type === 'rich-text') return ''
  return documentTag(node) || (node.type === 'button' ? 'button' : '')
}

function readSettings(engine: Engine, id: string) {
  const root = engine.getTree()
  const path = findComponentPath(root, id)
  const node = path.at(-1)
  if (!node || nativeTag(node) !== 'form') return
  const rawMethod = attribute(node, 'method')
  const action = attribute(node, 'action')
  const rawEncoding = attribute(node, 'enctype')
  return {
    root,
    node,
    rawMethod,
    action,
    method: formMethod(rawMethod),
    rawEncoding,
    encoding: formEncoding(rawEncoding),
    inDialog: path.some((ancestor) => nativeTag(ancestor) === 'dialog'),
    locked: path.some(({ locked }) => locked),
  }
}

function readOverrides(root: ComponentNode, form: ComponentNode) {
  const htmlId = attribute(form, 'id')
  let customized = false
  let httpMethod = false
  function visit(node: ComponentNode, enclosed: boolean) {
    const tag = nativeTag(node)
    if (tag === 'form') enclosed = node === form
    if (tag === 'button' || tag === 'input') {
      const owner = attribute(node, 'form')
      const belongs = owner === undefined ? enclosed : !!htmlId && owner === htmlId
      const type = attribute(node, 'type')?.toLowerCase()
      const submits =
        tag === 'button'
          ? type !== 'button' && type !== 'reset'
          : type === 'submit' || type === 'image'
      if (belongs && submits) {
        const method = attribute(node, 'formmethod')
        if (
          method !== undefined ||
          attribute(node, 'formaction') !== undefined ||
          attribute(node, 'formenctype') !== undefined
        )
          customized = true
        if (method !== undefined && method.toLowerCase() !== 'dialog') httpMethod = true
      }
    }
    for (const child of node.children ?? []) visit(child, enclosed)
  }
  visit(htmlId ? root : form, false)
  return { customized, httpMethod }
}

export function createFormSubmissionButton(
  engine: Engine,
  node: ComponentNode,
  container: HTMLElement,
  i18n?: I18n,
  canvasFrame?: HTMLIFrameElement,
  richText?: Pick<RichTextResolver, 'supports'>,
  previewForm?: CanvasHandle['previewForm'],
) {
  if (nativeTag(node) !== 'form')
    return createSubmitButtonSettings(engine, node, container, canvasFrame, i18n)
  const doc = container.ownerDocument
  const mount = container.closest<HTMLElement>('.sigil-app,.sigil-sdk') ?? doc.body
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn'
  button.dataset.formSubmissionFor = node.id
  button.setAttribute('aria-haspopup', 'dialog')
  const summary = doc.createElement('p')
  summary.id = 'sigil-form-submission-current-' + createId()
  summary.className = 'sigil-muted'
  summary.style.overflowWrap = 'anywhere'
  button.setAttribute('aria-describedby', summary.id)
  const t: Text = (key) => {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'form_submission.' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  let active: ReturnType<typeof openSettings> | undefined
  function refreshLocale() {
    button.textContent = t('title')
    refreshAvailability()
    active?.refresh()
  }
  function refreshAvailability() {
    const state = readSettings(engine, node.id)
    button.hidden = summary.hidden = !state
    button.disabled = !state || state.locked
    button.title = button.disabled ? t('locked') : ''
    summary.textContent = !state
      ? ''
      : state.method === 'dialog'
        ? t(state.inDialog ? 'closeDialog' : 'testAvailable')
        : `${state.method.toUpperCase()} · ${state.action || t('currentPage')}`
  }
  button.addEventListener('click', () => {
    if (active || engine.getSelection() !== node.id) return
    const state = readSettings(engine, node.id)
    if (!state || state.locked) return
    active = openSettings(mount, engine, state, t, () => (active = undefined), canvasFrame)
  })
  const stop = engine.subscribe((event) => {
    if (event.type === 'tree' || event.type === 'patch') refreshAvailability()
  })
  refreshLocale()
  container.append(button, summary)
  const fields =
    canvasFrame &&
    createFormFieldsButton(engine, node, container, canvasFrame, i18n, richText, previewForm)
  const order =
    canvasFrame &&
    createFormFieldOrderButton(engine, node.id, container, canvasFrame, i18n, richText)
  return {
    refreshLocale() {
      refreshLocale()
      fields?.refreshLocale()
      order?.refresh()
    },
    destroy() {
      stop()
      active?.dispose()
      fields?.destroy()
      order?.destroy()
    },
  }
}

function openSettings(
  mount: HTMLElement,
  engine: Engine,
  original: NonNullable<ReturnType<typeof readSettings>>,
  t: Text,
  onClose: () => void,
  frame?: HTMLIFrameElement,
) {
  const doc = mount.ownerDocument
  const id = original.node.id
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-form-settings-dialog'
  const sheet = doc.createElement('style')
  sheet.textContent =
    formSettingsStyles +
    `
.sigil-form-settings-dialog .sigil-submission-attachment {
  padding:10px; border-inline-start:3px solid var(--sigil-color-warning,#b45309);
  border-radius:6px; background:var(--sigil-color-surface-2,var(--chrome-tint,#64748b1a));
}
.sigil-submission-attachment ul { margin:0; padding-inline-start:1.4em; overflow-wrap:anywhere; }
`
  const title = doc.createElement('h2')
  title.id = 'sigil-form-submission-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const form = doc.createElement('form')
  const method = doc.createElement('select')
  const methodLabel = doc.createElement('label')
  const methodText = doc.createTextNode('')
  methodLabel.append(methodText, method)
  const methodOptions = (['dialog', 'post', 'get'] as const).map((value) => {
    const option = doc.createElement('option')
    option.value = value
    method.add(option)
    return option
  })
  method.value = original.method

  const destination = doc.createElement('section')
  const address = doc.createElement('input')
  address.type = 'text'
  address.inputMode = 'url'
  address.enterKeyHint = 'done'
  address.spellcheck = false
  address.autocomplete = 'off'
  address.autocapitalize = 'none'
  address.value = original.action ?? ''
  const addressLabel = doc.createElement('label')
  const addressText = doc.createTextNode('')
  addressLabel.append(addressText, address)
  const hint = doc.createElement('p')
  hint.id = title.id + '-hint'
  hint.className = 'sigil-muted'
  const encodingSection = doc.createElement('section')
  const encodingLabel = doc.createElement('label')
  const encodingText = doc.createTextNode('')
  const encoding = doc.createElement('select')
  const encodingOptions = Object.entries(encodings).map(([value, key]) => {
    const option = doc.createElement('option')
    option.value = value
    encoding.add(option)
    return { option, key }
  })
  encoding.value = original.encoding
  const encodingHint = doc.createElement('p')
  encodingHint.id = title.id + '-encoding'
  encodingHint.className = 'sigil-muted'
  encoding.setAttribute('aria-describedby', encodingHint.id)
  encodingLabel.append(encodingText, encoding)
  encodingSection.append(encodingLabel, encodingHint)
  destination.append(addressLabel, hint, encodingSection)
  const attachmentNotice = doc.createElement('section')
  attachmentNotice.className = 'sigil-submission-attachment'
  const attachmentStatus = doc.createElement('p')
  attachmentStatus.id = title.id + '-attachments'
  attachmentStatus.setAttribute('aria-live', 'polite')
  const attachmentOverrides = doc.createElement('p')
  const affectedSubmitters = doc.createElement('ul')
  const fixAttachments = doc.createElement('button')
  fixAttachments.type = 'button'
  activatePreviewButtonOnTap(fixAttachments)
  attachmentNotice.append(attachmentStatus, attachmentOverrides, affectedSubmitters, fixAttachments)
  const overrideNotice = doc.createElement('p')
  overrideNotice.className = 'sigil-muted'
  const status = doc.createElement('p')
  status.id = title.id + '-status'
  status.setAttribute('role', 'status')
  address.setAttribute('aria-describedby', `${hint.id} ${status.id}`)
  const footer = doc.createElement('footer')
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'submit'
  activatePreviewButtonOnTap(cancel)
  activatePreviewButtonOnTap(apply)
  footer.append(cancel, apply)
  form.append(title, methodLabel, destination, attachmentNotice, overrideNotice, status, footer)
  dialog.append(sheet, form)

  let overrides = readOverrides(original.root, original.node)
  const readAttachmentRoutes = () =>
    frame?.contentDocument ? attachmentSubmitRoutes(frame.contentDocument, id) : []
  let routes = readAttachmentRoutes()
  let stale = false
  let composing = false
  let applying = false
  let closed = false
  let failed = false

  function draft() {
    const mode = method.value as FormMethod
    const action = address.value.trim()
    const toNetwork = mode !== 'dialog'
    const changedDestination =
      mode !== original.method || (toNetwork && action !== (original.action ?? ''))
    const changedEncoding = mode === 'post' && encoding.value !== original.encoding
    const issue: 'invalidAction' | 'previewBlocked' | undefined =
      toNetwork && changedDestination && !isFormSubmissionAction(action)
        ? 'invalidAction'
        : !toNetwork && !original.inDialog && overrides.httpMethod
          ? 'previewBlocked'
          : undefined
    return { mode, action, toNetwork, changedDestination, changedEncoding, issue }
  }

  function refreshAttachments(mode: FormMethod) {
    const savedEncoding = mode === 'post' ? encoding.value : original.encoding
    const affected = routes.filter((route) => attachmentDeliveryIssue(mode, savedEncoding, route))
    const overridden = affected.filter((route) =>
      attachmentDeliveryIssue('post', fileFormEncoding, route),
    )
    const fixable = affected.length > overridden.length
    const show = !stale && affected.length > 0
    attachmentNotice.hidden = !show
    if (show) method.setAttribute('aria-describedby', attachmentStatus.id)
    else method.removeAttribute('aria-describedby')
    encoding.setAttribute(
      'aria-describedby',
      show ? `${encodingHint.id} ${attachmentStatus.id}` : encodingHint.id,
    )
    const message = show ? t(fixable ? 'attachmentRisk' : 'attachmentOverride') : ''
    if (attachmentStatus.textContent !== message) attachmentStatus.textContent = message
    attachmentOverrides.hidden = !fixable || !overridden.length
    affectedSubmitters.hidden = !overridden.length
    if (show && overridden.length) overrideNotice.hidden = true
    attachmentOverrides.textContent = t('attachmentOverride')
    const items = doc.createDocumentFragment()
    for (const { label } of overridden.slice(0, 4)) {
      const item = doc.createElement('li')
      item.textContent = label || t('unnamedSubmit')
      items.append(item)
    }
    if (overridden.length > 4) {
      const more = doc.createElement('li')
      more.textContent = t('moreSubmit').replace('{count}', String(overridden.length - 4))
      items.append(more)
    }
    affectedSubmitters.replaceChildren(items)
    fixAttachments.hidden = !show || mode === 'dialog' || !fixable
    fixAttachments.textContent = t('useAttachmentEncoding')
  }

  function refresh() {
    const { mode, toNetwork, changedDestination, changedEncoding, issue } = draft()
    title.textContent = t('title')
    methodText.data = t('method')
    methodOptions[0]!.textContent = t(original.inDialog ? 'closeDialog' : 'previewOnly')
    methodOptions[1]!.textContent = t('post')
    methodOptions[2]!.textContent = t('get')
    addressText.data = t('action')
    address.placeholder =
      !original.action && method.value === original.method && toNetwork
        ? t('currentPage')
        : t('actionExample')
    hint.textContent = t('actionHint')
    destination.hidden = !toNetwork
    encodingSection.hidden = mode !== 'post'
    encodingText.data = t('encoding')
    encodingHint.textContent = t('encodingHint')
    for (const { option, key } of encodingOptions) option.textContent = t(key)
    overrideNotice.hidden = !overrides.customized || issue === 'previewBlocked'
    overrideNotice.textContent = t('overrides')
    address.setAttribute('aria-invalid', String(!stale && issue === 'invalidAction'))
    method.disabled = address.disabled = encoding.disabled = stale
    cancel.textContent = t('cancel')
    apply.textContent = t('apply')
    apply.disabled = stale || composing || !(changedDestination || changedEncoding) || !!issue
    status.textContent = stale ? t('stale') : failed ? t('failed') : issue ? t(issue) : ''
    refreshAttachments(mode)
  }

  function sync() {
    const current = readSettings(engine, id)
    stale ||=
      !current ||
      current.locked ||
      engine.getSelection() !== id ||
      current.rawMethod !== original.rawMethod ||
      current.rawEncoding !== original.rawEncoding ||
      current.action !== original.action ||
      current.inDialog !== original.inDialog
    if (current && !stale) {
      overrides = readOverrides(current.root, current.node)
      routes = readAttachmentRoutes()
    }
    refresh()
  }

  function close(restoreFocus: boolean) {
    if (closed) return
    closed = true
    stop()
    dialog.close()
    dialog.remove()
    onClose()
    if (restoreFocus) {
      Array.from(mount.querySelectorAll<HTMLButtonElement>('[data-form-submission-for]'))
        .find(
          (trigger) =>
            trigger.dataset.formSubmissionFor === id && !trigger.closest('[hidden],[inert]'),
        )
        ?.focus({ preventScroll: true })
    }
  }

  function updateDraft() {
    failed = false
    refresh()
  }
  method.addEventListener('change', updateDraft)
  fixAttachments.addEventListener('click', () => {
    sync()
    if (fixAttachments.hidden) return
    method.value = 'post'
    encoding.value = fileFormEncoding
    updateDraft()
    if (draft().issue === 'invalidAction') address.focus()
    else encoding.focus()
  })
  encoding.addEventListener('change', updateDraft)
  address.addEventListener('input', updateDraft)
  address.addEventListener('compositionstart', () => {
    composing = true
    refresh()
  })
  address.addEventListener('compositionend', () => {
    composing = false
    updateDraft()
  })
  cancel.addEventListener('click', () => close(true))
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing) close(true)
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    sync()
    if (apply.disabled || applying) return
    const { mode, action, toNetwork, changedDestination, changedEncoding } = draft()
    const attributes: Record<string, string> = {}
    const removeAttributes: string[] = []
    if (changedDestination) {
      attributes.method = mode
      if (toNetwork) attributes.action = action
      else removeAttributes.push('action')
    }
    if (changedEncoding) {
      const key = attributeKey(original.node, 'enctype')
      if (encoding.value === defaultFormEncoding) removeAttributes.push(key)
      else attributes[key] = encoding.value
    }
    const patch: ComponentUpdate = { attributes, removeAttributes }
    applying = true
    try {
      engine.update(id, patch)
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
    if (
      !closed &&
      !applying &&
      (event.type === 'patch' || event.type === 'tree' || event.type === 'selection')
    )
      queueMicrotask(() => {
        if (!closed && !applying) sync()
      })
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
