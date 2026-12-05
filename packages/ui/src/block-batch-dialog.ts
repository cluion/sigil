import { createId, type I18n, type ReactiveI18n, type ResponsiveDevice } from '@cluion/sigil-core'
import { createBlockBatchPreview } from './block-batch-preview.js'
import { createBlockPlacementControl } from './block-placement-control.js'
import type { BlockPlacementPosition } from './block-placement.js'
import type { BlockDef } from './blocks-panel.js'
import { uiText } from './i18n.js'

export interface BlockBatchDestination {
  key: string
  position: BlockPlacementPosition
  parent: string
  previous?: string
  next?: string
}

const labels = {
  choose: ['批次加入區塊', 'Add blocks in a batch'],
  review: ['核對區塊順序', 'Review block order'],
  preview: ['預覽版面', 'Preview layout'],
  preview_title: ['預覽所選區塊', 'Preview selected blocks'],
  preview_back: ['返回區塊順序', 'Back to block order'],
  candidate_preview: ['預覽 {name}', 'Preview {name}'],
  candidate_action: ['預覽', 'Preview'],
  candidate_title: ['區塊預覽', 'Block preview'],
  candidate_back: ['返回選取', 'Back to selection'],
  candidate_add: ['加入這批', 'Add to batch'],
  candidate_selected: ['已加入這批', 'Already selected'],
  candidate_changed: [
    '這個區塊已變更，請重新開啟預覽。',
    'This block changed. Open its preview again.',
  ],
  search: ['搜尋要加入的區塊', 'Search blocks to add'],
  selected: ['已選 {count} 個區塊', '{count} selected'],
  empty: ['找不到符合的區塊。', 'No matching blocks.'],
  parent: ['加入{parent}', 'Add to {parent}'],
  previous: ['在「{name}」之後', 'After {name}'],
  next: ['在「{name}」之前', 'Before {name}'],
  changed: [
    '插入位置已變更，請核對目前位置。',
    'The insertion position changed. Review its current location.',
  ],
  reconfirm: ['確認目前位置', 'Confirm current position'],
  unavailable: ['插入位置目前無法使用。', 'The insertion position is unavailable.'],
  missing: [
    '有區塊已更新或移除，請重新選擇。',
    'A block changed or was removed. Update the selection.',
  ],
  cancel: ['取消', 'Cancel'],
  back: ['修改選取', 'Edit selection'],
  insert: ['一次加入', 'Insert together'],
  select_inserted: ['插入後選取整批', 'Select all inserted blocks'],
  failed: [
    '未能加入區塊，請核對所選區塊與位置。',
    'Could not insert the blocks. Review the selection and position.',
  ],
  up: ['上移 {name}', 'Move {name} up'],
  down: ['下移 {name}', 'Move {name} down'],
  duplicate: ['再加一份 {name}', 'Add another {name}'],
  remove: ['取消選取 {name}', 'Deselect {name}'],
  copies: ['已選 {count} 份', '{count} copies selected'],
  occurrence: ['第 {index} 份，共 {count} 份', 'copy {index} of {count}'],
} as const

