import type { TemplateDef } from '@cluion/sigil-core'
import { afterEach, expect, it, vi } from 'vitest'
import { openTemplateDetailsDialog } from '../src/template-details-dialog.js'

const template: TemplateDef = {
  id: 'workshop-card',
  label: '活動卡片',
  category: '春季活動',
  node: { id: 'title', type: 'text', content: '初版' },
}

let cleanup: (() => void) | undefined
afterEach(() => {
  cleanup?.()
  cleanup = undefined
})

function fixture(copy = false) {
  const surface = document.createElement('div')
  const trigger = document.createElement('button')
  surface.append(trigger)
  document.body.append(surface)
  const save = vi.fn<Parameters<typeof openTemplateDetailsDialog>[0]['save']>()
  const read = vi.fn<(id: string) => Promise<TemplateDef | undefined>>()
  const reload = vi.fn<(id: string) => Promise<boolean>>()
  const onClose = vi.fn()
  const handle = openTemplateDetailsDialog({
    mount: surface,
    surface,
    trigger,
    template,
    copy,
    save,
    read,
    reload,
    onClose,
  })
  cleanup = () => {
    handle.close()
    surface.remove()
  }
  const dialog = surface.querySelector('dialog')!
  const [name, category] = dialog.querySelectorAll<HTMLInputElement>('input')
  const primary = dialog.querySelector<HTMLButtonElement>('button[type=submit]')!
  return { name: name!, category: category!, primary, save, read, reload, onClose }
}

it('uses the latest template content and preserves the edited category after a conflict', async () => {
  const { name, category, primary, save, read } = fixture()
  const current = {
    ...template,
    label: '更新後的名稱',
    node: { ...template.node, content: '已更新的版面' },
  }
  save.mockResolvedValueOnce('stale').mockResolvedValueOnce('saved')
  read.mockResolvedValue(current)
  category.value = '秋季活動'
  category.dispatchEvent(new Event('input', { bubbles: true }))
  primary.click()
  await vi.waitFor(() => expect(primary.textContent).toBe('重新載入範本'))
  primary.click()
  await vi.waitFor(() => expect(primary.textContent).toBe('儲存變更'))
  expect(read).toHaveBeenCalledExactlyOnceWith(template.id)
  expect(name.value).toBe(current.label)
  expect(category.value).toBe('秋季活動')
  primary.click()
  await vi.waitFor(() => expect(primary.textContent).toBe('在區塊庫查看'))
  expect(save.mock.calls[1]?.slice(0, 2)).toEqual([current, { ...current, category: '秋季活動' }])
})

it('retries only the library read when a duplicate has already been saved', async () => {
  const { primary, save, reload, onClose } = fixture(true)
  save.mockResolvedValue('saved-needs-reload')
  reload.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  primary.click()
  await vi.waitFor(() => expect(primary.textContent).toBe('重新載入圖庫'))
  const [, copy] = save.mock.calls[0]!
  expect(copy.id).not.toBe(template.id)
  expect(copy).toEqual({ ...template, id: copy.id, label: '活動卡片 副本' })
  primary.click()
  await vi.waitFor(() => expect(primary.disabled).toBe(false))
  expect(primary.textContent).toBe('重新載入圖庫')
  primary.click()
  await vi.waitFor(() => expect(primary.textContent).toBe('在區塊庫查看'))
  expect(save).toHaveBeenCalledOnce()
  expect(reload.mock.calls).toEqual([[copy.id], [copy.id]])
  primary.click()
  expect(onClose).toHaveBeenCalledExactlyOnceWith(copy.id)
})
