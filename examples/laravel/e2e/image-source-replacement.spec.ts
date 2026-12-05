import { expect, test } from '@playwright/test'
import { findNode, type ComponentNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'
import {
  openWorkshopPicker,
  workshopCover,
  workshopCrops,
  workshopPage,
} from './support/media-preview.js'

const frameStyle = {
  width: '240px',
  height: '120px',
  'object-fit': 'cover',
  'object-position': '25% 50%',
}

function picture(id: string, name: string, fallback: string): ComponentNode {
  return {
    id: id + '-picture',
    type: 'section',
    tagName: 'picture',
    attributes: { 'data-mobile-picture': 'v1' },
    children: [
      {
        id: id + '-source',
        type: 'section',
        tagName: 'source',
        attributes: {
          'data-mobile-image': 'v1',
          media: '(max-width: 480px)',
          srcset: workshopCover,
        },
      },
      {
        id,
        type: 'image',
        name,
        attributes: { src: fallback, alt: '版畫試印' },
        style: frameStyle,
      },
    ],
  }
}

const wide = workshopCover + '?wide'
const document: SigilDoc = {
  ...workshopPage,
  root: {
    ...workshopPage.root,
    children: [
      {
        ...workshopPage.root.children![0]!,
        style: {
          width: '240px',
          height: '120px',
          'object-fit': 'cover',
          'object-position': '18px 27%',
        },
      },
      picture('mobile', '手機版海報', wide),
      picture('shared', '共用圖源', workshopCover),
      {
        id: 'preserve',
        type: 'image',
        name: '保留原圖',
        attributes: { src: workshopCover },
        style: frameStyle,
      },
      {
        id: 'locked',
        type: 'section',
        name: '已核准的圖',
        locked: true,
        children: [
          {
            id: 'locked-photo',
            type: 'image',
            name: '鎖定照片',
            attributes: { src: workshopCover },
          },
        ],
      },
      {
        id: 'faq',
        type: 'section',
        tagName: 'details',
        children: [
          { id: 'faq-title', type: 'text', tagName: 'summary', content: '版畫常見問題' },
          { id: 'faq-text', type: 'text', tagName: 'p', content: '材料由工作坊提供。' },
        ],
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控' : '桌面鍵盤', () => {
    test.use({
      viewport: touch ? { width: 320, height: 780 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('選擇同源圖的替換位置，保留未選和鎖定項目並一次復原', async ({ page }, info) => {
      const key = 'replace-image-source-' + (touch ? 'touch' : 'keyboard')
      const filename = touch ? '新直式海報-手機.jpg' : '新直式海報-桌面.jpg'
      await seedEditorPage(page, key, document)
      const toolbarButton = (name: string) => page.getByRole('button', { name, exact: true })
      const selectDevice = async (name: '桌面' | '手機') => {
        const more = toolbarButton('更多工具')
        const device = toolbarButton(name)
        if (!(await device.isVisible())) await more.tap()
        await device.tap()
        await expect(device).toHaveAttribute('aria-pressed', 'true')
      }
      if (touch) await selectDevice('手機')
      const crop = (await workshopCrops(page))[1]!
      const csrf = (await page.locator('meta[name=csrf-token]').getAttribute('content'))!
      const uploaded = await page.request.post('/sigil/assets', {
        headers: { 'X-CSRF-TOKEN': csrf, Accept: 'application/json' },
        multipart: {
          file: {
            buffer: Buffer.from(crop.encoded, 'base64'),
            name: filename,
            mimeType: 'image/jpeg',
          },
        },
      })
      expect(uploaded.status()).toBe(201)
      const { url: replacement } = (await uploaded.json()) as { url: string }
      const { media, use } = await openWorkshopPicker(page, touch)
      const preview = media.getByRole('button', { name: '查看大圖 ' + filename, exact: true })
      await expect(preview).toBeVisible()
      await use(preview)
      const batch = media.getByRole('button', { name: '批次替換相同圖源', exact: true })
      await expect(batch).toBeEnabled()
      const review = page.getByRole('dialog', { name: '批次替換相同圖源', exact: true })
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => frame.locator('[data-sigil-id="' + id + '"]')
      const tab = (name: string) => review.getByRole('button', { name, exact: true })
      await use(batch)
      await expect(review).toBeVisible()
      await expect(review.getByRole('searchbox')).toBeFocused()
      await expect(review.getByRole('checkbox', { name: /鎖定照片/ })).toBeDisabled()
      await expect(review.getByRole('checkbox', { name: /手機版海報.*手機圖/ })).toBeChecked()
      await expect(review.getByRole('checkbox', { name: /共用圖源.*預設圖與手機圖/ })).toBeChecked()
      const coverRow = review.getByRole('listitem').filter({ hasText: '工作坊封面' })
      const compare = coverRow.getByRole('button', { name: '比較畫框', exact: true })
      if (!touch) {
        const otherSource = review.getByRole('listitem').filter({ hasText: '手機版海報' })
        await expect(otherSource.getByRole('button', { name: '比較畫框' })).toHaveCount(0)
      }
      const canvasBox = await node('cover').evaluate((image) => {
        const style = getComputedStyle(image)
        return { width: Number.parseFloat(style.width), height: Number.parseFloat(style.height) }
      })
      await use(compare)
      const panel = review.getByRole('region', { name: '比較畫框 · 工作坊封面' })
      await expect(
        panel.getByText(
          `目前畫框 ${Math.round(canvasBox.width)} × ${Math.round(canvasBox.height)} px`,
          { exact: true },
        ),
      ).toBeVisible()
      await expect(panel.locator('[data-image-crop=current]')).toContainText('1200 × 800 px')
      await expect(panel.locator('[data-image-crop=replacement]')).toContainText('360 × 480 px')
      await expect(panel.getByRole('slider')).toHaveCount(0)
      const frames = await panel.locator('figure img').evaluateAll((images) =>
        images.map((image) => {
          const style = getComputedStyle(image)
          const box = image.parentElement!.getBoundingClientRect()
          return {
            fit: style.objectFit,
            position: style.objectPosition,
            width: style.width,
            ratio: box.width / box.height,
          }
        }),
      )
      expect(frames).toHaveLength(2)
      for (const comparison of frames) {
        expect(comparison).toMatchObject({ fit: 'cover', position: '18px 27%' })
        expect(Number.parseFloat(comparison.width)).toBeCloseTo(canvasBox.width, 2)
        expect(comparison.ratio).toBeCloseTo(canvasBox.width / canvasBox.height, 2)
      }
      await expect(tab('替換所選 4 處')).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'crop-review-mobile' : 'crop-review-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      if (touch) {
        await page.setViewportSize({ width: 320, height: 568 })
        await expect(tab('替換所選 4 處')).toBeInViewport({ ratio: 1 })
        if (info.project.name === 'chromium')
          await info.attach('crop-review-short', {
            body: await page.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          })
        await page.setViewportSize({ width: 320, height: 780 })
      }
      await expect(node('cover')).toHaveAttribute('src', workshopCover)
      if (touch) await use(panel.getByRole('button', { name: '回到圖源縮圖', exact: true }))
      else await page.keyboard.press('Escape')
      await expect(panel).toBeHidden()
      await expect(compare).toBeFocused()
      await expect(tab('替換所選 4 處')).toBeEnabled()
      await use(tab('清除選取'))
      await expect(tab('替換所選 0 處')).toBeDisabled()
      if (touch) await use(tab('返回大圖'))
      else await page.keyboard.press('Escape')
      await expect(review).toBeHidden()
      await expect(batch).toBeFocused()
      await expect(node('cover')).toHaveAttribute('src', workshopCover)
      await use(batch)
      await expect(tab('替換所選 4 處')).toBeEnabled()
      const focusRegion = (name: string) =>
        review.getByRole('region', { name: '比較畫框 · ' + name })
      const compareRow = (name: string) =>
        review
          .getByRole('listitem')
          .filter({ hasText: name })
          .getByRole('button', { name: '比較畫框' })
      const adjust = async (name: string) => {
        await use(compareRow(name))
        const region = focusRegion(name)
        const slider = region.getByRole('slider', {
          name: '新圖垂直焦點 · ' + (touch ? '手機樣式' : '桌面樣式'),
        })
        await expect(slider).toHaveValue('50')
        if (touch) {
          const box = (await slider.boundingBox())!
          await slider.tap({ position: { x: box.width - 5, y: box.height / 2 } })
        } else await slider.press('End')
        await expect(slider).toHaveValue('100')
        await expect(region.locator('[data-image-crop=current] img')).toHaveCSS(
          'object-position',
          '25% 50%',
        )
        await expect(region.locator('[data-image-crop=replacement] img')).toHaveCSS(
          'object-position',
          '25% 100%',
        )
        return { region, slider }
      }
      const preferredRow = touch ? '手機版海報' : '共用圖源'
      const preferredId = touch ? 'mobile' : 'shared'
      const { region, slider } = await adjust(preferredRow)
      await expect(tab('替換所選 4 處')).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'batch-focus-mobile' : 'batch-focus-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      if (touch) {
        await page.setViewportSize({ width: 320, height: 568 })
        await expect(tab('替換所選 4 處')).toBeInViewport({ ratio: 1 })
        await expect(slider).toBeInViewport({ ratio: 1 })
        if (info.project.name === 'chromium')
          await info.attach('batch-focus-short', {
            body: await page.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          })
        await page.setViewportSize({ width: 320, height: 780 })
      }
      await use(region.getByRole('button', { name: '回到圖源縮圖', exact: true }))
      await expect(review.getByText('已選 4 處 · 1 處已調整焦點')).toBeVisible()
      await use(compareRow(preferredRow))
      await expect(slider).toHaveValue('100')
      await expect(node(preferredId)).toHaveCSS('object-position', '25% 50%')
      await use(region.getByRole('button', { name: '還原焦點' }))
      await expect(slider).toHaveValue('50')
      await expect(slider).toBeFocused()
      await use(region.getByRole('button', { name: '回到圖源縮圖', exact: true }))
      await adjust(preferredRow)
      await use(region.getByRole('button', { name: '回到圖源縮圖', exact: true }))
      const preservedFrame = await adjust('保留原圖')
      await use(preservedFrame.region.getByRole('button', { name: '回到圖源縮圖', exact: true }))
      const preserve = review.getByRole('checkbox', { name: /保留原圖/ })
      if (touch) await preserve.tap()
      else await preserve.press('Space')
      await expect(preserve).not.toBeChecked()
      await expect(review.getByText('已選 3 處 · 1 處已調整焦點')).toBeVisible()
      await expect(tab('替換所選 3 處')).toBeEnabled()
      const filter = review.getByRole('searchbox')
      await filter.fill('共用圖源')
      await expect(review.getByRole('listitem')).toHaveCount(1)
      await expect(tab('替換所選 3 處')).toBeEnabled()
      await filter.fill('')
      if (info.project.name === 'chromium')
        await info.attach(
          touch ? 'image-source-replacement-mobile' : 'image-source-replacement-desktop',
          {
            body: await page.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          },
        )
      await node('faq').evaluate((el: HTMLDetailsElement) => {
        el.open = true
      })
      await use(tab('替換所選 3 處'))
      await expect(review).toBeHidden()
      await expect(media).toBeHidden()
      async function sources(url: string) {
        await expect(node('cover')).toHaveAttribute('src', url)
        await expect(node('mobile-source')).toHaveAttribute('srcset', url)
        await expect(node('shared')).toHaveAttribute('src', url)
        await expect(node('shared-source')).toHaveAttribute('srcset', url)
        await expect(node('mobile')).toHaveAttribute('src', wide)
        await expect(node('mobile')).toHaveAttribute('alt', '版畫試印')
        await expect(node('locked-photo')).toHaveAttribute('src', workshopCover)
        await expect(node('preserve')).toHaveAttribute('src', workshopCover)
        await expect(node('preserve')).toHaveCSS('object-position', '25% 50%')
        await expect(node(preferredId)).toHaveCSS(
          'object-position',
          url === replacement ? '25% 100%' : '25% 50%',
        )
      }
      await sources(replacement)
      if (touch) {
        await use(toolbarButton('關閉面板'))
        const more = toolbarButton('更多工具')
        if (!(await toolbarButton('復原').isVisible())) await use(more)
      }
      await use(toolbarButton('復原'))
      await sources(workshopCover)
      await expect(toolbarButton('復原')).toBeDisabled()
      await expect(node('faq')).toHaveAttribute('open')
      await use(toolbarButton('重做'))
      await sources(replacement)
      await expect(node('faq')).toHaveAttribute('open')
      const saved = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await use(toolbarButton('存檔'))
      expect((await saved).status()).toBe(200)
      const persisted = await page.request.get('/sigil/pages/' + key, {
        headers: { Accept: 'application/json' },
      })
      expect(persisted.status()).toBe(200)
      const { doc } = (await persisted.json()) as { doc: SigilDoc }
      const photo = findNode(doc.root, preferredId)!
      expect(photo.style?.['object-position']).toBe(touch ? '25% 50%' : '25% 100%')
      expect(photo.responsiveStyles?.mobile?.['object-position']).toBe(
        touch ? '25% 100%' : undefined,
      )
      await page.reload()
      if (touch) {
        await selectDevice('桌面')
        await expect(node(preferredId)).toHaveCSS('object-position', '25% 50%')
        await selectDevice('手機')
      }
      await sources(replacement)
    })

    test('貼上圖片網址後可返回預覽，重新核對並替換同源圖', async ({ page }, info) => {
      const key = 'replace-image-address-' + (touch ? 'touch' : 'keyboard')
      await seedEditorPage(page, key, document)
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => frame.locator('[data-sigil-id="' + id + '"]')
      const { media, use } = await openWorkshopPicker(page, touch)
      await use(media.getByRole('tab', { name: '圖片網址', exact: true }))
      const address = media.getByRole('textbox', { name: '圖片網址', exact: true })
      const preview = media.getByRole('button', { name: '預覽圖片', exact: true })
      const batch = media.getByRole('button', { name: '批次替換相同圖源', exact: true })
      const single = media.getByRole('button', { name: '使用這張圖片', exact: true })
      const review = page.getByRole('dialog', { name: '批次替換相同圖源', exact: true })
      const first = workshopCover + '?review-first'
      const next = workshopCover + '?review-last'
      await expect(media.getByRole('textbox', { name: '替代文字', exact: true })).toHaveCount(0)
      await address.fill('https://')
      await use(preview)
      await expect(address).toHaveAttribute('aria-invalid', 'true')
      await expect(batch).toBeHidden()
      await address.fill(first)
      await use(preview)
      await expect(batch).toBeVisible()
      await expect(single).toBeEnabled()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'batch-url-mobile' : 'batch-url-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(batch)
      await expect(review.locator('figure img').last()).toHaveAttribute('src', first)
      await use(review.getByRole('button', { name: '返回網址預覽', exact: true }))
      await expect(review).toBeHidden()
      await expect(batch).toBeFocused()
      await expect(address).toHaveValue(first)
      await expect(single).toBeEnabled()
      await expect(node('cover')).toHaveAttribute('src', workshopCover)
      await address.fill(next)
      await expect(batch).toBeHidden()
      await expect(single).toBeDisabled()
      await use(preview)
      await expect(batch).toBeVisible()
      await use(batch)
      await expect(review.locator('figure img').last()).toHaveAttribute('src', next)
      await expect(review.getByRole('checkbox', { name: /鎖定照片/ })).toBeDisabled()
      await use(review.getByRole('button', { name: '替換所選 4 處', exact: true }))
      await expect(media).toBeHidden()
      async function sources() {
        for (const id of ['cover', 'shared', 'preserve'])
          await expect(node(id)).toHaveAttribute('src', next)
        for (const id of ['mobile-source', 'shared-source'])
          await expect(node(id)).toHaveAttribute('srcset', next)
        await expect(node('mobile')).toHaveAttribute('src', wide)
        await expect(node('mobile')).toHaveAttribute('alt', '版畫試印')
        await expect(node('locked-photo')).toHaveAttribute('src', workshopCover)
      }
      await sources()
      if (touch) await use(page.getByRole('button', { name: '關閉面板', exact: true }))
      const saved = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await use(page.getByRole('button', { name: '存檔', exact: true }))
      expect((await saved).status()).toBe(200)
      await page.reload()
      await sources()
    })
  })
}
