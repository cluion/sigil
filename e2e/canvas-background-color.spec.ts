import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })
const target = (page: Page) =>
  page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="fill-card"]')
const gradient = 'linear-gradient(120deg, transparent, rgba(244, 190, 127, 0.4))'
const fillCard: ComponentNode = {
  id: 'fill-card',
  type: 'section',
  tagName: 'article',
  name: '報名卡',
  style: {
    'background-color': '#fff',
    background: '#f4e7d6 ' + gradient,
    padding: '16px',
  },
  responsiveStyles: {
    tablet: { 'background-color': '#dce9e4' },
    mobile: { 'background-color': '#e2daef', 'border-radius': '12px' },
  },
  children: [{ id: 'fill-title', type: 'text', tagName: 'h2', content: '週末版畫工作坊' }],
}
const sibling: ComponentNode = {
  id: 'palette-source',
  type: 'text',
  tagName: 'p',
  content: '週日場次開放報名',
  style: { 'background-color': '#a6decd' },
}
const desktopColor = 'rgb(244, 231, 214)'
const mobileColor = 'rgb(226, 218, 239)'
const tabletColor = 'rgb(220, 233, 228)'

async function capture(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach(name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

test('Studio 在畫布試套色票並比較、取消及復原，保留背景簡寫的漸層', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const doc: SigilDoc = {
    version: 1,
    meta: { title: '週末版畫工作坊' },
    root: { id: 'fill-page', type: 'section', children: [fillCard, sibling] },
  }
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    doc,
  )
  await page.goto('/activity/')
  const card = target(page)
  await expect(card).toHaveCSS('background-color', desktopColor)
  const originalImage = await card.evaluate((el) => getComputedStyle(el).backgroundImage)
  const row = page.getByRole('treeitem', { name: '報名卡', exact: true })
  const name = '調整背景顏色'
  const panel = page.getByRole('group', { name, exact: true })
  const color = panel.getByRole('textbox', { name: '背景顏色', exact: true })
  const apply = button(panel, '套用背景顏色')
  await row.press('Shift+F10')
  await page.getByRole('menuitem', { name, exact: true }).press('Enter')
  await expect(color).toBeFocused()
  await color.fill('rgb(30, 99,')
  await expect(color).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()
  await expect(card).toHaveCSS('background-color', desktopColor)

  await button(panel, '頁面色票').press('Enter')
  const palette = panel.getByRole('group', { name: '頁面色票', exact: true })
  await button(palette, '#a6decd').press('Enter')
  await expect(card).toHaveCSS('background-color', 'rgb(166, 222, 205)')
  await expect(card).toHaveCSS('background-image', originalImage)
  await expect(button(page, '存檔')).toBeDisabled()
  await button(panel, '查看原底色').press('Enter')
  await expect(card).toHaveCSS('background-color', desktopColor)
  await button(panel, '返回預覽').press('Enter')
  await expect(card).toHaveCSS('background-color', 'rgb(166, 222, 205)')
  await capture(page, info, 'background-color-desktop')

  await button(panel, '漸層').press('Enter')
  const switcher = panel.getByRole('group', { name: '切換外觀工具', exact: true })
  await button(switcher, '放棄並切換').press('Enter')
  const gradientPanel = page.getByRole('group', { name: '調整漸層', exact: true })
  await expect(gradientPanel).toBeVisible()
  await expect(card).toHaveCSS('background-color', desktopColor)
  await button(gradientPanel, '底色').press('Enter')
  await color.fill('rgba(36, 105, 92, 0.55)')
  await expect(card).toHaveCSS('background-color', 'rgba(36, 105, 92, 0.55)')
  await color.press('Escape')
  await expect(row).toBeFocused()
  await expect(card).toHaveCSS('background-color', desktopColor)
  await expect(button(page, '復原')).toBeDisabled()

  const actions = page.getByRole('toolbar', { name: '元件操作', exact: true })
  const openColor = button(actions, name)
  if (!(await openColor.isVisible())) await button(actions, '更多元件操作').press('Enter')
  await openColor.press('Enter')
  await color.fill('rgba(36, 105, 92, 0.55)')
  await apply.press('Enter')
  await expect(panel).toBeHidden()
  await expect(card).toHaveCSS('background-color', 'rgba(36, 105, 92, 0.55)')
  await expect(card).toHaveCSS('background-image', originalImage)
  await button(page, '匯出').press('Enter')
  const exported = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
  await expect(exported.locator('textarea')).toHaveValue(
    /background-color:\s*rgba\(36, 105, 92, 0\.55\)/,
  )
  await page.keyboard.press('Escape')
  await button(page, '復原').press('Enter')
  await expect(card).toHaveCSS('background-color', desktopColor)
  await expect(card).toHaveCSS('background-image', originalImage)
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('釘選並命名畫布試色，可在另一份草稿使用色票', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const name = '報名成功頁'
  const color = 'rgba(36, 105, 92, 0.55)'
  const label = '品牌主色'
  const namedColor = `${label} · ${color}`
  const original: SigilDoc = {
    version: 1,
    root: { id: 'fill-page', type: 'section', children: [fillCard] },
  }
  const next: SigilDoc = {
    version: 1,
    root: {
      id: 'next-page',
      type: 'section',
      children: [{ id: 'thanks', type: 'text', tagName: 'h1', content: '報名成功' }],
    },
  }
  await page.addInitScript(
    ({ original, next, name }) => {
      localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(original))
      localStorage.setItem('sigil-demo-activity-page-v1:' + name, JSON.stringify(next))
    },
    { original, next, name },
  )
  await page.goto('/activity/')
  const card = target(page)
  await page.getByRole('treeitem', { name: '報名卡', exact: true }).press('Shift+F10')
  const command = '調整背景顏色'
  await page.getByRole('menuitem', { name: command, exact: true }).press('Enter')
  const background = page.getByRole('group', { name: command, exact: true })
  await background.getByRole('textbox', { name: '背景顏色', exact: true }).fill(color)
  await button(background, '頁面色票').press('Enter')
  const pinGroup = (scope: Locator) => scope.getByRole('group', { name: '已釘選色彩', exact: true })
  const backgroundPins = pinGroup(background)
  await button(backgroundPins, '釘選目前色彩').press('Enter')
  await expect(button(backgroundPins, color)).toBeFocused()
  await expect(backgroundPins.getByRole('status')).toContainText('已釘選')
  await expect(card).toHaveCSS('background-color', color)
  await button(backgroundPins, '命名色票 ' + color).press('Enter')
  const colorName = backgroundPins.getByRole('textbox', { name: `${color} 的色票名稱` })
  await expect(colorName).toBeFocused()
  await colorName.fill(label)
  await colorName.press('Enter')
  await expect(button(backgroundPins, '命名色票 ' + namedColor)).toBeFocused()
  await expect(button(backgroundPins, namedColor)).toBeVisible()
  await expect(card).toHaveCSS('background-color', color)
  await capture(page, info, 'pinned-colors-on-canvas')
  await button(background, '取消').press('Enter')
  await expect(card).toHaveCSS('background-color', desktopColor)
  await expect(button(page, '存檔')).toBeDisabled()

  const cardRow = page.getByRole('treeitem', { name: '報名卡', exact: true })
  await cardRow.press('Shift+F10')
  await page.getByRole('menuitem', { name: '調整邊框', exact: true }).press('Enter')
  const border = page.getByRole('group', { name: '調整邊框', exact: true })
  await button(border, '頁面色票').press('Enter')
  await button(pinGroup(border), namedColor).press('Enter')
  await expect(card).toHaveCSS('border-top-color', color)
  await button(border, '取消').press('Enter')
  await expect(button(page, '存檔')).toBeDisabled()

  await page.locator('.host-options > summary').press('Enter')
  await page.getByRole('link', { name, exact: true }).press('Enter')
  await expect(page.locator('#workspace-title')).toHaveText(name)
  await page.getByRole('treeitem', { name: '報名成功', exact: true }).press('Enter')
  const inspector = page.locator('.sigil-inspector')
  await inspector.getByRole('tab', { name: '樣式', exact: true }).press('Enter')
  const typography = button(inspector, '文字')
  if ((await typography.getAttribute('aria-expanded')) === 'false') await typography.press('Enter')
  const textField = inspector.locator('[data-color-property="color"]')
  const toggle = button(textField, '頁面色票')
  await toggle.press('Enter')
  const swatches = pinGroup(textField)
  await button(swatches, namedColor).press('Enter')
  const title = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { name: '報名成功' })
  await expect(title).toHaveCSS('color', color)
  await expect(toggle).toBeFocused()
  await button(page, '復原').press('Enter')
  await expect(title).not.toHaveCSS('color', color)
  await expect(button(page, '存檔')).toBeDisabled()
  await toggle.press('Enter')
  await button(swatches, '命名色票 ' + namedColor).press('Enter')
  const savedName = swatches.getByRole('textbox', { name: `${color} 的色票名稱` })
  await expect(savedName).toHaveValue(label)
  await savedName.fill('')
  await savedName.press('Enter')
  await button(swatches, '取消釘選 ' + color).press('Enter')
  await expect(button(swatches, color)).toHaveCount(0)
  await expect(swatches.getByRole('status')).toContainText('已取消釘選')
  expect(errors).toEqual([])
})

