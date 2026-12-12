import { afterEach, describe, expect, it, vi } from 'vitest'
import { findNode, type SigilDoc } from '@cluion/sigil-core'
import { createApp, type AppOptions } from '../src/index.js'

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const close of cleanups.splice(0)) close()
  vi.restoreAllMocks()
})

function fixture(prepareDownload?: AppOptions['prepareDownload']) {
  const doc: SigilDoc = {
    version: 1,
    meta: { title: 'Print studio' },
    root: {
      id: 'page',
      type: 'section',
      children: [
        {
          id: 'contents',
          type: 'section',
          tagName: 'nav',
          attributes: { 'aria-label': 'Studio guide' },
          children: [
            { id: 'menu-title', type: 'text', tagName: 'p', content: 'Studio guide' },
            {
              id: 'menu-list',
              type: 'section',
              tagName: 'ol',
              children: [
                {
                  id: 'menu-row',
                  type: 'section',
                  tagName: 'li',
                  children: [
                    {
                      id: 'menu-link',
                      type: 'text',
                      tagName: 'a',
                      content: 'Doors open',
                      attributes: { href: '#doors-open' },
                      contentsSource: {
                        headingId: 'opening',
                        fragment: '#doors-open',
                        labels: {
                          desktop: 'Doors open',
                          tablet: 'Doors open',
                          mobile: 'Doors open',
                        },
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          id: 'opening',
          type: 'text',
          tagName: 'h2',
          content: 'Workshop check-in',
          attributes: { id: 'check-in' },
        },
        {
          id: 'book',
          type: 'text',
          tagName: 'a',
          attributes: { href: '#booking' },
          content: 'Book a ticket',
        },
      ],
    },
  }
  const mount = document.createElement('div')
  document.body.append(mount)
  const app = createApp({ mount, doc, prepareDownload })
  app.engine.select('book')
  cleanups.push(() => {
    app.destroy()
    mount.remove()
  })
  const exportButton = mount.querySelector<HTMLButtonElement>('[data-command-id=export]')!
  const preview = [...mount.querySelectorAll<HTMLButtonElement>('.sigil-topbar button')].find(
    (button) => button.textContent === '預覽',
  )!
  function open() {
    exportButton.focus()
    exportButton.click()
    const dialog = document.querySelector<HTMLElement>('.sigil-dialog-backdrop')!
    const source = dialog.querySelector<HTMLTextAreaElement>('.sigil-export-out')!
    const sourceDetails = source.closest('details')!
    const links = dialog.querySelector<HTMLDetailsElement>('details.sigil-page-links')!
    const health = dialog.querySelector<HTMLDetailsElement>('details.sigil-contents-health')!
    const filter = links.querySelector<HTMLButtonElement>('.sigil-page-links-filter')!
    const download = dialog.querySelector<HTMLButtonElement>('.sigil-btn--primary')!
    const review = () =>
      health.querySelector<HTMLButtonElement>('[data-contents-health-review=contents]')!
    function child() {
      review().click()
      const modal = mount.querySelector<HTMLDialogElement>('dialog.sigil-toc-update-dialog')!
      expect(modal.open).toBe(true)
      return {
        modal,
        action: (id: string) =>
          modal.querySelector<HTMLButtonElement>('[data-toc-update-action="' + id + '"]')!,
      }
    }
    return { dialog, source, sourceDetails, links, health, filter, download, review, child }
  }
  return { app, exportButton, preview, mount, open }
}

function openDetails(el: HTMLDetailsElement) {
  el.open = true
  el.dispatchEvent(new Event('toggle'))
}
function readerLink(html: string) {
  return new DOMParser().parseFromString(html, 'text/html').querySelector('nav a')!
}
function waitForHost() {
  let resolve!: (doc: SigilDoc) => void
  const promise = new Promise<SigilDoc>((done) => {
    resolve = done
  })
  return { resolve, promise }
}
function watchDownloads() {
  const urls = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:prepared-guide')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  const clicks = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  return { urls, clicks, file: () => (urls.mock.calls.at(-1)![0] as Blob).text() }
}

describe('從匯出檢查與更新頁面目錄', () => {
  it('從預覽取消後回到同一匯出視窗與目錄，保留來源選取、頁面連結篩選與畫布選取', () => {
    const { app, exportButton, preview, open } = fixture()
    preview.click()
    const selection = app.engine.getSelection(),
      before = app.engine.getTree()
    const { dialog, source, sourceDetails, health, links, filter, review, child } = open()
    const html = source.value
    openDetails(sourceDetails)
    source.setSelectionRange(5, 17)
    openDetails(links)
    filter.click()
    expect(filter.getAttribute('aria-pressed')).toBe('true')
    const original = review()
    const { modal, action } = child()
    expect(dialog.isConnected).toBe(false)
    expect(preview.getAttribute('aria-pressed')).toBe('false')
    action('choose').click()
    modal.querySelector<HTMLInputElement>('[data-toc-update-id=opening]')!.click()
    modal.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    expect(dialog.isConnected).toBe(true)
    expect(modal.isConnected).toBe(false)
    expect(preview.getAttribute('aria-pressed')).toBe('true')
    expect(source.value).toBe(html)
    expect([source.selectionStart, source.selectionEnd]).toEqual([5, 17])
    expect([sourceDetails.open, links.open, health.open]).toEqual([true, true, true])
    expect(filter.getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement).toBe(original)
    expect(app.engine.getSelection()).toBe(selection)
    expect(app.engine.getTree()).toBe(before)
    expect(app.engine.canUndo()).toBe(false)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(document.activeElement).toBe(exportButton)
  })

  it('單次套用同步更新 HTML、頁面連結與焦點，剪貼簿與已準備的下載均採用新內容', async () => {
    const prepare = vi.fn<NonNullable<AppOptions['prepareDownload']>>((doc) => {
      doc.meta!.title = 'Prepared guide'
      return doc
    })
    const files = watchDownloads(),
      clipboard = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    const { app, open } = fixture(prepare)
    const before = app.engine.getTree(),
      selection = app.engine.getSelection()
    const { dialog, source, sourceDetails, links, filter, health, download, child } = open()
    openDetails(sourceDetails)
    openDetails(links)
    filter.click()
    expect(links.querySelector('[data-page-link-id=menu-link]')).toBeTruthy()
    const { action } = child()
    action('apply').click()
    const link = readerLink(source.value)
    expect([link.textContent, link.getAttribute('href')]).toEqual([
      'Workshop check-in',
      '#check-in',
    ])
    expect(links.open).toBe(true)
    expect(sourceDetails.open).toBe(true)
    expect(filter.getAttribute('aria-pressed')).toBe('true')
    expect(links.querySelector('[data-page-link-id=menu-link]')).toBeNull()
    expect(links.querySelector('[data-page-link-id=book]')).toBeTruthy()
    expect(document.activeElement).toBe(
      health.querySelector(
        '[data-contents-health-nav=contents][data-contents-health-status=current]',
      ),
    )
    expect(app.engine.getSelection()).toBe(selection)
    const copy = [...dialog.querySelectorAll('button')].find((b) => b.textContent === '複製')!
    copy.click()
    expect(clipboard).toHaveBeenCalledWith(source.value)
    download.click()
    await vi.waitFor(() => expect(files.clicks).toHaveBeenCalledOnce())
    expect(findNode(prepare.mock.calls[0]![0].root, 'menu-link')?.attributes?.href).toBe(
      '#check-in',
    )
    const file = await files.file()
    expect(file).toContain('<title>Prepared guide</title>')
    expect(readerLink(file).outerHTML).toBe(link.outerHTML)
    expect(app.toJSON().meta?.title).toBe('Print studio')
    const after = app.engine.getTree()
    app.engine.undo()
    expect(app.engine.canUndo()).toBe(false)
    expect(app.engine.getTree()).toBe(before)
    app.engine.redo()
    expect(app.engine.getTree()).toBe(after)
  })

  it.each(['before review', 'while reviewing'] as const)(
    '來源目錄遭移除時返回最新來源碼與下載控制（%s）',
    (mode) => {
      const { app, open, mount } = fixture()
      const { dialog, source, download, health, review, child } = open()
      const stale = review()
      const update = mode === 'while reviewing' ? child() : undefined
      app.engine.remove('contents')
      if (update) {
        expect(update.action('apply').hidden).toBe(true)
        update.action('close').click()
      } else {
        stale.click()
        expect(dialog.querySelector('[role=status]')?.textContent).toContain('目錄已移除')
      }
      expect(mount.querySelector('.sigil-toc-update-dialog')).toBeNull()
      expect(readerLink(source.value)).toBeNull()
      expect(health.hidden).toBe(true)
      expect(document.activeElement).toBe(download)
      expect(app.engine.getSelection()).toBe('book')
    },
  )

  it('開啟目錄更新會中止舊下載，過時結果不會搶走第二次下載或清除忙碌狀態', async () => {
    const first = waitForHost(),
      second = waitForHost()
    const prepare = vi
      .fn<NonNullable<AppOptions['prepareDownload']>>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const files = watchDownloads(),
      { open } = fixture(prepare)
    const { download, child } = open()
    download.click()
    const [oldDoc, oldSignal] = prepare.mock.calls[0]!
    const update = child()
    expect(oldSignal.aborted).toBe(true)
    update.action('apply').click()
    download.click()
    const [newDoc, signal] = prepare.mock.calls[1]!
    first.resolve(oldDoc)
    await first.promise
    expect(download.getAttribute('aria-disabled')).toBe('true')
    expect(signal.aborted).toBe(false)
    expect(files.urls).not.toHaveBeenCalled()
    second.resolve(newDoc)
    await vi.waitFor(() => expect(files.clicks).toHaveBeenCalledOnce())
    expect(readerLink(await files.file()).getAttribute('href')).toBe('#check-in')
  })

  it('來源消失且匯出快照更新時，先前正在準備的下載無法送出', async () => {
    const gate = waitForHost()
    const prepare = vi.fn<NonNullable<AppOptions['prepareDownload']>>(() => gate.promise)
    const files = watchDownloads(),
      { app, open } = fixture(prepare)
    const { download, review, source } = open()
    download.click()
    const [oldDoc, signal] = prepare.mock.calls[0]!
    app.engine.remove('contents')
    review().click()
    expect(readerLink(source.value)).toBeNull()
    expect(signal.aborted).toBe(true)
    gate.resolve(oldDoc)
    await gate.promise
    expect(files.urls).not.toHaveBeenCalled()
  })
  it('舊快照的剪貼簿回應較晚返回時，新的目錄仍顯示尚可複製', async () => {
    let acknowledge!: () => void
    const written = new Promise<void>((resolve) => {
      acknowledge = resolve
    })
    const clipboard = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockReturnValueOnce(written)
      .mockResolvedValue(undefined)
    const { open } = fixture()
    const { dialog, child, source } = open()
    const copy = [...dialog.querySelectorAll('button')].find(
      (button) => button.textContent === '複製',
    )!
    const original = source.value
    copy.click()
    expect(clipboard).toHaveBeenCalledExactlyOnceWith(original)
    child().action('apply').click()
    expect(source.value).not.toBe(original)
    acknowledge()
    await written
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    expect(copy.textContent).toBe('複製')
    copy.click()
    expect(clipboard).toHaveBeenLastCalledWith(source.value)
    await vi.waitFor(() => expect(copy.textContent).toBe('已複製'))
  })

  it('宿主關閉時清理子視窗，忽略舊按鈕與延遲回傳的下載', async () => {
    const gate = waitForHost(),
      files = watchDownloads()
    const prepare = vi.fn<NonNullable<AppOptions['prepareDownload']>>(() => gate.promise)
    const { app, open } = fixture(prepare)
    const { download, child, dialog } = open()
    download.click()
    const [oldDoc, signal] = prepare.mock.calls[0]!
    const update = child(),
      lateApply = update.action('apply')
    app.destroy()
    lateApply.click()
    expect(signal.aborted).toBe(true)
    gate.resolve(oldDoc)
    await gate.promise
    expect(files.urls).not.toHaveBeenCalled()
    expect(update.modal.isConnected).toBe(false)
    expect(dialog.isConnected).toBe(false)
    expect(document.querySelector('.sigil-dialog-backdrop')).toBeNull()
  })
})
