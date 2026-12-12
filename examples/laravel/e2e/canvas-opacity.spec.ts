import { pathToFileURL } from 'node:url'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { findNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const draft: SigilDoc = {
  version: 1,
  meta: { title: '木刻工作坊' },
  root: {
    id: 'page',
    type: 'section',
    style: { padding: '20px', display: 'grid', gap: '18px' },
    children: [
      { id: 'title', type: 'text', tagName: 'h1', content: '木刻工作坊' },
      {
        id: 'samples',
        type: 'section',
        attributes: { id: 'samples' },
        style: {
          padding: '22px',
          'background-color': '#172e62',
          color: '#fff',
          'border-radius': '12px',
          opacity: '0.88',
        },
        responsiveStyles: {
          tablet: { opacity: '0.65' },
          mobile: { opacity: '0.42', 'padding-left': '25px' },
        },
        children: [{ id: 'samples-title', type: 'text', tagName: 'h2', content: '拓印示範' }],
      },
      {
        id: 'fixed',
        type: 'section',
        attributes: { id: 'fixed' },
        style: { padding: '18px', 'background-color': '#dbeafe' },
        children: [{ id: 'fixed-title', type: 'text', tagName: 'h2', content: '材料清單' }],
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 畫布不透明度' : '桌面畫布不透明度', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 568 : 760 },
      hasTouch: touch,
    })

    test('試排整個元件的不透明度，套用到目前裝置並可恢復繼承', async ({ page, browser }, info) => {
      const key = `canvas-opacity-${touch ? 'touch' : 'desktop'}`
      await seedEditorPage(page, key, draft)
      const use = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const button = (name: string, host: Locator | Page = page) =>
        host.getByRole('button', { name, exact: true })
      async function tool(name: string) {
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const target = frame.locator('#samples')
      const toolbar = page.getByRole('toolbar', { name: '元件操作' })
      const action = button('調整不透明度', toolbar)
      const more = button('更多元件操作', toolbar)
      const controls = page.getByRole('group', { name: '調整不透明度', exact: true })
      const amount = controls.getByRole('spinbutton', { name: '不透明度（%）', exact: true })
      const slider = controls.getByRole('slider', { name: '不透明度滑桿', exact: true })
      const apply = button('套用不透明度', controls)
      const inherit = button('預覽沿用上層', controls)

      async function select(el: Locator) {
        await el.scrollIntoViewIfNeeded()
        const rect = (await el.boundingBox())!
        if (touch) await page.touchscreen.tap(rect.x + 12, rect.y + 16)
        else await page.mouse.click(rect.x + 12, rect.y + 16)
        await expect(el).toHaveAttribute('data-sigil-selected', '1')
      }

      async function openOpacity() {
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

      if (!touch) await tool('手機')
      await select(target)
      await openOpacity()
      await expect(amount).toBeFocused()
      await expect(amount).toHaveValue('42')
      await expect(slider).toHaveValue('42')
      await expect(apply).toBeDisabled()
      const tabs = page.getByRole('group', { name: '外觀工具' })
      const activeTool = button('透明度', tabs)
      await expect(activeTool).toHaveAttribute('aria-pressed', 'true')
      await expect(activeTool).toBeInViewport({ ratio: 1 })
      await use(button('邊框', tabs))
      await expect(page.getByRole('group', { name: '調整邊框', exact: true })).toBeVisible()
      await use(activeTool)
      await expect(amount).toHaveValue('42')

      await use(button('75%', controls))
      await expect(slider).toHaveAttribute('aria-valuetext', '75%')
      await slider.press('ArrowLeft')
      await expect(amount).toHaveValue('74')
      await expect(target).toHaveCSS('opacity', '0.74')
      if (touch) {
        await slider.scrollIntoViewIfNeeded()
        const bounds = (await slider.boundingBox())!
        expect(bounds.height).toBeGreaterThanOrEqual(44)
        await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
        const percent = Number(await slider.inputValue())
        expect(percent).toBeGreaterThan(40)
        expect(percent).toBeLessThan(60)
        await expect(target).toHaveCSS('opacity', String(percent / 100))
      }
      await amount.fill('101')
      await expect(amount).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await amount.fill('48.25')
      await expect(target).toHaveCSS('opacity', '0.4825')
      await expect(target).toHaveCSS('background-color', 'rgb(23, 46, 98)')
      await use(button('查看原不透明度', controls))
      await expect(target).toHaveCSS('opacity', '0.42')
      await expect(amount).toBeDisabled()
      await use(button('返回預覽', controls))
      await expect(target).toHaveCSS('opacity', '0.4825')
      await expect(button('存檔')).toBeDisabled()
      await use(button('邊框', tabs))
      const prompt = page.getByRole('group', { name: '切換外觀工具' })
      await expect(button('套用並切換', prompt)).toBeEnabled()
      await use(button('繼續編輯', prompt))
      await expect(amount).toHaveValue('48.25')
      await amount.scrollIntoViewIfNeeded()
      await expect(apply).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'opacity-mobile' : 'opacity-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(apply)
      await tool('復原')
      await expect(target).toHaveCSS('opacity', '0.42')
      await tool('重做')
      await expect(target).toHaveCSS('opacity', '0.4825')

      await openOpacity()
      await amount.fill('0')
      await expect(target).toHaveCSS('opacity', '0')
      await use(apply)
      await expect(target).toHaveCSS('opacity', '0')
      await tool('復原')
      await expect(target).toHaveCSS('opacity', '0.4825')
      await save()
      await page.reload()
      if (!touch) await tool('手機')
      await expect(target).toHaveCSS('opacity', '0.4825')
      await tool('匯出')
      const exporting = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
      const downloading = page.waitForEvent('download')
      await use(button('下載 .html', exporting))
      const file = info.outputPath('canvas-opacity.html')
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
        await expect(offline.locator('#samples')).toHaveCSS('opacity', '0.4825')
        await offline.setViewportSize({ width: 481, height: 700 })
        await expect(offline.locator('#samples')).toHaveCSS('opacity', '0.65')
        await offline.setViewportSize({ width: 1024, height: 700 })
        await expect(offline.locator('#samples')).toHaveCSS('opacity', '0.88')
      } finally {
        await reader.close()
      }
      await use(button('關閉', exporting.locator('.sigil-dialog-head')))
      await select(target)
      await openOpacity()
      await use(inherit)
      await expect(target).toHaveCSS('opacity', '0.65')
      await use(apply)
      await expect(target).toHaveCSS('opacity', '0.65')
      await save()
      const stored = (await page.request
        .get('/sigil/pages/' + key)
        .then((response) => response.json())) as { doc: SigilDoc }
      expect(findNode(stored.doc.root, 'samples')?.responsiveStyles?.mobile).toEqual({
        'padding-left': '25px',
      })

      const fixed = frame.locator('#fixed')
      await fixed.evaluate((el) => {
        const sheet = el.ownerDocument.createElement('style')
        sheet.textContent = '#fixed { opacity: 0.27 !important; }'
        el.ownerDocument.head.append(sheet)
      })
      await select(fixed)
      await openOpacity()
      await expect(amount).toBeDisabled()
      await expect(apply).toBeDisabled()
      await expect(controls.getByRole('status')).toContainText('由較高優先順序的 CSS 宣告控制')
      await expect(fixed).toHaveCSS('opacity', '0.27')
      await use(button('取消', controls))

      const heading = frame.getByRole('heading', { name: '木刻工作坊', exact: true })
      await select(heading)
      await openOpacity()
      await expect(amount).toHaveValue('100')
      await amount.fill('30')
      await expect(heading).toHaveCSS('opacity', '0.3')
      await use(button('取消', controls))
      await expect(heading).toHaveCSS('opacity', '1')
    })
  })
}
