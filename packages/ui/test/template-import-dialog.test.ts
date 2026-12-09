import type { TemplateDef } from '@cluion/sigil-core'
import { expect, it, vi } from 'vitest'
import { openTemplateImportDialog } from '../src/template-import-dialog.js'

it('retries only the failed file and refreshes acknowledged imports without saving again', async () => {
  const surface = document.createElement('div')
  const trigger = document.createElement('button')
  surface.append(trigger)
  document.body.append(surface)
  const makeFile = (id: string) => ({
    filename: id + '.sigil-template.json',
    template: { id, label: id, node: { id: 'text', type: 'text' } },
  })
  const save = vi.fn<(template: TemplateDef) => Promise<void>>()
  save.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('store busy'))
  save.mockResolvedValue(undefined)
  const refresh = vi.fn<(ids: readonly string[]) => Promise<boolean>>()
  refresh.mockResolvedValueOnce(false).mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  const onClose = vi.fn()
  const handle = openTemplateImportDialog({
    mount: surface,
    surface,
    trigger,
    files: [makeFile('opening'), makeFile('visitor')],
    save,
    refresh: (ids) => refresh([...ids]),
    onClose,
  })
  try {
    const dialog = surface.querySelector('dialog')!
    const find = (name: string) =>
      Array.from(dialog.querySelectorAll('button')).find((button) => button.textContent === name)!
    const submit = find('匯入所選範本')
    submit.click()
    await vi.waitFor(() => expect(submit.disabled).toBe(false))
    expect(dialog.textContent).toContain('儲存失敗，可以重試。')
    expect(save.mock.calls.map(([template]) => template.id)).toEqual(['opening', 'visitor'])
    const retry = find('重新載入圖庫')
    submit.click()
    await vi.waitFor(() => expect(retry.disabled).toBe(false))
    expect(save.mock.calls.map(([template]) => template.id)).toEqual([
      'opening',
      'visitor',
      'visitor',
    ])
    expect(submit.hidden).toBe(true)
    retry.click()
    await vi.waitFor(() => expect(retry.textContent).toBe('在區塊庫查看'))
    expect(save).toHaveBeenCalledTimes(3)
    expect(refresh.mock.calls).toEqual([
      [['opening']],
      [['opening', 'visitor']],
      [['opening', 'visitor']],
    ])
    retry.click()
    expect(onClose).toHaveBeenCalledExactlyOnceWith('opening')
  } finally {
    handle.close()
    surface.remove()
  }
})
