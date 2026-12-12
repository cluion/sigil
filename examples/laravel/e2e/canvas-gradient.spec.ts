import { pathToFileURL } from 'node:url'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { findNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const tablet = 'linear-gradient(45deg, #fdf4ff, #e9d5ff) #f3e8ff'
const mobile = 'linear-gradient(to right, #dbeafe, #a5f3fc)'
const draft: SigilDoc = {
  version: 1,
  meta: { title: '手作織物' },
  root: {
    id: 'page',
    type: 'section',
    style: { padding: '20px', display: 'grid', gap: '18px' },
    children: [
      {
        id: 'workshop',
        type: 'section',
        attributes: { id: 'workshop' },
        style: { 'background-color': '#f1f5f9', 'border-radius': '12px', padding: '22px' },
        responsiveStyles: {
          tablet: { background: tablet },
          mobile: { 'background-image': mobile, 'padding-left': '24px' },
        },
        children: [
          {
            id: 'headline',
            type: 'text',
            tagName: 'h1',
            content: '手作織物',
            style: { color: '#334155' },
            responsiveStyles: { mobile: { color: '#eab308' } },
          },
        ],
      },
      {
        id: 'layered',
        type: 'section',
        attributes: { id: 'layered' },
        style: {
          padding: '22px',
          background: 'linear-gradient(#0002, #0000), radial-gradient(#f0e7ff, #dbeafe)',
        },
        children: [{ id: 'catalog-title', type: 'text', tagName: 'h2', content: '圖案目錄' }],
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 畫布漸層' : '桌面畫布漸層', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 760 }, hasTouch: touch })

    test('編輯多色標與角度，保留背景色並套用到目前裝置', async ({ page, browser }, info) => {
      const key = `canvas-gradient-${touch ? 'touch' : 'desktop'}`
      await seedEditorPage(page, key, draft)
      const use = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const button = (name: string, host: Locator | Page = page) =>
        host.getByRole('button', { name, exact: true })
      async function tool(name: string) {
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const target = frame.locator('#workshop')
      const toolbar = page.getByRole('toolbar', { name: '元件操作' })
      const action = button('調整漸層', toolbar)
      const more = button('更多元件操作', toolbar)
      const controls = page.getByRole('group', { name: '調整漸層', exact: true })
      const angle = controls.getByRole('spinbutton', { name: '角度（°）', exact: true })
      const position = controls.getByRole('spinbutton', { name: '位置（%）', exact: true })
      const positionSlider = controls.getByRole('slider', { name: '色標位置滑桿', exact: true })
      const color = controls.getByRole('textbox', { name: '色標顏色', exact: true })
      const stops = controls.getByRole('group', { name: '色標', exact: true })
      const apply = button('套用漸層', controls)
      const add = button('新增色標', controls)
      const remove = button('移除色標', controls)
      const inherit = button('預覽移除覆寫', controls)
      const paletteToggle = button('頁面色票', controls)
      const palette = controls.getByRole('group', { name: '頁面色票', exact: true })
      async function select(el: Locator) {
        await el.scrollIntoViewIfNeeded()
        const rect = (await el.boundingBox())!
        if (touch) await page.touchscreen.tap(rect.x + 11, rect.y + 22)
        else await page.mouse.click(rect.x + 11, rect.y + 22)
        await expect(el).toHaveAttribute('data-sigil-selected', '1')
      }
      async function openGradient() {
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
      await openGradient()
      await expect(angle).toBeFocused()
      await expect(angle).toHaveValue('90')
      const original = await target.evaluate((el) => getComputedStyle(el).backgroundImage)
      await expect(target).toHaveCSS('background-color', 'rgb(243, 232, 255)')
      await use(button('無漸層', controls))
      await expect(target).toHaveCSS('background-image', 'none')
      await expect(target).toHaveCSS('background-color', 'rgb(243, 232, 255)')
      await expect(positionSlider).toBeHidden()
      await use(button('海岸', controls))
      await expect(button('海岸', controls)).toHaveAttribute('aria-pressed', 'true')
      await use(add)
      await expect(position).toHaveValue('50')
      await use(paletteToggle)
      const amber = button('#eab308', palette)
      await expect(amber).toBeVisible()
      await expect(button('#334155', palette)).toHaveCount(0)
      await amber.scrollIntoViewIfNeeded()
      await expect(amber).toBeInViewport()
      await expect(target).toBeInViewport({ ratio: 0.8 })
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'gradient-palette-mobile' : 'gradient-palette-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(amber)
      await expect(color).toHaveValue('#eab308')
      await expect(target).toHaveCSS(
        'background-image',
        /rgb\(219, 234, 254\) 0%, rgb\(234, 179, 8\) 50%, rgb\(153, 225, 225\) 100%/,
      )
      await use(paletteToggle)
      await expect(amber).toHaveAttribute('aria-pressed', 'true')
      await amber.press('Escape')
      await expect(paletteToggle).toBeFocused()
      await expect(paletteToggle).toHaveAttribute('aria-expanded', 'false')
      await expect(controls).toBeVisible()
      await expect(color).toHaveValue('#eab308')
      await position.fill('45')
      await angle.fill('361')
      await expect(angle).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await angle.fill('165')
      await controls.getByRole('slider', { name: '旋轉漸層', exact: true }).press('ArrowRight')
      await expect(angle).toHaveValue('166')
      await expect(target).toHaveCSS('background-image', /linear-gradient\(166deg,/)
      await angle.fill('165')
      await use(add)
      await use(add)
      await expect(add).toBeDisabled()
      await use(stops.getByRole('button', { name: /45%/ }))
      await expect(positionSlider).toHaveValue('45')
      await positionSlider.press('ArrowRight')
      await expect(position).toHaveValue('46')
      await expect(target).toHaveCSS('background-image', /rgb\(234, 179, 8\) 46%/)
      await position.fill('50')
      await positionSlider.scrollIntoViewIfNeeded()
      const range = (await positionSlider.boundingBox())!
      const start = { x: range.x + range.width / 2, y: range.y + range.height / 2 }
      const end = { ...start, x: range.x + range.width * 0.8 }
      if (touch) expect(range.height).toBeGreaterThanOrEqual(44)
      if (!touch) {
        await page.mouse.move(start.x, start.y)
        await page.mouse.down()
        await page.mouse.move(end.x, end.y, { steps: 5 })
        await page.mouse.up()
      } else if (info.project.name === 'chromium') {
        const input = await page.context().newCDPSession(page)
        try {
          await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
          for (let step = 1; step <= 5; step++) {
            const point = { ...start, x: start.x + ((end.x - start.x) * step) / 5 }
            await input.send('Input.dispatchTouchEvent', {
              type: 'touchMove',
              touchPoints: [point],
            })
          }
          await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        } finally {
          await input.detach()
        }
      }
      if (!touch || info.project.name === 'chromium') {
        await expect.poll(async () => Number(await position.inputValue())).toBeGreaterThan(75)
        const value = Number(await position.inputValue())
        await expect(target).toHaveCSS(
          'background-image',
          new RegExp(`rgb\\(234, 179, 8\\) ${value}%`),
        )
        await expect(
          stops.getByRole('button', { name: new RegExp(`，${value}%$`) }),
        ).toHaveAttribute('aria-pressed', 'true')
      }
      await positionSlider.press('End')
      await expect(position).toHaveValue('100')
      await expect(stops.getByRole('button')).toHaveCount(5)
      await position.fill('44.5')
      await expect(positionSlider).toHaveAttribute('aria-valuetext', '44.5%')
      await expect(target).toHaveCSS('background-image', /rgb\(234, 179, 8\) 44\.5%/)
      await position.fill('44')
      await positionSlider.press('ArrowRight')
      await expect(position).toHaveValue('45')
      await use(stops.getByRole('button', { name: /22\.5%/ }))
      await use(remove)
      await use(stops.getByRole('button', { name: /72\.5%/ }))
      await use(remove)
      await expect(stops.getByRole('button')).toHaveCount(3)
      await use(stops.getByRole('button', { name: /45%/ }))
      await positionSlider.focus()
      await expect(target).toHaveCSS(
        'background-image',
        /linear-gradient\(165deg, .*rgb\(234, 179, 8\) 45%/,
      )
      const custom = await target.evaluate((el) => getComputedStyle(el).backgroundImage)
      if (touch && info.project.name === 'chromium')
        await info.attach('gradient-mobile-stops', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(button('查看原背景', controls))
      await expect(target).toHaveCSS('background-image', original)
      await expect(positionSlider).toBeDisabled()
      await expect(paletteToggle).toBeDisabled()
      await expect(apply).toBeInViewport({ ratio: 1 })
      await use(button('返回預覽', controls))
      await expect(target).toHaveCSS('background-image', custom)
      await expect(button('存檔')).toBeDisabled()
      if (touch) {
        expect(
          (await stops.getByRole('button').first().boundingBox())!.height,
        ).toBeGreaterThanOrEqual(44)
        const card = (await target.boundingBox())!
        const viewport = (await page.locator('iframe[title="編輯畫布"]').boundingBox())!
        const visible =
          Math.min(viewport.y + viewport.height, card.y + card.height) -
          Math.max(viewport.y, card.y)
        expect(visible).toBeGreaterThanOrEqual(card.height * 0.8)
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'gradient-mobile' : 'gradient-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })

      await expect(apply).toBeInViewport({ ratio: 1 })
      if (touch) {
        const bounds = (await apply.boundingBox())!
        await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
      } else await use(apply)
      await tool('復原')
      await expect(target).toHaveCSS('background-image', original)
      await tool('重做')
      await expect(target).toHaveCSS('background-image', custom)
      await save()
      await page.reload()
      await tool('手機')
      await expect(target).toHaveCSS('background-image', custom)
      await tool('匯出')
      const exporting = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
      const downloading = page.waitForEvent('download')
      await use(button('下載 .html', exporting))
      const file = info.outputPath('canvas-gradient.html')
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
        await expect(offline.locator('#workshop')).toHaveCSS('background-image', custom)
        await offline.setViewportSize({ width: 481, height: 700 })
        await expect(offline.locator('#workshop')).toHaveCSS(
          'background-image',
          /linear-gradient\(45deg,/,
        )
      } finally {
        await reader.close()
      }
      await use(button('關閉', exporting.locator('.sigil-dialog-head')))
      await select(target)
      await openGradient()
      await use(inherit)
      await expect(target).toHaveCSS('background-image', /linear-gradient\(45deg,/)
      await use(apply)
      await save()
      const stored = (await page.request
        .get('/sigil/pages/' + key)
        .then((response) => response.json())) as { doc: SigilDoc }
      expect(findNode(stored.doc.root, 'workshop')?.responsiveStyles).toEqual({
        tablet: { background: tablet },
        mobile: { 'padding-left': '24px' },
      })

      const layered = frame.locator('#layered')
      const layers = await layered.evaluate((el) => getComputedStyle(el).backgroundImage)
      await select(layered)
      await openGradient()
      await expect(angle).toBeDisabled()
      await expect(controls.getByRole('status')).toContainText('已保留原背景')
      await expect(layered).toHaveCSS('background-image', layers)
      await use(button('取消', controls))
    })
  })
}
