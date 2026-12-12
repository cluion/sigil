import {
  createId,
  findComponentPath,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentContentExcerpt, isOpaqueComponent } from './component-name.js'
import { uiText } from './i18n.js'
import { attribute, attributeKey } from './link-destination.js'
import { normalizeLinkName } from './link-name-review.js'

const copy = {
  title: ['無障礙名稱', 'Accessible name'],
  custom: ['自訂連結名稱', 'Custom link name'],
  apply: ['套用名稱', 'Apply name'],
  content: ['使用連結內容', 'Use link content'],
  excerpt: ['連結內容摘要', 'Link content excerpt'],
  reference: ['名稱參照（aria-labelledby）', 'Name references (aria-labelledby)'],
  shared: ['這個名稱會套用於同一連結內的所有內容。', 'This name applies to the entire link.'],
  locked: ['此連結已鎖定。', 'This link is locked.'],
  managed: ['此連結的名稱來源由現有標記管理。', 'Existing markup manages this link’s name.'],
  hint: [
    '留空可恢復使用連結內容。自訂名稱請保留畫面上的連結文字。',
    'Leave blank to use the link content. Include the visible link text in a custom name.',
  ],
  invalid: ['請輸入有效的名稱文字。', 'Enter valid text for the name.'],
} as const

interface LinkTarget {
  node: ComponentNode
  editable?: boolean
  shared?: boolean
  imageAlt?: () => string | undefined
}

export function createLinkNameField(
  engine: Engine,
  getTarget: () => LinkTarget | undefined,
  signal: AbortSignal,
  i18n?: I18n,
  richText?: Pick<RichTextResolver, 'supports'>,
) {
  const el = document.createElement('details')
  el.className = 'sigil-link-name-field'
  const summary = document.createElement('summary')
  const body = document.createElement('div')
  const source = document.createElement('p')
  source.setAttribute('role', 'status')
  const controls = document.createElement('div')
  controls.className = 'sigil-field'
  const label = document.createElement('label')
  label.className = 'sigil-field-label'
  const row = document.createElement('div')
  row.className = 'sigil-field-row'
  const input = document.createElement('input')
  input.id = 'sigil-link-name-' + createId()
  input.className = 'sigil-input'
  input.type = 'text'
  input.enterKeyHint = 'done'
  label.htmlFor = input.id
  const apply = document.createElement('button')
  apply.className = 'sigil-btn'
  apply.type = 'button'
  const hint = document.createElement('p')
  hint.id = input.id + '-hint'
  const error = document.createElement('p')
  error.id = input.id + '-error'
  error.className = 'sigil-link-error'
  error.setAttribute('role', 'alert')
  input.setAttribute('aria-describedby', `${hint.id} ${error.id}`)
  row.append(input, apply)
  controls.append(label, row, hint, error)
  body.append(source, controls)
  el.append(summary, body)

  let targetId: string | undefined
  let saved: string | undefined
  function t(key: keyof typeof copy) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? document.documentElement.lang
    return uiText(i18n, 'link_name.field.' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  function readTarget(target: LinkTarget | null | undefined = getTarget()) {
    const root = engine.getTree()
    if (!target || attribute(target.node, 'href') === undefined) return
    const { node } = target
    const path = findComponentPath(root, node.id)
    if (path.at(-1) !== node) return
    const attributes = Object.entries(node.attributes ?? {})
    const reference = attributes
      .filter(([key]) => key.toLowerCase() === 'aria-labelledby')
      .map(([, value]) => value.trim())
      .filter(Boolean)
      .join(' ')
    const role = attribute(node, 'role')?.trim().toLowerCase()
    const locked = target.editable === false || path.some((item) => item.locked)
    const managed =
      (role && role !== 'link') ||
      path.some(
        (item) => isOpaqueComponent(item, { richText }) || attribute(item, 'is') !== undefined,
      ) ||
      attributes.filter(([key]) => key.toLowerCase() === 'aria-label').length > 1
    return { target, reference, locked, managed, editable: !locked && !managed && !reference }
  }
  function updateDraft() {
    const value = normalizeLinkName(input.value)
    const invalid = value === undefined
    error.hidden = !invalid
    error.textContent = invalid ? t('invalid') : ''
    if (invalid) input.setAttribute('aria-invalid', 'true')
    else input.removeAttribute('aria-invalid')
    apply.disabled = invalid || value === (saved ?? '') || input.disabled
  }
  function sync(target: LinkTarget | null | undefined = getTarget()) {
    el.hidden = !target || attribute(target.node, 'href') === undefined
    if (el.hidden || target?.node.id !== targetId) el.open = false
    const current = attribute(target?.node, 'aria-label')
    if (target?.node.id !== targetId || current !== saved) input.value = current ?? ''
    targetId = target?.node.id
    saved = current
    if (!el.open) return
    const state = readTarget(target)
    const excerpt =
      target && (componentContentExcerpt(target.node, { richText }) || target.imageAlt?.())
    const messages = [
      state?.reference ? `${t('reference')} · ${state.reference}` : '',
      !current && !state?.reference ? t('content') : '',
      !state?.reference && excerpt ? `${t('excerpt')} · ${excerpt}` : '',
      current && !state?.editable && !state?.reference ? current : '',
      state?.locked ? t('locked') : state?.managed ? t('managed') : '',
      target?.shared && state?.editable ? t('shared') : '',
    ].filter(Boolean)
    const message = messages.join(' · ')
    if (source.textContent !== message) source.textContent = message
    source.hidden = !message
    controls.hidden = input.disabled = !state?.editable
    updateDraft()
  }
  function save() {
    const state = readTarget()
    const value = normalizeLinkName(input.value)
    if (
      !state?.editable ||
      state.target.node.id !== targetId ||
      value === undefined ||
      apply.disabled
    )
      return
    const { node } = state.target
    if (attribute(node, 'aria-label') !== saved) {
      sync()
      return
    }
    engine.update(
      node.id,
      value
        ? { attributes: { [attributeKey(node, 'aria-label')]: value } }
        : { removeAttributes: ['aria-label'] },
    )
    sync()
    return true
  }
  el.addEventListener('toggle', () => sync(), { signal })
  input.addEventListener('input', updateDraft, { signal })
  input.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return
      event.preventDefault()
      save()
    },
    { signal },
  )
  apply.addEventListener(
    'click',
    () => {
      if (save() && el.open) summary.focus({ preventScroll: true })
    },
    { signal },
  )
  return {
    el,
    sync,
    refreshLocale() {
      summary.textContent = t('title')
      label.textContent = t('custom')
      apply.textContent = t('apply')
      hint.textContent = t('hint')
      sync()
    },
  }
}
