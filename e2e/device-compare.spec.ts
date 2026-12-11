import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

// Playwright's DOM snapshots inject a script into each scriptless preview frame.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const button = (root: Page | Locator, name: string) =>
  root.getByRole('button', { name, exact: true })
const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const compare = (page: Page) => page.getByRole('dialog', { name: /^(比較裝置|Compare devices)$/ })
const pane = (dialog: Locator, index: number) => dialog.locator('iframe').nth(index)

async function selectLayer(page: Page, name: string) {
  const search = page.getByRole('searchbox', { name: '搜尋圖層' })
  await search.fill(name)
  await search.press('Enter')
  await expect(page.getByRole('treeitem', { name, exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  )
}

// Keep Playwright in the parent document; comparison frames deliberately disable scripts.
async function expectWidth(frame: Locator, width: number) {
  await expect
    .poll(() =>
      frame.evaluate((el: HTMLIFrameElement, expected) => {
        const win = el.contentWindow!
        return {
          width: win.innerWidth,
          matches: win.matchMedia('(width: ' + expected + 'px)').matches,
        }
      }, width),
    )
    .toEqual({ width, matches: true })
}

async function assertFit(page: Page, dialog: Locator) {
  expect(await page.locator('html').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
}

async function capture(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('device-compare-' + name, {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
}

async function workshopLayout(frame: Locator) {
  return frame.evaluate((el: HTMLIFrameElement) => {
    const doc = el.contentDocument!
    const title = doc.querySelector('h1')!
    const photo = doc.querySelector<HTMLImageElement>('img')!
    const heading = title.getBoundingClientRect()
    const image = photo.getBoundingClientRect()
    return {
      viewport: doc.defaultView!.innerWidth,
      text: title.textContent,
      actionVisible: !!doc.querySelector('a')?.getBoundingClientRect().width,
      size: getComputedStyle(title).fontSize,
      columns: getComputedStyle(photo.parentElement!).gridTemplateColumns,
      image: photo.complete && photo.naturalWidth > 0,
      twoColumns: image.x >= heading.right && image.y <= heading.bottom,
      stacked: image.y >= heading.bottom,
    }
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px paused comparison' : 'desktop paused comparison', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 860 }, hasTouch: touch })

    test('resumes the two preview sizes and independent reading positions with the latest draft', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            { id: 'compare-heading', type: 'text', tagName: 'h1', content: 'Before pause' },
            {
              id: 'compare-details',
              type: 'section',
              tagName: 'details',
              children: [
                {
                  id: 'compare-summary',
                  type: 'text',
                  tagName: 'summary',
                  content: 'Workshop information',
                },
                { id: 'compare-note', type: 'text', content: 'Opening times' },
              ],
            },
            { id: 'compare-tall', type: 'section', style: { 'min-height': '2400px' } },
          ],
        })
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const dialog = compare(page)
      const trigger = button(page, 'Compare devices')
      const control = (name: string) => dialog.getByRole('button', { name, exact: true })
      const pause = control('Resume later')
      await use(button(page, 'Preview'))
      await use(trigger)
      await expect(pause).toBeEnabled()
      const setSize = async (side: 'First' | 'Second', width: string, height: string) => {
        await use(dialog.getByRole('button', { name: new RegExp(`^${side} preview size`) }))
        const form = page.getByRole('dialog', { name: `${side} preview size`, exact: true })
        await form.getByRole('spinbutton', { name: 'Width (px)' }).fill(width)
        await form.getByRole('spinbutton', { name: 'Height (px)' }).fill(height)
        await use(form.getByRole('button', { name: 'Apply', exact: true }))
        await expect(form).toBeHidden()
      }
      await setSize('First', '420', '960')
      await setSize('Second', '520', '370')
      const layout = page.getByRole('dialog', { name: 'Layout checks', exact: true })
      const scan = page.getByRole('dialog', { name: 'Scan page overflow', exact: true })
      const scanWidths = button(layout, 'Scan widths')
      const width = scan.getByRole('spinbutton', { name: 'Additional width (px)' })
      const clearWidths = button(scan, 'Clear custom widths')
      await use(control('Check layout'))
      await use(scanWidths)
      for (const custom of ['561', '562', '563', '564', '565']) {
        await width.fill(custom)
        await use(button(scan, 'Add width'))
      }
      await expect(width).toBeDisabled()
      await expect(clearWidths).toBeFocused()
      await expect(scan.getByRole('alert')).toHaveText('You can keep up to 5 custom widths.')
      const saveBaseline = button(scan, 'Save baseline')
      await expect(saveBaseline).toBeEnabled()
      await use(saveBaseline)
      await expect(scan.getByText('Current measurements saved as baseline.')).toBeVisible()
      await use(button(scan, 'Close'))
      await use(button(layout, 'Close'))
      await use(control('Actual size'))
      const read = () =>
        dialog.locator('iframe').evaluateAll((elements) =>
          (elements as HTMLIFrameElement[]).map(({ contentWindow: win, contentDocument: doc }) => ({
            width: win!.innerWidth,
            height: win!.innerHeight,
            top: Math.round(win!.scrollY),
            open: doc!.querySelector('details')?.open,
            heading: doc!.querySelector('h1')?.textContent,
          })),
        )
      await dialog.locator('iframe').evaluateAll((elements) => {
        for (const [index, element] of (elements as HTMLIFrameElement[]).entries()) {
          element.contentDocument!.querySelector('details')!.open = index === 0
          element.contentWindow!.scrollTo(0, index === 0 ? 235 : 540)
        }
      })
      const before = [
        { width: 420, height: 960, top: 235, open: true, heading: 'Before pause' },
        { width: 520, height: 370, top: 540, open: false, heading: 'Before pause' },
      ]
      await expect.poll(read).toEqual(before)
      await assertFit(page, dialog)
      await capture(page, info, 'pause-ready')
      await use(pause)
      await expect(dialog).toBeHidden()
      await expect(trigger).toBeFocused()
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('compare-heading', { content: 'After pause' })
      })
      await use(trigger)
      await expect.poll(read).toEqual(before.map((entry) => ({ ...entry, heading: 'After pause' })))
      await expect(control('Actual size')).toHaveAttribute('aria-pressed', 'true')
      await use(control('Check layout'))
      await use(scanWidths)
      await expect(scan.getByRole('table')).toHaveAttribute('aria-busy', 'false')
      await expect(scan.getByRole('button', { name: /^Open 56[1-5] px/ })).toHaveCount(5)
      await expect(width).toBeDisabled()
      await expect(scan.getByText('0 improved · 0 worsened · 14 unchanged')).toBeVisible()
      await use(button(scan, 'Clear baseline'))
      await use(clearWidths)
      await expect(width).toBeEnabled()
      await expect(width).toBeFocused()
      await expect(scan.getByRole('button', { name: /^Open 56[1-5] px/ })).toHaveCount(0)
      await use(button(scan, 'Close'))
      await use(button(layout, 'Close'))

      const scale = (frame: Locator) =>
        frame.evaluate((element: HTMLIFrameElement) => {
          const panel = element.closest<HTMLElement>('.sigil-device-compare-viewport')!
          return {
            shown: new DOMMatrixReadOnly(getComputedStyle(element).transform).a,
            fit: Math.min(
              1,
              panel.clientWidth / element.clientWidth,
              panel.clientHeight / element.clientHeight,
            ),
          }
        })
      async function bothUseSharedScale() {
        const [first, second] = await Promise.all([scale(pane(dialog, 0)), scale(pane(dialog, 1))])
        return (
          Math.abs(first.fit - second.fit) > 0.05 &&
          Math.abs(first.shown - second.shown) < 0.001 &&
          Math.abs(first.shown - Math.min(first.fit, second.fit)) < 0.001
        )
      }
      const zoom = dialog.getByRole('combobox', { name: 'Zoom percentage', exact: true })
      await zoom.selectOption('matched')
      await expect.poll(bothUseSharedScale).toBe(true)
      const previousScale = (await scale(pane(dialog, 0))).shown
      await setSize('First', '420', '1480')
      await expect.poll(bothUseSharedScale).toBe(true)
      const tallerScale = (await scale(pane(dialog, 0))).shown
      expect(tallerScale).toBeLessThan(previousScale)
      await page.setViewportSize({ width: touch ? 320 : 1440, height: 760 })
      await expect.poll(async () => (await scale(pane(dialog, 0))).shown).toBeLessThan(tallerScale)
      await expect.poll(bothUseSharedScale).toBe(true)
      const matched = [
        { ...before[0]!, height: 1480, heading: 'After pause' },
        { ...before[1]!, heading: 'After pause' },
      ]
      await expect.poll(read).toEqual(matched)
      await use(control('Focus second preview'))
      await expect(pane(dialog, 0)).toBeHidden()
      await expect
        .poll(async () => {
          const focused = await scale(pane(dialog, 1))
          return Math.abs(focused.fit - focused.shown)
        })
        .toBeLessThan(0.001)
      await use(control('Show both previews'))
      await expect.poll(bothUseSharedScale).toBe(true)
      await expect.poll(read).toEqual(matched)
      await assertFit(page, dialog)
      await capture(page, info, 'matched-scale')
      await use(pause)
      await use(trigger)
      await expect(zoom).toHaveValue('matched')
      await expect.poll(bothUseSharedScale).toBe(true)
      await expect.poll(read).toEqual(matched)

      await use(control('Close'))
      await use(trigger)
      await expectWidth(pane(dialog, 0), 1024)
      await expectWidth(pane(dialog, 1), 375)
      await expect(control('Fit to panel')).toHaveAttribute('aria-pressed', 'true')
      expect(errors.filter((error) => !error.includes('allow-scripts'))).toEqual([])
    })
  })
}

