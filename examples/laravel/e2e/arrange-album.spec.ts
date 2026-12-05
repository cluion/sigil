import { pathToFileURL } from 'node:url'
import { expect, test, type Locator, type Page, type Request } from '@playwright/test'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { childComponentIds, seedEditorPage } from './support/editor-page.js'
import { workshopCover, workshopCrops, workshopPage } from './support/media-preview.js'

const alts = ['油墨與木刻版框', '手壓右側紙角', '拿起橙色套印成品']
const captions = ['先在長桌備妥工具', '', '揭下紙張，檢查第二次套色。']
const collection = '週末版畫課相簿'
const original = ['figure-0', 'figure-1', 'figure-2']
const reordered = ['figure-2', 'figure-0', 'figure-1']

async function prepareAlbum(page: Page, key: string) {
  await seedEditorPage(page, key, workshopPage)
  const crops = await workshopCrops(page)
  const csrf = (await page.locator('meta[name=csrf-token]').getAttribute('content'))!
  const urls = [workshopCover]
  const cover = await page.request.get(workshopCover)
  expect(cover.status()).toBe(200)
  const embedded = ['data:image/webp;base64,' + (await cover.body()).toString('base64')]
  for (const i of [1, 2, 0]) {
    const response = await page.request.post('/sigil/assets', {
      headers: { 'X-CSRF-TOKEN': csrf },
      multipart: {
        file: {
          name: '工作坊試印-' + i + '.jpg',
          mimeType: 'image/jpeg',
          buffer: Buffer.from(crops[i]!.encoded, 'base64'),
        },
      },
    })
    expect(response.status()).toBe(201)
    urls.push((await response.json()).url)
    embedded.push('data:image/jpeg;base64,' + crops[i]!.encoded)
  }
  const figures: ComponentNode[] = original.map((id, i) => {
    const url = urls[i]!
    const img: ComponentNode = {
      id: 'photo-' + i,
      type: 'image',
      attributes: { src: url, alt: alts[i]! },
      style: { width: '100%', height: 'auto', display: 'block' },
    }
    const children: ComponentNode[] = [
      i !== 1
        ? img
        : {
            id: 'registration-link',
            type: 'section',
            tagName: 'a',
            attributes: { href: '/registration' },
            children: [
              {
                id: 'registration-picture',
                type: 'section',
                tagName: 'picture',
                attributes: { 'data-mobile-picture': 'v1' },
                children: [
                  {
                    id: 'registration-source',
                    type: 'section',
                    tagName: 'source',
                    attributes: {
                      'data-mobile-image': 'v1',
                      media: '(max-width: 480px)',
                      srcset: urls[3]!,
                    },
                  },
                  img,
                ],
              },
            ],
          },
    ]
    if (captions[i])
      children.push({
        id: 'caption-' + i,
        type: 'text',
        tagName: 'figcaption',
        content: captions[i],
        style: { 'white-space': 'pre-wrap' },
      })
    return {
      id,
      name: '工作坊照片',
      type: 'section',
      tagName: 'figure',
      style: { margin: '0' },
      children,
    }
  })
  const doc: SigilDoc = {
    ...workshopPage,
    root: {
      ...workshopPage.root,
      children: [
        {
          id: 'saved-album',
          type: 'section',
          name: collection,
          attributes: { 'aria-label': collection },
          style: {
            display: 'grid',
            'grid-template-columns': 'repeat(3, minmax(0, 1fr))',
            gap: '1rem',
          },
          responsiveStyles: { mobile: { 'grid-template-columns': 'minmax(0, 1fr)' } },
          children: figures,
        },
      ],
    },
  }
  const seeded = await page.request.put('/sigil/pages/' + key, {
    headers: { 'X-CSRF-TOKEN': csrf },
    data: { baseRevision: 1, doc },
  })
  expect(seeded.status()).toBe(200)
  await page.reload()
  return { embedded, doc, figures }
}

