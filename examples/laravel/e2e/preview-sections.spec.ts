import { expect, test, type Locator } from '@playwright/test'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const heading = (id: string, content: string, tagName = 'h2'): ComponentNode => ({
  id,
  content,
  tagName,
  type: 'text',
})

const tall = (id: string, height: number): ComponentNode => ({
  id,
  type: 'section',
  style: { 'min-height': height + 'px' },
})

const draft: SigilDoc = {
  version: 1,
  meta: { title: '紙作工作坊' },
  stylesheets: [{ id: 'workshop-print', rules: '.not-in-preview { display: none; }' }],
  root: {
    id: 'page',
    type: 'section',
    children: [
      heading('title', '紙作工作坊', 'h1'),
      {
        id: 'morning',
        name: '上午場',
        type: 'section',
        children: [heading('morning-materials', '材料清單')],
      },
      tall('between', 820),
      {
        id: 'afternoon',
        name: '下午場',
        type: 'section',
        attributes: { id: 'afternoon' },
        style: { height: '150px', 'overflow-y': 'auto' },
        children: [
          tall('within', 360),
          {
            id: 'program',
            type: 'section',
            tagName: 'details',
            attributes: { id: 'program' },
            children: [
              heading('program-summary', '下午場說明', 'summary'),
              heading('afternoon-materials', '材料清單'),
              tall('within-after', 160),
            ],
          },
        ],
      },
      { ...heading('desktop', '桌面裝置資訊'), hiddenOn: ['tablet', 'mobile'] },
      { ...heading('mobile', '手機裝置資訊'), hiddenOn: ['desktop', 'tablet'] },
      { ...heading('css-only', '其他裝置資訊'), className: 'not-in-preview' },
      {
        id: 'arrival',
        type: 'section',
        tagName: 'h2',
        children: [
          { ...heading('arrival-desktop', '交通與停車', 'span'), hiddenOn: ['mobile'] },
          { ...heading('arrival-mobile', '交通', 'span'), hiddenOn: ['desktop', 'tablet'] },
        ],
      },
      tall('after', 650),
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控' : '桌面鍵盤', () => {
    test.use({
      viewport: touch ? { width: 320, height: 760 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('預覽可找出同名章節並捲至巢狀收合區塊', async ({ page }, info) => {
      await seedEditorPage(page, 'preview-sections-' + (touch ? 'touch' : 'keyboard'), {
        ...draft,
        meta: { ...draft.meta, device: touch ? 'mobile' : 'desktop' },
      })
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const jump = button('跳至章節')
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      await expect(jump).toBeHidden()
      await activate(button('預覽'))
      const originalUrl = page.url()
      await activate(jump)
      const dialog = page.getByRole('dialog', { name: '跳至章節' })
      const search = dialog.getByRole('searchbox', { name: '搜尋標題或區段' })
      await expect(search).toBeFocused()
      await search.fill('裝置')
      await expect(dialog.getByRole('listitem')).toHaveCount(1)
      await expect(dialog.getByRole('listitem')).toContainText(
        touch ? '手機裝置資訊' : '桌面裝置資訊',
      )
      await search.fill('材料')
      const morning = dialog.getByRole('button', { name: /材料清單.*上午場/ })
      const afternoon = dialog.getByRole('button', { name: /材料清單.*下午場/ })
      await expect(morning).toBeVisible()
      await expect(afternoon).toBeVisible()
      await expect(frame.locator('#program')).not.toHaveAttribute('open')
      if (touch) {
        await expect(afternoon).toHaveCSS('min-height', '44px')
        expect((await afternoon.boundingBox())!.x).toBeGreaterThanOrEqual(0)
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'preview-sections-mobile' : 'preview-sections-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await search.fill('下午 材料')
      await expect(morning).toBeHidden()
      if (touch) await activate(afternoon)
      else {
        await search.press('ArrowDown')
        await expect(afternoon).toBeFocused()
        await afternoon.press('ArrowUp')
        await expect(search).toBeFocused()
        await search.press('Enter')
      }
      await expect(dialog).toBeHidden()
      const destination = frame.locator('[data-sigil-id="afternoon-materials"]')
      await expect(frame.locator('#program')).toHaveAttribute('open')
      await expect(destination).toBeInViewport()
      await expect(destination).toBeFocused()
      expect(await frame.locator('#afternoon').evaluate((el) => el.scrollTop)).toBeGreaterThan(100)
      expect(
        await frame.locator('html').evaluate((el) => el.ownerDocument.defaultView!.scrollY),
      ).toBeGreaterThan(200)
      await expect(page).toHaveURL(originalUrl)
      await expect(button('存檔')).toBeDisabled()
      await activate(jump)
      await expect(search).toHaveValue('下午 材料')
      await search.press('Escape')
      await expect(jump).toBeFocused()
      await expect(jump).toBeVisible()
      await expect(destination).not.toHaveAttribute('tabindex')
    })

    test('比較裝置時可雙欄跳轉，或保留看不到章節的另一欄', async ({ page }, info) => {
      await seedEditorPage(page, 'compare-sections-' + (touch ? 'touch' : 'keyboard'), draft)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button('預覽'))
      const originalUrl = page.url()
      await activate(button('比較裝置'))
      const compare = page.getByRole('dialog', { name: '比較裝置', exact: true })
      const sections = compare.getByRole('button', { name: '跳至章節', exact: true })
      const sync = compare.getByRole('button', { name: '同步捲動', exact: true })
      const desktop = compare.frameLocator('iframe').nth(0)
      const mobile = compare.frameLocator('iframe').nth(1)
      const chooser = page.getByRole('dialog', { name: '跳至章節', exact: true })
      const search = chooser.getByRole('searchbox', { name: '搜尋標題、區段或裝置' })
      const rows = chooser.getByRole('listitem')
      const mobileRegion = compare.getByRole('region', { name: /第二個預覽裝置.*手機/ })
      const scrollY = (html: Locator) =>
        html.evaluate((el) => el.ownerDocument.defaultView!.scrollY)

      await expect(sync).toHaveAttribute('aria-pressed', 'false')
      await activate(sections)
      await expect(search).toBeFocused()
      await expect(rows).toHaveText([
        /紙作工作坊.*桌面 \/ 手機/,
        /材料清單.*上午場.*桌面 \/ 手機/,
        /材料清單.*下午場.*桌面 \/ 手機/,
        /桌面裝置資訊.*桌面$/,
        /手機裝置資訊.*手機$/,
        /交通與停車 \/ 交通.*桌面 \/ 手機/,
      ])
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'compare-sections-mobile' : 'compare-sections-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await search.fill('下午 材料')
      const afternoon = chooser.getByRole('button', { name: /材料清單.*下午場/ })
      await expect(rows).toHaveCount(1)
      await activate(afternoon)
      await expect(chooser).toBeHidden()
      await expect(sync).toHaveAttribute('aria-pressed', 'false')
      for (const frame of [desktop, mobile]) {
        await expect(frame.locator('#program')).toHaveAttribute('open')
        expect(await frame.locator('#afternoon').evaluate((el) => el.scrollTop)).toBeGreaterThan(
          100,
        )
        expect(await scrollY(frame.locator('html'))).toBeGreaterThan(200)
      }

      await activate(sync)
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      const desktopBefore = await scrollY(desktop.locator('html'))
      await activate(sections)
      await expect(search).toHaveValue('下午 材料')
      await search.fill('手機 裝置')
      await expect(rows).toHaveCount(1)
      const mobileBefore = await scrollY(mobile.locator('html'))
      if (touch) await activate(chooser.getByRole('button', { name: /手機裝置資訊/ }))
      else await search.press('Enter')
      await expect(chooser).toBeHidden()
      await expect(mobileRegion).toBeFocused()
      await expect(compare.getByRole('status')).toHaveText('目前的裝置無法顯示此章節。')
      const located = compare.getByRole('group', { name: '已定位的標題' })
      await expect(located.getByRole('button', { name: '編輯手機樣式' })).toBeVisible()
      await expect(located.getByRole('button', { name: '編輯桌面樣式' })).toBeHidden()
      await expect.poll(() => scrollY(mobile.locator('html'))).toBeGreaterThan(mobileBefore)
      expect(await scrollY(desktop.locator('html'))).toBe(desktopBefore)
      await expect(sync).toHaveAttribute('aria-pressed', 'true')

      await activate(sections)
      await search.press('Escape')
      await expect(sections).toBeFocused()
      await expect(compare).toBeVisible()
      await sections.press('Escape')
      await expect(compare).toBeHidden()
      await expect(button('存檔')).toBeDisabled()
      await expect(page).toHaveURL(originalUrl)
    })

    test('可從定位的標題編輯單一裝置樣式，返回後繼續對照', async ({ page }, info) => {
      const key = 'compare-section-edit-' + (touch ? 'touch' : 'keyboard')
      await seedEditorPage(page, key, {
        ...draft,
        root: {
          ...draft.root,
          children: [
            ...draft.root.children!,
            { ...heading('locked', '不開放編輯的章節'), locked: true },
          ],
        },
      })
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const compare = page.getByRole('dialog', { name: '比較裝置', exact: true })
      const chooser = page.getByRole('dialog', { name: '跳至章節', exact: true })
      const located = compare.getByRole('group', { name: '已定位的標題', exact: true })
      const mobileEdit = located.getByRole('button', { name: '編輯手機樣式', exact: true })
      const desktopEdit = located.getByRole('button', { name: '編輯桌面樣式', exact: true })
      const titleSelector = '[data-sigil-id="afternoon-materials"]'
      const getComparedTitle = (index: number) =>
        compare.frameLocator('iframe').nth(index).locator(titleSelector)
      const jump = async (query: string) => {
        await activate(compare.getByRole('button', { name: '跳至章節', exact: true }))
        const search = chooser.getByRole('searchbox')
        await search.fill(query)
        await expect(chooser.getByRole('listitem')).toHaveCount(1)
        if (touch) await activate(chooser.getByRole('listitem').getByRole('button'))
        else await search.press('Enter')
        await expect(chooser).toBeHidden()
      }
      await activate(button('預覽'))
      await activate(button('比較裝置'))
      await jump('不開放編輯的章節')
      await expect(located).toContainText('此標題目前無法編輯。')
      await expect(located.getByRole('button')).toHaveCount(0)
      await jump('下午 材料')
      await expect(located).toContainText('下午場 · 材料清單')
      await expect(desktopEdit).toBeVisible()
      await expect(mobileEdit).toBeVisible()
      if (touch) await expect(mobileEdit).toHaveCSS('min-height', '44px')
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'compare-section-edit-mobile' : 'compare-section-edit-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      const desktopFont = await getComparedTitle(0).evaluate((el) => getComputedStyle(el).fontSize)
      await activate(mobileEdit)
      await expect(compare).toBeHidden()
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const title = canvas.locator(titleSelector)
      await expect(title).toHaveAttribute('data-sigil-selected', '1')
      await expect(canvas.locator('#program')).toHaveAttribute('open')
      const inspector = page.locator('.sigil-inspector')
      await expect(inspector.getByRole('tab', { name: '樣式', exact: true })).toBeFocused()
      const styleDevice = inspector.locator('[data-style-device]')
      await expect(styleDevice).toHaveAttribute('data-style-device', 'mobile')
      await expect(button('存檔')).toBeDisabled()
      await activate(inspector.getByRole('button', { name: '文字', exact: true }))
      const size = inspector.getByRole('textbox', { name: '字級', exact: true })
      await size.fill('31px')
      await size.press('Enter')
      await expect(title).toHaveCSS('font-size', '31px')

      await activate(button('返回裝置比較'))
      await expect(located).toContainText('下午場 · 材料清單')
      await expect(desktopEdit).toBeVisible()
      await expect(mobileEdit).toBeVisible()
      for (const index of [0, 1]) {
        const compared = compare.frameLocator('iframe').nth(index)
        await expect(compared.locator('#program')).toHaveAttribute('open')
        expect(await compared.locator('#afternoon').evaluate((el) => el.scrollTop)).toBeGreaterThan(
          100,
        )
        await expect(getComparedTitle(index)).toHaveCSS('font-size', index ? '31px' : desktopFont)
      }
      await activate(desktopEdit)
      await expect(compare).toBeHidden()
      await expect(styleDevice).toHaveAttribute('data-style-device', 'desktop')
      await expect(title).toHaveAttribute('data-sigil-selected', '1')
      if (touch) await activate(button('關閉面板'))
      const saveResponse = page.waitForResponse(
        (res) => res.url().endsWith('/sigil/pages/' + key) && res.request().method() === 'PUT',
      )
      await activate(button('存檔'))
      expect((await saveResponse).status()).toBe(200)
      await expect(button('存檔')).toBeDisabled()
      await page.reload()
      await expect(button('返回裝置比較')).toBeHidden()
      await activate(button('預覽'))
      await activate(button('比較裝置'))
      await jump('下午 材料')
      await expect(getComparedTitle(0)).toHaveCSS('font-size', desktopFont)
      await expect(getComparedTitle(1)).toHaveCSS('font-size', '31px')
    })
  })
}
