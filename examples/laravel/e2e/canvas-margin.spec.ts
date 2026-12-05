import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import { findNode, type ComponentNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const card = (id: string, title: string): ComponentNode => ({
  id,
  type: 'section',
  tagName: 'article',
  name: title,
  attributes: { id },
  style: { padding: '16px', margin: '0px', 'background-color': '#eef2ff' },
  children: [{ id: id + '-title', type: 'text', tagName: 'h2', content: title }],
})

const draft: SigilDoc = {
  version: 1,
  meta: { title: '版畫教室' },
  root: {
    id: 'page',
    type: 'section',
    style: { padding: '20px', display: 'flex', 'flex-direction': 'column', gap: '12px' },
    children: [
      { id: 'title', type: 'text', tagName: 'h1', content: '版畫教室' },
      card('materials', '準備材料'),
      {
        ...card('workshop', '版畫示範'),
        responsiveStyles: {
          tablet: { margin: '4px calc(2px + 4px)' },
          mobile: { 'padding-left': '20px' },
        },
      },
      card('practice', '自由練習'),
    ],
  },
}

function gaps(card: Locator) {
  return card.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    const distances = [
      rect.top - el.previousElementSibling!.getBoundingClientRect().bottom,
      el.nextElementSibling!.getBoundingClientRect().top - rect.bottom,
    ]
    return distances.map((distance) => Math.round(distance * 100) / 100)
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控外距' : '桌面鍵盤外距', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 800 }, hasTouch: touch })

    test('在畫布預覽、儲存負外距，再沿用平板外距並一次復原', async ({ page, browser }, info) => {
      const key = 'canvas-margin-' + (touch ? 'mobile' : 'keyboard')
      await seedEditorPage(page, key, draft)
      const button = (name: string, host: Pick<typeof page, 'getByRole'> | Locator = page) =>
        host.getByRole('button', { name, exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function tool(name: string) {
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const workshop = frame.locator('#workshop')
      const toolbar = page.getByRole('toolbar', { name: '元件操作' })
      const open = button('調整外距', toolbar)
      const more = button('更多元件操作', toolbar)
      const controls = page.getByRole('group', { name: '調整外距', exact: true })
      const sides = controls.getByRole('combobox', { name: '方向' })
      const input = controls.getByRole('spinbutton', { name: '外距（px）' })
      await tool('手機')
      async function selectWorkshop() {
        await workshop.scrollIntoViewIfNeeded()
        const box = (await workshop.boundingBox())!
        if (touch) await page.touchscreen.tap(box.x + 8, box.y + 8)
        else await page.mouse.click(box.x + 8, box.y + 8)
        await expect(workshop).toHaveAttribute('data-sigil-selected', '1')
      }
      await selectWorkshop()
      await expect.poll(() => gaps(workshop)).toEqual([16, 16])
      async function openMargin() {
        await expect(open.or(more).first()).toBeVisible()
        if (!(await open.isVisible())) await use(more)
        await use(open)
        await expect(sides).toBeFocused()
        if (touch) await expect(button('更多工具')).toHaveAttribute('aria-expanded', 'false')
      }

      await openMargin()
      await sides.selectOption('vertical')
      await input.fill('-6')
      await expect(workshop).toHaveCSS('margin', '-6px 6px')
      await expect.poll(() => gaps(workshop)).toEqual([6, 6])
      if (touch) await use(button('取消', controls))
      else await input.press('Escape')
      await expect(controls).toBeHidden()
      await expect.poll(() => gaps(workshop)).toEqual([16, 16])

      await openMargin()
      await sides.selectOption('vertical')
      await input.fill('-18')
      await expect.poll(() => gaps(workshop)).toEqual([-6, -6])
      await sides.selectOption('horizontal')
      await input.fill('16')
      await expect(workshop).toHaveCSS('margin', '-18px 16px')
      await expect(workshop).toHaveCSS('padding-left', '20px')
      if (touch) expect((await input.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'margin-mobile' : 'margin-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(button('套用外距', controls))
      await expect(controls).toBeHidden()
      await tool('復原')
      await expect(workshop).toHaveCSS('margin', '4px 6px')
      await expect(button('復原')).toBeDisabled()
      await tool('重做')
      await expect(workshop).toHaveCSS('margin', '-18px 16px')
      const saved = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saved).status()).toBe(200)
      await page.reload()
      await tool('手機')
      await expect(workshop).toHaveCSS('margin', '-18px 16px')

      await tool('匯出')
      const download = page.waitForEvent('download')
      await use(button('下載 .html', page.getByRole('dialog')))
      const file = info.outputPath('canvas-margin.html')
      await (await download).saveAs(file)
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
        viewport: { width: 480, height: 780 },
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
        const article = reader.locator('#workshop')
        await expect(article).toHaveCSS('margin', '-18px 16px')
        await expect.poll(() => gaps(article)).toEqual([-6, -6])
        await reader.setViewportSize({ width: 481, height: 780 })
        await expect(article).toHaveCSS('margin', '4px 6px')
        await expect.poll(() => gaps(article)).toEqual([16, 16])
        expect(requests).toEqual([])
      } finally {
        await offline.close()
      }

      await use(
        page
          .getByRole('dialog')
          .locator('.sigil-dialog-head')
          .getByRole('button', { name: '關閉' }),
      )
      await selectWorkshop()
      await openMargin()
      const inherit = button('預覽沿用上層', controls)
      await input.fill('-12')
      await expect(workshop).toHaveCSS('margin-top', '-12px')
      await use(inherit)
      await expect(workshop).toHaveCSS('margin', '4px 6px')
      await expect(input).toBeHidden()
      await expect(controls.getByRole('note')).toContainText('清除此裝置的外距覆寫')
      await use(button('返回調整數值', controls))
      await expect(input).toHaveValue('-12')
      await expect(workshop).toHaveCSS('margin-top', '-12px')
      await use(inherit)
      await use(button('取消', controls))
      await expect(workshop).toHaveCSS('margin', '-18px 16px')

      await openMargin()
      await use(inherit)
      await expect.poll(() => gaps(workshop)).toEqual([16, 16])
      await expect(workshop).toHaveCSS('padding-left', '20px')
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'inherit-margin-mobile' : 'inherit-margin-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(button('套用外距', controls))
      await expect(controls).toBeHidden()
      await expect(workshop).toHaveCSS('margin', '4px 6px')
      await tool('復原')
      await expect(workshop).toHaveCSS('margin', '-18px 16px')
      await tool('重做')
      await expect(workshop).toHaveCSS('margin', '4px 6px')
      const savedInheritance = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await savedInheritance).status()).toBe(200)
      const { doc } = (await page.request.get('/sigil/pages/' + key).then((r) => r.json())) as {
        doc: SigilDoc
      }
      expect(findNode(doc.root, 'workshop')?.responsiveStyles).toEqual({
        tablet: { margin: '4px calc(2px + 4px)' },
        mobile: { 'padding-left': '20px' },
      })
      await page.reload()
      await tool('手機')
      await expect(workshop).toHaveCSS('margin', '4px 6px')
      await expect(workshop).toHaveCSS('padding-left', '20px')
    })
  })
}
