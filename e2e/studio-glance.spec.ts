import { expect, test, type Page, type Locator, type TestInfo } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const button = (host: Page | Locator, name: string) =>
  host.getByRole('button', { name, exact: true })
const panel = (page: Page) => page.getByRole('region', { name: '頁面總覽', exact: true })
const drawer = (page: Page) => button(page, '圖層／設定')
const canvas = (page: Page) => page.frameLocator('iframe[title="編輯畫布"]')
const key = 'sigil-demo-activity-v1'

async function start(page: Page, draft?: SigilDoc) {
  const errors = await prepareDemo(page)
  if (draft)
    await page.addInitScript(
      ({ key, draft }) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(draft))
      },
      { key, draft },
    )
  await page.goto('/activity/')
  await expect(canvas(page).locator('h1').first()).toBeVisible()
  return errors
}

async function capture(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
}

const draft: SigilDoc = {
  version: 1,
  root: {
    type: 'section',
    id: 'page',
    children: [
      {
        id: 'intro',
        type: 'text',
        tagName: 'h1',
        content: '開場',
        style: { color: '#345678' },
        responsiveStyles: { mobile: { color: '#135790' } },
      },
      {
        id: 'locked',
        type: 'text',
        tagName: 'p',
        locked: true,
        style: { color: '#345678' },
        content: '固定文字',
      },
      { id: 'large', type: 'text', tagName: 'h2', hiddenOn: ['mobile'], content: '僅限桌面與平板' },
      ...Array.from({ length: 9 }, (_, i) => ({
        id: 'row-' + i,
        type: 'text',
        tagName: 'h2',
        content: '場次 ' + (i + 1),
        style: { padding: '64px 0' },
      })),
    ],
  },
}

