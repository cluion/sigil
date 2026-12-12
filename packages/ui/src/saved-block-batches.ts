import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { normalizeSearchText } from './search-excerpt.js'

const labels = {
  title: ['暫存批次', 'Saved batches'],
  open: ['暫存批次（{count}）', 'Saved batches ({count})'],
  start: ['新開一批', 'New batch'],
  close: ['關閉', 'Close'],
  search: ['搜尋暫存批次', 'Search saved batches'],
  empty: ['找不到相符的暫存批次。', 'No matching saved batches.'],
  rename: ['改名', 'Rename'],
  rename_batch: ['重新命名「{name}」', 'Rename {name}'],
  duplicate: ['複製', 'Duplicate'],
  duplicate_batch: ['複製「{name}」', 'Duplicate {name}'],
  copy_name: ['{name}（副本）', '{name} (copy)'],
  duplicated: ['已建立批次副本。', 'Batch copy created.'],
  discard: ['捨棄', 'Discard'],
  discard_batch: ['捨棄「{name}」', 'Discard {name}'],
  discard_title: ['要捨棄這批暫存嗎？', 'Discard this saved batch?'],
  discard_hint: [
    '這批的區塊順序與文案將一併移除。',
    'This removes the saved block order and copy.',
  ],
  confirm_discard: ['確認捨棄', 'Discard batch'],
  discarded: ['已捨棄這批暫存。', 'Saved batch discarded.'],
  no_batches: ['目前沒有暫存批次。', 'There are no saved batches.'],
  name: ['批次名稱', 'Batch name'],
  name_hint: ['留空時使用區塊名稱。', 'Leave blank to use the block names.'],
  save_name: ['儲存名稱', 'Save name'],
  cancel: ['取消', 'Cancel'],
  updated: ['已更新批次名稱。', 'Batch name updated.'],
  unavailable: ['這一批已無法使用。', 'This batch is no longer available.'],
  one: ['1 個區塊', '1 block'],
  count: ['{count} 個區塊', '{count} blocks'],
  loading: ['正在載入區塊', 'Loading blocks'],
  retry: ['請重試接續這批', 'Try resuming this batch again'],
} as const

