import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilApp } from '@cluion/sigil-app'
import { prepareDemo } from './demo-fixture'

async function capture(page: Page, info: TestInfo, name: string): Promise<void> {
  if (info.project.name === 'chromium')
    await info.attach(name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

async function openStyleCommand(page: Page, locale: 'zh' | 'en', touch = false): Promise<void> {
  const name = locale === 'zh' ? '搜尋指令' : 'Search commands'
  const trigger = page.getByRole('button', { name, exact: true })
  if (touch) await trigger.tap()
  else await trigger.press('Enter')
  const palette = page.getByRole('dialog', {
    name: locale === 'zh' ? '指令面板' : 'Command palette',
    exact: true,
  })
  const query = palette.getByRole('combobox', { name, exact: true })
  await query.fill('Find style fields')
  const option = palette.locator('[role="option"][data-command-id="find-style-field"]')
  await expect(option).toBeVisible()
  if (touch) await option.tap()
  else await query.press('Enter')
  await expect(palette).toBeHidden()
}

test('Studio 由內容搜尋指令定位圖片替代文字，仍可在原欄位編輯並復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1360, height: 820 })
  const errors = await prepareDemo(page)
  await page.route('**/finder-photo.svg', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"><path fill="#4f46e5" d="M0 0h60v40H0z"/></svg>',
    }),
  )
  await page.addInitScript(() => {
    localStorage.setItem(
      'sigil-demo-activity-v1',
      JSON.stringify({
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            {
              id: 'finder-photo',
              name: '工作坊封面',
              type: 'image',
              attributes: { src: '/finder-photo.svg', alt: '工作坊現場' },
            },
          ],
        },
      }),
    )
  })
  await page.goto('/activity/')
  const commandButton = page.getByRole('button', { name: '搜尋指令', exact: true })
  const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
  const commandQuery = palette.getByRole('combobox', { name: '搜尋指令', exact: true })
  const command = palette.getByRole('option', { name: '尋找內容設定', exact: true })
  const openCommandSearch = async () => {
    await commandButton.press('Enter')
    await commandQuery.fill('Find content settings')
  }
  await openCommandSearch()
  await expect(command).toBeDisabled()
  await expect(command).toHaveAccessibleDescription('先在畫布或圖層選取元件。')
  await commandQuery.press('Escape')
  await page.getByRole('treeitem', { name: '工作坊封面', exact: true }).press('Enter')
  const panel = page.locator('.sigil-inspector')
  const finder = panel.locator('.sigil-content-field-finder')
  const trigger = finder.locator('summary')
  const query = finder.getByRole('searchbox', { name: '尋找內容設定' })
  const apply = finder.getByRole('button', { name: '定位「替代文字」', exact: true })
  const alt = panel.getByRole('textbox', { name: '替代文字', exact: true })
  const undo = page.getByRole('button', { name: '復原', exact: true })
  await panel.getByRole('tab', { name: '樣式', exact: true }).press('Enter')
  await openCommandSearch()
  await expect(command).toBeEnabled()
  await commandQuery.press('Enter')
  await expect(palette).toBeHidden()
  await expect(panel.getByRole('tab', { name: '內容', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(query).toBeFocused()
  await query.fill('不存在的欄位')
  await expect(finder.getByRole('status')).toHaveText('找不到符合的內容設定。')
  await query.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(query).toBeHidden()
  await trigger.press('Enter')
  await query.fill('替代')
  await query.press('ArrowDown')
  await expect(apply).toBeFocused()
  if (info.project.name === 'chromium')
    await page.screenshot({
      path: info.outputPath('content-field-finder-alt.png'),
      animations: 'disabled',
    })
  await apply.press('Enter')
  await expect(alt).toBeFocused()
  await expect(query).toBeHidden()
  await expect(alt).toHaveValue('工作坊現場')
  await expect(undo).toBeDisabled()
  await alt.fill('參加者排列版畫紙張')
  const image = page
    .frameLocator('.sigil-canvas-iframe')
    .locator('img[data-sigil-id="finder-photo"]')
  await expect(image).toHaveAttribute('alt', '參加者排列版畫紙張')
  await undo.click()
  await expect(image).toHaveAttribute('alt', '工作坊現場')
  expect(errors).toEqual([])
})

test('Studio 由指令搜尋重用其他元件的最近樣式欄位', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const paletteButton = page.getByRole('button', { name: '搜尋指令', exact: true })
  await paletteButton.press('Enter')
  const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
  const query = palette.getByRole('combobox', { name: '搜尋指令', exact: true })
  await query.fill('尋找樣式欄位')
  const blocked = palette.getByRole('option', { name: '尋找樣式欄位', exact: true })
  await expect(blocked).toBeDisabled()
  await expect(blocked).toHaveAccessibleDescription('先在畫布或圖層選取元件。')
  await query.press('Enter')
  await expect(palette).toBeVisible()
  await query.press('Escape')
  await selectActivityTitle(page, false)
  await openStyleCommand(page, 'zh')

  const panel = page.locator('.sigil-inspector')
  const search = panel.getByRole('searchbox', { name: '尋找樣式欄位' })
  await expect(panel.getByRole('tab', { name: '樣式', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(search).toBeFocused()
  const recent = panel.getByRole('list', { name: '最近定位' })
  await expect(recent).toHaveCount(0)
  for (const property of [
    'font-size',
    'border-radius',
    'padding-bottom',
    'background-color',
    'border-radius',
  ]) {
    await search.fill(property)
    await search.press('Enter')
    await expect(search).toHaveValue('')
  }
  const description = page.getByRole('treeitem', { name: '活動說明', exact: true })
  await description.press('Enter')
  await openStyleCommand(page, 'zh')
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('')
  const entries = recent.getByRole('button')
  await expect(entries).toHaveCount(3)
  await expect(entries.nth(0)).toHaveAccessibleName(/圓角.*border-radius/)
  await expect(entries.nth(1)).toHaveAccessibleName(/背景顏色.*background-color/)
  await expect(entries.nth(2)).toHaveAccessibleName(/下方內距.*padding-bottom/)
  await panel.locator('.sigil-inspector-head').scrollIntoViewIfNeeded()
  await capture(page, info, 'studio-recent-style-fields')
  await search.press('Escape')
  await expect(recent).toHaveCount(0)
  await expect(search).toBeFocused()
  await search.click()
  await expect(entries).toHaveCount(3)
  await search.press('Enter')
  const radius = panel.getByLabel('圓角', { exact: true })
  await expect(radius).toBeFocused()
  await expect(recent).toHaveCount(0)
  const undo = page.getByRole('button', { name: '復原', exact: true })
  await expect(undo).toBeDisabled()
  await radius.fill('21px')
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  await expect(canvas.getByText(/用紙張、色塊與油墨/)).toHaveCSS('border-radius', '21px')
  await expect(canvas.locator('[data-sigil-id="activity-title"]')).toHaveCSS('border-radius', '0px')
  expect(errors).toEqual([])
})

test('Studio 可搜尋尺寸限制、覆寫手機最大寬度並沿用上層設定', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  await page.getByRole('button', { name: '手機', exact: true }).click()
  await selectActivityTitle(page, false)
  const panel = page.locator('.sigil-inspector')
  await panel.getByRole('tab', { name: '樣式', exact: true }).click()
  const search = panel.getByRole('searchbox', { name: '尋找樣式欄位' })
  const limits = panel.locator('.sigil-size-limits')
  await expect(limits).not.toHaveAttribute('open')
  await search.fill('最大寬度')
  await search.press('Enter')
  const maximum = limits.getByLabel('最大寬度', { exact: true })
  await expect(maximum).toBeFocused()
  const title = page
    .frameLocator('.sigil-canvas-iframe')
    .locator('[data-sigil-id="activity-title"]')
  const original = await title.evaluate((el) => getComputedStyle(el).maxWidth)
  await maximum.fill('150px')
  await expect(title).toHaveCSS('max-width', original)
  await maximum.press('Enter')
  await expect(title).toHaveCSS('max-width', '150px')
  await capture(page, info, 'studio-size-limits')
  await page.getByRole('button', { name: '復原', exact: true }).click()
  await expect(title).toHaveCSS('max-width', original)
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await expect(title).toHaveCSS('max-width', '150px')
  await limits.locator('[data-style-reset="max-width"]').press('Enter')
  await expect(maximum).toHaveValue('')
  await expect(maximum).toBeFocused()
  await expect(title).toHaveCSS('max-width', original)
  expect(errors).toEqual([])
})

test('Studio 可保留搜尋並逐一編輯不同元件的同一個欄位', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilApp }).__sigil
    for (const [id, name, mobileSize] of [
      ['morning-retain-style', '早場標題', '24px'],
      ['afternoon-retain-style', '午場標題', '29px'],
    ] as const)
      engine.insert(engine.getTree().id, {
        id,
        type: 'text',
        tagName: 'h2',
        name,
        content: name,
        style: { 'font-size': '19px' },
        responsiveStyles: { mobile: { 'font-size': mobileSize } },
      })
  })
  const morning = page.getByRole('treeitem', { name: '早場標題', exact: true })
  const afternoon = page.getByRole('treeitem', { name: '午場標題', exact: true })
  await morning.press('Enter')
  await page.getByRole('button', { name: '手機', exact: true }).press('Enter')
  await openStyleCommand(page, 'zh')
  const panel = page.locator('.sigil-inspector')
  const search = panel.getByRole('searchbox', { name: '尋找樣式欄位' })
  const source = panel.getByRole('combobox', { name: '樣式來源', exact: true })
  const retain = panel.getByRole('checkbox', { name: '跨元件保留搜尋' })
  const result = panel.getByRole('button', { name: /字級.*font-size/ })
  const field = panel.getByLabel('字級', { exact: true })
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const morningTitle = canvas.getByRole('heading', { name: '早場標題', exact: true })
  const afternoonTitle = canvas.getByRole('heading', { name: '午場標題', exact: true })

  await expect(retain).toBeHidden()
  await search.fill('font-size')
  await source.selectOption('current')
  await expect(result).toHaveAccessibleDescription('24px · 手機 覆寫')
  await retain.press('Space')
  await expect(retain).toBeChecked()
  await result.press('Enter')
  await expect(field).toBeFocused()
  await expect(search).toHaveValue('font-size')

  await afternoon.press('Enter')
  await expect(search).toHaveValue('font-size')
  await expect(source).toHaveValue('current')
  await expect(result).toHaveAccessibleDescription('29px · 手機 覆寫')
  await panel.locator('.sigil-inspector-head').scrollIntoViewIfNeeded()
  if (info.project.name === 'chromium')
    await panel.locator('.sigil-style-search').screenshot({
      path: info.outputPath('retained-style-search-studio.png'),
      animations: 'disabled',
    })
  await result.press('Enter')
  await expect(field).toBeFocused()
  await field.fill('34px')
  await field.press('Enter')
  await expect(afternoonTitle).toHaveCSS('font-size', '34px')
  await expect(morningTitle).toHaveCSS('font-size', '24px')
  await expect(result).toHaveAccessibleDescription('34px · 手機 覆寫')
  await expect(search).toHaveValue('font-size')

  await retain.press('Space')
  await expect(retain).not.toBeChecked()
  await expect(search).toHaveValue('font-size')
  await morning.press('Enter')
  await expect(search).toHaveValue('')
  await expect(source).toHaveValue('all')
  await expect(retain).toBeHidden()
  expect(errors).toEqual([])
})

