import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const key = 'sigil-demo-activity-v1'
const appearance = { 'background-color': '#244b45', color: '#ffffff', 'border-radius': '9px' }
const originalColor = 'rgb(240, 233, 221)'
const paintedColor = 'rgb(36, 75, 69)'
const sourceName = '早鳥票'
const register = '/style-brush-registration'

function ticket(id: string, name: string, link = false): ComponentNode {
  return {
    id,
    name,
    type: 'text',
    tagName: link ? 'a' : 'p',
    content: name,
    ...(link && { attributes: { href: register, target: '_blank' } }),
    style: {
      display: 'block',
      padding: '12px 16px',
      'background-color': '#f0e9dd',
      color: '#2b332d',
      'border-radius': '4px',
    },
  }
}

const draft: SigilDoc = {
  version: 1,
  root: {
    id: 'workshop',
    name: '版畫工作坊',
    type: 'section',
    style: { padding: '20px', 'max-width': '680px', margin: '0 auto' },
    children: [
      {
        id: 'heading',
        name: '活動標題',
        type: 'text',
        tagName: 'h1',
        content: '城市版畫工作坊',
        style: { 'font-size': '28px', color: '#263b33' },
      },
      {
        ...ticket('early', sourceName),
        style: { ...appearance, padding: '16px 20px', 'font-weight': '700' },
        responsiveStyles: { mobile: { 'background-color': '#843e2d' } },
      },
      ticket('morning', '上午場報名', true),
      ticket('evening', '晚間場預約'),
      {
        id: 'reserved',
        type: 'section',
        name: '工作人員專區',
        locked: true,
        children: [ticket('staff', '工作人員入場')],
      },
    ],
  },
}
const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const node = (page: Page, id: string) => canvas(page).locator('[data-sigil-id="' + id + '"]')
const marked = (page: Page) => canvas(page).locator('[data-sigil-brush-selected]')
const button = (host: Page | Locator, name: string) =>
  host.getByRole('button', { name, exact: true })
const trigger = (page: Page) => button(page, '在畫布刷樣式')
const region = (page: Page) => page.getByRole('region', { name: '畫布樣式刷', exact: true })

async function tapOrClick(control: Locator, touch: boolean) {
  if (touch) await control.tap()
  else await control.click()
}

async function openTickets(page: Page, touch = false, document = draft) {
  const errors = await prepareDemo(page)
  const requests: string[] = []
  await page.context().route('**' + register, (route) => {
    requests.push(route.request().url())
    return route.fulfill({ status: 200, contentType: 'text/plain', body: 'Registration' })
  })
  await page.goto('/activity/')
  await page.evaluate(({ key, draft }) => localStorage.setItem(key, JSON.stringify(draft)), {
    key,
    draft: document,
  })
  await page.reload()
  if (touch) await button(page, '圖層／設定').tap()
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  const root = tree.getByRole('treeitem', { name: '版畫工作坊', exact: true })
  if ((await root.getAttribute('aria-expanded')) === 'false') await root.press('ArrowRight')
  await tapOrClick(tree.getByRole('treeitem', { name: sourceName, exact: true }), touch)
  await tapOrClick(page.getByRole('tab', { name: '樣式', exact: true }), touch)
  await tapOrClick(button(page, '複製樣式'), touch)
  await tapOrClick(button(page, '套用範圍'), touch)
  for (const group of ['內外距', '文字排版'])
    await tapOrClick(page.getByRole('checkbox', { name: group, exact: true }), touch)
  return { errors, requests }
}

async function pointAt(page: Page, target: Locator) {
  await expect(target).toBeInViewport()
  const box = (await target.boundingBox())!
  const frame = (await page.locator('.sigil-canvas-iframe').boundingBox())!
  return {
    x: (Math.max(box.x, frame.x) + Math.min(box.x + box.width, frame.x + frame.width)) / 2,
    y: (Math.max(box.y, frame.y) + Math.min(box.y + box.height, frame.y + frame.height)) / 2,
  }
}

