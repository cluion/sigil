import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const workshop: SigilDoc = {
  version: 1,
  meta: { title: '工作坊報名' },
  root: {
    id: 'workshop',
    type: 'section',
    tagName: 'main',
    name: '活動總覽',
    style: { padding: '16px' },
    children: [
      { id: 'eyebrow', type: 'text', content: '春季工作坊' },
      {
        id: 'card',
        type: 'section',
        tagName: 'div',
        name: '卡片',
        style: { padding: '16px', background: '#edf2ff' },
        children: [
          {
            id: 'title',
            type: 'text',
            tagName: 'h2',
            name: '報名標題',
            content: '材料清單',
            attributes: { id: 'materials' },
          },
          { id: 'details', type: 'text', tagName: 'p', name: '報名說明', content: '請自備鉛筆。' },
          {
            id: 'jump',
            type: 'button',
            tagName: 'a',
            name: '回到清單',
            content: '查看材料',
            attributes: { href: '#materials' },
          },
        ],
      },
      {
        id: 'protected',
        type: 'section',
        tagName: 'div',
        name: '交通卡片',
        attributes: { id: 'transport' },
        style: { padding: '16px' },
        children: [
          {
            id: 'transport-title',
            type: 'text',
            tagName: 'p',
            name: '會場交通',
            content: '步行 5 分鐘即可抵達。',
          },
        ],
      },
    ],
  },
}

async function tapCanvas(page: Page, locator: Locator) {
  await locator.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const box = (await locator.boundingBox())!
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
}

