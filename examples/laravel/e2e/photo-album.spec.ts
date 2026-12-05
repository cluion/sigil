import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import type { AssetItem, SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'
import { workshopCrops, workshopPage } from './support/media-preview.js'

for (const touch of [false, true]) {
  test.describe(touch ? '手機編排相簿' : '鍵盤編排相簿', () => {
    test.use({
      viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('從本頁、素材庫與上傳結果編排三張照片，整組復原並匯出離線相簿', async ({
      page,
      browser,
    }, info) => {
      const key = touch ? 'photo-album-mobile' : 'photo-album-desktop'
      await seedEditorPage(page, key, workshopPage)
      const crops = await workshopCrops(page)
      const event = touch ? '春場' : '秋場'
      const names = ['工作坊全景', '版畫試印', '色塊對位'].map(
        (name) => event + '-' + name + '.jpg',
      )
      const files = crops.map(({ encoded }, index) => ({
        name: names[index]!,
        mimeType: 'image/jpeg',
        buffer: Buffer.from(encoded, 'base64'),
      }))
      const csrf = (await page.locator('meta[name=csrf-token]').getAttribute('content'))!
      const first = await page.request.post('/sigil/assets', {
        headers: { 'X-CSRF-TOKEN': csrf },
        multipart: { file: files[0]! },
      })
      expect(first.status()).toBe(201)
      const cover: AssetItem = await first.json()
      const draft = structuredClone(workshopPage)
      draft.root.children![0]!.attributes!.src = cover.url
      draft.root.children![0]!.style = { 'max-width': '100%', height: 'auto' }
      const seeded = await page.request.put('/sigil/pages/' + key, {
        headers: { 'X-CSRF-TOKEN': csrf },
        data: { baseRevision: 1, doc: draft },
      })
      expect(seeded.status()).toBe(200)
      await page.reload()
      const use = async (button: Locator) => {
        await expect(button).toBeEnabled()
        if (touch) await button.tap()
        else await button.press('Enter')
      }
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const more = button('更多工具')
      const open = touch
        ? button('插入圖片至頁尾')
        : page.getByTitle('插入圖片至頁尾', { exact: true })
      async function toolsFor(action: Locator) {
        if (touch && !(await action.isVisible())) await use(more)
        await use(action)
      }
      const media = page.locator('.sigil-media-backdrop')
      const canvas = page.frameLocator('iframe[title="編輯畫布"]').locator('[data-sigil-id="page"]')
      const figures = canvas.locator('figure')
      const start = media.locator('[data-media-album-start]')
      const arrange = media.locator('[data-media-album-open]')
      const rows = media.locator('[data-album-row]')
      const rowAction = (n: number, name: string) =>
        rows.nth(n).locator('[data-album-action="' + name + '"]')
      const field = (n: number, name: string) =>
        rows.nth(n).locator('[data-album-field="' + name + '"]')
      const albumAction = (name: string) => media.locator('[data-album-action="' + name + '"]')
      const tab = (id: string) => media.locator('[data-media-source="' + id + '"]')
      const card = (name: string) => media.getByRole('button', { name, exact: true })
      const librarySearch = media.getByRole('searchbox')
      await toolsFor(open)
      const picker = page.waitForEvent('filechooser')
      await use(media.locator('.sigil-media-upload'))
      await (await picker).setFiles(files.slice(1))
      await expect(media.locator('[data-upload-state=done]')).toHaveCount(2)
      await use(media.locator('[data-media-album-add-uploads]'))
      await expect(rows).toHaveCount(2)
      await expect(rows.nth(0)).toContainText(names[1]!)
      await expect(rows.nth(1)).toContainText(names[2]!)
      await use(rowAction(0, 'remove'))
      await use(albumAction('back'))
      await librarySearch.fill(names[0]!)
      await use(card(names[0]!))
      await use(tab('page'))
      const pageCover = media.locator('.sigil-media-card').first()
      await expect(pageCover).toHaveAttribute('aria-pressed', 'true')
      await use(pageCover)
      await expect(pageCover).toHaveAttribute('aria-pressed', 'false')
      await use(pageCover)
      await use(tab('library'))
      await expect(librarySearch).toHaveValue(names[0]!)
      await expect(card(names[0]!)).toHaveAttribute('aria-pressed', 'true')
      const firstUpload = media.locator('[data-batch-action=preview]').first()
      await use(firstUpload)
      await use(media.locator('[data-media-preview-action=pick]'))
      await use(media.locator('[data-media-preview-action=back]'))
      await expect(firstUpload).toBeFocused()
      await use(arrange)
      await expect(rows).toHaveCount(3)
      await field(0, 'caption').fill('待取消的草稿')
      await use(albumAction('back'))
      await use(media.getByRole('button', { name: '關閉', exact: true }))
      await expect(figures).toHaveCount(0)
      await expect(canvas.locator(':scope > img')).toHaveCount(1)

      await toolsFor(open)
      await use(start)
      await use(tab('page'))
      await use(pageCover)
      await use(tab('library'))
      await librarySearch.fill(names[1]!)
      await use(card(names[1]!))
      await librarySearch.fill(names[2]!)
      await use(media.locator('[data-media-preview-index="0"]'))
      const pick = media.locator('[data-media-preview-action=pick]')
      await expect(pick).toHaveAccessibleName('加入相簿')
      await use(pick)
      await expect(pick).toHaveAccessibleName('移出相簿')
      await use(media.locator('[data-media-preview-action=back]'))
      await expect(librarySearch).toHaveValue(names[2]!)
      await use(arrange)
      await expect(rows).toHaveCount(3)
      const descriptions = [
        '長桌上的橙藍試印與學員雙手',
        '一隻手壓住藍色弧形旁的紙張',
        '操作中的手與並排的橙藍色塊',
      ]
      const captions = ['第一場 <校樣> & 試印', '', '橙藍色塊的對位']
      for (const i of [0, 1, 2]) {
        await field(i, 'alt').fill(descriptions[i]!)
        await field(i, 'caption').fill(captions[i]!)
      }
      await use(rowAction(2, 'up'))
      await use(rowAction(1, 'up'))
      const order = [2, 0, 1]
      await use(albumAction('back'))
      await expect(librarySearch).toHaveValue(names[2]!)
      await use(arrange)
      for (const [row, original] of order.entries()) {
        await expect(field(row, 'alt')).toHaveValue(descriptions[original]!)
        await expect(field(row, 'caption')).toHaveValue(captions[original]!)
      }
      await expect(figures).toHaveCount(0)
      const submit = albumAction('submit')
      await submit.scrollIntoViewIfNeeded()
      await expect(submit).toBeVisible()
      const submitGeometry = await submit.evaluate((el) => ({
        height: el.getBoundingClientRect().height,
        overflow: document.documentElement.scrollWidth - innerWidth,
      }))
      expect(submitGeometry.overflow).toBe(0)
      if (touch) expect(submitGeometry.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'album-review-mobile' : 'album-review-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await use(submit)
      await expect(media).toHaveCount(0)
      await expect(figures).toHaveCount(3)
      await expect(figures.first().locator('..')).toHaveAttribute('data-sigil-selected', '1')
      const editorColumns = await figures.evaluateAll(
        (items) => new Set(items.map((item) => Math.round(item.getBoundingClientRect().left))).size,
      )
      expect(editorColumns).toBe(touch ? 1 : 3)
      const persisted: AssetItem[] = await (await page.request.get('/sigil/assets')).json()
      const urls = order.map((i) => persisted.find((item) => item.name === names[i])!.url)
      for (const [row, original] of order.entries()) {
        const figure = figures.nth(row)
        await expect(figure.locator('img')).toHaveAttribute('src', urls[row]!)
        await expect(figure.locator('img')).toHaveAttribute('alt', descriptions[original]!)
        if (captions[original])
          await expect(figure.locator('figcaption')).toHaveText(captions[original]!)
        else await expect(figure.locator('figcaption')).toHaveCount(0)
      }
      await toolsFor(button('復原'))
      await expect(figures).toHaveCount(0)
      await expect(button('復原')).toBeDisabled()
      await toolsFor(button('重做'))
      await expect(figures).toHaveCount(3)
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await toolsFor(button('存檔'))
      expect((await saving).status()).toBe(200)
      const record: { doc: SigilDoc; revision: number } = await (
        await page.request.get('/sigil/pages/' + key)
      ).json()
      expect(record.revision).toBe(3)
      const album = record.doc.root.children!.at(-1)!
      expect(album.children?.map((figure) => figure.children![0]!.attributes?.src)).toEqual(urls)
      await page.reload()
      await expect(figures).toHaveCount(3)
      for (const [row, original] of order.entries())
        await expect(figures.nth(row).locator('img')).toHaveJSProperty(
          'naturalWidth',
          crops[original]!.width,
        )
      await toolsFor(button('匯出'))
      const downloading = page.waitForEvent('download')
      await use(page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }))
      const path = info.outputPath('workshop-album.html')
      await (await downloading).saveAs(path)
      if (info.project.name === 'chromium' && !touch)
        await info.attach('album-offline', { contentType: 'text/html', path })
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
      })
      const requests: string[] = []
      const layouts: { width: number; columns: number }[] = []
      try {
        await offline.route(/^https?:/, (route) => {
          requests.push(route.request().url())
          return route.abort()
        })
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(path).href)
        const photos = reader.locator('figure')
        await expect(photos).toHaveCount(3)
        for (const [row, original] of order.entries()) {
          const figure = photos.nth(row)
          const image = figure.locator('img')
          await expect(image).toHaveAttribute(
            'src',
            'data:image/jpeg;base64,' + files[original]!.buffer.toString('base64'),
          )
          await expect(image).toHaveAttribute('alt', descriptions[original]!)
          if (captions[original])
            await expect(figure.locator('figcaption')).toHaveText(captions[original]!)
          else await expect(figure.locator('figcaption')).toHaveCount(0)
        }
        for (const [width, expectedColumns] of [
          [1280, 3],
          [768, 2],
          [320, 1],
        ] as const) {
          await reader.setViewportSize({ width, height: 800 })
          const boxes = await Promise.all(order.map((_, i) => photos.nth(i).boundingBox()))
          expect(boxes.every((box) => box && box.width > 0 && box.height > 0)).toBe(true)
          const columns = new Set(boxes.map((box) => Math.round(box!.x))).size
          expect(columns).toBe(expectedColumns)
          if (width === 320) expect(boxes[2]!.y).toBeGreaterThan(boxes[1]!.y)
          for (const [row, original] of order.entries()) {
            const image = await photos.nth(row).locator('img').boundingBox()
            const crop = crops[original]!
            expect(image).not.toBeNull()
            expect(
              Math.abs(image!.height - (image!.width * crop.height) / crop.width),
            ).toBeLessThan(1)
            expect(image!.x + image!.width).toBeLessThanOrEqual(width)
          }
          layouts.push({ width, columns })
          if (info.project.name === 'chromium' && width === (touch ? 320 : 1280)) {
            await info.attach(touch ? 'album-reader-mobile' : 'album-reader-desktop', {
              contentType: 'image/png',
              body: await photos.first().locator('..').screenshot({ animations: 'disabled' }),
            })
          }
        }
        expect(requests).toEqual([])
      } finally {
        await offline.close()
      }
      await info.attach('album-results', {
        contentType: 'application/json',
        body: JSON.stringify({
          touch,
          order: order.map((i) => names[i]),
          alt: order.map((i) => descriptions[i]),
          captions: order.map((i) => captions[i]),
          sharedSourceSelected: true,
          restoredDraft: true,
          singleUndo: true,
          revision: record.revision,
          submitGeometry,
          editorColumns,
          layouts,
          offlineRequests: requests.length,
        }),
      })
    })
  })
}

