import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import {
  pageImageAltGroup,
  reviewDecorativeImageEdits,
  type PageImageAlt,
  type PageImageAltOptions,
} from './page-image-alt.js'
import { createGalleryPhotos } from './template-gallery-photos.js'

const labels = {
  title: ['批次編輯替代文字', 'Edit image descriptions'],
  count: ['已選 {n} 張圖片', '{n} images selected'],
  search: ['搜尋所選圖片', 'Search selected images'],
  search_placeholder: ['搜尋圖片', 'Search images'],
  filter: ['圖片狀態', 'Image status'],
  all: ['全部圖片', 'All images'],
  missing: ['待補描述', 'Missing description'],
  described: ['已有描述', 'Described'],
  decorative: ['裝飾圖片', 'Decorative image'],
  mark_decorative: ['標為裝飾圖片', 'Mark as decorative'],
  pending_decorative: ['將標為裝飾', 'Will be decorative'],
  changed: ['已改寫', 'Edited'],
  other_name: ['圖片另有無障礙名稱。', 'This image also has an accessible name.'],
  name_required: [
    '請描述這張圖片所代表的連結或按鈕用途。',
    'Describe the action of the link or button this image names.',
  ],
  alt: ['替代文字', 'Alternative text'],
  restore: ['還原此欄', 'Restore this field'],
  preview_unavailable: ['預覽未就緒', 'Preview unavailable'],
  no_results: ['沒有符合的圖片。', 'No matching images.'],
  previous: ['上一批', 'Previous images'],
  next: ['下一批', 'Next images'],
  range: ['{start}–{end}／{total} 張', '{start}–{end} of {total} images'],
  pending: ['將更新 {n} 張圖片', '{n} images will change'],
  pending_one: ['將更新 1 張圖片', '1 image will change'],
  stale: [
    '文件或選取範圍已更新。草稿仍可複製。',
    'The document or selection changed. You can still copy your draft.',
  ],
  failed: [
    '目前無法套用描述。草稿已保留。',
    'Could not apply the descriptions. Your draft is still here.',
  ],
  empty: ['請填寫描述或還原原值。', 'Enter a description or restore the original.'],
  invalid: ['這筆描述無法儲存，請縮短或修改內容。', 'Shorten or revise this description.'],
  blocks_name: [
    '這張圖片仍用於命名連結或按鈕。請保留描述。',
    'Keep a description for this image so the link or button has a name.',
  ],
  named_elsewhere: [
    '圖片另有無障礙名稱，請保留目前設定或改寫描述。',
    'This image is named elsewhere. Keep its setting or edit the description.',
  ],
  apply: ['套用替代文字', 'Apply alternative text'],
  cancel: ['取消', 'Cancel'],
  discard_prompt: ['要捨棄這批替代文字草稿嗎？', 'Discard these image description drafts?'],
  keep: ['繼續編輯', 'Keep editing'],
  discard: ['捨棄並關閉', 'Discard and close'],
} as const

