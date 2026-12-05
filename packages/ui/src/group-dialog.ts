import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { subscribeLocale } from './i18n.js'
import {
  getGroupCandidates,
  getSelectedGroup,
  groupComponents,
  groupSelectedComponents,
  isValidGroupName,
  type GroupOptions,
} from './group-components.js'
import { attribute } from './link-destination.js'

interface GroupDialogOptions {
  engine: Engine
  id: string
  trigger?: HTMLElement | null
  i18n?: I18n
  registry?: TypeRegistry
  richText?: Pick<RichTextResolver, 'supports'>
  selectedIds?: readonly string[]
  onClose?: (groupId?: string) => void
}

const captions = {
  title: ['組成容器', 'Group into container'],
  name: ['容器名稱', 'Container name'],
  default_name: ['容器', 'Container'],
  start: ['起始元件', 'Start component'],
  placement: ['容器位置', 'Container position'],
  placement_at: ['放在「{name}」原本的位置', 'At the original position of “{name}”'],
  skipped: [
    '中間 {count} 個未選元件會留在容器後方',
    '{count} unselected components between the chosen layers will stay after the container',
  ],
  skipped_one: [
    '中間 1 個未選元件會留在容器後方',
    'The unselected component between the chosen layers will stay after the container',
  ],
  end: ['結束元件', 'End component'],
  layout: ['容器排列', 'Container layout'],
  flow: ['一般排列', 'Normal flow'],
  row: ['水平排列', 'Horizontal'],
  column: ['垂直排列', 'Vertical'],
  count: ['{count} 個元件', 'Components ({count})'],
  search: ['搜尋結束元件', 'Find end component'],
  more: ['顯示更多元件', 'Show more components'],
  empty: ['沒有符合的元件', 'No matching components'],
  range_changed: [
    '範圍已變更，請重新選擇結束元件。',
    'The range changed. Choose the end component again.',
  ],
  choose_end: ['選擇結束元件', 'Choose an end component'],
  invalid_name: [
    '名稱最多 500 個 UTF-8 位元組，請移除控制字元或縮短名稱。',
    'Use up to 500 UTF-8 bytes and remove control characters.',
  ],
  retry: [
    '暫時無法完成操作。設定已保留，請再試一次。',
    'Could not complete this action. Your settings are still here. Try again.',
  ],
  changed: [
    '編輯狀態已變更。請關閉視窗並確認畫布上的內容。',
    'The editing state changed. Close this dialog and check the canvas.',
  ],
  selection_changed: [
    '頁面已變更，請關閉後重新確認選取和容器位置。',
    'The page changed. Close the dialog and review the selection and container position.',
  ],
  confirm: ['建立容器', 'Create container'],
  cancel: ['取消', 'Cancel'],
} as const
const limit = 40

