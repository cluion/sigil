import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const spacer = (id: string): ComponentNode => ({
  id,
  type: 'section',
  style: { 'min-height': '140vh' },
})
const heading = (id: string, content: string): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'h2',
  content,
})
const chapters: ComponentNode[] = [
  { ...heading('start', 'Workshop'), tagName: 'h1' },
  spacer('before-disclosure'),
  {
    id: 'details',
    type: 'section',
    tagName: 'details',
    children: [
      { id: 'summary', type: 'text', tagName: 'summary', content: 'Supplies' },
      heading('packing', 'Packing list'),
    ],
  },
  spacer('before-arrival'),
  heading('arrival', 'Arrival'),
  { ...heading('desktop', 'Desktop directions'), hiddenOn: ['mobile'] },
  spacer('after-arrival'),
]

const button = (owner: Page | Locator, name: string) =>
  owner.getByRole('button', { name, exact: true })
const canvas = (page: Page) => page.locator('.sigil-canvas-iframe')
const position = (page: Page) =>
  canvas(page).evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.scrollY)

async function seed(page: Page, children: ComponentNode[]) {
  await page.evaluate((children) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children })
  }, children)
}

function editorState(page: Page) {
  return page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    return { tree: engine.getTree(), selected: engine.getSelection() }
  })
}

test('Studio 的頁面地圖可用鍵盤巡覽長頁，捲動保持選取並能選取標題', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1360, height: 860 })
  await page.goto('/')
  const longPage = [
    ...chapters,
    ...Array.from({ length: 26 }, (_, index) =>
      heading(`topic-${index}`, `Workshop topic ${index + 1}`),
    ),
    heading('closing', 'Closing recap'),
  ]
  await seed(page, longPage)
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.select('start')
  })
  const before = await editorState(page)
  const palette = button(page, '搜尋指令')
  const rail = page.getByRole('navigation', { name: '面板', exact: true })
  const railTrigger = button(rail, '頁面地圖')
  await expect(railTrigger).toBeVisible()
  await expect(railTrigger).toHaveAttribute('aria-expanded', 'false')
  await palette.press('Enter')
  const query = page.getByRole('dialog', { name: '指令面板' }).getByRole('combobox')
  await query.fill('頁面地圖')
  await query.press('Enter')

  const map = page.getByRole('region', { name: '頁面地圖' })
  const range = map.getByRole('slider', { name: '捲動頁面' })
  const sections = button(map, '搜尋地圖章節')
  const finder = page.getByRole('dialog', { name: '尋找章節', exact: true })
  const headingSearch = finder.getByRole('searchbox', { name: '搜尋標題或區段' })
  const back = button(map, '返回跳轉前的位置')
  await expect(railTrigger).toHaveAttribute('aria-expanded', 'true')
  await expect(range).toBeFocused()
  await expect(back).toBeHidden()
  await range.press('End')
  await expect(range).toHaveAttribute('aria-valuetext', '100%')
  await expect.poll(() => position(page)).toBeGreaterThan(500)
  expect(await editorState(page)).toEqual(before)
  await back.press('Enter')
  await expect.poll(() => position(page)).toBe(0)
  await expect(back).toBeHidden()
  await expect(range).toBeFocused()
  const track = (await range.boundingBox())!
  await page.mouse.move(track.x + 8, track.y + track.height / 2)
  await page.mouse.down()
  await page.mouse.move(track.x + track.width * 0.7, track.y + track.height / 2, { steps: 5 })
  await expect(range).toHaveAttribute('aria-valuetext', /^[6-7][0-9]%$/)
  expect(await position(page)).toBe(0)
  await page.mouse.up()
  await expect.poll(() => position(page)).toBeGreaterThan(500)
  expect(await editorState(page)).toEqual(before)
  await range.press('Home')
  await expect.poll(() => position(page)).toBe(0)

  const frame = canvas(page).contentFrame()
  const disclosure = frame.locator('details')
  await canvas(page).evaluate((element: HTMLIFrameElement) =>
    element.contentWindow!.scrollTo(0, 137),
  )
  await expect.poll(() => position(page)).toBe(137)
  await sections.press('Enter')
  await expect(headingSearch).toBeFocused()
  await headingSearch.fill('unmatched title')
  await expect(finder.getByRole('status')).toHaveText('找不到符合的標題。')
  await headingSearch.fill('ＰＡＣＫ list')
  const packingResult = finder.locator('[data-section-id="packing"]')
  await expect(finder.locator('[data-section-id]')).toHaveCount(1)
  await headingSearch.press('ArrowDown')
  await expect(packingResult).toBeFocused()
  await packingResult.press('Enter')
  await expect(finder).toBeHidden()
  await expect(sections).toBeFocused()
  await expect(disclosure).toHaveJSProperty('open', true)
  await expect(frame.getByRole('heading', { name: 'Packing list' })).toBeInViewport()
  await expect.poll(async () => (await editorState(page)).selected).toBe('packing')
  await back.press('Enter')
  await expect.poll(() => position(page)).toBe(137)
  await expect(disclosure).toHaveJSProperty('open', false)
  await expect(back).toBeHidden()
  expect(await editorState(page)).toEqual(before)

  await sections.press('Enter')
  await expect(headingSearch).toHaveValue('ＰＡＣＫ list')
  await headingSearch.clear()
  await expect(finder.locator('[data-section-id="closing"]')).toHaveCount(0)
  await headingSearch.fill('ＣＬＯＳＩＮＧ recap')
  await headingSearch.press('Enter')
  await expect.poll(async () => (await editorState(page)).selected).toBe('closing')
  await expect(frame.getByRole('heading', { name: 'Closing recap' })).toBeInViewport()
  expect((await editorState(page)).tree).toEqual(before.tree)
  await expect(back).toBeVisible()
  await seed(page, [...longPage, heading('feedback', 'Feedback')])
  await expect(back).toBeHidden()

  await range.press('Escape')
  await expect(map).toBeHidden()
  await expect(palette).toBeFocused()
  await expect(railTrigger).toHaveAttribute('aria-expanded', 'false')
  await railTrigger.press('Enter')
  await expect(range).toBeFocused()
  await range.press('Escape')
  await expect(railTrigger).toBeFocused()
  expect(errors).toEqual([])
})

