import { normalizeDraftGroup } from './draft-shortcuts'
import { withDraftWriteLock } from './draft-write-lock'

type GroupAssignment = { id: string; group: string }
type BatchDraft = GroupAssignment & {
  label: string
  searchKey: string
  stored: boolean
  archived: boolean
}
type GroupResult =
  | { id: string; kind: 'saved' | 'unchanged' | 'missing' | 'failed' }
  | { id: string; kind: 'conflict'; group: string }
export type ArchiveResult = 'saved' | 'unchanged' | 'missing' | 'failed'
type BatchMode = 'group' | 'archive' | 'restore'

export function createDraftGroupWriter(storage: {
  exists(id: string): boolean
  readDraftGroup(id: string): string
  setDraftGroup(id: string, group: string): void
}) {
  return (assignments: readonly GroupAssignment[], group: string) =>
    withDraftWriteLock('sigil-demo-activity-draft-groups', () =>
      assignments.map(({ id, group: previous }): GroupResult => {
        try {
          if (!storage.exists(id)) return { id, kind: 'missing' }
          const current = storage.readDraftGroup(id)
          if (current === group) return { id, kind: 'unchanged' }
          if (current !== previous) return { id, kind: 'conflict', group: current }
          storage.setDraftGroup(id, group)
          return { id, kind: 'saved' }
        } catch {
          return { id, kind: 'failed' }
        }
      }),
    )
}

