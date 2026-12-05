import type { SigilApp } from '@cluion/sigil-app'
import {
  ActivityCopyError,
  mountActivityCopy,
} from '../../examples/laravel/resources/js/activity-copy-dialog'
import { PhotoError } from './local-photos'
import { encodeDraft } from './photo-draft'
import { DraftLockError, withDraftWriteLock } from './draft-write-lock'

const prefix = 'sigil-demo-activity-page-v1:'
const defaultLabel = '預設草稿'

function validName(name: string) {
  return !!name && name.length <= 80 && !/[\p{Cc}\p{Cs}]/u.test(name) && name !== defaultLabel
}

export function currentDraftName(): string | null | undefined {
  const value = new URL(location.href).searchParams.get('draft')
  if (value === null) return null
  const name = value.trim().normalize('NFC')
  return validName(name) ? name : undefined
}

export function draftKey(name: string | null) {
  return name === null ? 'sigil-demo-activity-v1' : prefix + name
}

function draftUrl(name: string | null) {
  const url = new URL(location.href)
  url.hash = ''
  if (name === null) url.searchParams.delete('draft')
  else url.searchParams.set('draft', name)
  return url.href
}

async function createDraft(
  name: string,
  initialDocument: (name: string) => string,
  canLeave?: () => boolean,
) {
  const key = draftKey(name)
  function write() {
    if (canLeave && !canLeave()) return 'changed'
    if (localStorage.getItem(key) !== null) return 'exists'
    localStorage.setItem(key, initialDocument(name))
    return 'created'
  }
  return withDraftWriteLock(key, write)
}

export function mountDraftNavigation(
  app: SigilApp,
  current: string | null,
  initialDocument: (name: string) => string,
) {
  const menu = document.querySelector<HTMLDetailsElement>('.host-options')!
  const navigation = document.getElementById('local-pages')!
  const list = navigation.querySelector('ul')!
  const form = navigation.querySelector('form')!
  const nameInput = form.querySelector('input')!
  const create = form.querySelector('button')!
  const status = navigation.querySelector<HTMLElement>('[role=status]')!
  let busy = false

  function renderList() {
    if (!menu.open) return
    try {
      const names = Object.keys(localStorage)
        .filter((key) => key.startsWith(prefix))
        .map((key) => key.slice(prefix.length))
        .filter(validName)
        .sort((a, b) => a.localeCompare(b, 'zh-Hant'))
      const focused = list.contains(document.activeElement)
        ? document.activeElement?.getAttribute('href')
        : null
      const items = document.createDocumentFragment()
      for (const name of [null, ...names]) {
        const item = document.createElement('li')
        const label = name ?? defaultLabel
        if (name === current) {
          item.setAttribute('aria-current', 'page')
          item.textContent = label
        } else {
          const link = document.createElement('a')
          link.href = draftUrl(name)
          link.textContent = label
          item.append(link)
        }
        items.append(item)
      }
      list.replaceChildren(items)
      if (focused)
        Array.from(list.querySelectorAll('a'))
          .find((a) => a.href === focused)
          ?.focus()
    } catch {
      status.textContent = '無法讀取此瀏覽器的草稿清單。'
    }
  }

  async function open(url: string, newName?: string) {
    if (busy) return
    busy = true
    create.disabled = true
    nameInput.readOnly = true
    status.textContent = ''
    try {
      if (app.isDirty() || app.isSaving()) {
        status.textContent = '正在儲存目前草稿…'
        try {
          await app.save()
        } catch {
          status.textContent = '目前草稿未能儲存。請處理存檔訊息後再切換。'
          return
        }
      }
      const canLeave = () => !app.isDirty() && !app.isSaving()
      const result =
        newName === undefined ? null : await createDraft(newName, initialDocument, canLeave)
      if (result === 'exists') {
        status.textContent = '已有同名草稿。請從清單開啟，或輸入其他名稱。'
        nameInput.focus()
        return
      }
      if (result === 'changed' || !canLeave()) {
        status.textContent = '編輯內容又有變更，請儲存後再切換草稿。'
        return
      }
      location.assign(url)
    } catch (error) {
      status.textContent =
        error instanceof DraftLockError
          ? error.message
          : '無法開啟草稿。請確認瀏覽器允許儲存資料，且有足夠空間。'
    } finally {
      busy = false
      create.disabled = false
      nameInput.readOnly = false
      renderList()
    }
  }

  list.addEventListener('click', (event) => {
    const link = event.target instanceof Element && event.target.closest('a')
    if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return
    event.preventDefault()
    void open(link.href)
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const name = nameInput.value.trim().normalize('NFC')
    if (!validName(name)) {
      status.textContent = '請輸入 1 至 80 字的草稿名稱，並保留「預設草稿」供原草稿使用。'
      nameInput.focus()
      return
    }
    void open(draftUrl(name), name)
  })
  menu.addEventListener('toggle', renderList)
  window.addEventListener('storage', (event) => {
    if (event.key === null || event.key.startsWith(prefix)) renderList()
  })
  const copyButton = document.querySelector<HTMLButtonElement>('#copy-activity')!
  mountActivityCopy({
    trigger: copyButton,
    recoveryTrigger: document.querySelector<HTMLButtonElement>('#copy-conflict')!,
    sourceName: () => current ?? document.getElementById('workspace-title')!.textContent ?? '',
    capture: () => app.captureForSave(),
    async saveCopy(name, doc) {
      if (!validName(name) || name === current)
        throw new ActivityCopyError('請使用與目前草稿及「預設草稿」不同的副本名稱。', 'name')
      try {
        const encoded = await encodeDraft(structuredClone(doc))
        const result = await createDraft(name, () => encoded)
        if (result === 'exists')
          throw new ActivityCopyError('已有同名草稿。請輸入其他副本名稱。', 'name')
      } catch (error) {
        if (error instanceof ActivityCopyError) throw error
        if (error instanceof PhotoError || error instanceof DraftLockError)
          throw new ActivityCopyError(error.message)
        throw new ActivityCopyError('無法儲存副本。請確認內容與圖片可儲存，且此瀏覽器有足夠空間。')
      }
      renderList()
      return draftUrl(name)
    },
  })
  copyButton.hidden = false
  navigation.hidden = false
  renderList()
}
