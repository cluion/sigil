import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

// Playwright's DOM snapshots attempt script injection into the read-only preview.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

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
  await expect(locator).toHaveAttribute('data-sigil-selected', '1')
}

async function openWorkshop(page: Page) {
  const errors = await prepareDemo(page)
  await page.addInitScript((doc) => {
    const key = 'sigil-demo-activity-v1'
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(doc))
  }, workshop)
  await page.goto('/activity/')
  return errors
}

async function revealUngroupOnTouch(dock: Locator) {
  const open = dock.getByRole('button', { name: '解除容器', exact: true })
  if (!(await open.isVisible())) {
    await dock.getByRole('button', { name: '更多元件操作', exact: true }).tap()
    await dock.getByRole('searchbox').fill('解除容器')
  }
  return open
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
      const errors = await openWorkshop(page)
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
        await expect(parent).toBeVisible()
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
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width)
        expect(controls.map((c) => c.label)).toContain('組成容器')
        expect(new Set(controls.map((c) => c.top)).size).toBeLessThanOrEqual(2)
        for (const c of controls) {
          expect(Math.min(c.width, c.height), c.label ?? '').toBeGreaterThanOrEqual(44)
          expect(c.left).toBeGreaterThanOrEqual(0)
          expect(c.right).toBeLessThanOrEqual(viewport.width)
          expect(c.hittable, c.label ?? '').toBe(true)
        }
        await revealUngroupOnTouch(dock)
        await expect(open).toBeVisible()
        const text = await open.evaluate((el) => {
          const caption = el.querySelector('span')
          if (caption?.getClientRects().length) return caption.textContent
          const content = getComputedStyle(el, '::after').content
          return content === 'attr(aria-label)'
            ? el.getAttribute('aria-label')
            : content.replace(/^"|"$/g, '')
        })
        expect(text).toBe('解除容器')
        const bounds = (await open.boundingBox())!
        expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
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
      await activate(touch ? await revealUngroupOnTouch(dock) : open)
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
      const steps = log.getByRole('listbox', { name: '歷程步驟' }).getByRole('option')
      await expect(steps).toHaveCount(3)
      const history = await steps.allTextContents()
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

    test('選取全部升層子元件並直接使用圖層動作', async ({ page }, info) => {
      const errors = await openWorkshop(page)
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => frame.locator(`[data-sigil-id="${id}"]`)
      const card = node('card')
      const children = ['title', 'details', 'jump']
      const activate = (item: Locator) => (touch ? item.tap() : item.press('Enter'))
      const button = (scope: Page | Locator, name: string) =>
        scope.getByRole('button', { name, exact: true })
      const dock = page.getByRole('toolbar', { name: '元件操作', exact: true })
      if (touch) {
        await tapCanvas(page, node('title'))
        await activate(button(dock, '選取父層'))
        await activate(await revealUngroupOnTouch(dock))
      } else {
        const tree = page.getByRole('tree', { name: '圖層', exact: true })
        const root = tree.getByRole('treeitem', { name: '活動總覽', exact: true })
        if ((await root.getAttribute('aria-expanded')) === 'false') await root.press('ArrowRight')
        await tree.getByRole('treeitem', { name: '卡片', exact: true }).press('Shift+F10')
        await page.getByRole('menuitem', { name: '解除容器', exact: true }).press('Enter')
      }
      const dialog = page.getByRole('dialog', { name: '解除容器', exact: true })
      const cancel = button(dialog, '取消')
      const label = '解除後選取全部子元件'
      const checkbox = dialog.getByRole('checkbox', { name: label, exact: true })
      await expect(cancel).toBeFocused()
      await expect(checkbox).not.toBeChecked()
      if (touch) await dialog.getByText(label, { exact: true }).tap()
      else {
        await cancel.press('Shift+Tab')
        await expect(checkbox).toBeFocused()
        await checkbox.press('Space')
      }
      await expect(checkbox).toBeChecked()
      expect(await order(card)).toEqual(children)
      if (viewport.width === 320 && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('ungroup-select-all.png'),
          animations: 'disabled',
        })
      await activate(button(dialog, '解除容器'))

      await expect(dialog).toBeHidden()
      await expect(card).toHaveCount(0)
      expect(await order(node('workshop'))).toEqual(['eyebrow', ...children, 'protected'])
      await expect(node('title')).toHaveAttribute('data-sigil-selected', '1')
      expect(
        await frame
          .locator('[data-sigil-batch-selected="1"]')
          .evaluateAll((items) => items.map((item) => item.getAttribute('data-sigil-id'))),
      ).toEqual(children.slice(1))
      const group = page.getByRole('group', { name: '畫布多選', exact: true })
      const actions = button(group, '圖層動作')
      await expect(group.getByRole('status')).toHaveText('已選 3 個元件')
      await expect(actions).toBeFocused()
      await activate(actions)
      const review = '核對所選圖層'
      await activate(page.getByRole('menuitem', { name: review, exact: true }))
      const reviewDialog = page.getByRole('dialog', { name: review, exact: true })
      for (const name of ['報名標題', '報名說明', '回到清單'])
        await expect(reviewDialog).toContainText(name)
      const inspect = button(reviewDialog, '看畫布：報名說明')
      await activate(inspect)
      const preview = page.getByRole('dialog', { name: '圖層畫布預覽', exact: true })
      const previewFrame = preview.locator('iframe[sandbox="allow-same-origin"]')
      await expect
        .poll(() =>
          previewFrame.evaluate((iframe: HTMLIFrameElement) => ({
            text: iframe.contentDocument?.querySelector('[data-sigil-batch-preview-current]')
              ?.textContent,
            scripts: iframe.contentDocument?.querySelectorAll('script').length,
          })),
        )
        .toEqual({ text: '請自備鉛筆。', scripts: 0 })
      const keep = preview.getByRole('checkbox', { name: '保留此圖層', exact: true })
      const apply = button(preview, '套用選取')
      await expect(apply).toBeDisabled()
      if (touch) await keep.tap()
      else await keep.press('Space')
      await expect(preview.getByText('保留 2 個 · 取消選取 1 個', { exact: true })).toBeVisible()
      await expect(apply).toBeEnabled()
      await expect(apply).toBeInViewport({ ratio: 1 })
      if (viewport.width === 320 && info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('studio-review-apply-320.png'),
          animations: 'disabled',
        })
      }
      await activate(button(preview, '返回核對'))
      await expect(inspect).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(reviewDialog).toBeHidden()
      await expect(group.getByRole('status')).toHaveText('已選 3 個元件')
      if (touch) await button(page, '更多工具').tap()
      await activate(button(page, '復原'))
      await expect(card).toHaveAttribute('data-sigil-selected', '1')
      expect(await order(card)).toEqual(children)
      await expect(group).toBeHidden()
      expect(errors).toEqual([])
    })
  })
}
