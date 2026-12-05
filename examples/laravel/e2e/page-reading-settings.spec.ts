import { expect, test, type Locator } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import type { SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const title = 'برنامج ورشة الطباعة'
const doc: SigilDoc = {
  version: 1,
  meta: { title, seoTitle: title, description: 'حلقتان صباحية ومسائية' },
  root: {
    id: 'page',
    type: 'section',
    children: [
      { id: 'activity-title', type: 'text', tagName: 'h1', content: title },
      {
        id: 'sessions',
        type: 'section',
        attributes: { id: 'sessions' },
        style: { display: 'flex', gap: '12px' },
        children: [
          { id: 'morning', type: 'text', tagName: 'span', content: 'صباحاً' },
          { id: 'evening', type: 'text', tagName: 'span', content: 'مساءً' },
        ],
      },
    ],
  },
}

async function expectOrder(row: Locator, direction: 'ltr' | 'rtl') {
  await expect(row).toHaveCSS('direction', direction)
  await expect
    .poll(() =>
      row.evaluate((element) => {
        const [first, second] = element.children
        return first!.getBoundingClientRect().left > second!.getBoundingClientRect().left
      }),
    )
    .toBe(direction === 'rtl')
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 頁面閱讀設定' : '桌面頁面閱讀設定', () => {
    test.use({
      viewport: touch ? { width: 320, height: 740 } : { width: 1440, height: 860 },
      hasTouch: touch,
    })
    test('預覽語言與方向，一步復原，裝置比較和離線 HTML 使用相同閱讀順序', async ({
      page,
      browser,
    }, info) => {
      const key = touch ? 'reading-settings-touch' : 'reading-settings-keyboard'
      await seedEditorPage(page, key, doc)
      const press = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const row = canvas.locator('#sessions')
      const node = await row.elementHandle()
      await expectOrder(row, 'ltr')
      const label = '頁面語言與閱讀方向'
      const modal = page.getByRole('dialog', { name: label, exact: true })
      const language = modal.getByLabel('內容語言', { exact: true })
      const direction = modal.getByRole('combobox', { name: '閱讀方向', exact: true })
      const apply = modal.getByRole('button', { name: '套用', exact: true })
      const preview = modal.locator('[data-page-reading-example]')

      async function tool(name: string) {
        if (!(await button(name).isVisible())) await press(button('更多工具'))
        await press(button(name))
      }
      async function openFromSearch() {
        await press(button('搜尋指令'))
        const palette = page.getByRole('dialog', { name: '指令面板' })
        const query = palette.getByRole('combobox')
        await query.fill(label)
        const option = palette.getByRole('option', { name: label, exact: true })
        await expect(option).toBeVisible()
        if (touch) await option.tap()
        else await query.press('Enter')
        await expect(language).toBeFocused()
      }

      await openFromSearch()
      await language.fill('ar_EG')
      await direction.selectOption('rtl')
      await expect(language).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await language.fill('ar-EG')
      await expect(preview).toHaveAttribute('lang', 'ar-EG')
      await expect(preview).toHaveAttribute('dir', 'rtl')
      await expect(preview).toHaveText(title)
      await expect(apply).toBeInViewport()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'page-reading-mobile' : 'page-reading-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await press(apply)
      await expect(modal).toBeHidden()
      await expect(canvas.locator('html')).toHaveAttribute('lang', 'ar-EG')
      await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hant')
      await expectOrder(row, 'rtl')
      expect(await node!.evaluate((element) => element.isConnected)).toBe(true)
      await tool('復原')
      await expectOrder(row, 'ltr')
      await expect(canvas.locator('html')).not.toHaveAttribute('lang', 'ar-EG')
      await expect(button('存檔')).toBeDisabled()
      await tool('重做')
      await expectOrder(row, 'rtl')

      await tool('預覽')
      await expectOrder(row, 'rtl')
      await tool('比較裝置')
      const compare = page.getByRole('dialog', { name: '比較裝置', exact: true })
      for (const index of [0, 1]) {
        await expect
          .poll(() =>
            compare.evaluate((element, pane) => {
              const frame = element.querySelectorAll('iframe')[pane]
              const inner = frame?.contentDocument
              const [first, second] = inner?.querySelector('#sessions')?.children ?? []
              if (!inner || !first || !second) return
              return {
                language: inner.documentElement.lang,
                direction: inner.documentElement.dir,
                rightFirst:
                  first.getBoundingClientRect().left > second.getBoundingClientRect().left,
              }
            }, index),
          )
          .toEqual({ language: 'ar-EG', direction: 'rtl', rightFirst: true })
      }
      if (info.project.name === 'chromium' && !touch)
        await info.attach('page-reading-compare', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await press(compare.getByRole('button', { name: '關閉', exact: true }))
      await tool('編輯')
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      const saved = await page.request.get('/sigil/pages/' + key)
      expect((await saved.json()).doc).toEqual({
        ...doc,
        meta: { ...doc.meta, language: 'ar-EG', direction: 'rtl' },
      })
      await page.reload()
      await expectOrder(row, 'rtl')

      await tool('匯出')
      const exportDialog = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
      const settings = exportDialog.getByRole('button', { name: label, exact: true })
      await press(settings)
      await expect(language).toHaveValue('ar-EG')
      await expect(direction).toHaveValue('rtl')
      await expect(apply).toBeDisabled()
      await press(modal.getByRole('button', { name: '取消', exact: true }))
      await expect(settings).toBeFocused()
      const download = page.waitForEvent('download')
      await press(exportDialog.getByRole('button', { name: '下載 .html', exact: true }))
      const file = info.outputPath('arabic-workshop.html')
      await (await download).saveAs(file)
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
      })
      try {
        await offline.route(/^https?:/, (route) => route.abort())
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(file).href)
        await offline.setOffline(true)
        await expect(reader).toHaveTitle(title)
        await expect(reader.locator('html')).toHaveAttribute('lang', 'ar-EG')
        await expect(reader.locator('html')).toHaveAttribute('dir', 'rtl')
        await expectOrder(reader.locator('#sessions'), 'rtl')
      } finally {
        await offline.close()
      }
    })
  })
}
