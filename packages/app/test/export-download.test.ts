import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SigilDoc } from '@cluion/sigil-core'
import { createApp, type AppOptions } from '../src/index.js'

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup()
  vi.restoreAllMocks()
})

function pending<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { resolve, promise }
}

function fixture(
  prepareDownload?: AppOptions['prepareDownload'],
  getExportTitle?: AppOptions['getExportTitle'],
) {
  const original = '/media/cover.png'
  const doc: SigilDoc = {
    version: 1,
    meta: { title: 'Workshop' },
    root: { id: 'photo', type: 'image', attributes: { src: original, alt: 'Cover' } },
  }
  const mount = document.createElement('div')
  document.body.appendChild(mount)
  const save = vi.fn()
  const app = createApp({
    mount,
    doc,
    prepareDownload,
    getExportTitle,
    store: { save, load: () => null },
  })
  cleanups.push(() => {
    app.destroy()
    mount.remove()
  })
  const urls = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:download')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  function open() {
    mount.querySelector<HTMLButtonElement>('[data-command-id="export"]')!.click()
    const dialog = document.querySelector<HTMLElement>('.sigil-dialog-backdrop')!
    return {
      primary: dialog.querySelector<HTMLButtonElement>('.sigil-btn--primary')!,
      button: (text: string) =>
        Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent === text)!,
      status: dialog.querySelector('[role="status"]')!,
      source: dialog.querySelector('textarea')!,
      format: dialog.querySelector<HTMLSelectElement>('.sigil-export-source select')!,
      sourceFeedback: dialog.querySelector('.sigil-export-source-feedback')!,
      filename: dialog.querySelector<HTMLInputElement>('.sigil-export-filename input')!,
    }
  }
  async function downloadedHTML() {
    const blob = urls.mock.calls.at(-1)![0] as Blob
    return blob.text()
  }
  const downloadedName = () => {
    const anchor = click.mock.contexts.at(-1)
    return anchor instanceof HTMLAnchorElement ? anchor.download : undefined
  }
  return { app, open, original, urls, click, downloadedHTML, downloadedName, save }
}