const styles = `
.sigil-block-batch-dialog {
  box-sizing:border-box;inline-size:min(36rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  padding:0;overflow:auto;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:10px;
  background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#0f172a);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);color-scheme:light;
}
.sigil-block-batch-dialog.sigil-theme-dark {
  background:var(--sigil-color-surface,#1e293b);color:var(--sigil-color-text,#f1f5f9);color-scheme:dark;
}
.sigil-block-batch-dialog::backdrop {background:#0f172a70;}
.sigil-block-batch-dialog section {
  display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:10px;padding:14px;
  max-block-size:calc(100dvh - 26px);
}
.sigil-block-batch-dialog :is(h2,p,small,li) {margin:0;overflow-wrap:anywhere;}
.sigil-block-batch-dialog h2 {font-size:1.125rem;}
.sigil-block-batch-dialog h2:focus {outline:none;}
.sigil-block-batch-dialog header {display:grid;gap:6px;}
.sigil-block-batch-heading {display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;}
.sigil-block-batch-dialog .sigil-block-placement-control:not([hidden]) {
  position:relative;display:flex;align-items:center;gap:8px;
  min-inline-size:0;max-inline-size:23rem;
}
.sigil-block-batch-dialog .sigil-block-placement-control > span {flex:none;}
.sigil-block-batch-dialog .sigil-block-placement-control::after {
  content:'';position:absolute;inset-inline-end:11px;inset-block-start:calc(50% - 5px);
  width:6px;height:6px;border-right:1.5px solid;border-bottom:1.5px solid;
  margin:0;transform:rotate(45deg);pointer-events:none;
}
.sigil-block-batch-dialog .sigil-block-placement-control select {
  appearance:none;background:transparent;color:inherit;
  padding-block:4px;padding-inline:8px 26px;font:inherit;font-weight:400;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
}
.sigil-block-batch-location-recovery {
  display:flex;align-items:center;flex-wrap:wrap;gap:6px;
}
.sigil-block-batch-preview {
  min-inline-size:0;min-block-size:0;overflow:auto;overscroll-behavior:contain;
  --sigil-block-preview-height:clamp(150px,calc(100dvh - 345px),420px);
}
.sigil-block-batch-preview-tools {display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin-block-end:8px;}
.sigil-block-batch-preview-devices {display:flex;flex-wrap:wrap;gap:4px;}
.sigil-block-batch-dialog .sigil-block-batch-preview-devices button[aria-pressed=true] {
  background:var(--sigil-color-accent-soft,#eef2ff);border-color:var(--sigil-color-accent,#4338ca);
}
.sigil-block-batch-dialog.sigil-theme-dark .sigil-block-batch-preview-devices button[aria-pressed=true] {
  background:var(--sigil-color-accent-soft,#343d61);border-color:var(--sigil-color-accent,#a5b4fc);
}
.sigil-block-batch-dialog input[type=search] {
  box-sizing:border-box;width:100%;min-height:36px;margin-top:3px;padding:6px;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
  background:transparent;color:inherit;font:inherit;
}
.sigil-block-batch-dialog :is(ol,ul) {
  min-block-size:0;max-block-size:min(48dvh,26rem);overflow:auto;overscroll-behavior:contain;
  margin:0;padding:0;list-style:none;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;
}
.sigil-block-batch-dialog li + li {border-block-start:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-block-batch-dialog li {padding:6px 8px;}
.sigil-block-batch-dialog ul li:has(> label) {padding:0;}
.sigil-block-batch-dialog ul li.sigil-batch-picker-previewable {
  display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;
}
.sigil-block-batch-dialog ul li.sigil-batch-picker-previewable > button {margin:6px;}
.sigil-block-batch-dialog li > label {
  display:flex;align-items:center;gap:8px;padding:8px;box-sizing:border-box;cursor:pointer;
}
.sigil-block-batch-dialog li > label:has(input:checked) {background:var(--sigil-color-accent-soft,#6366f123);}
.sigil-block-batch-dialog input[type=checkbox] {margin:0;accent-color:var(--sigil-color-accent,#4338ca);}
.sigil-block-batch-dialog .sigil-block-batch-copy {flex:1;min-inline-size:0;}
.sigil-block-batch-dialog small {display:block;color:var(--sigil-color-muted,#64748b);}
.sigil-block-batch-dialog.sigil-theme-dark small {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-block-batch-dialog :is(ol li,footer,.sigil-block-batch-actions) {
  display:flex;align-items:center;flex-wrap:wrap;gap:6px;
}
.sigil-block-batch-dialog footer {justify-content:space-between;}
.sigil-block-batch-dialog .sigil-block-batch-select:not([hidden]) {
  display:flex;align-items:center;gap:8px;flex-basis:100%;min-block-size:30px;cursor:pointer;
}
.sigil-block-batch-select input {margin:0;accent-color:var(--sigil-color-accent,#4338ca);}
.sigil-block-batch-dialog .sigil-block-batch-actions {margin-inline-start:auto;}
.sigil-block-batch-dialog .sigil-block-batch-row-actions {gap:8px;}
.sigil-block-batch-dialog button {
  box-sizing:border-box;min-height:36px;min-width:36px;padding:4px 8px;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
  background:transparent;color:inherit;font:inherit;cursor:pointer;
}
.sigil-block-batch-dialog button.sigil-block-batch-primary:not(:disabled) {background:#4338ca;color:#fff;border-color:transparent;}
.sigil-block-batch-dialog.sigil-theme-dark button.sigil-block-batch-primary:not(:disabled) {background:#a5b4fc;color:#111827;}
.sigil-block-batch-dialog button:disabled {opacity:.5;cursor:default;}
.sigil-block-batch-dialog :is(button,input,select,ol,ul):focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:-2px;}
.sigil-block-batch-dialog [hidden] {display:none;}
@media (pointer:coarse), (max-width:480px) {
  .sigil-block-batch-dialog :is(button,input[type=search],li > label) {min-height:44px;min-width:44px;}
  .sigil-block-batch-dialog .sigil-block-batch-select:not([hidden]) {min-block-size:44px;}
}
@media (max-width:480px) {
  .sigil-block-batch-dialog ol .sigil-block-batch-copy {flex-basis:100%;}
}
@media (max-height:410px) {.sigil-block-batch-dialog section {max-block-size:none;}}
`