test('Studio 從搜尋、釘選與最近定位核對手機樣式值及來源', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilApp }).__sigil
    engine.insert(engine.getTree().id, {
      id: 'style-source-heading',
      type: 'text',
      tagName: 'h2',
      name: '樣式來源',
      content: '樣式來源',
      style: { padding: '4px 6px' },
      responsiveStyles: { tablet: { padding: '8px 10px 18px' } },
    })
  })
  await page.getByRole('treeitem', { name: '樣式來源', exact: true }).press('Enter')
  await page.getByRole('button', { name: '手機', exact: true }).press('Enter')
  await openStyleCommand(page, 'zh')

  const panel = page.locator('.sigil-inspector')
  const heading = page
    .frameLocator('.sigil-canvas-iframe')
    .getByRole('heading', { name: '樣式來源' })
  const search = panel.getByRole('searchbox', { name: '尋找樣式欄位' })
  const results = panel.locator('.sigil-style-search > .sigil-style-search-results')
  const result = results.getByRole('button', { name: /下方內距.*padding-bottom/ })
  const source = panel.getByRole('combobox', { name: '樣式來源', exact: true })
  await search.fill('padding-bottom')
  await expect(result).toHaveAccessibleDescription('18px · 繼承 平板')
  await source.selectOption('inherited')
  await expect(result).toBeVisible()
  await page.getByRole('button', { name: '平板', exact: true }).press('Enter')
  await expect(search).toHaveValue('padding-bottom')
  await expect(source).toHaveValue('inherited')
  await expect(result).toHaveCount(0)
  await expect(
    panel.getByRole('status').filter({ hasText: '此來源沒有符合的欄位。' }),
  ).toBeVisible()
  await source.selectOption('current')
  await expect(result).toHaveAccessibleDescription('18px · 平板 覆寫')
  await page.getByRole('button', { name: '手機', exact: true }).press('Enter')
  await expect(search).toHaveValue('padding-bottom')
  await expect(source).toHaveValue('current')
  await expect(result).toHaveCount(0)
  await source.selectOption('all')
  await expect(panel.getByLabel('下方內距', { exact: true })).toHaveCount(0)
  await results.getByRole('button', { name: '釘選「下方內距」' }).press('Enter')
  const pinned = panel
    .getByRole('list', { name: '已釘選的樣式欄位' })
    .getByRole('button', { name: '下方內距', exact: true })
  await expect(pinned).toHaveAccessibleDescription('18px · 繼承 平板')

  await search.press('ArrowDown')
  await expect(result).toBeFocused()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilApp }).__sigil
    engine.update('style-source-heading', {
      responsiveStyles: { mobile: { 'padding-bottom': '29px' } },
    })
  })
  await expect(heading).toHaveCSS('padding-bottom', '29px')
  await expect(result).toHaveAccessibleDescription('29px · 手機 覆寫')
  await expect(pinned).toHaveAccessibleDescription('29px · 手機 覆寫')
  await expect(result).toBeFocused()
  await capture(page, info, 'style-search-values')
  await result.press('Enter')
  await expect(panel.getByLabel('下方內距', { exact: true })).toBeFocused()

  await page.getByRole('button', { name: '復原', exact: true }).press('Enter')
  await expect(heading).toHaveCSS('padding-bottom', '18px')
  await expect(pinned).toHaveAccessibleDescription('18px · 繼承 平板')
  await search.focus()
  await expect(
    panel.getByRole('list', { name: '最近定位' }).getByRole('button', { name: /padding-bottom/ }),
  ).toHaveAccessibleDescription('18px · 繼承 平板')
  expect(errors).toEqual([])
})

