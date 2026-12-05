import { expect, test, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

// Load through the demo's public import flow; stable IDs also appear in the Inspector.
const visualDoc: SigilDoc = {
  version: 1,
  root: {
    id: 'visual-root',
    type: 'section',
    name: '視覺測試頁',
    children: [
      { id: 'visual-title', type: 'text', name: '標題文字', content: '建立你的下一個頁面' },
      { id: 'visual-button', type: 'button', name: '主按鈕', content: '開始編輯' },
      {
        id: 'visual-image',
        type: 'image',
        name: '主圖',
        attributes: { src: 'https://placehold.co/200x120', alt: '固定測試圖片' },
      },
    ],
  },
}

async function openVisualDemo(page: Page): Promise<string[]> {
  const errors = await prepareDemo(page)
  await page.addInitScript((doc) => {
    localStorage.setItem('sigil-demo', JSON.stringify(doc))
    localStorage.setItem('sigil-theme', 'light')
  }, visualDoc)
  const response = await page.goto('/')
  expect(response?.headers()['content-security-policy']).toContain(
    "require-trusted-types-for 'script'",
  )
  await page.getByRole('button', { name: '讀 localStorage', exact: true }).click()
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  await expect(frame.getByText('建立你的下一個頁面', { exact: true })).toBeVisible()
  await expect(frame.getByRole('img', { name: '固定測試圖片' })).toBeVisible()
  await expect
    .poll(() =>
      frame.getByRole('img', { name: '固定測試圖片' }).evaluate((element) => {
        const img = element as HTMLImageElement
        return img.complete && img.naturalWidth > 0
      }),
    )
    .toBe(true)
  await page.evaluate(() => document.fonts.ready)
  await frame.locator('body').evaluate(() => document.fonts.ready)
  return errors
}

async function expectNoOverflow(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const app = document.querySelector('.sigil-app')!
        const topbar = document.querySelector('.sigil-topbar')!
        return [document.documentElement, app, topbar].map((el) =>
          Math.max(0, el.scrollWidth - el.clientWidth),
        )
      }),
    )
    .toEqual([0, 0, 0])
}

async function expectSingleToolbarRow(page: Page): Promise<void> {
  const topbar = page.locator('.sigil-topbar')
  expect((await topbar.boundingBox())!.height).toBeLessThanOrEqual(64)
  const centers = await topbar.locator(':scope > div').evaluateAll((groups) =>
    groups.map((group) => {
      const bounds = group.getBoundingClientRect()
      return bounds.top + bounds.height / 2
    }),
  )
  expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(1)
}

test('桌面中文亮色', async ({ page }) => {
  const errors = await openVisualDemo(page)
  const app = page.locator('.sigil-app')
  await expect(app).toHaveAttribute('data-layout', 'desktop')
  await page.getByRole('treeitem', { name: '標題文字', exact: true }).click()
  await expect(page.locator('.sigil-tab')).toHaveText(['內容', '樣式', '進階'])
  await expect(app.getByRole('combobox', { name: '文字格式' })).toHaveValue('span')
  await expect(page.getByRole('button', { name: '主題: 亮色', exact: true })).toBeVisible()
  await expectSingleToolbarRow(page)
  await expectNoOverflow(page)
  await page.mouse.move(0, 0)
  await expect(
    app.filter({ has: page.getByRole('combobox', { name: '文字格式' }) }),
  ).toHaveScreenshot('desktop-zh-light.png')
  expect(errors).toEqual([])
})

test('桌面英文暗色', async ({ page }) => {
  const errors = await openVisualDemo(page)
  const app = page.locator('.sigil-app')
  await page.getByRole('treeitem', { name: '標題文字', exact: true }).click()
  await page.getByRole('button', { name: '中/EN', exact: true }).click()
  await page.getByRole('button', { name: 'Theme: Light', exact: true }).click()
  await expect(app).toHaveClass(/sigil-theme-dark/)
  await expect(page.locator('.sigil-tab')).toHaveText(['Content', 'Style', 'Advanced'])
  await expect(app.getByRole('combobox', { name: 'Text format' })).toHaveValue('span')
  await expect(page.getByRole('button', { name: 'Theme: Dark', exact: true })).toBeVisible()
  await expect(
    page.frameLocator('iframe[title="Canvas"]').getByText('建立你的下一個頁面'),
  ).toBeVisible()
  await expectSingleToolbarRow(page)
  await expectNoOverflow(page)
  await page.mouse.move(0, 0)
  await expect(
    app.filter({ has: page.getByRole('combobox', { name: 'Text format' }) }),
  ).toHaveScreenshot('desktop-en-dark.png')

  await page.setViewportSize({ width: 1280, height: 900 })
  await expectSingleToolbarRow(page)
  await expectNoOverflow(page)
  await page.setViewportSize({ width: 940, height: 900 })
  await expect(app).toHaveAttribute('data-layout', 'desktop')
  await expectNoOverflow(page)
  const topbar = app.locator('.sigil-topbar')
  const deviceTools = (await topbar.locator('.sigil-desktop-canvas-tools').boundingBox())!
  const outputTools = (await topbar.locator('.sigil-desktop-end').boundingBox())!
  expect(outputTools.y).toBeGreaterThanOrEqual(deviceTools.y + deviceTools.height)
  await topbar.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeVisible()
  await page.keyboard.press('Escape')
  const focus = topbar.getByRole('button', { name: 'Focus canvas', exact: true })
  await focus.press('Enter')
  await expect(app).toHaveAttribute('data-canvas-focus', '')
  await topbar.getByRole('button', { name: 'Show editing panels', exact: true }).press('Enter')
  await expect(app).not.toHaveAttribute('data-canvas-focus')
  expect(errors).toEqual([])
})

test('390px 中文亮色設定抽屜', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const errors = await openVisualDemo(page)
  const app = page.locator('.sigil-app')
  await expect(app).toHaveAttribute('data-layout', 'compact')
  await page.getByRole('button', { name: '圖層／設定', exact: true }).click()
  const settings = page.locator('[data-compact-panel="settings"]')
  await expect(settings).toHaveAttribute('data-open', 'true')
  await expect(settings).toHaveAttribute('aria-hidden', 'false')
  const views = settings.getByRole('group', { name: '面板檢視' })
  await expect(views.getByRole('button', { name: '圖層', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(settings.locator('.sigil-inspector')).toBeHidden()
  await settings.getByRole('treeitem', { name: '標題文字', exact: true }).click()
  await expect(views.getByRole('button', { name: '元件設定', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(settings.getByRole('tree', { includeHidden: true })).toBeHidden()
  await expect(settings.locator('.sigil-tab')).toHaveText(['內容', '樣式', '進階'])
  await expect(settings.getByRole('combobox', { name: '文字格式' })).toHaveValue('span')
  await expectNoOverflow(page)
  await page.mouse.move(0, 0)
  await expect(
    app.filter({ has: page.getByRole('combobox', { name: '文字格式' }) }),
  ).toHaveScreenshot('compact-390-zh-light-settings.png')
  expect(errors).toEqual([])
})