const styles = `
.sigil-group-dialog {
  color-scheme: light; --group-bg: var(--sigil-color-surface, #fff); --group-text: var(--sigil-color-text,#172033);
  --group-muted: var(--sigil-color-muted,#475569); --group-border: var(--sigil-color-border-strong,#94a3b8);
  --group-accent: var(--sigil-color-accent,#4f46e5); --group-soft: var(--sigil-color-accent-soft,#eef2ff);
  --group-on-accent:#fff;
  box-sizing: border-box; inline-size:min(30rem,calc(100% - 2rem)); max-inline-size:100%; max-block-size:calc(100dvh - 2rem);
  overflow:auto; overscroll-behavior:contain; padding:0; color:var(--group-text); background:var(--group-bg);
  border:1px solid var(--group-border); border-radius:var(--sigil-radius-md,10px); box-shadow:0 16px 48px #0f172a33;
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-group-dialog.sigil-theme-dark {
  color-scheme:dark; --group-bg:var(--sigil-color-surface,#1e293b); --group-text:var(--sigil-color-text,#f1f5f9);
  --group-muted:var(--sigil-color-muted,#b6c2d3); --group-border:var(--sigil-color-border-strong,#596980);
  --group-accent:var(--sigil-color-accent,#a5b4fc); --group-soft:var(--sigil-color-accent-soft,#343557); --group-on-accent:#111827;
}
.sigil-group-dialog::backdrop { background:#0f172a70; }
.sigil-group-dialog [hidden] { display:none; }
.sigil-group-panel { display:grid; grid-template-columns:minmax(0,1fr); gap:12px; padding:16px; }
.sigil-group-panel h2 { font-size:1.125rem; margin:0; line-height:1.3; }
.sigil-group-start,.sigil-group-message,.sigil-group-preview { margin:0; overflow-wrap:anywhere; }
.sigil-group-start,.sigil-group-range { color:var(--group-muted); }
.sigil-group-start strong { color:var(--group-text); }
.sigil-group-field { display:grid; grid-template-columns:minmax(0,1fr); gap:4px; font-weight:600; }
.sigil-group-dialog :is(button,input,select) {
  box-sizing:border-box; min-block-size:36px; padding:5px 9px; border:1px solid var(--group-border); border-radius:6px;
  color:inherit; background:var(--group-bg); font:inherit; font-weight:400;
}
.sigil-group-field :is(input,select) { inline-size:100%; min-inline-size:0; }
.sigil-group-field select { appearance:none; grid-area:2 / 1; padding-inline-end:1.75rem; }
.sigil-group-field:has(select)::after {
  content:''; grid-area:2 / 1; place-self:center end; inline-size:.4rem; block-size:.4rem; margin-inline-end:.75rem;
  border:solid currentColor; border-width:0 1.5px 1.5px 0; transform:translateY(-.1rem) rotate(45deg); pointer-events:none;
}
.sigil-group-dialog button { cursor:pointer; }
.sigil-group-dialog button:disabled { opacity:.55; cursor:default; }
.sigil-group-dialog :is(input,select,button):focus-visible { outline:2px solid var(--sigil-color-focus,var(--group-accent)); outline-offset:2px; }
.sigil-group-preview { display:grid; min-inline-size:0; gap:2px; padding:8px 10px; background:var(--group-soft); border-inline-start:3px solid var(--group-accent); border-radius:5px; }
.sigil-group-actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; }
.sigil-group-dialog .sigil-group-confirm:not(:disabled) { background:var(--group-accent); color:var(--group-on-accent); border-color:var(--group-accent); }
@media (pointer:coarse),(max-width:900px) {
  .sigil-group-dialog :is(button,input,select) { min-block-size:44px; }
  .sigil-group-field :is(input,select) { font-size:1rem; }
}
@media(max-width:480px) {
  .sigil-group-dialog { scroll-padding-block-end:60px; }
  .sigil-group-panel { gap:9px; padding:12px; }
  .sigil-group-field { grid-template-columns:minmax(0,2fr) minmax(0,3fr); gap:8px; align-items:center; }
  .sigil-group-field select,.sigil-group-field:has(select)::after { grid-area:1 / 2; }
  .sigil-group-actions { position:sticky; inset-block-end:0; background:var(--group-bg); padding-block:6px; border-block-start:1px solid var(--group-border); }
}
`

function componentName(node: ComponentNode): string {
  return (
    node.name?.trim() ||
    attribute(node, 'aria-label')?.trim() ||
    attribute(node, 'alt')?.trim() ||
    node.content?.trim().slice(0, 64) ||
    attribute(node, 'id') ||
    node.shortcode?.name ||
    node.tagName ||
    node.type
  )
}