test('未儲存的標題和裝置顯示可並排比較，關閉後保留平板預覽、選取與復原歷程', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const title = '週末版畫課：為自己的作品上色'
  const initial = await page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))
  await selectLayer(page, '活動標題')
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(title)
  await expect(canvas(page).getByRole('heading', { name: title })).toBeVisible()
  await selectLayer(page, '主要行動')
  await page.locator('.sigil-inspector').getByRole('tab', { name: '樣式', exact: true }).click()
  await page
    .getByRole('group', { name: '裝置顯示' })
    .getByRole('checkbox', { name: '手機', exact: true })
    .uncheck()
  await selectLayer(page, '活動標題')
  await button(page, '平板').press('Enter')
  await button(page, '預覽').press('Enter')
  const canvasWidth = await page
    .locator('.sigil-canvas-iframe')
    .evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth)
  expect(canvasWidth).toBe(768)
  const trigger = button(page, '比較裝置')
  await trigger.press('Enter')
  const dialog = compare(page)
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('iframe')).toHaveCount(2)
  const desktop = pane(dialog, 0),
    mobile = pane(dialog, 1)
  await expectWidth(desktop, 1024)
  await expectWidth(mobile, 375)
  for (const view of [desktop, mobile]) {
    await expect.poll(() => workshopLayout(view)).toMatchObject({ image: true, text: title })
  }
  const layouts = [await workshopLayout(desktop), await workshopLayout(mobile)]
  expect(layouts[0]).toMatchObject({ twoColumns: true, actionVisible: true })
  expect(layouts[1]).toMatchObject({ stacked: true, actionVisible: false })
  const left = await dialog.locator('iframe').first().boundingBox()
  const right = await dialog.locator('iframe').last().boundingBox()
  expect(right!.x).toBeGreaterThanOrEqual(left!.x + left!.width - 1)
  await assertFit(page, dialog)
  await capture(page, info, 'desktop')
  const select = dialog.getByRole('combobox', { name: '第二個預覽裝置' })
  await select.selectOption('tablet')
  await expectWidth(mobile, 768)
  await expectWidth(desktop, 1024)
  await expect.poll(() => workshopLayout(mobile)).toMatchObject({ actionVisible: true })
  await select.selectOption('desktop')
  await expectWidth(desktop, 768)
  await expectWidth(mobile, 1024)
  await expect(dialog.getByRole('combobox', { name: '第一個預覽裝置' })).toHaveValue('tablet')
  await dialog.getByRole('button', { name: '第二欄預覽尺寸', exact: true }).press('Enter')
  const width = page.getByRole('dialog', { name: '第二欄預覽尺寸' })
  await width
    .getByRole('button', { name: `使用畫布 ${canvasWidth} px`, exact: true })
    .press('Enter')
  await expectWidth(desktop, 768)
  await expectWidth(mobile, canvasWidth)
  await info.attach('workshop-layouts', {
    contentType: 'application/json',
    body: JSON.stringify(layouts),
  })
  await select.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await expect(button(page, '平板')).toHaveAttribute('aria-pressed', 'true')
  await button(page, '編輯').press('Enter')
  await expect(canvas(page).locator('h1')).toHaveAttribute('data-sigil-selected', '1')
  await expect(button(page, '存檔')).toBeEnabled()
  await selectLayer(page, '主要行動')
  await button(page, '預覽').press('Enter')
  await trigger.press('Enter')
  await dialog.getByRole('button', { name: '定位選取元件' }).press('Enter')
  const hiddenNotice = dialog.getByRole('status')
  await expect(hiddenNotice).toHaveCount(1)
  await expect(hiddenNotice).toHaveText('「主要行動」在手機隱藏。')
  await select.selectOption('tablet')
  await expect(hiddenNotice).toHaveCount(0)
  await dialog.getByRole('button', { name: '關閉' }).press('Enter')
  await button(page, '編輯').press('Enter')
  // Closing the comparison must not add a document revision.
  await button(page, '復原').press('Enter')
  await button(page, '手機').press('Enter')
  await button(page, '預覽').press('Enter')
  await expect(canvas(page).getByRole('link', { name: '查看活動資訊', exact: true })).toBeVisible()
  await expect(canvas(page).locator('h1')).toHaveText(title)
  await button(page, '編輯').press('Enter')
  await button(page, '復原').press('Enter')
  await expect(canvas(page).locator('h1')).toHaveText('秋日設計工作坊')
  await expect(button(page, '復原')).toBeDisabled()
  expect(await page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))).toBe(initial)
  expect(errors).toEqual([])
})

