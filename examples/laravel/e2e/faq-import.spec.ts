import { pathToFileURL } from 'node:url'
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const title = '山林散步日'
const original = { question: '何時報到？', answer: '上午九點在入口集合。' }
const document: SigilDoc = {
  version: 1,
  meta: { title },
  root: {
    id: 'page',
    name: title,
    type: 'section',
    children: [
      {
        id: 'faq',
        name: '折疊式 FAQ',
        type: 'section',
        attributes: { 'data-faq-accordion': 'true' },
        children: [
          { id: 'heading', type: 'text', tagName: 'h2', content: '行前問答' },
          {
            id: 'first',
            type: 'section',
            tagName: 'details',
            children: [
              { id: 'q', type: 'text', tagName: 'summary', content: original.question },
              { id: 'a', type: 'text', tagName: 'p', content: original.answer },
            ],
          },
        ],
      },
    ],
  },
}

test('輸入預覽頁碼後第一次點擊就加入整批', async ({ page }) => {
  await seedEditorPage(page, 'faq-page-and-apply', document)
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  const root = tree.getByRole('treeitem', { name: title, exact: true })
  if ((await root.getAttribute('aria-expanded')) === 'false') await root.press('ArrowRight')
  await tree.getByRole('treeitem', { name: '折疊式 FAQ', exact: true }).click()
  const pairs = Array.from({ length: 13 }, (_, i) => '場次 ' + (i + 1) + '？\t請到服務台。')
  const group = page.frameLocator('iframe[title="編輯畫布"]').locator('[data-faq-accordion]')
  for (const pressEnter of [true, false]) {
    await page.getByRole('button', { name: '批次加入問答', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '批次加入問答' })
    await dialog.getByRole('textbox', { name: '問答內容' }).fill(pairs.join('\n'))
    const pageNumber = dialog.getByRole('spinbutton', { name: '預覽頁碼' })
    await pageNumber.fill('3')
    if (pressEnter) {
      await pageNumber.press('Enter')
      await expect(dialog.locator('[data-faq-import-preview] li')).toHaveCount(1)
    }
    await dialog.getByRole('button', { name: '加入 13 組問答' }).click()
    await expect(dialog).toBeHidden()
    await expect(group.locator(':scope > details > summary').last()).toHaveText('場次 13？')
    await page.getByRole('button', { name: '復原', exact: true }).click()
    await expect(group.locator(':scope > details')).toHaveCount(1)
  }
})

async function pasteInto(field: Locator, page: Page, text: string) {
  const source = await page.context().newPage()
  try {
    await source.setContent('<textarea aria-label="貼上來源"></textarea>')
    const input = source.getByRole('textbox', { name: '貼上來源' })
    await input.fill(text)
    await input.press('ControlOrMeta+a')
    await input.press('ControlOrMeta+c')
  } finally {
    await source.close()
    await page.bringToFront()
  }
  await field.press('ControlOrMeta+v')
  await expect(field).toHaveValue(text)
}