test('Studio 可依樣式值及來源找到欄位，編輯後更新相符結果', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilApp }).__sigil
    engine.insert(engine.getTree().id, {
      id: 'find-by-style-value',
      type: 'text',
      tagName: 'h2',
      name: '搜尋值測試',
      content: '搜尋值測試',
      responsiveStyles: {
        tablet: { 'font-size': '24px' },
        mobile: { 'border-radius': '124px', 'background-color': '#abc123' },
      },
    })
  })
  await page.getByRole('treeitem', { name: '搜尋值測試', exact: true }).press('Enter')
  await page.getByRole('button', { name: '手機', exact: true }).press('Enter')
  await openStyleCommand(page, 'zh')

  const panel = page.locator('.sigil-inspector')
  const search = panel.getByRole('searchbox', { name: '尋找樣式欄位' })
  const source = panel.getByRole('combobox', { name: '樣式來源' })
  const results = panel.locator('.sigil-style-search > .sigil-style-search-results')
  const size = results.getByRole('button', { name: /字級.*font-size/ })
  const radius = results.getByRole('button', { name: /圓角.*border-radius/ })

  await search.fill('#ABC')
  await expect(
    results.getByRole('button', { name: /背景顏色.*background-color/ }),
  ).toHaveAccessibleDescription('#abc123 · 手機 覆寫')
  await search.fill('24px')
  await expect(radius).toHaveAccessibleDescription('124px · 手機 覆寫')
  await search.press('ArrowDown')
  await expect(size).toBeFocused()
  await search.fill('=24px')
  await expect(radius).toHaveCount(0)
  await source.selectOption('current')
  await expect(size).toHaveCount(0)
  await source.selectOption('inherited')
  await expect(size).toHaveAccessibleDescription('24px · 繼承 平板')
  await panel.getByRole('checkbox', { name: '跨元件保留搜尋' }).press('Space')
  await size.press('Enter')
  const field = panel.getByLabel('字級', { exact: true })
  await expect(field).toBeFocused()
  await field.fill('28px')
  await field.press('Enter')
  const heading = page
    .frameLocator('.sigil-canvas-iframe')
    .getByRole('heading', { name: '搜尋值測試' })
  await expect(heading).toHaveCSS('font-size', '28px')
  await expect(search).toHaveValue('=24px')
  await expect(size).toHaveCount(0)
  await page.getByRole('button', { name: '復原', exact: true }).press('Enter')
  await expect(heading).toHaveCSS('font-size', '24px')
  await expect(size).toHaveAccessibleDescription('24px · 繼承 平板')
  expect(errors).toEqual([])
})

