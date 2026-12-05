import { pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { AssetItem, SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'
import {
  openWorkshopPicker,
  workshopAlt,
  workshopCover,
  workshopCrops,
  workshopPage,
} from './support/media-preview.js'

for (const touch of [false, true]) {
  test.describe(touch ? '手機匯入工作坊照片' : '鍵盤匯入工作坊照片', () => {
    test.use({
      viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('匯入多張照片、個別重試，再確認封面並匯出離線頁面', async ({ page, browser }, info) => {
      const key = touch ? 'workshop-batch-mobile' : 'workshop-batch-desktop'
      await seedEditorPage(page, key, workshopPage)
      const crops = await workshopCrops(page)
      const [landscape, portrait, detail] = crops
      const session = touch ? '春場' : '秋場'
      const jpeg = (title: string, crop: (typeof crops)[number]) => ({
        name: session + '-' + title + '.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.from(crop.encoded, 'base64'),
      })
      const files = [
        jpeg('工作坊全景', landscape!),
        {
          name: session + '-講者名單.jpg',
          mimeType: 'image/jpeg',
          buffer: Buffer.from('Not an image'),
        },
        jpeg('直式試印', portrait!),
        jpeg('刻刀細節', detail!),
      ]

      const { media, search, use } = await openWorkshopPicker(page, touch)
      const cover = page
        .frameLocator('iframe[title="編輯畫布"]')
        .locator('img[data-sigil-id="cover"]')
      await expect(cover).toHaveAttribute('src', workshopCover)
      await expect(cover).toHaveJSProperty('naturalWidth', 1200)

      let posts = 0
      const statuses: number[] = []
      page.on('response', (response) => {
        if (response.request().method() === 'POST' && response.url().endsWith('/sigil/assets'))
          statuses.push(response.status())
      })
      await page.route('**/sigil/assets', (route) => {
        if (route.request().method() === 'POST' && ++posts === 3)
          return route.fulfill({ status: 503, body: 'Service temporarily unavailable' })
        return route.continue()
      })
      const chooserEvent = page.waitForEvent('filechooser')
      await use(media.getByRole('button', { name: '上傳圖片', exact: true }))
      const chooser = await chooserEvent
      expect(chooser.isMultiple()).toBe(true)
      await chooser.setFiles(files)

      const batch = media.locator('.sigil-media-batch')
      const rows = batch.locator('.sigil-media-batch-row')
      const states = () =>
        rows.evaluateAll((els) => els.map((el) => el.getAttribute('data-upload-state')))
      await expect.poll(states).toEqual(['done', 'failed', 'failed', 'done'])
      await expect(batch.locator('.sigil-media-batch-name')).toHaveText(files.map((f) => f.name))
      const retry = (n: number) => rows.nth(n).locator('[data-batch-action="retry"]')
      const inspect = (n: number) => rows.nth(n).locator('[data-batch-action="preview"]')
      const action = (name: string) => media.locator('[data-media-preview-action="' + name + '"]')
      const viewed = media.locator('[data-media-preview-photo="candidate"] img')
      await expect(rows.nth(1)).toContainText('PNG、JPEG 或 WebP')
      await expect(retry(1)).toBeHidden()
      await expect(retry(2)).toBeVisible()
      await expect(cover).toHaveAttribute('src', workshopCover)
      expect(statuses).toEqual([201, 422, 503, 201])

      const storedAssets = async () => {
        const response = await page.request.get('/sigil/assets')
        expect(response.status()).toBe(200)
        const items: AssetItem[] = await response.json()
        return items.filter((item) => item.name?.startsWith(session + '-'))
      }
      expect((await storedAssets()).map((item) => item.name).sort()).toEqual(
        [files[0]!.name, files[3]!.name].sort(),
      )
      const geometry = await batch.evaluate((el) => {
        const row = el.querySelector('.sigil-media-batch-row')!
        const retry = el.querySelector<HTMLElement>('[data-batch-action="retry"]:not([hidden])')!
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          rowWidth: row.getBoundingClientRect().width,
          buttonHeight: retry.getBoundingClientRect().height,
        }
      })
      expect(geometry.overflow).toBe(0)
      if (touch) expect(geometry.buttonHeight).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'media-batch-mobile' : 'media-batch-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      await use(retry(2))
      await expect.poll(states).toEqual(['done', 'failed', 'done', 'done'])
      expect(statuses).toEqual([201, 422, 503, 201, 201])
      const stored = await storedAssets()
      expect(stored.map((item) => item.name).sort()).toEqual(
        [files[0]!.name, files[2]!.name, files[3]!.name].sort(),
      )
      const portraitUrl = stored.find((item) => item.name === files[2]!.name)!.url
      await search.fill('尚未拍攝的工作坊合照')
      await expect(media.locator('.sigil-media-card')).toHaveCount(0)
      await use(inspect(3))
      await expect(viewed).toHaveJSProperty('naturalWidth', 520)
      await use(action('previous'))
      await expect(viewed).toHaveJSProperty('naturalHeight', 480)
      await use(action('back'))
      await expect(search).toHaveValue('尚未拍攝的工作坊合照')
      await expect(inspect(2)).toBeFocused()
      await use(inspect(2))
      await expect(viewed).toHaveAttribute('src', portraitUrl)
      await expect(viewed).toHaveJSProperty('naturalHeight', 480)
      await expect(cover).toHaveAttribute('src', workshopCover)
      await use(action('pick'))
      await expect(media).toHaveCount(0)
      await expect(cover).toHaveAttribute('src', portraitUrl)
      await expect(cover).toHaveAttribute('alt', workshopAlt)

      const button = (name: string) => page.getByRole('button', { name, exact: true })
      if (touch) {
        await use(
          page
            .locator('[data-compact-panel="settings"]')
            .getByRole('button', { name: '關閉面板', exact: true }),
        )
        await use(button('更多工具'))
      }
      await use(button('復原'))
      await expect(cover).toHaveAttribute('src', workshopCover)
      await expect(button('復原')).toBeDisabled()
      await use(button('重做'))
      await expect(cover).toHaveAttribute('src', portraitUrl)
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await use(button('存檔'))
      expect((await saving).status()).toBe(200)
      const record: { revision: number; doc: SigilDoc } = await (
        await page.request.get('/sigil/pages/' + key)
      ).json()
      expect(record.revision).toBe(2)
      expect(record.doc.root.children![0]!.attributes).toMatchObject({
        src: portraitUrl,
        alt: workshopAlt,
      })
      await page.reload()
      await expect(cover).toHaveJSProperty('naturalWidth', 360)
      await expect(cover).toHaveJSProperty('naturalHeight', 480)
      if (touch) await use(button('更多工具'))
      await use(button('匯出'))
      const downloading = page.waitForEvent('download')
      await use(page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }))
      const path = info.outputPath('workshop-batch.html')
      await (await downloading).saveAs(path)
      if (info.project.name === 'chromium' && !touch)
        await info.attach('media-batch-offline', { contentType: 'text/html', path })

      const offline = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
      })
      const requests: string[] = []
      try {
        await offline.route(/^https?:/, (route) => {
          requests.push(route.request().url())
          return route.abort()
        })
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(path).href)
        const image = reader.getByRole('img', { name: workshopAlt, exact: true })
        await expect(image).toHaveAttribute(
          'src',
          'data:image/jpeg;base64,' + files[2]!.buffer.toString('base64'),
        )
        expect(await image.boundingBox()).toMatchObject({ width: 360, height: 480 })
        expect(requests).toEqual([])
      } finally {
        await offline.close()
      }
      await info.attach('upload-results', {
        contentType: 'application/json',
        body: JSON.stringify({
          touch,
          statuses,
          persistedAssets: stored.map((item) => item.name),
          selectionFocus: true,
          singleUndo: true,
          storedRevision: record.revision,
          offlineJpegBytes: files[2]!.buffer.length,
          offlineRequests: requests.length,
          geometry,
        }),
      })
    })
  })
}