export function mountDraftBatchActions(options: {
  groupTrigger: HTMLButtonElement
  archiveTrigger: HTMLButtonElement
  fallback: HTMLElement
  entries(): readonly BatchDraft[]
  groups(): readonly string[]
  inArchive(): boolean
  normalizeQuery(query: string): string
  saveGroups: ReturnType<typeof createDraftGroupWriter>
  saveArchive(id: string, archived: boolean): Promise<ArchiveResult>
  changed(message: string, archivedIds?: readonly string[]): void
}) {
  const { groupTrigger, archiveTrigger, fallback } = options
  const doc = groupTrigger.ownerDocument
  const dialog = doc.querySelector<HTMLDialogElement>('#draft-batch-group-dialog')!
  const heading = doc.getElementById('draft-batch-group-heading')!
  const hint = doc.getElementById('draft-batch-archive-hint')!
  const form = dialog.querySelector('form')!
  const controls = dialog.querySelector('fieldset')!
  const query = dialog.querySelector<HTMLInputElement>('#draft-batch-group-query')!
  const list = dialog.querySelector<HTMLUListElement>('#draft-batch-group-items')!
  const select = dialog.querySelector<HTMLButtonElement>('#draft-batch-group-select')!
  const selectedView = dialog.querySelector<HTMLButtonElement>('#draft-batch-group-selected')!
  const clear = dialog.querySelector<HTMLButtonElement>('#draft-batch-group-clear')!
  const count = dialog.querySelector<HTMLElement>('#draft-batch-group-count')!
  const more = dialog.querySelector<HTMLButtonElement>('#draft-batch-group-more')!
  const action = dialog.querySelector<HTMLSelectElement>('#draft-batch-group-action')!
  const actionLabel = dialog.querySelector<HTMLLabelElement>(
    'label[for="draft-batch-group-action"]',
  )!
  const nameFields = dialog.querySelector<HTMLElement>('#draft-batch-group-name-fields')!
  const input = dialog.querySelector<HTMLInputElement>('#draft-batch-group-name')!
  const suggestions = dialog.querySelector<HTMLDataListElement>('#draft-batch-group-options')!
  const status = dialog.querySelector<HTMLElement>('#draft-batch-group-status')!
  const cancel = dialog.querySelector<HTMLButtonElement>('#draft-batch-group-cancel')!
  const apply = dialog.querySelector<HTMLButtonElement>('button[type=submit]')!
  const drafts = new Map<string, BatchDraft>()
  const selected = new Set<string>()
  const pageSize = 24
  let limit = pageSize
  let reviewSelected = false
  let saving = false
  let matches: BatchDraft[] = []
  let mode: BatchMode = 'group'

  function archiveAction() {
    return mode === 'archive' ? '封存' : '解除封存'
  }

  function updateActions() {
    const matched = matches.length
    const shown = Math.min(matched, limit)
    const result = !matched
      ? '沒有符合的草稿。'
      : matched > shown
        ? `顯示 ${shown}／${matched} 份草稿。`
        : `清單有 ${matched} 份草稿。`
    const summary = `已選 ${selected.size} 份。${result}`
    if (count.textContent !== summary) count.textContent = summary
    select.textContent = matched ? `選取 ${matched} 份相符草稿` : '選取相符草稿'
    select.disabled = matches.every(({ id }) => selected.has(id))
    clear.disabled = !selected.size
    selectedView.disabled = !reviewSelected && !selected.size
    selectedView.setAttribute('aria-pressed', String(reviewSelected))
    more.hidden = matched <= limit
    const grouping = mode === 'group'
    nameFields.hidden = !grouping || action.value === 'remove'
    apply.disabled =
      saving || !selected.size || (grouping && action.value === 'assign' && !input.value.trim())
    const applyLabel = grouping
      ? action.value === 'remove'
        ? '移出群組'
        : '套用分組'
      : archiveAction()
    apply.textContent = selected.size ? `${applyLabel}（${selected.size} 份）` : applyLabel
  }

  function render() {
    const active = doc.activeElement
    const activeId =
      active instanceof HTMLInputElement && list.contains(active) ? active.value : undefined
    const terms = options.normalizeQuery(query.value).split(/\s+/u).filter(Boolean)
    matches = [...drafts.values()].filter(
      ({ id, searchKey }) =>
        (!reviewSelected || selected.has(id)) && terms.every((term) => searchKey.includes(term)),
    )
    const rows = doc.createDocumentFragment()
    let restore: HTMLInputElement | undefined
    for (const { id, label, group } of matches.slice(0, limit)) {
      const row = doc.createElement('li')
      const item = doc.createElement('label')
      const checkbox = doc.createElement('input')
      checkbox.type = 'checkbox'
      checkbox.value = id
      checkbox.checked = selected.has(id)
      if (id === activeId) restore = checkbox
      const copy = doc.createElement('span')
      const name = doc.createElement('span')
      name.textContent = label
      name.dir = 'auto'
      const detail = doc.createElement('small')
      detail.textContent = group ? `群組 · ${group}` : '未分組'
      detail.dir = 'auto'
      copy.append(name, detail)
      item.append(checkbox, copy)
      row.append(item)
      rows.append(row)
    }
    list.replaceChildren(rows)
    list.hidden = !matches.length
    updateActions()
    if (activeId) (restore ?? query).focus({ preventScroll: true })
  }

  function resetFilter() {
    limit = pageSize
    list.scrollTop = 0
    render()
  }

  function open(trigger: HTMLButtonElement, nextMode: BatchMode) {
    if (dialog.open || trigger.disabled) return
    mode = nextMode
    drafts.clear()
    for (const entry of options.entries()) {
      if (mode === 'group' || (entry.stored && entry.archived !== (mode === 'archive'))) {
        drafts.set(entry.id, entry)
      }
    }
    if (!drafts.size) return
    const grouping = mode === 'group'
    heading.textContent = grouping ? '批次分組草稿' : `批次${archiveAction()}草稿`
    action.hidden = actionLabel.hidden = !grouping
    hint.hidden = grouping
    if (grouping) dialog.removeAttribute('aria-describedby')
    else dialog.setAttribute('aria-describedby', hint.id)
    hint.textContent =
      mode === 'archive'
        ? '封存後仍可從「已封存」開啟草稿或解除封存。'
        : '解除封存後，草稿會回到使用中清單，保留原有釘選和群組。'
    list.setAttribute('aria-label', grouping ? '可分組的草稿' : `可${archiveAction()}的草稿`)
    selected.clear()
    reviewSelected = false
    form.reset()
    input.removeAttribute('aria-invalid')
    status.textContent = ''
    if (grouping)
      suggestions.replaceChildren(...options.groups().map((group) => new Option(group, group)))
    resetFilter()
    dialog.showModal()
    query.focus()
  }
  groupTrigger.addEventListener('click', () => open(groupTrigger, 'group'))
  archiveTrigger.addEventListener('click', () =>
    open(archiveTrigger, options.inArchive() ? 'restore' : 'archive'),
  )
  query.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) resetFilter()
  })
  query.addEventListener('compositionend', resetFilter)
  query.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229) return
    if (event.key === 'Enter') event.preventDefault()
    if (event.key === 'ArrowDown') list.querySelector('input')?.focus()
  })
  list.addEventListener('change', (event) => {
    const checkbox = event.target
    if (!(checkbox instanceof HTMLInputElement) || !drafts.has(checkbox.value)) return
    if (checkbox.checked) selected.add(checkbox.value)
    else selected.delete(checkbox.value)
    if (reviewSelected) render()
    else updateActions()
  })
  select.addEventListener('click', () => {
    for (const { id } of matches) selected.add(id)
    render()
    if (select.disabled) selectedView.focus({ preventScroll: true })
  })
  selectedView.addEventListener('click', () => {
    reviewSelected = !reviewSelected
    resetFilter()
  })
  clear.addEventListener('click', () => {
    selected.clear()
    reviewSelected = false
    resetFilter()
    query.focus({ preventScroll: true })
  })
  more.addEventListener('click', () => {
    const firstNew = limit
    limit += pageSize
    render()
    list.children[firstNew]?.querySelector('input')?.focus()
  })
  action.addEventListener('change', () => {
    input.removeAttribute('aria-invalid')
    updateActions()
  })
  input.addEventListener('input', () => {
    input.removeAttribute('aria-invalid')
    updateActions()
  })
  status.tabIndex = -1

  function setSaving(next: boolean) {
    saving = controls.disabled = cancel.disabled = next
    updateActions()
  }

  function showResult(message: string, changed: boolean, archivedIds?: readonly string[]) {
    if (!selected.size) {
      options.changed(message, archivedIds)
      dialog.close()
      return
    }
    if (changed) options.changed(message, archivedIds)
    status.textContent = message
    query.value = ''
    reviewSelected = true
    resetFilter()
    status.focus()
  }

  async function submitGroups() {
    const remove = action.value === 'remove'
    const group = remove ? '' : normalizeDraftGroup(input.value)
    if (group === undefined || (!remove && !group)) {
      status.textContent = '群組名稱須為 1 至 40 字，且不可包含控制字元。'
      input.setAttribute('aria-invalid', 'true')
      input.focus()
      return
    }
    const assignments = [...selected].flatMap((id) => drafts.get(id) ?? [])
    setSaving(true)
    status.textContent = '正在儲存群組…'
    try {
      const results = await options.saveGroups(assignments, group)
      const saved = results.filter(({ kind }) => kind === 'saved').length
      const unchanged = results.filter(({ kind }) => kind === 'unchanged').length
      const missing = results.filter(({ kind }) => kind === 'missing').length
      const conflicts = results.filter(({ kind }) => kind === 'conflict').length
      const failed = results.filter(({ kind }) => kind === 'failed').length
      for (const result of results) {
        const entry = drafts.get(result.id)!
        if (result.kind === 'conflict') drafts.set(entry.id, { ...entry, group: result.group })
        else if (result.kind !== 'failed') selected.delete(entry.id)
        if (result.kind === 'missing') drafts.delete(entry.id)
        if (result.kind === 'saved' || result.kind === 'unchanged')
          drafts.set(entry.id, { ...entry, group })
      }
      const message = [
        saved
          ? remove
            ? `已將 ${saved} 份草稿移出群組。`
            : `已將 ${saved} 份草稿移至「${group}」。`
          : '',
        unchanged ? `${unchanged} 份草稿已符合設定。` : '',
        missing ? `已略過 ${missing} 份找不到的草稿。` : '',
        conflicts ? `${conflicts} 份草稿的群組已變更。請核對目前群組後再套用。` : '',
        failed ? `${failed} 份草稿無法儲存群組。請確認瀏覽器的儲存空間後重試。` : '',
      ].join('')
      showResult(message, saved > 0)
    } catch {
      status.textContent = '目前無法儲存群組。請確認瀏覽器允許使用本機儲存後重試。'
      status.focus()
    } finally {
      setSaving(false)
    }
  }

  async function submitArchive() {
    const label = archiveAction()
    const archived = mode === 'archive'
    const saved: string[] = []
    let unchanged = 0
    let missing = 0
    let failed = 0
    setSaving(true)
    status.textContent = `正在${label}草稿…`
    try {
      for (const id of [...selected]) {
        const result = await options.saveArchive(id, archived)
        if (result === 'failed') {
          failed++
          continue
        }
        if (result === 'saved') saved.push(id)
        if (result === 'unchanged') unchanged++
        if (result === 'missing') missing++
        selected.delete(id)
        drafts.delete(id)
      }
      const message = [
        saved.length ? `已${label} ${saved.length} 份草稿。` : '',
        unchanged ? `${unchanged} 份草稿已符合設定。` : '',
        missing ? `已略過 ${missing} 份找不到的草稿。` : '',
        failed ? `${failed} 份草稿無法更新封存狀態。可重試所選草稿。` : '',
      ].join('')
      showResult(message, saved.length > 0, saved)
    } finally {
      setSaving(false)
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (apply.disabled || saving) return
    if (mode === 'group') void submitGroups()
    else void submitArchive()
  })
  cancel.addEventListener('click', () => dialog.close())
  dialog.addEventListener('cancel', (event) => {
    if (saving) event.preventDefault()
  })
  dialog.addEventListener('close', () => {
    const trigger = mode === 'group' ? groupTrigger : archiveTrigger
    drafts.clear()
    selected.clear()
    matches = []
    list.replaceChildren()
    ;(trigger.disabled ? fallback : trigger).focus()
  })
}