test('Studio 鍵盤搜尋文字及外觀欄位，手機圓角可編輯和復原', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const title = page
    .frameLocator('.sigil-canvas-iframe')
    .locator('[data-sigil-id="activity-title"]')
  const panel = page.locator('.sigil-inspector')
  await page.getByRole('button', { name: '手機', exact: true }).click()
  await selectActivityTitle(page, false)
  await panel.getByRole('tab', { name: '樣式', exact: true }).click()
  await expect(panel.locator('[data-style-device]')).toHaveAttribute('data-style-device', 'mobile')
  const search = panel.getByRole('searchbox', { name: '尋找樣式欄位' })
  const typography = panel.getByRole('button', { name: '文字', exact: true })
  await expect(typography).toHaveAttribute('aria-expanded', 'false')
  await search.fill('字級')
  await search.press('Enter')
  await expect(typography).toHaveAttribute('aria-expanded', 'true')
  await expect(panel.getByLabel('字級', { exact: true })).toBeFocused()
  await expect(search).toHaveValue('')
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()

  await search.fill('color')
  await expect(panel.getByRole('button', { name: /文字顏色.*color/ })).toBeVisible()
  await expect(panel.getByRole('button', { name: /背景顏色.*background-color/ })).toBeVisible()
  const textColor = panel.getByRole('button', { name: /文字顏色.*color/ })
  const resultButtons = panel.locator('.sigil-style-search-results li > button:first-child')
  await expect(panel.getByRole('status').filter({ hasText: /找到 \d+ 個欄位/ })).toBeVisible()
  await search.press('ArrowDown')
  await expect(textColor).toBeFocused()
  await textColor.press('ArrowDown')
  await expect(resultButtons.nth(1)).toBeFocused()
  await resultButtons.nth(1).press('ArrowUp')
  await expect(textColor).toBeFocused()
  await textColor.press('ArrowUp')
  await expect(search).toBeFocused()
  await panel.locator('.sigil-inspector-head').scrollIntoViewIfNeeded()
  await capture(page, info, 'studio-style-search')
  await search.press('ArrowUp')
  await expect(resultButtons.last()).toBeFocused()
  await resultButtons.last().press('Escape')
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('')
  await expect(panel.getByRole('button', { name: /文字顏色.*color/ })).toHaveCount(0)

  const radius = panel.getByLabel('圓角', { exact: true })
  const undo = page.getByRole('button', { name: '復原', exact: true })
  const original = await title.evaluate((el) => getComputedStyle(el).borderRadius)
  await search.fill('radius 外觀 BORDER')
  await expect(panel.getByRole('status').filter({ hasText: '找到 1 個欄位' })).toBeVisible()
  const radiusResult = panel.getByRole('button', { name: /圓角.*外觀.*border-radius/ })
  await search.press('ArrowDown')
  await expect(radiusResult).toBeFocused()
  await radiusResult.press('Enter')
  await expect(radius).toBeFocused()
  await expect(undo).toBeDisabled()
  await radius.fill('18px')
  await expect(title).toHaveCSS('border-radius', '18px')
  await page.getByRole('button', { name: '桌面', exact: true }).click()
  await expect(title).toHaveCSS('border-radius', original)
  await page.getByRole('button', { name: '手機', exact: true }).click()
  await expect(title).toHaveCSS('border-radius', '18px')
  await undo.click()
  await expect(title).toHaveCSS('border-radius', original)
  expect(errors).toEqual([])
})

async function selectActivityTitle(page: Page, touch: boolean): Promise<void> {
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  for (const name of ['活動頁', '主視覺', '活動簡介']) {
    const row = tree.getByRole('treeitem', { name, exact: true })
    if ((await row.getAttribute('aria-expanded')) === 'false') await row.press('ArrowRight')
  }
  const row = tree.getByRole('treeitem', { name: '活動標題', exact: true })
  if (touch) await row.tap()
  else await row.press('Enter')
}