test.describe('Studio 375 px 觸控', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

  test('可從更多工具開啟編輯地圖，關閉時回到按鈕', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/')
    await seed(page, chapters)
    const more = button(page, '更多工具')
    const editTrigger = button(page.locator('.sigil-extra-tools'), '頁面地圖')
    const map = page.getByRole('region', { name: '頁面地圖' })
    await more.tap()
    await expect(editTrigger).toBeInViewport({ ratio: 1 })
    await expect(editTrigger).toHaveAttribute('aria-expanded', 'false')
    const box = (await editTrigger.boundingBox())!
    expect(Math.min(box.width, box.height) + 0.001).toBeGreaterThanOrEqual(44)
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('studio-page-map-entry-375.png'),
        animations: 'disabled',
      })
    await editTrigger.tap()
    await expect(more).toHaveAttribute('aria-expanded', 'false')
    await expect(map.getByRole('slider')).toBeFocused()
    await button(map, '關閉頁面地圖').tap()
    await expect(more).toBeFocused()

    await button(page, '預覽').tap()
    const previewTrigger = button(page.locator('.sigil-preview-navigation'), '頁面地圖')
    await expect(button(page, '頁面地圖')).toHaveCount(1)
    await previewTrigger.tap()
    await expect(previewTrigger).toHaveAttribute('aria-expanded', 'true')
    await button(map, '關閉頁面地圖').tap()
    await expect(previewTrigger).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
    expect(errors).toEqual([])
  })
})