test.describe('窄版觸控預覽', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })
  test('手機上下比較兩個真實視窗，放大後仍可操作並回到預覽', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/activity/')
    await button(page, '預覽').tap()
    const trigger = button(page, '比較裝置')
    await trigger.tap()
    const dialog = compare(page)
    const captures = []
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 812 })
      await expectWidth(pane(dialog, 0), 1024)
      await expectWidth(pane(dialog, 1), 375)
      await assertFit(page, dialog)
      const controls = dialog.getByRole('combobox', { name: /個預覽裝置$/ })
      await expect(controls).toHaveCount(2)
      const readLayout = () =>
        dialog.evaluate((el) => {
          const box = (child: Element) => {
            const { x, y, width, height } = child.getBoundingClientRect()
            return { x, y, width, height }
          }
          return {
            headers: Array.from(el.querySelectorAll('.sigil-compare-pane-head select'), box),
            rects: Array.from(el.querySelectorAll('iframe'), box),
          }
        })
      await expect
        .poll(async () => {
          const { headers, rects } = await readLayout()
          const [first, second] = headers
          const [top, bottom] = rects
          return {
            aligned: !!first && !!second && Math.abs(first.x - second.x) < 4,
            headersVisible:
              !!first && !!second && second.y > first.y + first.height && second.y < 812,
            previewsFit:
              rects.length === 2 && rects.every((r) => r.width <= width && r.height > 90),
            previewsStacked: !!top && !!bottom && bottom.y >= top.y + top.height - 1,
          }
        })
        .toEqual({ aligned: true, headersVisible: true, previewsFit: true, previewsStacked: true })
      const { rects } = await readLayout()
      captures.push({ width, rects })
      await capture(page, info, 'touch-' + width)
    }
    const actual = dialog.getByRole('button', { name: '原尺寸', exact: true })
    await actual.tap()
    await expect(actual).toHaveAttribute('aria-pressed', 'true')
    await expectWidth(pane(dialog, 0), 1024)
    await expect
      .poll(() =>
        dialog
          .locator('iframe')
          .first()
          .evaluate((f) => f.getBoundingClientRect().width),
      )
      .toBeGreaterThanOrEqual(1024)
    await assertFit(page, dialog)
    const scroll = dialog.getByRole('region').first()
    await scroll.press('ArrowRight')
    await expect.poll(() => scroll.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
    await scroll.press('ArrowLeft')
    await expect.poll(() => scroll.evaluate((el) => el.scrollLeft)).toBe(0)
    await dialog.getByRole('button', { name: '符合面板', exact: true }).tap()
    await info.attach('touch-frames', {
      contentType: 'application/json',
      body: JSON.stringify(captures),
    })
    await dialog.getByRole('button', { name: '關閉', exact: true }).tap()
    await expect(dialog).toHaveCount(0)
    await expect(button(page, '編輯')).toBeVisible()
    expect(errors).toEqual([])
  })
})

