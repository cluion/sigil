import { expect, type Locator, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'

export async function seedEditorPage(page: Page, key: string, doc: SigilDoc) {
  await page.goto('/activities')
  await page.getByLabel('電子郵件').fill('editor@sigil.test')
  await page.getByLabel('密碼').fill('Sigil-e2e-only-password-2026')
  await page.getByRole('button', { name: '登入', exact: true }).click()
  await expect(page.getByRole('heading', { name: '我的活動頁' })).toBeVisible()
  const csrf = (await page.locator('meta[name="csrf-token"]').getAttribute('content'))!
  const result = await page.request.put('/sigil/pages/' + key, {
    headers: { 'X-CSRF-TOKEN': csrf },
    data: { baseRevision: 0, doc },
  })
  expect(result.status()).toBe(201)
  await page.goto('/editor/' + key)
  await expect(page).toHaveTitle(doc.meta!.title + ' — Sigil')
}

export const childComponentIds = (parent: Locator) =>
  parent
    .locator(':scope > *')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-sigil-id')))

export function layerActions(
  page: Page,
  activate: (control: Locator) => Promise<void>,
  source: 'layers' | 'canvas' = 'layers',
) {
  const trigger =
    source === 'canvas'
      ? page
          .getByRole('group', { name: '畫布多選', exact: true })
          .getByRole('button', { name: '圖層動作', exact: true })
      : page.getByRole('button', { name: '更多圖層動作', exact: true })
  const menu = page.getByRole('menu', { name: '多選圖層動作', exact: true })
  const item = (name: string) => menu.getByRole('menuitem', { name, exact: true })
  return {
    trigger,
    menu,
    item,
    async choose(name: string) {
      await activate(trigger)
      await activate(item(name))
    },
  }
}
