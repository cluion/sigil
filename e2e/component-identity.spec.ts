import { expect, test, type Locator, type Page } from '@playwright/test'
import { findNode, type SigilDoc } from '@cluion/sigil-core'
import { createActivityDocument } from '../examples/laravel/resources/js/activity-template'
import { prepareDemo } from './demo-fixture'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const frame = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const pickerLabel = (page: Page) => page.locator('.sigil-preview-pick-hint [role="status"]')

async function openWorkshop(page: Page) {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const cover = await frame(page).getByRole('img').getAttribute('src')
  const doc = createActivityDocument('秋日設計工作坊', cover!)
  const link = doc.root.children![0]!.children![0]!.children!.find((n) => n.name === '主要行動')!
  delete link.name
  link.content = '前往報名'
  await page.evaluate(
    (draft) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(draft)),
    doc,
  )
  await page.reload()
  return errors
}

async function pointOnCanvas(target: Locator) {
  await target.scrollIntoViewIfNeeded()
  await expect(target).toBeInViewport()
  const box = (await target.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test('未命名連結從預覽進設定，修改與復原會即時更新圖層、路徑及搜尋名稱', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openWorkshop(page)
  await button(page, '預覽').click()
  await button(page, '選取元件來編輯').click()
  const point = await pointOnCanvas(frame(page).getByRole('link', { name: '前往報名' }))
  await page.mouse.move(point.x, point.y)
  await expect(pickerLabel(page)).toHaveText('前往報名')
  await page.mouse.click(point.x, point.y)

  const inspector = page.locator('.sigil-inspector')
  const heading = inspector.locator('.sigil-inspector-head')
  const field = inspector.getByRole('textbox', { name: '內容', exact: true })
  const current = page.locator('.sigil-path-trail [aria-current="location"]')
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  async function expectIdentity(name: string) {
    await expect(heading).toHaveText(name)
    await expect(current).toHaveText(name)
    await expect(page.locator('.sigil-selection-toolbar [data-sigil-type-badge]')).toHaveText(name)
    await expect(tree.getByRole('treeitem', { name, exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await expect(frame(page).getByRole('link', { name, exact: true })).toHaveAttribute(
      'href',
      '#event-info',
    )
  }
  await expectIdentity('前往報名')
  await expect(button(page, '存檔')).toBeDisabled()
  const original = (await field.elementHandle())!
  await field.fill('預約版畫課')
  await expectIdentity('預約版畫課')
  await expect(field).toBeFocused()
  expect(await field.evaluate((el, previous) => el === previous, original)).toBe(true)
  await original.dispose()
  if (info.project.name === 'chromium') {
    await info.attach('workshop-link-identity', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  }
  const search = page.getByRole('searchbox', { name: '搜尋圖層' })
  await search.fill('預約版畫')
  await expect(page.locator('.sigil-layer-search-result .sigil-layer-search-name')).toHaveText(
    '預約版畫課',
  )
  await search.fill('')
  const id = (await frame(page)
    .getByRole('link', { name: '預約版畫課' })
    .getAttribute('data-sigil-id'))!
  await button(page, '存檔').click()
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await expect(button(page, '存檔')).toBeDisabled()
  const saved = await page.evaluate((): SigilDoc =>
    JSON.parse(localStorage.getItem('sigil-demo-activity-v1')!),
  )
  const persisted = findNode(saved.root, id)
  expect(persisted?.content).toBe('預約版畫課')
  expect(persisted).not.toHaveProperty('name')
  await button(page, '復原').click()
  await expectIdentity('前往報名')
  await expect(button(page, '復原')).toBeDisabled()

  await tree.getByRole('treeitem', { name: '活動標題', exact: true }).click()
  await field.fill('冬季設計工作坊')
  await expect(frame(page).getByRole('heading', { name: '冬季設計工作坊' })).toBeVisible()
  await expect(heading).toHaveText('活動標題')
  await expect(current).toHaveText('活動標題')
  await expect(tree.getByRole('treeitem', { name: '活動標題', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  expect(errors).toEqual([])
})

test.describe('320px 手機', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })
  test('點連結打開的設定、圖層與元件路徑使用同一名稱', async ({ page }, info) => {
    const errors = await openWorkshop(page)
    await button(page, '預覽').tap()
    await button(page, '選取元件來編輯').tap()
    const point = await pointOnCanvas(frame(page).getByRole('link', { name: '前往報名' }))
    await page.touchscreen.tap(point.x, point.y)
    const drawer = page.locator('[data-compact-panel="settings"]')
    await expect(drawer).toHaveCSS('opacity', '1')
    await expect(drawer.locator('.sigil-inspector-head')).toHaveText('前往報名')
    await expect(drawer.getByRole('textbox', { name: '內容', exact: true })).toHaveValue('前往報名')
    if (info.project.name === 'chromium') {
      await info.attach('mobile-link-identity', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    }
    await drawer.getByRole('button', { name: '圖層', exact: true }).tap()
    await expect(drawer.getByRole('treeitem', { name: '前往報名', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await drawer.getByRole('button', { name: '關閉面板' }).tap()
    await expect(button(page, '編輯 前往報名')).toBeInViewport()
    await button(page, '元件路徑').tap()
    const path = page.getByRole('dialog', { name: '元件路徑' })
    await expect(path.locator('[aria-current="location"]')).toHaveText('前往報名')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
})

test('英文 SDK 的候選、Properties、圖層及路徑能辨識未命名標題並持續編輯', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html')
  await button(page, 'Preview').click()
  await button(page, 'Pick a component to edit').click()
  const point = await pointOnCanvas(frame(page).getByRole('heading', { name: 'Workshop agenda' }))
  await page.mouse.move(point.x, point.y)
  await expect(pickerLabel(page)).toHaveText('Workshop agenda')
  await page.mouse.click(point.x, point.y)
  const settings = page.locator('.sigil-sdk-settings')
  await expect(settings.getByRole('heading', { name: 'Properties', exact: true })).toBeFocused()
  const field = settings.getByRole('textbox', { name: /^Content/ })
  async function expectIdentity(name: string) {
    await expect(
      settings.getByRole('heading', { name: name + ' (heading)', exact: true }),
    ).toBeVisible()
    await expect(settings.getByRole('treeitem', { name, exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await expect(page.locator('.sigil-path-trail [aria-current="location"]')).toHaveText(name)
    await expect(frame(page).getByRole('heading', { name, exact: true })).toBeVisible()
  }
  await expectIdentity('Workshop agenda')
  await field.fill('Saturday workshop schedule')
  await expectIdentity('Saturday workshop schedule')
  await expect(field).toBeFocused()
  expect(errors).toEqual([])
})