test.describe('320 × 568 裝置比較工具列', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  const examples = [
    {
      locale: 'zh',
      path: '/activity/',
      preview: '預覽',
      compare: '比較裝置',
      size: '原尺寸',
      caption: '原尺寸',
      zoom: '縮放百分比',
      sections: '跳至章節',
      sync: '同步捲動',
    },
    {
      locale: 'en',
      path: '/fixtures/viewport-sdk.html?sections=1',
      preview: 'Preview',
      compare: 'Compare devices',
      size: 'Actual size',
      caption: '100%',
      zoom: 'Zoom percentage',
      sections: 'Jump to section',
      sync: 'Sync scrolling',
    },
  ] as const

  for (const example of examples) {
    test(`${example.locale} 的工具列維持兩排，縮放、同步與章節仍可直接操作`, async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(example.path)
      await button(page, example.preview).tap()
      await button(page, example.compare).tap()
      const dialog = compare(page)
      const tool = (name: string) => dialog.getByRole('button', { name, exact: true })
      const actual = tool(example.size)
      const zoom = dialog.getByRole('combobox', { name: example.zoom, exact: true })
      await expect(actual).toBeEnabled()
      await assertFit(page, dialog)
      const metrics = await dialog.evaluate((el) => {
        const toolbar = el.querySelector('.sigil-compare-tools')!.getBoundingClientRect()
        const controls = Array.from(
          el.querySelectorAll('.sigil-compare-tools :is(button,select)'),
        ).flatMap((control) =>
          control.getClientRects().length ? [control.getBoundingClientRect()] : [],
        )
        const previews = Array.from(el.querySelectorAll('.sigil-compare-viewport')).map((view) =>
          view.getBoundingClientRect(),
        )
        return {
          toolbarHeight: toolbar.height,
          rows: new Set(controls.map((control) => Math.round(control.top))).size,
          touchSize: controls.every((control) => control.width >= 44 && control.height >= 44),
          previews: previews.map(({ top, bottom, height }) => ({ top, bottom, height })),
        }
      })
      await info.attach('compare-compact-' + example.locale, {
        contentType: 'application/json',
        body: JSON.stringify(metrics),
      })
      await capture(page, info, 'compact-' + example.locale)
      expect(metrics.toolbarHeight).toBeLessThanOrEqual(98)
      expect(metrics.rows).toBe(2)
      expect(metrics.touchSize).toBe(true)
      expect(metrics.previews).toHaveLength(2)
      expect(
        metrics.previews.every((preview) => preview.height >= 128 && preview.bottom <= 568),
      ).toBe(true)

      await expect(actual).toHaveText(example.caption, { useInnerText: true })
      await actual.tap()
      await expect(actual).toHaveAttribute('aria-pressed', 'true')
      await expectWidth(pane(dialog, 1), 375)
      await zoom.selectOption('2')
      await expect(actual).toHaveAttribute('aria-pressed', 'false')
      await expectWidth(pane(dialog, 1), 375)
      await assertFit(page, dialog)
      await capture(page, info, 'zoom-200-' + example.locale)
      await zoom.selectOption('matched')
      await expect(zoom).toHaveValue('matched')
      await assertFit(page, dialog)
      await capture(page, info, 'matched-compact-' + example.locale)
      await actual.tap()
      await expect(zoom).toHaveValue('')
      const sync = tool(example.sync)
      await sync.tap()
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      const sections = tool(example.sections)
      await sections.tap()
      await expect(page.getByRole('dialog', { name: example.sections, exact: true })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(sections).toBeFocused()

      await actual.focus()
      await page.setViewportSize({ width: 1440, height: 860 })
      await expect(actual).toHaveText(example.size, { useInnerText: true })
      await expect(actual).toBeFocused()
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      expect(errors).toEqual([])
    })
  }
})