test.describe('320px 觸控', () => {
  test.use({ viewport: { width: 320, height: 812 }, hasTouch: true })

  test('SDK 觸控可依樣式值搜尋並開啟目前裝置的欄位', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const panel = page.locator('.sigil-sdk-settings')
    const devices = page.getByRole('group', { name: 'Canvas controls' })
    await panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }).tap()
    await devices.getByRole('button', { name: 'Tablet', exact: true }).tap()
    const search = panel.getByRole('searchbox', { name: 'Find style fields' })
    const size = panel.getByRole('button', { name: /Font size.*font-size/ })
    await search.fill('=24px')
    await expect(size).toHaveAccessibleDescription('24px · Tablet Override')
    await devices.getByRole('button', { name: 'Mobile', exact: true }).tap()
    await expect(search).toHaveValue('=24px')
    await expect(size).toHaveCount(0)
    await search.fill('=16px')
    await expect(size).toHaveAccessibleDescription('16px · Mobile Override')
    if (info.project.name === 'chromium')
      await panel.locator('.sigil-style-search').screenshot({
        path: info.outputPath('style-value-search-320.png'),
        animations: 'disabled',
      })
    await size.tap()
    await expect(panel.getByLabel('Font size', { exact: true })).toBeFocused()
    await expect(search).toHaveValue('')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('SDK 觸控切換元件時沿用樣式搜尋，並依裝置重算來源', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const panel = page.locator('.sigil-sdk-settings')
    const agenda = panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true })
    const session = panel
      .getByRole('treeitem', { name: 'Morning session', exact: true })
      .getByText('Morning session', { exact: true })
    const search = panel.getByRole('searchbox', { name: 'Find style fields' })
    const source = panel.getByRole('combobox', { name: 'Style source', exact: true })
    const retain = panel.getByRole('checkbox', { name: 'Keep search across components' })
    const label = panel.locator('.sigil-style-search-retain')
    const result = panel.getByRole('button', { name: /Font size.*font-size/ })
    const devices = page.getByRole('group', { name: 'Canvas controls' })

    await agenda.tap()
    await devices.getByRole('button', { name: 'Tablet', exact: true }).tap()
    await search.fill('font-size')
    await source.selectOption('current')
    await expect(result).toHaveAccessibleDescription('24px · Tablet Override')
    expect((await label.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    await label.tap()
    await expect(retain).toBeChecked()
    if (info.project.name === 'chromium')
      await panel.locator('.sigil-style-search').screenshot({
        path: info.outputPath('retained-style-search-320.png'),
        animations: 'disabled',
      })

    await session.tap()
    await expect(search).toHaveValue('font-size')
    await expect(panel.getByRole('textbox', { name: 'Layer name' })).toBeHidden()
    await expect(source).toHaveValue('current')
    await expect(result).toBeHidden()
    await expect(
      panel.getByText('No matching fields from this source.', { exact: true }),
    ).toBeVisible()
    await agenda.tap()
    await expect(result).toHaveAccessibleDescription('24px · Tablet Override')
    await devices.getByRole('button', { name: 'Mobile', exact: true }).tap()
    await expect(result).toHaveAccessibleDescription('16px · Mobile Override')
    await result.tap()
    await expect(panel.getByLabel('Font size', { exact: true })).toBeFocused()
    await expect(search).toHaveValue('font-size')
    await search.press('Escape')
    await expect(search).toHaveValue('')
    await expect(source).toHaveValue('all')
    await expect(retain).toBeChecked()
    await label.tap()
    await expect(retain).toBeHidden()
    await expect(search).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('可從搜尋結果打開尚未展開的單邊內距欄位', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/activity/')
    const title = page
      .frameLocator('.sigil-canvas-iframe')
      .locator('[data-sigil-id="activity-title"]')
    const drawer = page.getByRole('button', { name: '圖層／設定', exact: true })
    await drawer.tap()
    await selectActivityTitle(page, true)
    const panel = page.locator('[data-compact-panel="settings"]')
    await panel.getByRole('button', { name: '關閉面板', exact: true }).tap()
    await openStyleCommand(page, 'zh', true)
    const search = panel.getByRole('searchbox', { name: '尋找樣式欄位' })
    await expect(search).toBeFocused()
    await search.tap()
    await search.fill('內距 bottom')
    await expect(panel.getByRole('status').filter({ hasText: '找到 1 個欄位' })).toBeVisible()
    const result = panel.getByRole('button', { name: /下方內距.*padding-bottom/ })
    const bottom = panel.getByLabel('下方內距', { exact: true })
    await expect(bottom).toHaveCount(0)
    await expect(result).toBeInViewport()
    const box = (await result.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(320)
    await capture(page, info, 'compact-style-search')
    await result.tap()
    await expect(bottom).toBeFocused()
    await expect(bottom).toBeInViewport()
    await search.tap()
    const recent = panel.getByRole('list', { name: '最近定位' }).getByRole('button')
    await expect(recent).toBeInViewport()
    await capture(page, info, 'compact-recent-style-fields')
    await recent.tap()
    await expect(bottom).toBeFocused()
    await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
    await bottom.fill('27px')
    await bottom.press('Enter')
    await expect(title).toHaveCSS('padding-bottom', '27px')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
})

test('Studio 切換 Grid 後，列間距出現在同一次搜尋', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  for (const name of ['活動頁', '主視覺']) {
    const row = tree.getByRole('treeitem', { name, exact: true })
    if ((await row.getAttribute('aria-expanded')) === 'false') await row.press('ArrowRight')
  }
  await tree.getByRole('treeitem', { name: '活動簡介', exact: true }).press('Enter')
  const panel = page.locator('.sigil-inspector')
  await panel.getByRole('tab', { name: '樣式', exact: true }).click()
  const display = panel.getByLabel('顯示方式', { exact: true })
  await display.selectOption('block')
  const search = panel.getByRole('searchbox', { name: '尋找樣式欄位' })
  await search.fill('row-gap')
  const empty = panel.getByRole('status').filter({ hasText: '找不到符合的欄位' })
  await expect(empty).toBeVisible()
  await display.selectOption('grid')
  await expect(panel.getByRole('button', { name: /列間距.*row-gap/ })).toBeVisible()
  await expect(empty).toHaveCount(0)
  await search.press('Enter')
  await expect(panel.getByLabel('列間距', { exact: true })).toBeFocused()
  expect(errors).toEqual([])
})

test('Studio 釘選列間距，切換版面後保留欄位並可取消', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  for (const name of ['活動頁', '主視覺']) {
    const row = tree.getByRole('treeitem', { name, exact: true })
    if ((await row.getAttribute('aria-expanded')) === 'false') await row.press('ArrowRight')
  }
  await tree.getByRole('treeitem', { name: '活動簡介', exact: true }).press('Enter')
  const panel = page.locator('.sigil-inspector')
  await panel.getByRole('tab', { name: '樣式', exact: true }).press('Enter')
  const display = panel.getByLabel('顯示方式', { exact: true })
  await display.selectOption('grid')
  const search = panel.getByRole('searchbox', { name: '尋找樣式欄位' })
  await search.fill('row-gap')
  await search.focus()
  await page.keyboard.press('Tab')
  await expect(panel.getByRole('button', { name: /列間距.*row-gap/ })).toBeFocused()
  await page.keyboard.press('Tab')
  const pin = panel.getByRole('button', { name: '釘選「列間距」', exact: true })
  await expect(pin).toBeFocused()
  await expect(pin).toHaveAttribute('aria-pressed', 'false')
  await pin.press('Space')
  await expect(pin).toHaveAttribute('aria-pressed', 'true')
  await expect(pin).toBeFocused()
  await search.press('Escape')
  const pins = panel.getByRole('list', { name: '已釘選的樣式欄位' })
  await expect(pins.getByRole('button', { name: '列間距', exact: true })).toBeEnabled()
  await display.selectOption('block')
  await expect(pins.getByRole('button', { name: /^列間距/ })).toBeDisabled()
  await expect(pins).toContainText('目前無法使用此欄位')
  await display.selectOption('grid')
  const gap = pins.getByRole('button', { name: '列間距', exact: true })
  await expect(gap).toBeEnabled()
  await capture(page, info, 'studio-pinned-style-fields')
  await gap.press('Enter')
  await expect(panel.getByLabel('列間距', { exact: true })).toBeFocused()
  await pins.getByRole('button', { name: '取消釘選「列間距」' }).press('Enter')
  await expect(pins).toHaveCount(0)
  await expect(search).toBeFocused()
  expect(errors).toEqual([])
})