test('相簿超過宿主節點上限時保留草稿，移除圖說後可存入恰好 5,000 個節點', async ({
  page,
}, info) => {
  const key = 'photo-album-at-capacity'
  const doc = structuredClone(workshopPage)
  doc.root.children!.push({
    id: 'archive',
    type: 'section',
    name: '過往印製紀錄',
    children: Array.from({ length: 4994 }, (_, index) => ({
      id: 'proof-' + index,
      type: 'text',
      content: String(index + 1),
    })),
  })
  await seedEditorPage(page, key, doc)
  const nodes = page.frameLocator('iframe[title="編輯畫布"]').locator('[data-sigil-id]')
  await expect(nodes).toHaveCount(4997)
  await page.getByTitle('插入圖片至頁尾', { exact: true }).press('Enter')
  const media = page.locator('.sigil-media-backdrop')
  await media.locator('[data-media-album-start]').press('Enter')
  await media.locator('[data-media-source=page]').press('Enter')
  await media.locator('.sigil-media-card').first().press('Enter')
  await media.locator('[data-media-album-open]').press('Enter')
  const review = media.locator('[data-media-album-review]')
  const alt = review.locator('[data-album-field=alt]')
  const caption = review.locator('[data-album-field=caption]')
  await alt.fill('學員完成的套色版畫')
  await caption.fill('這張圖說會多出一個節點')
  await review.locator('[data-album-action=submit]').press('Enter')
  await expect(review.getByRole('alert')).toContainText('超過 5,000 個元件')
  await expect(alt).toHaveValue('學員完成的套色版畫')
  await expect(caption).toHaveValue('這張圖說會多出一個節點')
  await expect(nodes).toHaveCount(4997)
  await expect(page.getByRole('button', { name: '復原', exact: true })).toBeDisabled()
  await caption.fill('')
  await review.locator('[data-album-action=submit]').press('Enter')
  await expect(media).toHaveCount(0)
  await expect(nodes).toHaveCount(5000)
  const saving = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
  )
  await page.getByRole('button', { name: '存檔', exact: true }).press('Enter')
  expect((await saving).status()).toBe(200)
  const record = await (await page.request.get('/sigil/pages/' + key)).json()
  expect(record.revision).toBe(2)
  await page.reload()
  await expect(nodes).toHaveCount(5000)
  await expect(page.frameLocator('iframe[title="編輯畫布"]').locator('figure img')).toHaveAttribute(
    'alt',
    '學員完成的套色版畫',
  )
  await info.attach('album-capacity', {
    contentType: 'application/json',
    body: JSON.stringify({
      before: 4997,
      rejectedCandidate: 5001,
      afterRejection: 4997,
      reopened: 5000,
      revision: record.revision,
    }),
  })
})
