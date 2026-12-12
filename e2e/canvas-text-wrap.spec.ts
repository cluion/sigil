import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const heading: ComponentNode = {
  id: 'workshop-title',
  type: 'text',
  tagName: 'h2',
  content: 'Workshop tools for print day',
  style: {
    'font-family': 'monospace',
    'font-size': '20px',
    'font-weight': '400',
    'max-width': '244px',
    margin: '8px',
  },
}
const paragraph: ComponentNode = {
  id: 'workshop-link',
  type: 'text',
  tagName: 'p',
  content:
    'Find the course: https://sigil.example/workshops/creativeprintmakingmaterialsreservation',
  style: {
    'font-family': 'monospace',
    'font-size': '18px',
    'max-width': '250px',
    'overflow-wrap': 'normal',
    margin: '8px',
  },
  responsiveStyles: {
    tablet: { 'overflow-wrap': 'anywhere' },
    mobile: { 'overflow-wrap': 'normal', 'white-space': 'nowrap', color: '#315b49' },
  },
}

const button = (host: Page | Locator, name: string) =>
  host.getByRole('button', { name, exact: true })
const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const node = (page: Page, id: string) => canvas(page).locator(`[data-sigil-id="${id}"]`)
const read = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree().children?.[0],
  )
const undo = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
const overflow = (target: Locator) => target.evaluate((item) => item.scrollWidth - item.clientWidth)

async function install(page: Page, sample: ComponentNode) {
  await page.evaluate((node) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children: [node] })
    engine.select(node.id)
  }, sample)
}

test('Studio 以鍵盤試排平衡標題，保留原文與一次復原', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/')
  await install(page, heading)
  const before = await read(page)
  const target = node(page, heading.id)
  const lineWidths = () =>
    target.evaluate((item) => {
      const range = item.ownerDocument.createRange()
      range.selectNodeContents(item)
      return Array.from(range.getClientRects(), (rect) => rect.width)
    })
  const original = await lineWidths()
  expect(original).toHaveLength(2)
  const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
  const edit = button(toolbar, '調整文字換行')
  if (!(await edit.isVisible())) await button(toolbar, '更多元件操作').press('Enter')
  await edit.press('Enter')
  const panel = page.getByRole('group', { name: '調整文字換行', exact: true })
  const balance = button(panel, '平衡各行長度')
  await expect(button(panel, '自動分行')).toBeFocused()
  await balance.press('Enter')
  await expect(target).toHaveCSS('text-wrap-style', 'balance')
  await expect.poll(async () => (await lineWidths()).at(-1)!).toBeGreaterThan(original[1]!)
  await expect(panel.getByRole('status').filter({ hasText: /約 2 行 · 末行 \d+ px/ })).toBeVisible()
  expect(await read(page)).toEqual(before)

  await button(panel, '查看原換行').press('Enter')
  await expect.poll(lineWidths).toEqual(original)
  await button(panel, '回到試排').press('Enter')
  await button(panel, '套用文字換行').press('Enter')
  await expect(panel).toBeHidden()
  expect(await read(page)).toEqual({
    ...before,
    style: { ...before?.style, 'text-wrap-style': 'balance' },
  })
  await undo(page)
  expect(await read(page)).toEqual(before)
  await expect.poll(lineWidths).toEqual(original)
  expect(errors).toEqual([])
})

