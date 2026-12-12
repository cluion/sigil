import { ActivityBackupError, readActivityBackup } from './activity-backup'
import {
  activityRequestId,
  normalizedWorkspaceName,
  suggestedWorkspaceName,
} from './activity-workspace'
import { HttpError, restoreActivityBackup } from './http-project-store'

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id)
  if (!node) throw new Error('Missing backup restore element: ' + id)
  return node as T
}

const trigger = element<HTMLButtonElement>('restore-backup')
const dialog = element<HTMLDialogElement>('restore-dialog')
const form = dialog.querySelector('form')!
const fields = element('restore-fields')
const fileInput = element<HTMLInputElement>('restore-file')
const filename = element('restore-filename')
const zone = element('restore-drop')
const details = element('restore-details')
const nameInput = element<HTMLInputElement>('restore-name')
const title = element('restore-document-title')
const counts = element('restore-counts')
const headings = element('restore-headings')
const mediaNote = element('restore-media-note')
const status = element('restore-status')
const dismiss = element<HTMLButtonElement>('restore-dismiss')
const submit = element<HTMLButtonElement>('restore-submit')
const openLink = element<HTMLAnchorElement>('restore-open')
const returnLink = element<HTMLAnchorElement>('restore-return')
const reloadLink = element<HTMLAnchorElement>('restore-reload')
const directoryStatus = element('restore-directory-status')
const directoryLink = directoryStatus.querySelector('a')!
const csrfToken = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')!.content
const maxBytes = Number(dialog.dataset.maxBytes)

type Preview = Awaited<ReturnType<typeof readActivityBackup>>
let preview: Preview | undefined
let reader: AbortController | undefined
let creating = false
let created = false
let attempt: { name: string; doc: Preview['doc']; id: string } | undefined

function report(text: string, error = false) {
  status.textContent = text
  status.toggleAttribute('data-error', error)
  if (!dialog.open) {
    directoryStatus.querySelector('span')!.textContent = text
    directoryStatus.hidden = !text
    directoryLink.hidden = !created
    if (created) directoryLink.href = openLink.href
  }
}

async function choose(files: FileList) {
  if (creating || created) return
  reader?.abort()
  const current = new AbortController()
  reader = current
  preview = undefined
  details.hidden = true
  submit.disabled = true
  reloadLink.hidden = true
  fileInput.removeAttribute('aria-invalid')
  nameInput.removeAttribute('aria-invalid')
  filename.textContent = files.length === 1 ? files[0]!.name : '尚未選取檔案'
  if (files.length !== 1) {
    fileInput.value = ''
    fileInput.setAttribute('aria-invalid', 'true')
    report('請一次選取一份 JSON 備份檔。', true)
    return
  }
  report('正在讀取備份…')
  try {
    const result = await readActivityBackup(files[0]!, maxBytes, current.signal)
    if (current.signal.aborted) return
    preview = result
    title.textContent = result.title
    counts.textContent = result.componentCount + ' 個元件 · ' + result.imageCount + ' 張圖片'
    headings.replaceChildren(
      ...result.headings.map((text) => {
        const li = document.createElement('li')
        li.textContent = text
        return li
      }),
    )
    headings.hidden = !result.headings.length
    mediaNote.hidden = !result.imageCount
    nameInput.value = suggestedWorkspaceName(result.title, '（還原）')
    details.hidden = false
    submit.disabled = false
    report('已讀取備份，可確認內容並命名。')
  } catch (error) {
    if (current.signal.aborted) return
    // Choosing the same file again must retry a failed read.
    fileInput.value = ''
    fileInput.setAttribute('aria-invalid', 'true')
    report(
      error instanceof ActivityBackupError ? error.message : '無法讀取這份備份，請重新選取檔案。',
      true,
    )
  }
}

