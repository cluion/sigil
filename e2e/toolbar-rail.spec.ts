import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

const button = (bar: Locator, name: string) => bar.getByRole('button', { name, exact: true })
const select = (page: Page, id: string) =>
  page.evaluate(
    (id) => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select(id),
    id,
  )

// A clipped button can still have a box. Check the controls a pointer can actually reach.
function visibleRow(commands: Locator) {
  return commands.evaluate((group) => {
    const area = group.getBoundingClientRect()
    return [...group.querySelectorAll('button')].flatMap((item) => {
      const rect = item.getBoundingClientRect()
      if (!rect.width || rect.top < area.top - 1 || rect.bottom > area.bottom + 1) return []
      const hit = item.ownerDocument.elementFromPoint(
        rect.x + rect.width / 2,
        rect.y + rect.height / 2,
      )
      return hit && item.contains(hit) ? [item.getAttribute('aria-label')] : []
    })
  })
}

test('桌面 Studio 的固定操作、逐列瀏覽和完整格狀檢視使用同一組工具', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  await page.getByRole('treeitem', { name: '活動資訊', exact: true }).press('Enter')
  const bar = page.getByRole('toolbar', { name: '元件操作', exact: true })
  const commands = bar.locator('.sigil-selection-commands')
  const next = button(bar, '下一列操作')
  const prev = button(bar, '上一列操作')
  const expand = button(bar, '展開全部元件操作')
  await expect(next).toBeEnabled()
  await expect(prev).toBeDisabled()
  await expect.poll(() => visibleRow(commands)).toContain('調整內距')
  const first = await visibleRow(commands)
  expect(first.slice(0, 4)).toEqual(['調整內距', '調整外距', '調整背景顏色', '調整圓角'])
  const height = (await bar.boundingBox())!.height
  expect(height).toBeLessThanOrEqual(82)
  if (info.project.name === 'chromium') {
    await page.screenshot({ path: info.outputPath('studio-actions.png'), animations: 'disabled' })
    await bar.screenshot({ path: info.outputPath('studio-toolbar.png') })
  }
  const available = await commands
    .locator('button:visible')
    .evaluateAll((buttons) => buttons.map((item) => item.getAttribute('aria-label')))
  const seen = [...first]
  for (let i = first.length; i < available.length; i += first.length) {
    await next.click()
    await expect.poll(() => visibleRow(commands)).toEqual(available.slice(i, i + first.length))
    seen.push(...(await visibleRow(commands)))
  }
  expect(seen).toEqual(available)
  await expect(next).toBeDisabled()
  await prev.click()
  await expect(next).toBeEnabled()
  expect((await bar.boundingBox())!.height).toBe(height)

  await expand.click()
  const collapse = button(bar, '收合元件操作')
  await expect(collapse).toHaveAttribute('aria-expanded', 'true')
  expect((await visibleRow(commands)).length).toBeGreaterThan(first.length)
  const opacity = button(bar, '調整不透明度')
  const filters = bar.getByRole('group', { name: '操作類型' })
  const controlsTop = (await filters.boundingBox())!.y
  await button(filters, '內容').click()
  await expect(button(bar, '在此新增區塊')).toBeInViewport({ ratio: 1 })
  expect((await filters.boundingBox())!.y).toBeCloseTo(controlsTop)
  await button(filters, '版面').click()
  await expect(opacity).toBeHidden()
  await expect(button(bar, '調整內距')).toBeInViewport({ ratio: 1 })
  const appearance = button(filters, '外觀')
  await appearance.press('Enter')
  await expect(appearance).toHaveAttribute('aria-pressed', 'true')
  await expect(button(bar, '調整內距')).toBeHidden()
  await appearance.press('ArrowDown')
  await expect(button(bar, '調整背景顏色')).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(appearance).toBeFocused()
  await opacity.click()
  const form = page.getByRole('group', { name: '調整不透明度', exact: true })
  await form.getByRole('spinbutton').fill('62')
  const card = page.frameLocator('.sigil-canvas-iframe').locator('#event-info')
  await expect(card).toHaveCSS('opacity', '0.62')
  await button(form, '取消').press('Enter')
  await expect(card).toHaveCSS('opacity', '1')
  await expect(opacity).toBeFocused()
  await expect(opacity).toBeInViewport({ ratio: 1 })
  await expect(appearance).toHaveAttribute('aria-pressed', 'true')
  await opacity.press('Escape')
  await expect(expand).toBeFocused()
  await button(bar, '固定元件操作').press('Enter')
  const pins = page.getByRole('dialog', { name: '固定元件操作', exact: true })
  await pins.getByRole('searchbox').fill('不透明度')
  await button(pins, '調整不透明度').press('Enter')
  await button(pins, '完成').press('Enter')
  await expect.poll(async () => (await visibleRow(commands))[0]).toBe('調整不透明度')
  await expand.press('Enter')
  await expect(opacity).toBeFocused()
  await expect(collapse).toBeVisible()
  await expect(button(filters, '全部')).toHaveAttribute('aria-pressed', 'true')
  if (info.project.name === 'chromium')
    await page.screenshot({
      path: info.outputPath('studio-action-grid.png'),
      animations: 'disabled',
    })
  await page.getByRole('treeitem', { name: '主視覺', exact: true }).press('Enter')
  await expect(expand).toHaveAttribute('aria-expanded', 'false')
  await expect(prev).toBeDisabled()
  await expect.poll(async () => (await visibleRow(commands))[0]).toBe('調整不透明度')
  expect(errors).toEqual([])
})

