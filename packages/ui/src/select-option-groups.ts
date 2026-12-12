import type { ComponentNode } from '@cluion/sigil-core'
import { attribute } from './link-destination.js'

export const optionGroupCopy = {
  manageGroups: ['整理群組', 'Manage groups'],
  moveToGroup: ['移至群組', 'Move to group'],
  groupToEdit: ['要編輯的群組', 'Group to edit'],
  destinationGroup: ['目的群組', 'Destination group'],
  newGroup: ['新增群組', 'New group'],
  groupName: ['群組名稱', 'Group name'],
  addGroup: ['建立群組', 'Create group'],
  renameGroup: ['更名群組', 'Rename group'],
  removeGroup: ['移除空群組', 'Remove empty group'],
  moveOption: ['移動選項', 'Move option'],
  backToOptions: ['返回選項', 'Back to options'],
  ungrouped: ['未分組的選項', 'Ungrouped options'],
  unnamed: ['未命名群組', 'Unnamed group'],
  markedDisabled: ['停用', 'Disabled'],
  lockedGroup: ['先解鎖這個群組，即可修改。', 'Unlock this group to edit it.'],
  invalidGroupName: [
    '群組名稱不可包含控制字元。',
    'Group names cannot contain control characters.',
  ],
  duplicateGroupName: ['已有同名群組。', 'A group with this name already exists.'],
} as const

type GroupText = (key: keyof typeof optionGroupCopy) => string

export function optionGroupName(group: ComponentNode, t: GroupText) {
  return attribute(group, 'label')?.trim() || t('unnamed')
}

export function createOptionGroupPanel({
  doc,
  id,
  t,
  save,
  remove,
  move,
  back,
}: {
  doc: Document
  id: string
  t: GroupText
  save: (id: string, name: string) => void
  remove: (id: string) => void
  move: (destination: string) => void
  back: () => void
}) {
  const el = doc.createElement('section')
  el.id = id
  el.hidden = true
  el.className = 'sigil-select-options-pane'
  const title = doc.createElement('h3')
  title.id = id + '-title'
  el.setAttribute('aria-labelledby', title.id)
  const context = doc.createElement('p')
  const destination = doc.createElement('select')
  const destinationLabel = doc.createElement('label')
  const pickerName = doc.createTextNode('')
  destinationLabel.append(pickerName, destination)
  const name = doc.createElement('input')
  name.type = 'text'
  name.autocomplete = 'off'
  const nameLabel = doc.createElement('label')
  const nameText = doc.createTextNode('')
  nameLabel.append(nameText, name)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const footer = doc.createElement('footer')
  footer.className = 'sigil-select-group-actions'
  const backButton = doc.createElement('button')
  const removeButton = doc.createElement('button')
  removeButton.className = 'sigil-select-group-remove'
  const confirm = doc.createElement('button')
  backButton.type = removeButton.type = confirm.type = 'button'
  confirm.className = 'sigil-select-option-primary'
  backButton.addEventListener('click', back)
  removeButton.addEventListener('click', () => remove(destination.value))
  confirm.addEventListener('click', () => {
    if (mode === 'move') move(destination.value)
    else save(destination.value, name.value.trim())
  })
  footer.append(backButton, confirm)
  el.append(title, context, destinationLabel, nameLabel, status, removeButton, footer)

  let groups: readonly ComponentNode[] = []
  let mode: 'manage' | 'move' = 'manage'
  let available = true
  let origin = ''
  function row(label: string, value: string) {
    const item = doc.createElement('option')
    item.textContent = label
    item.value = value
    return item
  }
  function refresh() {
    const moving = mode === 'move'
    const selected = groups.find(({ id }) => id === destination.value)
    const trimmedName = name.value.trim()
    const storedName = attribute(selected, 'label') ?? ''
    const changed = name.value !== storedName
    const invalid = /[\p{Cc}\p{Cs}]/u.test(name.value)
      ? 'invalidGroupName'
      : changed &&
          trimmedName &&
          groups.some(
            (group) =>
              group !== selected &&
              attribute(group, 'label')?.trim().normalize() === trimmedName.normalize(),
          )
        ? 'duplicateGroupName'
        : undefined
    name.disabled = !available || !!selected?.locked
    name.setAttribute('aria-invalid', String(!moving && !name.disabled && !!invalid))
    destination.disabled = !available
    confirm.textContent = t(moving ? 'moveOption' : selected ? 'renameGroup' : 'addGroup')
    confirm.disabled = moving
      ? !available || !destination.selectedOptions[0] || destination.selectedOptions[0].disabled
      : name.disabled || !trimmedName || !!invalid || trimmedName === storedName
    removeButton.hidden = moving || !selected
    removeButton.disabled =
      !available ||
      !selected ||
      !!selected.locked ||
      !!selected.children?.length ||
      !!selected.content
    status.textContent =
      moving || !available ? '' : selected?.locked ? t('lockedGroup') : invalid ? t(invalid) : ''
  }
  function translate() {
    if (el.hidden) return
    const moving = mode === 'move'
    const selectedId = destination.value
    title.textContent = t(moving ? 'moveToGroup' : 'manageGroups')
    pickerName.data = t(moving ? 'destinationGroup' : 'groupToEdit')
    nameText.data = t('groupName')
    backButton.textContent = t('backToOptions')
    removeButton.textContent = t('removeGroup')
    const rows = [row(t(moving ? 'ungrouped' : 'newGroup'), '')]
    for (const group of groups) {
      const disabled = moving && attribute(group, 'disabled') !== undefined
      const label = optionGroupName(group, t) + (disabled ? ` · ${t('markedDisabled')}` : '')
      const item = row(label, group.id)
      item.disabled = moving && !!group.locked
      rows.push(item)
    }
    const candidates = moving ? rows.filter(({ value }) => value !== origin) : rows
    destination.replaceChildren(...candidates)
    destination.value =
      candidates.find(({ value, disabled }) => value === selectedId && !disabled)?.value ??
      candidates.find(({ disabled }) => !disabled)?.value ??
      ''
    refresh()
  }
  function resetName() {
    name.value =
      attribute(
        groups.find(({ id }) => id === destination.value),
        'label',
      ) ?? ''
    refresh()
  }
  destination.addEventListener('change', resetName)
  name.addEventListener('input', refresh)
  name.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    confirm.click()
  })
  return {
    el,
    translate,
    setAvailable(next: boolean) {
      available = next
      if (!el.hidden) refresh()
    },
    open(next: typeof mode, items: readonly ComponentNode[], sourceId: string, caption = '') {
      mode = next
      groups = items
      origin = sourceId
      el.hidden = false
      context.textContent = caption
      context.hidden = mode === 'manage'
      nameLabel.hidden = mode === 'move'
      destination.replaceChildren(row('', mode === 'manage' ? sourceId : ''))
      translate()
      resetName()
      const first = mode === 'move' || sourceId ? destination : name
      first.focus({ preventScroll: true })
    },
  }
}