test('Studio 重開後保留樣式釘選及鍵盤調整的順序', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  await selectActivityTitle(page, false)
  await openStyleCommand(page, 'zh')
  const panel = page.locator('.sigil-inspector')
  const search = panel.getByRole('searchbox', { name: '尋找樣式欄位' })
  const pins = panel.getByRole('list', { name: '已釘選的樣式欄位' })
  const fields = pins.locator('li > button:first-child')
  for (const [property, label] of [
    ['font-size', '字級'],
    ['border-radius', '圓角'],
  ] as const) {
    await search.fill(property)
    await panel.getByRole('button', { name: `釘選「${label}」`, exact: true }).press('Space')
  }
  await search.press('Escape')
  await expect(fields.nth(0)).toHaveAccessibleName('字級')
  const reorder = panel.getByRole('button', { name: '排序欄位', exact: true })
  await reorder.press('Enter')
  await expect(reorder).toHaveAttribute('aria-pressed', 'true')
  await pins.getByRole('button', { name: '上移「圓角」', exact: true }).press('Enter')
  await expect(fields.nth(0)).toHaveAccessibleName('圓角')
  await expect(pins.getByRole('button', { name: '下移「圓角」', exact: true })).toBeFocused()
  await expect(panel.getByRole('status').filter({ hasText: '已移至第 1 位' })).toBeVisible()
  await capture(page, info, 'studio-reordered-style-pins')
  await expect(page.getByRole('button', { name: '復原', exact: true })).toBeDisabled()

  await page.reload()
  await selectActivityTitle(page, false)
  await openStyleCommand(page, 'zh')
  await expect(fields.nth(0)).toHaveAccessibleName('圓角')
  await expect(fields.nth(1)).toHaveAccessibleName('字級')
  await expect(reorder).toHaveAttribute('aria-pressed', 'false')
  await fields.nth(0).press('Enter')
  await expect(panel.getByLabel('圓角', { exact: true })).toBeFocused()
  expect(errors).toEqual([])
})

