import { expect, test, type Locator } from '@playwright/test'
import { findNode, type ComponentNode, type SigilDoc } from '@cluion/sigil-core'
import { layerActions, seedEditorPage } from './support/editor-page.js'

const title = '陶藝工房開放日'
const link = (id: string, content: string): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'a',
  content,
  attributes: { href: '#agenda' },
  style: { display: 'block', padding: '10px' },
})
const draft: SigilDoc = {
  version: 1,
  meta: { title },
  root: {
    id: 'page',
    type: 'section',
    children: [
      { id: 'title', type: 'text', tagName: 'h1', content: title },
      {
        id: 'registration',
        type: 'section',
        name: '報名資料',
        children: [
          link('reserve', '參加正取'),
          { id: 'note', type: 'text', tagName: 'p', content: '名額有限，請先預約' },
          link('waitlist', '登記候補'),
          { id: 'fence', type: 'text', tagName: 'p', content: '工作人員區', locked: true },
          link('staff', '查閱值班表'),
        ],
      },
      { id: 'items', type: 'section', children: [link('other', '查看其他課程')] },
      {
        id: 'agenda',
        type: 'text',
        tagName: 'h2',
        content: '本日議程',
        attributes: { id: 'agenda' },
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 選取同類圖層' : '桌面選取同類圖層', () => {
    test.use({
      viewport: touch ? { width: 320, height: 740 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('從圖層搜尋選取同層相符連結，核對後只複製並儲存保留的圖層', async ({ page }, info) => {
      const doc = structuredClone(draft)
      for (const [id, text] of [
        ['reserve', '活動正取報名'],
        ['waitlist', '活動候補報名'],
        ['note', '活動報名須知'],
        ['other', '其他場活動報名'],
        ['staff', '工作人員活動報名'],
      ] as const)
        findNode(doc.root, id)!.content = text
      findNode(doc.root, 'registration')!.children!.splice(3, 0, link('observer', '活動旁聽報名'))
      const key = 'select-layer-search-' + (touch ? 'touch' : 'keyboard')
      await seedEditorPage(page, key, doc)
      const act = (target: Locator) => (touch ? target.tap() : target.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      const row = (id: string) => tree.locator(`[role="treeitem"][data-layer-id="${id}"]`)
      const drawer = page.locator('[data-compact-panel="settings"]')
      const search = page.getByRole('searchbox', { name: '搜尋圖層', exact: true })
      const kind = page.getByRole('combobox', { name: '元件類型', exact: true })
      const action = page.getByRole('button', { name: '選取同層相符（3）', exact: true })
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => canvas.locator(`[data-sigil-id="${id}"]`)
      const links = node('registration').locator('a[href="#agenda"]')
      if (touch) await act(button('圖層／設定'))
      if ((await row('registration').getAttribute('aria-expanded')) === 'false') {
        if (touch)
          await row('registration').getByRole('button', { name: '展開子圖層 · 報名資料' }).tap()
        else await row('registration').press('ArrowRight')
      }
      await act(touch ? row('note').locator('.sigil-layer-label') : row('note'))
      await expect(node('note')).toHaveAttribute('data-sigil-selected', '1')
      if (touch) await act(drawer.getByRole('button', { name: '圖層', exact: true }))
      await search.fill('報名')
      await kind.selectOption('link')
      await expect(page.locator('[data-layer-result]')).toHaveCount(5)
      await expect(action).toHaveAccessibleDescription('以「活動報名須知」為基準')
      if (touch) expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'matching-siblings-mobile' : 'matching-siblings-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await act(action)
      await expect(
        tree.getByRole('treeitem', { selected: true }).locator('.sigil-layer-label'),
      ).toHaveText(['活動正取報名', '活動候補報名', '活動旁聽報名'])
      await expect(row('reserve')).toBeFocused()
      await expect(button('存檔')).toBeDisabled()
      await act(button('返回搜尋結果'))
      await expect(search).toHaveValue('報名')
      await expect(kind).toHaveValue('link')
      await expect(action).toBeFocused()
      await act(action)
      const actions = layerActions(page, act)
      const review = page.getByRole('dialog', { name: '核對所選圖層', exact: true })
      const reviewSearch = review.getByRole('searchbox', { name: '搜尋所選圖層', exact: true })
      const reserve = review.getByRole('checkbox', { name: '活動正取報名', exact: true })
      const selectedRows = tree
        .getByRole('treeitem', { selected: true })
        .locator('.sigil-layer-label')
      async function excludeReserve() {
        await actions.choose('核對所選圖層')
        await expect(reviewSearch).toBeFocused()
        await reviewSearch.fill('正取')
        await expect(review.getByRole('checkbox')).toHaveCount(1)
        if (touch) await reserve.tap()
        else await reserve.press('Space')
        await expect(review.getByRole('status')).toHaveText('保留 2 個 · 取消選取 1 個')
      }
      await excludeReserve()
      await act(review.getByRole('button', { name: '取消', exact: true }))
      await expect(selectedRows).toHaveText(['活動正取報名', '活動候補報名', '活動旁聽報名'])
      await expect(actions.trigger).toBeFocused()
      await excludeReserve()
      await reviewSearch.fill('旁聽')
      await expect(review.getByRole('checkbox', { name: '活動旁聽報名' })).toBeChecked()
      await reviewSearch.fill('')
      await expect(reserve).not.toBeChecked()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'review-selected-mobile' : 'review-selected-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await act(review.getByRole('button', { name: '套用選取', exact: true }))
      await expect(selectedRows).toHaveText(['活動候補報名', '活動旁聽報名'])
      await expect(node('waitlist')).toHaveAttribute('data-sigil-selected', '1')
      await expect(button('存檔')).toBeDisabled()
      await expect(actions.trigger).toBeFocused()
      await actions.choose('建立所選圖層副本')
      await expect(links).toHaveText([
        '活動正取報名',
        '活動候補報名',
        '活動旁聽報名',
        '活動候補報名',
        '活動旁聽報名',
        '工作人員活動報名',
      ])
      await expect(node('items').getByRole('link')).toHaveText(['其他場活動報名'])
      async function tool(name: string) {
        if (!(await button(name).isVisible())) await act(button('更多工具'))
        await act(button(name))
      }
      if (touch) await page.keyboard.press('Escape')
      await tool('復原')
      await expect(links).toHaveCount(4)
      await tool('重做')
      const saving = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      await page.reload()
      await expect(links).toHaveCount(6)
    })

    test('從一個連結選取同類，保留其他圖層，只複製兩個連結並儲存', async ({ page }, info) => {
      const key = 'select-kind-' + (touch ? 'touch' : 'keyboard')
      await seedEditorPage(page, key, draft)
      const act = (target: Locator) => (touch ? target.tap() : target.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => frame.locator(`[data-sigil-id="${id}"]`)
      const block = node('registration')
      const links = block.getByRole('link')
      const actions = layerActions(page, act, 'canvas')
      const selected = () =>
        block.locator(':scope > :is([data-sigil-selected],[data-sigil-batch-selected])')
      async function pressCanvas(id: string) {
        const target = node(id)
        await target.scrollIntoViewIfNeeded()
        const hit = (await target.boundingBox())!
        const y = hit.y + hit.height / 2
        if (touch) await page.touchscreen.tap(hit.x + 10, y)
        else await page.mouse.click(hit.x + 10, y)
      }

      await pressCanvas('reserve')
      await expect(node('reserve')).toHaveAttribute('data-sigil-selected', '1')
      await act(button('搜尋指令'))
      const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
      const input = palette.getByRole('combobox')
      await input.fill('選取同類圖層')
      await expect(palette.getByRole('option')).toHaveAccessibleName('選取同類圖層')
      if (touch) await palette.getByRole('option').tap()
      else await input.press('Enter')
      await expect(palette).toBeHidden()
      await expect(actions.trigger).toBeFocused()
      await expect(selected()).toHaveText(['參加正取', '登記候補'])
      await expect(button('存檔')).toBeDisabled()

      await pressCanvas('note')
      await expect(selected()).toHaveText(['參加正取', '名額有限，請先預約', '登記候補'])
      await act(actions.trigger)
      const same = actions.item('選取同類圖層 · 連結')
      await expect(same).toBeInViewport()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'same-layers-mobile' : 'same-layers-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await act(same)
      await expect(selected()).toHaveText(['參加正取', '登記候補'])
      await actions.choose('建立所選圖層副本')
      await expect(links).toHaveText(['參加正取', '登記候補', '參加正取', '登記候補', '查閱值班表'])
      await expect(block.getByText('名額有限，請先預約')).toHaveCount(1)
      await expect(node('items').getByRole('link')).toHaveText(['查看其他課程'])
      await expect(block.locator('a[href="#agenda"]')).toHaveCount(5)

      async function tool(name: string) {
        if (!(await button(name).isVisible())) await act(button('更多工具'))
        await act(button(name))
      }
      await tool('復原')
      await expect(links).toHaveText(['參加正取', '登記候補', '查閱值班表'])
      await tool('重做')
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      await page.reload()
      await expect(block.locator('a[href="#agenda"]')).toHaveCount(5)
      await expect(node('fence')).toHaveText('工作人員區')
    })
  })
}
