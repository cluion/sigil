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

test('Studio 由指令搜尋重用其他元件的最近樣式欄位', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const paletteButton = page.getByRole('button', { name: '搜尋指令', exact: true })
  await paletteButton.press('Enter')
  const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
  const query = palette.getByRole('combobox', { name: '搜尋指令', exact: true })
  await query.fill('尋找樣式欄位')
  await expect(palette.getByRole('option')).toHaveCount(0)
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

test.describe('320px 手機樣式釘選', () => {
  test.use({ viewport: { width: 320, height: 812 }, hasTouch: true })

  test('SDK 在另一個元件的手機樣式中開啟已釘選的最大寬度', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const panel = page.locator('.sigil-sdk-settings')
    await panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }).tap()
    const search = panel.getByRole('searchbox', { name: 'Find style fields' })
    await search.fill('max-width')
    const star = panel.getByRole('button', { name: 'Pin Maximum width', exact: true })
    await star.scrollIntoViewIfNeeded()
    await expect(star).toHaveCSS('min-height', '44px')
    await expect(star).toBeInViewport({ ratio: 1 })
    await star.tap()
    await expect(star).toHaveAttribute('aria-pressed', 'true')
    await search.fill('')

    await panel.locator('.sigil-layer-row[data-layer-id="reserve-0"]').tap()
    const devices = page.getByRole('group', { name: 'Canvas controls' })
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
