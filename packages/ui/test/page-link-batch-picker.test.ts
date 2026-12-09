import { expect, it, vi } from 'vitest'
import { createPageLinkBatchAction } from '../src/page-link-batch-picker.js'

it('沒有宿主目錄時仍可加入本頁區段，並在確認時重新檢查已在選單的網址', () => {
  const mount = document.createElement('div')
  mount.className = 'sigil-sdk'
  document.body.append(mount)
  const owner = new AbortController()
  const existing = new Set<string>()
  const onPick = vi.fn()
  const button = createPageLinkBatchAction(document, {
    signal: owner.signal,
    sections: () => [
      { title: '場次', href: '#sessions', anchor: 'sessions', sectionId: 'schedule-node' },
      { title: '費用', href: '#prices', anchor: 'prices', sectionId: 'prices-node' },
    ],
    existing: () => existing,
    onPick,
  })
  mount.append(button)
  try {
    button.click()
    const dialog = mount.querySelector('dialog')!
    const entries = dialog.querySelectorAll<HTMLInputElement>('li input')
    expect(entries).toHaveLength(2)
    entries[0]!.click()
    entries[1]!.click()
    expect(onPick).not.toHaveBeenCalled()
    existing.add('#sessions')
    dialog.querySelector<HTMLButtonElement>('[data-confirm]')!.click()
    expect(onPick).toHaveBeenCalledOnce()
    expect(onPick.mock.calls[0]?.[0]).toEqual([
      expect.objectContaining({ title: '費用', href: '#prices', sectionId: 'prices-node' }),
    ])
    expect(mount.querySelector('dialog')).toBeNull()
    expect(document.activeElement).toBe(button)
  } finally {
    owner.abort()
    mount.remove()
  }
})