test.describe('SDK 320 px 觸控', () => {
  test.use({ viewport: { width: 320, height: 650 }, hasTouch: true })

  test('直接試排長網址與空白規則，支援繼承、取消及主機限制', async ({ page, browser }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&limited-text-wrap')
    await button(page, 'Mobile').tap()
    await install(page, paragraph)
    const target = node(page, paragraph.id)
    const before = await read(page)
    const baseline = await overflow(target)
    expect(baseline).toBeGreaterThan(100)
    async function open() {
      await button(page, 'Search commands').tap()
      const commands = page.getByRole('dialog', { name: 'Command palette' })
      await commands.getByRole('combobox').fill('Adjust text wrapping')
      await commands.getByRole('option', { name: 'Adjust text wrapping', exact: true }).tap()
    }
    const panel = page.getByRole('group', { name: 'Adjust text wrapping', exact: true })
    const scope = panel.getByRole('combobox', { name: 'Wrapping property' })
    const apply = button(panel, 'Apply text wrapping')
    const detail = panel.getByRole('status').filter({ hasText: /About \d+ lines?/ })
    await open()
    await expect(detail).toContainText('beyond the text area')
    await scope.selectOption('overflow-wrap')
    await button(panel, 'Wrap long words').tap()
    await expect(detail).toContainText('Wrapping is off.')
    await expect.poll(() => overflow(target)).toBe(baseline)
    await scope.selectOption('white-space')
    await button(panel, 'Preserve spaces and breaks').tap()
    await expect(panel.getByText('This site cannot save this wrapping mode.')).toBeVisible()
    await expect(apply).toBeDisabled()
    await expect(target).toHaveCSS('white-space', 'nowrap')
    await button(panel, 'Wrap normally').tap()
    await expect.poll(() => overflow(target)).toBe(0)
    await expect(detail).toContainText(/About [2-9] lines · Last line \d+ px/)
    expect(await read(page)).toEqual(before)
    await scope.selectOption('overflow-wrap')
    await expect(button(panel, 'Wrap long words')).toHaveAttribute('aria-pressed', 'true')
    await button(panel, 'View original').tap()
    await expect.poll(() => overflow(target)).toBe(baseline)
    await expect(apply).toBeDisabled()
    await button(panel, 'Back to preview').tap()
    await expect.poll(() => overflow(target)).toBe(0)
    await expect(target).toBeInViewport({ ratio: 0.98 })
    await expect(apply).toBeInViewport({ ratio: 0.98 })
    await expect(detail).toBeInViewport({ ratio: 0.98 })
    await expect(button(panel, 'Preview inherited value')).toBeInViewport({ ratio: 0.98 })
    const bounds = (await target.boundingBox())!
    expect(bounds.y + bounds.height).toBeLessThanOrEqual((await panel.boundingBox())!.y)
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('text-wrap-320.png'), animations: 'disabled' })
    await apply.tap()
    await expect(panel).toBeHidden()
    expect(await read(page)).toEqual({
      ...before,
      responsiveStyles: {
        ...before?.responsiveStyles,
        mobile: { 'overflow-wrap': 'anywhere', 'white-space': 'normal', color: '#315b49' },
      },
    })
    const html = await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML('static'),
    )
    const reader = await browser.newPage({
      javaScriptEnabled: false,
      viewport: { width: 375, height: 650 },
    })
    try {
      await reader.setContent(html)
      const publishedText = reader.getByText(paragraph.content!, { exact: true })
      await expect(publishedText).toHaveCSS('overflow-wrap', 'anywhere')
      await expect(publishedText).toHaveCSS('white-space', 'normal')
      await expect.poll(() => overflow(publishedText)).toBe(0)
      await reader.setViewportSize({ width: 1024, height: 650 })
      await expect(publishedText).toHaveCSS('overflow-wrap', 'normal')
    } finally {
      await reader.close()
    }
    await undo(page)
    expect(await read(page)).toEqual(before)
    await expect.poll(() => overflow(target)).toBe(baseline)

    await open()
    await scope.selectOption('white-space')
    await button(panel, 'Wrap normally').tap()
    await scope.selectOption('overflow-wrap')
    await button(panel, 'Preview inherited value').tap()
    await expect.poll(() => overflow(target)).toBe(0)
    expect(await read(page)).toEqual(before)
    await button(panel, 'Cancel').tap()
    await expect.poll(() => overflow(target)).toBe(baseline)
    expect(await read(page)).toEqual(before)

    await open()
    await scope.selectOption('white-space')
    await button(panel, 'Wrap normally').tap()
    await scope.selectOption('overflow-wrap')
    await button(panel, 'Preview inherited value').tap()
    await apply.tap()
    await expect(panel).toBeHidden()
    await expect.poll(() => overflow(target)).toBe(0)
    expect((await read(page))?.responsiveStyles?.mobile).toEqual({
      'white-space': 'normal',
      color: '#315b49',
    })
    await undo(page)
    expect(await read(page)).toEqual(before)
    expect(errors).toEqual([])
  })
})
