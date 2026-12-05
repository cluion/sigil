// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import markup from '../resources/views/activity-rename-dialog.blade.php?raw'
import { mountActivityRename } from '../resources/js/activity-rename-dialog'
import {
  ActivityRenameConflict,
  HttpError,
  type ActivityNameState,
} from '../resources/js/http-project-store'

const title = '夜間導覽'

function setup(baseName: string | null) {
  const trigger = document.createElement('button')
  const parsed = new DOMParser().parseFromString(markup, 'text/html').querySelector('dialog')!
  const dialog = document.importNode(parsed, true)
  document.body.replaceChildren(trigger, dialog)
  const onUpdated = vi.fn()
  const onConflict = vi.fn()
  const onSubmit = vi.fn<
    (key: string, base: string | null, name: string | null) => Promise<ActivityNameState>
  >(async (_key, _base, workspaceName) => ({ workspaceName, documentTitle: title }))
  const rename = mountActivityRename({ onSubmit, onUpdated, onConflict })
  rename.open(trigger, 'exhibit', baseName, title)
  const form = dialog.querySelector('form')!
  const input = form.querySelector('input')!
  const inherit = form.querySelector<HTMLButtonElement>('[data-rename-inherit]')!
  const submit = () => form.dispatchEvent(new SubmitEvent('submit', { cancelable: true }))
  return { rename, trigger, dialog, input, inherit, submit, onSubmit, onConflict, onUpdated }
}

afterEach(() => document.body.replaceChildren())

it('ignores IME confirmation and keeps the automatic page name on an unchanged submission', async () => {
  const { dialog, input, inherit, submit, onSubmit, onUpdated } = setup(null)
  expect(inherit.hidden).toBe(true)
  expect(input.value).toBe(title)
  expect(document.activeElement).toBe(input)
  input.dispatchEvent(new CompositionEvent('compositionstart'))
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }))
  input.dispatchEvent(new CompositionEvent('compositionend'))
  submit()
  expect(onSubmit).not.toHaveBeenCalled()
  await new Promise((resolve) => window.setTimeout(resolve, 0))
  input.value = '  ' + title + '  '
  submit()
  await vi.waitFor(() => expect(dialog.open).toBe(false))
  expect(onSubmit).toHaveBeenCalledExactlyOnceWith('exhibit', null, null)
  expect(onUpdated).toHaveBeenCalledExactlyOnceWith('exhibit', {
    workspaceName: null,
    documentTitle: title,
  })
})

it('keeps a competing edit visible until the user confirms against the new name', async () => {
  const { dialog, input, submit, onSubmit, onConflict, onUpdated } = setup('舊的名稱')
  const newer = { workspaceName: '另一個視窗', documentTitle: '更新後的標題' }
  onSubmit.mockRejectedValueOnce(new ActivityRenameConflict(newer))
  input.value = '  Cafe\u0301  '
  submit()
  await vi.waitFor(() => expect(onConflict).toHaveBeenCalledExactlyOnceWith('exhibit', newer))
  expect(dialog.open).toBe(true)
  expect(input.value).toBe('  Cafe\u0301  ')
  expect(dialog.querySelector('#activity-rename-heading-text')?.textContent).toBe(
    newer.documentTitle,
  )
  expect(dialog.querySelector('[role=status]')?.textContent).toContain(newer.workspaceName)
  expect(onSubmit).toHaveBeenCalledExactlyOnceWith('exhibit', '舊的名稱', 'Café')
  expect(onUpdated).not.toHaveBeenCalled()
  submit()
  await vi.waitFor(() => expect(dialog.open).toBe(false))
  expect(onSubmit).toHaveBeenLastCalledWith('exhibit', '另一個視窗', 'Café')
})

it('confirms a return to the original name after a response was lost and then supports following the heading', async () => {
  const { rename, trigger, dialog, input, inherit, submit, onSubmit, onUpdated } = setup('原名稱')
  onSubmit.mockRejectedValueOnce(new Error('connection lost'))
  input.value = '新名稱'
  submit()
  expect(rename.isSaving()).toBe(true)
  submit()
  expect(onSubmit).toHaveBeenCalledTimes(1)
  await vi.waitFor(() => expect(rename.isSaving()).toBe(false))
  expect(dialog.open).toBe(true)
  expect(onUpdated).not.toHaveBeenCalled()
  input.value = '原名稱'
  submit()
  await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledTimes(1))
  expect(onSubmit).toHaveBeenLastCalledWith('exhibit', '原名稱', '原名稱')
  rename.open(trigger, 'exhibit', '原名稱', title)
  expect(inherit.hidden).toBe(false)
  inherit.click()
  await vi.waitFor(() => expect(dialog.open).toBe(false))
  expect(onSubmit).toHaveBeenLastCalledWith('exhibit', '原名稱', null)
})

it('keeps the field editable on a duplicate name or invalid normalized input', async () => {
  const { input, dialog, submit, onSubmit } = setup('原名稱')
  input.value = ' '
  submit()
  expect(input.getAttribute('aria-invalid')).toBe('true')
  expect(onSubmit).not.toHaveBeenCalled()
  input.value = '被使用的名稱'
  onSubmit.mockRejectedValueOnce(new HttpError(409, 'Rename activity', 'rename_name_taken'))
  submit()
  await vi.waitFor(() => expect(input.getAttribute('aria-invalid')).toBe('true'))
  expect(dialog.open).toBe(true)
  expect(input.value).toBe('被使用的名稱')
  expect(input.readOnly).toBe(false)
})