test.describe('Studio page overview', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a short desktop keeps the layer tree usable and respects explicit filter choices', async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await prepareDemo(page)
    await page.goto('/')
    await button(page, '中/EN').click()
    const overview = page.getByRole('region', { name: 'Page overview' })
    await expect(button(overview, 'Open Review page')).toBeVisible()
    const layers = page.getByRole('tree', { name: 'Layers', exact: true })
    const filters = button(page, 'Filters')
    const state = page.getByRole('combobox', { name: 'Layer state' })
    const hasRoom = async () => (await layers.boundingBox())?.height ?? 0
    await expect(filters).toHaveAttribute('aria-expanded', 'false')
    await expect.poll(hasRoom).toBeGreaterThan(130)
    await expect(state).toBeHidden()
    await filters.press('Enter')
    await expect(state).toBeVisible()
    await expect.poll(hasRoom).toBeGreaterThan(95)
    await state.selectOption('locked')
    await button(page, 'Filters (1)').press('Enter')
    await expect(state).toBeHidden()
    await page.setViewportSize({ width: 1360, height: 900 })
    await expect(button(page, 'Filters (1)')).toHaveAttribute('aria-expanded', 'false')
    await button(page, 'Filters (1)').press('Enter')
    await expect(state).toHaveValue('locked')
    await button(page, 'Reset filters').press('Enter')
    await filters.press('Escape')
    await expect(filters).toBeFocused()
    await expect.poll(hasRoom).toBeGreaterThan(250)
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.locator('.sigil-topbar button[title="Theme"]').click()
    await page.locator('.sigil-topbar button[title="Theme"]').click()
    await expect(page.locator('.sigil-app')).toHaveClass(/sigil-theme-dark/)
    await capture(page, info, 'short-english')
    await button(page, '中/EN').click()
    await expect(panel(page)).toBeVisible()
    await expect(button(page, '篩選')).toHaveAttribute('aria-expanded', 'false')
    expect(errors).toEqual([])
  })

  test('highlights and visits a chapter, returns to the overview and opens page checks', async ({
    page,
  }, info) => {
    const errors = await start(page)
    const overview = panel(page)
    const first = button(overview, '前往 H1 秋日設計工作坊')
    await expect(first).toBeVisible()
    await expect(overview.getByRole('searchbox')).toHaveCount(0)
    const inspector = page.locator('.sigil-inspector')
    await expect(inspector).toBeHidden()
    await expect(overview.getByText(/在畫布點一下區塊/)).toBeVisible()
    await capture(page, info, 'desktop')
    await first.focus()
    const main = canvas(page).locator('h1')
    await expect(main).toHaveAttribute('data-sigil-layer-highlight', '')
    await expect(main).not.toHaveAttribute('data-sigil-selected', '1')
    await page.keyboard.press('ArrowDown')
    await expect(button(overview, '前往 H2 活動資訊')).toBeFocused()
    await expect(main).not.toHaveAttribute('data-sigil-layer-highlight', '')
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await expect(overview).toBeHidden()
    await expect(inspector.getByRole('tab', { name: '內容' })).toBeVisible()
    await expect(canvas(page).locator('h3').last()).toHaveAttribute('data-sigil-selected', '1')
    await expect(canvas(page).locator('h3').last()).toBeInViewport()
    await button(page, '取消選取並查看頁面總覽').press('Enter')
    await expect(inspector).toBeHidden()
    await expect(overview.getByRole('heading', { name: '頁面總覽' })).toBeFocused()
    await expect(button(page, '存檔')).toBeDisabled()
    for (const name of ['檢查頁面', '圖片替代文字', '修復頁內連結']) {
      const action = button(overview, '開啟 ' + name)
      await action.press('Enter')
      const dialog = page.getByRole('dialog', { name, exact: true })
      await expect(dialog).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(action).toBeFocused()
    }
    await expect(button(page, '存檔')).toBeDisabled()
    expect(errors).toEqual([])
  })

  test('changes the active device, pages between headings and visits a distant heading', async ({
    page,
  }) => {
    const errors = await start(page, draft)
    const overview = panel(page)
    await expect(overview.getByText('1–5 / 11')).toBeVisible()
    const desktopOnly = button(overview, '前往 H2 僅限桌面與平板')
    await expect(desktopOnly).toBeVisible()
    await button(page, '手機').press('Enter')
    await expect(overview.getByText('1–5 / 10')).toBeVisible()
    await expect(desktopOnly).toHaveCount(0)
    await expect(overview.locator('[data-color="#135790"]')).toBeVisible()
    const next = button(overview, '下一組章節')
    await next.press('Enter')
    await expect(next).toHaveAttribute('aria-disabled', 'true')
    await expect(next).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(overview.getByRole('searchbox', { name: '搜尋章節標題' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(button(overview, '前往 H2 場次 5')).toBeFocused()
    await page.keyboard.press('End')
    await expect(button(overview, '前往 H2 場次 9')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(button(overview, '開啟 檢查頁面')).toBeFocused()
    await button(overview, '前往 H2 場次 9').click()
    const heading = canvas(page).getByText('場次 9', { exact: true })
    await expect(heading).toHaveAttribute('data-sigil-selected', '1')
    await expect(heading).toBeInViewport()
    await button(page, '取消選取並查看頁面總覽').click()
    await expect(overview.getByText('6–10 / 10')).toBeVisible()
    await button(page, '桌面').press('Enter')
    await expect(desktopOnly).toBeVisible()
    await expect(overview.locator('[data-color="#135790"]')).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('searches across heading groups and levels, preserving the query when returning', async ({
    page,
  }) => {
    const errors = await start(page, draft)
    const overview = panel(page)
    const query = overview.getByRole('searchbox', { name: '搜尋章節標題' })
    await query.fill('H1 場次')
    await expect(overview.getByText('找不到相符的標題')).toBeVisible()
    await query.press('Enter')
    await expect(query).toBeFocused()
    await query.press('Escape')
    await expect(query).toHaveValue('')
    await expect(overview.getByText('1–5 / 11')).toBeVisible()
    await query.fill('ｈ２　場次 ９')
    const last = button(overview, '前往 H2 場次 9')
    await expect(last.locator('mark')).toHaveText(['場次', '9'])
    await expect(overview.getByRole('button', { name: /^前往 H/ })).toHaveCount(1)
    await query.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
    await expect(query).toBeFocused()
    await query.press('ArrowDown')
    await expect(last).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(button(overview, '清除關鍵字')).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await query.press('Enter')
    await expect(canvas(page).getByText('場次 9', { exact: true })).toHaveAttribute(
      'data-sigil-selected',
      '1',
    )
    await button(page, '取消選取並查看頁面總覽').click()
    await expect(query).toHaveValue('ｈ２　場次 ９')
    await button(overview, '清除關鍵字').click()
    await expect(query).toBeFocused()
    await expect(overview.getByText('1–5 / 11')).toBeVisible()
    await expect(button(page, '存檔')).toBeDisabled()
    expect(errors).toEqual([])
  })

  test('a swatch opens the right color, preserves locked components and follows undo', async ({
    page,
  }) => {
    const errors = await start(page, draft)
    const overview = panel(page)
    const ink = overview.locator('[data-color="#345678"]')
    const title = canvas(page).locator('[data-sigil-id="intro"]')
    await ink.focus()
    await expect(overview.getByText('#345678 · 2 處樣式')).toBeVisible()
    const dialog = page.getByRole('dialog', { name: '全頁換色', exact: true })
    await ink.press('Enter')
    await expect(dialog.getByRole('combobox', { name: '來源顏色', exact: true })).toHaveValue(
      '#345678',
    )
    await page.keyboard.press('Escape')
    await expect(ink).toBeFocused()
    await expect(button(page, '存檔')).toBeDisabled()
    await ink.click()
    await dialog.getByRole('textbox', { name: '新顏色', exact: true }).fill('#987654')
    await button(dialog, '套用至 1 處').click()
    await expect(title).toHaveCSS('color', 'rgb(152, 118, 84)')
    await expect(canvas(page).getByText('固定文字')).toHaveCSS('color', 'rgb(52, 86, 120)')
    await expect(overview.locator('[data-color="#987654"]')).toBeVisible()
    await expect(ink).toBeFocused()
    await button(page, '復原').click()
    await expect(title).toHaveCSS('color', 'rgb(52, 86, 120)')
    await expect(overview.locator('[data-color="#987654"]')).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('metadata remains plain text, refreshes on undo and survives saving', async ({ page }) => {
    const errors = await start(page)
    const overview = panel(page)
    const action = button(overview, '開啟 頁面標題與摘要')
    const text = '設計 & <em>排版</em>'
    const description = '本期課程開放參觀'
    await action.press('Enter')
    const dialog = page.getByRole('dialog', { name: '頁面標題與摘要', exact: true })
    await dialog.getByRole('textbox', { name: '分頁標題', exact: true }).fill(text)
    await dialog.getByRole('textbox', { name: '頁面摘要', exact: true }).fill(description)
    await button(dialog, '套用').click()
    await expect(action).toBeFocused()
    await expect(action).toContainText(text)
    await expect(action.locator('em')).toHaveCount(0)
    await expect(action).toContainText(description)
    await button(page, '復原').click()
    await expect(action).not.toContainText(text)
    await button(page, '重做').click()
    await expect(action).toContainText(text)
    await button(page, '存檔').click()
    await expect(button(page, '存檔')).toBeDisabled()
    await page.reload()
    await expect(action).toContainText(text)
    await expect(action).toContainText(description)
    expect(errors).toEqual([])
  })
})

test.describe('Studio 320 px page overview', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true })
  test('touch filters headings on a long page without losing the drawer', async ({
    page,
  }, info) => {
    const errors = await start(page, draft)
    await drawer(page).tap()
    await button(page, '頁面總覽').tap()
    const overview = panel(page)
    const query = overview.getByRole('searchbox', { name: '搜尋章節標題' })
    await query.fill('場次 7')
    await query.press('Escape')
    await expect(query).toHaveValue('')
    await query.fill('H2 場次 8')
    const clear = button(overview, '清除關鍵字')
    expect((await clear.boundingBox())!.width).toBeGreaterThanOrEqual(44)
    await clear.tap()
    await expect(query).toHaveValue('')
    await query.fill('場次 9')
    await capture(page, info, 'chapter-search')
    await button(overview, '前往 H2 場次 9').tap()
    await expect(overview).toBeHidden()
    await expect(canvas(page).getByText('場次 9', { exact: true })).toHaveAttribute(
      'data-sigil-selected',
      '1',
    )
    expect(errors).toEqual([])
  })

  test('opens the overview in Layers, picks a color, and returns to the canvas', async ({
    page,
  }, info) => {
    const errors = await start(page)
    const overview = panel(page)
    await expect(overview).toBeHidden()
    await drawer(page).tap()
    const pageView = button(page, '頁面總覽')
    await pageView.tap()
    await expect(pageView).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('tree')).toBeHidden()
    const palette = overview.getByRole('group', { name: '頁面配色' })
    const ink = palette.locator('[data-color="#243e83"]')
    await expect(ink).toBeVisible()
    await capture(page, info, 'phone')
    expect(await overview.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    expect(
      await overview
        .getByRole('button')
        .evaluateAll((items) =>
          items.every((item) => item.clientWidth >= 44 && item.clientHeight >= 44),
        ),
    ).toBe(true)
    await ink.tap()
    const dialog = page.getByRole('dialog', { name: '全頁換色', exact: true })
    await expect(dialog.getByRole('combobox', { name: '來源顏色', exact: true })).toHaveValue(
      '#243e83',
    )
    await page.keyboard.press('Escape')
    await expect(ink).toBeFocused()
    const meta = button(overview, '開啟 頁面標題與摘要')
    await meta.tap()
    await expect(page.getByRole('dialog', { name: '頁面標題與摘要' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(meta).toBeFocused()
    await expect(pageView).toHaveAttribute('aria-pressed', 'true')
    await button(overview, '前往 H2 活動資訊').tap()
    await expect(overview).toBeHidden()
    await expect(drawer(page)).toHaveAttribute('aria-expanded', 'false')
    await expect(canvas(page).getByText('活動資訊', { exact: true })).toHaveAttribute(
      'data-sigil-selected',
      '1',
    )
    await expect(button(page, '存檔')).toBeDisabled()
    await drawer(page).tap()
    await pageView.tap()
    await page.keyboard.press('Escape')
    await expect(drawer(page)).toBeFocused()
    expect(errors).toEqual([])
  })
})
