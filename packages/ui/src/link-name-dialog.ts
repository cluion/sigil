import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { pageDevices } from './component-path.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  fieldLabelPlacement,
  inspectControlNames,
  saveControlName,
  type ControlNameIssue,
  type ControlNameKind,
} from './link-name-review.js'
import { normalizeSearchText } from './search-excerpt.js'

export interface LinkNameReviewResume {
  rootId: string
  id: string
  query: string
  limit: number
  affectedDevice?: ResponsiveDevice
  kind?: Exclude<ControlNameKind, 'link'>
  formLabel?: 'visible'
}

export interface LinkNameDialogOptions {
  mount: HTMLElement
  engine: Engine
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  trigger?: HTMLElement
  getDevice?(): ResponsiveDevice
  onClose?(reason: 'done' | 'dismiss' | 'reveal'): void
  onReveal?(id: string, device: ResponsiveDevice): void
  onVisit?(id: string, device: ResponsiveDevice, resume: LinkNameReviewResume): void
  initialDevice?: ResponsiveDevice
  resume?: LinkNameReviewResume
}

const copy = {
  title: ['檢查連結名稱', 'Review link names'],
  close: ['關閉', 'Close'],
  scope: [
    '檢查原生連結的文字與無障礙名稱。樣式或自訂元件產生的內容請在成品中核對。',
    'Checks text and accessible names on authored links. Review CSS-generated and host-managed content on the finished page.',
  ],
  search: ['搜尋待檢查連結', 'Search links to review'],
  device: ['受影響裝置', 'Affected device'],
  allDevices: ['所有裝置', 'All devices'],
  count: ['待檢查連結（{count}）', 'Links to review ({count})'],
  empty: ['目前沒有找到缺少名稱的連結。', 'No links missing a name were found.'],
  noMatches: ['找不到符合的連結。', 'No matching links.'],
  more: ['顯示更多連結', 'Show more links'],
  untitled: ['未命名連結', 'Unnamed link'],
  noDestination: ['目前頁面', 'Current page'],
  back: ['返回清單', 'Back to list'],
  apply: ['套用名稱', 'Apply name'],
  applyNext: ['套用並繼續', 'Apply and continue'],
  reveal: ['在畫布顯示', 'Show on canvas'],
  text: ['可見連結文字', 'Visible link text'],
  'aria-label': ['無障礙名稱', 'Accessible name'],
  fieldMethod: ['標籤形式', 'Label type'],
  visibleLabel: ['可見標籤', 'Visible label'],
  insertVisibleLabel: ['新增可見標籤', 'Add visible label'],
  labelBefore: [
    '標籤會放在欄位前方，點擊標籤即可進入欄位。',
    'Adds a label before the field. Clicking it moves focus to the field.',
  ],
  labelAfter: [
    '標籤會放在欄位後方，點擊標籤即可切換欄位。',
    'Adds a label after the field. Clicking it selects the control.',
  ],
  textHint: [
    '輸入讀者會看到的連結文字，例如「查看場次」。',
    'Enter the text readers will see, such as “View the schedule”.',
  ],
  ariaHint: [
    '描述點選後的用途，供輔助技術讀取。',
    'Describe what the link does for people using assistive technology.',
  ],
  partial: [
    '這個連結已在部分裝置有名稱。請在受影響裝置核對文字或顯示設定。',
    'This link has a name on some devices. Check the text or visibility on the affected devices.',
  ],
  locked: [
    '連結或其上層已鎖定，可在畫布核對。',
    'The link or its parent is locked. Inspect it on the canvas.',
  ],
  reference: [
    '請在畫布核對這個連結的名稱參照或角色設定。',
    'Review this link’s label reference or role on the canvas.',
  ],
  stale: [
    '頁面已變更。請返回清單重新選取。',
    'The page changed. Return to the list and select the link again.',
  ],
  failed: [
    '無法套用這個名稱。請確認文字後再試。',
    'Could not apply this name. Check the text and try again.',
  ],
  applied: ['已更新連結名稱。', 'Link name updated.'],
  previousApplied: ['已更新上一筆連結名稱。', 'Previous link name updated.'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
} as const

const buttonCopy: Partial<Record<keyof typeof copy, readonly [string, string]>> = {
  title: ['檢查按鈕名稱', 'Review button names'],
  scope: [
    '檢查原生按鈕的文字與無障礙名稱。請在成品中核對外部標籤、樣式或自訂元件產生的名稱。',
    'Checks text and accessible names on authored buttons. Review external labels, CSS-generated names, and host-managed content on the finished page.',
  ],
  search: ['搜尋待檢查按鈕', 'Search buttons to review'],
  count: ['待檢查按鈕（{count}）', 'Buttons to review ({count})'],
  empty: ['目前沒有找到缺少名稱的按鈕。', 'No buttons missing a name were found.'],
  noMatches: ['找不到符合的按鈕。', 'No matching buttons.'],
  more: ['顯示更多按鈕', 'Show more buttons'],
  untitled: ['未命名按鈕', 'Unnamed button'],
  text: ['可見按鈕文字', 'Visible button text'],
  textHint: [
    '輸入按鈕上要顯示的文字，例如「送出報名」。',
    'Enter the text to display on the button, such as “Submit registration”.',
  ],
  ariaHint: [
    '輸入按鈕的用途，供輔助技術讀取，例如「開啟地圖」。',
    'Enter the button’s action for people using assistive technology, such as “Open map”.',
  ],
  partial: [
    '這個按鈕已在部分裝置有名稱。請在受影響裝置核對文字或顯示設定。',
    'This button has a name on some devices. Check the text or visibility on the affected devices.',
  ],
  locked: [
    '按鈕或其上層已鎖定，可在畫布核對。',
    'The button or its parent is locked. Inspect it on the canvas.',
  ],
  reference: [
    '請在畫布核對這個按鈕的無障礙名稱設定。',
    'Review this button’s accessible name settings on the canvas.',
  ],
  stale: [
    '頁面已變更。請返回清單重新選取。',
    'The page changed. Return to the list and select the button again.',
  ],
  applied: ['已更新按鈕名稱。', 'Button name updated.'],
  previousApplied: ['已更新上一筆按鈕名稱。', 'Previous button name updated.'],
}

const fieldCopy: Partial<Record<keyof typeof copy, readonly [string, string]>> = {
  title: ['檢查表單欄位標籤', 'Review form field labels'],
  scope: [
    '檢查原生欄位的標籤和 ARIA 名稱。請在成品中核對自訂表單和樣式產生的標籤。',
    'Checks native form fields for labels and ARIA names. Review custom forms and CSS-generated labels on the finished page.',
  ],
  search: ['搜尋待檢查欄位', 'Search form fields to review'],
  count: ['待檢查欄位（{count}）', 'Form fields to review ({count})'],
  empty: [
    '目前沒有找到缺少明確標籤的欄位。',
    'No form fields without an explicit label were found.',
  ],
  noMatches: ['找不到符合的表單欄位。', 'No matching form fields.'],
  more: ['顯示更多欄位', 'Show more fields'],
  untitled: ['未命名欄位', 'Unnamed field'],
  ariaHint: [
    '優先使用可見標籤。也可在此輸入供輔助技術讀取的名稱，例如「聯絡信箱」。',
    'Prefer a visible label. You can also enter a name for assistive technology, such as “Contact email”.',
  ],
  partial: [
    '這個欄位的標籤在部分裝置上有內容。請在受影響裝置核對。',
    'This field’s label has text on some devices. Inspect it on the affected devices.',
  ],
  locked: [
    '欄位或其上層已鎖定，可在畫布核對。',
    'The field or its parent is locked. Inspect it on the canvas.',
  ],
  reference: [
    '請在畫布核對欄位的名稱參照、HTML ID 或角色設定。',
    'Review this field’s label reference, HTML ID, or role on the canvas.',
  ],
  stale: [
    '頁面已變更。請返回清單重新選取欄位。',
    'The page changed. Return to the list and select the field again.',
  ],
  applied: ['已更新欄位名稱。', 'Form field name updated.'],
  previousApplied: ['已更新上一筆欄位名稱。', 'Previous form field name updated.'],
}

const styles = `
.sigil-link-name-dialog {box-sizing:border-box;inline-size:min(34rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  padding:0;margin:auto;overflow:auto;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:12px;
  background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#172033);font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-link-name-dialog.sigil-theme-dark {color-scheme:dark;background:var(--sigil-color-surface,#1e293b);color:var(--sigil-color-text,#f1f5f9);}
.sigil-link-name-dialog::backdrop {background:#0f172a70;}
.sigil-link-name-dialog [hidden] {display:none;}
.sigil-link-name-dialog h2,.sigil-link-name-dialog h3,.sigil-link-name-dialog p {margin:0;overflow-wrap:anywhere;}
.sigil-link-name-dialog h2 {font-size:1.125rem;}
.sigil-link-name-dialog h3 {font-size:1rem;}
.sigil-link-name-dialog header {position:sticky;inset-block-start:0;z-index:1;display:flex;gap:8px;justify-content:space-between;align-items:center;
  padding:8px 14px;background:inherit;border-block-end:1px solid var(--sigil-color-border,#94a3b8);}
.sigil-link-name-dialog :is(section,form,label) {display:grid;gap:8px;min-inline-size:0;}
.sigil-link-name-dialog section {padding:12px 14px;}
.sigil-link-name-dialog ul {padding:0;margin:0;list-style:none;display:grid;gap:6px;}
.sigil-link-name-dialog :is(button,input) {box-sizing:border-box;min-inline-size:0;min-block-size:44px;max-inline-size:100%;padding:5px 8px;color:inherit;
  font:inherit;background:transparent;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:6px;overflow-wrap:anywhere;}
.sigil-link-name-dialog header > button {flex:none;min-inline-size:44px;white-space:nowrap;}
.sigil-link-name-dialog input {inline-size:100%;font-size:16px;}
.sigil-link-name-dialog .sigil-link-name-device {position:relative;grid-template-columns:auto minmax(0,1fr);align-items:center;}
.sigil-link-name-device select {appearance:none;box-sizing:border-box;min-inline-size:0;min-block-size:44px;
  padding-block:5px;padding-inline:8px 28px;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:6px;
  color:inherit;background:var(--sigil-color-surface,#fff);font:inherit;font-size:16px;}
.sigil-theme-dark .sigil-link-name-device select {background:var(--sigil-color-surface,#1e293b);}
.sigil-link-name-device::after {content:'';position:absolute;inset-inline-end:12px;inset-block-start:50%;pointer-events:none;
  inline-size:6px;block-size:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:translateY(-75%) rotate(45deg);}
.sigil-link-name-dialog button {cursor:pointer;}
.sigil-link-name-dialog button:disabled {opacity:.55;cursor:default;}
.sigil-link-name-dialog li button {inline-size:100%;display:grid;gap:3px;text-align:start;}
.sigil-link-name-dialog small {color:var(--sigil-color-muted,#475569);}
.sigil-link-name-dialog.sigil-theme-dark small {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-link-name-dialog :is(button,input,select):focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:-2px;}
.sigil-link-name-dialog footer {display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;}
.sigil-link-name-dialog button[type=submit]:not(:disabled) {background:var(--sigil-color-accent,#4338ca);color:var(--sigil-color-on-accent,#fff);}
.sigil-link-name-dialog .sigil-link-name-continue:not(:disabled) {background:var(--sigil-color-accent-soft,#eef2ff);}
.sigil-link-name-dialog.sigil-theme-dark .sigil-link-name-continue:not(:disabled) {background:var(--sigil-color-accent-soft,#343557);}
@media (max-width:420px) {
  .sigil-link-name-dialog footer {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-link-name-dialog button[type=submit]:has(+ button[hidden]) {grid-column:1/-1;}
}
`

const pageSize = 24
const blocked = new Set<ControlNameIssue['repair']>(['locked', 'partial', 'reference'])

export function openControlNameDialog(
  opts: LinkNameDialogOptions,
  kind: ControlNameKind,
): { close(): void } {
  const { mount, engine, i18n, richText, trigger } = opts
  const doc = mount.ownerDocument
  const rowKey = `${kind}NameId`
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-link-name-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const title = doc.createElement('h2')
  title.id = `sigil-${kind}-names-${createId()}`
  title.tabIndex = -1
  dialog.setAttribute('aria-labelledby', title.id)
  const header = doc.createElement('header')
  const overview = doc.createElement('section')
  const scope = doc.createElement('p')
  const search = doc.createElement('input')
  search.type = 'search'
  const deviceField = doc.createElement('label')
  deviceField.className = 'sigil-link-name-device'
  const deviceLabel = doc.createElement('span')
  const deviceSelect = doc.createElement('select')
  const deviceOptions = (['all', ...pageDevices] as const).map((device) => {
    const option = doc.createElement('option')
    option.value = device
    deviceSelect.append(option)
    return { device, option }
  })
  deviceField.append(deviceLabel, deviceSelect)
  const summary = doc.createElement('h3')
  const list = doc.createElement('ul')
  const listStatus = doc.createElement('p')
  listStatus.setAttribute('role', 'status')
  const formSection = doc.createElement('section')
  formSection.hidden = true
  const form = doc.createElement('form')
  const link = doc.createElement('h3')
  link.id = `${title.id}-link`
  link.tabIndex = -1
  const location = doc.createElement('p')
  location.id = `${title.id}-location`
  const instructions = doc.createElement('p')
  const labelMethod = doc.createElement('label')
  labelMethod.className = 'sigil-link-name-device'
  labelMethod.hidden = true
  const labelMethodCaption = doc.createElement('span')
  const method = doc.createElement('select')
  const accessibleOption = doc.createElement('option')
  accessibleOption.value = 'accessible'
  const visibleOption = doc.createElement('option')
  visibleOption.value = 'visible'
  method.append(accessibleOption, visibleOption)
  labelMethod.append(labelMethodCaption, method)
  const field = doc.createElement('label')
  const caption = doc.createElement('span')
  const text = doc.createElement('input')
  text.type = 'text'
  text.setAttribute('aria-describedby', `${link.id} ${location.id}`)
  const formStatus = doc.createElement('p')
  formStatus.setAttribute('role', 'status')
  const footer = doc.createElement('footer')

  let root = engine.getTree()
  let issues = inspectControlNames(root, richText, kind)[kind]
  const resume = opts.resume?.rootId === root.id ? opts.resume : undefined
  method.value = resume?.formLabel ?? 'accessible'
  search.value = resume?.query ?? ''
  const initialDevice = resume ? resume.affectedDevice : opts.initialDevice
  deviceSelect.value = pageDevices.find((device) => device === initialDevice) ?? 'all'
  let current: ControlNameIssue | undefined
  let expected: ComponentNode | undefined
  let placement: ReturnType<typeof fieldLabelPlacement>
  let followingRepairs: readonly string[] = []
  let limit =
    resume && Number.isSafeInteger(resume.limit) ? Math.max(pageSize, resume.limit) : pageSize
  let applied = false
  let failed = false
  let closed = false
  let scheduled = false
  let composing = false
  let committing = false

  function t(key: keyof typeof copy) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const words =
      (kind === 'field' ? fieldCopy[key] : kind === 'button' ? buttonCopy[key] : undefined) ??
      copy[key]
    return uiText(i18n, `${kind}_name.${key}`, words[/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  function action(run?: () => void) {
    const button = doc.createElement('button')
    button.type = run ? 'button' : 'submit'
    if (run) button.addEventListener('click', run)
    return button
  }
  const close = action(() => finish('done'))
  const more = action(() => {
    const offset = list.children.length
    limit += pageSize
    renderList()
    list.children[offset]?.querySelector('button')?.focus()
  })
  const back = action(() => showList(current?.id))
  const apply = action()
  const applyNext = action(() => applyName(true))
  applyNext.className = 'sigil-link-name-continue'
  applyNext.setAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter')
  const reveal = action(showOnCanvas)
  header.append(title, close)
  overview.append(scope, search, deviceField, summary, listStatus, list, more)
  field.append(caption, text)
  footer.append(back, reveal, apply, applyNext)
  form.append(link, location, labelMethod, instructions, field, formStatus, footer)
  formSection.append(form)
  dialog.append(style, header, overview, formSection)
  mount.append(dialog)

  function available() {
    return !closed && dialog.isConnected && !mount.closest('[inert],[hidden]')
  }
  function refresh() {
    const next = engine.getTree()
    if (next === root) return
    root = next
    issues = inspectControlNames(next, richText, kind)[kind]
  }
  function describe(row: ControlNameIssue) {
    return [
      row.context,
      kind === 'link' ? row.href || t('noDestination') : undefined,
      row.devices.map((device) => t(device)).join(' / '),
    ]
      .filter(Boolean)
      .join(' · ')
  }
  function affectedDevice() {
    return pageDevices.find((device) => device === deviceSelect.value)
  }
  function queryMatches() {
    const tokens = normalizeSearchText(search.value).split(' ').filter(Boolean)
    return tokens.length
      ? issues.filter((row) => {
          const label = normalizeSearchText((row.name || t('untitled')) + ' ' + describe(row))
          return tokens.every((token) => label.includes(token))
        })
      : issues
  }
  function visibleIssues(rows = queryMatches()) {
    const device = affectedDevice()
    return device ? rows.filter((row) => row.devices.includes(device)) : rows
  }
  function renderList() {
    const found = queryMatches()
    const matches = visibleIssues(found)
    for (const { device, option } of deviceOptions) {
      const label = t(device === 'all' ? 'allDevices' : device)
      const count =
        device === 'all' ? found.length : found.filter((row) => row.devices.includes(device)).length
      option.textContent = `${label} (${count})`
    }
    summary.textContent = t('count').replace('{count}', String(matches.length))
    search.hidden = !issues.length && !search.value
    deviceField.hidden = !issues.length && !affectedDevice()
    const empty = !matches.length && t(issues.length ? 'noMatches' : 'empty')
    listStatus.textContent = [applied && t('applied'), empty].filter(Boolean).join(' ')
    listStatus.hidden = !listStatus.textContent
    more.hidden = matches.length <= limit
    const items = doc.createDocumentFragment()
    for (const row of matches.slice(0, limit)) {
      const item = doc.createElement('li')
      const button = action(() => edit(row.id))
      button.dataset[rowKey] = row.id
      const name = doc.createElement('strong')
      name.textContent = row.name || t('untitled')
      const details = doc.createElement('small')
      details.textContent = describe(row)
      button.append(name, details)
      item.append(button)
      items.append(item)
    }
    list.replaceChildren(items)
  }
  function focusRow(id?: string) {
    const buttons = [...list.querySelectorAll('button')]
    ;(buttons.find((button) => button.dataset[rowKey] === id) ?? buttons[0] ?? summary).focus()
  }
  summary.tabIndex = -1
  function showList(id?: string) {
    current = expected = undefined
    refresh()
    formSection.hidden = true
    overview.hidden = false
    if (id) {
      const position = visibleIssues().findIndex((row) => row.id === id)
      if (position >= limit) limit = Math.ceil((position + 1) / pageSize) * pageSize
    }
    renderList()
    focusRow(id)
  }
  function updateForm() {
    if (!current) return
    const stale = engine.getTree() !== expected
    const readOnly = blocked.has(current.repair)
    labelMethod.hidden = !placement
    method.disabled = stale
    const visibleLabel = !!placement && method.value === 'visible'
    field.hidden = readOnly
    text.disabled = stale
    apply.hidden = readOnly
    apply.disabled = stale || !text.value.trim()
    apply.textContent = t(visibleLabel ? 'insertVisibleLabel' : 'apply')
    applyNext.hidden = readOnly || !followingRepairs.length
    applyNext.disabled = apply.disabled
    reveal.hidden = !opts.onReveal && !opts.onVisit
    reveal.disabled = stale || (!!text.value.trim() && !readOnly)
    link.textContent = current.name || t('untitled')
    location.textContent = describe(current)
    if (current.repair === 'text' || current.repair === 'aria-label')
      caption.textContent = t(visibleLabel ? 'visibleLabel' : current.repair)
    instructions.textContent = t(
      readOnly
        ? current.repair
        : visibleLabel
          ? placement?.after
            ? 'labelAfter'
            : 'labelBefore'
          : current.repair === 'text'
            ? 'textHint'
            : 'ariaHint',
    )
    formStatus.textContent = stale
      ? t('stale')
      : failed
        ? t('failed')
        : applied
          ? t('previousApplied')
          : ''
    formStatus.hidden = !formStatus.textContent
  }
  function edit(id: string, savedPrevious = false) {
    if (!available()) return
    refresh()
    const issue = issues.find((row) => row.id === id)
    if (!issue) return showList()
    current = issue
    expected = root
    placement = kind === 'field' ? fieldLabelPlacement(root, issue) : undefined
    const matches = visibleIssues()
    const position = matches.indexOf(issue)
    followingRepairs =
      position < 0
        ? []
        : [...matches.slice(position + 1), ...matches.slice(0, position)]
            .filter((row) => !blocked.has(row.repair))
            .map((row) => row.id)
    text.value = ''
    failed = false
    applied = savedPrevious
    overview.hidden = true
    formSection.hidden = false
    updateForm()
    ;(field.hidden ? link : text).focus()
  }
  function showOnCanvas() {
    if (
      !available() ||
      !current ||
      !expected ||
      engine.getTree() !== expected ||
      composing ||
      reveal.hidden ||
      reveal.disabled
    )
      return
    const { id, devices } = current
    const scopeDevice = affectedDevice()
    const preferred = scopeDevice ?? opts.getDevice?.()
    const device = devices.find((item) => item === preferred) ?? devices[0]!
    const tree = expected
    const point: LinkNameReviewResume = {
      rootId: tree.id,
      id,
      query: search.value,
      limit,
      affectedDevice: scopeDevice,
      ...(kind !== 'link' ? { kind } : {}),
      ...(!labelMethod.hidden && method.value === 'visible' ? { formLabel: 'visible' } : {}),
    }
    finish('reveal')
    if (!mount.isConnected || mount.closest('[inert],[hidden]') || engine.getTree() !== tree) return
    if (opts.onVisit) opts.onVisit(id, device, point)
    else opts.onReveal?.(id, device)
  }
  function applyName(continueReview: boolean) {
    if (
      !available() ||
      !current ||
      !expected ||
      apply.hidden ||
      apply.disabled ||
      (continueReview && applyNext.hidden) ||
      composing ||
      committing
    )
      return
    const id = current.id
    const rootId = expected.id
    committing = true
    try {
      const label = !labelMethod.hidden && method.value === 'visible' ? 'visible' : 'accessible'
      applied = saveControlName(kind, engine, expected, id, text.value, richText, label)
    } catch {
      applied = false
    } finally {
      committing = false
    }
    if (!available()) return
    if (applied && continueReview) {
      refresh()
      if (root.id === rootId) {
        const editable = new Set(
          visibleIssues()
            .filter((row) => !blocked.has(row.repair))
            .map((row) => row.id),
        )
        const next = followingRepairs.find((id) => editable.has(id))
        if (next) return edit(next, true)
      }
    }
    if (applied) showList(id)
    else {
      failed = true
      updateForm()
    }
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    applyName(false)
  })
  text.addEventListener('input', () => {
    failed = false
    updateForm()
  })
  method.addEventListener('change', () => {
    failed = false
    updateForm()
  })
  function updateFilter() {
    if (composing) return
    limit = pageSize
    applied = false
    renderList()
  }
  search.addEventListener('input', updateFilter)
  deviceSelect.addEventListener('change', updateFilter)
  function translate() {
    title.textContent = t('title')
    scope.textContent = t('scope')
    search.setAttribute('aria-label', t('search'))
    search.placeholder = t('search')
    deviceLabel.textContent = t('device')
    labelMethodCaption.textContent = t('fieldMethod')
    accessibleOption.textContent = t('aria-label')
    visibleOption.textContent = t('visibleLabel')
    close.textContent = t('close')
    more.textContent = t('more')
    back.textContent = t('back')
    apply.textContent = t('apply')
    applyNext.textContent = t('applyNext')
    reveal.textContent = t('reveal')
    if (current) updateForm()
    else renderList()
  }
  const unsubscribe = engine.subscribe((event) => {
    if (scheduled || (event.type !== 'tree' && event.type !== 'patch')) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      if (closed || engine.getTree() === root) return
      const active = (doc.activeElement as HTMLElement | null)?.dataset[rowKey]
      refresh()
      if (current) {
        const wasEditing = form.contains(doc.activeElement) && doc.activeElement !== back
        updateForm()
        if (wasEditing) back.focus()
      } else {
        renderList()
        if (active) focusRow(active)
      }
    })
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function finish(reason: 'done' | 'dismiss' | 'reveal') {
    if (closed) return
    closed = true
    unsubscribe()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (reason !== 'reveal' && trigger?.isConnected && !trigger.closest('[inert],[hidden]'))
      trigger.focus({ preventScroll: true })
    opts.onClose?.(reason)
  }
  dialog.addEventListener('compositionstart', () => {
    composing = true
  })
  dialog.addEventListener('compositionend', (event) => {
    composing = false
    if (event.target === search) search.dispatchEvent(new Event('input'))
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing) finish('done')
  })
  dialog.addEventListener('keydown', (event) => {
    if (composing || event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
    if (event.target === deviceSelect || event.target === method) {
      if (event.key === 'Escape') event.stopPropagation()
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      finish('done')
    } else if (event.target === search && (event.key === 'ArrowDown' || event.key === 'Enter')) {
      event.preventDefault()
      if (event.key === 'Enter') list.querySelector('button')?.click()
      else list.querySelector('button')?.focus()
    } else if (
      event.target === text &&
      event.key === 'Enter' &&
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      !event.shiftKey &&
      !applyNext.hidden
    ) {
      event.preventDefault()
      event.stopPropagation()
      applyName(true)
    }
  })
  dialog.addEventListener('close', () => finish('dismiss'))
  translate()
  dialog.showModal()
  if (resume && issues.some((issue) => issue.id === resume.id)) edit(resume.id)
  else if (resume) (search.hidden ? summary : search).focus()
  else title.focus()
  return { close: () => finish('dismiss') }
}