test.describe('320px 手機樣式釘選', () => {
  test.use({ viewport: { width: 320, height: 812 }, hasTouch: true })

  test('SDK 觸控可排序樣式釘選，並在同工作區分頁即時同步', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    const fixture = '/fixtures/viewport-sdk.html?sections&panel-width-scope=style-pins-'
    const panelOf = (view: Page) => view.locator('.sigil-sdk-settings')
    const select = (view: Page) =>
      panelOf(view).getByRole('treeitem', { name: 'Workshop agenda', exact: true }).tap()
    const list = (view: Page) => panelOf(view).getByRole('list', { name: 'Pinned style fields' })
    await page.goto(fixture + 'one')
    await select(page)
    const panel = panelOf(page)
    const search = panel.getByRole('searchbox', { name: 'Find style fields' })
    async function pin(property: string, label: string) {
      await search.fill(property)
      await panel.getByRole('button', { name: `Pin ${label}`, exact: true }).tap()
    }
    await pin('font-size', 'Font size')
    await pin('max-width', 'Maximum width')
    await search.press('Escape')
    await panel.getByRole('button', { name: 'Reorder fields', exact: true }).tap()
    const earlier = list(page).getByRole('button', { name: 'Move Maximum width earlier' })
    const box = (await earlier.boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(44)
    expect(box.height).toBeGreaterThanOrEqual(44)
    await earlier.tap()
    await expect(list(page).locator('li').first()).toContainText('Maximum width')
    await list(page).scrollIntoViewIfNeeded()
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('style-pin-order.png'),
        animations: 'disabled',
      })

    const peer = await page.context().newPage()
    try {
      const peerErrors = await prepareDemo(peer)
      await peer.goto(fixture + 'one')
      await select(peer)
      await expect(list(peer).locator('li').first()).toContainText('Maximum width')
      await panelOf(peer).getByRole('button', { name: 'Reorder fields', exact: true }).tap()
      await list(peer).getByRole('button', { name: 'Move Font size earlier', exact: true }).tap()
      await expect(list(page).locator('li').first()).toContainText('Font size')
      await list(peer).getByRole('button', { name: 'Unpin Font size', exact: true }).tap()
      await expect(list(page).locator('li')).toHaveCount(1)
      await expect(
        list(page).getByRole('button', { name: 'Maximum width', exact: true }),
      ).toBeVisible()
      expect(peerErrors).toEqual([])
    } finally {
      await peer.close()
    }

    await page.goto(fixture + 'two')
    await select(page)
    await expect(list(page)).toHaveCount(0)
    await page.goto(fixture + 'one&temporary-panel-widths')
    await select(page)
    await expect(list(page)).toHaveCount(0)
    await pin('font-size', 'Font size')
    await expect(list(page)).toBeVisible()
    await page.reload()
    await select(page)
    await expect(list(page)).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('SDK 在另一個元件的手機樣式中開啟已釘選的最大寬度', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const panel = page.locator('.sigil-sdk-settings')
    await panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }).tap()
    const search = panel.getByRole('searchbox', { name: 'Find style fields' })
    const source = panel.getByRole('combobox', { name: 'Style source', exact: true })
    const devices = page.getByRole('group', { name: 'Canvas controls' })
    const matches = panel.locator('.sigil-style-search > .sigil-style-search-results')
    const fontSize = matches.getByRole('button', { name: /Font size.*font-size/ })
    await source.selectOption('current')
    await expect(fontSize).toHaveAccessibleDescription('32px · Base styles')
    await search.fill('font-size')
    expect((await source.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    await devices.getByRole('button', { name: 'Tablet', exact: true }).tap()
    await expect(search).toHaveValue('font-size')
    await expect(source).toHaveValue('current')
    await expect(fontSize).toHaveAccessibleDescription('24px · Tablet Override')
    await fontSize.evaluate((element) => element.scrollIntoView({ block: 'center' }))
    await capture(page, info, 'sdk-style-source-320')
    await source.selectOption('inherited')
    await expect(fontSize).toHaveCount(0)
    await search.press('Escape')
    await expect(search).toHaveValue('')
    await expect(source).toHaveValue('all')
    await search.fill('max-width')
    const star = panel.getByRole('button', { name: 'Pin Maximum width', exact: true })
    await star.scrollIntoViewIfNeeded()
    await expect(star).toHaveCSS('min-height', '44px')
    await expect(star).toBeInViewport({ ratio: 1 })
    await star.tap()
    await expect(star).toHaveAttribute('aria-pressed', 'true')
    await source.selectOption('current')

    await panel.locator('.sigil-layer-row[data-layer-id="reserve-0"]').tap()
    await expect(search).toHaveValue('')
    await expect(source).toHaveValue('all')
    await devices.getByRole('button', { name: 'Mobile', exact: true }).tap()
    await expect(panel.locator('[data-style-device]')).toHaveAttribute(
      'data-style-device',
      'mobile',
    )
    const pins = panel.getByRole('list', { name: 'Pinned style fields' })
    const locate = pins.getByRole('button', { name: 'Maximum width', exact: true })
    await locate.scrollIntoViewIfNeeded()
    await expect(locate).toBeInViewport()
    await capture(page, info, 'sdk-pinned-style-fields-320')
    await locate.tap()
    const maximum = panel.getByLabel('Maximum width', { exact: true })
    await expect(maximum).toBeFocused()
    await maximum.fill('104px')
    await maximum.press('Enter')
    const edited = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="reserve-0"]')
    await expect(edited).toHaveCSS('max-width', '104px')
    await expect(locate).toHaveAccessibleDescription('104px · Mobile Override')
    await devices.getByRole('button', { name: 'Desktop', exact: true }).tap()
    await expect(edited).not.toHaveCSS('max-width', '104px')
    await expect(pins).toBeVisible()
    const summary = panel.getByText('Pinned fields (1)', { exact: true })
    await summary.tap()
    await expect(pins).not.toBeVisible()
    await devices.getByRole('button', { name: 'Mobile', exact: true }).tap()
    await expect(pins).not.toBeVisible()
    await summary.tap()
    await expect(locate).toBeVisible()
    await expect(locate).toHaveAccessibleDescription('104px · Mobile Override')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
})

test('Studio 平衡手機標題的行長，可復原及離線匯出', async ({ page, browser }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/')
  const titleText = 'Design with care today'
  const doc = {
    version: 1,
    root: {
      id: 'page',
      type: 'section',
      children: [
        {
          id: 'headline',
          type: 'text',
          name: '活動主標題',
          tagName: 'h2',
          content: titleText,
          style: { width: '198px', padding: '0', 'font-family': 'monospace', 'font-size': '20px' },
          responsiveStyles: {
            tablet: { 'text-wrap': 'nowrap' },
            mobile: { 'text-wrap-style': 'auto', 'text-wrap': 'wrap auto' },
          },
        },
      ],
    },
  }
  await page.evaluate((draft) => localStorage.setItem('sigil-demo', JSON.stringify(draft)), doc)
  await page.getByRole('button', { name: '讀 localStorage', exact: true }).click()
  const title = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { name: titleText })
  const lines = (item: Locator) =>
    item.evaluate((el) => {
      const node = el.firstChild!
      const groups = new Map<number, string[]>()
      const range = el.ownerDocument.createRange()
      for (const word of node.textContent!.matchAll(/\S+/g)) {
        range.setStart(node, word.index!)
        range.setEnd(node, word.index! + word[0].length)
        const y = range.getBoundingClientRect().y
        const words = groups.get(y) ?? []
        words.push(word[0])
        groups.set(y, words)
      }
      return [...groups.values()].map((words) => words.join(' '))
    })
  const natural = ['Design with care', 'today']
  const balanced = ['Design with', 'care today']
  await expect.poll(() => lines(title)).toEqual(natural)
  await page.getByRole('treeitem', { name: '活動主標題', exact: true }).press('Enter')
  await page.getByRole('button', { name: '手機', exact: true }).press('Enter')
  await openStyleCommand(page, 'zh')
  const inspector = page.locator('.sigil-inspector')
  const search = inspector.getByRole('searchbox', { name: '尋找樣式欄位' })
  await search.fill('換行分布')
  await search.press('Enter')
  const wrap = inspector.getByRole('combobox', { name: '換行分布', exact: true })
  await expect(wrap).toBeFocused()
  await wrap.selectOption({ label: '平衡各行長度' })
  await expect(title).toHaveCSS('text-wrap-mode', 'wrap')
  await expect.poll(() => lines(title)).toEqual(balanced)
  await expect(title).toHaveText(titleText)
  await capture(page, info, 'studio-balanced-title')
  const undo = page.getByRole('button', { name: '復原', exact: true })
  await undo.press('Enter')
  await expect.poll(() => lines(title)).toEqual(natural)
  await expect(undo).toBeDisabled()
  await page.getByRole('button', { name: '重做', exact: true }).press('Enter')
  await expect.poll(() => lines(title)).toEqual(balanced)
  await page.getByRole('button', { name: '平板', exact: true }).press('Enter')
  await expect(title).toHaveCSS('text-wrap-mode', 'nowrap')
  await expect.poll(() => lines(title)).toEqual([titleText])
  await page.getByRole('button', { name: '桌面', exact: true }).press('Enter')
  await expect.poll(() => lines(title)).toEqual(natural)

  const html = await page.evaluate(() =>
    (window as unknown as { __sigil: SigilApp }).__sigil.toHTML(),
  )
  const reader = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 740 },
  })
  try {
    const exported = await reader.newPage()
    await exported.setContent(html)
    await expect
      .poll(() => lines(exported.getByRole('heading', { name: titleText })))
      .toEqual(balanced)
  } finally {
    await reader.close()
  }
  await page.getByRole('button', { name: '手機', exact: true }).press('Enter')
  await inspector.locator('[data-style-reset="text-wrap-style"]').press('Enter')
  await expect(wrap).toBeFocused()
  await expect(title).toHaveCSS('text-wrap-mode', 'wrap')
  await expect.poll(() => lines(title)).toEqual(natural)
  expect(errors).toEqual([])
})

