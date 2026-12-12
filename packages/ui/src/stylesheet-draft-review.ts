import {
  diffStylesheetSource,
  stylesheetDiffBlocks,
  stylesheetDiffRows,
  type StylesheetDiffBlock,
  type StylesheetDiffLine,
  type StylesheetDraftChange,
} from './stylesheet-draft-changes.js'

export const stylesheetDraftReviewLabels = {
  reviewChanges: ['檢查草稿差異', 'Review changes'],
  reviewHeading: ['樣式表草稿差異', 'Stylesheet draft changes'],
  reviewScope: ['有變更的樣式表', 'Changed stylesheet'],
  reviewAdded: ['新增', 'Added'],
  reviewRemoved: ['移除', 'Removed'],
  reviewRenamed: ['改名', 'Renamed'],
  reviewReordered: ['調整順序', 'Reordered'],
  reviewSource: ['編輯 CSS', 'Edited CSS'],
  reviewPosition: ['位置 {before} → {after}', 'Position {before} → {after}'],
  reviewLineCounts: [
    '新增 {added} 行 · 移除 {removed} 行',
    'Lines added {added} · Lines removed {removed}',
  ],
  reviewEndings: ['換行字元有變更。', 'Line endings changed.'],
  reviewCoarse: [
    '較大的區段以整段移除與新增呈現。',
    'Large sections are shown as blocks of removed and added lines.',
  ],
  reviewBeforeLine: ['套用前第 {line} 行', 'Before line {line}'],
  reviewAfterLine: ['草稿第 {line} 行', 'Draft line {line}'],
  reviewLineDiff: ['CSS 行差異', 'CSS line differences'],
  reviewLegend: ['− 套用前 · + 草稿', '− Before · + Draft'],
  reviewSkip: ['省略 {count} 行相同原始碼', '{count} matching lines hidden'],
  reviewMore: ['顯示更多差異', 'Show more differences'],
  reviewGoToDraft: ['前往草稿原始碼', 'Go to draft source'],
  reviewBlock: ['CSS 變更區段', 'CSS change block'],
  reviewAllBlocks: ['所有差異', 'All changes'],
  reviewBlockLabel: ['第 {index} 段 · 草稿第 {line} 行', 'Block {index} · Draft line {line}'],
  reviewRestore: ['還原這段 CSS', 'Revert CSS change'],
  reviewRestored: ['已還原選取的 CSS 草稿變更。', 'Reverted the selected CSS change in the draft.'],
  reviewRestoreFailed: [
    '無法還原這段變更。請重新開啟草稿差異。',
    'Could not restore this change. Reopen the draft differences.',
  ],
} as const

export const stylesheetDraftReviewStyles = `
.sigil-page-stylesheets .sigil-stylesheet-draft-review {
  min-block-size:0;overflow:auto;overscroll-behavior:contain;padding:12px;gap:8px;align-content:start;
  grid-template-columns:minmax(0,1fr);
}
.sigil-stylesheet-draft-review h3 {margin:0;font:inherit;font-weight:700;}
.sigil-stylesheet-draft-review > label {max-inline-size:36rem;}
.sigil-stylesheet-draft-review > :is(button,p) {justify-self:start;}
.sigil-stylesheet-draft-review > p {color:var(--sheet-muted);}
.sigil-stylesheet-draft-review > small {color:var(--sheet-muted);}
.sigil-stylesheet-draft-review-actions {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-stylesheet-draft-diff {
  margin:0;padding:0;list-style:none;border:1px solid var(--sheet-line);border-radius:6px;min-inline-size:0;
  max-block-size:min(24rem,48dvh);overflow:auto;overscroll-behavior:contain;
}
.sigil-stylesheet-draft-diff > li {
  display:grid;grid-template-columns:1ch 4ch 4ch minmax(0,1fr);gap:5px;padding:4px 6px;
  font:13px/1.45 ui-monospace,monospace;min-inline-size:0;position:relative;
}
.sigil-stylesheet-draft-diff > li > span {color:var(--sheet-muted);text-align:end;}
.sigil-stylesheet-draft-diff .sigil-stylesheet-draft-line-label {
  position:absolute;inset:0 auto auto 0;inline-size:1px;block-size:1px;
  overflow:hidden;white-space:nowrap;clip-path:inset(50%);
}
.sigil-stylesheet-draft-diff code {font:inherit;white-space:pre-wrap;overflow-wrap:anywhere;}
.sigil-stylesheet-draft-diff [data-kind=added] {background:color-mix(in srgb,var(--sigil-color-success,#15803d) 16%,var(--sheet-surface));}
.sigil-stylesheet-draft-diff [data-kind=removed] {background:color-mix(in srgb,var(--sigil-color-danger,#dc2626) 15%,var(--sheet-surface));}
.sigil-stylesheet-draft-diff [data-kind=context] {color:var(--sheet-muted);}
.sigil-stylesheet-draft-diff > li[data-skip] {
  display:block;color:var(--sheet-muted);background:var(--sheet-tint);font:inherit;
}
.sigil-stylesheet-draft-diff:focus-visible,.sigil-stylesheet-draft-diff > li:focus-visible {outline:2px solid var(--sheet-accent);outline-offset:-2px;}
`