test('英文 SDK 可定位遠處選取的元件並以鍵盤回到原有的自訂預覽寬度', async ({ page }, info) => {
  await page.setViewportSize({ width: 1320, height: 840 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?named-link=1')
  const search = page.getByRole('searchbox', { name: 'Search layers' })
  await search.fill('Back to sign-up details')
  await search.press('Enter')
  await button(page, 'Preview').press('Enter')
  await page.locator('.sigil-viewport-width-trigger').press('Enter')
  const widthField = page
    .getByRole('dialog', { name: 'Canvas width' })
    .getByRole('spinbutton', { name: 'Width (px)' })
  await widthField.fill('600')
  await widthField.press('Enter')
  await expectWidth(page.locator('.sigil-canvas-iframe'), 600)
  const trigger = button(page, 'Compare devices')
  await trigger.press('Enter')
  const dialog = compare(page)
  const first = pane(dialog, 0),
    second = pane(dialog, 1)
  await expectWidth(first, 1024)
  await expectWidth(second, 375)
  const metrics = (view: Locator) =>
    view.evaluate((el: HTMLIFrameElement) => {
      const doc = el.contentDocument!
      const win = el.contentWindow!
      const target = doc.getElementById('fees')!
      const box = target.getBoundingClientRect()
      return {
        titleSize: win.getComputedStyle(doc.querySelector('h1')!).fontSize,
        targetVisible: box.bottom > 0 && box.top < win.innerHeight,
        scroll: win.scrollY,
      }
    })
  await dialog.getByRole('button', { name: 'Locate selection' }).press('Enter')
  await expect.poll(() => metrics(first)).toMatchObject({ titleSize: '32px', targetVisible: true })
  await expect.poll(() => metrics(second)).toMatchObject({ titleSize: '16px', targetVisible: true })
  const offsets = [(await metrics(first)).scroll, (await metrics(second)).scroll]
  expect(offsets.every((y) => y > 0)).toBe(true)
  await dialog.getByRole('region').first().press('Home')
  await expect.poll(() => metrics(first)).toMatchObject({ scroll: 0 })
  expect((await metrics(second)).scroll).toBe(offsets[1])
  await capture(page, info, 'sdk')
  const left = (await first.boundingBox())!
  await page.mouse.move(left.x + 24, left.y + 24)
  await page.mouse.wheel(0, 2000)
  await expect.poll(() => metrics(first)).toMatchObject({ targetVisible: true })
  expect((await metrics(second)).scroll).toBe(offsets[1])
  await page.mouse.wheel(0, -2000)
  await expect.poll(() => metrics(first)).toMatchObject({ scroll: 0 })
  await page.mouse.click(left.x + 24, left.y + 24)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await expectWidth(page.locator('.sigil-canvas-iframe'), 600)
  await button(page, 'Back to editing').press('Enter')
  await expect(canvas(page).getByText('Back to sign-up details', { exact: true })).toHaveAttribute(
    'data-sigil-selected',
    '1',
  )
  expect(errors).toEqual([])
})

test('比較框保留富文字與目前短碼的畫面，元件互動仍在原本預覽', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const doc = {
    version: 1,
    stylesheets: [
      {
        id: 'workshop-theme',
        rules:
          '.welcome strong { color: #254574 } @media (max-width:480px) { .welcome strong { color: #70451a } }',
      },
    ],
    root: {
      id: 'root',
      type: 'section',
      children: [
        {
          id: 'intro',
          type: 'rich-text',
          className: 'welcome',
          content:
            '<p><strong>工作室報名說明</strong>與<a href="https://example.com/">開課通知</a></p>',
        },
        { id: 'quantity', type: 'shortcode', shortcode: { name: 'counter', props: { step: 2 } } },
        {
          id: 'topics',
          type: 'section',
          className: 'topics',
          style: { height: '80px', overflow: 'auto' },
          children: [
            {
              id: 'schedule',
              type: 'text',
              tagName: 'p',
              content: '課程表',
              style: { height: '400px' },
            },
          ],
        },
        {
          id: 'materials',
          type: 'text',
          tagName: 'p',
          content: '攜帶材料',
          style: { 'min-height': '150vh' },
        },
      ],
    },
  }
  await page.evaluate((data) => localStorage.setItem('sigil-demo', JSON.stringify(data)), doc)
  await button(page, '讀 localStorage').click()
  await button(page, '預覽').click()
  const source = canvas(page)
  const original = source.locator('b').filter({ hasText: /^2$/ })
  await source.getByRole('button', { name: '＋', exact: true }).click()
  await expect(original).toBeVisible()
  const trigger = button(page, '比較裝置')
  await trigger.click()
  const dialog = compare(page)
  for (const i of [0, 1]) {
    const frame = pane(dialog, i)
    const reading = await frame.evaluate((el: HTMLIFrameElement) => {
      const doc = el.contentDocument!
      const link = doc.querySelector('a')!
      const rect = link.getBoundingClientRect()
      const outer = el.getBoundingClientRect()
      const scale = outer.width / el.offsetWidth
      return {
        emphasis: doc.querySelector('strong')?.textContent,
        color: el.contentWindow!.getComputedStyle(doc.querySelector('strong')!).color,
        count: doc.querySelector('b')?.textContent,
        quantity: doc.querySelector('input')?.value,
        disabled: link.getAttribute('aria-disabled'),
        link: link.textContent,
        href: link.getAttribute('href'),
        url: doc.URL,
        x: outer.x + (rect.x + rect.width / 2) * scale,
        y: outer.y + (rect.y + rect.height / 2) * scale,
      }
    })
    expect(reading).toMatchObject({
      emphasis: '工作室報名說明',
      color: i === 0 ? 'rgb(37, 69, 116)' : 'rgb(112, 69, 26)',
      count: '2',
      quantity: '1',
      disabled: 'true',
      link: '開課通知',
      href: null,
    })
    await page.mouse.click(reading.x, reading.y)
    expect(await frame.evaluate((el: HTMLIFrameElement) => el.contentDocument!.URL)).toBe(
      reading.url,
    )
  }
  const nestedScroll = (view: Locator) =>
    view.evaluate((el: HTMLIFrameElement) => {
      const topics = el.contentDocument!.querySelector('.topics')!
      const rect = topics.getBoundingClientRect()
      const outer = el.getBoundingClientRect()
      const scale = outer.width / el.offsetWidth
      return {
        inner: topics.scrollTop,
        max: topics.scrollHeight - topics.clientHeight,
        page: el.contentWindow!.scrollY,
        x: outer.x + (rect.left + 20) * scale,
        y: outer.y + (rect.top + 20) * scale,
      }
    })
  const left = pane(dialog, 0)
  const topics = await nestedScroll(left)
  expect(topics.max).toBeGreaterThan(200)
  await page.mouse.move(topics.x, topics.y)
  await page.mouse.wheel(0, 70)
  await expect.poll(async () => (await nestedScroll(left)).inner).toBeGreaterThan(0)
  expect((await nestedScroll(left)).page).toBe(0)
  await page.mouse.wheel(0, 600)
  await expect.poll(() => nestedScroll(left)).toMatchObject({ inner: topics.max })
  await expect.poll(async () => (await nestedScroll(left)).page).toBeGreaterThan(0)
  expect(await nestedScroll(pane(dialog, 1))).toMatchObject({ inner: 0, page: 0 })
  await dialog.getByRole('button', { name: '關閉', exact: true }).click()
  await expect(trigger).toBeFocused()
  await expect(original).toBeVisible()
  await source.getByRole('button', { name: '＋', exact: true }).click()
  await expect(source.locator('b')).toHaveText('4')
  expect(errors).toEqual([])
})
