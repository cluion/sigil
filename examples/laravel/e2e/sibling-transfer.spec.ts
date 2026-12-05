import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { childComponentIds, seedEditorPage } from './support/editor-page.js'

const activity: SigilDoc = {
  version: 1,
  meta: { title: '陶藝週末' },
  root: {
    id: 'page',
    type: 'section',
    name: '陶藝週末',
    style: { padding: '16px' },
    children: [
      {
        id: 'source',
        type: 'section',
        name: '上午場次',
        attributes: { id: 'morning' },
        children: [
          {
            id: 'link',
            type: 'button',
            name: '閱讀詳情',
            tagName: 'a',
            content: '閱讀詳情',
            attributes: { id: 'read-details', href: '#session-details' },
          },
          { id: 'note', type: 'text', tagName: 'p', content: '編輯備註' },
          {
            id: 'card',
            type: 'section',
            tagName: 'article',
            name: '場次詳情',
            children: [
              {
                id: 'title',
                type: 'text',
                tagName: 'h2',
                content: '手拉坯體驗',
                attributes: { id: 'session-details' },
              },
              {
                id: 'back',
                type: 'button',
                tagName: 'a',
                content: '回到詳情連結',
                attributes: { href: '#read-details' },
              },
            ],
            responsiveStyles: { mobile: { padding: '12px' } },
          },
        ],
      },
      {
        id: 'destination',
        type: 'section',
        name: '活動側欄',
        attributes: { id: 'sidebar' },
        children: [
          { id: 'intro', type: 'text', tagName: 'h2', content: '參加須知' },
          {
            id: 'end',
            type: 'text',
            name: '交通方式',
            tagName: 'p',
            content: '公車 8 號',
            attributes: { id: 'session-details-copy' },
          },
        ],
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控複製' : '桌面鍵盤搬移', () => {
    test.use({
      viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('跨容器傳送兩個不相鄰元件，單次復原並保留離線頁內連結', async ({
      page,
      browser,
    }, info) => {
      const key = touch ? 'sibling-copy' : 'sibling-move'
      await seedEditorPage(page, key, activity)
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const source = canvas.locator('#morning')
      const destination = canvas.locator('#sidebar')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (node: Locator) => (touch ? node.tap() : node.press('Enter'))
      if (touch) {
        const link = source.getByRole('link', { name: '閱讀詳情', exact: true })
        await link.scrollIntoViewIfNeeded()
        const bounds = (await link.boundingBox())!
        await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
        await expect(link).toHaveAttribute('data-sigil-selected', '1')
        await button('移動元件').tap()
      } else {
        const layers = page.getByRole('tree', { name: '圖層', exact: true })
        for (const name of ['陶藝週末', '上午場次']) {
          const row = layers.getByRole('treeitem', { name, exact: true })
          if ((await row.getAttribute('aria-expanded')) === 'false') await row.press('ArrowRight')
        }
        const card = layers.getByRole('treeitem', { name: '場次詳情', exact: true })
        await card.press('Enter')
        await card.press('Shift+F10')
        await page.getByRole('menuitem', { name: '移動元件', exact: true }).press('Enter')
      }
      const move = page.getByRole('dialog', { name: '移動元件', exact: true })
      const members = move.getByRole('button', { name: '一起選取同層元件' })
      await activate(members)
      const anchorName = touch ? '閱讀詳情' : '場次詳情'
      const extra = touch ? '場次詳情' : '閱讀詳情'
      const anchor = move.getByRole('checkbox', { name: anchorName, exact: true })
      await expect(anchor).toBeChecked()
      await expect(anchor).toBeDisabled()
      const memberSearch = move.getByRole('searchbox', { name: '搜尋同層元件' })
      await memberSearch.fill(extra)
      const member = move.getByRole('checkbox', { name: extra, exact: true })
      if (touch) await member.tap()
      else await member.press('Space')
      await memberSearch.fill('')
      await expect(member).toBeChecked()
      await expect(move.getByRole('checkbox', { name: '編輯備註', exact: true })).not.toBeChecked()
      await expect(move.getByRole('status')).toContainText('已選 2 個元件')
      if (info.project.name === 'chromium') {
        await info.attach('sibling-transfer-' + (touch ? 'mobile-picker' : 'desktop-picker'), {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      await activate(members)
      if (touch) await move.getByRole('radio', { name: '建立副本', exact: true }).tap()
      const dialog = touch ? page.getByRole('dialog', { name: '複製到指定位置' }) : move
      await expect(
        dialog
          .getByRole('combobox', { name: '目的地', exact: true })
          .locator('option[value="card"]'),
      ).toHaveCount(0)
      await dialog.getByRole('searchbox', { name: '搜尋目的地', exact: true }).fill('活動側欄')
      await dialog
        .getByRole('combobox', { name: '目的地', exact: true })
        .selectOption('destination')
      await dialog.getByRole('combobox', { name: '插入位置', exact: true }).selectOption('before')
      await dialog
        .getByRole('combobox', { name: '放在這個元件之前', exact: true })
        .selectOption('end')
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      await expect(destination.locator(':scope > *')).toHaveCount(2)
      if (touch && info.project.name === 'chromium') {
        await info.attach('sibling-transfer-mobile-confirm', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      await activate(dialog.getByRole('button', { name: touch ? '建立副本' : '移動', exact: true }))
      await expect(dialog).toBeHidden()
      const link = destination.locator(':scope > a')
      const card = destination.locator(':scope > article')
      const title = card.locator('h2')
      await expect(link).toHaveText('閱讀詳情')
      await expect(title).toHaveText('手拉坯體驗')
      const selection = touch ? link : card
      await expect(selection).toHaveAttribute('data-sigil-selected', '1')
      const linkId = (await link.getAttribute('data-sigil-id'))!
      const cardId = (await card.getAttribute('data-sigil-id'))!
      const titleId = (await title.getAttribute('id'))!
      const linkAnchor = (await link.getAttribute('id'))!
      if (touch) {
        expect([linkId, cardId]).not.toContain('link')
        expect([linkId, cardId]).not.toContain('card')
        expect(['session-details', 'session-details-copy']).not.toContain(titleId)
        expect(linkAnchor).not.toBe('read-details')
        await expect(source.locator(':scope > a')).toHaveAttribute('href', '#session-details')
        await expect(source.locator('article a')).toHaveAttribute('href', '#read-details')
      } else {
        expect([linkId, cardId, linkAnchor, titleId]).toEqual([
          'link',
          'card',
          'read-details',
          'session-details',
        ])
      }
      await expect(link).toHaveAttribute('href', '#' + titleId)
      await expect(card.locator('a')).toHaveAttribute('href', '#' + linkAnchor)
      const sourceAfter = touch ? ['link', 'note', 'card'] : ['note']
      const destinationAfter = ['intro', linkId, cardId, 'end']
      expect(await childComponentIds(source)).toEqual(sourceAfter)
      expect(await childComponentIds(destination)).toEqual(destinationAfter)
      if (touch) await button('更多工具').tap()
      await activate(button('復原'))
      expect(await childComponentIds(source)).toEqual(['link', 'note', 'card'])
      expect(await childComponentIds(destination)).toEqual(['intro', 'end'])
      await expect(button('復原')).toBeDisabled()
      await activate(button('重做'))
      expect(await childComponentIds(destination)).toEqual(destinationAfter)
      expect(await childComponentIds(source)).toEqual(sourceAfter)
      const write = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await activate(button('存檔'))
      expect((await write).status()).toBe(200)
      await expect(button('存檔')).toBeDisabled()
      const state: { revision: number; doc: SigilDoc } = await (
        await page.request.get('/sigil/pages/' + key)
      ).json()
      expect(state.revision).toBe(2)
      const [savedSource, savedDestination] = state.doc.root.children!
      expect(savedSource!.children!.map((n) => n.id)).toEqual(sourceAfter)
      expect(savedDestination!.children!.map((n) => n.id)).toEqual(destinationAfter)
      expect(savedDestination!.children![2]!.responsiveStyles).toEqual({
        mobile: { padding: '12px' },
      })
      await page.reload()
      await expect(link).toHaveAttribute('href', '#' + titleId)
      expect(await childComponentIds(source)).toEqual(sourceAfter)
      expect(await childComponentIds(destination)).toEqual(destinationAfter)
      if (touch) await button('更多工具').tap()
      await activate(button('匯出'))
      const downloading = page.waitForEvent('download')
      await activate(
        page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }),
      )
      const html = info.outputPath('weekend-sessions.html')
      await (await downloading).saveAs(html)
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'sibling-transfer-copy' : 'sibling-transfer-move', {
          contentType: 'text/html',
          path: html,
        })
      }
      const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
      const requests: string[] = []
      try {
        await reader.route(/^https?:/, (r) => {
          requests.push(r.request().url())
          return r.abort()
        })
        const exported = await reader.newPage()
        await exported.goto(pathToFileURL(html).href)
        await reader.setOffline(true)
        const groups = touch
          ? [
              ['#morning', 'session-details', 'read-details'],
              ['#sidebar', titleId, linkAnchor],
            ]
          : [['#sidebar', titleId, linkAnchor]]
        for (const [selector, heading, anchor] of groups) {
          const parent = exported.locator(selector!)
          await parent.locator(':scope > a').click()
          await expect(parent.locator('h2:target')).toHaveAttribute('id', heading!)
          await parent.locator('article a').click()
          await expect(parent.locator('a:target')).toHaveAttribute('id', anchor!)
        }
        expect(requests).toEqual([])
      } finally {
        await reader.close()
      }
      await info.attach('sibling-order', {
        contentType: 'application/json',
        body: JSON.stringify({
          mode: touch ? 'copy' : 'move',
          sourceAfter,
          destinationAfter,
          titleId,
          linkAnchor,
          savedRevision: state.revision,
          offlineRequests: requests.length,
          oneUndo: true,
          oneRedo: true,
        }),
      })
    })
  })
}

const numbered = (n: number) => String(n).padStart(2, '0')
const entry = (id: string, content: string) => ({ id, type: 'text', tagName: 'p', content })
const sessionCards = Array.from({ length: 45 }, (_, i) => {
  const number = numbered(i + 1)
  return {
    id: 'session-' + number,
    type: 'section',
    name: '場次卡',
    tagName: 'article',
    children: [{ ...entry('heading-' + number, '手作場次 ' + number), tagName: 'h3' }],
  }
})
const sourceItems = [
  entry('welcome', '報到方式'),
  entry('help', '服務桌'),
  entry('skip', '主辦人筆記'),
  ...sessionCards,
  { ...entry('fixed', '固定分隔'), locked: true },
  { ...sessionCards[0]!, id: 'encore', children: [entry('encore-heading', '手作場次 加場')] },
]
const market: SigilDoc = {
  version: 1,
  meta: { title: '週末手作市集' },
  root: {
    id: 'market',
    type: 'section',
    name: '週末手作市集',
    children: [
      {
        id: 'from',
        type: 'section',
        name: '本週議程',
        attributes: { id: 'schedule' },
        children: sourceItems,
      },
      {
        id: 'to',
        type: 'section',
        name: '週日議程',
        attributes: { id: 'sunday' },
        children: [entry('opening', '開場')],
      },
    ],
  },
}
const chosen = sourceItems.filter(
  (item) =>
    item.id === 'welcome' ||
    item.id === 'help' ||
    (item.id.startsWith('session-') && item.id !== 'session-07'),
)
const chosenTitles = [
  '報到方式',
  '服務桌',
  ...sessionCards
    .filter((card) => card.id !== 'session-07')
    .map((card) => card.children[0]!.content),
]
const chosenIds = new Set(chosen.map((n) => n.id))

for (const touch of [false, true]) {
  test.describe(touch ? '窄螢幕場次複製' : '鍵盤場次搬移', () => {
    test.use({
      viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })
    test('搜尋同名卡片的場次標題，跨頁加選與排除後一次儲存', async ({ page, browser }, info) => {
      const key = touch ? 'market-copy' : 'market-move'
      await seedEditorPage(page, key, market)
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const source = canvas.locator('#schedule')
      const target = canvas.locator('#sunday')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      if (touch) {
        const anchor = source.getByText('報到方式', { exact: true })
        await anchor.scrollIntoViewIfNeeded()
        const box = (await anchor.boundingBox())!
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
        await button('移動元件').tap()
      } else {
        const layers = page.getByRole('tree', { name: '圖層', exact: true })
        const section = layers.getByRole('treeitem', { name: '本週議程', exact: true })
        if ((await section.getAttribute('aria-expanded')) === 'false')
          await section.press('ArrowRight')
        const anchor = layers.getByRole('treeitem', { name: '報到方式', exact: true })
        await anchor.press('Enter')
        await anchor.press('Shift+F10')
        await page.getByRole('menuitem', { name: '移動元件', exact: true }).press('Enter')
      }
      const dialog = page.getByRole('dialog')
      async function actionBounds() {
        const actions = dialog.locator('.sigil-move-actions button')
        const box = (await dialog.boundingBox())!
        const sizes = []
        for (const item of await actions.all()) {
          await expect(item).toBeInViewport({ ratio: 1 })
          const rect = (await item.boundingBox())!
          expect(rect.y).toBeGreaterThanOrEqual(box.y)
          expect(rect.y + rect.height).toBeLessThanOrEqual(box.y + box.height)
          sizes.push({ label: await item.textContent(), y: rect.y, height: rect.height })
        }
        return sizes
      }
      const siblings = dialog.getByRole('button', { name: '一起選取同層元件' })
      await activate(siblings)
      const check = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      await check(dialog.getByRole('checkbox', { name: '服務桌', exact: true }))
      const search = dialog.getByRole('searchbox', { name: '搜尋同層元件' })
      await search.fill('手作場次')
      const boxes = dialog.getByRole('checkbox')
      await expect(boxes).toHaveCount(40)
      await expect(boxes.first()).toHaveAccessibleDescription(/手作場次 01/)
      await activate(dialog.getByRole('button', { name: '選取所有相符項目（45）', exact: true }))
      await expect(dialog.getByRole('status')).toContainText('已選 47 個元件')
      const review = dialog.getByRole('button', { name: '只看已選（47）', exact: true })
      const searchActions = await actionBounds()
      if (info.project.name === 'chromium')
        await info.attach('bulk-' + (touch ? 'mobile-search' : 'desktop-search'), {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await activate(review)
      await expect(search).toBeHidden()
      await expect(dialog.getByRole('checkbox', { name: '服務桌', exact: true })).toBeChecked()
      await expect(dialog.getByRole('checkbox', { name: '報到方式', exact: true })).toBeDisabled()
      await activate(dialog.getByRole('button', { name: '顯示更多同層元件' }))
      await expect(boxes).toHaveCount(47)
      const last = dialog.locator('input[value="session-45"]')
      await expect(last).toBeChecked()
      await expect(last).toHaveAccessibleDescription(/手作場次 45/)
      const excluded = dialog.locator('input[value="session-07"]')
      await expect(excluded).toHaveAccessibleDescription(/手作場次 07/)
      await check(excluded)
      await expect(excluded).toHaveCount(0)
      await expect(dialog.getByRole('status')).toContainText('已選 46 個元件')
      await expect(dialog.locator('.sigil-move-review-count')).toHaveText('已選 46 個元件')
      await expect(dialog.locator('input[value="encore"]')).toHaveCount(0)
      const back = dialog.getByRole('button', { name: '返回同層清單', exact: true })
      const reviewActions = await actionBounds()
      if (info.project.name === 'chromium') {
        await back.scrollIntoViewIfNeeded()
        await info.attach('bulk-' + (touch ? 'mobile-review' : 'desktop-review'), {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      await activate(back)
      await expect(search).toHaveValue('手作場次')
      await expect(boxes).toHaveCount(40)
      await expect(excluded).not.toBeChecked()
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      await activate(siblings)
      if (touch) await dialog.getByRole('radio', { name: '建立副本', exact: true }).tap()
      await dialog.getByRole('combobox', { name: '目的地', exact: true }).selectOption('to')
      const originalIds = sourceItems.map((n) => n.id)
      expect(await childComponentIds(source)).toEqual(originalIds)
      expect(await childComponentIds(target)).toEqual(['opening'])
      await activate(dialog.getByRole('button', { name: touch ? '建立副本' : '移動', exact: true }))
      await expect(dialog).toBeHidden()
      const after = await childComponentIds(target)
      expect(after).toHaveLength(47)
      expect(new Set(after).size).toBe(47)
      if (touch) expect(after.every((id) => id && !originalIds.includes(id))).toBe(true)
      else expect(after).toEqual(['opening', ...chosen.map((n) => n.id)])
      const sourceAfter = touch ? originalIds : originalIds.filter((id) => !chosenIds.has(id))
      expect(await childComponentIds(source)).toEqual(sourceAfter)
      await expect(target.locator(':scope > *')).toHaveText(['開場', ...chosenTitles])
      await expect(target.locator('[data-sigil-selected="1"]')).toHaveText('報到方式')
      if (touch) await button('更多工具').tap()
      await activate(button('復原'))
      expect(await childComponentIds(target)).toEqual(['opening'])
      expect(await childComponentIds(source)).toEqual(originalIds)
      await expect(button('復原')).toBeDisabled()
      await activate(button('重做'))
      expect(await childComponentIds(target)).toEqual(after)
      expect(await childComponentIds(source)).toEqual(sourceAfter)
      const saved = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await activate(button('存檔'))
      expect((await saved).status()).toBe(200)
      const state: { revision: number; doc: SigilDoc } = await (
        await page.request.get('/sigil/pages/' + key)
      ).json()
      expect(state.revision).toBe(2)
      expect(state.doc.root.children![1]!.children!.map((n) => n.id)).toEqual(after)
      await page.reload()
      await expect(target.locator(':scope > *')).toHaveText(['開場', ...chosenTitles])
      expect(await childComponentIds(source)).toEqual(sourceAfter)
      expect(await childComponentIds(target)).toEqual(after)
      if (touch) await button('更多工具').tap()
      await activate(button('匯出'))
      const download = page.waitForEvent('download')
      await activate(
        page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }),
      )
      const html = info.outputPath('market.html')
      await (await download).saveAs(html)
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
      })
      const requests: string[] = []
      try {
        await offline.route(/^https?:/, (route) => {
          requests.push(route.request().url())
          return route.abort()
        })
        const published = await offline.newPage()
        await published.goto(pathToFileURL(html).href)
        await offline.setOffline(true)
        await expect(published.locator('#sunday > *')).toHaveText(['開場', ...chosenTitles])
        await expect(published.locator('#schedule')).toContainText('手作場次 加場')
        await expect(published.locator('#schedule')).toContainText('手作場次 07')
        expect(requests).toEqual([])
      } finally {
        await offline.close()
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'bulk-copy' : 'bulk-move', {
          contentType: 'text/html',
          path: html,
        })
      await info.attach('selection', {
        contentType: 'application/json',
        body: JSON.stringify({
          mode: touch ? 'copy' : 'move',
          eligibleMatches: 45,
          initiallyMounted: 40,
          selectedAfterOneBulkAction: 47,
          confirmed: chosenTitles,
          savedRevision: state.revision,
          offlineOrderVerified: true,
          searchActions,
          reviewActions,
        }),
      })
    })
  })
}
