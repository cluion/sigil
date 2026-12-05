import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import { findNode, type ComponentNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const card = (id: string, label: string): ComponentNode => ({
  id,
  type: 'section',
  tagName: 'article',
  name: label,
  attributes: { id },
  style: { padding: '20px', 'background-color': '#dbeafe', 'border-radius': '6px' },
  children: [
    { id: id + '-title', type: 'text', tagName: 'h2', content: label },
    {
      id: id + '-copy',
      type: 'text',
      tagName: 'p',
      content: '親手印出一張明信片，帶回今天的顏色。',
    },
  ],
})
const draft: SigilDoc = {
  version: 1,
  meta: { title: '版畫手作日' },
  root: {
    id: 'page',
    type: 'section',
    style: { padding: '20px', display: 'grid', gap: '16px' },
    children: [
      { id: 'title', type: 'text', tagName: 'h1', content: '版畫手作日' },
      {
        ...card('workshop', '工作坊場次'),
        responsiveStyles: {
          tablet: { 'border-radius': '14px' },
          mobile: {
            'border-radius': '28px 14px 22px 14px',
            'padding-left': '24px',
          },
        },
      },
      card('fixed-card', '由樣式表控制的卡片'),
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控圓角' : '桌面鍵盤圓角', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 760 }, hasTouch: touch })
    test('在畫布預覽、對照並套用裝置圓角，保留較高優先權 CSS', async ({ page, browser }, info) => {
      const key = `canvas-radius-${touch ? 'touch' : 'keyboard'}`
      await seedEditorPage(page, key, draft)
      const use = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const button = (name: string, host: Locator | typeof page = page) =>
        host.getByRole('button', { name, exact: true })
      async function tool(name: string) {
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const toolbar = page.getByRole('toolbar', { name: '元件操作' })
      const action = button('調整圓角', toolbar)
      const more = button('更多元件操作', toolbar)
      const controls = page.getByRole('group', { name: '調整圓角', exact: true })
      const input = controls.getByRole('textbox', { name: '圓角', exact: true })
      const scope = controls.getByRole('combobox', { name: '範圍', exact: true })
      const apply = button('套用圓角', controls)
      const inherit = button('預覽沿用上層', controls)
      const workshop = frame.locator('#workshop')
      const fixed = frame.locator('#fixed-card')
      async function select(target: Locator) {
        await target.scrollIntoViewIfNeeded()
        const box = (await target.boundingBox())!
        if (touch) await page.touchscreen.tap(box.x + 12, box.y + 30)
        else await page.mouse.click(box.x + 12, box.y + 30)
        await expect(target).toHaveAttribute('data-sigil-selected', '1')
      }
      async function openRadius() {
        await expect(action.or(more).first()).toBeVisible()
        if (!(await action.isVisible())) await use(more)
        await use(action)
        await expect(controls).toBeVisible()
      }
      await tool('手機')
      await select(workshop)
      await openRadius()
      await expect(input).toBeFocused()
      await expect(workshop).toHaveCSS('border-top-left-radius', '28px')
      await expect(workshop).toHaveCSS('border-bottom-right-radius', '22px')
      await use(button('50%', controls))
      await expect(workshop).toHaveCSS('border-radius', '50%')
      await use(button('查看原圓角', controls))
      await expect(workshop).toHaveCSS('border-top-left-radius', '28px')
      await expect(apply).toBeDisabled()
      await use(button('返回預覽', controls))
      await expect(workshop).toHaveCSS('border-radius', '50%')
      await input.fill('-8px')
      await expect(input).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await expect(workshop).toHaveCSS('border-top-left-radius', '28px')
      await input.fill('var(--custom-radius)')
      await expect(controls.getByRole('status')).toHaveText('這個圓角值無法儲存。')
      await expect(apply).toBeDisabled()
      await input.fill('16px 4px / 12px 6px')
      await expect(workshop).toHaveCSS('border-top-left-radius', '16px 12px')
      await expect(workshop).toHaveCSS('border-bottom-left-radius', '4px 6px')
      await expect(button('存檔')).toBeDisabled()
      if (touch) expect((await input.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'radius-mobile' : 'radius-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(apply)
      await expect(controls).toBeHidden()
      await tool('復原')
      await expect(workshop).toHaveCSS('border-top-left-radius', '28px')
      await tool('重做')
      await expect(workshop).toHaveCSS('border-top-left-radius', '16px 12px')
      const saving = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      await page.reload()
      await tool('手機')
      await expect(workshop).toHaveCSS('border-bottom-left-radius', '4px 6px')
      await tool('匯出')
      const exporting = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
      const downloading = page.waitForEvent('download')
      await use(button('下載 .html', exporting))
      const file = info.outputPath('corner-radius.html')
      await (await downloading).saveAs(file)
      const reader = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
        viewport: { width: 480, height: 700 },
      })
      try {
        const requests: string[] = []
        await reader.route(/^https?:/, (route) => {
          requests.push(route.request().url())
          return route.abort()
        })
        const offline = await reader.newPage()
        await offline.goto(pathToFileURL(file).href)
        await reader.setOffline(true)
        await expect(offline.locator('#workshop')).toHaveCSS('border-top-left-radius', '16px 12px')
        await offline.setViewportSize({ width: 481, height: 700 })
        await expect(offline.locator('#workshop')).toHaveCSS('border-radius', '14px')
        expect(requests).toEqual([])
      } finally {
        await reader.close()
      }
      await use(button('關閉', exporting.locator('.sigil-dialog-head')))
      await select(workshop)
      await openRadius()
      await input.fill('18')
      await expect(workshop).toHaveCSS('border-radius', '18px')
      await use(inherit)
      await expect(workshop).toHaveCSS('border-radius', '14px')
      await expect(workshop).toHaveCSS('padding-left', '24px')
      await use(button('返回圓角編輯', controls))
      await expect(input).toHaveValue('18')
      await expect(workshop).toHaveCSS('border-radius', '18px')
      await use(inherit)
      await use(apply)
      await expect(workshop).toHaveCSS('border-radius', '14px')
      const clearing = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await clearing).status()).toBe(200)
      const saved = (await page.request
        .get('/sigil/pages/' + key)
        .then((response) => response.json())) as { doc: SigilDoc }
      expect(findNode(saved.doc.root, 'workshop')?.responsiveStyles).toEqual({
        tablet: { 'border-radius': '14px' },
        mobile: { 'padding-left': '24px' },
      })

      await select(workshop)
      await openRadius()
      await use(button('16px', controls))
      await scope.selectOption({ label: '右上角' })
      await expect(input).toHaveValue('16px')
      await input.fill('36%')
      await expect(workshop).toHaveCSS('border-top-right-radius', '36%')
      await expect(workshop).toHaveCSS('border-top-left-radius', '16px')
      await expect(workshop).toHaveCSS('border-bottom-left-radius', '16px')
      await use(button('取消', controls))
      await expect(workshop).toHaveCSS('border-radius', '14px')

      await openRadius()
      await scope.selectOption({ label: '右上角' })
      await input.fill('22% 12%')
      await scope.selectOption({ label: '右下角' })
      await expect(input).toHaveValue('14px')
      await use(button('24px', controls))
      await expect(workshop).toHaveCSS('border-top-right-radius', '22% 12%')
      await expect(workshop).toHaveCSS('border-bottom-right-radius', '24px')
      await expect(workshop).toHaveCSS('border-top-left-radius', '14px')
      await expect(workshop).toHaveCSS('border-bottom-left-radius', '14px')
      await scope.selectOption({ label: '右上角' })
      await expect(input).toHaveValue('22% 12%')
      await use(button('查看原圓角', controls))
      await expect(workshop).toHaveCSS('border-radius', '14px')
      await use(button('返回預覽', controls))
      await expect(workshop).toHaveCSS('border-top-right-radius', '22% 12%')
      if (touch) expect((await scope.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'individual-radius-mobile' : 'individual-radius-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(apply)
      await tool('復原')
      await expect(workshop).toHaveCSS('border-radius', '14px')
      await tool('重做')
      await expect(workshop).toHaveCSS('border-top-right-radius', '22% 12%')
      await expect(workshop).toHaveCSS('border-bottom-right-radius', '24px')
      const savingCorners = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await savingCorners).status()).toBe(200)
      const withCorners = (await page.request
        .get('/sigil/pages/' + key)
        .then((response) => response.json())) as { doc: SigilDoc }
      expect(findNode(withCorners.doc.root, 'workshop')?.responsiveStyles).toEqual({
        tablet: { 'border-radius': '14px' },
        mobile: {
          'padding-left': '24px',
          'border-top-right-radius': '22% 12%',
          'border-bottom-right-radius': '24px',
        },
      })
      await page.reload()
      await tool('手機')
      await expect(workshop).toHaveCSS('border-top-right-radius', '22% 12%')
      await expect(workshop).toHaveCSS('border-bottom-left-radius', '14px')
      await tool('匯出')
      const individualDownload = page.waitForEvent('download')
      await use(button('下載 .html', exporting))
      const individualFile = info.outputPath('individual-corners.html')
      await (await individualDownload).saveAs(individualFile)
      const offlineContext = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width: 480, height: 700 },
      })
      try {
        await offlineContext.route(/^https?:/, (route) => route.abort())
        const offline = await offlineContext.newPage()
        await offline.goto(pathToFileURL(individualFile).href)
        await offlineContext.setOffline(true)
        const card = offline.locator('#workshop')
        await expect(card).toHaveCSS('border-top-right-radius', '22% 12%')
        await expect(card).toHaveCSS('border-bottom-left-radius', '14px')
        await offline.setViewportSize({ width: 481, height: 700 })
        await expect(card).toHaveCSS('border-radius', '14px')
      } finally {
        await offlineContext.close()
      }
      await use(button('關閉', exporting.locator('.sigil-dialog-head')))

      await fixed.evaluate((el) => {
        const rule = el.ownerDocument.createElement('style')
        rule.textContent = '#fixed-card { border-top-left-radius: 50px !important; }'
        el.ownerDocument.head.append(rule)
      })
      await select(fixed)
      await openRadius()
      await expect(input).toBeDisabled()
      await expect(controls.getByRole('status')).toContainText('由較高優先順序的 CSS 宣告控制')
      await scope.selectOption({ label: '左上角' })
      await expect(input).toBeDisabled()
      await scope.selectOption({ label: '右上角' })
      await expect(input).toBeEnabled()
      await use(button('24px', controls))
      await expect(fixed).toHaveCSS('border-top-left-radius', '50px')
      await expect(fixed).toHaveCSS('border-top-right-radius', '24px')
      await use(button('取消', controls))
      await expect(fixed).toHaveCSS('border-top-left-radius', '50px')
    })
  })
}