const css = `
.sigil-layer-alt-dialog {--alt-bg:#fff;--alt-ink:#172033;--alt-muted:#54647a;--alt-line:#cbd5e1;--alt-accent:#4338ca;--alt-on-accent:#fff;--alt-fill:#f1f5f9;--alt-error:#a61e24;--alt-padding:clamp(10px,2vw,18px);
  box-sizing:border-box;inline-size:min(45rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);overflow:auto;padding:var(--alt-padding);border:1px solid var(--alt-line);border-radius:12px;
  background:var(--alt-bg);color:var(--alt-ink);font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-layer-alt-dialog.sigil-theme-dark {color-scheme:dark;--alt-bg:#1e293b;--alt-ink:#f1f5f9;--alt-muted:#cbd5e1;--alt-line:#64748b;--alt-accent:#a5b4fc;--alt-on-accent:#101827;--alt-fill:#303a59;--alt-error:#fecaca;}
.sigil-layer-alt-dialog::backdrop {background:#0f172a80;}
.sigil-layer-alt-dialog [hidden] {display:none;}
.sigil-layer-alt-dialog :is(h2,p,ol) {margin:0;overflow-wrap:anywhere;}
.sigil-layer-alt-dialog h2 {font-size:1.25rem;}
.sigil-layer-alt-dialog form {display:flex;flex-direction:column;gap:10px;max-block-size:calc(100dvh - 26px - var(--alt-padding) - var(--alt-padding));}
.sigil-layer-alt-dialog form > :not(.sigil-layer-alt-list) {flex:none;}
.sigil-layer-alt-tools {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;}
.sigil-layer-alt-list {list-style:none;padding:0;display:grid;gap:6px;min-block-size:0;overflow:auto;overscroll-behavior:contain;}
.sigil-layer-alt-row {display:grid;grid-template-columns:68px minmax(0,1fr);align-items:start;gap:8px;padding:8px;border:1px solid var(--alt-line);border-radius:8px;}
.sigil-layer-alt-thumb {position:relative;display:grid;place-items:center;inline-size:68px;block-size:58px;overflow:hidden;border-radius:5px;background:var(--alt-fill);color:var(--alt-muted);font-size:11px;text-align:center;padding:2px;box-sizing:border-box;}
.sigil-layer-alt-thumb canvas {position:absolute;inset:0;width:100%;height:100%;object-fit:contain;}
.sigil-layer-alt-thumb[data-ready] span {visibility:hidden;}
.sigil-layer-alt-description {display:grid;gap:4px;min-inline-size:0;}
.sigil-layer-alt-identity {display:grid;}
.sigil-layer-alt-row-actions {display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;}
.sigil-layer-alt-description :is(strong,small) {overflow-wrap:anywhere;}
.sigil-layer-alt-dialog :is(small,label span,header p) {color:var(--alt-muted);}
.sigil-layer-alt-description label {display:grid;gap:3px;min-inline-size:0;}
.sigil-layer-alt-description .sigil-layer-alt-decorative {display:flex;align-items:center;min-block-size:44px;gap:7px;cursor:pointer;justify-self:start;}
.sigil-layer-alt-dialog .sigil-layer-alt-decorative input {min-block-size:0;inline-size:18px;block-size:18px;margin:0;accent-color:var(--alt-accent);}
.sigil-layer-alt-dialog :is(button,input,textarea,select) {box-sizing:border-box;min-inline-size:0;min-block-size:44px;padding:5px 8px;border:1px solid var(--alt-line);border-radius:6px;background:var(--alt-bg);color:inherit;font:inherit;}
.sigil-layer-alt-dialog :is(input,textarea,select) {font-size:16px;}
.sigil-layer-alt-dialog textarea {resize:vertical;inline-size:100%;}
.sigil-layer-alt-dialog :is(button,input,textarea,select):focus-visible {outline:2px solid var(--alt-accent);outline-offset:-2px;}
.sigil-layer-alt-dialog button:disabled {opacity:.55;}
.sigil-layer-alt-dialog [aria-invalid=true] {border-color:var(--alt-error);}
.sigil-layer-alt-dialog .sigil-layer-alt-error {color:var(--alt-error);}
.sigil-layer-alt-pages,.sigil-layer-alt-dialog footer,.sigil-layer-alt-confirm {display:flex;align-items:center;flex-wrap:wrap;gap:6px;}
.sigil-layer-alt-pages {justify-content:space-between;}
.sigil-layer-alt-dialog footer,.sigil-layer-alt-confirm {justify-content:flex-end;}
.sigil-layer-alt-confirm p {flex-basis:100%;}
.sigil-layer-alt-dialog button[type=submit] {background:var(--alt-accent);color:var(--alt-on-accent);border-color:transparent;font-weight:650;}
@media (max-width:480px) {
  .sigil-layer-alt-tools {grid-template-columns:minmax(0,1fr);}
  .sigil-layer-alt-dialog textarea {min-block-size:70px;}
}
`

interface Options {
  engine: Engine
  expectedRoot: ComponentNode
  trigger: HTMLElement
  rows: readonly PageImageAlt[]
  canvasFrame?: HTMLIFrameElement
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  acceptsImageAttribute?: PageImageAltOptions['acceptsImageAttribute']
  isCurrent(): boolean
  onClose(changed: number): void
}

const pageSize = 12
const initial = (row: PageImageAlt) => row.alt ?? ''
const fold = (value: string) => value.normalize('NFKC').toLowerCase()
type Draft = { description: string; decorative: boolean }
type EditError = 'invalid' | 'blocks_name' | 'named_elsewhere'

