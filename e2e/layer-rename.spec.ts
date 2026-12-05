import { expect, test, type Locator } from '@playwright/test'
import { prepareDemo } from './demo-fixture'

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  const touch = viewport.width === 375
  test.describe(`${viewport.width}px 圖層原地重新命名`, () => {
    test.use({ viewport, hasTouch: touch })
    test('連續命名同層卡片可逐次復原，保留文案、連結與錨點', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const prompts: string[] = []
      page.on('dialog', async (dialog) => {
        prompts.push(dialog.type())
        await dialog.dismiss()
      })
      await page.goto('/activity/')
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const content = frame.locator('[data-sigil-id="activity-root"]')
      const original = await content.innerText()
      const link = content.getByRole('link', { name: '查看活動資訊', exact: true })
      const href = await link.getAttribute('href')
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      const row = (name: string) => tree.getByRole('treeitem', { name, exact: true })
      const top = (name: string) => page.getByRole('button', { name, exact: true })
      const more = top('更多工具'),
        drawer = page.locator('[data-compact-panel="settings"]')
      const input = page.getByRole('textbox', { name: '圖層名稱', exact: true })
      const apply = page.getByRole('button', { name: '套用', exact: true })
      const next = page.getByRole('button', { name: '套用並編輯下一個同層', exact: true })
      const cancel = page.getByRole('button', { name: '取消', exact: true })
      const activate = (item: Locator) => (touch ? item.tap() : item.press('Enter'))
      const enterTree = async () => {
        if (touch && !(await tree.isVisible())) await top('圖層／設定').tap()
      }
      const leaveTree = async () => {
        if (touch && (await drawer.isVisible()))
          await drawer.getByRole('button', { name: '關閉面板', exact: true }).tap()
      }
      async function command(name: string) {
        const b = top(name)
        if (touch && !(await b.isVisible())) await more.tap()
        await activate(b)
      }
      async function start(name: string) {
        if (touch) {
          const pick = drawer.getByRole('button', { name: '重新命名圖層', exact: true })
          if ((await pick.getAttribute('aria-pressed')) !== 'true') await pick.tap()
          await row(name).locator('.sigil-layer-label').tap()
        } else await row(name).press('F2')
        await expect(input).toBeFocused()
        await expect(input).toHaveValue(name)
      }
      await enterTree()
      const root = row('活動頁')
      if ((await root.getAttribute('aria-expanded')) === 'false') {
        if (touch)
          await root.getByRole('button', { name: '展開子圖層 · 活動頁', exact: true }).tap()
        else await root.press('ArrowRight')
      }
      await start('主視覺')
      await input.fill('尚未提交的名稱')
      await input.dispatchEvent('compositionstart')
      await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
      await expect(input).toBeFocused()
      await input.dispatchEvent('compositionend', { data: '名稱' })
      if (touch) await cancel.tap()
      else await input.press('Escape')
      await expect(input).toBeHidden()
      await expect(row('主視覺')).toBeFocused()
      await start('主視覺')
      await input.fill('報名主卡')
      await activate(next)
      await expect(input).toBeFocused()
      await expect(input).toHaveValue('活動資訊')
      await expect(row('報名主卡')).toBeVisible()
      await input.fill('場次資訊卡')
      await expect(tree).toBeVisible()
      const controls = await Promise.all(
        [input, apply, next, cancel].map((control) =>
          control.evaluate((el) => {
            const { x, y, width, height } = el.getBoundingClientRect()
            const hittable = [y + 2, y + height / 2, y + height - 2].every((at) =>
              el.contains(el.ownerDocument.elementFromPoint(x + width / 2, at)),
            )
            return { x, y, width, height, hittable }
          }),
        ),
      )
      if (touch) {
        for (const box of controls) {
          expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
          expect(box.hittable, JSON.stringify(box)).toBe(true)
          expect(box.x).toBeGreaterThanOrEqual(0)
          expect(box.x + box.width).toBeLessThanOrEqual(viewport.width)
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width)
      }
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath(`rename-${viewport.width}.png`),
          animations: 'disabled',
        })
      if (touch) await apply.tap()
      else await input.press('Enter')
      await expect(input).toBeHidden()
      await expect(row('場次資訊卡')).toBeFocused()
      await expect(row('常見問題')).toBeVisible()
      await leaveTree()
      await command('編輯歷程')
      const log = page.getByRole('dialog', { name: '編輯歷程', exact: true })
      await expect(log.getByRole('option')).toHaveCount(3)
      const history = await log.getByRole('option').allTextContents()
      await page.keyboard.press('Escape')
      const hero = page.locator('[role="treeitem"][data-layer-id="activity-hero"]')
      const detail = page.locator('[role="treeitem"][data-layer-id="activity-info"]')
      await command('復原')
      await expect(hero).toHaveAttribute('aria-label', '報名主卡')
      await expect(detail).toHaveAttribute('aria-label', '活動資訊')
      await command('復原')
      await expect(hero).toHaveAttribute('aria-label', '主視覺')
      await expect(top('復原')).toBeDisabled()
      await command('重做')
      await command('重做')
      await expect(detail).toHaveAttribute('aria-label', '場次資訊卡')
      await command('存檔')
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      expect(await content.innerText()).toBe(original)
      await expect(link).toHaveAttribute('href', href!)
      await expect(frame.locator('[data-sigil-id="activity-info"]')).toHaveAttribute(
        'id',
        'event-info',
      )
      await enterTree()
      const parent = row('活動頁')
      if ((await parent.getAttribute('aria-expanded')) === 'false') await parent.press('ArrowRight')
      await expect(row('報名主卡')).toBeVisible()
      await expect(row('場次資訊卡')).toBeVisible()
      expect(prompts).toEqual([])
      expect(errors).toEqual([])
      await info.attach('layer-rename', {
        contentType: 'application/json',
        body: JSON.stringify({
          viewport,
          originalTitles: ['主視覺', '活動資訊'],
          names: ['報名主卡', '場次資訊卡'],
          history,
          controls,
          nativeDialogs: prompts,
          href,
          visibleTextPreserved: true,
        }),
      })
    })
  })
}