async function choose(page: Page, target: Locator, touch = false) {
  const { x, y } = await pointAt(page, target)
  if (touch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
}

async function capture(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('style-brush-' + name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

test('在畫布點選兩張票、取消再套用，只需要復原一次', async ({ page, context }, info) => {
  await page.setViewportSize({ width: 1380, height: 860 })
  const { errors, requests } = await openTickets(page)
  await trigger(page).click()
  const tool = region(page)
  const source = node(page, 'early')
  const morning = node(page, 'morning')
  const evening = node(page, 'evening')
  const staff = node(page, 'staff')
  await expect(tool).toBeVisible()
  await choose(page, source)
  await choose(page, staff)
  await expect(marked(page)).toHaveCount(0)
  await choose(page, morning)
  await choose(page, evening)
  await expect(marked(page)).toHaveCount(2)
  await page.keyboard.press('Delete')
  await expect(marked(page)).toHaveCount(2)
  await expect(source).toHaveAttribute('data-sigil-selected', '1')
  await choose(page, morning)
  await expect(marked(page)).toHaveCount(1)
  await choose(page, morning)
  await expect(button(tool, '套用至 2 個元件')).toBeEnabled()
  await expect(morning).toHaveCSS('background-color', originalColor)
  await expect(evening).toHaveCSS('background-color', originalColor)
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  await capture(page, info, 'studio')
  await page.keyboard.press('Escape')
  await expect(tool).toBeHidden()
  await expect(marked(page)).toHaveCount(0)
  await expect(trigger(page)).toBeFocused()
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  expect(requests).toEqual([])
  expect(context.pages()).toHaveLength(1)

  await trigger(page).press('Enter')
  await choose(page, morning)
  await choose(page, evening)
  await button(tool, '套用至 2 個元件').click()
  await expect(tool).toBeHidden()
  await expect(marked(page)).toHaveCount(0)
  for (const target of [morning, evening]) {
    await expect(target).toHaveCSS('background-color', paintedColor)
    await expect(target).toHaveCSS('padding', '12px 16px')
  }
  await expect(staff).toHaveCSS('background-color', originalColor)
  await expect(morning).toHaveAttribute('href', register)
  await button(page, '復原').click()
  for (const target of [morning, evening])
    await expect(target).toHaveCSS('background-color', originalColor)
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  await button(page, '重做').click()
  await button(page, '存檔').click()
  const expected = structuredClone(draft.root)
  for (const target of expected.children!.filter(({ id }) => id === 'morning' || id === 'evening'))
    target.style = { ...target.style, ...appearance }
  await expect
    .poll(() =>
      page.evaluate((key) => (JSON.parse(localStorage.getItem(key)!) as SigilDoc).root, key),
    )
    .toEqual(expected)
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px class targeting' : 'Desktop class targeting', () => {
    test.use({
      viewport: touch ? { width: 320, height: 812 } : { width: 1380, height: 860 },
      hasTouch: touch,
    })

    test('從樣式刷依 CSS 類別加入跨容器元件，確認後可整批復原', async ({ page }, info) => {
      const fixture = structuredClone(draft)
      const parent = (id: string, name: string, children: ComponentNode[]): ComponentNode => ({
        id,
        name,
        type: 'section',
        children,
      })
      const withClass = (id: string, name: string, className = 'ticket-action'): ComponentNode => ({
        ...ticket(id, name, true),
        className,
      })
      const source = fixture.root.children![1]!
      fixture.root.children = [
        { ...source, className: 'ticket-action' },
        parent('morning-group', '上午場', [
          withClass('sample', '上午報名', 'ticket-action featured'),
          withClass('prefix', '其他操作', 'ticket-action-alt'),
        ]),
        parent('afternoon-group', '下午場', [
          withClass('afternoon', '下午報名'),
          withClass('featured', '推薦場次', 'featured'),
          {
            ...withClass('hidden', '隱藏的報名'),
            style: { ...ticket('hidden', '').style, display: 'none' },
          },
          {
            ...withClass('other-device', '其他裝置才顯示'),
            hiddenOn: [touch ? 'mobile' : 'desktop'],
          },
          {
            ...withClass('unchanged', '樣式已符合的報名'),
            style: source.style,
            responsiveStyles: source.responsiveStyles,
          },
        ]),
        parent('evening-group', '晚間場', [withClass('evening', '晚間報名')]),
        {
          ...parent('locked-group', '已鎖定', [withClass('locked', '已鎖定的報名')]),
          locked: true,
        },
      ]
      const { errors } = await openTickets(page, touch, fixture)
      const activate = (control: Locator) => tapOrClick(control, touch)
      await activate(trigger(page))
      await choose(page, node(page, 'sample'), touch)
      const tool = region(page)
      await activate(button(tool, '已選元件'))
      const classes = tool.locator('.sigil-brush-classes')
      const summary = classes.locator('summary')
      await expect(summary).toHaveText('依 CSS 類別加入')
      await activate(summary)
      await expect(classes.locator('code')).toHaveText(['.ticket-action', '.featured'])
      await expect(classes.locator('small')).toHaveText(['加入 2 個', '加入 1 個'])
      const matching = classes.getByRole('button', { name: /^\.ticket-action\b/ })
      if (info.project.name === 'chromium') {
        await matching.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath(
            touch ? 'style-brush-classes-320.png' : 'style-brush-classes-desktop.png',
          ),
          animations: 'disabled',
        })
      }
      await matching.press('Enter')
      await expect(classes).toBeHidden()
      await expect(marked(page)).toHaveText(['上午報名', '下午報名', '晚間報名'])
      await expect(tool.getByRole('button', { name: '定位 下午報名 (下午場)' })).toBeVisible()
      await expect(tool.getByRole('button', { name: '定位 上午報名 (上午場)' })).toBeFocused()

      await activate(button(tool, '預覽效果'))
      const painted = touch ? 'rgb(132, 62, 45)' : paintedColor
      for (const id of ['sample', 'afternoon', 'evening'])
        await expect(node(page, id)).toHaveCSS('background-color', painted)
      for (const id of ['prefix', 'featured', 'hidden', 'locked'])
        await expect(node(page, id)).toHaveCSS('background-color', originalColor)
      await expect(button(page, '存檔')).toBeDisabled()
      await activate(button(tool, '套用至 3 個元件'))
      await expect(tool).toBeHidden()
      await expect(node(page, 'afternoon')).toHaveCSS('background-color', painted)
      await expect(node(page, 'afternoon')).toHaveAttribute('class', /\bticket-action\b/)
      if (touch) {
        const drawer = page.locator('[data-compact-panel="settings"]')
        await button(drawer, '關閉面板').tap()
        await button(page, '更多工具').tap()
      }
      await activate(button(page, '復原'))
      for (const id of ['sample', 'afternoon', 'evening'])
        await expect(node(page, id)).toHaveCSS('background-color', originalColor)
      await expect(button(page, '存檔')).toBeDisabled()
      expect(errors).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px selected targets' : 'Desktop selected targets', () => {
    test.use({
      viewport: touch ? { width: 320, height: 812 } : { width: 1380, height: 860 },
      hasTouch: touch,
    })

    test('檢查大量已選元件時可翻頁、搜尋路徑並移除個別結果', async ({ page }, info) => {
      const fixture = structuredClone(draft)
      fixture.root.children = [
        fixture.root.children![1]!,
        ...['北區', '東區', '西區'].map((name, group) => ({
          id: 'group-' + group,
          name,
          type: 'section',
          children: Array.from({ length: 8 }, (_, index) => ({
            ...ticket('seat-' + group + '-' + index, '入場 ' + (index + 1)),
            className: 'workshop-ticket',
          })),
        })),
      ]
      const { errors } = await openTickets(page, touch, fixture)
      const activate = (control: Locator) => tapOrClick(control, touch)
      await activate(trigger(page))
      await choose(page, node(page, 'seat-0-0'), touch)
      const tool = region(page)
      const toggle = button(tool, '已選元件')
      await activate(toggle)
      const classes = tool.locator('.sigil-brush-classes')
      await activate(classes.locator('summary'))
      await classes.getByRole('button', { name: /^\.workshop-ticket/ }).press('Enter')
      const search = tool.getByRole('searchbox', { name: '搜尋已選元件' })
      const results = tool.getByRole('list', { name: '已選元件' })
      await expect(results.getByRole('listitem')).toHaveCount(8)
      await expect(tool.getByText('1–8 / 24', { exact: true })).toBeVisible()
      await activate(button(tool, '下一頁'))
      await expect(tool.getByText('9–16 / 24', { exact: true })).toBeVisible()
      await expect(results.getByRole('button', { name: '定位 入場 1 (東區)' })).toBeFocused()
      await activate(button(tool, '前一頁'))
      await expect(tool.getByText('1–8 / 24', { exact: true })).toBeVisible()

      await search.fill('５ 西區')
      const locate = results.getByRole('button', { name: '定位 入場 5 (西區)' })
      await expect(results.getByRole('listitem')).toHaveCount(1)
      await expect(locate.locator('mark')).toHaveText(['5', '西區'])
      await expect(tool.getByText('符合 1 筆', { exact: true })).toBeVisible()
      await expect(button(tool, '清除全部 24 個')).toBeVisible()
      await expect(button(tool, '套用至 24 個元件')).toBeEnabled()
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(
            touch ? 'style-brush-review-search-320.png' : 'style-brush-review-search-desktop.png',
          ),
          animations: 'disabled',
        })
      }
      await activate(toggle)
      await activate(toggle)
      await expect(search).toHaveValue('５ 西區')
      await search.press('ArrowDown')
      await expect(locate).toBeFocused()
      await locate.press('Enter')
      const excluded = node(page, 'seat-2-4')
      await expect(excluded).toHaveAttribute('data-sigil-brush-located', '')
      await expect(excluded).toBeInViewport()
      await results.getByRole('button', { name: '移除 入場 5 (西區)' }).press('Enter')
      await expect(tool.getByText('找不到相符的元件。可改用名稱或容器路徑。')).toBeVisible()
      await expect(search).toBeFocused()
      await search.press('Escape')
      await expect(search).toHaveValue('')
      await expect(tool.getByText('1–8 / 23', { exact: true })).toBeVisible()

      await search.fill('東區 1')
      await expect(results.getByRole('listitem')).toHaveCount(1)
      await expect(button(page, '存檔')).toBeDisabled()
      await activate(button(tool, '套用至 23 個元件'))
      await expect(tool).toBeHidden()
      const painted = touch ? 'rgb(132, 62, 45)' : paintedColor
      await expect(node(page, 'seat-0-0')).toHaveCSS('background-color', painted)
      await expect(node(page, 'seat-2-7')).toHaveCSS('background-color', painted)
      await expect(excluded).toHaveCSS('background-color', originalColor)
      expect(errors).toEqual([])
    })
  })
}