export function openGroupDialog(opts: GroupDialogOptions): () => void {
  const { engine, id, richText, registry, i18n } = opts
  const doc = opts.trigger?.ownerDocument ?? document
  const trigger = opts.trigger ?? (doc.activeElement as HTMLElement | null)
  const origin = trigger?.closest<HTMLElement>('[role=tree],[role=toolbar]') ?? trigger
  const reviewed = engine.getTree()
  const selectedIds = opts.selectedIds?.slice()
  const fixed =
    selectedIds && engine.wrapSelectedChildren
      ? getSelectedGroup(reviewed, id, selectedIds, richText, registry)
      : undefined
  const initial = selectedIds ? fixed : getGroupCandidates(reviewed, id, richText, registry)
  if (!initial || engine.getSelection() !== id || trigger?.closest('[inert]')) {
    opts.onClose?.()
    return () => {}
  }
  const parentId = initial.parent.id
  let candidates = initial
  let endId = id
  let expectedIds = [id]
  let stale = false
  let closed = false
  let submitting = false
  let changedDuringSubmit = false
  let failure: 'retry' | 'changed' | 'selection_changed' | undefined
  let composing = false
  let dirtyName = false
  let optionLimit = limit
  let pending = false
  const names = new Map<string, string>()
  const events = new AbortController()
  const { signal } = events
  function t(key: keyof typeof captions) {
    const full = 'group.' + key
    const translated = i18n?.t(full)
    if (translated && translated !== full) return translated
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0]
  }
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-group-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger?.closest('.sigil-theme-dark'))
  dialog.setAttribute('role', 'dialog')
  dialog.setAttribute('aria-modal', 'true')
  const style = doc.createElement('style')
  style.textContent = styles
  const form = doc.createElement('form')
  form.className = 'sigil-group-panel'
  const title = doc.createElement('h2')
  title.id = 'sigil-group-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const start = doc.createElement('p')
  start.className = 'sigil-group-start'
  const startCaption = doc.createElement('strong')
  const startName = doc.createTextNode('')
  start.append(startCaption, '　', startName)
  function field(control: HTMLInputElement | HTMLSelectElement) {
    const label = doc.createElement('label')
    label.className = 'sigil-group-field'
    const caption = doc.createElement('span')
    label.append(caption, control)
    return { label, caption }
  }
  const name = doc.createElement('input')
  name.type = 'text'
  name.className = 'sigil-group-name'
  const nameField = field(name)
  const nameError = doc.createElement('p')
  nameError.className = 'sigil-group-message'
  nameError.id = title.id + '-error'
  nameError.setAttribute('role', 'status')
  const search = doc.createElement('input')
  search.type = 'search'
  const searchField = field(search)
  const end = doc.createElement('select')
  end.className = 'sigil-group-end'
  const endField = field(end)
  const more = doc.createElement('button')
  more.type = 'button'
  const layout = doc.createElement('select')
  layout.className = 'sigil-group-layout'
  const layoutField = field(layout)
  const preview = doc.createElement('p')
  preview.className = 'sigil-group-preview'
  preview.setAttribute('role', 'status')
  preview.setAttribute('aria-atomic', 'true')
  const count = doc.createElement('strong')
  const summary = doc.createElement('span')
  summary.className = 'sigil-group-range'
  const skipped = doc.createElement('span')
  skipped.className = 'sigil-group-range'
  skipped.hidden = true
  preview.append(count, summary, skipped)
  const alert = doc.createElement('p')
  alert.className = 'sigil-group-message'
  alert.setAttribute('role', 'alert')
  alert.hidden = true
  const actions = doc.createElement('div')
  actions.className = 'sigil-group-actions'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const confirm = doc.createElement('button')
  confirm.type = 'submit'
  confirm.className = 'sigil-group-confirm'
  actions.append(cancel, confirm)
  form.append(
    title,
    start,
    nameField.label,
    nameError,
    searchField.label,
    endField.label,
    more,
    layoutField.label,
    preview,
    alert,
    actions,
  )
  dialog.append(style, form)
  doc.body.append(dialog)
  function option(value: string, caption: string) {
    const e = doc.createElement('option')
    e.value = value
    e.textContent = caption
    return e
  }
  function range() {
    if (fixed) return fixed.members
    const endIndex = candidates.siblings.findIndex((node) => node.id === endId)
    if (endIndex < 0) return []
    const from = Math.min(candidates.startIndex, endIndex)
    const to = Math.max(candidates.startIndex, endIndex)
    return candidates.siblings.slice(from, to + 1)
  }
  function needsReview() {
    return failure === 'changed' || failure === 'selection_changed'
  }
  function validity() {
    const valid = isValidGroupName(name.value)
    nameError.hidden = valid
    if (valid) {
      name.removeAttribute('aria-invalid')
      name.removeAttribute('aria-describedby')
    } else {
      name.setAttribute('aria-invalid', 'true')
      name.setAttribute('aria-describedby', nameError.id)
    }
    confirm.disabled = needsReview() || !valid || (!fixed && (!endId || end.disabled))
  }
  function showFailure(reason: typeof failure) {
    failure = reason
    alert.hidden = !reason
    alert.textContent = reason ? t(reason) : ''
    if (needsReview()) {
      name.disabled = search.disabled = more.disabled = end.disabled = layout.disabled = true
      cancel.focus({ preventScroll: true })
    }
    validity()
  }
  function showPreview() {
    const nodes = range()
    count.textContent = nodes.length
      ? t('count').replace('{count}', String(nodes.length))
      : t(stale ? 'range_changed' : 'choose_end')
    const displayed =
      nodes.length <= 4
        ? nodes.map((node) => names.get(node.id))
        : [names.get(nodes[0]!.id), '…', names.get(nodes.at(-1)!.id)]
    summary.textContent = displayed.join(' · ')
    summary.hidden = !displayed.length
    skipped.hidden = !fixed?.skipped.length
    if (fixed?.skipped.length) {
      const remaining = fixed.skipped.length
      const labels = fixed.skipped.slice(0, 2).map((node) => names.get(node.id))
      if (remaining > labels.length) labels.push('…')
      const caption = t(remaining === 1 ? 'skipped_one' : 'skipped').replace(
        '{count}',
        String(remaining),
      )
      skipped.textContent = [caption, ...labels].join(' · ')
    }
    validity()
  }
  function renderOptions() {
    const needle = search.value.trim().normalize('NFKC').toLowerCase()
    const all = candidates.siblings
    const occurrences = new Map<string, number>()
    names.clear()
    for (const node of all) {
      const name = componentName(node)
      const occurrence = (occurrences.get(name) ?? 0) + 1
      occurrences.set(name, occurrence)
      names.set(node.id, occurrence === 1 ? name : name + ' · ' + occurrence)
    }
    if (fixed) {
      startName.data = t('placement_at').replace('{name}', () => names.get(fixed.members[0]!.id)!)
      searchField.label.hidden = endField.label.hidden = more.hidden = true
      showPreview()
      return
    }
    startName.data = names.get(id)!
    const filtered = needle
      ? all.filter((node) =>
          (componentName(node) + ' ' + node.id).normalize('NFKC').toLowerCase().includes(needle),
        )
      : all
    const visible = filtered.filter((node, index) => index < optionLimit || node.id === endId)
    const options = visible.map((node) => option(node.id, names.get(node.id)!))
    if (!visible.some((node) => node.id === endId)) {
      options.unshift(option('', t(filtered.length ? 'choose_end' : 'empty')))
    }
    end.replaceChildren(...options)
    end.value = endId
    if (end.selectedIndex < 0) end.value = ''
    end.disabled = failure === 'changed' || !filtered.length
    more.hidden = visible.length >= filtered.length
    searchField.label.hidden = all.length <= limit && !search.value
    showPreview()
  }
  function refresh() {
    if (closed || needsReview()) return false
    if (
      (origin && !origin.isConnected) ||
      origin?.closest('[inert]') ||
      trigger?.closest('[inert]')
    ) {
      finish()
      return false
    }
    if (fixed) {
      if (reviewed === engine.getTree() && engine.getSelection() === id) return true
      showFailure('selection_changed')
      return false
    }
    let next: ReturnType<typeof getGroupCandidates>
    try {
      next =
        engine.getSelection() === id
          ? getGroupCandidates(engine.getTree(), id, richText, registry)
          : null
    } catch {
      showFailure('retry')
      return false
    }
    if (!next || next.parent.id !== parentId) {
      finish()
      return false
    }
    candidates = next
    if (failure === 'retry') showFailure(undefined)
    const actual = range()
    if (
      endId &&
      (actual.length !== expectedIds.length || actual.some((node, i) => node.id !== expectedIds[i]))
    ) {
      endId = ''
      expectedIds = []
      stale = true
    }
    renderOptions()
    return true
  }
  function translate() {
    title.textContent = t('title')
    startCaption.textContent = t(fixed ? 'placement' : 'start')
    nameField.caption.textContent = t('name')
    if (!dirtyName && !composing) name.value = t('default_name')
    name.placeholder = t('default_name')
    nameError.textContent = t('invalid_name')
    endField.caption.textContent = t('end')
    searchField.caption.textContent = t('search')
    layoutField.caption.textContent = t('layout')
    const current = layout.value || 'flow'
    layout.replaceChildren(
      ...(['flow', 'row', 'column'] as const).map((value) => option(value, t(value))),
    )
    layout.value = current
    more.textContent = t('more')
    confirm.textContent = t('confirm')
    cancel.textContent = t('cancel')
    if (failure) alert.textContent = t(failure)
    renderOptions()
  }
  function finish(groupId?: string) {
    if (closed) return
    closed = true
    events.abort()
    stopEngine()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    const restore = trigger?.isConnected ? trigger : origin
    if (restore?.isConnected && !restore.closest('[hidden],[inert]')) {
      const row =
        trigger?.getAttribute('role') === 'treeitem' && restore !== trigger
          ? Array.from(restore.querySelectorAll<HTMLElement>('[role=treeitem]')).find(
              (el) => el.dataset.layerId === id,
            )
          : undefined
      const next = row ?? restore
      next.focus?.({ preventScroll: true })
    }
    opts.onClose?.(groupId)
  }
  const stopEngine = engine.subscribe((event) => {
    if (closed) return
    if (submitting) {
      changedDuringSubmit = true
      return
    }
    if (event.type === 'selection' && event.id !== id) {
      finish()
      return
    }
    if (pending || (event.type !== 'patch' && event.type !== 'tree')) return
    pending = true
    queueMicrotask(() => {
      pending = false
      if (!closed) refresh()
    })
  })
  const stopLocale = subscribeLocale(i18n, translate)
  end.addEventListener(
    'change',
    () => {
      endId = end.value
      expectedIds = range().map((node) => node.id)
      stale = false
      showPreview()
    },
    { signal },
  )
  function searchEndpoints() {
    if (composing) return
    optionLimit = limit
    endId = ''
    expectedIds = []
    stale = false
    renderOptions()
  }
  search.addEventListener('input', searchEndpoints, { signal })
  more.addEventListener(
    'click',
    () => {
      optionLimit += limit
      renderOptions()
      end.focus()
    },
    { signal },
  )
  name.addEventListener(
    'input',
    () => {
      dirtyName = true
      if (!composing) validity()
    },
    { signal },
  )
  for (const input of [name, search]) {
    input.addEventListener(
      'compositionstart',
      () => {
        composing = true
      },
      { signal },
    )
    input.addEventListener(
      'compositionend',
      () => {
        composing = false
        if (input === search) searchEndpoints()
        else validity()
      },
      { signal },
    )
  }
  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault()
      if (composing || submitting || !refresh() || confirm.disabled) return
      const choice = layout.value
      if (choice !== 'flow' && choice !== 'row' && choice !== 'column') return
      submitting = true
      changedDuringSubmit = false
      let before: ComponentNode | undefined
      let groupId: string | null
      try {
        before = engine.getTree()
        const options: GroupOptions = {
          name: name.value.trim() || t('default_name'),
          layout: choice,
          richText,
          registry,
          expectedParentId: parentId,
          expectedIds,
        }
        groupId = selectedIds
          ? groupSelectedComponents(engine, reviewed, id, selectedIds, options)
          : groupComponents(engine, id, endId, options)
      } catch {
        let unchanged = false
        try {
          unchanged =
            !changedDuringSubmit && before === engine.getTree() && id === engine.getSelection()
        } catch {
          // A host that cannot report the document cannot safely retry this edit.
        }
        showFailure(unchanged ? 'retry' : 'changed')
        return
      } finally {
        submitting = false
      }
      if (closed) return
      if (groupId) finish(groupId)
      else if (changedDuringSubmit) showFailure('changed')
      else if (fixed) showFailure('selection_changed')
      else if (refresh()) {
        endId = ''
        expectedIds = []
        stale = true
        renderOptions()
      }
    },
    { signal },
  )
  cancel.addEventListener('click', () => finish(), { signal })
  dialog.addEventListener(
    'cancel',
    (e) => {
      e.preventDefault()
      if (!composing) finish()
    },
    { signal },
  )
  dialog.addEventListener('close', () => finish(), { signal })
  dialog.addEventListener(
    'keydown',
    (e) => {
      if (composing || e.isComposing || e.keyCode === 229) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        finish()
      } else if (e.key === 'Tab') {
        const last = confirm.disabled ? cancel : confirm
        if (e.shiftKey && doc.activeElement === name) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && doc.activeElement === last) {
          e.preventDefault()
          name.focus()
        }
      }
    },
    { signal },
  )
  translate()
  dialog.showModal()
  name.focus()
  name.select()
  return () => finish()
}
