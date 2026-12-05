import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const draft: SigilDoc = {
  version: 1,
  meta: { title: '印刷工房開放日' },
  root: {
    id: 'highlights-page',
    type: 'section',
    children: [{ id: 'welcome', type: 'text', tagName: 'h1', content: '印刷工房開放日' }],
  },
}

const cardTitle = '看懂製作步驟'
const revisedTitle = '從紙材開始認識版畫'
const titles = [cardTitle, '完成自己的作品', '與同好交流']

function cardGeometry(section: Locator) {
  return section.getByRole('listitem').evaluateAll((cards) =>
    cards.map((card) => {
      const { left, top, right } = card.getBoundingClientRect()
      return { left, top, right }
    }),
  )
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控特色卡片' : '特色卡片的鍵盤操作', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 700 : 900 },
      hasTouch: touch,
    })

    test('預覽並插入，修改卡片後儲存及離線檢查版面', async ({ page, browser }, info) => {
      const key = touch ? 'highlights-touch' : 'highlights-keyboard'
      await seedEditorPage(page, key, draft)
      const button = (name: string, host: Pick<typeof page, 'getByRole'> | Locator = page) =>
        host.getByRole('button', { name, exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const tool = async (name: string) => {
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const region = (host: Pick<typeof page, 'getByRole'>) =>
        host.getByRole('region', { name: '特色卡片', exact: true })
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const inserted = region(frame)
      await use(button(touch ? '區塊' : '新增區塊'))
      const library = page.locator('.sigil-blocks-panel')
      await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('活動')
      await use(button('預覽 活動流程', library))
      const dialog = page.getByRole('dialog', { name: '區塊預覽', exact: true })
      const navigation = dialog.getByRole('group', { name: '瀏覽區塊結果', exact: true })
      const next = button('下一個結果', navigation)
      await expect(navigation.getByRole('note')).toContainText('1 / 2')
      await expect(button('上一個結果', navigation)).toBeDisabled()
      await expect(
        dialog.frameLocator('iframe').getByRole('heading', { name: '活動流程', exact: true }),
      ).toBeVisible()
      await use(button('手機', dialog))
      await use(next)
      await expect(navigation.getByRole('note')).toContainText('2 / 2')
      await expect(next).toBeDisabled()
      if (!touch) await expect(next).toBeFocused()
      await expect(button('手機', dialog)).toHaveAttribute('aria-pressed', 'true')
      if (touch) {
        await expect(navigation).toBeInViewport({ ratio: 1 })
        for (const control of [button('上一個結果', navigation), next]) {
          const bounds = (await control.boundingBox())!
          expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
        }
      }
      const preview = region(dialog.frameLocator('iframe'))
      await expect(preview.getByRole('heading', { level: 2 })).toHaveText('活動亮點')
      await expect(preview.getByRole('heading', { level: 3 })).toHaveText(titles)
      await expect(inserted).toHaveCount(0)
      for (const [device, columns] of [
        ['桌面', 3],
        ['手機', 1],
      ] as const) {
        await use(button(device, dialog))
        await expect
          .poll(async () => new Set((await cardGeometry(preview)).map((r) => r.left)).size)
          .toBe(columns)
        if (info.project.name === 'chromium' && device === (touch ? '手機' : '桌面'))
          await info.attach(touch ? 'highlights-preview-touch' : 'highlights-preview-desktop', {
            body: await page.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          })
      }
      await use(button('插入區塊', dialog))
      await expect(dialog).toBeHidden()
      await expect(inserted).toHaveCount(1)
      await expect(frame.getByRole('heading', { name: '活動流程', exact: true })).toHaveCount(0)
      const drawer = page.locator('[data-compact-panel="blocks"]')
      if (touch && (await button('關閉面板', drawer).isVisible()))
        await use(button('關閉面板', drawer))
      const heading = inserted.getByRole('heading', { name: cardTitle, exact: true })
      await heading.scrollIntoViewIfNeeded()
      const box = (await heading.boundingBox())!
      const x = box.x + 8
      const y = box.y + box.height / 2
      if (touch) await page.touchscreen.tap(x, y)
      else await page.mouse.click(x, y)
      await expect(heading).toHaveAttribute('data-sigil-selected', '1')
      const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
      await use(button('編輯文字', toolbar))
      await frame.locator('[contenteditable=true]').fill(revisedTitle)
      await use(button('完成編輯', page.getByRole('group', { name: '正在編輯文字' })))
      await expect(inserted.getByRole('heading', { level: 3 })).toHaveText([
        revisedTitle,
        ...titles.slice(1),
      ])

      const saved = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      const response = await saved
      expect(response.status(), response.ok() ? undefined : await response.text()).toBe(200)
      await page.reload()
      await expect(inserted.getByRole('heading', { level: 3 })).toHaveText([
        revisedTitle,
        ...titles.slice(1),
      ])
      if (info.project.name === 'chromium' && touch)
        await info.attach('highlights-320-canvas', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await tool('匯出')
      const download = page.waitForEvent('download')
      await use(button('下載 .html', page.getByRole('dialog')))
      const file = info.outputPath('highlights.html')
      await (await download).saveAs(file)
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width: touch ? 320 : 1440, height: 850 },
      })
      try {
        const requests: string[] = []
        await offline.route(/^https?:/, (route) => {
          requests.push(route.request().url())
          return route.abort()
        })
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(file).href)
        await offline.setOffline(true)
        const exported = region(reader)
        await expect(exported.getByRole('heading', { level: 3 })).toHaveText([
          revisedTitle,
          ...titles.slice(1),
        ])
        const cards = await cardGeometry(exported)
        expect(new Set(cards.map((r) => r.left)).size).toBe(touch ? 1 : 3)
        expect(cards.every((card) => card.right <= (touch ? 320 : 1440))).toBe(true)
        if (touch) expect(new Set(cards.map((r) => r.top)).size).toBe(3)
        if (info.project.name === 'chromium')
          await info.attach(touch ? 'highlights-offline-320' : 'highlights-offline-desktop', {
            body: await reader.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          })
        if (!touch) {
          await reader.setViewportSize({ width: 768, height: 850 })
          const tabletCards = await cardGeometry(exported)
          expect(new Set(tabletCards.map((r) => r.left)).size).toBe(2)
          await reader.setViewportSize({ width: 1440, height: 850 })
          await exported.evaluate((section) => {
            section.parentElement!.style.width = '340px'
          })
          const narrowCards = await cardGeometry(exported)
          expect(new Set(narrowCards.map((r) => r.left)).size).toBe(1)
          expect(new Set(narrowCards.map((r) => r.top)).size).toBe(3)
        }
        expect(requests).toEqual([])
      } finally {
        await offline.close()
      }
    })
  })
}
