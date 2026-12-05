import { pathToFileURL } from 'node:url'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { findNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const tabletShadow = 'rgba(15, 23, 42, 0.2) 0px 4px 8px 0px'
const mobileShadow = 'rgba(15, 23, 42, 0.3) 0px 6px 12px 0px'
const customShadow = '0 9px 18px #0003, inset 0 1px 3px #fff8'
const draft: SigilDoc = {
  version: 1,
  meta: { title: '手作展覽' },
  root: {
    id: 'page',
    type: 'section',
    style: { padding: '26px', display: 'grid', gap: '20px' },
    children: [
      {
        id: 'headline',
        type: 'text',
        tagName: 'h1',
        content: '手作展覽',
        style: { color: '#14213d80' },
      },
      {
        id: 'showcase',
        type: 'section',
        tagName: 'article',
        attributes: { id: 'showcase' },
        style: {
          padding: '24px',
          'background-color': '#e0e7ff',
          'border-radius': '18px',
          'box-shadow': '0 2px 4px #0002',
        },
        responsiveStyles: {
          tablet: { 'box-shadow': tabletShadow },
          mobile: { 'box-shadow': mobileShadow, 'padding-left': '28px' },
        },
        children: [{ id: 'showcase-title', type: 'text', tagName: 'h2', content: '拓印體驗' }],
      },
      {
        id: 'fixed',
        type: 'section',
        tagName: 'article',
        attributes: { id: 'fixed' },
        style: { padding: '24px', 'background-color': '#e0e7ff' },
        children: [{ id: 'fixed-title', type: 'text', tagName: 'h2', content: '作品導覽' }],
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 畫布陰影' : '桌面畫布陰影', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 760 }, hasTouch: touch })

    test('預覽多層陰影、比對裝置並保存或沿用上層', async ({ page, browser }, info) => {
      const key = `canvas-shadow-${touch ? 'touch' : 'keyboard'}`
      await seedEditorPage(page, key, draft)
      const use = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const button = (name: string, host: Locator | Page = page) =>
        host.getByRole('button', { name, exact: true })
      async function tool(name: string) {
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const toolbar = page.getByRole('toolbar', { name: '元件操作' })
      const action = button('調整陰影', toolbar)
      const more = button('更多元件操作', toolbar)
      const controls = page.getByRole('group', { name: '調整陰影', exact: true })
      const input = controls.getByRole('textbox', { name: '陰影', exact: true })
      const horizontal = controls.getByRole('spinbutton', { name: '水平（px）', exact: true })
      const vertical = controls.getByRole('spinbutton', { name: '垂直（px）', exact: true })
      const blur = controls.getByRole('spinbutton', { name: '模糊（px）', exact: true })
      const spread = controls.getByRole('spinbutton', { name: '擴散（px）', exact: true })
      const inset = button('內側陰影', controls)
      const layer = controls.getByRole('combobox', { name: '編輯陰影層', exact: true })
      const raw = button('編輯 CSS', controls)
      const fields = button('使用欄位', controls)
      const apply = button('套用陰影', controls)
      const inherit = button('預覽沿用上層', controls)
      const target = frame.locator('#showcase')
      async function select(el: Locator) {
        await el.scrollIntoViewIfNeeded()
        const rect = (await el.boundingBox())!
        if (touch) await page.touchscreen.tap(rect.x + 12, rect.y + 24)
        else await page.mouse.click(rect.x + 12, rect.y + 24)
        await expect(el).toHaveAttribute('data-sigil-selected', '1')
      }
      async function openShadow() {
        await expect(action.or(more).first()).toBeVisible()
        if (!(await action.isVisible())) await use(more)
        await use(action)
        await expect(controls).toBeVisible()
      }
      async function save() {
        const saving = page.waitForResponse(
          (response) =>
            response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
        )
        await tool('存檔')
        expect((await saving).status()).toBe(200)
      }

      await tool('手機')
      await select(target)
      await openShadow()
      await expect(horizontal).toBeFocused()
      await expect(vertical).toHaveValue('6')
      await expect(target).toHaveCSS('box-shadow', mobileShadow)
      await use(button('內陰影', controls))
      await expect(target).toHaveCSS('box-shadow', /inset/)
      await expect(inset).toHaveAttribute('aria-pressed', 'true')
      await use(button('查看原陰影', controls))
      await expect(target).toHaveCSS('box-shadow', mobileShadow)
      await expect(apply).toBeDisabled()
      await expect(horizontal).toBeDisabled()
      await use(button('返回預覽', controls))
      await expect(target).toHaveCSS('box-shadow', /inset/)
      await use(raw)
      await expect(input).toBeFocused()
      await input.fill('0px 0px -2px black')
      await expect(input).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await input.fill('var(--custom-shadow)')
      await expect(controls.getByRole('status')).toHaveText('這個陰影值無法儲存。')
      await expect(target).toHaveCSS('box-shadow', mobileShadow)
      await input.fill('1em 2px #0003')
      await expect(fields).toBeDisabled()
      await expect(input).toHaveValue('1em 2px #0003')
      await expect(target).toHaveCSS('box-shadow', /16px 2px 0px 0px/)
      await input.fill(customShadow)
      await expect(target).toHaveCSS('box-shadow', /0px 9px 18px 0px, .*0px 1px 3px 0px inset/)
      await use(fields)
      await expect(horizontal).toBeFocused()
      await expect(layer.getByRole('option')).toHaveCount(2)
      await use(button('新增陰影', controls))
      await expect(layer).toHaveJSProperty('selectedIndex', 2)
      await use(button('移除本層', controls))
      await expect(layer.getByRole('option')).toHaveCount(2)
      await expect(layer).toBeFocused()
      await expect(layer).toHaveJSProperty('selectedIndex', 1)
      await expect(inset).toHaveAttribute('aria-pressed', 'true')
      await use(button('往前一層', controls))
      await expect(layer).toHaveJSProperty('selectedIndex', 0)
      await expect(layer).toBeFocused()
      await expect(target).toHaveCSS('box-shadow', /0px 1px 3px 0px inset, .*0px 9px 18px 0px/)
      await use(inset)
      await expect(inset).toHaveAttribute('aria-pressed', 'false')
      await use(inset)
      await blur.fill('-1')
      await expect(blur).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await blur.fill('5.5')
      await horizontal.fill('-2')
      await spread.fill('-1')
      await use(button('頁面色票', controls))
      const swatch = button(
        '#14213d80',
        controls.getByRole('group', { name: '頁面色票', exact: true }),
      )
      if (touch && info.project.name === 'chromium') {
        await swatch.scrollIntoViewIfNeeded()
        await info.attach('shadow-palette-mobile', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(swatch)
      await expect(target).toHaveCSS(
        'box-shadow',
        /rgba\(20, 33, 61, 0\.5\d*\) -2px 1px 5\.5px -1px inset, .*0px 9px 18px 0px/,
      )
      const custom = await target.evaluate((el) => getComputedStyle(el).boxShadow)
      await expect(button('存檔')).toBeDisabled()
      if (touch) {
        const firstPreset = (await button('無陰影', controls).boundingBox())!
        const lastPreset = (await button('內陰影', controls).boundingBox())!
        expect(lastPreset.height).toBeGreaterThanOrEqual(44)
        expect(lastPreset.y).toBe(firstPreset.y)
        await expect(target).toBeInViewport({ ratio: 0.8 })
      }
      await layer.scrollIntoViewIfNeeded()
      await expect(apply).toBeInViewport({ ratio: 1 })
      await expect(button('取消', controls)).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'shadow-mobile' : 'shadow-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      if (touch) {
        const bounds = (await apply.boundingBox())!
        await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
      } else await use(apply)
      await expect(controls).toBeHidden()
      await tool('復原')
      await expect(target).toHaveCSS('box-shadow', mobileShadow)
      await tool('重做')
      await expect(target).toHaveCSS('box-shadow', custom)
      await save()
      await page.reload()
      await tool('手機')
      await expect(target).toHaveCSS('box-shadow', custom)
      await tool('匯出')
      const exporting = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
      const downloading = page.waitForEvent('download')
      await use(button('下載 .html', exporting))
      const file = info.outputPath('canvas-shadow.html')
      await (await downloading).saveAs(file)
      const reader = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
        viewport: { width: 480, height: 700 },
      })
      try {
        await reader.route(/^https?:/, (route) => route.abort())
        const offline = await reader.newPage()
        await offline.goto(pathToFileURL(file).href)
        await reader.setOffline(true)
        await expect(offline.locator('#showcase')).toHaveCSS('box-shadow', custom)
        await offline.setViewportSize({ width: 481, height: 700 })
        await expect(offline.locator('#showcase')).toHaveCSS('box-shadow', tabletShadow)
      } finally {
        await reader.close()
      }
      await use(button('關閉', exporting.locator('.sigil-dialog-head')))
      await select(target)
      await openShadow()
      await use(button('無陰影', controls))
      await expect(target).toHaveCSS('box-shadow', 'none')
      await use(apply)
      await expect(target).toHaveCSS('box-shadow', 'none')
      await openShadow()
      await use(button('柔和', controls))
      const soft = await target.evaluate((el) => getComputedStyle(el).boxShadow)
      expect(soft).not.toBe('none')
      await use(inherit)
      await expect(target).toHaveCSS('box-shadow', tabletShadow)
      await use(button('返回陰影編輯', controls))
      await expect(target).toHaveCSS('box-shadow', soft)
      await use(inherit)
      await use(apply)
      await expect(target).toHaveCSS('box-shadow', tabletShadow)
      await expect(target).toHaveCSS('border-radius', '18px')
      await expect(target).toHaveCSS('padding-left', '28px')
      await save()
      const stored = (await page.request
        .get('/sigil/pages/' + key)
        .then((response) => response.json())) as { doc: SigilDoc }
      expect(findNode(stored.doc.root, 'showcase')?.responsiveStyles).toEqual({
        tablet: { 'box-shadow': tabletShadow },
        mobile: { 'padding-left': '28px' },
      })

      const fixed = frame.locator('#fixed')
      await fixed.evaluate((el) => {
        const sheet = el.ownerDocument.createElement('style')
        sheet.textContent = '#fixed { box-shadow: 0 2px 10px #334155 !important; }'
        el.ownerDocument.head.append(sheet)
      })
      await select(fixed)
      await openShadow()
      await expect(horizontal).toBeDisabled()
      await expect(raw).toBeDisabled()
      await expect(controls.getByRole('status')).toContainText('由較高優先順序的 CSS 宣告控制')
      await use(button('取消', controls))
      await expect(fixed).toHaveCSS('box-shadow', /0px 2px 10px 0px/)
    })
  })
}
