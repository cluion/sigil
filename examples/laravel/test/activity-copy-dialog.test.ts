// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SigilDoc } from '@cluion/sigil-core'
import markup from '../resources/views/activity-copy-dialog.blade.php?raw'
import localMarkup from '../../../demo/activity/index.html?raw'
import { mountActivityCopy } from '../resources/js/activity-copy-dialog'

const initial: SigilDoc = { version: 1, root: { id: 'title', type: 'text', content: '初稿' } }
const cleanups: Array<() => void> = []

function mount(html = markup, sourceName = '工作坊') {
  const trigger = document.createElement('button')
  const dialog = new DOMParser().parseFromString(html, 'text/html').querySelector('dialog')!
  document.body.replaceChildren(trigger, document.importNode(dialog, true))
  const form = document.querySelector('form')!
  const name = form.querySelector('input')!
  const submit = () => form.dispatchEvent(new SubmitEvent('submit', { cancelable: true }))
  const capture = vi.fn((): SigilDoc => structuredClone(initial))
  const saveCopy = vi.fn<(name: string, doc: SigilDoc, id: string) => Promise<string>>(
    async (name) => '/editor/' + name,
  )
  const editor = mountActivityCopy({ trigger, sourceName: () => sourceName, capture, saveCopy })
  cleanups.push(() => editor.destroy())
  trigger.click()
  return { name, submit, capture, saveCopy, form, trigger }
}

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  document.body.replaceChildren()
})

describe('activity copy dialog', () => {
  it('suggests a usable workspace name from a multiline title with combining characters', async () => {
    const { name, submit, saveCopy } = mount(markup, '親子\t手作\n' + 'e\u0301'.repeat(75))
    expect(name.value).toBe('親子 手作 ' + 'é'.repeat(70) + '（副本）')
    submit()
    await vi.waitFor(() => expect(saveCopy).toHaveBeenCalledOnce())
  })

  it.each([
    ['Laravel', markup],
    ['local', localMarkup],
  ])(
    '%s accepts a pasted name at the normalized limit and rejects invalid URL characters',
    async (_host, html) => {
      const { name, submit, saveCopy } = mount(html)
      expect(name.hasAttribute('maxlength')).toBe(false)
      name.value = 'x'.repeat(79) + String.fromCharCode(0xd83e)
      submit()
      expect(saveCopy).not.toHaveBeenCalled()
      expect(name.getAttribute('aria-invalid')).toBe('true')
      name.value = '  ' + 'e\u0301'.repeat(76) + '🎪🎪 '
      submit()
      await vi.waitFor(() => expect(saveCopy).toHaveBeenCalledOnce())
      expect(saveCopy.mock.calls[0]![0]).toBe('é'.repeat(76) + '🎪🎪')
    },
  )

  it('reuses a failed submission only while the name and document still match', async () => {
    const { submit, form, saveCopy, capture } = mount()
    saveCopy.mockRejectedValue(new Error('connection lost'))
    async function trySaving() {
      submit()
      await vi.waitFor(() => expect(form.hasAttribute('aria-busy')).toBe(false))
    }
    await trySaving()
    await trySaving()
    capture.mockReturnValue({ ...initial, root: { ...initial.root, content: '新內容' } })
    await trySaving()
    const [first, retry, edited] = saveCopy.mock.calls
    expect(retry).toEqual(first)
    expect(edited![2]).not.toEqual(first![2])
    expect(edited![1].root.content).toBe('新內容')
  })
})
