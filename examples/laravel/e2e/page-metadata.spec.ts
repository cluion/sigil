import { expect, test, type Locator } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import type { SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const workspaceName = '工坊開放日'
const tabTitle = '版畫體驗 & <開放報名>'
const description = '查看「套印」場次、每場名額 & 費用。\n歡迎攜帶 "速寫本"。'
const tabIcon = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAANklEQVR42mMwM95DU8QwasGoBUPYgv8kgpFsAc3jYNSCgbdgNB+MpqLRZEo7C0br5FELBo8FAPt0shSRP96JAAAAAElFTkSuQmCC',
  'base64',
)
const draft: SigilDoc = {
  version: 1,
  meta: { title: workspaceName, device: 'desktop' },
  root: {
    id: 'root',
    type: 'section',
    children: [
      { id: 'activity-title', type: 'text', tagName: 'h1', content: workspaceName },
      { id: 'late', type: 'text', tagName: 'p', content: '下午兩點開始' },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 頁面資料' : '桌面頁面資料', () => {
    test.use({
      viewport: touch ? { width: 320, height: 740 } : { width: 1440, height: 860 },
      hasTouch: touch,
    })
    test('預覽頁首、返回匯出、一次復原，儲存後由離線 HTML 讀取', async ({
      page,
      browser,
    }, info) => {
      const key = touch ? 'page-metadata-narrow' : 'page-metadata-keyboard'
      await seedEditorPage(page, key, draft)
      const press = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const settings = '頁面標題與摘要'
      const modal = page.getByRole('dialog', { name: settings, exact: true })
      const exportDialog = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
      const exportSettings = exportDialog.getByRole('button', { name: settings, exact: true })
      const exportName = exportDialog.getByRole('textbox', { name: '下載檔名', exact: true })
      const downloadHtml = exportDialog.getByRole('button', { name: '下載 .html', exact: true })
      const customFilename = '工坊開放日 - 讀者版'
      const title = modal.getByRole('textbox', { name: '分頁標題' })
      const summary = modal.getByRole('textbox', { name: '頁面摘要' })
      const preview = modal.getByRole('region', { name: '標題與摘要預覽' })
      const icon = modal.getByLabel('分頁圖示', { exact: true })
      const iconPreview = preview.locator('canvas')
      const apply = modal.getByRole('button', { name: '套用', exact: true })

      async function tool(name: string) {
        if (!(await button(name).isVisible())) await press(button('更多工具'))
        await press(button(name))
      }
      async function openFromSearch() {
        await press(button('搜尋指令'))
        const palette = page.getByRole('dialog', { name: '指令面板' })
        const query = palette.getByRole('combobox')
        await query.fill(settings)
        const option = palette.getByRole('option', { name: settings, exact: true })
        await expect(option).toBeVisible()
        if (touch) await option.tap()
        else await query.press('Enter')
        await expect(title).toBeFocused()
      }
      async function closeExport() {
        await press(exportDialog.getByRole('button', { name: '關閉', exact: true }).first())
        await expect(exportDialog).toBeHidden()
      }
      await openFromSearch()
      await expect(preview).toContainText(workspaceName)
      await title.fill('墨'.repeat(121))
      await expect(title).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await title.fill('未套用')
      if (touch) await press(modal.getByRole('button', { name: '取消', exact: true }))
      else await title.press('Escape')
      await expect(modal).toBeHidden()
      await expect(button('存檔')).toBeDisabled()

      await tool('匯出')
      await expect(exportName).toHaveValue(workspaceName)
      await exportName.fill('../讀者版')
      await expect(exportName).toHaveAttribute('aria-invalid', 'true')
      await expect(downloadHtml).toBeDisabled()
      await exportName.fill(customFilename + '.HTML')
      await expect(downloadHtml).toBeEnabled()
      await expect(exportName).toHaveAccessibleDescription('將下載 ' + customFilename + '.html')
      await press(exportSettings)
      await expect(title).toBeFocused()
      await expect(title).toHaveValue('')
      await title.fill(tabTitle)
      await summary.fill(description)
      await expect(icon).toHaveAccessibleName('分頁圖示 選擇 PNG')
      await icon.setInputFiles({
        name: 'bad.png',
        mimeType: 'image/png',
        buffer: Buffer.from('invalid'),
      })
      await expect(icon).toHaveAccessibleDescription('無法讀取這張 PNG。請改選圖片或取消這次選擇。')
      await expect(apply).toBeDisabled()
      await press(modal.getByRole('button', { name: '取消這次選擇', exact: true }))
      await expect(title).toHaveValue(tabTitle)
      const selectingFile = page.waitForEvent('filechooser')
      if (touch) await modal.getByText('選擇 PNG', { exact: true }).tap()
      else await icon.press('Space')
      await (
        await selectingFile
      ).setFiles({ name: 'studio.png', mimeType: 'image/png', buffer: tabIcon })
      await expect(iconPreview).toBeVisible()
      const embeddedIcon = await iconPreview.evaluate((canvas: HTMLCanvasElement) =>
        canvas.toDataURL(),
      )
      expect(embeddedIcon).toMatch(/^data:image\/png;base64,/)
      await expect(preview).toContainText(tabTitle)
      await expect(preview).toContainText('歡迎攜帶 "速寫本"。')
      await expect(apply).toBeInViewport()
      const box = (await modal.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(touch ? 320 : 1440)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'page-metadata-mobile' : 'page-metadata-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await press(apply)
      await expect(exportDialog).toBeVisible()
      await expect(exportSettings).toBeFocused()
      await expect(exportName).toHaveValue(customFilename + '.HTML')
      if (touch) await page.setViewportSize({ width: 320, height: 568 })
      await expect(exportName).toBeInViewport({ ratio: 1 })
      await expect(downloadHtml).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'export-filename-mobile' : 'export-filename-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      const customDownload = page.waitForEvent('download')
      if (touch) await press(downloadHtml)
      else await exportName.press('Enter')
      expect((await customDownload).suggestedFilename()).toBe(customFilename + '.html')
      if (touch) await page.setViewportSize({ width: 320, height: 740 })
      await closeExport()
      await expect(button('存檔')).toBeEnabled()
      await expect(page).toHaveTitle(workspaceName + ' — Sigil')
      await tool('復原')
      await expect(button('存檔')).toBeDisabled()
      await openFromSearch()
      await expect(title).toHaveValue('')
      await expect(summary).toHaveValue('')
      await expect(iconPreview).toBeHidden()
      await press(modal.getByRole('button', { name: '取消', exact: true }))
      await tool('重做')
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      const saved = await page.request.get('/sigil/pages/' + key)
      expect((await saved.json()).doc).toEqual({
        ...draft,
        meta: { ...draft.meta, seoTitle: tabTitle, description, icon: embeddedIcon },
      })
      await page.reload()
      await expect(page).toHaveTitle(workspaceName + ' — Sigil')
      await openFromSearch()
      await expect(title).toHaveValue(tabTitle)
      await expect(summary).toHaveValue(description)
      await expect(iconPreview).toBeVisible()
      await expect(apply).toBeDisabled()
      await press(modal.getByRole('button', { name: '取消', exact: true }))
      await tool('匯出')
      await expect(exportName).toHaveValue(workspaceName)
      const download = page.waitForEvent('download')
      await press(exportDialog.getByRole('button', { name: '下載 .html', exact: true }))
      const file = info.outputPath('printmaking.html')
      const exported = await download
      expect(exported.suggestedFilename()).toBe(workspaceName + '.html')
      await exported.saveAs(file)
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
      })
      try {
        await offline.route(/^https?:/, (route) => route.abort())
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(file).href)
        await offline.setOffline(true)
        await expect(reader).toHaveTitle(tabTitle)
        await expect(reader.locator('head meta[name="description"]')).toHaveAttribute(
          'content',
          description,
        )
        await expect(reader.locator('head link[rel="icon"][sizes="32x32"]')).toHaveAttribute(
          'href',
          embeddedIcon,
        )
        await expect(reader.getByRole('heading', { level: 1 })).toHaveText(workspaceName)
      } finally {
        await offline.close()
      }
      await closeExport()
      await openFromSearch()
      await press(modal.getByRole('button', { name: '移除圖示', exact: true }))
      await expect(iconPreview).toBeHidden()
      await press(apply)
      await expect(button('存檔')).toBeEnabled()
      await tool('復原')
      await expect(button('存檔')).toBeDisabled()
    })
  })
}