test('scrolling the desktop action row leaves the canvas in place', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/activity/')
  await page.getByRole('treeitem', { name: '活動資訊', exact: true }).press('Enter')
  const bar = page.getByRole('toolbar', { name: '元件操作', exact: true })
  const group = bar.locator('.sigil-selection-commands')
  const card = page.frameLocator('.sigil-canvas-iframe').locator('#event-info')
  const previous = button(bar, '上一列操作')
  await expect(previous).toBeDisabled()
  await group.hover()
  const original = await card.boundingBox()
  await page.mouse.wheel(0, 110)
  await expect(previous).toBeEnabled()
  await expect.poll(async () => (await visibleRow(group)).length).toBeGreaterThan(0)
  await expect.poll(() => visibleRow(group)).not.toContain('調整內距')
  expect(await card.boundingBox()).toEqual(original)
  await page.mouse.wheel(0, -520)
  await expect(previous).toBeDisabled()
  await expect.poll(() => visibleRow(group)).toContain('調整內距')
  expect(errors).toEqual([])
})

test.describe('Tablet toolbar', () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true })
  test('keeps row navigation and filters reachable by touch', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
    await expect(
      page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]'),
    ).toBeVisible()
    await select(page, 'reserve-0')
    const bar = page.getByRole('toolbar', { name: 'Component actions', exact: true })
    const next = button(bar, 'Next row of actions')
    const expand = button(bar, 'Expand all component actions')
    const first = button(bar, 'Adjust font size')
    await expect(first).toBeInViewport({ ratio: 1 })
    for (const item of [first, next, expand]) {
      const box = (await item.boundingBox())!
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    }
    await next.tap()
    await expect(first).not.toBeInViewport()
    await expand.tap()
    const filters = bar.getByRole('group', { name: 'Action category' })
    await button(filters, 'Appearance').tap()
    await expect(first).toBeInViewport({ ratio: 1 })
    for (const item of await filters.getByRole('button').all()) {
      const box = (await item.boundingBox())!
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    }
    expect(await bar.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    if (info.project.name === 'chromium')
      await bar.screenshot({ path: info.outputPath('tablet-appearance.png') })
    await button(bar, 'Collapse component actions').tap()
    await expect(expand).toBeVisible()
    expect(errors).toEqual([])
  })
})

test('SDK keeps the focused command visible across keyboard paging, resizing and selection changes', async ({
  page,
}, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
  await expect(
    page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]'),
  ).toBeVisible()
  await select(page, 'heading')
  const bar = page.getByRole('toolbar', { name: 'Component actions', exact: true })
  const commands = bar.locator('.sigil-selection-commands')
  const size = button(bar, 'Adjust font size')
  const previous = button(bar, 'Previous row of actions')
  await expect(size).toBeInViewport({ ratio: 1 })
  const first = await visibleRow(commands)
  expect(first.slice(0, 3)).toEqual([
    'Adjust font size',
    'Adjust text color',
    'Adjust text alignment',
  ])
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('sdk-text-tools.png'), animations: 'disabled' })
  await size.press('PageDown')
  const focused = commands.locator('button:focus')
  await expect(focused).toBeInViewport({ ratio: 1 })
  const second = await focused.getAttribute('aria-label')
  expect(first).not.toContain(second)
  await expect(previous).toBeEnabled()
  await page.keyboard.press('ArrowUp')
  await expect(size).toBeFocused()
  await expect(previous).toBeDisabled()
  await page.keyboard.press('ArrowDown')
  await expect(focused).toHaveAccessibleName(second!)
  await page.setViewportSize({ width: 1140, height: 780 })
  await expect.poll(async () => (await visibleRow(commands)).length).toBeLessThan(first.length)
  await expect(focused).toHaveAccessibleName(second!)
  await expect(focused).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('PageUp')
  await expect(previous).toBeDisabled()
  await button(bar, 'Expand all component actions').press('Enter')
  await expect(focused).toBeInViewport({ ratio: 1 })
  await button(bar, 'Layers').click()
  await expect(size).toBeHidden()
  await button(bar, 'Search component actions').click()
  const search = page
    .getByRole('dialog', { name: 'Search component actions' })
    .getByRole('combobox')
  await search.fill('font size')
  await search.press('Enter')
  const form = page.getByRole('group', { name: 'Adjust font size', exact: true })
  await button(form, 'Cancel').press('Enter')
  await expect(size).toBeFocused()
  await expect(size).toBeInViewport({ ratio: 1 })
  await expect(button(bar, 'All')).toHaveAttribute('aria-pressed', 'true')
  await size.press('Escape')
  await expect(button(bar, 'Expand all component actions')).toBeFocused()
  await button(bar, 'Next row of actions').click()
  await select(page, 'reserve-0')
  await expect(previous).toBeDisabled()
  await expect(size).toBeInViewport({ ratio: 1 })
  await expect(button(bar, 'Edit link')).toBeInViewport({ ratio: 1 })

  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'photo',
          name: 'Photo',
          type: 'image',
          attributes: {
            src: 'https://placehold.co/320x180',
            alt: 'Paper collage',
          },
          style: { width: '180px', height: '120px', 'object-fit': 'cover' },
        },
      ],
    })
    engine.select('photo')
  })
  await expect.poll(() => visibleRow(commands)).toContain('Adjust image framing')
  expect((await visibleRow(commands)).slice(0, 3)).toEqual([
    'Adjust image framing',
    'Resize image',
    'Edit image description',
  ])
  await expect(button(bar, 'Replace image')).toBeInViewport({ ratio: 1 })
  await button(bar, 'Next row of actions').press('Enter')
  await page.setViewportSize({ width: 320, height: 740 })
  await expect(previous).toBeHidden()
  await expect(button(bar, 'More component actions')).toBeFocused()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(previous).toBeDisabled()
  await expect.poll(() => visibleRow(commands)).toContain('Adjust image framing')
  expect(errors).toEqual([])
})