test('英文 SDK 可以用搜尋跳到字級、背景和單邊內距', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?theme=light&insert-blocks=1')
  const panel = page.locator('.sigil-sdk-settings')
  await panel.getByRole('treeitem', { name: 'Break', exact: true }).press('Enter')
  const search = panel.getByRole('searchbox', { name: 'Find style fields' })
  await search.fill('font size')
  await search.press('Enter')
  await expect(panel.getByLabel('Font size', { exact: true })).toBeFocused()

  await search.fill('does not match')
  const empty = panel.getByRole('status').filter({ hasText: 'No matching fields' })
  await expect(empty).toBeVisible()
  await search.fill('color')
  const background = panel.getByRole('button', { name: /Background color.*background-color/ })
  await expect(background).toBeVisible()
  await expect(empty).toHaveCount(0)
  await panel
    .getByRole('heading', { name: 'Styles · Desktop', exact: true })
    .scrollIntoViewIfNeeded()
  await capture(page, info, 'sdk-style-search')
  await background.click()
  await expect(panel.getByLabel('Background color', { exact: true })).toBeFocused()

  await search.fill('padding-left')
  const left = panel.getByRole('button', { name: /Left padding.*padding-left/i })
  await search.focus()
  await page.keyboard.press('Tab')
  await expect(left).toBeFocused()
  await left.press('Space')
  await expect(panel.getByLabel(/^left padding$/i)).toBeFocused()

  await search.fill('row-gap')
  await expect(empty).toBeVisible()
  await panel.getByRole('button', { name: '2 columns', exact: true }).click()
  await expect(panel.getByRole('button', { name: /Row gap.*row-gap/ })).toBeVisible()
  await search.press('Enter')
  await expect(panel.getByLabel('Row gap', { exact: true })).toBeFocused()
  await panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }).press('Enter')
  await openStyleCommand(page, 'en')
  await expect(search).toBeFocused()
  const recent = panel.getByRole('list', { name: 'Recently located' })
  await expect(recent.getByRole('button')).toHaveCount(2)
  await expect(recent.getByRole('button').first()).toHaveAccessibleName(/Left padding/i)
  await expect(recent.getByRole('button', { name: /Row gap/ })).toHaveCount(0)
  await panel
    .getByRole('heading', { name: 'Styles · Desktop', exact: true })
    .scrollIntoViewIfNeeded()
  await capture(page, info, 'sdk-recent-style-fields')
  await search.press('Enter')
  await expect(panel.getByLabel(/^left padding$/i)).toBeFocused()
  await search.fill('family font')
  await search.press('Enter')
  const family = panel.getByRole('combobox', { name: 'Font family', exact: true })
  await expect(family).toBeFocused()
  const familyLabel = panel.getByText('Font family', { exact: true })
  expect((await family.boundingBox())!.y).toBeGreaterThan((await familyLabel.boundingBox())!.y)
  await family.selectOption({ label: 'Serif' })
  await expect(
    page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { name: 'Workshop agenda' }),
  ).toHaveCSS('font-family', /Georgia/)
  await capture(page, info, 'sdk-font-family')
  await search.fill('text-wrap-style')
  await search.press('Enter')
  const wrapping = panel.getByRole('combobox', { name: 'Line wrapping style', exact: true })
  await expect(wrapping).toBeFocused()
  await wrapping.selectOption({ label: 'Balance line lengths' })
  await expect(
    page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { name: 'Workshop agenda' }),
  ).toHaveCSS('text-wrap-style', 'balance')
  const supportsPretty = await page.evaluate(() => CSS.supports('text-wrap-style', 'pretty'))
  expect(await wrapping.locator('option[value="pretty"]').isEnabled()).toBe(supportsPretty)
  if (supportsPretty) {
    await wrapping.selectOption({ label: 'Improve paragraph wrapping' })
    await expect(
      page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { name: 'Workshop agenda' }),
    ).toHaveCSS('text-wrap-style', 'pretty')
  }
  expect(errors).toEqual([])
})