for (const touch of [false, true]) {
  test.describe(touch ? '手機批次加入問答' : '桌面鍵盤批次加入問答', () => {
    test.use({
      viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })
    test('從貼上的資料核對題答，一次加入，存檔重開並離線閱讀', async ({ page, browser }, info) => {
      const key = touch ? 'faq-batch-text' : 'faq-batch-table'
      const action = (name: string) => page.getByRole('button', { name, exact: true })
      const use = (target: Locator) => (touch ? target.tap() : target.press('Enter'))
      const added = [
        {
          question: touch ? '下雨如何集合？' : '下雨如何集合？\n戶外場次',
          answer: '到入口集合。\n依指示換穿雨衣。',
        },
        {
          question: '可攜帶什麼？',
          answer: touch ? '帶水壺與帽子。' : '攜帶標示 "飲用水" 的水壺。',
        },
      ]
      const cell = (value: string) => '"' + value.replaceAll('"', '""') + '"'
      const text = touch
        ? added.map(({ question, answer }) => question + '\n' + answer).join('\n\n')
        : added.map(({ question, answer }) => cell(question) + '\t' + cell(answer)).join('\n')
      const expected = [original, ...added]
      await seedEditorPage(page, key, document)
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const group = frame.locator('[data-faq-accordion]')
      const details = group.locator(':scope > details')
      const settings = page.locator('[data-compact-panel="settings"]')
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      if (touch) await action('圖層／設定').tap()
      const root = tree.getByRole('treeitem', { name: title, exact: true })
      if ((await root.getAttribute('aria-expanded')) === 'false') {
        if (touch) await root.locator('[data-layer-action="toggle"]').tap()
        else await root.press('ArrowRight')
      }
      await use(tree.getByRole('treeitem', { name: '折疊式 FAQ', exact: true }))
      const open = action('批次加入問答')
      await use(open)
      const dialog = page.getByRole('dialog', { name: '批次加入問答', exact: true })
      const field = dialog.getByRole('textbox', { name: '問答內容', exact: true })
      const apply = dialog.locator('[data-faq-import-apply]')
      await expect(field).toBeFocused()
      await expect(apply).toBeDisabled()
      await field.fill('行李放哪裡？\t放在寄放櫃。\n預約方式？\t')
      await expect(apply).toBeDisabled()
      await expect(dialog).toContainText(/第\s*2\s*行/)
      await use(dialog.getByRole('button', { name: '前往錯誤行', exact: true }))
      await expect(field).toBeFocused()
      expect(
        await field.evaluate((input: HTMLTextAreaElement) =>
          input.value.slice(input.selectionStart, input.selectionEnd),
        ),
      ).toBe('預約方式？\t')
      await expect(details).toHaveCount(1)
      if (touch) await dialog.getByRole('button', { name: '取消', exact: true }).tap()
      else await field.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(open).toBeFocused()
      await expect(details).toHaveCount(1)

      await use(open)
      await expect(field).toHaveValue('')
      await pasteInto(field, page, text)
      const previews = dialog.locator('[data-faq-import-preview] li')
      await expect(previews).toHaveCount(2)
      for (const [index, pair] of added.entries()) {
        await expect(previews.nth(index)).toContainText(pair.question)
        await expect(previews.nth(index)).toContainText(pair.answer)
      }
      await expect(apply).toHaveAccessibleName('加入 2 組問答')
      await expect(details).toHaveCount(1)
      await expect(apply).toBeInViewport()
      const overflow = await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)
      expect(overflow).toBeLessThanOrEqual(1)
      if (info.project.name === (touch ? 'webkit' : 'chromium')) {
        await info.attach(touch ? 'faq-mobile' : 'faq-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      await use(apply)
      await expect(details).toHaveCount(3)
      const firstNew = page.locator('.sigil-faq-questions [data-faq-item]').nth(1)
      await expect(firstNew).toBeFocused()
      await use(firstNew)
      const inspector = page.locator('.sigil-inspector')
      await expect(inspector.getByRole('textbox', { name: '問題', exact: true })).toHaveValue(
        added[0]!.question,
      )
      await expect(inspector.getByRole('textbox', { name: '答案', exact: true })).toHaveValue(
        added[0]!.answer,
      )
      await use(action('返回問答清單'))
      const ids = await details.evaluateAll((nodes) =>
        nodes.map((n) => n.getAttribute('data-sigil-id')),
      )
      expect(new Set(ids).size).toBe(3)
      if (touch) {
        await settings.getByRole('button', { name: '關閉面板', exact: true }).tap()
        await action('更多工具').tap()
      }
      await use(action('復原'))
      await expect(details.locator('summary')).toHaveText([original.question])
      await expect(action('復原')).toBeDisabled()
      await use(action('重做'))
      await expect(details.locator('summary')).toHaveText(expected.map((p) => p.question))
      const saved = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await use(action('存檔'))
      expect((await saved).status()).toBe(200)
      await expect(action('存檔')).toBeDisabled()
      const stored: { revision: number; doc: SigilDoc } = await (
        await page.request.get('/sigil/pages/' + key)
      ).json()
      expect(stored.revision).toBe(2)
      const pairs = stored.doc.root.children![0]!.children!.filter((n) => n.tagName === 'details')
      expect(pairs.map((n) => n.id)).toEqual(ids)
      expect(
        pairs.map((n) => ({ question: n.children![0]!.content, answer: n.children![1]!.content })),
      ).toEqual(expected)
      await page.reload()
      await expect(details.locator('summary')).toHaveText(expected.map((p) => p.question))
      await expect(details.locator('p')).toHaveText(expected.map((p) => p.answer))
      if (touch) await action('更多工具').tap()
      await use(action('匯出'))
      const download = page.waitForEvent('download')
      await use(page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }))
      const file = info.outputPath('faq.html')
      await (await download).saveAs(file)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'faq-text' : 'faq-table', {
          path: file,
          contentType: 'text/html',
        })
      const reader = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
        hasTouch: touch,
      })
      const requests: string[] = []
      try {
        await reader.route(/^https?:/, (route) => {
          requests.push(route.request().url())
          return route.abort()
        })
        const offline = await reader.newPage()
        await offline.goto(pathToFileURL(file).href)
        await reader.setOffline(true)
        const items = offline.locator('[data-faq-accordion] > details')
        await expect(items).toHaveCount(3)
        for (const [index, pair] of expected.entries()) {
          const item = items.nth(index)
          const question = item.locator('summary')
          expect(await question.innerText()).toBe(pair.question)
          await use(question)
          await expect(item).toHaveAttribute('open', '')
          expect(await item.locator('p').innerText()).toBe(pair.answer)
          await use(question)
          await expect(item).not.toHaveAttribute('open', '')
        }
        expect(requests).toEqual([])
      } finally {
        await reader.close()
      }
      await info.attach('faq-results', {
        contentType: 'application/json',
        body: JSON.stringify({
          clipboardMode: touch ? 'plain text' : 'quoted TSV',
          expected,
          previewCount: 2,
          dialogOverflow: overflow,
          ids,
          revision: stored.revision,
          singleUndoRedo: true,
          offlineRequests: requests.length,
        }),
      })
    })
  })
}