async function create(event: SubmitEvent) {
  event.preventDefault()
  if (!dialog.open || !preview || creating || created) return
  const name = normalizedWorkspaceName(nameInput.value)
  if (!name) {
    nameInput.setAttribute('aria-invalid', 'true')
    report('請輸入 1 至 80 字的活動名稱。', true)
    nameInput.focus()
    return
  }
  const { doc } = preview
  creating = true
  fileInput.disabled = submit.disabled = true
  nameInput.readOnly = true
  nameInput.removeAttribute('aria-invalid')
  dismiss.textContent = '返回清單'
  reloadLink.hidden = true
  report('正在建立「' + name + '」…')
  try {
    if (
      !attempt ||
      attempt.name !== name ||
      (attempt.doc !== doc && JSON.stringify(attempt.doc) !== JSON.stringify(doc))
    ) {
      attempt = { name, doc, id: activityRequestId() }
    }
    openLink.href = await restoreActivityBackup({ csrfToken }, name, doc, attempt.id)
    created = true
    fields.hidden = submit.hidden = dismiss.hidden = true
    returnLink.hidden = openLink.hidden = false
    report('已建立「' + name + '」。')
    if (dialog.open) openLink.focus()
  } catch (error) {
    if (error instanceof HttpError && error.status === 409 && error.code === 'restore_name_taken') {
      nameInput.setAttribute('aria-invalid', 'true')
      report('已有同名活動。請輸入其他名稱再建立。', true)
      if (dialog.open) {
        nameInput.focus()
        nameInput.select()
      }
    } else if (error instanceof HttpError && [401, 419].includes(error.status)) {
      report('登入或頁面憑證已失效。請重新開啟活動清單，再選取備份檔。', true)
      reloadLink.hidden = false
    } else if (error instanceof HttpError && [413, 422].includes(error.status)) {
      report('伺服器無法接受這份備份。請確認檔案格式與大小，再重新選取。', true)
    } else {
      if (error instanceof HttpError && error.status === 409) attempt = undefined
      report('未能確認活動是否建立。請再試一次。', true)
    }
  } finally {
    creating = false
    fileInput.disabled = nameInput.readOnly = submit.disabled = false
    dismiss.textContent = '取消'
  }
}

function close() {
  if (created) {
    returnLink.click()
    return
  }
  dialog.close()
  if (creating) {
    report(status.textContent ?? '')
  } else {
    reader?.abort()
    reader = undefined
    preview = undefined
    form.reset()
    filename.textContent = '尚未選取檔案'
    details.hidden = submit.disabled = true
    reloadLink.hidden = true
    zone.removeAttribute('data-dragging')
    fileInput.removeAttribute('aria-invalid')
    nameInput.removeAttribute('aria-invalid')
    report('')
  }
}

trigger.addEventListener('click', () => {
  if (dialog.open) return
  directoryStatus.hidden = true
  dialog.showModal()
  if (created) openLink.focus()
  else if (creating) dismiss.focus()
  else fileInput.focus()
})
dismiss.addEventListener('click', close)
dialog.addEventListener('cancel', (event) => {
  event.preventDefault()
  close()
})
dialog.addEventListener('close', () => {
  if (!dialog.open) trigger.focus({ preventScroll: true })
})
fileInput.addEventListener('change', () => {
  if (fileInput.files?.length) void choose(fileInput.files)
})
zone.addEventListener('dragover', (event) => {
  if (!event.dataTransfer?.types.includes('Files')) return
  event.preventDefault()
  event.dataTransfer.dropEffect = creating ? 'none' : 'copy'
  zone.toggleAttribute('data-dragging', !creating)
})
zone.addEventListener('dragleave', (event) => {
  if (!(event.relatedTarget instanceof Node) || !zone.contains(event.relatedTarget)) {
    zone.removeAttribute('data-dragging')
  }
})
zone.addEventListener('drop', (event) => {
  event.preventDefault()
  zone.removeAttribute('data-dragging')
  if (creating || !event.dataTransfer?.files.length) return
  fileInput.files = event.dataTransfer.files
  void choose(event.dataTransfer.files)
})
nameInput.addEventListener('input', () => {
  if (nameInput.hasAttribute('aria-invalid')) {
    nameInput.removeAttribute('aria-invalid')
    report('')
  }
})
form.addEventListener('submit', (event) => void create(event))
trigger.hidden = false