test.describe('SDK 320 px 觸控', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

  test('編輯地圖可用觸控返回，並恢復空選取與捲動位置', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
    await seed(page, chapters)
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.select(null)
    })
    const before = await editorState(page)
    const editTrigger = button(page.locator('.sigil-sdk-layer-head'), 'Page map')
    await expect(editTrigger).toBeInViewport({ ratio: 1 })
    const entry = (await editTrigger.boundingBox())!
    expect(Math.min(entry.width, entry.height) + 0.001).toBeGreaterThanOrEqual(44)
    await editTrigger.tap()
    await expect(editTrigger).toHaveAttribute('aria-expanded', 'true')
    const map = page.getByRole('region', { name: 'Page map' })
    const range = map.getByRole('slider', { name: 'Scroll through page' })
    const back = button(map, 'Return to position before jump')
    const scrollFrom = await position(page)
    const sections = button(map, 'Search map sections')
    await sections.tap()
    const finder = page.getByRole('dialog', { name: 'Find section', exact: true })
    const search = finder.getByRole('searchbox', { name: 'Search headings or sections' })
    await expect(search).toBeFocused()
    await search.fill('Arrival')
    const result = finder.locator('[data-section-id="arrival"]')
    await expect(result).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('edit-map-search-320.png'),
        animations: 'disabled',
      })
    await result.tap()
    await expect(sections).toBeFocused()
    await expect.poll(async () => (await editorState(page)).selected).toBe('arrival')
    await expect(
      canvas(page).contentFrame().getByRole('heading', { name: 'Arrival' }),
    ).toBeInViewport()
    await expect(back).toBeInViewport({ ratio: 1 })
    const box = (await back.boundingBox())!
    expect(Math.min(box.width, box.height) + 0.001).toBeGreaterThanOrEqual(44)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('edit-map-return-320.png'),
        animations: 'disabled',
      })
    await back.tap()
    await expect(back).toBeHidden()
    await expect(range).toBeFocused()
    await expect.poll(() => position(page)).toBe(scrollFrom)
    expect(await editorState(page)).toEqual(before)
    await button(map, 'Close page map').tap()
    await expect(editTrigger).toHaveAttribute('aria-expanded', 'false')
    await expect(editTrigger).toBeFocused()
    expect(errors).toEqual([])
  })

  test('預覽地圖同步捲動、裝置章節、摺疊狀態與上一個位置', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
    await seed(page, chapters)
    const before = await editorState(page)
    await button(page, 'Preview').tap()
    const trigger = button(page, 'Page map')
    await expect(trigger).toHaveCount(1)
    await expect(button(page.locator('.sigil-sdk-layer-head'), 'Page map')).toBeHidden()
    await expect(trigger).toBeInViewport({ ratio: 1 })
    await trigger.tap()
    const map = page.getByRole('region', { name: 'Page map' })
    const range = map.getByRole('slider', { name: 'Scroll through page' })
    const sections = button(map, 'Search map sections')
    const close = button(map, 'Close page map')
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    for (const control of [range, sections, close]) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const box = (await control.boundingBox())!
      expect(Math.min(box.width, box.height) + 0.001).toBeGreaterThanOrEqual(44)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)

    const finder = page.getByRole('dialog', { name: 'Jump to section', exact: true })
    await sections.tap()
    await expect(finder.locator('[data-section-id="desktop"]')).toHaveCount(1)
    await button(finder, 'Close').tap()
    await expect(sections).toBeFocused()
    await button(page, 'Mobile').tap()
    await sections.tap()
    await expect(finder.locator('[data-section-id="desktop"]')).toHaveCount(0)
    const frame = canvas(page).contentFrame()
    const disclosure = frame.locator('details')
    await expect(disclosure).toHaveJSProperty('open', false)
    const scrollFrom = await position(page)
    await finder.getByRole('searchbox', { name: 'Search headings or sections' }).fill('packing')
    await finder.locator('[data-section-id="packing"]').tap()
    await expect(disclosure).toHaveJSProperty('open', true)
    await expect(frame.getByRole('heading', { name: 'Packing list' })).toBeInViewport()
    await expect(map.locator('.sigil-page-map-location')).toHaveText('Packing list')
    await expect(button(map, 'Return to position before jump')).toBeHidden()

    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('page-map-320.png'), animations: 'disabled' })

    await button(page, 'Back to previous position').tap()
    await expect(disclosure).toHaveJSProperty('open', false)
    await expect(canvas(page)).toBeFocused()
    await expect.poll(() => position(page)).toBe(scrollFrom)
    expect(await editorState(page)).toEqual(before)

    await canvas(page).evaluate((frame: HTMLIFrameElement) =>
      frame.contentWindow!.scrollTo(0, frame.contentDocument!.scrollingElement!.scrollHeight),
    )
    await expect(range).toHaveValue('100')
    await expect(map.locator('.sigil-page-map-location')).toHaveText('Arrival')
    await close.tap()
    await expect(map).toBeHidden()
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await expect(trigger).toBeFocused()
    expect(errors).toEqual([])
  })
})

test('無標題長頁仍能定位，頁面縮短後停用滑桿', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await seed(page, [spacer('long-section')])
  await button(page, 'Preview').press('Enter')
  await button(page, 'Page map').press('Enter')

  const map = page.getByRole('region', { name: 'Page map' })
  const range = map.getByRole('slider')
  await expect(button(map, 'Search map sections')).toBeHidden()
  await range.fill('65')
  await expect.poll(() => position(page)).toBeGreaterThan(0)
  await expect(range).toHaveAttribute('aria-valuetext', '65%')
  await seed(page, [{ id: 'short-content', type: 'text', tagName: 'p', content: 'Short page' }])
  await expect(range).toBeDisabled()
  await expect(range).toHaveAttribute('aria-valuetext', 'Full page')
  expect(errors).toEqual([])
})
