import { expect, it, vi } from 'vitest'
import { createEngine } from '@cluion/sigil-core'
import { openPageMetadataDialog } from '../src/page-metadata-dialog.js'

it('holds a draft when the host updates the reviewed metadata', () => {
  const engine = createEngine()
  const mount = document.createElement('div')
  document.body.append(mount)
  const handle = openPageMetadataDialog({ engine, mount })
  try {
    const title = mount.querySelector('input')!
    const apply = mount.querySelector<HTMLButtonElement>('button[type=submit]')!
    title.value = 'A local draft'
    title.dispatchEvent(new Event('input'))
    expect(apply.disabled).toBe(false)
    engine.updatePageMetadata!(undefined, { seoTitle: 'Host edit' })
    expect(title.value).toBe('A local draft')
    expect(apply.disabled).toBe(true)
    expect(mount.querySelector('[role=status]')?.textContent).toContain('重新開啟')
    apply.click()
    expect(engine.toJSON().meta?.seoTitle).toBe('Host edit')
  } finally {
    handle.close()
    mount.remove()
    engine.destroy()
  }
})

it('offers shareable assets and removes the picker when the host closes settings', async () => {
  const engine = createEngine()
  const mount = document.createElement('div')
  document.body.append(mount)
  const handle = openPageMetadataDialog({
    engine,
    mount,
    assets: {
      list: () => [
        { id: 'workshop', url: '/media/workshop.webp' },
        { id: 'local-photo', url: 'blob:https://assets.example.com/local-photo' },
        { id: 'embedded-photo', url: 'data:image/png;base64,AA==' },
      ],
    },
  })
  try {
    const sharing = mount.querySelector<HTMLDetailsElement>('.sigil-page-sharing')!
    sharing.open = true
    const browse = mount.querySelector<HTMLButtonElement>('.sigil-page-share-picker')!
    browse.click()
    const picker = mount.querySelector<HTMLDialogElement>('.sigil-media-modal')!
    expect(picker.open).toBe(true)
    const cards = await vi.waitFor(() => {
      const matches = [...picker.querySelectorAll<HTMLButtonElement>('.sigil-media-card')]
      expect(matches.map((card) => card.querySelector('.sigil-media-name')?.textContent)).toEqual([
        'workshop',
      ])
      return matches
    })
    const url = new URL('/media/workshop.webp', document.baseURI).href
    expect(cards[0]!.querySelector('img')?.src).toBe(url)
    cards[0]!.click()
    expect(mount.querySelector<HTMLInputElement>('input[id$="-shareImageUrl"]')?.value).toBe(url)
    expect(engine.toJSON().meta?.shareImageUrl).toBeUndefined()
    browse.click()
    expect(mount.querySelector<HTMLDialogElement>('.sigil-media-modal')?.open).toBe(true)
    handle.close()
    expect(mount.querySelector('dialog')).toBeNull()
  } finally {
    handle.close()
    mount.remove()
    engine.destroy()
  }
})