export function openBlockBatchDialog(options: {
  mount: HTMLElement
  trigger: HTMLButtonElement
  canvasFrame?: HTMLIFrameElement
  query: string
  resultDefinitions(query: string): readonly BlockDef[]
  isCurrent(def: BlockDef): boolean
  describe(def: BlockDef): string | undefined
  initialPosition: BlockPlacementPosition
  positions(): readonly BlockPlacementPosition[]
  destination(position: BlockPlacementPosition): BlockBatchDestination | undefined
  canSelectInserted?: boolean
  insert(
    blocks: readonly BlockDef[],
    destination: BlockBatchDestination,
    selectInserted: boolean,
  ): string | boolean
  onClose(): void
  i18n?: I18n
}) {
  const { mount, trigger, i18n } = options
  const doc = mount.ownerDocument
  const touch = doc.defaultView?.matchMedia('(pointer:coarse), (max-width:480px)').matches
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const language = /^en(?:-|$)/i.test(locale) ? 1 : 0
  const text = (key: keyof typeof labels) =>
    uiText(i18n, 'blocks.batch_' + key, labels[key][language])
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-block-batch-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const section = doc.createElement('section')
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = `sigil-block-batch-${createId()}`
  title.tabIndex = -1
  dialog.setAttribute('aria-labelledby', title.id)
  const heading = doc.createElement('div')
  heading.className = 'sigil-block-batch-heading'
  const showPreview = doc.createElement('button')
  showPreview.type = 'button'
  showPreview.textContent = text('preview')
  heading.append(title, showPreview)
  const location = doc.createElement('p')
  location.id = title.id + '-container'
  const neighbours = doc.createElement('small')
  neighbours.id = title.id + '-neighbours'
  const positionControl = createBlockPlacementControl({
    document: doc,
    i18n,
    onChange(next) {
      if (closed || applying) return
      position = next
      const destination = options.destination(next)
      if (reviewed && destination) reviewed = destination
      failed = ''
      refresh()
    },
  })
  const searchLabel = doc.createElement('label')
  positionControl.select.setAttribute('aria-describedby', `${location.id} ${neighbours.id}`)
  searchLabel.textContent = text('search')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  search.spellcheck = false
  search.value = options.query
  searchLabel.append(search)
  const notice = doc.createElement('p')
  notice.setAttribute('role', 'alert')
  const reconfirm = doc.createElement('button')
  reconfirm.type = 'button'
  reconfirm.textContent = text('reconfirm')
  const recovery = doc.createElement('div')
  recovery.className = 'sigil-block-batch-location-recovery'
  recovery.append(notice, reconfirm)
  header.append(heading, positionControl.el, location, neighbours, searchLabel, recovery)
  const picker = doc.createElement('ul')
  const order = doc.createElement('ol')
  const previewStage = doc.createElement('div')
  previewStage.className = 'sigil-block-batch-preview'
  picker.setAttribute('role', 'list')
  order.setAttribute('role', 'list')
  const footer = doc.createElement('footer')
  const selectInsertedLabel = doc.createElement('label')
  selectInsertedLabel.className = 'sigil-block-batch-select'
  const selectInserted = doc.createElement('input')
  selectInserted.type = 'checkbox'
  selectInsertedLabel.append(selectInserted, text('select_inserted'))
  const count = doc.createElement('p')
  count.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-block-batch-actions'
  const back = doc.createElement('button')
  const apply = doc.createElement('button')
  back.type = apply.type = 'button'
  apply.className = 'sigil-block-batch-primary'
  actions.append(back, apply)
  footer.append(selectInsertedLabel, count, actions)
  section.append(header, picker, order, previewStage, footer)
  dialog.append(style, section)

  let picked: BlockDef[] = []
  let reviewed: BlockBatchDestination | undefined
  let offeredDestination: BlockBatchDestination | undefined
  let position = options.initialPosition
  let failed = ''
  let applying = false
  let closed = false
  type CandidatePreview = { kind: 'candidate'; def: BlockDef; scrollTop: number }
  let previewMode: { kind: 'batch' } | CandidatePreview | undefined
  let previewDevice: ResponsiveDevice = touch ? 'mobile' : 'desktop'
  let preview: ReturnType<typeof createBlockBatchPreview>

  function quantities(blocks: readonly BlockDef[]): Map<string, number> {
    const counts = new Map<string, number>()
    for (const { id } of blocks) counts.set(id, (counts.get(id) ?? 0) + 1)
    return counts
  }

  function candidateName(def: BlockDef) {
    return [def.label, options.describe(def)].filter(Boolean).join(' · ')
  }

  function copy(def: BlockDef, quantity?: string) {
    const el = doc.createElement('span')
    el.className = 'sigil-block-batch-copy'
    const name = doc.createElement('strong')
    name.textContent = def.label
    el.append(name)
    const detail = options.describe(def)
    if (def.category || quantity) {
      const category = doc.createElement('small')
      category.textContent = [def.category, quantity].filter(Boolean).join(' · ')
      el.append(category)
    }
    if (detail && detail !== def.category) {
      const summary = doc.createElement('small')
      summary.textContent = detail
      el.append(summary)
    }
    return el
  }

  function choose(def: BlockDef, checked: boolean) {
    if (!checked) picked = picked.filter((item) => item.id !== def.id)
    else if (picked.some((item) => item.id === def.id)) {
      picked = picked.map((item) => (item.id === def.id ? def : item))
    } else picked.push(def)
    failed = ''
  }

  function renderPicker() {
    const scrollTop = picker.scrollTop
    const active = doc.activeElement
    const focusedId =
      active instanceof HTMLInputElement && picker.contains(active)
        ? active.dataset.blockId
        : undefined
    let focus: HTMLInputElement | undefined
    const selected = quantities(picked.filter(options.isCurrent))
    const rows = options.resultDefinitions(search.value).map((def) => {
      const row = doc.createElement('li')
      const label = doc.createElement('label')
      const check = doc.createElement('input')
      check.type = 'checkbox'
      check.dataset.blockId = def.id
      if (focusedId === def.id) focus = check
      const count = selected.get(def.id) ?? 0
      check.checked = count > 0
      check.addEventListener('change', () => {
        choose(def, check.checked)
        refresh()
        renderPicker()
      })
      label.append(
        check,
        copy(def, count > 1 ? text('copies').replace('{count}', String(count)) : undefined),
      )
      row.append(label)
      if (def.preview) {
        const open = doc.createElement('button')
        open.type = 'button'
        open.dataset.candidatePreview = def.id
        open.textContent = text('candidate_action')
        open.setAttribute(
          'aria-label',
          text('candidate_preview').replace('{name}', () => candidateName(def)),
        )
        open.addEventListener('click', () => {
          if (closed || previewMode || !options.isCurrent(def)) return
          enterPreview({ kind: 'candidate', def, scrollTop: picker.scrollTop }, [def])
        })
        row.classList.add('sigil-batch-picker-previewable')
        row.append(open)
      }
      return row
    })
    if (!rows.length) {
      const empty = doc.createElement('li')
      empty.textContent = text('empty')
      rows.push(empty)
    }
    picker.replaceChildren(...rows)
    picker.scrollTop = scrollTop
    if (focusedId) (focus ?? search).focus({ preventScroll: true })
  }

  function renderOrder(focusIndex?: number, focusAction?: 'up' | 'down' | 'duplicate' | 'remove') {
    const scrollTop = order.scrollTop
    const counts = quantities(picked)
    const occurrences = new Map<string, number>()
    let focus: HTMLButtonElement | undefined
    order.replaceChildren(
      ...picked.map((def, index) => {
        const row = doc.createElement('li')
        const copies = counts.get(def.id)!
        const occurrence = (occurrences.get(def.id) ?? 0) + 1
        occurrences.set(def.id, occurrence)
        const copyNumber =
          copies > 1
            ? text('occurrence')
                .replace('{index}', String(occurrence))
                .replace('{count}', String(copies))
            : undefined
        const description = candidateName(def)
        const name = copyNumber ? `${description} (${copyNumber})` : description
        const buttons = doc.createElement('div')
        buttons.className = 'sigil-block-batch-actions sigil-block-batch-row-actions'
        for (const [action, symbol, offset] of [
          ['up', '↑', -1],
          ['down', '↓', 1],
          ['duplicate', '+', 1],
          ['remove', '×', 0],
        ] as const) {
          const button = doc.createElement('button')
          button.type = 'button'
          button.textContent = symbol
          const caption = text(action).replace('{name}', () => name)
          button.setAttribute('aria-label', caption)
          button.title = caption
          const target = index + offset
          if (action === 'duplicate') {
            button.dataset.duplicateIndex = String(index)
            button.disabled = !options.isCurrent(def)
          } else button.disabled = target < 0 || target >= picked.length
          button.addEventListener('click', () => {
            if (action === 'remove') picked.splice(index, 1)
            else if (action === 'duplicate') {
              if (!options.isCurrent(def)) return refresh()
              picked.splice(target, 0, def)
            } else [picked[index], picked[target]] = [picked[target]!, def]
            failed = ''
            if (!picked.length) showPicker()
            else renderOrder(Math.min(target, picked.length - 1), action)
            refresh()
          })
          if (focusIndex === index && !button.disabled && (focusAction === action || !focus))
            focus = button
          buttons.append(button)
        }
        row.append(copy(def, copyNumber), buttons)
        return row
      }),
    )
    order.scrollTop = scrollTop
    if (focus) {
      focus.focus({ preventScroll: true })
      const item = focus.getBoundingClientRect()
      const viewport = order.getBoundingClientRect()
      if (item.top < viewport.top) order.scrollTop += item.top - viewport.top
      else if (item.bottom > viewport.bottom) order.scrollTop += item.bottom - viewport.bottom
    }
  }

  function refresh() {
    if (closed) return
    const destination = options.destination(position)
    const positions = reviewed || !destination ? options.positions() : []
    const changed = !!reviewed && reviewed.key !== destination?.key
    offeredDestination = changed ? destination : undefined
    const missing = picked.some((def) => !options.isCurrent(def))
    const lostPreview =
      previewMode?.kind === 'batch' ? missing : !!previewMode && !options.isCurrent(previewMode.def)
    if (lostPreview) {
      if (previewMode?.kind === 'candidate') failed = text('candidate_changed')
      removePreview()
    }
    const candidate = previewMode?.kind === 'candidate' ? previewMode.def : undefined
    if (reviewed)
      for (const button of order.querySelectorAll<HTMLButtonElement>('[data-duplicate-index]')) {
        const def = picked[Number(button.dataset.duplicateIndex)]
        button.disabled = !def || !options.isCurrent(def)
      }
    const shown = destination ?? reviewed
    location.textContent = candidate
      ? candidate.label
      : shown
        ? text('parent').replace('{parent}', () => shown.parent)
        : ''
    neighbours.textContent = candidate
      ? (options.describe(candidate) ?? candidate.category ?? '')
      : shown
        ? [
            shown.previous && text('previous').replace('{name}', () => shown.previous!),
            shown.next && text('next').replace('{name}', () => shown.next!),
          ]
            .filter(Boolean)
            .join(' · ')
        : ''
    neighbours.hidden = !neighbours.textContent
    const message = candidate
      ? failed
      : !destination
        ? text('unavailable')
        : changed
          ? text('changed')
          : missing
            ? text('missing')
            : failed
    if (notice.textContent !== message) notice.textContent = message
    notice.hidden = !message
    reconfirm.hidden = !offeredDestination
    reconfirm.disabled = applying
    recovery.hidden = !message && !offeredDestination
    count.textContent = text('selected').replace('{count}', String(picked.length))
    const chosen =
      !!candidate && picked.some((item) => item.id === candidate.id && options.isCurrent(item))
    title.textContent = text(
      candidate
        ? 'candidate_title'
        : previewMode
          ? 'preview_title'
          : reviewed
            ? 'review'
            : 'choose',
    )
    searchLabel.hidden = picker.hidden = !!reviewed || !!candidate
    positionControl.el.hidden =
      !!candidate || !positions.length || (positions.length === 1 && positions[0] === position)
    positionControl.refresh(positions, position)
    showPreview.hidden = !reviewed || !!previewMode
    selectInsertedLabel.hidden = !options.canSelectInserted || !reviewed || picked.length < 2
    showPreview.disabled = missing
    order.hidden = !reviewed || !!previewMode
    previewStage.hidden = !previewMode
    back.textContent = text(
      candidate ? 'candidate_back' : previewMode ? 'preview_back' : reviewed ? 'back' : 'cancel',
    )
    apply.textContent = text(
      candidate
        ? chosen
          ? 'candidate_selected'
          : 'candidate_add'
        : reviewed
          ? 'insert'
          : 'review',
    )
    apply.disabled = candidate
      ? chosen || applying
      : !destination || !picked.length || changed || (missing && !!reviewed) || applying
    if (lostPreview) title.focus({ preventScroll: true })
  }

  function showPicker() {
    reviewed = undefined
    failed = ''
    refresh()
    renderPicker()
    search.focus({ preventScroll: true })
  }

  function finish(restoreFocus = true) {
    if (closed) return
    closed = true
    removePreview()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose()
    if (restoreFocus && trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
  }

  function goBack() {
    if (previewMode) {
      const previous = previewMode
      removePreview()
      refresh()
      if (previous.kind === 'batch') showPreview.focus({ preventScroll: true })
      else {
        renderPicker()
        picker.scrollTop = previous.scrollTop
        const trigger = [
          ...picker.querySelectorAll<HTMLButtonElement>('[data-candidate-preview]'),
        ].find((button) => button.dataset.candidatePreview === previous.def.id)
        ;(trigger ?? search).focus({ preventScroll: true })
      }
    } else if (reviewed) showPicker()
    else finish()
  }

  function removePreview() {
    previewMode = undefined
    preview?.destroy()
    preview = undefined
  }

  function enterPreview(mode: NonNullable<typeof previewMode>, blocks: readonly BlockDef[]) {
    previewMode = mode
    refresh()
    preview = createBlockBatchPreview({
      host: previewStage,
      picked: blocks,
      device: previewDevice,
      canvasFrame: options.canvasFrame,
      i18n,
      isCurrent: options.isCurrent,
      isOpen: () => !closed && previewMode === mode,
      onDevice(device) {
        previewDevice = device
      },
    })
    if (!closed && previewMode === mode) title.focus({ preventScroll: true })
  }

  showPreview.addEventListener('click', () => {
    if (closed || !reviewed || previewMode || picked.some((def) => !options.isCurrent(def))) return
    enterPreview({ kind: 'batch' }, picked.slice())
  })

  search.addEventListener('input', () => {
    renderPicker()
    picker.scrollTop = 0
  })
  search.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !search.value || event.isComposing || event.keyCode === 229)
      return
    event.preventDefault()
    event.stopPropagation()
    search.value = ''
    renderPicker()
    picker.scrollTop = 0
  })
  back.addEventListener('click', goBack)
  selectInserted.addEventListener('change', () => {
    failed = ''
    refresh()
  })
  reconfirm.addEventListener('click', () => {
    if (!offeredDestination || applying || closed) return
    const latest = options.destination(position)
    if (latest?.key !== offeredDestination.key) return refresh()
    reviewed = latest
    failed = ''
    refresh()
    ;(apply.disabled ? title : apply).focus({ preventScroll: true })
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    goBack()
  })
  dialog.addEventListener('keydown', (event) => {
    if (
      event.key !== 'Escape' ||
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229
    )
      return
    event.stopPropagation()
    if (event.target instanceof HTMLSelectElement) return
    event.preventDefault()
    goBack()
  })
  dialog.addEventListener('close', () => finish())
  apply.addEventListener('click', () => {
    if (applying || closed) return
    if (previewMode?.kind === 'candidate') {
      const { def } = previewMode
      if (!options.isCurrent(def)) return refresh()
      choose(def, true)
      goBack()
      return
    }
    if (!picked.length) return
    const destination = options.destination(position)
    if (!destination) return refresh()
    if (!reviewed) {
      reviewed = destination
      refresh()
      renderOrder()
      order.scrollTop = 0
      title.focus({ preventScroll: true })
      return
    }
    if (reviewed.key !== destination.key || picked.some((def) => !options.isCurrent(def)))
      return refresh()
    applying = true
    let result: string | boolean
    try {
      result = options.insert(
        picked.slice(),
        reviewed,
        !selectInsertedLabel.hidden && selectInserted.checked,
      )
    } catch {
      result = false
    } finally {
      applying = false
    }
    if (result === true) finish(false)
    else {
      failed = result || text('failed')
      refresh()
    }
  })
  const focus = touch ? title : search
  focus.autofocus = true
  mount.append(dialog)
  refresh()
  renderPicker()
  dialog.showModal()
  focus.focus({ preventScroll: true })
  return {
    close: finish,
    refresh,
    reload() {
      refresh()
      if (!reviewed) renderPicker()
    },
  }
}
