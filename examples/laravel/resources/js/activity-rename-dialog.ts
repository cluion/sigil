import { normalizedWorkspaceName } from './activity-workspace'
import { ActivityRenameConflict, HttpError, type ActivityNameState } from './http-project-store'

interface RenameOptions {
  onSubmit(key: string, baseName: string | null, name: string | null): Promise<ActivityNameState>
  onUpdated(key: string, state: ActivityNameState): void
  onConflict?(key: string, current: ActivityNameState): void
}

export function mountActivityRename(options: RenameOptions) {
  const dialog = document.querySelector<HTMLDialogElement>('#activity-rename-dialog')!
  const form = dialog.querySelector('form')!
  const input = form.querySelector('input')!
  const heading = form.querySelector<HTMLElement>('#activity-rename-heading-text')!
  const status = form.querySelector<HTMLElement>('[role=status]')!
  const save = form.querySelector<HTMLButtonElement>('button[type=submit]')!
  const cancel = form.querySelector<HTMLButtonElement>('[data-rename-cancel]')!
  const inherit = form.querySelector<HTMLButtonElement>('[data-rename-inherit]')!
  let opener: HTMLElement
  let key: string
  let current: ActivityNameState
  let initialInheritedText: string | undefined
  let pending = false
  let composing = false
  let composingEnter = false

  function message(text: string, error = false) {
    status.textContent = text
    status.toggleAttribute('data-error', error)
  }

  function updateState(state: ActivityNameState) {
    current = state
    heading.textContent = state.documentTitle
    inherit.hidden = state.workspaceName === null
  }

  function open(
    trigger: HTMLElement,
    activityKey: string,
    workspaceName: string | null,
    documentTitle: string,
  ) {
    if (dialog.open || pending) return
    opener = trigger
    key = activityKey
    updateState({ workspaceName, documentTitle })
    input.value = workspaceName ?? documentTitle
    initialInheritedText = workspaceName === null ? input.value.trim().normalize('NFC') : undefined
    input.removeAttribute('aria-invalid')
    message('')
    composing = composingEnter = false
    dialog.showModal()
    input.focus()
    input.select()
  }

  function setPending(value: boolean) {
    pending = value
    if (value) form.setAttribute('aria-busy', 'true')
    else form.removeAttribute('aria-busy')
    input.readOnly = cancel.disabled = inherit.disabled = save.disabled = value
  }

  function showError(error: unknown) {
    if (error instanceof ActivityRenameConflict) {
      updateState(error.current)
      const latest =
        current.workspaceName === null
          ? '目前沿用頁面標題。'
          : '目前的工作區名稱是「' + current.workspaceName + '」。'
      message('另一個視窗已變更名稱。' + latest + '請核對後再送出。', true)
      options.onConflict?.(key, current)
    } else if (
      error instanceof HttpError &&
      (error.code === 'rename_name_taken' || error.status === 422)
    ) {
      input.setAttribute('aria-invalid', 'true')
      message(
        error.code === 'rename_name_taken'
          ? '已有同名活動。請輸入其他工作區名稱。'
          : '請輸入 1 至 80 字的工作區名稱。',
        true,
      )
    } else if (error instanceof HttpError && (error.status === 419 || error.status === 401)) {
      message('登入已失效。請重新登入後再更改工作區名稱。', true)
    } else if (error instanceof HttpError && error.status === 404) {
      message('找不到這個活動頁。請回到活動清單確認。', true)
    } else {
      message('尚未確認名稱是否已儲存。請檢查連線後再試。', true)
    }
    input.focus()
  }

  async function submit(useDocumentTitle: boolean) {
    if (!dialog.open || pending || composing || composingEnter) return
    const name =
      useDocumentTitle || input.value.trim().normalize('NFC') === initialInheritedText
        ? null
        : normalizedWorkspaceName(input.value)
    if (name === undefined) {
      message('請輸入 1 至 80 字的工作區名稱。', true)
      input.setAttribute('aria-invalid', 'true')
      input.focus()
      return
    }
    input.removeAttribute('aria-invalid')
    setPending(true)
    message('正在儲存名稱…')
    let result: ActivityNameState
    try {
      // Even an unchanged name needs confirmation after a response was lost.
      result = await options.onSubmit(key, current.workspaceName, name)
    } catch (error) {
      setPending(false)
      showError(error)
      return
    }
    setPending(false)
    dialog.close()
    options.onUpdated(key, result)
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    void submit(false)
  })
  inherit.addEventListener('click', () => void submit(true))
  cancel.addEventListener('click', () => dialog.close())
  dialog.addEventListener('cancel', (event) => {
    if (pending) event.preventDefault()
  })
  dialog.addEventListener('close', () => {
    if (!dialog.open && opener?.isConnected) opener.focus({ preventScroll: true })
  })
  input.addEventListener('compositionstart', () => {
    composing = true
  })
  input.addEventListener('compositionend', () => {
    composing = false
  })
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.isComposing || composing || event.keyCode === 229)) {
      composingEnter = true
      window.setTimeout(() => {
        composingEnter = false
      }, 0)
    }
  })
  input.addEventListener('input', () => {
    if (input.hasAttribute('aria-invalid')) {
      input.removeAttribute('aria-invalid')
      message('')
    }
  })
  return { open, isSaving: () => pending }
}
