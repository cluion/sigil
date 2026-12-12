import type { SigilDoc } from '@cluion/sigil-core'
import { downloadFile, downloadFilename } from '@cluion/sigil-ui'
import {
  normalizedWorkspaceName,
  suggestedWorkspaceName,
  summarizeActivity,
} from '../../examples/laravel/resources/js/activity-workspace'
import {
  DraftBackupError,
  makeDraftBackup,
  readDraftBackup,
  type DraftBackup,
} from './draft-backup'
import { PhotoError } from './local-photos'

export class DraftBackupNameError extends DraftBackupError {}

export function mountDraftBackup(options: {
  status: HTMLElement
  name: string | null
  capture(): SigilDoc
  restore(name: string, backup: DraftBackup): Promise<string>
}) {
  const download = document.querySelector<HTMLButtonElement>('#download-draft-backup')!
  const restore = document.querySelector<HTMLButtonElement>('#restore-draft-backup')!
  const menu = restore.closest('details')!
  const dialog = document.querySelector<HTMLDialogElement>('#draft-backup-dialog')!
  const form = dialog.querySelector('form')!
  const fields = dialog.querySelector<HTMLElement>('#draft-backup-fields')!
  const fileInput = dialog.querySelector<HTMLInputElement>('#draft-backup-file')!
  const filename = dialog.querySelector<HTMLElement>('#draft-backup-filename')!
  const details = dialog.querySelector<HTMLElement>('#draft-backup-details')!
  const title = dialog.querySelector<HTMLElement>('#draft-backup-title')!
  const counts = dialog.querySelector<HTMLElement>('#draft-backup-counts')!
  const headings = dialog.querySelector<HTMLElement>('#draft-backup-headings')!
  const nameInput = dialog.querySelector<HTMLInputElement>('#draft-backup-name')!
  const status = dialog.querySelector<HTMLElement>('#draft-backup-status')!
  const save = dialog.querySelector<HTMLButtonElement>('button[type=submit]')!
  const dismiss = dialog.querySelector<HTMLButtonElement>('#draft-backup-close')!
  const link = dialog.querySelector<HTMLAnchorElement>('#draft-backup-open')!
  let reader: AbortController | undefined
  let saving = false
  let backup: DraftBackup | undefined

  function report(text: string, error = false) {
    status.textContent = text
    status.toggleAttribute('data-error', error)
  }

  download.addEventListener('click', async () => {
    if (download.disabled) return
    download.disabled = true
    options.status.textContent = '正在準備草稿備份…'
    try {
      const snapshot = options.capture()
      const name = options.name ?? summarizeActivity(snapshot, '預設草稿').title
      const blob = await makeDraftBackup(name, snapshot)
      if (!downloadFile(download.parentElement!, blob, downloadFilename(name, '草稿備份', 'json')))
        throw new DraftBackupError('無法下載備份。請確認瀏覽器允許檔案下載後再試。')
      options.status.textContent = '已開始下載草稿備份。'
    } catch (error) {
      options.status.textContent =
        error instanceof DraftBackupError || error instanceof PhotoError
          ? error.message
          : '無法製作備份。請確認編輯已完成，且草稿內容符合支援的格式。'
    } finally {
      download.disabled = false
    }
  })

  restore.addEventListener('click', () => {
    if (dialog.open) return
    reader?.abort()
    reader = undefined
    form.reset()
    filename.textContent = '尚未選取檔案'
    backup = undefined
    fileInput.removeAttribute('aria-invalid')
    nameInput.removeAttribute('aria-invalid')
    details.hidden = link.hidden = save.disabled = true
    link.removeAttribute('href')
    fields.hidden = save.hidden = false
    dismiss.textContent = '取消'
    report('')
    menu.open = false
    dialog.showModal()
    fileInput.focus()
  })

  fileInput.addEventListener('change', async () => {
    if (!dialog.open || saving) return
    reader?.abort()
    const current = new AbortController()
    reader = current
    backup = undefined
    details.hidden = save.disabled = true
    fileInput.removeAttribute('aria-invalid')
    nameInput.removeAttribute('aria-invalid')
    const file = fileInput.files?.[0]
    filename.textContent = file?.name ?? '尚未選取檔案'
    if (!file) {
      report('')
      return
    }
    report('正在讀取備份…')
    try {
      const result = await readDraftBackup(file, current.signal)
      if (current.signal.aborted || !dialog.open) return
      backup = result
      title.textContent = result.title
      counts.textContent = `${result.componentCount} 個元件 · ${result.photos.length} 張內嵌裝置照片`
      headings.replaceChildren(
        ...result.headings.map((heading) => {
          const item = document.createElement('li')
          item.textContent = heading
          return item
        }),
      )
      headings.hidden = !result.headings.length
      nameInput.value = suggestedWorkspaceName(result.name, '（還原）')
      details.hidden = save.disabled = false
      report('核對內容與名稱後即可還原。')
    } catch (error) {
      if (current.signal.aborted || !dialog.open) return
      fileInput.value = ''
      filename.textContent = '尚未選取檔案'
      fileInput.setAttribute('aria-invalid', 'true')
      report(
        error instanceof DraftBackupError ? error.message : '無法讀取備份，請重新選擇檔案。',
        true,
      )
    }
  })

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (!dialog.open || !backup || saving) return
    const name = normalizedWorkspaceName(nameInput.value)
    if (!name) {
      nameInput.setAttribute('aria-invalid', 'true')
      report('請輸入 1 至 80 字的草稿名稱。', true)
      nameInput.focus()
      return
    }
    saving = true
    fileInput.disabled = save.disabled = dismiss.disabled = nameInput.readOnly = true
    form.setAttribute('aria-busy', 'true')
    nameInput.removeAttribute('aria-invalid')
    report('正在還原草稿…')
    try {
      link.href = await options.restore(name, backup)
      backup = undefined
      fields.hidden = save.hidden = true
      link.hidden = false
      dismiss.textContent = '返回原稿'
      report(`已還原「${name}」。`)
      link.focus()
    } catch (error) {
      report(error instanceof DraftBackupError ? error.message : '無法還原草稿，請再試一次。', true)
      if (error instanceof DraftBackupNameError) {
        nameInput.setAttribute('aria-invalid', 'true')
        nameInput.focus()
        nameInput.select()
      }
    } finally {
      saving = false
      fileInput.disabled = dismiss.disabled = nameInput.readOnly = false
      save.disabled = !backup
      form.removeAttribute('aria-busy')
    }
  })

  nameInput.addEventListener('input', () => {
    if (!nameInput.hasAttribute('aria-invalid')) return
    nameInput.removeAttribute('aria-invalid')
    report('')
  })
  dismiss.addEventListener('click', () => dialog.close())
  dialog.addEventListener('cancel', (event) => {
    if (saving) event.preventDefault()
  })
  dialog.addEventListener('close', () => {
    if (dialog.open) return
    reader?.abort()
    reader = undefined
    backup = undefined
    menu.open = true
    restore.focus({ preventScroll: true })
  })
}
