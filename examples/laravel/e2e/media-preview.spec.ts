import { pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'
import {
  openWorkshopPhotos,
  workshopAlt,
  workshopCover,
  workshopPage,
} from './support/media-preview.js'

for (const touch of [false, true]) {
  test.describe(touch ? '手機比較工作坊照片' : '桌面鍵盤比較工作坊照片', () => {
    test.use({
      viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })
    test('從同名素材比較原圖，再替換活動封面並下載離線頁', async ({ page, browser }, info) => {
      const key = touch ? 'workshop-proof-touch' : 'workshop-proof-keyboard'
      const filename = touch ? '木刻試印-春季.jpg' : '木刻試印-秋季.jpg'
      await seedEditorPage(page, key, workshopPage)
      const { assets, media, search, opener, use } = await openWorkshopPhotos(page, filename, touch)
      const cover = page
        .frameLocator('iframe[title="編輯畫布"]')
        .locator('img[data-sigil-id="cover"]')
      const action = (name: string) => media.locator('[data-media-preview-action="' + name + '"]')
      const previewButtons = media.locator('[data-media-preview-index]')
      const preview = media.locator('[data-media-preview]')
      const figure = (which: 'candidate' | 'current') =>
        preview.locator('[data-media-preview-photo="' + which + '"]')
      const captions = await media
        .locator('.sigil-media-card img')
        .evaluateAll((els) => els.map((el) => el.getAttribute('src')))
      const photos = captions.map((url) => assets.find((asset) => asset.url === url)!)
      expect(photos).toHaveLength(3)
      const portraitIndex = photos.findIndex((asset) => asset.width === 360)
      expect(portraitIndex).toBeGreaterThanOrEqual(0)
      const portrait = photos[portraitIndex]!
      // Start on a neighbouring crop, then reach the portrait using the preview controls.
      const start = portraitIndex === 0 ? 1 : portraitIndex - 1
      if (!touch) {
        await search.focus()
        for (
          let n = 0;
          n < 12 &&
          !(await previewButtons.nth(start).evaluate((el) => el === document.activeElement));
          n++
        )
          await page.keyboard.press('Tab')
        await expect(previewButtons.nth(start)).toBeFocused()
      }
      await use(previewButtons.nth(start))
      await expect(figure('candidate').locator('img')).toHaveJSProperty(
        'naturalWidth',
        photos[start]!.width,
      )
      await expect(action('zoom')).toBeVisible()
      await use(action('zoom'))
      const zoom = figure('candidate').locator('[data-actual-size]')
      await expect(zoom).toBeFocused()
      const pixels = await zoom.evaluate((stage) => {
        const img = stage.querySelector('img')!
        return {
          width: img.getBoundingClientRect().width,
          natural: img.naturalWidth,
          visible: stage.clientWidth,
          scroll: stage.scrollWidth,
        }
      })
      expect(pixels.width).toBe(pixels.natural)
      if (touch) {
        expect(pixels.scroll).toBeGreaterThan(pixels.visible)
        expect(
          await zoom.evaluate((el) => {
            el.scrollLeft = 16
            return el.scrollLeft
          }),
        ).toBeGreaterThan(0)
      }
      await use(action('zoom'))
      await use(action('compare'))
      const current = figure('current').locator('img')
      await expect(current).toHaveJSProperty('naturalWidth', 1200)
      await expect(current).toHaveJSProperty('naturalHeight', 800)
      const direction = portraitIndex > start ? 'next' : 'previous'
      await use(action(direction))
      await expect(figure('candidate').locator('img')).toHaveJSProperty('naturalWidth', 360)
      await expect(figure('candidate').locator('img')).toHaveJSProperty('naturalHeight', 480)
      await expect(figure('candidate')).toContainText(/360\s*×\s*480/)
      await expect(figure('current')).toContainText(/1200\s*×\s*800/)
      await expect(cover).toHaveAttribute('src', workshopCover)
      const geometry = await preview.evaluate((el) => {
        const view = (selector: string) => {
          const target = el.querySelector(selector)!
          const r = target.getBoundingClientRect()
          const isPhoto = target instanceof HTMLImageElement
          const scale = isPhoto
            ? Math.min(r.width / target.naturalWidth, r.height / target.naturalHeight)
            : 1
          const width = isPhoto ? target.naturalWidth * scale : r.width
          const height = isPhoto ? target.naturalHeight * scale : r.height
          const left = r.left + (r.width - width) / 2
          const top = r.top + (r.height - height) / 2
          let x = Math.max(left, 0),
            y = Math.max(top, 0),
            right = Math.min(left + width, innerWidth),
            bottom = Math.min(top + height, innerHeight)
          for (let p = target.parentElement; p; p = p.parentElement) {
            const b = p.getBoundingClientRect()
            if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) {
              x = Math.max(b.left, x)
              right = Math.min(b.right, right)
            }
            if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowY)) {
              y = Math.max(b.top, y)
              bottom = Math.min(b.bottom, bottom)
            }
          }
          return {
            width: Math.max(0, Math.round(right - x)),
            height: Math.max(0, Math.round(bottom - y)),
          }
        }
        return {
          current: view('[data-media-preview-photo="current"] img'),
          candidate: view('[data-media-preview-photo="candidate"] img'),
          pick: view('[data-media-preview-action="pick"]'),
          overflow: document.documentElement.scrollWidth - innerWidth,
        }
      })
      expect(geometry.overflow).toBe(0)
      expect(geometry.current.height).toBeGreaterThanOrEqual(64)
      expect(geometry.candidate.height).toBeGreaterThanOrEqual(64)
      expect(geometry.pick.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'media-compare-mobile' : 'media-compare-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await use(action(direction === 'previous' ? 'next' : 'previous'))
      await expect(figure('candidate').locator('img')).toHaveJSProperty(
        'naturalWidth',
        photos[start]!.width,
      )
      await use(action(direction))
      await expect(figure('candidate').locator('img')).toHaveJSProperty('naturalHeight', 480)
      if (touch) await use(action('back'))
      else await action('compare').press('Escape')
      await expect(media).toBeVisible()
      await expect(search).toHaveValue(filename)
      await expect(previewButtons.nth(portraitIndex)).toBeFocused()
      await expect(cover).toHaveAttribute('src', workshopCover)
      await use(previewButtons.nth(portraitIndex))
      await expect(figure('candidate')).toContainText(/360\s*×\s*480/)
      await use(action('pick'))
      await expect(media).toHaveCount(0)
      await expect(opener).toBeFocused()
      await expect(cover).toHaveAttribute('src', portrait.url)
      await expect(cover).toHaveAttribute('alt', workshopAlt)
      await expect(cover).toHaveJSProperty('naturalHeight', 480)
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
      await expect(cover).toHaveJSProperty('naturalWidth', 1200)
      await expect(button('復原')).toBeDisabled()
      await use(button('重做'))
      await expect(cover).toHaveAttribute('src', portrait.url)
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await use(button('存檔'))
      expect((await saving).status()).toBe(200)
      const stored: { doc: SigilDoc; revision: number } = await (
        await page.request.get('/sigil/pages/' + key)
      ).json()
      expect(stored.revision).toBe(2)
      expect(stored.doc.root.children![0]!.attributes).toMatchObject({
        src: portrait.url,
        alt: workshopAlt,
      })
      await page.reload()
      await expect(cover).toHaveJSProperty('naturalWidth', 360)
      await expect(cover).toHaveJSProperty('naturalHeight', 480)
      if (touch) await use(button('更多工具'))
      await use(button('匯出'))
      const download = page.waitForEvent('download')
      await use(page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }))
      const file = info.outputPath('workshop-proof.html')
      await (await download).saveAs(file)
      if (!touch && info.project.name === 'chromium')
        await info.attach('media-export', { contentType: 'text/html', path: file })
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
        await reader.goto(pathToFileURL(file).href)
        const img = reader.getByRole('img', { name: workshopAlt, exact: true })
        await expect(img).toHaveAttribute(
          'src',
          'data:image/jpeg;base64,' + portrait.bytes.toString('base64'),
        )
        // The exported image is unstyled; its rendered bounds are its decoded intrinsic dimensions.
        expect(await img.boundingBox()).toMatchObject({ width: 360, height: 480 })
        expect(requests).toEqual([])
      } finally {
        await offline.close()
      }
      await info.attach('photo-results', {
        contentType: 'application/json',
        body: JSON.stringify({
          touch,
          filename,
          original: [1200, 800],
          picked: [360, 480],
          matches: 3,
          geometry,
          returnedFocus: true,
          singleUndo: true,
          storedRevision: stored.revision,
          offlineBytes: portrait.bytes.length,
          offlineRequests: requests.length,
        }),
      })
    })
  })
}