function text(i18n: I18n | undefined, doc: Document, key: keyof typeof labels): string {
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  return uiText(i18n, 'blocks.saved_batch_' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
}

export function savedBatchesLabel(i18n: I18n | undefined, doc: Document, count: number): string {
  return text(i18n, doc, 'open').replace('{count}', String(count))
}

const styles = `
.sigil-saved-block-batches {
  box-sizing:border-box;inline-size:min(28rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  padding:0;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:12px;
  color:var(--sigil-color-text,#0f172a);background:var(--sigil-color-surface,#fff);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-saved-block-batches[open] {display:flex;flex-direction:column;}
.sigil-saved-block-batches.sigil-theme-dark {
  color-scheme:dark;color:var(--sigil-color-text,#f1f5f9);background:var(--sigil-color-surface,#1e293b);
}
.sigil-saved-block-batches::backdrop {background:#0f172a70;}
.sigil-saved-block-batches :is(header,footer) {display:flex;align-items:center;gap:8px;padding:8px 12px;}
.sigil-saved-block-batches header {justify-content:space-between;border-block-end:1px solid var(--sigil-color-border,#94a3b8);}
.sigil-saved-block-batches footer {justify-content:flex-end;border-block-start:1px solid var(--sigil-color-border,#94a3b8);}
.sigil-saved-block-batches h2 {font-size:1.1rem;margin:0;}
.sigil-saved-block-batches [hidden] {display:none!important;}
.sigil-saved-block-batches label {display:grid;gap:4px;}
.sigil-saved-block-batches-search {padding:8px 12px 0;}
.sigil-saved-block-batches :is(form,section) {display:grid;gap:8px;padding:12px;min-block-size:0;overflow:auto;}
.sigil-saved-block-batches section :is(h3,p) {margin:0;overflow-wrap:anywhere;}
.sigil-saved-block-batches-form-actions {display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;}
.sigil-saved-block-batches input {
  box-sizing:border-box;inline-size:100%;min-inline-size:0;min-block-size:44px;padding:6px 8px;
  border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:6px;
  background:transparent;color:inherit;font:inherit;font-size:16px;
}
.sigil-saved-block-batches ul {min-block-size:0;overflow:auto;overscroll-behavior:contain;margin:0;padding:8px 12px;list-style:none;}
.sigil-saved-block-batches li {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:stretch;gap:8px;}
.sigil-saved-block-batches li + li {margin-block-start:6px;}
.sigil-saved-block-batches-row-actions {display:flex;flex-wrap:wrap;align-items:center;gap:8px;}
@media (max-width:480px) {
  .sigil-saved-block-batches li {
    grid-template-columns:minmax(0,1fr);gap:4px;padding:6px;
    border:1px solid var(--sigil-color-border,#94a3b8);border-radius:8px;
  }
  .sigil-saved-block-batches li [data-resume-batch] {border:0;padding:2px 4px;}
  .sigil-saved-block-batches-row-actions {justify-content:flex-end;}
}
.sigil-saved-block-batches button {
  box-sizing:border-box;min-inline-size:44px;min-block-size:44px;padding:6px 9px;
  border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:6px;
  background:transparent;color:inherit;font:inherit;cursor:pointer;overflow-wrap:anywhere;
}
.sigil-saved-block-batches [data-resume-batch] {inline-size:100%;text-align:start;}
.sigil-saved-block-batches button[data-confirm-discard] {color:#fff;background:#b91c1c;border-color:#b91c1c;}
.sigil-saved-block-batches-empty {margin:0;padding:10px 12px;}
.sigil-saved-block-batches [role=status] {flex:1 1 auto;margin:0;overflow-wrap:anywhere;}
.sigil-saved-block-batches small {display:block;color:var(--sigil-color-muted,#475569);}
.sigil-saved-block-batches.sigil-theme-dark small {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-saved-block-batches button:disabled {opacity:.55;cursor:default;}
.sigil-saved-block-batches :is(button,input):focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;}
`

interface SavedBatchSummary {
  id: string
  name?: string
  blocks: readonly string[]
  placement?: string
  loading?: boolean
  retry?: boolean
}

export function openSavedBlockBatches(options: {
  mount: HTMLElement
  trigger: HTMLElement
  fallbackFocus: HTMLElement
  i18n?: I18n
  canStart: boolean
  entries(): readonly SavedBatchSummary[]
  choose(id: string | null): void
  rename(id: string, name?: string): boolean
  duplicate(id: string, name: string): string | undefined
  discard(id: string): boolean
  onClose(): void
}) {
  const { mount, trigger, i18n } = options
  const doc = mount.ownerDocument
  const t = (key: keyof typeof labels) => text(i18n, doc, key)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-saved-block-batches'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-saved-batches-' + createId()
  title.textContent = t('title')
  dialog.setAttribute('aria-labelledby', title.id)
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  dismiss.textContent = t('close')
  header.append(title, dismiss)
  const searchLabel = doc.createElement('label')
  searchLabel.className = 'sigil-saved-block-batches-search'
  const searchCaption = doc.createElement('span')
  searchCaption.textContent = t('search')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  searchLabel.append(searchCaption, search)
  const list = doc.createElement('ul')
  list.setAttribute('role', 'list')
  list.id = title.id + '-results'
  search.setAttribute('aria-controls', list.id)
  const empty = doc.createElement('p')
  empty.className = 'sigil-saved-block-batches-empty'
  empty.setAttribute('role', 'status')
  empty.textContent = t('empty')
  const editor = doc.createElement('form')
  editor.hidden = true
  const nameLabel = doc.createElement('label')
  const nameCaption = doc.createElement('span')
  nameCaption.textContent = t('name')
  const nameInput = doc.createElement('input')
  nameInput.type = 'text'
  nameInput.maxLength = 200
  nameInput.autocomplete = 'off'
  const hint = doc.createElement('small')
  hint.id = title.id + '-name-hint'
  hint.textContent = t('name_hint')
  nameInput.setAttribute('aria-describedby', hint.id)
  nameLabel.append(nameCaption, nameInput, hint)
  const actions = doc.createElement('div')
  actions.className = 'sigil-saved-block-batches-form-actions'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  cancel.textContent = t('cancel')
  const save = doc.createElement('button')
  save.type = 'submit'
  save.textContent = t('save_name')
  actions.append(cancel, save)
  editor.append(nameLabel, actions)
  const confirmation = doc.createElement('section')
  confirmation.hidden = true
  const discardTitle = doc.createElement('h3')
  discardTitle.id = title.id + '-discard-title'
  discardTitle.textContent = t('discard_title')
  confirmation.setAttribute('aria-labelledby', discardTitle.id)
  const discardName = doc.createElement('p')
  discardName.id = title.id + '-discard-name'
  const discardHint = doc.createElement('p')
  discardHint.id = title.id + '-discard-hint'
  discardHint.textContent = t('discard_hint')
  const confirmActions = doc.createElement('div')
  confirmActions.className = actions.className
  const cancelDiscard = doc.createElement('button')
  cancelDiscard.type = 'button'
  cancelDiscard.textContent = t('cancel')
  cancelDiscard.setAttribute(
    'aria-describedby',
    [discardTitle.id, discardName.id, discardHint.id].join(' '),
  )
  const confirmDiscard = doc.createElement('button')
  confirmDiscard.type = 'button'
  confirmDiscard.dataset.confirmDiscard = ''
  confirmDiscard.textContent = t('confirm_discard')
  confirmActions.append(cancelDiscard, confirmDiscard)
  confirmation.append(discardTitle, discardName, discardHint, confirmActions)
  const footer = doc.createElement('footer')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.hidden = true
  const start = doc.createElement('button')
  start.type = 'button'
  start.textContent = t('start')
  start.disabled = !options.canStart
  footer.append(status, start)
  dialog.append(style, header, searchLabel, list, empty, editor, confirmation, footer)

  let closed = false
  let action:
    { id: string; kind: 'rename' | 'discard'; index: number; scrollTop: number } | undefined
  function close(restoreFocus = true) {
    if (closed) return
    closed = true
    dialog.close()
    dialog.remove()
    options.onClose()
    if (restoreFocus) {
      const control = trigger.hidden ? options.fallbackFocus : trigger
      if (control.isConnected && !control.closest('[hidden],[inert]'))
        control.focus({ preventScroll: true })
    }
  }

  function beginAction(kind: 'rename' | 'discard', id: string, index: number) {
    action = { kind, id, index, scrollTop: list.scrollTop }
    searchLabel.hidden = list.hidden = empty.hidden = footer.hidden = true
    editor.hidden = kind !== 'rename'
    confirmation.hidden = kind !== 'discard'
  }

  function blockSummary(entry: SavedBatchSummary) {
    return entry.blocks.slice(0, 2).join(' · ')
  }

  function copyName(label: string) {
    const drafts = options
      .entries()
      .map((entry) => normalizeSearchText(entry.name ?? blockSummary(entry)))
    const names = new Set(drafts)
    const base = t('copy_name').replace('{name}', () => label)
    let name = base
    for (let number = 2; names.has(normalizeSearchText(name)); number++) {
      name = `${base} ${number}`
    }
    return name
  }

  function createRow(entry: SavedBatchSummary, index: number, terms: readonly string[]) {
    const summary = blockSummary(entry)
    const label = entry.name ?? summary
    const extraMatch = entry.blocks.slice(2).find((block) => {
      const normalized = normalizeSearchText(block)
      return terms.some((term) => normalized.includes(term))
    })
    const row = doc.createElement('li')
    const button = doc.createElement('button')
    button.type = 'button'
    button.dataset.resumeBatch = entry.id
    button.disabled = !!entry.loading
    const name = doc.createElement('strong')
    name.textContent = label
    name.id = `${title.id}-${index}-name`
    const detail = doc.createElement('small')
    detail.id = `${title.id}-${index}-detail`
    detail.textContent = [
      entry.name && entry.name !== summary ? summary : undefined,
      extraMatch,
      entry.blocks.length === 1
        ? t('one')
        : t('count').replace('{count}', String(entry.blocks.length)),
      entry.placement,
      entry.loading ? t('loading') : entry.retry ? t('retry') : '',
    ]
      .filter(Boolean)
      .join(' · ')
    button.setAttribute('aria-labelledby', name.id)
    button.setAttribute('aria-describedby', detail.id)
    button.append(name, detail)
    button.addEventListener('click', () => {
      close()
      options.choose(entry.id)
    })
    const rename = doc.createElement('button')
    rename.type = 'button'
    rename.dataset.renameBatch = entry.id
    rename.textContent = t('rename')
    rename.setAttribute(
      'aria-label',
      t('rename_batch').replace('{name}', () => label),
    )
    rename.setAttribute('aria-describedby', detail.id)
    rename.addEventListener('click', () => {
      beginAction('rename', entry.id, index)
      nameInput.placeholder = summary
      nameInput.value = entry.name ?? ''
      nameInput.focus()
      nameInput.select()
    })
    const duplicate = doc.createElement('button')
    duplicate.type = 'button'
    duplicate.textContent = t('duplicate')
    duplicate.setAttribute(
      'aria-label',
      t('duplicate_batch').replace('{name}', () => label),
    )
    duplicate.setAttribute('aria-describedby', detail.id)
    duplicate.addEventListener('click', () => {
      const copyId = options.duplicate(entry.id, copyName(label))
      status.textContent = t(copyId ? 'duplicated' : 'unavailable')
      status.hidden = false
      if (!copyId) return
      renderResults()
      const copy = Array.from(
        list.querySelectorAll<HTMLButtonElement>('[data-resume-batch]:enabled'),
      ).find((item) => item.dataset.resumeBatch === copyId)
      ;(copy ?? search).focus()
    })
    const discard = doc.createElement('button')
    discard.type = 'button'
    discard.dataset.discardBatch = entry.id
    discard.textContent = t('discard')
    discard.setAttribute(
      'aria-label',
      t('discard_batch').replace('{name}', () => label),
    )
    discard.setAttribute('aria-describedby', detail.id)
    discard.addEventListener('click', () => {
      beginAction('discard', entry.id, index)
      discardName.textContent = label
      cancelDiscard.focus()
    })
    const rowActions = doc.createElement('div')
    rowActions.className = 'sigil-saved-block-batches-row-actions'
    rowActions.append(rename, duplicate, discard)
    row.append(button, rowActions)
    return row
  }

  function firstResult() {
    return list.querySelector<HTMLButtonElement>('[data-resume-batch]:enabled')
  }

  function renderResults() {
    const entries = options.entries()
    if (!entries.length) search.value = ''
    const terms = normalizeSearchText(search.value).split(' ').filter(Boolean)
    const results = entries.filter(({ name, placement, blocks }) => {
      const candidate = normalizeSearchText([name, placement, ...blocks].filter(Boolean).join(' '))
      return terms.every((term) => candidate.includes(term))
    })
    searchLabel.hidden = entries.length < 2 && !terms.length
    list.hidden = !results.length
    empty.hidden = !!results.length
    empty.textContent = t(entries.length ? 'empty' : 'no_batches')
    list.replaceChildren(...results.map((entry, index) => createRow(entry, index, terms)))
  }

  function finishAction(message = '', discarded = false) {
    if (!action) return
    const { id, kind, index, scrollTop } = action
    action = undefined
    editor.hidden = confirmation.hidden = true
    footer.hidden = false
    status.textContent = message
    status.hidden = !message
    renderResults()
    list.scrollTop = scrollTop
    const selector = kind === 'rename' ? '[data-rename-batch]' : '[data-discard-batch]'
    const original = Array.from(list.querySelectorAll<HTMLButtonElement>(selector)).find(
      (button) => (button.dataset.renameBatch ?? button.dataset.discardBatch) === id,
    )
    const nearest = (
      list.children[index] ?? list.lastElementChild
    )?.querySelector<HTMLButtonElement>('[data-resume-batch]:enabled')
    const next = discarded ? (nearest ?? firstResult()) : original
    ;(
      next ?? (searchLabel.hidden ? (discarded && !start.disabled ? start : dismiss) : search)
    ).focus()
  }

  search.addEventListener('input', () => {
    status.hidden = true
    renderResults()
    list.scrollTop = 0
  })
  search.addEventListener('keydown', (event) => {
    if (
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return
    const first = firstResult()
    if (!first) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      first.focus()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      first.click()
    }
  })
  editor.addEventListener('submit', (event) => {
    event.preventDefault()
    if (action?.kind === 'rename')
      finishAction(
        options.rename(action.id, nameInput.value.trim() || undefined)
          ? t('updated')
          : t('unavailable'),
      )
  })
  cancel.addEventListener('click', () => finishAction())
  cancelDiscard.addEventListener('click', () => finishAction())
  confirmDiscard.addEventListener('click', () => {
    if (action?.kind !== 'discard') return
    const discarded = options.discard(action.id)
    finishAction(t(discarded ? 'discarded' : 'unavailable'), discarded)
  })
  start.addEventListener('click', () => {
    close()
    options.choose(null)
  })
  dismiss.addEventListener('click', () => close())
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    if (action) finishAction()
    else close()
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (action) finishAction()
    else close()
  })
  renderResults()
  mount.append(dialog)
  dialog.showModal()
  ;(searchLabel.hidden ? (firstResult() ?? (start.disabled ? dismiss : start)) : search).focus()
  return { close }
}
