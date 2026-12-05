import { pathToFileURL } from 'node:url'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { findNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const draft: SigilDoc = {
  version: 1,
  meta: { title: '版畫工作坊' },
  root: {
    id: 'page',
    type: 'section',
    style: { padding: '20px', display: 'grid', gap: '18px' },
    children: [
      { id: 'title', type: 'text', tagName: 'h1', content: '版畫工作坊' },
      {
        id: 'samples',
        type: 'image',
        attributes: {
          id: 'samples',
          src: '/workshop-printmaking.webp',
          alt: '版畫作品與製作工具',
        },
        style: {
          width: '156px',
          height: '104px',
          'object-fit': 'cover',
          'justify-self': 'center',
          transform: 'translateY(6px)',
          rotate: '-12deg',
          scale: '1.1 0.9',
        },
        responsiveStyles: {
          tablet: { rotate: '-8deg', scale: '-1.1 0.9' },
          mobile: { rotate: '12deg', scale: '1.2 0.95', 'border-radius': '10px' },
        },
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
  test.describe(touch ? '320 px 畫布方向' : '桌面畫布方向', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 568 : 760 },
      hasTouch: touch,
    })

    test('預覽旋轉與翻轉，存檔時保留獨立變形及裝置設定', async ({ page, browser }, info) => {
      const key = `canvas-orientation-${touch ? 'touch' : 'desktop'}`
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
      const action = button('旋轉與翻轉', toolbar)
      const more = button('更多元件操作', toolbar)
      const controls = page.getByRole('group', { name: '旋轉與翻轉', exact: true })
      const angle = controls.getByRole('spinbutton', { name: '角度（°）', exact: true })
      const slider = controls.getByRole('slider', { name: '旋轉角度滑桿', exact: true })
      const horizontal = button('水平翻轉', controls)
      const vertical = button('垂直翻轉', controls)
      const apply = button('套用方向', controls)
      const inherit = button('預覽沿用上層', controls)

      async function select(el: Locator, x = 0.5, y = 0.5) {
        await el.scrollIntoViewIfNeeded()
        const rect = (await el.boundingBox())!
        const at = { x: rect.x + rect.width * x, y: rect.y + rect.height * y }
        if (touch) await page.touchscreen.tap(at.x, at.y)
        else await page.mouse.click(at.x, at.y)
        await expect(el).toHaveAttribute('data-sigil-selected', '1')
      }

      async function openOrientation() {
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
      await openOrientation()
      const originalTransform = await target.evaluate((el) => getComputedStyle(el).transform)
      const active = button('方向', controls.getByRole('group', { name: '外觀工具' }))
      await expect(active).toHaveAttribute('aria-pressed', 'true')
      await expect(active).toBeInViewport({ ratio: 1 })
      await expect(angle).toBeFocused()
      await expect(angle).toHaveValue('12')
      await expect(apply).toBeDisabled()
      await use(button('順轉 90°', controls))
      await expect(target).toHaveCSS('rotate', '102deg')
      await slider.press('ArrowLeft')
      await expect(angle).toHaveValue('101')
      if (touch) {
        await slider.scrollIntoViewIfNeeded()
        const bounds = (await slider.boundingBox())!
        expect(bounds.height).toBeGreaterThanOrEqual(44)
        await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
        expect(Math.abs(Number(await slider.inputValue()))).toBeLessThanOrEqual(20)
      }
      await angle.fill('181')
      await expect(angle).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await angle.fill('-17.5')
      await use(horizontal)
      await use(vertical)
      await expect(target).toHaveCSS('scale', '-1.2 -0.95')
      await use(vertical)
      await expect(target).toHaveCSS('scale', '-1.2 0.95')
      await expect(target).toHaveCSS('rotate', '-17.5deg')
      await expect(target).toHaveCSS('transform', originalTransform)

      await use(button('查看原方向', controls))
      await expect(target).toHaveCSS('rotate', '12deg')
      await expect(target).toHaveCSS('scale', '1.2 0.95')
      await expect(horizontal).toBeDisabled()
      await use(button('返回預覽', controls))
      await expect(target).toHaveCSS('rotate', '-17.5deg')
      await expect(target).toHaveCSS('scale', '-1.2 0.95')
      await expect(button('存檔')).toBeDisabled()
      await angle.scrollIntoViewIfNeeded()
      await expect(apply).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'orientation-mobile' : 'orientation-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
        if (touch) {
          await horizontal.scrollIntoViewIfNeeded()
          await expect(horizontal).toBeInViewport({ ratio: 1 })
          await expect(apply).toBeInViewport({ ratio: 1 })
          await info.attach('orientation-mobile-flips', {
            body: await page.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          })
        }
      }

      await use(apply)
      await tool('復原')
      await expect(target).toHaveCSS('rotate', '12deg')
      await expect(target).toHaveCSS('scale', '1.2 0.95')
      await tool('重做')
      await expect(target).toHaveCSS('rotate', '-17.5deg')
      await expect(target).toHaveCSS('scale', '-1.2 0.95')
      await save()
      await page.reload()
      if (!touch) await tool('手機')
      await expect(target).toHaveCSS('rotate', '-17.5deg')
      await expect(target).toHaveCSS('scale', '-1.2 0.95')
      await tool('匯出')
      const exporting = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
      const downloading = page.waitForEvent('download')
      await use(button('下載 .html', exporting))
      const file = info.outputPath('canvas-orientation.html')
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
        const image = offline.locator('#samples')
        await expect(image).toHaveCSS('rotate', '-17.5deg')
        await expect(image).toHaveCSS('scale', '-1.2 0.95')
        await expect(image).toHaveCSS('transform', originalTransform)
        await offline.setViewportSize({ width: 481, height: 700 })
        await expect(image).toHaveCSS('rotate', '-8deg')
        await expect(image).toHaveCSS('scale', '-1.1 0.9')
        await offline.setViewportSize({ width: 1024, height: 700 })
        await expect(image).toHaveCSS('rotate', '-12deg')
        await expect(image).toHaveCSS('scale', '1.1 0.9')
      } finally {
        await reader.close()
      }
      await use(button('關閉', exporting.locator('.sigil-dialog-head')))
      await select(target)
      await openOrientation()
      await use(inherit)
      await expect(target).toHaveCSS('rotate', '-8deg')
      await expect(target).toHaveCSS('scale', '-1.1 0.9')
      await use(apply)
      await save()
      const stored = (await page.request
        .get('/sigil/pages/' + key)
        .then((response) => response.json())) as { doc: SigilDoc }
      expect(findNode(stored.doc.root, 'samples')?.responsiveStyles?.mobile).toEqual({
        'border-radius': '10px',
      })

      const fixed = frame.locator('#fixed')
      await select(fixed, 0.05, 0.14)
      await fixed.evaluate((el) => {
        const sheet = el.ownerDocument.createElement('style')
        sheet.textContent = '#fixed { rotate: 10deg !important; }'
        el.ownerDocument.head.append(sheet)
      })
      await openOrientation()
      await expect(angle).toBeDisabled()
      await expect(horizontal).toBeFocused()
      await use(horizontal)
      await expect(fixed).toHaveCSS('rotate', '10deg')
      await expect(fixed).toHaveCSS('scale', '-1 1')
      await use(button('取消', controls))
      await expect(fixed).toHaveCSS('scale', 'none')
    })
  })
}
