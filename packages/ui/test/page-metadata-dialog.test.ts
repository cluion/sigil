import { expect, it } from 'vitest'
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
