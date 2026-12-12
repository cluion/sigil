import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const image = (id: string, name: string): ComponentNode => ({
  id,
  name,
  type: 'image',
  attributes: { src: '/finding-poster.webp' },
  style: { width: '230px', 'max-width': '100%' },
})
const entries: ComponentNode[] = [
  { id: 'gallery-space', type: 'section', style: { 'min-height': '440px' } },
  image('gallery-poster', 'Gallery poster'),
  {
    id: 'gallery-details',
    type: 'section',
    tagName: 'details',
    children: [
      { id: 'gallery-summary', type: 'text', tagName: 'summary', content: 'Arrival information' },
      { ...image('gallery-map', 'Gallery map'), hiddenOn: ['desktop', 'tablet'] },
    ],
  },
  { id: 'gallery-tail', type: 'section', style: { 'min-height': '650px' } },
]

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio finding preview' : '320 px SDK finding preview', () => {
    test.use({
      viewport: { width: studio ? 1360 : 320, height: studio ? 860 : 660 },
      hasTouch: !studio,
    })

    test('previews matching findings and opens the current device for editing', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.route('**/finding-poster.webp', (route) =>
        route.fulfill({ path: 'examples/laravel/public/workshop-printmaking.webp' }),
      )
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&theme=dark')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator('[data-sigil-id]').first()).toBeVisible()
      await page.evaluate((children) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children })
      }, entries)
      await expect(canvas.locator('[data-sigil-id="gallery-poster"]')).toBeVisible()
      const text = (zh: string, en: string) => (studio ? zh : en)
      const button = (root: Page | Locator, zh: string, en: string) =>
        root.getByRole('button', { name: text(zh, en), exact: true })
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const widthTrigger = page.locator('.sigil-viewport-width-trigger')
      if (!(await widthTrigger.isVisible())) await use(button(page, '更多工具', 'More tools'))
      await use(widthTrigger)
      const widthDialog = page.getByRole('dialog', { name: text('畫布寬度', 'Canvas width') })
      const widthInput = widthDialog.getByRole('spinbutton', {
        name: text('寬度（px）', 'Width (px)'),
      })
      await widthInput.fill('412')
      await widthInput.press('Enter')
      await expect(widthDialog).toBeHidden()
      const snapshot = () =>
        page.evaluate(() => {
          const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
          return { doc: editor.toJSON(), selected: editor.engine.getSelection() }
        })
      const before = await snapshot()
      await use(button(page, '搜尋指令', 'Search commands'))
      const palette = page.getByRole('dialog', { name: text('指令面板', 'Command palette') })
      const reviewName = text('檢查頁面', 'Review page')
      await palette.getByRole('combobox').fill(reviewName)
      await use(palette.getByRole('option', { name: reviewName, exact: true }))
      const review = page.getByRole('dialog', { name: reviewName, exact: true })
      await use(button(review, '問題明細', 'Findings'))
      const search = review.getByRole('searchbox', { name: text('搜尋問題', 'Search findings') })
      await search.fill('gallery')
      const first = button(review, '預覽位置 · Gallery poster', 'Preview location · Gallery poster')
      const second = button(review, '預覽位置 · Gallery map', 'Preview location · Gallery map')
      await use(first)
      const preview = page.getByRole('dialog', {
        name: text('預覽問題位置', 'Preview finding location'),
      })
      const device = preview.getByRole('combobox', { name: text('預覽裝置', 'Preview device') })
      const frame = preview.locator('iframe')
      const marked = frame.contentFrame().locator('[data-sigil-layout-issue-target]')
      await expect(marked).toHaveAttribute('data-sigil-id', 'gallery-poster')
      await expect(frame).toHaveAttribute('sandbox', 'allow-same-origin')
      await expect(frame).toHaveCSS('width', '412px')
      await device.selectOption('tablet')
      await expect(frame).toHaveCSS('width', '768px')
      await expect(marked).toHaveAttribute('data-sigil-id', 'gallery-poster')
      const next = button(preview, '下一筆問題', 'Next finding')
      const previous = button(preview, '上一筆問題', 'Previous finding')
      const back = button(preview, '返回問題明細', 'Back to findings')
      const locate = button(preview, '在畫布定位', 'Locate on canvas')
      await use(next)
      await expect(preview.getByText(text('第 2 筆，共 2 筆', 'Finding 2 of 2'))).toBeVisible()
      await expect(device).toHaveValue('mobile')
      await expect(frame).toHaveCSS('width', '412px')
      await expect(marked).toHaveAttribute('data-sigil-id', 'gallery-map')
      await expect(marked).toBeInViewport({ ratio: 0.5 })
      await expect(next).toBeDisabled()
      if (studio) await expect(previous).toBeFocused()
      else {
        const bounds = await back.boundingBox()
        expect(bounds?.height).toBeGreaterThanOrEqual(44)
        expect((await locate.boundingBox())?.y).toBe(bounds?.y)
      }
      expect(await snapshot()).toEqual(before)
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('finding-location.png'),
          animations: 'disabled',
        })

      await use(back)
      await expect(preview).toBeHidden()
      await expect(second).toBeFocused()
      await expect(search).toHaveValue('gallery')
      await use(second)
      await expect(marked).toHaveAttribute('data-sigil-id', 'gallery-map')
      await use(locate)
      await expect(review).toBeHidden()
      await expect(canvas.locator('[data-sigil-id="gallery-map"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await expect
        .poll(() =>
          page
            .locator('.sigil-canvas-iframe')
            .evaluate((element: HTMLIFrameElement) => element.contentWindow?.innerWidth),
        )
        .toBe(412)
      expect((await snapshot()).doc).toEqual(before.doc)

      const reviewNavigation = page.locator('.sigil-quality-visit')
      const previousOnCanvas = button(
        reviewNavigation,
        '上一筆待修正問題',
        'Previous outstanding finding',
      )
      const nextOnCanvas = button(reviewNavigation, '下一筆待修正問題', 'Next outstanding finding')
      await expect(nextOnCanvas).toBeDisabled()
      await use(previousOnCanvas)
      await expect(canvas.locator('[data-sigil-id="gallery-poster"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await use(nextOnCanvas)
      await expect(canvas.locator('[data-sigil-id="gallery-map"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await use(button(page, '返回問題明細', 'Return to findings'))
      await expect(search).toHaveValue('gallery')
      await use(second)
      await page.evaluate(() => {
        ;(window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('gallery-map', {
          name: 'Updated gallery map',
        })
      })
      await expect(preview.getByRole('status')).toContainText(
        text('頁面已變更', 'The page changed'),
      )
      await expect(locate).toBeDisabled()
      await use(back)
      await expect(
        button(review, '預覽位置 · Updated gallery map', 'Preview location · Updated gallery map'),
      ).toBeFocused()
      expect(errors).toEqual([])
    })

    test('keeps review marks across canvas visits and reopens, scoped to the affected device', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.route('**/finding-*.webp', (route) =>
        route.fulfill({ path: 'examples/laravel/public/workshop-printmaking.webp' }),
      )
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&theme=dark')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator('[data-sigil-id]').first()).toBeVisible()
      await page.evaluate((children) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children })
      }, entries)
      const text = (zh: string, en: string) => (studio ? zh : en)
      const button = (root: Page | Locator, zh: string, en: string) =>
        root.getByRole('button', { name: text(zh, en), exact: true })
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const reviewName = text('檢查頁面', 'Review page')
      const review = page.getByRole('dialog', { name: reviewName, exact: true })
      const search = review.getByRole('searchbox', { name: text('搜尋問題', 'Search findings') })
      const device = review.getByRole('combobox', { name: text('檢查裝置', 'Review device') })
      const filter = review.getByRole('combobox', { name: text('檢視狀態', 'Review status') })
      const mark = (name: string) =>
        review.getByRole('checkbox', {
          name: text('已檢視 · ' + name, 'Reviewed · ' + name),
          exact: true,
        })
      const poster = mark('Gallery poster')
      const map = mark('Gallery map')
      const snapshot = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
      const before = await snapshot()
      async function openFindings() {
        await use(button(page, '搜尋指令', 'Search commands'))
        const palette = page.getByRole('dialog', { name: text('指令面板', 'Command palette') })
        await palette.getByRole('combobox').fill(reviewName)
        await use(palette.getByRole('option', { name: reviewName, exact: true }))
        await use(button(review, '問題明細', 'Findings'))
        await search.fill('gallery')
      }
      await openFindings()
      await device.selectOption('mobile')
      await filter.selectOption('pending')
      if (studio) await poster.press('Space')
      else await poster.tap()
      await expect(poster).toHaveCount(0)
      await expect(map).toBeVisible()
      if (studio) await expect(map).toBeFocused()
      await filter.selectOption('reviewed')
      await expect(poster).toBeChecked()
      await expect(map).toHaveCount(0)
      if (info.project.name === 'chromium') {
        expect(await review.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        await page.screenshot({ path: info.outputPath('finding-review-status.png') })
      }
      await device.selectOption('desktop')
      await expect(poster).toHaveCount(0)
      await device.selectOption('all')
      await filter.selectOption('all')
      await expect(poster).toHaveJSProperty('indeterminate', true)
      await device.selectOption('mobile')
      await filter.selectOption('pending')
      await use(
        review.locator('.sigil-quality-findings').getByRole('button', { name: /^Gallery map ·/ }),
      )
      await expect(review).toBeHidden()
      await expect(canvas.locator('[data-sigil-id="gallery-map"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await use(button(page, '返回問題明細', 'Return to findings'))
      await expect(filter).toHaveValue('pending')
      await expect(search).toHaveValue('gallery')
      await expect(poster).toHaveCount(0)
      expect(await snapshot()).toEqual(before)

      await use(button(review, '關閉', 'Close'))
      await openFindings()
      await device.selectOption('mobile')
      await expect(poster).toBeChecked()
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('gallery-poster', { attributes: { src: '/finding-revised.webp' } })
      })
      await expect(poster).not.toBeChecked()
      await filter.selectOption('pending')
      await expect(poster).toBeVisible()
      expect(errors).toEqual([])
    })

    test('continues fixing filtered findings across devices while skipping resolved locations', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.route('**/finding-poster.webp', (route) =>
        route.fulfill({ path: 'examples/laravel/public/workshop-printmaking.webp' }),
      )
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&theme=dark')
      const iframe = page.locator('.sigil-canvas-iframe')
      const canvas = iframe.contentFrame()
      await expect(canvas.locator('[data-sigil-id]').first()).toBeVisible()
      const children = [
        ...Array.from({ length: 27 }, (_, i) => image('finding-' + i, 'Review queue ' + i)),
        image('no-match', 'Unrelated poster'),
      ]
      children[0]!.hiddenOn = ['desktop', 'mobile']
      children[25]!.hiddenOn = ['desktop', 'tablet']
      await page.evaluate((children) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children })
      }, children)
      const text = (zh: string, en: string) => (studio ? zh : en)
      const button = (root: Page | Locator, zh: string, en: string) =>
        root.getByRole('button', { name: text(zh, en), exact: true })
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const widthTrigger = page.locator('.sigil-viewport-width-trigger')
      if (!(await widthTrigger.isVisible())) await use(button(page, '更多工具', 'More tools'))
      await use(widthTrigger)
      const width = page.getByRole('spinbutton', { name: text('寬度（px）', 'Width (px)') })
      await width.fill('430')
      await width.press('Enter')
      const canvasWidth = () =>
        iframe.evaluate((frame: HTMLIFrameElement) => frame.contentWindow?.innerWidth)
      await expect.poll(canvasWidth).toBe(430)
      await use(button(page, '搜尋指令', 'Search commands'))
      const commands = page.getByRole('dialog', { name: text('指令面板', 'Command palette') })
      const reviewName = text('檢查頁面', 'Review page')
      await commands.getByRole('combobox').fill(reviewName)
      await use(commands.getByRole('option', { name: reviewName, exact: true }))
      const report = page.getByRole('dialog', { name: reviewName, exact: true })
      await use(button(report, '問題明細', 'Findings'))
      const search = report.getByRole('searchbox', { name: text('搜尋問題', 'Search findings') })
      await search.fill('review queue')
      await use(button(report, '追蹤修正', 'Track fixes'))
      await expect(report.getByRole('listitem')).toHaveCount(24)
      await use(report.getByRole('button', { name: /^Review queue 0 · / }))
      const navigation = page.locator('.sigil-quality-visit')
      const next = button(navigation, '下一筆待修正問題', 'Next outstanding finding')
      const previous = button(navigation, '上一筆待修正問題', 'Previous outstanding finding')
      const status = navigation.getByRole('status')
      await expect(canvas.locator('[data-sigil-id="finding-0"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      expect(await canvasWidth()).not.toBe(430)

      const toolbar = page.getByRole('toolbar', { name: text('元件操作', 'Component actions') })
      const editAlt = button(toolbar, '編輯圖片描述', 'Edit image description')
      const moreActions = button(toolbar, '更多元件操作', 'More component actions')
      await expect
        .poll(async () => (await editAlt.isVisible()) || (await moreActions.isVisible()))
        .toBe(true)
      if (!(await editAlt.isVisible())) await use(moreActions)
      await use(editAlt)
      const alt = page.getByRole('dialog', { name: text('編輯圖片描述', 'Edit image description') })
      await alt
        .getByRole('textbox', { name: text('替代文字', 'Alternative text') })
        .fill('A printed workshop poster')
      await use(button(alt, '套用描述', 'Apply description'))
      await use(button(alt, '完成', 'Done'))
      await expect(status).toContainText(text('已從此範圍排除', 'Resolved in this review'))

      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.batch(() => {
          for (let i = 1; i < 24; i++)
            engine.update('finding-' + i, {
              attributes: { src: '/finding-poster.webp', alt: 'Verified print ' + i },
            })
          engine.update('finding-24', { name: 'Renamed outside the search' })
        })
      })
      await use(next)
      await expect(canvas.locator('[data-sigil-id="finding-25"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await expect(status).toContainText('Review queue 25')
      await expect(previous).toBeDisabled()
      await expect.poll(canvasWidth).toBe(430)
      await use(next)
      await expect(canvas.locator('[data-sigil-id="finding-26"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await expect(next).toBeDisabled()
      await use(previous)
      await expect(status).toContainText('Review queue 25')
      await expect.poll(canvasWidth).toBe(430)
      if (!studio) {
        await expect(status).toHaveCSS('color', 'rgb(241, 245, 249)')
        expect(
          await navigation.evaluate((element) => element.scrollWidth <= element.clientWidth),
        ).toBe(true)
      }
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('quality-navigation.png'),
          animations: 'disabled',
        })
      await use(button(navigation, '返回問題明細', 'Return to findings'))
      await expect(navigation).toBeHidden()
      await expect(search).toHaveValue('review queue')
      await expect(
        report.getByRole('combobox', { name: text('檢查裝置', 'Review device') }),
      ).toHaveValue('all')
      await expect(report.getByRole('button', { name: /^Review queue 25 · / })).toBeFocused()
      await expect(report.getByRole('listitem')).toHaveCount(2)
      expect(await canvasWidth()).toBe(430)
      expect(errors).toEqual([])
    })
  })
}