test.describe('320px background controls', () => {
  test.use({ viewport: { width: 320, height: 780 }, hasTouch: true })

  test('SDK lets touch users preview and clear just the mobile background color override', async ({
    page,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&plain-colors')
    await page.evaluate((card) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, { children: [card] })
      engine.select(card.id)
    }, fillCard)
    await button(page, 'Mobile').tap()
    const card = target(page)
    await expect(card).toHaveCSS('background-color', mobileColor)
    const originalImage = await card.evaluate((el) => getComputedStyle(el).backgroundImage)
    const name = 'Adjust background color'
    await button(page, 'Search commands').tap()
    const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
    await palette.getByRole('combobox').fill(name)
    await palette.getByRole('option', { name, exact: true }).tap()
    const panel = page.getByRole('group', { name, exact: true })
    const apply = button(panel, 'Apply background color')
    const chromeSurface = await page
      .locator('.sigil-sdk-footer')
      .evaluate((el) => getComputedStyle(el).backgroundColor)
    await expect(panel).toHaveCSS('background-color', chromeSurface)
    const color = panel.getByRole('textbox', { name: 'Background color', exact: true })
    await expect(color).toBeFocused()
    await color.fill('var(--accent, red)')
    await expect(panel.getByRole('status')).toHaveText('This background color cannot be saved.')
    await expect(apply).toBeDisabled()
    await expect(card).toHaveCSS('background-color', mobileColor)
    await button(panel, 'Transparent').tap()
    await expect(card).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await expect(card).toHaveCSS('background-image', originalImage)
    await button(panel, 'Page colors').tap()
    const pins = panel.getByRole('group', { name: 'Pinned colors', exact: true })
    const pin = button(pins, 'Pin current color')
    const pinArea = (await pin.boundingBox())!
    expect(Math.min(pinArea.width, pinArea.height)).toBeGreaterThanOrEqual(44)
    await pin.tap()
    const transparent = button(pins, 'transparent')
    await expect(transparent).toBeVisible()
    const rename = button(pins, 'Name swatch transparent')
    const nameEditor = pins.getByRole('textbox', { name: 'Swatch name for transparent' })
    await rename.tap()
    await expect(nameEditor).toBeFocused()
    await nameEditor.fill('Unfinished name')
    await nameEditor.press('Escape')
    await expect(nameEditor).toBeHidden()
    await expect(rename).toBeFocused()
    await rename.tap()
    await expect(nameEditor).toHaveValue('')
    await nameEditor.fill('Transparent overlay')
    await button(pins, 'Save name').tap()
    const named = button(pins, 'Transparent overlay · transparent')
    await expect(named).toBeVisible()
    expect((await named.boundingBox())!.height).toBeLessThanOrEqual(72)
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('named-color-swatches-320.png') })
    await named.tap()
    await expect(pins).toBeHidden()
    await button(panel, 'Preview inherited color').tap()
    await expect(card).toHaveCSS('background-color', tabletColor)
    await expect(card).toHaveCSS('background-image', originalImage)
    await expect(card).toHaveCSS('border-radius', '12px')
    const bounds = (await apply.boundingBox())!
    expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
    await expect(apply).toBeInViewport({ ratio: 0.99 })
    await capture(page, info, 'background-color-320')
    await apply.tap()
    await expect(panel).toBeHidden()
    await expect(card).toHaveCSS('background-color', tabletColor)
    const result = await page.evaluate(async () => {
      const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
      const changed = editor.engine.getTree().children?.[0]?.responsiveStyles
      await editor.runCommand('undo')
      return changed
    })
    expect(result).toEqual({
      tablet: { 'background-color': '#dce9e4' },
      mobile: { 'border-radius': '12px' },
    })
    await expect(card).toHaveCSS('background-color', mobileColor)
    await expect(card).toHaveCSS('background-image', originalImage)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
})
