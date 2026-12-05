import { expect, test } from '@playwright/test'
import { storedActivityTemplates } from './activity-template-store'
import { prepareDemo } from './demo-fixture'

test('缺少照片的範本保留原稿，仍可插入其他範本', async ({ page }) => {
  const errors = await prepareDemo(page)
  const picture = {
    id: 'cover',
    type: 'section',
    tagName: 'picture',
    attributes: { 'data-mobile-picture': 'v1' },
    style: { display: 'contents' },
    children: [
      {
        id: 'portrait',
        type: 'section',
        tagName: 'source',
        attributes: {
          'data-mobile-image': 'v1',
          media: '(max-width: 480px)',
          srcset: '/placeholder.svg',
        },
      },
      { id: 'photo', type: 'image', attributes: { src: '/placeholder.svg', alt: '封面' } },
    ],
  }
  const broken = {
    label: '直式工作坊封面',
    document: JSON.stringify({
      format: 'workshop-photos-v2',
      doc: { version: 1, root: picture },
      photoRefs: [['portrait', 'missing-photo']],
    }),
  }
  await page.route('**/__template-seed', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  )
  await page.goto('/__template-seed')
  await page.evaluate((broken) => {
    const prefix = 'sigil-demo-activity-template-v1:'
    localStorage.setItem(prefix + 'poster', JSON.stringify(broken))
    localStorage.setItem(
      prefix + 'notice',
      JSON.stringify({
        label: '開場通知',
        document: JSON.stringify({
          version: 1,
          root: { id: 'notice', type: 'text', content: '請於九時入場' },
        }),
      }),
    )
  }, broken)
  await page.goto('/activity/')
  await page.getByRole('button', { name: '新增區塊', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: '直式工作坊封面' })).toContainText(
    '缺少本機照片',
  )
  await expect(page.getByRole('button', { name: '插入 直式工作坊封面', exact: true })).toHaveCount(
    0,
  )
  await page.getByRole('button', { name: '插入 開場通知', exact: true }).click()
  await expect(
    page.frameLocator('.sigil-canvas-iframe').getByText('請於九時入場', { exact: true }),
  ).toBeVisible()
  expect((await storedActivityTemplates(page)).poster).toEqual(broken)
  expect(errors).toEqual([])
})

test('範本庫遷移中止可重試，刪除後重新開啟只使用已遷移的資料', async ({ page }) => {
  const errors = await prepareDemo(page)
  const prefix = 'sigil-demo-activity-template-v1:'
  const legacy = Object.fromEntries(
    ['morning', 'evening'].map((id) => [
      id,
      {
        label: id,
        category: '場次',
        icon: 'clock',
        document: JSON.stringify({ version: 1, root: { id, type: 'text', content: id } }),
      },
    ]),
  )
  await page.route('**/__template-seed', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  )
  await page.goto('/__template-seed')
  await page.evaluate(
    ({ prefix, legacy }) => {
      for (const [id, value] of Object.entries(legacy))
        localStorage.setItem(prefix + id, JSON.stringify(value))
    },
    { prefix, legacy },
  )
  await page.addInitScript(() => {
    const add = IDBObjectStore.prototype.add
    let imports = 0
    IDBObjectStore.prototype.add = function (value: unknown, key?: IDBValidKey) {
      if (this.transaction.db.name === 'sigil-demo-activity-templates' && ++imports === 2)
        throw new DOMException('Simulated migration failure', 'QuotaExceededError')
      return add.call(this, value, key)
    }
  })
  await page.goto('/activity/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('新增區塊').click()
  await expect(page.getByText('範本載入失敗', { exact: true })).toBeVisible()
  await button('重試').click()
  await expect(button('插入 morning')).toBeVisible()
  await expect(button('插入 evening')).toBeVisible()
  expect(await storedActivityTemplates(page)).toEqual(legacy)
  await page.locator('[data-block-actions="template:morning"]').click()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('menuitem', { name: '刪除', exact: true }).click()
  await expect(button('插入 morning')).toHaveCount(0)
  await page.reload()
  await button('新增區塊').click()
  await expect(button('插入 evening')).toBeVisible()
  await expect(button('插入 morning')).toHaveCount(0)
  expect(await storedActivityTemplates(page)).toEqual({ evening: legacy.evening })
  const retained = await page.evaluate(
    ({ prefix, ids }) =>
      Object.fromEntries(ids.map((id) => [id, JSON.parse(localStorage.getItem(prefix + id)!)])),
    { prefix, ids: Object.keys(legacy) },
  )
  expect(retained).toEqual(legacy)
  expect(errors).toEqual([])
})
