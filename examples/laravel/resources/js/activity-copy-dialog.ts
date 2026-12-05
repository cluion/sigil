import type { SigilDoc } from '@cluion/sigil-core'
import {
  activityRequestId,
  normalizedWorkspaceName,
  suggestedWorkspaceName,
} from './activity-workspace'

interface ActivityCopyOptions {
  trigger: HTMLButtonElement
  recoveryTrigger?: HTMLButtonElement
  sourceName(): string
  capture(): SigilDoc
  saveCopy(name: string, doc: SigilDoc, requestId: string): Promise<string>
}

export class ActivityCopyError extends Error {
  constructor(
    message: string,
    readonly field?: 'name',
  ) {
    super(message)
  }
}

export function mountActivityCopy(options: ActivityCopyOptions) {
  const { trigger } = options
  const dialog = trigger.ownerDocument.querySelector<HTMLDialogElement>('#activity-copy-dialog')!
  const form = dialog.querySelector('form')!
  const fields = form.querySelector<HTMLElement>('.host-copy-fields')!
  const nameInput = form.querySelector('input')!
  const status = form.querySelector<HTMLElement>('[role=status]')!
  const save = form.querySelector<HTMLButtonElement>('button[type=submit]')!
  const dismiss = form.querySelector<HTMLButtonElement>('[data-copy-close]')!
  const link = form.querySelector('a')!
  const events = new AbortController()
  const { signal } = events
  let opener = trigger
  let pending = false
  let saved = false
  let attempt: { name: string; doc: SigilDoc; id: string } | undefined

  function message(text: string, error = false) {
    status.textContent = text
    status.toggleAttribute('data-error', error)
  }

  function open(from: HTMLButtonElement) {
    if (dialog.open || from.disabled) return
    opener = from
    if (!pending && !saved) {
      fields.hidden = save.hidden = false
      form.removeAttribute('aria-busy')
      nameInput.readOnly = save.disabled = false
      link.hidden = true
      link.removeAttribute('href')
      dismiss.textContent = '取消'
      nameInput.value = attempt?.name ?? suggestedWorkspaceName(options.sourceName(), '（副本）')
      if (!attempt) {
        nameInput.removeAttribute('aria-invalid')
        message('')
      }
    }
    dialog.showModal()
    if (pending) dismiss.focus()
    else if (saved) link.focus()
    else {
      nameInput.focus()
      nameInput.select()
    }
  }

  function close() {
    if (saved) {
      saved = false
      attempt = undefined
    }
    dialog.close()
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (!dialog.open || pending || saved) return
    const name = normalizedWorkspaceName(nameInput.value)
    if (!name) {
      nameInput.setAttribute('aria-invalid', 'true')
      message('請輸入 1 至 80 字的副本名稱。', true)
      nameInput.focus()
      return
    }
    let doc: SigilDoc
    try {
      doc = options.capture()
    } catch {
      message('無法讀取目前的編輯內容。請返回原稿，完成文字編輯後再試。', true)
      return
    }
    pending = true
    form.setAttribute('aria-busy', 'true')
    nameInput.readOnly = save.disabled = true
    nameInput.removeAttribute('aria-invalid')
    dismiss.textContent = '返回原稿'
    message('正在儲存副本…')
    try {
      // A lost response can be retried with the same identity and document.
      if (
        !attempt ||
        attempt.name !== name ||
        JSON.stringify(attempt.doc) !== JSON.stringify(doc)
      ) {
        attempt = { name, doc, id: activityRequestId() }
      }
      const result = await options.saveCopy(name, doc, attempt.id)
      if (signal.aborted) return
      const url = new URL(result, location.href)
      if (
        !/^https?:$/.test(url.protocol) ||
        url.origin !== location.origin ||
        url.username ||
        url.password
      )
        throw new Error('Invalid activity copy address')
      link.href = url.href
      saved = true
      fields.hidden = save.hidden = true
      link.hidden = false
      message('已儲存「' + name + '」。')
      if (dialog.open) link.focus()
    } catch (error) {
      if (signal.aborted) return
      message(
        error instanceof ActivityCopyError ? error.message : '未能儲存副本。請再試一次。',
        true,
      )
      if (error instanceof ActivityCopyError && error.field === 'name') {
        nameInput.setAttribute('aria-invalid', 'true')
        if (dialog.open) {
          nameInput.focus()
          nameInput.select()
        }
      }
    } finally {
      pending = false
      if (!signal.aborted) {
        form.removeAttribute('aria-busy')
        nameInput.readOnly = save.disabled = false
      }
    }
  }

  trigger.addEventListener('click', () => open(trigger), { signal })
  const recovery = options.recoveryTrigger
  recovery?.addEventListener('click', () => open(recovery), { signal })
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      close()
    },
    { signal },
  )
  dialog.addEventListener(
    'close',
    () => {
      if (!dialog.open && opener.isConnected && !opener.disabled)
        opener.focus({ preventScroll: true })
    },
    { signal },
  )
  dismiss.addEventListener('click', close, { signal })
  form.addEventListener(
    'submit',
    (event) => {
      void submit(event)
    },
    { signal },
  )
  nameInput.addEventListener(
    'input',
    () => {
      if (nameInput.hasAttribute('aria-invalid')) {
        nameInput.removeAttribute('aria-invalid')
        message('')
      }
    },
    { signal },
  )
  return {
    destroy() {
      events.abort()
      if (dialog.open) dialog.close()
      attempt = undefined
    },
  }
}
