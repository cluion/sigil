import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const divider = (page: Page, name: string) => page.getByRole('separator', { name, exact: true })
const panelWidth = (panel: Locator) => panel.evaluate((el) => (el as HTMLElement).offsetWidth)

async function dragStart(page: Page, handle: Locator) {
  const bounds = (await handle.boundingBox())!
  const x = bounds.x + bounds.width / 2
  const y = bounds.y + bounds.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  return (delta: number) => page.mouse.move(x + delta, y, { steps: 5 })
}

test('Studio 各自調整兩側面板，在專注、預覽與窄版返回後沿用寬度', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const sidebar = page.locator('.sigil-sidebar')
  const settings = page.locator('.sigil-inspector-wrap')
  const left = divider(page, '調整左側面板寬度')
  const right = divider(page, '調整元件設定寬度')
  const canvas = page.locator('.sigil-canvas-wrap')
  const save = button(page, '存檔')
  await expect(left).toBeVisible()
  await expect(right).toBeVisible()
  const before = await Promise.all([panelWidth(sidebar), panelWidth(settings), panelWidth(canvas)])
  await expect(left).toHaveAttribute('aria-controls', (await sidebar.getAttribute('id'))!)
  await expect(right).toHaveAttribute('aria-controls', (await settings.getAttribute('id'))!)
  await left.press('Shift+ArrowRight')
  await expect.poll(() => panelWidth(sidebar)).toBe(before[0]! + 48)
  await right.press('Shift+ArrowLeft')
  await expect.poll(() => panelWidth(settings)).toBe(before[1]! + 48)
  await expect.poll(() => panelWidth(canvas)).toBe(before[2]! - 96)
  const chosen = [before[0]! + 48, before[1]! + 48]
  await expect(save).toBeDisabled()

  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('studio-resized-panels.png') })
  await button(page, '專注畫布').press('Enter')
  await expect(left).toBeHidden()
  await expect(right).toBeHidden()
  await button(page, '顯示編輯面板').press('Enter')
  await expect(left).toHaveAttribute('aria-valuenow', String(chosen[0]))
  await button(page, '預覽').press('Enter')
  await expect(right).toBeHidden()
  await button(page, '編輯').press('Enter')
  await expect(right).toHaveAttribute('aria-valuenow', String(chosen[1]))

  await right.focus()
  await page.setViewportSize({ width: 760, height: 800 })
  await expect(left).toBeHidden()
  await expect(right).toBeHidden()
  await expect(button(page, '圖層／設定')).toBeFocused()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(left).toHaveAttribute('aria-valuenow', String(chosen[0]))
  await expect(right).toHaveAttribute('aria-valuenow', String(chosen[1]))
  await left.press('Enter')
  await expect.poll(() => panelWidth(sidebar)).toBe(before[0])
  await right.dblclick()
  await expect.poll(() => panelWidth(settings)).toBe(before[1])
  await expect(save).toBeDisabled()
  expect(errors).toEqual([])
})

test('SDK drags, cancels and restores panel widths across nested host sizes', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 840 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks')
  const blocks = page.locator('.sigil-sdk-blocks')
  const settings = page.locator('.sigil-sdk-settings')
  const canvas = page.locator('.sigil-sdk-canvas-column')
  const left = divider(page, 'Resize block library')
  const right = divider(page, 'Resize component settings')
  const snapshot = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
  await expect(left).toBeVisible()
  await expect(right).toBeVisible()
  const before = await snapshot()
  const originalLeft = await panelWidth(blocks)
  const moveLeft = await dragStart(page, left)
  await moveLeft(105)
  await expect.poll(() => panelWidth(blocks)).toBe(originalLeft + 105)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect.poll(() => panelWidth(blocks)).toBe(originalLeft)

  const expandLeft = await dragStart(page, left)
  await expandLeft(126)
  await page.mouse.up()
  const expanded = originalLeft + 126
  await expect.poll(() => panelWidth(blocks)).toBe(expanded)
  await right.press('End')
  const expandedRight = await panelWidth(settings)
  expect(expandedRight).toBeGreaterThan(260)
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('sdk-resized-panels.png') })

  const host = page.locator('main')
  await host.evaluate((el) => (el.style.width = '820px'))
  await expect.poll(() => panelWidth(canvas)).toBeGreaterThanOrEqual(280)
  await expect.poll(() => panelWidth(blocks)).toBeLessThan(expanded)
  await expect(right).toBeVisible()
  await host.evaluate((el) => (el.style.width = '680px'))
  await expect(left).toBeHidden()
  await expect(right).toBeHidden()
  await host.evaluate((el) => el.style.removeProperty('width'))
  await expect.poll(() => panelWidth(blocks)).toBe(expanded)
  await expect.poll(() => panelWidth(settings)).toBe(expandedRight)
  await expect(right).toHaveAttribute('aria-valuenow', String(expandedRight))
  expect(await snapshot()).toEqual(before)
  expect(errors).toEqual([])
})