for (const touch of [false, true]) {
  test.describe(touch ? '觸控排列已存相簿' : '鍵盤排列已存相簿', () => {
    test.use({
      viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })
    test('從正在校稿的照片辨認與搜尋相簿，套用後儲存和匯出相同順序', async ({
      page,
      browser,
    }, info) => {
      const key = touch ? 'arrange-album-mobile' : 'arrange-album-desktop'
      const { embedded, doc, figures } = await prepareAlbum(page, key)
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const album = frame.locator('[data-sigil-id=saved-album]')
      const photo = album.locator('img[data-sigil-id=photo-2]')
      await expect(album.locator('img')).toHaveCount(3)
      await album
        .locator('img')
        .evaluateAll((imgs) => Promise.all(imgs.map((img) => (img as HTMLImageElement).decode())))
      const use = async (control: Locator) => {
        await expect(control).toBeEnabled()
        if (touch) await control.tap()
        else await control.press('Enter')
      }
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const side = page.locator('[data-compact-panel=settings]')
      async function tool(name: string) {
        if (touch && (await side.getAttribute('data-open')) === 'true')
          await use(side.getByRole('button', { name: '關閉面板', exact: true }))
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      if (touch) {
        await photo.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        const r = (await photo.boundingBox())!,
          f = (await page.locator('iframe[title="編輯畫布"]').boundingBox())!
        const x = (Math.max(r.x, f.x) + Math.min(r.x + r.width, f.x + f.width)) / 2
        const y = (Math.max(r.y, f.y) + Math.min(r.y + r.height, f.y + f.height)) / 2
        await page.touchscreen.tap(x, y)
        await use(button('編輯 ' + alts[2]!))
      } else {
        const tree = page.getByRole('tree', { name: '圖層', exact: true })
        const row = (id: string) => tree.locator('[role=treeitem][data-layer-id="' + id + '"]')
        for (const id of [doc.root.id, 'saved-album', 'figure-2'])
          if ((await row(id).getAttribute('aria-expanded')) === 'false')
            await row(id).press('ArrowRight')
        await use(row('photo-2'))
      }
      await expect(photo).toHaveAttribute('data-sigil-selected', '1')
      const open = page
        .locator('.sigil-inspector')
        .getByRole('button', { name: '排列相簿照片', exact: true })
      const editor = page.getByRole('dialog', { name: '排列相簿照片', exact: true })
      const list = editor.getByRole('listbox'),
        options = list.getByRole('option')
      const current = list.getByRole('option', { selected: true })
      const apply = editor.getByRole('button', { name: '套用順序', exact: true })
      const search = editor.getByRole('searchbox')
      const photosLoaded: string[] = []
      const trackPhoto = (req: Request) => {
        if (req.resourceType() === 'image' && /^https?:/.test(req.url()))
          photosLoaded.push(req.url())
      }
      await page
        .locator('.sigil-inspector .sigil-img-preview')
        .evaluateAll((images) => Promise.all(images.map((el) => (el as HTMLImageElement).decode())))
      page.on('request', trackPhoto)
      await use(open)
      await expect(current).toHaveAttribute('data-child-id', 'figure-2')
      await expect(list).toBeFocused()
      const thumb = list.locator('[data-reorder-thumbnail][data-ready] canvas')
      await expect(thumb).toHaveCount(3)
      const thumbBytes = await thumb.evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLCanvasElement).toDataURL()),
      )
      expect(new Set(thumbBytes).size).toBe(3)
      for (const [i, text] of [captions[0]!, alts[1]!, captions[2]!].entries())
        await expect(options.nth(i)).toContainText(text)
      const first = editor.getByRole('button', { name: '移到開頭', exact: true })
      if (touch) await use(first)
      else await list.press('Alt+Home')
      await expect(options.first()).toHaveAttribute('data-child-id', 'figure-2')
      expect(await childComponentIds(album)).toEqual(original)
      if (touch) await use(editor.getByRole('button', { name: '取消', exact: true }))
      else await list.press('Escape')
      await expect(open).toBeFocused()
      await expect(photo).toHaveAttribute('data-sigil-selected', '1')
      expect(await childComponentIds(album)).toEqual(original)
      await expect(button('存檔')).toBeDisabled()
      await use(open)
      await expect(current).toHaveAttribute('data-child-id', 'figure-2')
      for (const [needle, id] of [
        ['紙角', 'figure-1'],
        ['printmaking.webp', 'figure-0'],
        ['第二次套色', 'figure-2'],
      ]) {
        await search.fill(needle!)
        await expect(options).toHaveCount(1)
        await expect(current).toHaveAttribute('data-child-id', id!)
        await expect(current.locator('mark').filter({ hasText: needle! }).first()).toBeVisible()
      }
      await search.fill('工作坊照片')
      await expect(options).toHaveCount(3)
      await search.fill('')
      await expect(current).toHaveAttribute('data-child-id', 'figure-2')
      await expect(thumb).toHaveCount(3)
      await list.focus()
      if (info.project.name === 'chromium') {
        // Chromium's native tap highlight can briefly paint the opener above the modal.
        if (touch) await page.waitForTimeout(1250)
        await info.attach(touch ? 'arrange-mobile' : 'arrange-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      if (touch) await use(first)
      else await list.press('Alt+Home')
      await expect(options.first()).toHaveAttribute('data-child-id', 'figure-2')
      await expect(thumb).toHaveCount(3)
      expect(
        await thumb.evaluateAll((nodes) =>
          nodes.map((node) => (node as HTMLCanvasElement).toDataURL()),
        ),
      ).toEqual([thumbBytes[2], thumbBytes[0], thumbBytes[1]])
      const layout = await apply.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const dialog = el.closest('dialog')!
        return {
          height: r.height,
          hit: el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)),
          overflow: document.documentElement.scrollWidth - innerWidth,
          dialogOverflow: dialog.scrollWidth - dialog.clientWidth,
        }
      })
      expect(layout.hit).toBe(true)
      expect(layout.height).toBeGreaterThanOrEqual(44)
      expect(layout.overflow).toBe(0)
      expect(layout.dialogOverflow).toBe(0)
      await use(apply)
      page.off('request', trackPhoto)
      expect(photosLoaded).toEqual([])
      await expect(open).toBeFocused()
      await expect(photo).toHaveAttribute('data-sigil-selected', '1')
      expect(await childComponentIds(album)).toEqual(reordered)
      await tool('復原')
      expect(await childComponentIds(album)).toEqual(original)
      await expect(button('復原')).toBeDisabled()
      await tool('重做')
      expect(await childComponentIds(album)).toEqual(reordered)
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      const record: { revision: number; doc: SigilDoc } = await (
        await page.request.get('/sigil/pages/' + key)
      ).json()
      expect(record.revision).toBe(3)
      expect(record.doc.root.children![0]!.children).toEqual([figures[2], figures[0], figures[1]])
      await page.reload()
      await expect(album.locator('figure')).toHaveCount(3)
      expect(await childComponentIds(album)).toEqual(reordered)
      await tool('匯出')
      const downloading = page.waitForEvent('download')
      await use(page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }))
      const path = info.outputPath('arranged-album.html')
      await (await downloading).saveAs(path)
      if (!touch && info.project.name === 'chromium')
        await info.attach('arrange-offline', { contentType: 'text/html', path })
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
        viewport: { width: touch ? 320 : 1280, height: 800 },
      })
      const requests: string[] = []
      try {
        await offline.route(/^https?:/, (r) => {
          requests.push(r.request().url())
          return r.abort()
        })
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(path).href)
        const gallery = reader.locator('section[aria-label="' + collection + '"]')
        const restored = gallery.locator('figure')
        await expect(restored).toHaveCount(3)
        for (const [rank, i] of [2, 0, 1].entries()) {
          const row = restored.nth(rank),
            img = row.locator('img')
          await expect(img).toHaveAttribute('src', embedded[i]!)
          await expect(img).toHaveAttribute('alt', alts[i]!)
          if (captions[i]) await expect(row.locator('figcaption')).toHaveText(captions[i]!)
          else await expect(row.locator('figcaption')).toHaveCount(0)
        }
        await expect(restored.last().locator('a')).toHaveAttribute('href', '/registration')
        await expect(restored.last().locator('picture source')).toHaveAttribute(
          'srcset',
          embedded[3]!,
        )
        if (!touch && info.project.name === 'chromium')
          await info.attach('arrange-reader', {
            contentType: 'image/png',
            body: await gallery.screenshot({ animations: 'disabled' }),
          })
        expect(requests).toEqual([])
      } finally {
        await offline.close()
      }
      await info.attach('arrange-flow', {
        contentType: 'application/json',
        body: JSON.stringify({
          touch,
          initial: 'figure-2',
          distinctThumbnails: new Set(thumbBytes).size,
          draftCancelled: true,
          singleUndoRedo: true,
          photoRequestsWhileArranging: photosLoaded.length,
          layout,
          order: reordered,
          revision: record.revision,
          offlineRequests: requests.length,
        }),
      })
    })
  })
}