test('在畫布用鍵盤調整個別樣式並預覽兩張票，確認後可一次復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1380, height: 860 })
  const { errors } = await openTickets(page)
  const target = node(page, 'morning')
  const second = node(page, 'evening')
  const originalWeight = await target.evaluate((el) => getComputedStyle(el).fontWeight)
  await trigger(page).click()
  await choose(page, target)
  await choose(page, second)
  const tool = region(page)
  const preview = button(tool, '預覽效果')
  await preview.click()
  await expect(target).toHaveCSS('background-color', paintedColor)
  await expect(target).toHaveCSS('font-weight', originalWeight)
  const toggle = button(tool, '樣式範圍')
  await expect(toggle).toHaveText('樣式範圍1/3')
  await toggle.press('Enter')
  const scope = tool.getByRole('group', { name: '樣式範圍' })
  const appearanceGroup = scope.getByRole('checkbox', { name: '外觀' })
  await expect(appearanceGroup).toBeDisabled()
  const typography = scope.getByRole('checkbox', { name: '文字排版' })
  await page.keyboard.press('Tab')
  await expect(typography).toBeFocused()
  await page.keyboard.press('Space')
  await expect(typography).toBeChecked()
  await expect(target).toHaveCSS('background-color', paintedColor)
  await expect(target).toHaveCSS('font-weight', '700')
  await expect(target).toHaveCSS('padding', '12px 16px')
  await expect(button(page, '復原')).toBeDisabled()
  await button(scope, '全部樣式').press('Enter')
  await expect(target).toHaveCSS('padding', '16px 20px')
  const spacing = scope.getByRole('checkbox', { name: '內外距' })
  await spacing.press('Space')
  await expect(target).toHaveCSS('padding', '12px 16px')
  const declarations = scope.getByText('CSS 宣告', { exact: false })
  await declarations.press('Enter')
  const radius = scope.getByRole('checkbox', { name: 'border-radius' })
  await expect(radius).toHaveAccessibleDescription('9px')
  await radius.press('Space')
  await expect(appearanceGroup).toHaveJSProperty('indeterminate', true)
  await expect(declarations).toHaveText('CSS 宣告3/5')
  await expect(button(scope, '全部樣式')).not.toHaveAttribute('aria-disabled', 'true')
  await spacing.press('Space')
  await expect(radius).not.toBeChecked()
  await spacing.press('Space')
  for (const ticket of [target, second]) {
    await expect(ticket).toHaveCSS('background-color', paintedColor)
    await expect(ticket).toHaveCSS('border-radius', '4px')
  }
  await expect(marked(page)).toHaveCount(2)
  await expect(button(page, '復原')).toBeDisabled()
  await capture(page, info, 'scope-desktop')
  await page.keyboard.press('Escape')
  await expect(toggle).toBeFocused()
  await expect(toggle).toHaveText('樣式範圍2/3')
  await expect(scope).toBeHidden()
  await expect(tool).toBeVisible()
  await button(tool, '套用至 2 個元件').press('Enter')
  await expect(tool).toBeHidden()
  await expect(target).toHaveCSS('background-color', paintedColor)
  await expect(target).toHaveCSS('font-weight', '700')
  await expect(target).toHaveCSS('padding', '12px 16px')
  await expect(target).toHaveCSS('border-radius', '4px')
  await expect(second).toHaveCSS('background-color', paintedColor)
  await expect(second).toHaveCSS('border-radius', '4px')
  await button(page, '復原').click()
  await expect(target).toHaveCSS('background-color', originalColor)
  await expect(second).toHaveCSS('background-color', originalColor)
  await expect(target).toHaveCSS('font-weight', originalWeight)
  await expect(button(page, '復原')).toBeDisabled()
  await trigger(page).click()
  await expect(toggle).toHaveText('樣式範圍1/3')
  await button(tool, '取消').click()
  expect(errors).toEqual([])
})