export function openLayerImageAltDialog(opts: Options): () => void {
  const { engine, trigger, rows, expectedRoot, i18n } = opts
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-alt-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const events = new AbortController()
  const { signal } = events
  const sheet = doc.createElement('style')
  sheet.textContent = css
  const form = doc.createElement('form')
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-alt-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const count = doc.createElement('p')
  header.append(title, count)
  const tools = doc.createElement('div')
  tools.className = 'sigil-layer-alt-tools'
  const search = doc.createElement('input')
  search.type = 'search'
  const filter = doc.createElement('select')
  for (const value of ['all', 'missing'] as const) {
    const option = doc.createElement('option')
    option.value = value
    filter.append(option)
  }
  tools.append(search, filter)
  const list = doc.createElement('ol')
  list.className = 'sigil-layer-alt-list'
  list.setAttribute('role', 'list')
  const empty = doc.createElement('p')
  const pageControls = doc.createElement('div')
  pageControls.className = 'sigil-layer-alt-pages'
  const range = doc.createElement('span')
  range.setAttribute('aria-live', 'polite')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const footer = doc.createElement('footer')
  const confirm = doc.createElement('div')
  confirm.className = 'sigil-layer-alt-confirm'
  confirm.hidden = true
  const prompt = doc.createElement('p')
  confirm.append(prompt)
  function button(parent: HTMLElement, handler?: () => void) {
    const el = doc.createElement('button')
    el.type = handler ? 'button' : 'submit'
    if (handler) el.addEventListener('click', handler, { signal })
    parent.append(el)
    return el
  }
  const previous = button(pageControls, () => {
    page--
    renderRows()
    if (previous.disabled) next.focus({ preventScroll: true })
  })
  pageControls.append(range)
  const next = button(pageControls, () => {
    page++
    renderRows()
    if (next.disabled) previous.focus({ preventScroll: true })
  })
  const cancel = button(footer, requestClose)
  const apply = button(footer)
  const keep = button(confirm, dismissConfirmation)
  const discard = button(confirm, () => finish())
  form.append(header, tools, list, empty, pageControls, status, footer, confirm)
  dialog.append(sheet, form)

  const drafts = new Map<string, Draft>()
  const rejected = new Map<string, EditError>()
  const original = new Map(rows.map((row) => [row.id, row.alt]))
  const thumbnails = new Set<HTMLElement>()
  const inputs = new Map<string, HTMLTextAreaElement>()
  const refreshers = new Set<() => void>()
  const photos = createGalleryPhotos(opts.canvasFrame)
  let page = 0
  let closed = false
  let applying = false
  let failed = false
  let exitFocus: HTMLElement | undefined

  const t = (key: keyof typeof labels) => {
    const lang =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'layers.image_alt_' + key, labels[key][/^en(?:-|$)/i.test(lang) ? 1 : 0])
  }
  const valid = () =>
    !closed &&
    engine.getTree() === expectedRoot &&
    opts.isCurrent() &&
    trigger.isConnected &&
    !trigger.closest('[hidden],[inert]')

  function proposed() {
    const changes = new Map<string, string>()
    for (const [id, draft] of drafts) {
      const value = draft.decorative ? '' : draft.description
      if (value !== original.get(id)) changes.set(id, value)
    }
    return changes
  }

  function rowControl(row: PageImageAlt, index: number): HTMLLIElement {
    const card = doc.createElement('li')
    card.className = 'sigil-layer-alt-row'
    card.dataset.layerAltImage = row.id
    const thumb = doc.createElement('div')
    thumb.className = 'sigil-layer-alt-thumb'
    thumb.setAttribute('aria-hidden', 'true')
    const unavailable = doc.createElement('span')
    unavailable.textContent = t('preview_unavailable')
    thumb.append(unavailable)
    thumbnails.add(thumb)
    photos.observe(thumb, row.src || row.pictureSources[0]?.srcset || row.srcset || '', row.id)
    const body = doc.createElement('div')
    body.className = 'sigil-layer-alt-description'
    const name = doc.createElement('strong')
    name.textContent = String(index + 1) + '. ' + row.name
    const context = doc.createElement('small')
    context.textContent = row.sourceLabel + ' · ' + row.path
    const state = doc.createElement('small')
    const heading = doc.createElement('div')
    heading.className = 'sigil-layer-alt-identity'
    heading.append(name, state)
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    caption.textContent = t('alt')
    const input = doc.createElement('textarea')
    input.rows = 2
    input.setAttribute('aria-label', t('alt') + ' · ' + name.textContent)
    inputs.set(row.id, input)
    label.append(caption, input)
    const decorateLabel = doc.createElement('label')
    decorateLabel.className = 'sigil-layer-alt-decorative'
    const decorate = doc.createElement('input')
    decorate.type = 'checkbox'
    decorate.setAttribute('aria-label', t('mark_decorative') + ' · ' + name.textContent)
    const decorateCaption = doc.createElement('span')
    decorateCaption.textContent = t('mark_decorative')
    decorateLabel.append(decorate, decorateCaption)
    const note = doc.createElement('small')
    note.id = title.id + '-note-' + index
    note.textContent = row.nameRequired
      ? t('name_required')
      : row.hasOtherName
        ? t('other_name')
        : ''
    note.hidden = !note.textContent
    const error = doc.createElement('small')
    error.id = title.id + '-error-' + index
    error.className = 'sigil-layer-alt-error'
    const rowActions = doc.createElement('div')
    rowActions.className = 'sigil-layer-alt-row-actions'
    rowActions.append(decorateLabel)
    body.append(heading, context, label, rowActions, note, error)
    const restore = button(rowActions, () => {
      if (!valid() || applying) return
      drafts.delete(row.id)
      editChanged()
      input.focus({ preventScroll: true })
    })
    card.append(thumb, body)

    function refreshRow() {
      const draft = drafts.get(row.id)
      const marked = !!draft?.decorative
      const current = valid()
      const value = marked ? '' : (draft?.description ?? initial(row))
      if (input.value !== value) input.value = value
      input.readOnly = !current || marked
      decorate.checked = marked
      decorate.disabled = !current || (!draft && row.status === 'decorative')
      state.textContent = t(
        marked ? 'pending_decorative' : draft ? 'changed' : pageImageAltGroup(row),
      )
      restore.textContent = t('restore')
      restore.hidden = !draft || !current
      restore.setAttribute('aria-label', t('restore') + ' · ' + name.textContent)
      const problem = draft && !marked && !input.value.trim() ? 'empty' : rejected.get(row.id)
      error.textContent = problem ? t(problem) : ''
      error.hidden = !problem
      const description = [note.hidden ? '' : note.id, error.hidden ? '' : error.id].filter(Boolean)
      for (const control of [input, decorate]) {
        if (problem && control === (marked ? decorate : input))
          control.setAttribute('aria-invalid', 'true')
        else control.removeAttribute('aria-invalid')
        if (description.length) control.setAttribute('aria-describedby', description.join(' '))
        else control.removeAttribute('aria-describedby')
      }
    }
    function editChanged() {
      rejected.delete(row.id)
      let changedNameReview = false
      for (const [id, reason] of rejected) {
        if (reason === 'invalid') continue
        rejected.delete(id)
        changedNameReview = true
      }
      failed = false
      if (changedNameReview) for (const refresh of refreshers) refresh()
      else refreshRow()
      refreshStatus()
    }
    input.addEventListener(
      'input',
      () => {
        if (!valid() || applying || decorate.checked) return
        if (input.value === initial(row)) drafts.delete(row.id)
        else drafts.set(row.id, { description: input.value, decorative: false })
        editChanged()
      },
      { signal },
    )
    decorate.addEventListener(
      'change',
      () => {
        if (!valid() || applying) return
        const description = drafts.get(row.id)?.description ?? initial(row)
        if (decorate.checked || description !== initial(row))
          drafts.set(row.id, { description, decorative: decorate.checked })
        else drafts.delete(row.id)
        editChanged()
      },
      { signal },
    )
    refreshers.add(refreshRow)
    refreshRow()
    return card
  }
  function renderRows() {
    for (const thumb of thumbnails) photos.unobserve(thumb)
    thumbnails.clear()
    inputs.clear()
    refreshers.clear()
    const terms = fold(search.value).trim().split(/\s+/u).filter(Boolean)
    const matches = rows.flatMap((row, index) => {
      if (filter.value === 'missing' && pageImageAltGroup(row) !== 'missing') return []
      const text = fold(
        [row.name, row.path, row.sourceLabel, initial(row), drafts.get(row.id)?.description].join(
          ' ',
        ),
      )
      return terms.every((term) => text.includes(term)) ? [{ row, index }] : []
    })
    page = Math.max(0, Math.min(page, Math.ceil(matches.length / pageSize) - 1))
    const start = page * pageSize
    list.replaceChildren(
      ...matches.slice(start, start + pageSize).map(({ row, index }) => rowControl(row, index)),
    )
    list.scrollTop = 0
    empty.hidden = !!matches.length
    list.hidden = !matches.length
    pageControls.hidden = matches.length <= pageSize
    previous.disabled = page === 0
    next.disabled = start + pageSize >= matches.length
    range.textContent = t('range')
      .replace('{start}', String(start + 1))
      .replace('{end}', String(Math.min(start + pageSize, matches.length)))
      .replace('{total}', String(matches.length))
  }
  function refreshStatus() {
    const current = valid()
    const count = proposed().size
    status.hidden = current && !failed && !count
    status.textContent = !current
      ? t('stale')
      : failed
        ? t('failed')
        : t(count === 1 ? 'pending_one' : 'pending').replace('{n}', String(count))
    if (!current) {
      for (const input of inputs.values()) input.readOnly = true
      for (const checkbox of list.querySelectorAll<HTMLInputElement>('input[type=checkbox]'))
        checkbox.disabled = true
    }
    apply.disabled = !current || !count || applying
  }
  function translate() {
    const active = [...inputs].find(([, input]) => input === doc.activeElement)
    const scroll = list.scrollTop
    title.textContent = t('title')
    count.textContent = t('count').replace('{n}', String(rows.length))
    search.placeholder = t('search_placeholder')
    search.setAttribute('aria-label', t('search'))
    filter.setAttribute('aria-label', t('filter'))
    filter.options[0]!.textContent = t('all')
    filter.options[1]!.textContent = t('missing')
    previous.textContent = t('previous')
    next.textContent = t('next')
    empty.textContent = t('no_results')
    cancel.textContent = t('cancel')
    apply.textContent = t('apply')
    prompt.textContent = t('discard_prompt')
    keep.textContent = t('keep')
    discard.textContent = t('discard')
    renderRows()
    refreshStatus()
    if (active) {
      const input = inputs.get(active[0])
      list.scrollTop = scroll
      input?.focus({ preventScroll: true })
      input?.setSelectionRange(active[1].selectionStart, active[1].selectionEnd)
    }
  }
  function showInvalid(id: string) {
    if (!inputs.has(id)) {
      search.value = ''
      filter.value = 'all'
      page = Math.floor(rows.findIndex((row) => row.id === id) / pageSize)
    }
    renderRows()
    const input = inputs.get(id)
    if (input?.readOnly && drafts.get(id)?.decorative)
      input.closest('li')?.querySelector<HTMLInputElement>('input[type=checkbox]')?.focus()
    else input?.focus()
  }
  function requestClose() {
    if (!drafts.size) return finish()
    exitFocus = doc.activeElement instanceof HTMLElement ? doc.activeElement : undefined
    confirm.hidden = false
    for (const el of [tools, list, pageControls, footer]) el.inert = true
    keep.focus({ preventScroll: true })
  }
  function dismissConfirmation() {
    confirm.hidden = true
    for (const el of [tools, list, pageControls, footer]) el.inert = false
    ;(exitFocus?.isConnected ? exitFocus : cancel).focus({ preventScroll: true })
  }
  function finish(changed = 0) {
    if (closed) return
    closed = true
    events.abort()
    stopEngine()
    stopLocale()
    photos.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    opts.onClose(changed)
  }
  const refreshFilter = () => {
    page = 0
    renderRows()
  }
  search.addEventListener('input', refreshFilter, { signal })
  filter.addEventListener('change', refreshFilter, { signal })
  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault()
      if (!valid() || applying || !confirm.hidden) return
      const changes = proposed()
      if (!changes.size) return
      applying = true
      let invalid: string | undefined
      try {
        rejected.clear()
        for (const [id, value] of changes) {
          if (!drafts.get(id)?.decorative && !value.trim()) {
            invalid ??= id
            continue
          }
          if (opts.acceptsImageAttribute?.('alt', value) === false) {
            rejected.set(id, 'invalid')
            invalid ??= id
          }
        }
        if (!invalid && valid()) {
          const blocked = reviewDecorativeImageEdits(expectedRoot, changes, {
            richText: opts.richText,
          })
          for (const [id, reason] of blocked) {
            rejected.set(id, reason === 'name-required' ? 'blocks_name' : 'named_elsewhere')
            invalid ??= id
          }
        }
        if (!invalid && valid()) {
          if (engine.updateImageAltTexts?.(expectedRoot, changes)) finish(changes.size)
          else failed = true
        }
      } catch {
        failed = true
      } finally {
        applying = false
        if (!closed) {
          if (invalid && valid()) showInvalid(invalid)
          refreshStatus()
        }
      }
    },
    { signal },
  )
  function dismiss() {
    if (confirm.hidden) requestClose()
    else dismissConfirmation()
  }
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      dismiss()
    },
    { signal },
  )
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
      event.preventDefault()
      event.stopPropagation()
      dismiss()
    },
    { signal },
  )
  dialog.addEventListener('close', () => finish(), { signal })
  const stopEngine = engine.subscribe(() => {
    if (!closed && !applying && !valid()) refreshStatus()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  doc.body.append(dialog)
  translate()
  dialog.showModal()
  ;(inputs.get(rows[0]?.id ?? '') ?? search).focus({ preventScroll: true })
  return () => finish()
}