describe('HTML download preparation', () => {
  it('uses the named workspace by default and validates a session-only custom filename', () => {
    const scene = fixture(undefined, () => 'Reader title from host')
    scene.app.setDocumentTitle('春季工作坊')
    const dialog = scene.open()
    expect(dialog.filename.value).toBe('春季工作坊')
    const enter = () =>
      dialog.filename.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    const type = (value: string) => {
      dialog.filename.value = value
      dialog.filename.dispatchEvent(new Event('input'))
    }
    type('../講義')
    expect(dialog.filename.getAttribute('aria-invalid')).toBe('true')
    expect(dialog.primary.disabled).toBe(true)
    enter()
    expect(scene.click).not.toHaveBeenCalled()
    type('工作坊 $&.HTML')
    expect(dialog.primary.disabled).toBe(false)
    enter()
    expect(scene.downloadedName()).toBe('工作坊 $&.html')
    expect(scene.app.isDirty()).toBe(false)
    expect(scene.app.engine.canUndo()).toBe(false)
    dialog.button('使用頁面名稱').click()
    expect(dialog.filename.value).toBe('春季工作坊')
    dialog.primary.click()
    expect(scene.downloadedName()).toBe('春季工作坊.html')
  })

  it('exports the reader title and description as text and omits a cleared description', async () => {
    const scene = fixture(undefined, () => 'Default from host')
    const { engine } = scene.app
    const readerTitle = 'Open day & <workshop>'
    const description = 'Families say "hello" & see <prints> $&'
    engine.updatePageMetadata!(engine.toJSON().meta, { seoTitle: readerTitle, description })
    const first = scene.open()
    first.primary.click()
    const downloaded = new DOMParser().parseFromString(await scene.downloadedHTML(), 'text/html')
    expect(downloaded.title).toBe(readerTitle)
    expect(downloaded.head.querySelector('meta[name=description]')?.getAttribute('content')).toBe(
      description,
    )
    expect(downloaded.querySelector('workshop, prints')).toBeNull()
    expect(first.source.value).toBe(scene.app.toHTML())
    first.button('關閉').click()
    engine.updatePageMetadata!(engine.toJSON().meta, { seoTitle: '', description: '' })
    scene.open().primary.click()
    const defaults = new DOMParser().parseFromString(await scene.downloadedHTML(), 'text/html')
    expect(defaults.title).toBe('Default from host')
    expect(defaults.head.querySelector('meta[name=description]')).toBeNull()
  })

  it('copies either source format and shows the exact standalone result after host preparation', async () => {
    const embedded = 'data:image/png;base64,AA=='
    const prepare = vi.fn((doc: SigilDoc) => {
      doc.root.attributes!.src = embedded
      doc.meta!.seoTitle = 'Prepared & ready'
      return doc
    })
    const scene = fixture(prepare)
    const clipboard = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    const dialog = scene.open()
    const fragment = dialog.source.value
    function format(value: 'page' | 'fragment') {
      dialog.format.value = value
      dialog.format.dispatchEvent(new Event('change'))
    }
    expect(fragment).not.toContain('<!doctype html>')
    format('page')
    const originalPage = dialog.source.value
    expect(originalPage).toMatch(/^<!doctype html>/)
    expect(originalPage).toContain('<title>Workshop</title>')
    expect(originalPage).toContain(scene.original)
    expect(dialog.sourceFeedback.textContent).toContain('原始資源網址')
    expect(prepare).not.toHaveBeenCalled()
    dialog.button('複製完整 HTML').click()
    expect(clipboard).toHaveBeenLastCalledWith(originalPage)
    await vi.waitFor(() => expect(dialog.button('已複製')).toBeDefined())

    dialog.primary.click()
    await vi.waitFor(() => expect(dialog.source.value).toContain(embedded))
    const publishedSource = await scene.downloadedHTML()
    expect(dialog.source.value).toBe(publishedSource)
    expect(publishedSource).toContain('<title>Prepared &amp; ready</title>')
    expect(dialog.sourceFeedback.textContent).toContain('Workshop.html')
    dialog.button('複製完整 HTML').click()
    expect(clipboard).toHaveBeenLastCalledWith(publishedSource)
    format('fragment')
    expect(dialog.source.value).toBe(fragment)
    expect(dialog.sourceFeedback.textContent).toBe('')
    dialog.button('複製').click()
    expect(clipboard).toHaveBeenLastCalledWith(fragment)
    expect(prepare).toHaveBeenCalledOnce()
    expect(scene.app.isDirty()).toBe(false)
    expect(scene.app.engine.canUndo()).toBe(false)
  })

  it('uses a detached opening snapshot for one download and keeps clipboard, engine and saved data unchanged by the host', async () => {
    const gate = pending<void>()
    const embedded = 'data:image/png;base64,AA=='
    const prepare = vi.fn(async (doc: SigilDoc) => {
      await gate.promise
      expect(doc.root.attributes?.src).toBe('/media/cover.png')
      doc.root.attributes!.src = embedded
      doc.meta!.title = 'Prepared & ready'
      doc.meta!.language = 'ar-EG'
      doc.meta!.direction = 'rtl'
      doc.stylesheets = [
        { id: 'print-layout', rules: 'body > img:first-child { object-fit: cover }' },
      ]
      return doc
    })
    const scene = fixture(prepare)
    const before = scene.app.toHTML()
    const dialog = scene.open()
    dialog.filename.value = '確認後下載.HTML'
    dialog.filename.dispatchEvent(new Event('input'))
    expect(prepare).not.toHaveBeenCalled()
    expect(dialog.source.value).toBe(before)
    scene.app.engine.update('photo', { attributes: { src: '/media/new.png', alt: 'New' } })
    const saved = await scene.app.save()
    const history = scene.app.engine.canUndo()
    dialog.primary.click()
    dialog.primary.click()
    expect(prepare).toHaveBeenCalledTimes(1)
    expect(dialog.primary.getAttribute('aria-disabled')).toBe('true')
    expect(dialog.filename.readOnly).toBe(true)
    expect(dialog.status.textContent).toBe('正在準備下載檔…')
    scene.app.setLocale('en')
    expect(dialog.status.textContent).toBe('Preparing download…')
    const clipboard = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    dialog.button('Copy').click()
    expect(clipboard).toHaveBeenCalledWith(before)
    expect(scene.urls).not.toHaveBeenCalled()
    gate.resolve()
    await vi.waitFor(() => expect(scene.click).toHaveBeenCalledOnce())
    expect(scene.downloadedName()).toBe('確認後下載.html')
    const file = await scene.downloadedHTML()
    expect(file).toContain('<title>Prepared &amp; ready</title>')
    const downloaded = new DOMParser().parseFromString(file, 'text/html')
    expect(downloaded.documentElement.lang).toBe('ar-EG')
    expect(downloaded.documentElement.dir).toBe('rtl')
    expect(downloaded.head.querySelector('style')?.textContent).toContain('body > img:first-child')
    expect(downloaded.body.firstElementChild?.localName).toBe('img')
    expect(file).toContain(embedded)
    expect(file).not.toContain('/media/new.png')
    expect(dialog.source.value).toBe(before)
    expect(scene.app.toJSON()).toEqual(saved)
    expect(scene.app.toHTML()).toContain('/media/new.png')
    expect(scene.app.isDirty()).toBe(false)
    expect(scene.app.engine.canUndo()).toBe(history)
    expect(scene.save).toHaveBeenCalledOnce()
    scene.app.engine.undo()
    expect(scene.app.toHTML()).toBe(before)
    expect(scene.app.engine.canUndo()).toBe(false)
  })

  it('offers retry and an explicit original-URL download without reusing a partially transformed document', async () => {
    const prepare = vi.fn((doc: SigilDoc) => {
      expect(doc.root.attributes?.src).toBe('/media/cover.png')
      doc.root.attributes!.src = 'data:image/png;base64,AA=='
      if (prepare.mock.calls.length === 1) throw new Error('Internal response detail')
      return doc
    })
    const scene = fixture(prepare)
    const dialog = scene.open()
    const original = dialog.button('依原網址下載')
    expect(original.hidden).toBe(true)
    original.click()
    expect(scene.click).not.toHaveBeenCalled()
    dialog.primary.click()
    await vi.waitFor(() => expect(dialog.status.textContent).toContain('下載失敗'))
    expect(dialog.status.textContent).not.toContain('Internal response detail')
    expect(original.hidden).toBe(false)
    expect(scene.click).not.toHaveBeenCalled()
    original.click()
    expect(await scene.downloadedHTML()).toContain(scene.original)
    expect(dialog.status.textContent).toBe('已開始下載使用原網址的 HTML。')
    expect(prepare).toHaveBeenCalledOnce()
    dialog.primary.click()
    await vi.waitFor(() => expect(scene.click).toHaveBeenCalledTimes(2))
    expect(await scene.downloadedHTML()).toContain('data:image/png')
    expect(original.hidden).toBe(true)
    expect(scene.app.engine.canUndo()).toBe(false)
    expect(scene.app.isDirty()).toBe(false)
  })

  it.each(['close', 'replace', 'destroy'] as const)(
    'aborts on %s and ignores a late host result',
    async (action) => {
      const gate = pending<SigilDoc>()
      const prepare = vi.fn<NonNullable<AppOptions['prepareDownload']>>(() => gate.promise)
      const scene = fixture(prepare)
      const dialog = scene.open()
      dialog.primary.click()
      const [copy, signal] = prepare.mock.calls[0]!
      if (action === 'close')
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      if (action === 'replace') scene.open()
      if (action === 'destroy') scene.app.destroy()
      expect(signal.aborted).toBe(true)
      dialog.primary.click()
      gate.resolve(copy)
      await gate.promise
      expect(scene.urls).not.toHaveBeenCalled()
      expect(scene.click).not.toHaveBeenCalled()
      expect(prepare).toHaveBeenCalledOnce()
    },
  )

  it('downloads the original fragment synchronously for a host without preparation', async () => {
    const scene = fixture()
    const dialog = scene.open()
    expect(dialog.button('依原網址下載')).toBeUndefined()
    dialog.primary.click()
    expect(scene.click).toHaveBeenCalledOnce()
    expect(await scene.downloadedHTML()).toContain(dialog.source.value)
  })

  it('releases the download URL and anchor if the browser rejects the click', async () => {
    const scene = fixture((doc) => doc)
    scene.click.mockImplementationOnce(() => {
      throw new Error('Download blocked')
    })
    const dialog = scene.open()
    dialog.primary.click()
    await vi.waitFor(() => expect(dialog.status.textContent).toContain('下載失敗'))
    expect(document.querySelector('a[download]')).toBe(null)
    expect(URL.revokeObjectURL).toHaveBeenCalledOnce()
    expect(dialog.button('依原網址下載').hidden).toBe(true)
    dialog.primary.click()
    await vi.waitFor(() => expect(scene.click).toHaveBeenCalledTimes(2))
  })
})