test('樣式刷可從清單定位及移除畫面外的元件，再回到原工具', async ({ page }, info) => {
  await page.setViewportSize({ width: 1380, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const heading = node(page, 'activity-title')
  const hero = canvas(page).getByText('用紙張、色塊與油墨，親手完成一張屬於你的海報。', {
    exact: true,
  })
  const lower = canvas(page).getByText('沒有經驗也能參加嗎？', { exact: true })
  await choose(page, heading)
  const commands = page.getByRole('toolbar', { name: '元件操作' })
  const direct = button(commands, '以此元件刷樣式')
  await direct.press('Enter')
  await expect(region(page)).toBeVisible()
  await choose(page, hero)
  await expect(marked(page)).toHaveCount(1)
  await capture(page, info, 'activity')
  const point = await pointAt(page, hero)
  await page.mouse.move(point.x, point.y)
  await page.mouse.wheel(0, 1300)
  await expect(lower).toBeInViewport()
  await choose(page, lower)
  await expect(marked(page)).toHaveCount(2)
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(hero).not.toBeInViewport()
  const reviewToggle = button(region(page), '已選元件')
  await reviewToggle.press('Enter')
  const review = region(page).getByRole('list', { name: '已選元件' })
  await expect(review.getByRole('listitem')).toHaveCount(2)
  const locateHero = review.getByRole('button', { name: /^定位 活動說明/ })
  await locateHero.press('Enter')
  await expect(locateHero).toBeFocused()
  await expect(hero).toBeInViewport()
  await expect(hero).toHaveAttribute('data-sigil-brush-located', '')
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  if (info.project.name === 'chromium')
    await info.attach('style-brush-review-desktop', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await expect(lower).not.toBeInViewport()
  await review.getByRole('button', { name: /^移除 經驗問題/ }).press('Enter')
  await expect(marked(page)).toHaveCount(1)
  await expect(review.getByRole('button', { name: /^移除 活動說明/ })).toBeFocused()
  await button(region(page), '清除全部').press('Enter')
  await expect(region(page).getByText('尚未選取元件')).toBeVisible()
  await expect(marked(page)).toHaveCount(0)
  await expect(reviewToggle).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(reviewToggle).toHaveAttribute('aria-expanded', 'false')
  await expect(region(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(direct).toBeFocused()
  await expect(marked(page)).toHaveCount(0)
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await expect(page.getByRole('tab', { name: '內容', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(button(page, '復原')).toBeDisabled()
  const previous = await hero.evaluate((el) => getComputedStyle(el).fontSize)
  const headlineSize = await heading.evaluate((el) => getComputedStyle(el).fontSize)
  expect(previous).not.toBe(headlineSize)
  await direct.press('Enter')
  await choose(page, hero)
  await button(region(page), '套用至 1 個元件').press('Enter')
  await expect(hero).toHaveCSS('font-size', headlineSize)
  await expect(direct).toBeFocused()
  await expect(commands.getByRole('status')).toContainText('套用至 1 個元件')
  await button(page, '復原').press('Enter')
  await expect(hero).toHaveCSS('font-size', previous)
  expect(errors).toEqual([])
})

test('英文 SDK 載入具名預設後可全程使用鍵盤選取並套用', async ({ page }, info) => {
  await page.setViewportSize({ width: 1300, height: 820 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections=1')
  const heading = node(page, 'heading')
  await choose(page, heading)
  const settings = page.locator('.sigil-sdk-settings')
  await button(settings, 'Copy styles').press('Enter')
  await button(settings, 'Style presets').press('Enter')
  await expect(button(settings, 'Save as preset')).toBeEnabled()
  await button(settings, 'Save as preset').press('Enter')
  await settings.getByRole('textbox', { name: 'Preset name' }).fill('Workshop heading')
  await button(settings, 'Save preset').press('Enter')
  const saved = settings.getByRole('combobox', { name: 'Saved presets' })
  await expect(saved.getByRole('option', { name: 'Workshop heading', exact: true })).toHaveCount(1)
  await page.reload()
  await choose(page, heading)
  const paint = button(settings, 'Paint styles on canvas')
  await expect(paint).toBeHidden()
  await button(settings, 'Style presets').press('Enter')
  await saved.selectOption({ label: 'Workshop heading' })
  const load = button(settings, 'Load preset')
  await expect(load).toBeEnabled()
  await load.press('Enter')
  await expect(settings.locator('.sigil-style-transfer-source')).toHaveText(
    'Loaded style preset “Workshop heading” · Desktop',
  )
  await paint.press('Enter')
  const surface = page.getByRole('application', { name: 'Choose components to style', exact: true })
  const toolbar = page.getByRole('region', { name: 'Canvas style brush', exact: true })
  const candidate = canvas(page).locator('[data-sigil-preview-candidate]')
  const morning = node(page, 'session-0')
  await expect(surface).toBeFocused()
  await expect(candidate).toHaveAttribute('data-sigil-id', 'heading')
  await surface.press('ArrowDown')
  await expect(candidate).toHaveText('Morning session')
  const size = await morning.evaluate((el) => getComputedStyle(el).fontSize)
  await surface.press('Space')
  await expect(marked(page)).toHaveCount(1)
  await surface.press('Space')
  await expect(marked(page)).toHaveCount(0)
  await surface.press('Enter')
  await expect(marked(page)).toHaveCount(1)
  await expect(morning).toHaveCSS('font-size', size)
  const preview = button(toolbar, 'Preview styles')
  await preview.press('Enter')
  await expect(preview).toHaveAttribute('aria-pressed', 'true')
  await expect(morning).toHaveCSS('font-size', '32px')
  await preview.press('Enter')
  await expect(preview).toHaveAttribute('aria-pressed', 'false')
  await expect(morning).toHaveCSS('font-size', size)
  await capture(page, info, 'sdk')
  const apply = toolbar.getByRole('button', { name: /^Apply to 1 component/ })
  await expect(apply).toBeEnabled()
  for (
    let step = 0;
    step < 5 && !(await apply.evaluate((el) => el === document.activeElement));
    step++
  )
    await page.keyboard.press('Tab')
  await expect(apply).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(toolbar).toBeHidden()
  await expect(paint).toBeFocused()
  await expect(morning).toHaveCSS('font-size', '32px')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(morning).toHaveCSS('font-size', size)
  expect(errors).toEqual([])
})

test('窄嵌入版刷樣式時畫布佔滿可用高度，Tab 離開後還原原面板', async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections=1')
  await choose(page, node(page, 'heading'))
  const settings = page.locator('.sigil-sdk-settings')
  await button(settings, 'Copy styles').click()
  await button(settings, 'Styles to apply').click()
  await expect(settings.getByRole('checkbox', { name: 'Typography' })).toBeChecked()
  await button(settings, 'Paint styles on canvas').click()
  await expect(settings).toBeHidden()
  const panels = page.locator('.sigil-sdk-panels')
  const column = panels.locator('.sigil-sdk-canvas-column')
  const panelBox = (await panels.boundingBox())!
  const canvasBox = (await column.boundingBox())!
  expect(canvasBox.height).toBeGreaterThanOrEqual(panelBox.height - 1)
  expect(canvasBox.width).toBeGreaterThanOrEqual(panelBox.width - 1)
  const target = node(page, 'session-0')
  const size = await target.evaluate((el) => getComputedStyle(el).fontSize)
  await choose(page, target)
  const bar = page.getByRole('region', { name: 'Canvas style brush' })
  await expect(marked(page)).toHaveCount(1)
  const cancel = button(bar, 'Cancel')
  await cancel.press('Tab')
  await expect(bar).toBeHidden()
  await expect(settings).toBeVisible()
  await expect(settings.getByRole('checkbox', { name: 'Typography' })).toBeChecked()
  await expect(marked(page)).toHaveCount(0)
  await expect(target).toHaveCSS('font-size', size)
  expect(errors).toEqual([])
})

test.describe('320px 觸控', () => {
  test.use({ viewport: { width: 320, height: 812 }, hasTouch: true })
  test('從巢狀捲動區定位末場，再加入其餘同類場次', async ({ page, context }, info) => {
    const list = structuredClone(draft)
    const shows = Array.from({ length: 9 }, (_, index) =>
      ticket('show-' + index, '場次 ' + (index + 1)),
    )
    list.root.children = [
      ...list.root.children!.slice(0, 2),
      {
        id: 'schedule',
        type: 'section',
        name: '場次清單',
        style: { height: '160px', 'overflow-y': 'auto' },
        children: [
          { ...ticket('hidden-show', '隱藏場次'), style: { display: 'none' } },
          { ...ticket('different-tag', '場次說明'), tagName: 'span' },
          ...shows,
        ],
      },
    ]
    const { errors } = await openTickets(page, true, list)
    await trigger(page).tap()
    const schedule = node(page, 'schedule')
    const last = node(page, 'show-8')
    await expect(schedule).toBeInViewport()
    await expect(last).not.toBeInViewport()
    const box = (await schedule.boundingBox())!
    const x = box.x + box.width * 0.5
    const y = box.y + box.height * 0.85
    if (info.project.name === 'chromium') {
      const cdp = await context.newCDPSession(page)
      try {
        for (let swipe = 0; swipe < 4; swipe++) {
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [{ x, y }],
          })
          for (let step = 1; step <= 5; step++)
            await cdp.send('Input.dispatchTouchEvent', {
              type: 'touchMove',
              touchPoints: [{ x, y: y - step * 20 }],
            })
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        }
      } finally {
        await cdp.detach()
      }
    } else {
      await page.mouse.move(x, y)
      await page.mouse.wheel(0, 600)
    }
    await expect.poll(() => schedule.evaluate((el) => el.scrollTop)).toBeGreaterThan(200)
    await expect(last).toBeInViewport({ ratio: 1 })
    await expect(marked(page)).toHaveCount(0)
    await choose(page, last, true)
    await expect(marked(page)).toHaveText('場次 9')
    await schedule.evaluate((element) => (element.scrollTop = 0))
    await expect(last).not.toBeInViewport()
    await button(region(page), '已選元件').tap()
    await region(page)
      .getByRole('button', { name: /^定位 場次 9/ })
      .tap()
    await expect(last).toBeInViewport()
    await expect(last).toHaveAttribute('data-sigil-brush-located', '')
    await expect(marked(page)).toHaveText('場次 9')
    const add = button(region(page), '加入 8 個同類')
    await add.press('Enter')
    await expect(marked(page)).toHaveCount(9)
    await expect(node(page, 'show-0')).toHaveAttribute('data-sigil-brush-selected', '')
    await expect(node(page, 'hidden-show')).not.toHaveAttribute('data-sigil-brush-selected')
    await expect(node(page, 'different-tag')).not.toHaveAttribute('data-sigil-brush-selected')
    await expect(add).toBeHidden()
    await expect(region(page).getByRole('button', { name: /^定位 場次 9/ })).toBeFocused()
    await button(region(page), '取消').tap()
    await expect(marked(page)).toHaveCount(0)
    await expect(button(page, '存檔')).toBeDisabled()
    expect(errors).toEqual([])
  })

  test('讓出設定抽屜，點選真正的手機元件後回到原設定', async ({ page, context }, info) => {
    const { errors, requests } = await openTickets(page, true)
    const panel = page.locator('[data-compact-panel="settings"]')
    const morning = node(page, 'morning')
    const evening = node(page, 'evening')
    await trigger(page).tap()
    await expect(panel).not.toHaveAttribute('data-open', 'true')
    await expect(region(page)).toBeVisible()
    await choose(page, morning, true)
    await choose(page, evening, true)
    const scopeToggle = button(region(page), '樣式範圍')
    await scopeToggle.tap()
    const scope = region(page).getByRole('group', { name: '樣式範圍' })
    await scope.getByText('文字排版', { exact: true }).tap()
    await expect(scope.getByRole('checkbox', { name: '文字排版' })).toBeChecked()
    await expect(scopeToggle).toHaveText('樣式範圍2/3')
    const reviewBox = (await button(region(page), '已選元件').boundingBox())!
    const scopeBox = (await scopeToggle.boundingBox())!
    expect(scopeBox.y).toBe(reviewBox.y)
    await scope.getByText('CSS 宣告', { exact: false }).tap()
    const radius = scope.getByRole('checkbox', { name: 'border-radius' })
    await expect(radius).toBeChecked()
    await radius.tap()
    await expect(radius).not.toBeChecked()
    await capture(page, info, 'scope-compact')
    await scopeToggle.tap()
    await expect(scope).toBeHidden()
    const apply = button(region(page), '套用至 2 個元件')
    const cancel = button(region(page), '取消')
    await expect(apply).toBeEnabled()
    const controls = await Promise.all(
      [apply, cancel].map(async (control) => {
        const box = (await control.boundingBox())!
        const hit = await control.evaluate((button) => {
          const r = button.getBoundingClientRect()
          return button.contains(
            button.ownerDocument.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
          )
        })
        expect(box.x).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width).toBeLessThanOrEqual(320)
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
        expect(hit).toBe(true)
        return { label: await control.innerText(), ...box, hit }
      }),
    )
    await capture(page, info, 'compact')
    await info.attach('touch-controls', {
      body: JSON.stringify(controls),
      contentType: 'application/json',
    })
    await cancel.tap()
    await expect(trigger(page)).toBeFocused()
    await expect(panel).toHaveAttribute('data-open', 'true')
    await expect(morning).toHaveCSS('background-color', originalColor)
    await expect(button(page, '存檔')).toBeDisabled()
    await trigger(page).tap()
    await choose(page, morning, true)
    await choose(page, evening, true)
    await scopeToggle.tap()
    await scope.getByText('CSS 宣告', { exact: false }).tap()
    await radius.tap()
    await scopeToggle.tap()
    await apply.tap()
    await expect(region(page)).toBeHidden()
    await expect(panel).toHaveAttribute('data-open', 'true')
    await expect(trigger(page)).toBeFocused()
    for (const target of [morning, evening])
      await expect(target).toHaveCSS('background-color', 'rgb(132, 62, 45)')
    await button(page, '存檔').tap()
    const expected = structuredClone(draft.root)
    const responsive = { color: appearance.color, 'background-color': '#843e2d' }
    for (const target of expected.children!.filter(
      ({ id }) => id === 'morning' || id === 'evening',
    ))
      target.responsiveStyles = { mobile: responsive }
    await expect
      .poll(() =>
        page.evaluate((key) => (JSON.parse(localStorage.getItem(key)!) as SigilDoc).root, key),
      )
      .toEqual(expected)
    expect(requests).toEqual([])
    expect(context.pages()).toHaveLength(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
})
