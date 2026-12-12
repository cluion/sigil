import { expect, test, type Locator } from '@playwright/test'
import { prepareDemo } from './demo-fixture'

const childIds = (parent: Locator) =>
  parent
    .locator(':scope > [data-sigil-id]')
    .evaluateAll((children) => children.map((el) => el.getAttribute('data-sigil-id')!))

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  const touch = viewport.width === 375
  test.describe(`${viewport.width}px 組成容器`, () => {
    test.use({ viewport, hasTouch: touch })

    test('將連續三個元件收進容器，保留順序、連結、一次復原及草稿', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const title = canvas.locator('[data-sigil-id="activity-title"]')
      const introId = (await title.locator('..').getAttribute('data-sigil-id'))!
      const intro = canvas.locator(`[data-sigil-id="${introId}"]`)
      const link = intro.getByRole('link', { name: '查看活動資訊', exact: true })
      const original = await childIds(intro)
      expect(original).toHaveLength(4)
      const [, titleId, , linkId] = original as [string, string, string, string]
      expect(titleId).toBe('activity-title')
      expect(await link.getAttribute('data-sigil-id')).toBe(linkId)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const dock = page.getByRole('toolbar', { name: '元件操作' })
      const activate = (item: Locator) => (touch ? item.tap() : item.press('Enter'))
      const dialog = page.getByRole('dialog', { name: '組成容器', exact: true })
      const open = dock.getByRole('button', { name: '組成容器', exact: true })
      const field = dialog.getByRole('textbox', { name: '容器名稱' })
      if (touch) {
        await link.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        const box = (await link.boundingBox())!
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
        await expect(link).toHaveAttribute('data-sigil-selected', '1')
      } else {
        const tree = page.getByRole('tree', { name: '圖層' })
        for (const name of ['活動頁', '主視覺', '活動簡介']) {
          const parent = tree.getByRole('treeitem', { name, exact: true })
          if ((await parent.getAttribute('aria-expanded')) === 'false')
            await parent.press('ArrowRight')
        }
        const item = tree.getByRole('treeitem', { name: '活動標題', exact: true })
        await item.press('Enter')
        await item.press('Shift+F10')
        await page.getByRole('menuitem', { name: '組成容器', exact: true }).press('Enter')
        await expect(field).toBeFocused()
        await field.fill('未建立的群組')
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
        await expect(button('復原')).toBeDisabled()
        expect(await childIds(intro)).toEqual(original)
      }
      await activate(open)
      await expect(field).toBeFocused()
      await expect(field).toHaveValue('容器')
      if (touch) await field.tap()
      await field.fill('活動摘要')
      const endpoint = dialog.getByRole('combobox', { name: '結束元件' })
      await endpoint.selectOption(touch ? titleId : linkId)
      const layout = touch ? 'column' : 'row'
      await dialog.getByRole('combobox', { name: '容器排列' }).selectOption(layout)
      const preview = dialog.getByRole('status')
      await expect(preview).toContainText('3 個元件')
      await expect(preview).toContainText('活動標題 · 活動說明 · 主要行動')
      expect(await childIds(intro)).toEqual(original)
      const submit = dialog.getByRole('button', { name: '建立容器' })
      await expect(submit).toBeEnabled()
      const rect = (await dialog.boundingBox())!
      expect(rect.x).toBeGreaterThanOrEqual(0)
      expect(rect.y).toBeGreaterThanOrEqual(0)
      expect(rect.x + rect.width).toBeLessThanOrEqual(viewport.width)
      expect(rect.y + rect.height).toBeLessThanOrEqual(viewport.height)
      const controls = await dialog
        .locator('button:visible, input:visible, select:visible')
        .evaluateAll((controls) =>
          controls.map((el) => {
            const { width, height } = el.getBoundingClientRect()
            return { control: el.className || el.textContent, width, height }
          }),
        )
      if (touch) {
        for (const { control, width, height } of controls)
          expect(Math.min(width, height), control ?? '').toBeGreaterThanOrEqual(44)
      }
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath(`group-${viewport.width}.png`),
          animations: 'disabled',
        })
      await activate(submit)
      await expect(dialog).toBeHidden()
      const container = title.locator('..')
      await expect(container).toHaveAttribute('data-sigil-selected', '1')
      const id = (await container.getAttribute('data-sigil-id'))!
      expect(original).not.toContain(id)
      expect(await childIds(intro)).toEqual([original[0], id])
      expect(await childIds(container)).toEqual(original.slice(1))
      await expect(container).toHaveCSS('display', 'flex')
      await expect(container).toHaveCSS('flex-direction', layout)
      if (!touch) await expect(container).toHaveCSS('flex-wrap', 'wrap')
      await expect(link).toHaveAttribute('href', '#event-info')
      const more = button('更多工具')
      if (touch) await more.tap()
      await activate(button('編輯歷程'))
      const log = page.getByRole('dialog', { name: '編輯歷程' })
      const steps = log.getByRole('listbox', { name: '歷程步驟' }).getByRole('option')
      await expect(steps).toHaveCount(2)
      const history = await steps.allTextContents()
      await page.keyboard.press('Escape')
      if (touch) await more.tap()
      await activate(button('復原'))
      expect(await childIds(intro)).toEqual(original)
      await expect(touch ? link : title).toHaveAttribute('data-sigil-selected', '1')
      await expect(button('復原')).toBeDisabled()
      await activate(button('重做'))
      await expect(container).toHaveAttribute('data-sigil-id', id)
      await expect(container).toHaveAttribute('data-sigil-selected', '1')
      expect(await childIds(container)).toEqual(original.slice(1))
      await activate(button('存檔'))
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      await expect(container).toHaveAttribute('data-sigil-id', id)
      expect(await childIds(intro)).toEqual([original[0], id])
      expect(await childIds(container)).toEqual(original.slice(1))
      await expect(link).toHaveAttribute('href', '#event-info')
      await expect(canvas.locator('[id="event-info"]')).toHaveCount(1)
      expect(errors).toEqual([])
      await info.attach('group-components', {
        contentType: 'application/json',
        body: JSON.stringify({
          viewport,
          layout,
          start: touch ? linkId : titleId,
          original,
          container: id,
          children: await childIds(container),
          history,
          controls,
          dialog: rect,
        }),
      })
    })
  })
}
