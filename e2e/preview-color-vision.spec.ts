import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const samplePage: ComponentNode[] = [
  {
    id: 'red-sample',
    type: 'section',
    style: { 'background-color': '#ff0000', 'min-height': '100px' },
    children: [{ id: 'unavailable', type: 'text', tagName: 'p', content: 'Sold out' }],
  },
  {
    id: 'green-sample',
    type: 'section',
    style: { 'background-color': '#00ff00', 'min-height': '100px' },
    children: [{ id: 'available', type: 'text', tagName: 'p', content: 'Available' }],
  },
  {
    id: 'details',
    type: 'section',
    tagName: 'details',
    children: [
      { id: 'summary', type: 'text', tagName: 'summary', content: 'More details' },
      { id: 'details-text', type: 'text', tagName: 'p', content: 'Doors open at 10.' },
    ],
  },
]

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const frame = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const redSample = (page: Page) => frame(page).locator('[data-sigil-id="red-sample"]')

async function seed(page: Page) {
  await page.evaluate((children) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children })
  }, samplePage)
}

function exportState(page: Page) {
  return page.evaluate(() => {
    const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
    return { document: editor.toJSON(), html: editor.toHTML() }
  })
}

async function renderedPixel(page: Page, sample: Locator) {
  const area = (await sample.boundingBox())!
  const screenshot = await page.screenshot({
    clip: {
      x: Math.round(area.x + area.width / 2),
      y: Math.round(area.y + 72),
      width: 1,
      height: 1,
    },
    scale: 'css',
  })
  return page.evaluate(async (png) => {
    const bytes = Uint8Array.from(atob(png), (character) => character.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d')!
    context.drawImage(bitmap, 0, 0)
    bitmap.close()
    return Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3)
  }, screenshot.toString('base64'))
}

async function expectColor(page: Page, expected: [number, number, number]) {
  await expect
    .poll(async () => {
      const actual = await renderedPixel(page, redSample(page))
      return Math.max(...expected.map((channel, index) => Math.abs(channel - actual[index]!)))
    })
    .toBeLessThanOrEqual(8)
}

test('Studio 色覺模擬會改變實際像素，Esc 復原試看且匯出內容不變', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1360, height: 860 })
  await page.goto('/')
  await seed(page)
  const exported = await exportState(page)
  await expect(button(page, '色覺模擬')).toBeHidden()
  await button(page, '預覽').press('Enter')
  await expectColor(page, [255, 0, 0])

  const menu = page.getByRole('menu', { name: '色覺模擬', exact: true })
  const option = (name: string) => menu.getByRole('menuitem', { name, exact: true })
  await button(page, '色覺模擬').press('Enter')
  await expect(option('原始色彩')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(option('紅色盲')).toBeFocused()
  await expectColor(page, [109, 95, 0])
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(button(page, '色覺模擬')).toBeFocused()
  await expectColor(page, [255, 0, 0])

  let selected = '色覺模擬'
  for (const [mode, color] of [
    ['綠色盲', [163, 144, 0]],
    ['藍色盲', [255, 0, 15]],
    ['灰階', [54, 54, 54]],
  ] as const) {
    await button(page, selected).press('Enter')
    await option(mode).click()
    selected = `色覺模擬 · ${mode}`
    await expect(button(page, selected)).toBeFocused()
    await expectColor(page, [...color])
  }
  expect(await exportState(page)).toEqual(exported)

  await button(page, '編輯').press('Enter')
  await expect(button(page, '色覺模擬')).toBeHidden()
  await expectColor(page, [255, 0, 0])
  await button(page, '預覽').press('Enter')
  await expect(button(page, '色覺模擬')).toBeVisible()
  expect(errors).toEqual([])
})

test.describe('SDK 320 px 觸控', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

  test('色覺模式保留到切換裝置，畫布仍可互動並切回原始色彩', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
    await seed(page)
    await button(page, 'Preview').tap()
    const name = 'Color vision simulation'
    const menu = page.getByRole('menu', { name, exact: true })
    const trigger = button(page, name)
    await expect(trigger).toBeInViewport({ ratio: 1 })
    const before = await page.locator('.sigil-canvas-iframe').boundingBox()
    await trigger.tap()
    const option = menu.getByRole('menuitem', { name: 'Deuteranopia' })
    await expect(option).toBeInViewport({ ratio: 1 })
    expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await option.tap()
    const selected = button(page, `${name} · Deuteranopia`)
    await expect(selected).toBeInViewport({ ratio: 1 })
    await expectColor(page, [163, 144, 0])
    expect(await page.locator('.sigil-canvas-iframe').boundingBox()).toEqual(before)
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('preview-vision-320.png') })

    await button(page, 'Mobile').tap()
    await expect(selected).toBeVisible()
    await expectColor(page, [163, 144, 0])
    await frame(page).getByText('More details', { exact: true }).tap()
    await expect(frame(page).locator('details')).toHaveJSProperty('open', true)

    await selected.tap()
    await expect(option).toHaveAttribute('aria-current', 'true')
    await menu.getByRole('menuitem', { name: 'Original colors' }).tap()
    await expect(trigger).toBeFocused()
    await expectColor(page, [255, 0, 0])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
})