test('停止等候、關閉選圖或確認更換封面，只會完成已送出的上傳', async ({ page }, info) => {
  await seedEditorPage(page, 'batch-interruption', workshopPage)
  const crops = await workshopCrops(page)
  const { media, opener, use } = await openWorkshopPicker(page, false)
  const cover = page.frameLocator('iframe[title="編輯畫布"]').locator('[data-sigil-id="cover"]')
  let hold: Promise<void> | undefined
  let posts = 0
  await page.route('**/sigil/assets', async (route) => {
    if (route.request().method() === 'POST') {
      posts++
      await hold
    }
    await route.continue()
  })
  const names: string[] = []
  let selectedUrl: string | undefined
  for (const [index, mode] of ['stop', 'close', 'pick'].entries()) {
    const files = crops.map(({ encoded }, i) => ({
      name: '校樣-' + mode + '-' + i + '.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from(encoded, 'base64'),
    }))
    let release!: () => void
    hold = new Promise<void>((resolve) => {
      release = resolve
    })
    try {
      if (mode === 'pick') await use(opener)
      await media.locator('input[type=file]').setInputFiles(files)
      await expect.poll(() => posts).toBe(index + 1)
      await expect(media.locator('[data-upload-state="uploading"]')).toHaveCount(1)
      await expect(media.locator('[data-upload-state="queued"]')).toHaveCount(2)
      if (mode === 'stop') {
        await use(media.locator('[data-batch-action="stop"]'))
        await expect(media.locator('[data-upload-state="stopped"]')).toHaveCount(2)
      } else if (mode === 'close') {
        await use(media.getByRole('button', { name: '關閉', exact: true }))
        await expect(media).toHaveCount(0)
      } else {
        const existing = media.getByRole('button', { name: names[0]!, exact: true })
        const confirm = media.getByRole('button', { name: '使用圖片並停止待傳檔案', exact: true })
        await use(existing)
        await expect(confirm).toBeEnabled()
        await expect(cover).toHaveAttribute('src', workshopCover)
        await use(media.locator('[data-media-preview-action="back"]'))
        await expect(media.locator('[data-upload-state="queued"]')).toHaveCount(2)
        await use(existing)
        await expect(confirm).toBeEnabled()
        await use(confirm)
        await expect(media).toHaveCount(0)
        await expect(cover).toHaveAttribute('src', selectedUrl!)
      }
      const retained = page.waitForResponse(
        (r) => r.url().endsWith('/sigil/assets') && r.request().method() === 'POST',
      )
      release()
      const completed = await retained
      expect(completed.status()).toBe(201)
      const uploaded: AssetItem = await completed.json()
      expect(uploaded.name).toBe(files[0]!.name)
      if (mode === 'stop') selectedUrl = uploaded.url
      if (mode === 'stop') await expect(media.locator('[data-upload-state="done"]')).toHaveCount(1)
      if (mode === 'pick') {
        await expect(cover).toHaveAttribute('src', selectedUrl!)
        await expect(cover).toHaveAttribute('alt', workshopAlt)
        const undo = page.getByRole('button', { name: '復原', exact: true })
        await use(undo)
        await expect(undo).toBeDisabled()
      }
      await expect(cover).toHaveAttribute('src', workshopCover)
      names.push(files[0]!.name)
      const response = await page.request.get('/sigil/assets')
      expect(response.status()).toBe(200)
      const stored: AssetItem[] = await response.json()
      expect(
        stored
          .map((item) => item.name)
          .filter((name) => name?.startsWith('校樣-'))
          .sort(),
      ).toEqual([...names].sort())
      expect(posts).toBe(index + 1)
    } finally {
      release()
      hold = undefined
    }
  }
  await info.attach('stop-results', {
    contentType: 'application/json',
    body: JSON.stringify({
      posts,
      saved: names,
      queuedNotSent: 6,
      confirmedPickUndo: true,
      cover: workshopCover,
    }),
  })
})
