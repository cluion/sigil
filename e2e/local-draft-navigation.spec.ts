import { expect, test } from '@playwright/test'
import { prepareDemo } from './demo-fixture'

test('同名草稿保留原稿，無效或不存在的網址可返回預設草稿', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const menu = page.locator('.host-options > summary')
  const navigation = page.getByRole('navigation', { name: '本機草稿' })
  const input = navigation.getByRole('textbox', { name: '新草稿名稱' })
  const create = navigation.getByRole('button', { name: '建立並開啟' })
  const name = 'Café 夏季 / 活動'
  const key = 'sigil-demo-activity-page-v1:' + name
  const stored = () => page.evaluate((k) => localStorage.getItem(k), key)
  await menu.click()
  await input.fill('預設草稿')
  await create.press('Enter')
  await expect(navigation.getByRole('status')).toContainText('請輸入')
  await expect(input).toBeFocused()
  await input.fill(name)
  await create.press('Enter')
  await expect(page.locator('#workspace-title')).toHaveText(name)
  const saved = await stored()
  expect(saved).toBeTruthy()
  expect(new URL(page.url()).searchParams.get('draft')).toBe(name)
  await menu.click()
  await input.fill(name.normalize('NFD'))
  await create.press('Enter')
  await expect(navigation.getByRole('status')).toContainText('已有同名草稿')
  expect(await stored()).toBe(saved)
  await expect(input).toBeFocused()
  await page.goto('/activity/?draft=missing-workshop')
  await expect(page.locator('#page-status')).toContainText('找不到這份草稿')
  await expect(page.locator('.sigil-app')).toHaveCount(0)
  await page.goto('/activity/?draft=%0B')
  await expect(page.locator('#page-status')).toContainText('名稱無效')
  await page.getByRole('link', { name: '返回預設草稿' }).click()
  await expect(page.locator('#workspace-title')).toHaveText('秋日設計工作坊')
  await menu.click()
  await expect(navigation.getByRole('link', { name, exact: true })).toBeVisible()
  expect(await stored()).toBe(saved)
  expect(errors).toEqual([])
})

test('等待建立新草稿時仍可編輯原稿，重試會先儲存最新內容', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/activity/')
  await page.getByRole('treeitem', { name: '活動標題', exact: true }).click()
  const name = '春季體驗場'
  const key = 'sigil-demo-activity-page-v1:' + name
  await page.evaluate(
    (key) =>
      new Promise<void>((ready) => {
        void navigator.locks.request(
          key,
          () =>
            new Promise<void>((release) => {
              window.addEventListener('release-test-draft', () => release(), { once: true })
              ready()
            }),
        )
      }),
    key,
  )
  await page.locator('.host-options > summary').click()
  const navigation = page.getByRole('navigation', { name: '本機草稿' })
  await navigation.getByRole('textbox', { name: '新草稿名稱' }).fill(name)
  const create = navigation.getByRole('button', { name: '建立並開啟' })
  await create.click()
  await expect(create).toBeDisabled()
  const title = '等待期間改好的標題'
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(title)
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
  await page.evaluate(() => window.dispatchEvent(new Event('release-test-draft')))
  await expect(navigation.getByRole('status')).toContainText('編輯內容又有變更')
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull()
  await create.click()
  await expect(page.locator('#workspace-title')).toHaveText(name)
  expect(await page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))).toContain(title)
  expect(errors).toEqual([])
})