const order = (parent: Locator) =>
  parent
    .locator(':scope > [data-sigil-id]')
    .evaluateAll((nodes) => nodes.map((el) => el.getAttribute('data-sigil-id')))

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
  { width: 320, height: 568 },
]) {
  const touch = viewport.width < 400
  test.describe(`${viewport.width}px 解除容器`, () => {
    test.use({ viewport, hasTouch: touch })
    test('保留最新子標題、錨點與兄弟順序，復原重做和重開可接續編輯', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.addInitScript((doc) => {
        const key = 'sigil-demo-activity-v1'
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(doc))
      }, workshop)
      await page.goto('/activity/')
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => frame.locator(`[data-sigil-id="${id}"]`)
      const root = node('workshop'),
        card = node('card'),
        title = node('title'),
        link = node('jump')
      const dock = page.getByRole('toolbar', { name: '元件操作', exact: true })
      const action = (name: string) => dock.getByRole('button', { name, exact: true })
      const top = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (item: Locator) => (touch ? item.tap() : item.press('Enter'))
      const selectParent = async () => {
        const parent = action('選取父層')
        if (touch && !(await parent.isVisible())) await action('更多元件操作').tap()
        await activate(parent)
      }
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      const layer = (name: string) => tree.getByRole('treeitem', { name, exact: true })
      const expand = async (name: string) => {
        if ((await layer(name).getAttribute('aria-expanded')) === 'false')
          await layer(name).press('ArrowRight')
      }
      const children = ['title', 'details', 'jump']
      const groupedOrder = ['eyebrow', 'card', 'protected']
      const ungroupedOrder = ['eyebrow', ...children, 'protected']
      expect(await order(root)).toEqual(groupedOrder)
      if (touch) await tapCanvas(page, node('transport-title'))
      else {
        await expand('活動總覽')
        await expand('交通卡片')
        await layer('會場交通').press('Enter')
      }
      await selectParent()
      await expect(node('protected')).toHaveAttribute('data-sigil-selected', '1')
      await expect(node('protected')).toHaveAttribute('id', 'transport')
      await expect(
        dock.getByRole('button', { name: '解除容器', exact: true, disabled: false }),
      ).toHaveCount(0)
      if (touch) await tapCanvas(page, title)
      else {
        await expand('卡片')
        await layer('報名標題').press('Enter')
      }
      await activate(action('編輯文字'))
      await title.fill('最新版工作坊材料清單')
      await activate(
        page.getByRole('group', { name: '正在編輯文字' }).getByRole('button', { name: '完成編輯' }),
      )
      await expect(title).toHaveText('最新版工作坊材料清單')
      await selectParent()
      await expect(card).toHaveAttribute('data-sigil-selected', '1')
      const open = action('解除容器')
      const dialog = page.getByRole('dialog', { name: '解除容器', exact: true })
      const cancel = dialog.getByRole('button', { name: '取消', exact: true })
      const confirm = dialog.getByRole('button', { name: '解除容器', exact: true })
      const controls = await dock.getByRole('button').evaluateAll((items) =>
        items.map((el) => {
          const bounds = el.getBoundingClientRect()
          const center = el.ownerDocument.elementFromPoint(
            bounds.x + bounds.width / 2,
            bounds.y + bounds.height / 2,
          )
          return {
            label: el.getAttribute('aria-label'),
            width: bounds.width,
            height: bounds.height,
            left: bounds.left,
            right: bounds.right,
            top: Math.round(bounds.top),
            hittable: el.contains(center),
          }
        }),
      )
      if (touch) {
        const caption = open.locator('span')
        await expect(caption).toHaveText('解除容器')
        await expect(caption).toBeVisible()
        expect(await caption.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width)
        expect(controls.map((c) => c.label)).toEqual(
          expect.arrayContaining(['組成容器', '解除容器']),
        )
        expect(controls.find((c) => c.label === '解除容器')!.top).toBe(
          Math.min(...controls.map((c) => c.top)),
        )
        expect(new Set(controls.map((c) => c.top)).size).toBeLessThanOrEqual(2)
        for (const c of controls) {
          expect(Math.min(c.width, c.height), c.label ?? '').toBeGreaterThanOrEqual(44)
          expect(c.left).toBeGreaterThanOrEqual(0)
          expect(c.right).toBeLessThanOrEqual(viewport.width)
          expect(c.hittable, c.label ?? '').toBe(true)
        }
        await activate(open)
      } else {
        await layer('卡片').press('Shift+F10')
        await page.getByRole('menuitem', { name: '解除容器', exact: true }).press('Enter')
      }
      await expect(cancel).toBeFocused()
      await expect(dialog).toContainText('卡片')
      await expect(dialog).toContainText('活動總覽')
      await expect(dialog.getByRole('status')).toContainText('3 個子元件')
      await expect(dialog.getByRole('status')).toContainText('報名標題')
      await expect(dialog.getByRole('status')).toContainText('回到清單')
      const impact = dialog.locator('.sigil-ungroup-impact')
      await expect(impact).toContainText('外層容器的樣式會一併移除')
      await expect(impact).toContainText('內距')
      await expect(impact).toContainText('背景')
      expect(await order(card)).toEqual(children)
      await activate(cancel)
      await expect(dialog).toBeHidden()
      expect(await order(root)).toEqual(groupedOrder)
      if (touch) await expect(open).toBeFocused()
      if (viewport.width === 320 && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('ungroup-toolbar-320.png'),
          animations: 'disabled',
        })
      await activate(open)
      await expect(cancel).toBeFocused()
      if (viewport.width !== 320 && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath(`ungroup-${viewport.width}.png`),
          animations: 'disabled',
        })
      await activate(confirm)
      await expect(dialog).toBeHidden()
      await expect(card).toHaveCount(0)
      await expect(title).toHaveAttribute('data-sigil-selected', '1')
      await expect(dock).toBeFocused()
      await expect(title).toHaveAttribute('id', 'materials')
      await expect(link).toHaveAttribute('href', '#materials')
      expect(await order(root)).toEqual(ungroupedOrder)
      if (touch) await top('更多工具').tap()
      await activate(top('編輯歷程'))
      const log = page.getByRole('dialog', { name: '編輯歷程' })
      await expect(log.getByRole('option')).toHaveCount(3)
      const history = await log.getByRole('option').allTextContents()
      await page.keyboard.press('Escape')
      if (touch) await top('更多工具').tap()
      await activate(top('復原'))
      await expect(card).toHaveAttribute('data-sigil-selected', '1')
      await expect(title).toHaveText('最新版工作坊材料清單')
      expect(await order(card)).toEqual(children)
      expect(await order(root)).toEqual(groupedOrder)
      await activate(top('重做'))
      await expect(title).toHaveAttribute('data-sigil-selected', '1')
      expect(await order(root)).toEqual(ungroupedOrder)
      await activate(top('存檔'))
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      await expect(title).toHaveText('最新版工作坊材料清單')
      await expect(link).toHaveAttribute('href', '#materials')
      expect(await order(root)).toEqual(ungroupedOrder)
      await expect(node('protected')).toHaveAttribute('id', 'transport')
      expect(errors).toEqual([])
      await info.attach('ungroup-components', {
        contentType: 'application/json',
        body: JSON.stringify({
          viewport,
          controls,
          history,
          order: await order(root),
          anchor: await title.getAttribute('id'),
          href: await link.getAttribute('href'),
        }),
      })
    })
  })
}
