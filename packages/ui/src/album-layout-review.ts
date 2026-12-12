export const albumLayoutReviewLabels = {
  review_changes: ['草稿變更（{count}）', 'Draft changes ({count})'],
  review_more: ['顯示更多變更', 'Show more changes'],
  review_transition: ['{before} 改為 {after}', '{before} changes to {after}'],
  review_remove: ['撤回', 'Withdraw'],
  review_remove_change: ['撤回 {change}', 'Withdraw {change}'],
  review_removed: ['已撤回 {change}', 'Withdrew {change}'],
  review_restore: ['復原撤回', 'Undo withdrawal'],
} as const

export interface AlbumLayoutReviewEntry {
  id: string
  title: string
  scope?: string
  before: string
  after: string
  visit(): void
  remove(): void
  restore(): void
}

export const albumLayoutReviewStyles = `
.sigil-album-review {margin-block:0 8px;border:1px solid var(--album-edge);border-radius:8px;}
.sigil-album-review summary {min-block-size:44px;box-sizing:border-box;padding:10px;line-height:24px;cursor:pointer;font-weight:600;}
.sigil-album-review-list {display:grid;gap:4px;max-block-size:min(34dvh,16rem);margin:0 4px 4px;padding:4px 6px;list-style:none;overflow:auto;overscroll-behavior:contain;}
.sigil-album-review-list li {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px;align-items:stretch;}
.sigil-album-review-pick {inline-size:100%;text-align:start;display:grid;align-content:center;gap:2px;overflow-wrap:anywhere;}
.sigil-album-review-list button.sigil-album-review-remove {align-self:center;min-inline-size:44px;}
.sigil-album-review-list small {color:var(--album-muted);font-size:.86rem;}
.sigil-album-review-list button:hover {background:var(--album-fill);}
.sigil-album-review-more {margin:0 10px 8px;}
.sigil-album-review-receipt {display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;padding:4px 10px 8px;}
.sigil-album-review-receipt p {flex:1 1 10rem;color:var(--album-muted);}
`

export function createAlbumLayoutReview({
  doc,
  signal,
  t,
  read,
  onChange,
}: {
  doc: Document
  signal: AbortSignal
  t: (key: keyof typeof albumLayoutReviewLabels) => string
  read: () => AlbumLayoutReviewEntry[]
  onChange: () => void
}) {
  const el = doc.createElement('details')
  el.className = 'sigil-album-review'
  const heading = doc.createElement('summary')
  const list = doc.createElement('ul')
  list.className = 'sigil-album-review-list'
  const more = doc.createElement('button')
  more.type = 'button'
  more.className = 'sigil-album-review-more'
  const receipt = doc.createElement('div')
  receipt.className = 'sigil-album-review-receipt'
  receipt.hidden = true
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const undo = doc.createElement('button')
  undo.type = 'button'
  receipt.append(status, undo)
  el.append(heading, list, more, receipt)
  const pageSize = 12
  let shown = pageSize
  let rows: AlbumLayoutReviewEntry[] = []
  let withdrawn: AlbumLayoutReviewEntry | undefined
  let editable = true

  function name(entry: AlbumLayoutReviewEntry) {
    return [entry.title, entry.scope].filter(Boolean).join(' · ')
  }

  function append(entries: readonly AlbumLayoutReviewEntry[]) {
    for (const entry of entries) {
      const { title, scope, before, after, visit } = entry
      const item = doc.createElement('li')
      const action = doc.createElement('button')
      action.type = 'button'
      action.className = 'sigil-album-review-pick'
      const label = doc.createElement('strong')
      label.textContent = title
      const change = doc.createElement('span')
      change.textContent = t('review_transition').replace(/\{(before|after)\}/g, (_, key) =>
        key === 'before' ? before : after,
      )
      action.append(label)
      if (scope) {
        const context = doc.createElement('small')
        context.textContent = scope
        action.append(context)
      }
      action.append(change)
      action.addEventListener('click', () => {
        el.open = false
        visit()
      })
      const remove = doc.createElement('button')
      remove.type = 'button'
      remove.className = 'sigil-album-review-remove'
      remove.textContent = t('review_remove')
      remove.disabled = !editable
      remove.setAttribute(
        'aria-label',
        t('review_remove_change').replace('{change}', () => name(entry)),
      )
      remove.addEventListener('click', () => {
        if (!editable) return
        const index = rows.indexOf(entry)
        if (index < 0) return
        withdrawn = entry
        entry.remove()
        onChange()
        const neighbor = list.children[Math.min(index, list.children.length - 1)]
        const next = neighbor?.querySelector<HTMLButtonElement>('.sigil-album-review-pick') ?? undo
        next.focus()
      })
      item.append(action, remove)
      list.append(item)
    }
    more.hidden = rows.length <= shown
    more.textContent = t('review_more')
  }
  function render() {
    if (el.hidden || !el.open) return
    rows = read()
    list.hidden = !rows.length
    const position = list.scrollTop
    list.replaceChildren()
    append(rows.slice(0, shown))
    list.scrollTop = position
    receipt.hidden = !withdrawn
    const last = withdrawn
    const message = last ? t('review_removed').replace('{change}', () => name(last)) : ''
    if (status.textContent !== message) status.textContent = message
    undo.textContent = t('review_restore')
    undo.disabled = !editable
  }
  el.addEventListener(
    'toggle',
    () => {
      if (el.open) render()
      else {
        shown = pageSize
        rows = []
        list.replaceChildren()
      }
    },
    { signal },
  )
  more.addEventListener(
    'click',
    () => {
      const first = list.children.length
      shown += pageSize
      append(rows.slice(first, shown))
      list.children[first]?.querySelector('button')?.focus()
    },
    { signal },
  )
  undo.addEventListener(
    'click',
    () => {
      const last = withdrawn
      if (!last || !editable) return
      withdrawn = undefined
      last.restore()
      onChange()
      const index = rows.findIndex((entry) => entry.id === last.id)
      if (index >= shown) {
        shown = (Math.floor(index / pageSize) + 1) * pageSize
        render()
      }
      const restored = list.children[index]?.querySelector<HTMLButtonElement>(
        '.sigil-album-review-pick',
      )
      const next = restored ?? heading
      next.focus()
    },
    { signal },
  )

  return {
    el,
    forgetWithdrawal(id: string) {
      if (withdrawn?.id === id) withdrawn = undefined
    },
    refresh(count: number, canEdit: boolean) {
      editable = canEdit
      el.hidden = !count && !withdrawn
      if (el.hidden) el.open = false
      heading.textContent = t('review_changes').replace('{count}', String(count))
      render()
    },
  }
}
