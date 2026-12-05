import { expect, test, type Locator } from '@playwright/test'
import { prepareDemo } from './demo-fixture'
import { imagesForReview, posterDescription, archiveDescription } from './page-image-alt'

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  const touch = viewport.width === 375
  test.describe(`${viewport.width}px 全頁圖片替代文字`, () => {
    test.use({ viewport, hasTouch: touch })
    test('依使用位置描述或標為裝飾，保護鎖定內容和圖片連結名稱，復原後能重開草稿', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const src = (await frame.locator('[data-sigil-id="activity-image"]').getAttribute('src'))!
      await page.evaluate(
        (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
        imagesForReview(src),
      )
      await page.reload()
      const poster = frame.locator('#poster'),
        footer = frame.locator('#footer-photo'),
        archive = frame.locator('#archive-photo')
      await expect(poster).toHaveAttribute('alt', '')
      expect(await footer.getAttribute('alt')).toBeNull()
      const route = (name: string) => page.getByRole('button', { name, exact: true })
      const launch = route('匯出'),
        more = route('更多工具')
      const exp = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
      const trigger = exp.getByRole('button', { name: '圖片替代文字', exact: true })
      const audit = page.getByRole('dialog', { name: '圖片替代文字', exact: true })
      const list = audit.getByRole('listbox', { name: '頁面圖片', exact: true })
      const option = (id: string) => list.locator(`[role="option"][data-image-id="${id}"]`)
      const search = audit.getByRole('searchbox', { name: '搜尋圖片', exact: true })
      const filter = audit.getByRole('combobox', { name: '圖片狀態', exact: true })
      const field = audit.getByRole('textbox', { name: '替代文字', exact: true })
      const save = audit.getByRole('button', { name: '套用描述', exact: true })
      const decorative = audit.getByRole('button', { name: '標為裝飾圖片', exact: true })
      const done = audit.getByRole('button', { name: '完成', exact: true })
      const activate = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      async function open() {
        if (touch && !(await launch.isVisible())) await more.tap()
        await activate(launch)
        await activate(trigger)
        await expect(audit).toBeVisible()
      }
      async function choose(id: string) {
        if (touch) await option(id).tap()
        else {
          await list.press('Home')
          const count = await list.getByRole('option').count()
          for (
            let n = 0;
            n < count && (await option(id).getAttribute('aria-selected')) !== 'true';
            n++
          )
            await list.press('ArrowDown')
        }
        await expect(option(id)).toHaveAttribute('aria-selected', 'true')
      }
      await open()
      await filter.selectOption('all')
      await expect(list.getByRole('option')).toHaveCount(3)
      await search.fill('典藏紀錄')
      await expect(list.getByRole('option')).toHaveCount(1)
      await choose('archive-photo')
      await expect(field).toHaveValue(archiveDescription)
      await expect(field).toBeDisabled()
      await expect(save).toBeDisabled()
      await expect(decorative).toBeDisabled()
      await search.fill('')
      await filter.selectOption('missing')
      await expect(list.getByRole('option')).toHaveCount(2)
      await choose('poster')
      await expect(decorative).toBeDisabled()
      await expect(audit).toContainText('請填寫描述')
      await field.fill('這是尚未套用的草稿')
      await page.keyboard.press('Escape')
      const keep = audit.getByRole('button', { name: '繼續編輯', exact: true })
      await expect(keep).toBeFocused()
      await activate(keep)
      await expect(field).toHaveValue('這是尚未套用的草稿')
      await page.keyboard.press('Escape')
      await activate(audit.getByRole('button', { name: '放棄草稿', exact: true }))
      await expect(audit).toBeHidden()
      await expect(trigger).toBeFocused()
      expect(await exp.locator('textarea').inputValue()).not.toContain('這是尚未套用的草稿')
      await activate(trigger)
      await filter.selectOption('all')
      await choose('poster')
      await expect(field).toHaveValue('')
      await field.fill(posterDescription)
      await activate(save)
      await expect(poster).toHaveAttribute('alt', posterDescription)
      expect(await footer.getAttribute('alt')).toBeNull()
      await choose('footer-photo')
      await expect(decorative).toBeEnabled()
      const preview = audit.locator('figure img')
      await expect(preview).toHaveJSProperty('naturalWidth', 1200)
      const thumbnail = (await preview.boundingBox())!
      const originalPreview = (await preview.elementHandle())!
      await activate(audit.getByRole('button', { name: '放大圖片', exact: true }))
      await expect(preview).toHaveCount(1)
      expect(await originalPreview.evaluate((el) => el.isConnected)).toBe(true)
      const enlarged = (await preview.boundingBox())!
      expect(enlarged.width).toBeGreaterThan(thumbnail.width)
      expect(enlarged.height).toBeGreaterThan(thumbnail.height)
      if (info.project.name === 'chromium' && !touch)
        await page.screenshot({
          path: info.outputPath('image-alt-1440.png'),
          animations: 'disabled',
        })
      await activate(audit.getByRole('button', { name: '收合圖片', exact: true }))
      const bounds = (await audit.boundingBox())!
      expect(bounds.x).toBeGreaterThanOrEqual(0)
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width)
      const listSize = await list.evaluate((el) => ({
        available: el.clientHeight,
        content: el.scrollHeight,
      }))
      expect(listSize.content).toBeLessThanOrEqual(listSize.available + 1)
      const controls = await audit
        .locator('button:visible,input:visible,textarea:visible,select:visible,[role=option]')
        .evaluateAll((items) =>
          items.map((el) => {
            const { width, height } = el.getBoundingClientRect()
            return {
              name: el.getAttribute('aria-label') ?? el.getAttribute('role') ?? el.textContent,
              width,
              height,
            }
          }),
        )
      if (touch)
        for (const control of controls)
          expect(
            Math.min(control.width, control.height),
            control.name ?? '',
          ).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium' && touch)
        await page.screenshot({
          path: info.outputPath(`image-alt-${viewport.width}.png`),
          animations: 'disabled',
        })
      await activate(decorative)
      await expect(footer).toHaveAttribute('alt', '')
      await expect(archive).toHaveAttribute('alt', archiveDescription)
      await filter.selectOption('decorative')
      await expect(list.getByRole('option')).toHaveCount(1)
      await expect(option('footer-photo')).toBeVisible()
      await filter.selectOption('missing')
      await expect(list.getByRole('option')).toHaveCount(0)
      await activate(done)
      await expect(audit).toBeHidden()
      await expect(trigger).toBeFocused()
      expect(await exp.locator('textarea').inputValue()).toContain(posterDescription)
      await page.keyboard.press('Escape')
      if (touch && !(await route('復原').isVisible())) await more.tap()
      await activate(route('復原'))
      expect(await footer.getAttribute('alt')).toBeNull()
      await expect(poster).toHaveAttribute('alt', posterDescription)
      await activate(route('復原'))
      await expect(poster).toHaveAttribute('alt', '')
      await expect(route('復原')).toBeDisabled()
      await activate(route('重做'))
      await activate(route('重做'))
      await expect(footer).toHaveAttribute('alt', '')
      await activate(route('存檔'))
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      await expect(poster).toHaveAttribute('alt', posterDescription)
      await expect(footer).toHaveAttribute('alt', '')
      await open()
      await filter.selectOption('all')
      await choose('poster')
      await activate(audit.getByRole('button', { name: '跳到畫布', exact: true }))
      await expect(audit).toBeHidden()
      await expect(exp).toBeHidden()
      await expect(poster).toHaveAttribute('data-sigil-selected', '1')
      await expect(
        frame.getByRole('link', { name: posterDescription, exact: true }),
      ).toHaveAttribute('href', '#details')
      const output = await frame.locator('img').evaluateAll((images) =>
        images.map((el) => ({
          id: el.id,
          alt: el.getAttribute('alt'),
          src: el.getAttribute('src'),
        })),
      )
      expect(new Set(output.map((image) => image.src)).size).toBe(1)
      expect(errors).toEqual([])
      await info.attach('page-image-alt', {
        contentType: 'application/json',
        body: JSON.stringify({
          viewport,
          dialog: bounds,
          listSize,
          preview: { thumbnail, enlarged },
          controls,
          images: output,
          readOnlyImage: 'archive-photo',
          focusedImage: 'poster',
        }),
      })
    })
  })
}