const pageSize = 96
type Label = keyof typeof stylesheetDraftReviewLabels

export function createStylesheetDraftReview(
  doc: Document,
  options: {
    id: string
    text(key: Label | 'unnamed'): string
    locate(index: number, line: number): void
    restore(change: StylesheetDraftChange, source: string, block: StylesheetDiffBlock): boolean
  },
) {
  const { text } = options
  const element = doc.createElement('section')
  element.className = 'sigil-stylesheet-draft-review'
  element.hidden = true
  const heading = doc.createElement('h3')
  heading.id = options.id + '-review-heading'
  heading.tabIndex = -1
  element.setAttribute('aria-labelledby', heading.id)
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const picker = doc.createElement('select')
  label.append(caption, picker)
  const summary = doc.createElement('p')
  summary.setAttribute('role', 'status')
  const counts = doc.createElement('p')
  const notice = doc.createElement('p')
  const blockField = doc.createElement('label')
  const blockCaption = doc.createElement('span')
  const blockPicker = doc.createElement('select')
  blockField.append(blockCaption, blockPicker)
  const actions = doc.createElement('div')
  actions.className = 'sigil-stylesheet-draft-review-actions'
  const go = doc.createElement('button')
  go.type = 'button'
  const restore = doc.createElement('button')
  restore.type = 'button'
  actions.append(go, restore)
  const legend = doc.createElement('small')
  legend.id = options.id + '-review-legend'
  const list = doc.createElement('ul')
  list.className = 'sigil-stylesheet-draft-diff'
  list.setAttribute('role', 'list')
  list.setAttribute('aria-describedby', legend.id)
  list.tabIndex = 0
  const more = doc.createElement('button')
  more.type = 'button'
  element.append(heading, label, summary, blockField, counts, notice, actions, legend, list, more)
  let changes: readonly StylesheetDraftChange[] = []
  let selected = 0
  let lines: StylesheetDiffLine[] = []
  let blocks: StylesheetDiffBlock[] = []
  let activeBlock = -1
  let draftSource = ''
  let draftLineCount = 0
  let rows: ReturnType<typeof stylesheetDiffRows> = []
  let countsValue: { added: number; removed: number } | undefined
  let noticeKey: Label | undefined
  let shown = 0

  function changeLabels(change: StylesheetDraftChange): Label[] {
    const { before, after, reordered } = change
    if (!before) return ['reviewAdded']
    if (!after) return ['reviewRemoved']
    const labels: Label[] = []
    if (before.sheet.id !== after.sheet.id) labels.push('reviewRenamed')
    if (reordered) labels.push('reviewReordered')
    if (before.sheet.rules !== after.sheet.rules) labels.push('reviewSource')
    return labels
  }
  function rowAt(index: number) {
    const entry = rows[index]!
    const row = doc.createElement('li')
    if ('skipped' in entry) {
      row.dataset.skip = ''
      row.textContent = text('reviewSkip').replace('{count}', String(entry.skipped))
    } else {
      row.dataset.kind = entry.kind
      const marker = doc.createElement('span')
      marker.textContent = entry.kind === 'added' ? '+' : entry.kind === 'removed' ? '−' : ''
      const before = doc.createElement('span')
      before.textContent = entry.before === undefined ? '' : String(entry.before)
      const after = doc.createElement('span')
      after.textContent = entry.after === undefined ? '' : String(entry.after)
      for (const decoration of [marker, before, after])
        decoration.setAttribute('aria-hidden', 'true')
      const location = [
        entry.before && text('reviewBeforeLine').replace('{line}', String(entry.before)),
        entry.after && text('reviewAfterLine').replace('{line}', String(entry.after)),
      ]
        .filter(Boolean)
        .join(' · ')
      const code = doc.createElement('code')
      code.textContent = entry.text || '\u00a0'
      const lineLabel = doc.createElement('span')
      lineLabel.className = 'sigil-stylesheet-draft-line-label'
      lineLabel.textContent =
        entry.kind === 'context'
          ? location
          : `${text(entry.kind === 'added' ? 'reviewAdded' : 'reviewRemoved')} · ${location}`
      row.append(marker, before, after, lineLabel, code)
    }
    return row
  }
  function renderRows(start: number) {
    for (let index = start; index < shown; index++) list.append(rowAt(index))
    legend.hidden = list.hidden = !shown
    more.hidden = shown >= rows.length
  }
  function renderText() {
    const change = changes[selected]
    if (!change) return
    const { before, after } = change
    const tags = changeLabels(change).map(text)
    if (before && after && change.reordered && before.index !== after.index)
      tags.push(
        text('reviewPosition')
          .replace('{before}', String(before.index + 1))
          .replace('{after}', String(after.index + 1)),
      )
    summary.textContent = tags.join(' · ')
    const block = blocks[activeBlock]
    const count = block
      ? { added: block.newEnd - block.newStart, removed: block.oldEnd - block.oldStart }
      : countsValue
    counts.hidden = !count
    counts.textContent = count
      ? text('reviewLineCounts')
          .replace('{added}', String(count.added))
          .replace('{removed}', String(count.removed))
      : ''
    notice.hidden = !noticeKey
    notice.textContent = noticeKey ? text(noticeKey) : ''
    go.hidden = !after
    restore.hidden = !before || !after || !blocks.length
    restore.disabled = !block
    actions.hidden = go.hidden && restore.hidden
  }
  function updateSelection() {
    const active = changes[selected]
    const before = active?.before?.sheet.rules ?? ''
    draftSource = active?.after?.sheet.rules ?? ''
    lines = []
    blocks = []
    countsValue = undefined
    noticeKey = undefined
    draftLineCount = 0
    if (before !== draftSource) {
      const diff = diffStylesheetSource(before, draftSource)
      lines = diff.lines
      let added = 0
      let removed = 0
      for (const line of lines) {
        if (line.kind === 'added') added++
        if (line.kind === 'removed') removed++
        if (line.after !== undefined) draftLineCount = line.after
      }
      if (added || removed) {
        countsValue = { added, removed }
        blocks = stylesheetDiffBlocks(lines)
      } else noticeKey = 'reviewEndings'
      if (diff.coarse) noticeKey = 'reviewCoarse'
    }
    activeBlock = blocks.length === 1 ? 0 : -1
    updateRows()
  }
  function updateRows() {
    const block = blocks[activeBlock]
    if (!blocks.length) rows = []
    else if (block && blocks.length > 1) {
      let start = block.first
      let end = block.end
      while (block.first - start < 2 && lines[start - 1]?.kind === 'context') start--
      while (end - block.end < 2 && lines[end]?.kind === 'context') end++
      rows = lines.slice(start, end)
    } else rows = stylesheetDiffRows(lines)
    shown = Math.min(pageSize, rows.length)
  }
  function blockLine(block?: StylesheetDiffBlock) {
    return Math.max(1, Math.min(draftLineCount, (block?.newStart ?? 0) + 1))
  }
  function renderBlockChoices() {
    blockField.hidden = blocks.length < 2
    const choices = doc.createDocumentFragment()
    function addChoice(label: string, index: number) {
      const option = doc.createElement('option')
      option.value = String(index)
      option.textContent = label
      choices.append(option)
    }
    if (!blockField.hidden) {
      addChoice(text('reviewAllBlocks'), -1)
      for (const [index, block] of blocks.entries())
        addChoice(
          text('reviewBlockLabel')
            .replace('{index}', String(index + 1))
            .replace('{line}', String(blockLine(block))),
          index,
        )
    }
    blockPicker.replaceChildren(choices)
    blockPicker.value = String(activeBlock)
  }
  function renderDiff() {
    renderText()
    list.replaceChildren()
    renderRows(0)
    list.scrollTop = 0
  }
  function translate() {
    heading.textContent = text('reviewHeading')
    caption.textContent = text('reviewScope')
    blockCaption.textContent = text('reviewBlock')
    go.textContent = text('reviewGoToDraft')
    restore.textContent = text('reviewRestore')
    more.textContent = text('reviewMore')
    legend.textContent = text('reviewLegend')
    list.setAttribute('aria-label', text('reviewLineDiff'))
    picker.replaceChildren(
      ...changes.map((change, index) => {
        const { before, after } = change
        const name =
          before && after && before.sheet.id !== after.sheet.id
            ? `${before.sheet.id || text('unnamed')} → ${after.sheet.id || text('unnamed')}`
            : (after ?? before)?.sheet.id || text('unnamed')
        const option = doc.createElement('option')
        option.value = String(index)
        option.textContent =
          before && after ? name : `${name} · ${text(before ? 'reviewRemoved' : 'reviewAdded')}`
        return option
      }),
    )
    picker.value = String(selected)
    renderBlockChoices()
    renderDiff()
  }
  picker.addEventListener('change', () => {
    selected = Number(picker.value)
    updateSelection()
    renderBlockChoices()
    renderDiff()
  })
  blockPicker.addEventListener('change', () => {
    activeBlock = Number(blockPicker.value)
    updateRows()
    renderDiff()
  })
  go.addEventListener('click', () => {
    const index = changes[selected]?.after?.index
    if (index !== undefined) options.locate(index, blockLine(blocks[activeBlock] ?? blocks[0]))
  })
  restore.addEventListener('click', () => {
    const change = changes[selected]
    const block = blocks[activeBlock]
    if (!change?.before || !change.after || !block || restore.disabled) return
    if (!options.restore(change, draftSource, block)) {
      noticeKey = 'reviewRestoreFailed'
      renderText()
    }
  })
  more.addEventListener('click', () => {
    const previous = shown
    shown = Math.min(shown + pageSize, rows.length)
    renderRows(previous)
    const first = list.children.item(previous) as HTMLElement | null
    if (first) {
      first.tabIndex = -1
      first.focus()
    }
  })
  return {
    element,
    translate,
    open(next: StylesheetDraftChange[], preferredIndex: number) {
      changes = next
      selected = Math.max(
        0,
        next.findIndex(({ after }) => after?.index === preferredIndex),
      )
      updateSelection()
      translate()
      element.hidden = false
      element.scrollTop = 0
      heading.focus({ preventScroll: true })
    },
    close() {
      element.hidden = true
      changes = []
      lines = []
      blocks = []
      draftSource = ''
      rows = []
      shown = 0
      list.replaceChildren()
      picker.replaceChildren()
      blockPicker.replaceChildren()
    },
  }
}
