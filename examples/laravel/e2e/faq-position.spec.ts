import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import { blockAccordionFAQ } from '@cluion/sigil-blocks'
import type { SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const title = '海港巡航報到指南'
const question = '在哪裡集合？'
const locations = new Map([
  [2, '出示船票後，請到藍帆寄物櫃集合。'],
  [3, '導覽開始前，請到浮橋接待亭集合。'],
  [43, '參加夜航的旅客，請到北棧橋集合。'],
])
const answers = Array.from(
  { length: 63 },
  (_, i) => locations.get(i + 1) ?? '第 ' + (i + 1) + ' 場請到中央大廳集合。',
)
const faq = blockAccordionFAQ({
  title: '各場集合地點',
  items: answers.map((answer) => ({ question, answer })),
})
const originalIds = faq
  .children!.filter((item) => item.tagName === 'details')
  .map((item, i) => {
    item.id = 'tour-' + (i + 1)
    return item.id
  })
const doc: SigilDoc = {
  version: 1,
  meta: { title },
  root: { id: 'cruise', name: title, type: 'section', children: [faq] },
}
const changedOrder = [
  ...originalIds.slice(0, 2),
  originalIds[42]!,
  ...originalIds.slice(2, 42),
  ...originalIds.slice(43),
]
const changedAnswers = changedOrder.map((id) => answers[originalIds.indexOf(id)]!)

for (const touch of [false, true]) {
  test.describe(touch ? '手機調整問答位置' : '桌面鍵盤調整問答位置', () => {
    test.use({
      viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })
    test('依答案找到同名問答並從第 43 題移至第 3 題，儲存與匯出保留順序', async ({
      page,
      browser,
    }, info) => {
      const key = touch ? 'cruise-order-touch' : 'cruise-order-keyboard'
      await seedEditorPage(page, key, doc)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const use = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      const settings = page.locator('[data-compact-panel="settings"]')
      if (touch) await use(button('圖層／設定'))
      const root = tree.getByRole('treeitem', { name: title, exact: true })
      if ((await root.getAttribute('aria-expanded')) === 'false') {
        if (touch) await root.locator('[data-layer-action="toggle"]').tap()
        else await root.press('ArrowRight')
      }
      await use(tree.getByRole('treeitem', { name: '折疊式 FAQ', exact: true }))
      const fields = page.locator('.sigil-faq-fields')
      const search = fields.getByRole('searchbox', { name: '搜尋問答' })
      await search.fill('北棧橋')
      const row = fields.locator('[data-faq-item="tour-43"]')
      await expect(row).toContainText('43. ' + question)
      await use(row)
      const answer = fields.getByRole('textbox', { name: '答案', exact: true })
      await expect(answer).toHaveValue(answers[42]!)
      const open = fields.locator('[data-faq-position-open]')
      const dialog = page.getByRole('dialog', { name: '移動問答', exact: true })
      const position = dialog.getByRole('spinbutton', { name: '移至第幾題' })
      const apply = dialog.locator('[data-faq-position-apply]')
      const details = page
        .frameLocator('iframe[title="編輯畫布"]')
        .locator('[data-faq-accordion] > details')
      const ids = () =>
        details.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-sigil-id')))
      if (!touch) {
        await expect(answer).toBeFocused()
        for (
          let i = 0;
          i < 8 && !(await open.evaluate((el) => el === el.ownerDocument.activeElement));
          i++
        )
          await page.keyboard.press('Tab')
        await expect(open).toBeFocused()
      }
      await use(open)
      await expect(position).toHaveValue('43')
      await position.fill('3')
      if (touch) await use(dialog.getByRole('button', { name: '取消', exact: true }))
      else await position.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(open).toBeFocused()
      expect(await ids()).toEqual(originalIds)
      await expect(button('存檔')).toBeDisabled()

      await use(open)
      await expect(apply).toBeDisabled()
      await position.fill('64')
      await expect(apply).toBeDisabled()
      if (touch) {
        await position.fill('3')
      } else {
        await use(dialog.locator('[data-faq-position-find]'))
        const destination = dialog.getByRole('searchbox')
        await destination.fill('浮橋接待亭')
        const match = dialog.locator('[data-faq-item="tour-3"]')
        await expect(match).toContainText('浮橋接待亭')
        await destination.press('ArrowDown')
        await expect(match).toBeFocused()
        await match.press('Enter')
        await use(dialog.locator('[data-faq-position-before]'))
      }
      await expect(position).toHaveValue('3')
      const preview = dialog.locator('[data-faq-position-preview]')
      const neighbors = [2, 43, 3]
      for (const [i, name] of ['previous', 'moving', 'next'].entries()) {
        const item = preview.locator('[data-faq-position-row="' + name + '"]')
        await expect(item).toContainText(question)
        await expect(item).toContainText(locations.get(neighbors[i]!)!)
      }
      await expect(apply).toBeEnabled()
      const layout = await dialog.evaluate((el) => ({
        width: el.clientWidth,
        overflow: Math.max(
          el.scrollWidth - el.clientWidth,
          document.documentElement.scrollWidth - innerWidth,
        ),
        height: el.getBoundingClientRect().height,
        screenHeight: innerHeight,
      }))
      expect(layout.overflow).toBeLessThanOrEqual(1)
      expect(layout.height).toBeLessThanOrEqual(layout.screenHeight)
      const buttonSize = (await apply.boundingBox())!
      if (touch) expect(buttonSize.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === (touch ? 'webkit' : 'chromium')) {
        await info.attach(touch ? 'faq-position-mobile' : 'faq-position-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      await use(apply)
      await expect(dialog).toHaveCount(0)
      await expect(fields.locator('[data-faq-position-status]')).toHaveText('已移至第 3 題')
      await expect(open).toBeFocused()
      await expect(answer).toHaveValue(answers[42]!)
      expect(await ids()).toEqual(changedOrder)
      const moved = details.nth(2)
      await expect(moved).toHaveAttribute('data-sigil-selected', '1')
      const selectedBounds = () =>
        moved.locator('summary').evaluate((el) => {
          const r = el.getBoundingClientRect()
          const frame = el.ownerDocument.defaultView!
          return {
            top: r.top,
            bottom: r.bottom,
            frameHeight: frame.innerHeight,
            visible: r.top >= 0 && r.bottom <= frame.innerHeight,
          }
        })
      await expect.poll(async () => (await selectedBounds()).visible).toBe(true)
      const afterMove = await selectedBounds()
      if (!touch && info.project.name === 'chromium')
        await info.attach('faq-position-canvas', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await use(fields.locator('[data-faq-review-back]'))
      await expect(search).toHaveValue('北棧橋')
      await expect(row).toContainText('3. ' + question)
      await expect(row).toBeFocused()
      if (touch) {
        await use(settings.getByRole('button', { name: '關閉面板', exact: true }))
        await use(button('更多工具'))
      }
      await use(button('復原'))
      expect(await ids()).toEqual(originalIds)
      await expect(button('復原')).toBeDisabled()
      await use(button('重做'))
      expect(await ids()).toEqual(changedOrder)
      const saved = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await use(button('存檔'))
      expect((await saved).status()).toBe(200)
      const stored: { revision: number; doc: SigilDoc } = await (
        await page.request.get('/sigil/pages/' + key)
      ).json()
      expect(stored.revision).toBe(2)
      const children = stored.doc.root.children![0]!.children!
      expect(children[0]!.id).toBe(faq.children![0]!.id)
      expect(children.filter((n) => n.tagName === 'details').map((n) => n.id)).toEqual(changedOrder)
      await page.reload()
      await expect(details).toHaveCount(63)
      expect(await ids()).toEqual(changedOrder)
      expect(await details.locator('p').allTextContents()).toEqual(changedAnswers)
      if (touch) await use(button('更多工具'))
      await use(button('匯出'))
      const download = page.waitForEvent('download')
      await use(page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }))
      const file = info.outputPath('cruise-guide.html')
      await (await download).saveAs(file)
      if (!touch && info.project.name === 'chromium')
        await info.attach('faq-positioned', { contentType: 'text/html', path: file })
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
        hasTouch: touch,
      })
      const requests: string[] = []
      try {
        await offline.route(/^https?:/, (route) => {
          requests.push(route.request().url())
          return route.abort()
        })
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(file).href)
        await offline.setOffline(true)
        const exported = reader.locator('[data-faq-accordion] > details')
        await expect(exported).toHaveCount(63)
        expect(await exported.locator('p').allTextContents()).toEqual(changedAnswers)
        for (const i of [1, 2, 3]) {
          const item = exported.nth(i)
          await use(item.locator('summary'))
          await expect(item).toHaveAttribute('open', '')
          expect(await item.locator('p').innerText()).toBe(changedAnswers[i])
        }
        expect(requests).toEqual([])
      } finally {
        await offline.close()
      }
      await info.attach('faq-position-result', {
        contentType: 'application/json',
        body: JSON.stringify({
          touch,
          from: 43,
          to: 3,
          neighbors,
          method: touch ? 'number' : 'search-answer-and-place-before',
          singleUndo: true,
          revision: stored.revision,
          checkedQuestions: 63,
          offlineHTTP: requests.length,
          afterMove,
          layout,
          applyHeight: buttonSize.height,
        }),
      })
    })
  })
}
