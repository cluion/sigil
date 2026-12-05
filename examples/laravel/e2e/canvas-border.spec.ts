import { pathToFileURL } from 'node:url'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { findNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const tabletBorder = '4px dotted #2563eb'
const mobileStyle = {
  'border-width': '2px 3px',
  'border-color': '#334155 #475569',
  'border-style': 'dashed',
  'padding-left': '24px',
}
const draft: SigilDoc = {
  version: 1,
  meta: { title: '手工紙展' },
  root: {
    id: 'page',
    type: 'section',
    style: { padding: '24px' },
    children: [
      {
        id: 'samples',
        type: 'section',
        tagName: 'article',
        attributes: { id: 'samples' },
        style: {
          padding: '18px',
          background: '#eef2ff',
          border: '1px solid #64748b',
          'border-radius': '12px',
        },
        responsiveStyles: { tablet: { border: tabletBorder }, mobile: mobileStyle },
        children: [
          {
            id: 'headline',
            type: 'text',
            tagName: 'h1',
            content: '手工紙展',
            style: { color: '#334155' },
            responsiveStyles: { mobile: { color: '#1d4ed8' } },
          },
        ],
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 畫布邊框' : '桌面畫布邊框', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 760 }, hasTouch: touch })

    test('試排邊框、比較混合四邊並存入目前裝置', async ({ page, browser }, info) => {
      const key = `canvas-border-${touch ? 'touch' : 'keyboard'}`
      await seedEditorPage(page, key, draft)
      const use = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const button = (name: string, host: Page | Locator = page) =>
        host.getByRole('button', { name, exact: true })
      async function tool(name: string) {
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const target = page.frameLocator('iframe[title="編輯畫布"]').locator('#samples')
      const toolbar = page.getByRole('toolbar', { name: '元件操作' })
      const action = button('調整邊框', toolbar)
      const more = button('更多元件操作', toolbar)
      const controls = page.getByRole('group', { name: '調整邊框', exact: true })
      const width = controls.getByRole('spinbutton', { name: '線寬（px）', exact: true })
      const color = controls.getByRole('textbox', { name: '邊框顏色', exact: true })
      const style = controls.getByRole('combobox', { name: '線型', exact: true })
      const apply = button('套用邊框', controls)
      const inherit = button('預覽沿用上層', controls)
      async function select() {
        await target.scrollIntoViewIfNeeded()
        const bounds = (await target.boundingBox())!
        if (touch) await page.touchscreen.tap(bounds.x + 10, bounds.y + 19)
        else await page.mouse.click(bounds.x + 10, bounds.y + 19)
        await expect(target).toHaveAttribute('data-sigil-selected', '1')
      }
      async function openBorder() {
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
      await select()
      await openBorder()
      await expect(width).toBeFocused()
      await expect(width).toHaveValue('2')
      await expect(controls).toContainText('套用會統一四邊')
      await expect(target).toHaveCSS('border-right-width', '3px')
      await use(button('無框', controls))
      await expect(target).toHaveCSS('border-top-style', 'none')
      await use(button('虛線', controls))
      await expect(button('虛線', controls)).toHaveAttribute('aria-pressed', 'true')
      await expect(target).toHaveCSS('border-right-width', '2px')
      const picker = controls.getByLabel('選擇邊框顏色', { exact: true })
      await picker.evaluate((input: HTMLInputElement) => {
        input.value = '#286050'
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await expect(color).toHaveValue('#286050')
      await expect(target).toHaveCSS('border-right-color', 'rgb(40, 96, 80)')
      await width.fill('-3')
      await expect(width).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await width.fill('6')
      await color.fill('var(--theme-edge)')
      await expect(controls.getByRole('status')).toHaveText('這個邊框值無法儲存。')
      await color.fill('#b45309cc')
      await style.selectOption('double')
      await expect(target).toHaveCSS('border-left-style', 'double')
      await expect(target).toHaveCSS('border-bottom-width', '6px')
      const expectedColor = 'rgba(180, 83, 9, 0.8)'
      await expect(target).toHaveCSS('border-right-color', expectedColor)
      await use(button('查看原邊框', controls))
      await expect(target).toHaveCSS('border-right-width', '3px')
      await expect(apply).toBeDisabled()
      await use(button('返回預覽', controls))
      await expect(target).toHaveCSS('border-right-color', expectedColor)
      await expect(button('存檔')).toBeDisabled()
      if (touch) {
        for (const element of [width, style, color])
          expect((await element.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'border-mobile' : 'border-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })

      await use(apply)
      await tool('復原')
      await expect(target).toHaveCSS('border-right-width', '3px')
      await tool('重做')
      await expect(target).toHaveCSS('border-right-width', '6px')
      await save()
      await page.reload()
      await tool('手機')
      await expect(target).toHaveCSS('border-right-color', expectedColor)
      await tool('匯出')
      const exporting = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
      const downloading = page.waitForEvent('download')
      await use(button('下載 .html', exporting))
      const file = info.outputPath('canvas-border.html')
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
        await expect(offline.locator('#samples')).toHaveCSS('border-right-width', '6px')
        await offline.setViewportSize({ width: 481, height: 700 })
        await expect(offline.locator('#samples')).toHaveCSS('border-right-style', 'dotted')
        await expect(offline.locator('#samples')).toHaveCSS('border-right-width', '4px')
      } finally {
        await reader.close()
      }
      await use(button('關閉', exporting.locator('.sigil-dialog-head')))
      await select()
      await openBorder()
      await use(inherit)
      await expect(target).toHaveCSS('border-right-style', 'dotted')
      await use(button('返回邊框編輯', controls))
      await expect(target).toHaveCSS('border-right-style', 'double')
      await use(inherit)
      await use(apply)
      await expect(target).toHaveCSS('border-right-width', '4px')
      await expect(target).toHaveCSS('border-radius', '12px')
      await save()
      const stored = (await page.request
        .get('/sigil/pages/' + key)
        .then((response) => response.json())) as { doc: SigilDoc }
      expect(findNode(stored.doc.root, 'samples')?.responsiveStyles).toEqual({
        tablet: { border: tabletBorder },
        mobile: { 'padding-left': '24px' },
      })

      await target.evaluate((el) => {
        const rule = el.ownerDocument.createElement('style')
        rule.textContent = '#samples { border-right-color: #b91c1c !important; }'
        el.ownerDocument.head.append(rule)
      })
      await openBorder()
      await expect(width).toBeDisabled()
      await expect(controls.getByRole('status')).toContainText('較高優先順序的 CSS')
      await use(button('取消', controls))
      await expect(target).toHaveCSS('border-right-color', 'rgb(185, 28, 28)')
    })

    test('從同一面板切換外觀工具可保留、套用或放棄試排', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: 568 })
      const key = `appearance-switch-${touch ? 'touch' : 'keyboard'}`
      await seedEditorPage(page, key, draft)
      const use = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const button = (name: string, host: Page | Locator = page) =>
        host.getByRole('button', { name, exact: true })
      if (!touch) await use(button('手機'))
      const target = page.frameLocator('iframe[title="編輯畫布"]').locator('#samples')
      await target.scrollIntoViewIfNeeded()
      const bounds = (await target.boundingBox())!
      if (touch) await page.touchscreen.tap(bounds.x + 10, bounds.y + 19)
      else await page.mouse.click(bounds.x + 10, bounds.y + 19)
      await expect(target).toHaveAttribute('data-sigil-selected', '1')
      const toolbar = page.getByRole('toolbar', { name: '元件操作' })
      const action = button('調整邊框', toolbar)
      const more = button('更多元件操作', toolbar)
      await expect(action.or(more).first()).toBeVisible()
      if (!(await action.isVisible())) await use(more)
      await use(action)

      const border = page.getByRole('group', { name: '調整邊框', exact: true })
      const radius = page.getByRole('group', { name: '調整圓角', exact: true })
      const shadow = page.getByRole('group', { name: '調整陰影', exact: true })
      const tools = page.getByRole('group', { name: '外觀工具', exact: true })
      const prompt = page.getByRole('group', { name: '切換外觀工具', exact: true })
      const keep = button('繼續編輯', prompt)
      const discard = button('放棄並切換', prompt)
      const applyAndSwitch = button('套用並切換', prompt)
      const width = border.getByRole('spinbutton', { name: '線寬（px）', exact: true })
      const applyBorder = button('套用邊框', border)
      const cancelBorder = button('取消', border)
      const selectRadius = button('圓角', tools)
      await expect(button('邊框', tools)).toHaveAttribute('aria-pressed', 'true')
      if (touch) {
        const tabs = await tools
          .getByRole('button')
          .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height))
        expect(Math.min(...tabs)).toBeGreaterThanOrEqual(44)
      }

      await width.fill('6')
      await expect(target).toHaveCSS('border-right-width', '6px')
      if (touch) {
        await expect(width).toBeInViewport({ ratio: 1 })
        await expect(cancelBorder).toBeInViewport({ ratio: 1 })
        await expect(applyBorder).toBeInViewport({ ratio: 1 })
        const position = (await applyBorder.boundingBox())!
        const dashed = button('虛線', border)
        await dashed.scrollIntoViewIfNeeded()
        await expect(dashed).toBeInViewport({ ratio: 1 })
        expect((await applyBorder.boundingBox())!.y).toBeCloseTo(position.y, 0)
        expect(position.height).toBeGreaterThanOrEqual(44)
        await dashed.press('Tab')
        await expect(page.getByRole('button', { name: '查看原邊框', exact: true })).toBeFocused()
        await page.keyboard.press('Shift+Tab')
        await expect(dashed).toBeFocused()
        await expect(dashed).toBeInViewport({ ratio: 1 })
        if (info.project.name === 'chromium')
          await info.attach('appearance-commit-short', {
            body: await page.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          })
      }
      await use(selectRadius)
      await expect(keep).toBeFocused()
      await expect(applyBorder).toBeHidden()
      await expect(cancelBorder).toBeHidden()
      await expect(applyAndSwitch).toBeEnabled()
      await expect(prompt.getByRole('status')).toContainText('圓角')
      await expect(button('存檔')).toBeDisabled()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'appearance-switch-mobile' : 'appearance-switch-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      if (touch) await use(keep)
      else await keep.press('Escape')
      await expect(prompt).toBeHidden()
      await expect(selectRadius).toBeFocused()
      await expect(width).toHaveValue('6')
      await expect(applyBorder).toBeInViewport({ ratio: 1 })
      await expect(target).toHaveCSS('border-right-width', '6px')
      if (touch) {
        const frame = (await page.locator('iframe[title="編輯畫布"]').boundingBox())!
        const card = (await target.boundingBox())!
        const visible =
          Math.min(frame.y + frame.height, card.y + card.height) - Math.max(frame.y, card.y)
        expect(visible).toBeGreaterThanOrEqual(100)
        if (info.project.name === 'chromium')
          await info.attach('appearance-edit-mobile', {
            body: await page.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          })
      }
      await use(selectRadius)
      await use(applyAndSwitch)
      const radiusInput = radius.getByRole('textbox', { name: '圓角', exact: true })
      await expect(radiusInput).toBeFocused()
      await expect(target).toHaveCSS('border-right-width', '6px')
      await use(button('24px', radius))
      await expect(target).toHaveCSS('border-radius', '24px')
      await use(button('陰影', tools))
      await use(discard)
      await expect(button('新增陰影', shadow)).toBeFocused()
      await use(button('編輯 CSS', shadow))
      const shadowInput = shadow.getByRole('textbox', { name: '陰影', exact: true })
      await expect(shadowInput).toBeFocused()
      await expect(target).toHaveCSS('border-radius', '12px')

      await shadowInput.fill('0 0 -2px black')
      await use(button('邊框', tools))
      await expect(prompt.getByRole('status')).toContainText('目前的輸入無法套用')
      await expect(applyAndSwitch).toBeDisabled()
      await use(discard)
      await expect(width).toBeFocused()
      await use(button('預覽沿用上層', border))
      await expect(target).toHaveCSS('border-right-style', 'dotted')
      await use(button('陰影', tools))
      await expect(applyAndSwitch).toBeEnabled()
      await use(discard)
      await expect(target).toHaveCSS('border-right-width', '6px')
      await use(button('邊框', tools))
      await expect(width).toBeFocused()
      await expect(prompt).toBeHidden()
      await width.fill('8')
      await expect(target).toHaveCSS('border-right-width', '8px')
      await expect(cancelBorder).toBeInViewport({ ratio: 1 })
      if (touch) {
        const cancelBounds = (await cancelBorder.boundingBox())!
        await page.touchscreen.tap(
          cancelBounds.x + cancelBounds.width / 2,
          cancelBounds.y + cancelBounds.height / 2,
        )
      } else await use(cancelBorder)
      await expect(target).toHaveCSS('border-right-width', '6px')
      await expect((await action.isVisible()) ? action : more).toBeFocused()
      if (touch && !(await button('復原').isVisible())) await use(button('更多工具'))
      await use(button('復原'))
      await expect(target).toHaveCSS('border-right-width', '3px')
      if (touch && !(await button('重做').isVisible())) await use(button('更多工具'))
      await use(button('重做'))
      await expect(target).toHaveCSS('border-right-width', '6px')
      const saving = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await use(button('存檔'))
      expect((await saving).status()).toBe(200)
      await page.reload()
      if (!touch) await use(button('手機'))
      await expect(target).toHaveCSS('border-right-width', '6px')
      await expect(target).toHaveCSS('border-radius', '12px')
      await expect(target).toHaveCSS('box-shadow', 'none')
    })

    test('分別預覽並保存單邊，移除一邊覆寫時保留其他草稿', async ({ page, browser }, info) => {
      const key = `canvas-border-sides-${touch ? 'touch' : 'desktop'}`
      await seedEditorPage(page, key, draft)
      const use = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const button = (name: string, host: Page | Locator = page) =>
        host.getByRole('button', { name, exact: true })
      async function tool(name: string) {
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const target = page.frameLocator('iframe[title="編輯畫布"]').locator('#samples')
      const toolbar = page.getByRole('toolbar', { name: '元件操作' })
      const action = button('調整邊框', toolbar)
      const more = button('更多元件操作', toolbar)
      const controls = page.getByRole('group', { name: '調整邊框', exact: true })
      const scope = controls.getByRole('combobox', { name: '邊框範圍', exact: true })
      const width = controls.getByRole('spinbutton', { name: '線寬（px）', exact: true })
      const line = controls.getByRole('combobox', { name: '線型', exact: true })
      const color = controls.getByRole('textbox', { name: '邊框顏色', exact: true })
      const apply = button('套用邊框', controls)
      const inherit = button('預覽移除這邊覆寫', controls)
      const paletteToggle = button('頁面色票', controls)
      const palette = controls.getByRole('group', { name: '頁面色票', exact: true })
      async function select() {
        await target.scrollIntoViewIfNeeded()
        const bounds = (await target.boundingBox())!
        if (touch) await page.touchscreen.tap(bounds.x + 11, bounds.y + 21)
        else await page.mouse.click(bounds.x + 11, bounds.y + 21)
        await expect(target).toHaveAttribute('data-sigil-selected', '1')
      }
      async function openBorder() {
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
      await target.evaluate((el) => {
        const rule = el.ownerDocument.createElement('style')
        rule.textContent = '#samples { border-right-color: #b91c1c !important; }'
        el.ownerDocument.head.append(rule)
      })
      await select()
      await openBorder()
      await expect(width).toBeDisabled()
      await expect(paletteToggle).toBeDisabled()
      await scope.selectOption({ label: '右邊' })
      await expect(width).toBeDisabled()
      if (touch) expect((await scope.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await scope.selectOption({ label: '左邊' })
      await expect(width).toHaveValue('3')
      await width.fill('6')
      await line.selectOption('solid')
      await use(paletteToggle)
      const blue = button('#1d4ed8', palette)
      await expect(blue).toBeVisible()
      await expect(button('#334155', palette)).toHaveCount(0)
      await blue.scrollIntoViewIfNeeded()
      await expect(blue).toBeInViewport()
      await expect(target).toBeInViewport({ ratio: 0.8 })
      if (touch) expect((await blue.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'border-palette-mobile' : 'border-palette-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(blue)
      await expect(color).toHaveValue('#1d4ed8')
      await expect(paletteToggle).toBeFocused()
      await expect(palette).toBeHidden()
      await expect(button('存檔')).toBeDisabled()
      await expect(target).toHaveCSS('border-left-color', 'rgb(29, 78, 216)')
      await expect(target).toHaveCSS('border-left-width', '6px')
      await expect(target).toHaveCSS('border-right-color', 'rgb(185, 28, 28)')
      await expect(target).toHaveCSS('border-top-width', '2px')
      await expect(target).toHaveCSS('border-bottom-width', '2px')
      await scope.selectOption({ label: '下邊' })
      await width.fill('5')
      await line.selectOption('dotted')
      await color.fill('#a16207')
      await scope.selectOption({ label: '左邊' })
      await expect(width).toHaveValue('6')
      await use(button('查看原邊框', controls))
      await expect(target).toHaveCSS('border-left-width', '3px')
      await expect(target).toHaveCSS('border-bottom-width', '2px')
      await use(button('返回預覽', controls))
      await expect(target).toHaveCSS('border-left-color', 'rgb(29, 78, 216)')
      await expect(target).toHaveCSS('border-bottom-color', 'rgb(161, 98, 7)')
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'side-border-mobile' : 'side-border-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(apply)
      await tool('復原')
      await expect(target).toHaveCSS('border-left-width', '3px')
      await expect(target).toHaveCSS('border-bottom-width', '2px')
      await tool('重做')
      await expect(target).toHaveCSS('border-left-width', '6px')
      await expect(target).toHaveCSS('border-bottom-width', '5px')
      await save()
      await page.reload()
      await tool('手機')
      await expect(target).toHaveCSS('border-left-width', '6px')
      await expect(target).toHaveCSS('border-bottom-width', '5px')

      await select()
      await expect(target).toHaveCSS('border-left-color', 'rgb(29, 78, 216)')
      await openBorder()
      await use(button('粗線', controls))
      await scope.selectOption({ label: '左邊' })
      await use(inherit)
      await expect(target).toHaveCSS('border-left-style', 'dashed')
      await expect(target).toHaveCSS('border-top-width', '3px')
      await expect(target).toHaveCSS('border-bottom-style', 'solid')
      await use(apply)
      await expect(target).toHaveCSS('border-left-style', 'dashed')
      await expect(target).toHaveCSS('border-bottom-style', 'solid')
      await tool('復原')
      await expect(target).toHaveCSS('border-left-width', '6px')
      await expect(target).toHaveCSS('border-bottom-width', '5px')

      await openBorder()
      await scope.selectOption({ label: '下邊' })
      await width.fill('8')
      await scope.selectOption({ label: '左邊' })
      await use(inherit)
      await expect(target).toHaveCSS('border-left-width', '3px')
      await expect(target).toHaveCSS('border-left-style', 'dashed')
      await expect(target).toHaveCSS('border-bottom-width', '8px')
      await use(button('查看原邊框', controls))
      await expect(target).toHaveCSS('border-left-width', '6px')
      await expect(target).toHaveCSS('border-bottom-width', '5px')
      await use(button('返回預覽', controls))
      await expect(target).toHaveCSS('border-left-width', '3px')
      await use(button('返回邊框編輯', controls))
      await expect(target).toHaveCSS('border-left-width', '6px')
      await expect(target).toHaveCSS('border-bottom-width', '8px')
      await use(inherit)
      await use(apply)
      await expect(target).toHaveCSS('border-left-width', '3px')
      await expect(target).toHaveCSS('border-bottom-width', '8px')
      await tool('復原')
      await expect(target).toHaveCSS('border-left-width', '6px')
      await expect(target).toHaveCSS('border-bottom-width', '5px')
      await tool('重做')
      await expect(target).toHaveCSS('border-left-width', '3px')
      await expect(target).toHaveCSS('border-bottom-width', '8px')
      await save()
      const stored = (await page.request
        .get('/sigil/pages/' + key)
        .then((response) => response.json())) as { doc: SigilDoc }
      expect(findNode(stored.doc.root, 'samples')?.responsiveStyles).toEqual({
        tablet: { border: tabletBorder },
        mobile: { ...mobileStyle, 'border-bottom': '8px dotted rgb(161, 98, 7)' },
      })

      await tool('匯出')
      const exporting = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
      const downloading = page.waitForEvent('download')
      await use(button('下載 .html', exporting))
      const file = info.outputPath('side-border.html')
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
        const card = offline.locator('#samples')
        await expect(card).toHaveCSS('border-bottom-width', '8px')
        await expect(card).toHaveCSS('border-right-width', '3px')
        await expect(card).toHaveCSS('border-radius', '12px')
        await offline.setViewportSize({ width: 481, height: 700 })
        await expect(card).toHaveCSS('border-bottom-width', '4px')
        await expect(card).toHaveCSS('border-bottom-color', 'rgb(37, 99, 235)')
      } finally {
        await reader.close()
      }
    })
  })
}
