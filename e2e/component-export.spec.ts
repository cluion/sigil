import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const sandboxDenial =
  "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })
const breakpointChecks = [
  [480, '18px'],
  [481, '24px'],
  [768, '24px'],
  [769, '32px'],
] as const
const readerUrl = 'https://workshops.example/agenda?season=fall&view=print'

const fixture: SigilDoc = {
  version: 1,
  meta: { language: 'zh-Hant', direction: 'ltr', title: '整份活動頁', canonicalUrl: readerUrl },
  stylesheets: [{ id: 'event-theme', rules: '.event-card{background-color:#f5dcc0}' }],
  root: {
    id: 'event-page',
    type: 'section',
    children: [
      {
        id: 'event-card',
        type: 'section',
        name: '活動卡片',
        className: 'event-card',
        attributes: { 'aria-labelledby': 'card-title' },
        children: [
          {
            id: 'headline',
            type: 'text',
            tagName: 'h2',
            attributes: { id: 'card-title' },
            content: '秋日版畫工作坊',
            style: { 'font-size': '32px' },
            responsiveStyles: { tablet: { 'font-size': '24px' }, mobile: { 'font-size': '18px' } },
          },
          {
            id: 'card-link',
            type: 'text',
            tagName: 'a',
            attributes: { href: '#outside-card', 'aria-describedby': 'card-title outside-card' },
            content: '查看場次',
          },
          {
            id: 'card-note',
            type: 'text',
            tagName: 'p',
            children: [
              { id: 'note-label', type: 'text', tagName: 'span', content: '備註：' },
              { id: 'note-body', type: 'text', tagName: 'strong', content: '請準時' },
            ],
          },
          {
            id: 'device-note',
            type: 'text',
            tagName: 'p',
            hiddenOn: ['desktop', 'mobile'],
            content: '只顯示在平板',
          },
          {
            id: 'copy-as-literal',
            type: 'text',
            tagName: 'p',
            content: '## [手冊] <標籤> *星號*',
          },
          {
            id: 'hidden-note',
            type: 'text',
            tagName: 'p',
            style: { display: 'none' },
            content: '隱藏文字',
          },
          {
            id: 'workshop-steps',
            type: 'section',
            tagName: 'ol',
            attributes: { start: '7' },
            children: [
              {
                id: 'check-in',
                type: 'text',
                tagName: 'li',
                content: '報到',
                children: [
                  {
                    id: 'check-in-details',
                    type: 'section',
                    tagName: 'ul',
                    children: [
                      { id: 'notice', type: 'text', tagName: 'li', content: '出示通知' },
                      {
                        id: 'materials',
                        type: 'section',
                        tagName: 'li',
                        children: [
                          { id: 'pick-up', type: 'text', tagName: 'p', content: '領取材料' },
                          { id: 'quantity', type: 'text', tagName: 'p', content: '核對份數' },
                        ],
                      },
                    ],
                  },
                ],
              },
              {
                id: 'tablet-step',
                type: 'text',
                tagName: 'li',
                hiddenOn: ['desktop', 'mobile'],
                content: '平板說明',
              },
              { id: 'briefing', type: 'text', tagName: 'li', content: '聽取說明' },
              {
                id: 'printing',
                type: 'text',
                tagName: 'li',
                attributes: { value: '12' },
                content: '開始印製',
              },
              { id: 'cleanup', type: 'text', tagName: 'li', content: '整理桌面' },
            ],
          },
          {
            id: 'closing-check',
            type: 'section',
            tagName: 'ol',
            attributes: { reversed: '' },
            children: [
              { id: 'inspect', type: 'text', tagName: 'li', content: '確認作品' },
              { id: 'return-tool', type: 'text', tagName: 'li', content: '交回工具' },
            ],
          },
        ],
      },
      {
        id: 'another-section',
        type: 'text',
        tagName: 'p',
        attributes: { id: 'outside-card' },
        content: '這段文字只在原活動頁',
      },
    ],
  },
}
const expectedText = [
  '秋日版畫工作坊',
  '查看場次',
  '備註：請準時',
  '## [手冊] <標籤> *星號*',
  '7. 報到',
  '   • 出示通知',
  '   • 領取材料',
  '     核對份數',
  '8. 聽取說明',
  '12. 開始印製',
  '13. 整理桌面',
  '2. 確認作品',
  '1. 交回工具',
].join('\n')
const expectedMarkdown = [
  '## 秋日版畫工作坊',
  '',
  '[查看場次](<#outside-card>)',
  '',
  '備註：**請準時**',
  '',
  '\\#\\# \\[手冊\\] \\<標籤\\> \\*星號\\*',
  '',
  '- 7\\. 報到',
  '',
  '  - 出示通知',
  '  - 領取材料',
  '',
  '    核對份數',
  '- 8\\. 聽取說明',
  '- 12\\. 開始印製',
  '- 13\\. 整理桌面',
  '',
  '- 2\\. 確認作品',
  '- 1\\. 交回工具',
].join('\n')

test('Studio 從元件工具列複製響應式片段，並下載可獨立開啟的元件', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 820 })
  const errors = await prepareDemo(page)
  await page.addInitScript((fixture) => {
    localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(fixture))
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          sessionStorage.setItem('copied-component', text)
        },
      },
    })
  }, fixture)
  await page.goto('/activity/')
  const row = page.getByRole('treeitem', { name: '活動卡片', exact: true })
  await row.press('Enter')
  const name = '匯出元件'
  const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
  const action = button(toolbar, name)
  if (!(await action.isVisible())) {
    await button(toolbar, '更多元件操作').press('Enter')
    const search = toolbar.getByRole('searchbox')
    if (await search.isVisible()) await search.fill(name)
  }
  await action.press('Enter')
  const dialog = page.getByRole('dialog', { name, exact: true })
  const source = dialog.getByRole('textbox', { name: 'HTML 片段', exact: true })
  const copy = button(dialog, '複製 HTML')
  await expect(copy).toBeFocused()
  await expect(source).toHaveValue(/@media \(max-width:480px\)/)
  await expect(source).toHaveValue(/<h2[^>]*>秋日版畫工作坊<\/h2>/)
  await expect(source).not.toHaveValue(
    /outside-card">這段文字只在原活動頁|data-sigil-document-style/,
  )
  const references = dialog.locator('summary')
  await expect(references).toHaveText('2 個參照缺少片段內的目標')
  await references.press('Enter')
  await expect(dialog.locator('code')).toHaveText([
    'href="#outside-card"',
    'aria-describedby="card-title outside-card"',
  ])
  const clean = dialog.getByRole('checkbox', { name: '清理指向原頁的參照', exact: true })
  await expect(clean).not.toBeChecked()
  await copy.press('Enter')
  await expect(dialog.getByRole('status')).toHaveText('已複製 HTML。')
  expect(await page.evaluate(() => sessionStorage.getItem('copied-component'))).toBe(
    await source.inputValue(),
  )
  const relink = dialog.getByRole('checkbox', { name: '讓片段外的連結連回原頁', exact: true })
  await relink.check()
  const originalUrl = dialog.getByRole('textbox', { name: '原頁網址', exact: true })
  await expect(originalUrl).toHaveValue(readerUrl)
  await expect(dialog.locator('.sigil-component-export-link-results')).toContainText(
    readerUrl + '#outside-card',
  )
  await expect(source).toHaveValue(
    /href="https:\/\/workshops\.example\/agenda\?season=fall&amp;view=print#outside-card"/,
  )
  await expect(source).toHaveValue(/aria-describedby="card-title outside-card"/)
  await clean.check()
  await expect(references).toHaveText('片段外參照已處理')
  await expect(source).toHaveValue(/aria-describedby="card-title"[^>]*>查看場次<\/a>/)
  await copy.press('Enter')
  await expect(dialog.getByRole('status')).toHaveText('已複製 HTML。')
  expect(await page.evaluate(() => sessionStorage.getItem('copied-component'))).toBe(
    await source.inputValue(),
  )
  const relinkedDownload = page.waitForEvent('download')
  await button(dialog, '下載 .html').press('Enter')
  const relinkedFile = await relinkedDownload
  const relinkedHtml = await readFile(await relinkedFile.path(), 'utf8')
  expect(relinkedHtml).toContain(
    'href="https://workshops.example/agenda?season=fall&amp;view=print#outside-card"',
  )
  expect(relinkedHtml).toContain('aria-describedby="card-title"')
  const liveLink = page
    .frameLocator('iframe[title="編輯畫布"]')
    .locator('[data-sigil-id="card-link"]')
  await expect(liveLink).toHaveAttribute('href', '#outside-card')
  await relink.uncheck()
  await clean.uncheck()
  await clean.check()
  await expect(references).toHaveText('片段外參照已清理')
  await expect(source).toHaveValue(/aria-describedby="card-title"[^>]*>查看場次<\/a>/)
  await expect(source).not.toHaveValue(/outside-card/)
  await clean.uncheck()
  await expect(source).toHaveValue(/href="#outside-card"/)
  await clean.check()
  await copy.press('Enter')
  await expect(dialog.getByRole('status')).toHaveText('已複製 HTML。')
  expect(await page.evaluate(() => sessionStorage.getItem('copied-component'))).toBe(
    await source.inputValue(),
  )
  await references.press('Enter')

  const include = dialog.getByRole('checkbox', { name: '包含頁面 CSS', exact: true })
  const layout = button(dialog, '版面預覽')
  const width = dialog.getByRole('spinbutton', { name: '預覽寬度（px）', exact: true })
  const previewFrame = dialog.locator('iframe')
  await expect(previewFrame).toHaveCount(0)
  await layout.press('Enter')
  await expect(layout).toHaveAttribute('aria-pressed', 'true')
  await expect(previewFrame).toHaveAttribute('sandbox', 'allow-same-origin')
  await expect(source).toBeHidden()
  const fragment = previewFrame.contentFrame()
  const heading = fragment.getByRole('heading', { name: '秋日版畫工作坊' })
  const card = fragment.locator('.event-card')
  await expect(fragment.getByRole('link', { name: '查看場次' })).toHaveCount(0)
  await expect(fragment.getByText('查看場次')).toBeVisible()
  await expect(button(dialog, '桌面')).toHaveAttribute('aria-pressed', 'true')
  await expect(previewFrame).toHaveCSS('width', '960px')
  await expect(heading).toHaveCSS('font-size', '32px')
  await expect(card).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(fragment.getByText('這段文字只在原活動頁')).toHaveCount(0)
  await button(dialog, '平板').press('Enter')
  await expect(previewFrame).toHaveCSS('width', '768px')
  await expect(heading).toHaveCSS('font-size', '24px')
  await button(dialog, '手機').press('Enter')
  await expect(previewFrame).toHaveCSS('width', '375px')
  await expect(heading).toHaveCSS('font-size', '18px')
  for (const [px, fontSize] of breakpointChecks) {
    await width.fill(String(px))
    await width.press('Enter')
    await expect(width).toBeFocused()
    await expect(previewFrame).toHaveCSS('width', px + 'px')
    await expect(heading).toHaveCSS('font-size', fontSize)
  }
  for (const invalid of ['0', '7681', '480.5']) {
    await width.fill(invalid)
    await width.press('Enter')
    await expect(width).toHaveAttribute('aria-invalid', 'true')
    await expect(dialog.getByRole('alert')).toHaveText('請輸入 1 至 7680 之間的整數。')
    await expect(previewFrame).toHaveCSS('width', '769px')
  }
  await button(dialog, '手機').press('Enter')
  await expect(width).toHaveValue('375')
  await expect(width).toHaveAttribute('aria-invalid', 'false')
  await width.fill('481')
  await width.press('Tab')
  await expect(heading).toHaveCSS('font-size', '24px')
  await include.check()
  await expect(card).toHaveCSS('background-color', 'rgb(245, 220, 192)')
  await expect(button(dialog, '平板')).toHaveAttribute('aria-pressed', 'true')
  await expect(width).toHaveValue('481')
  await expect(previewFrame).toHaveCSS('width', '481px')
  await include.uncheck()
  await expect(card).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await include.check()
  await button(dialog, '純文字').press('Enter')
  const text = dialog.getByRole('textbox', { name: '純文字', exact: true })
  await expect(text).toHaveValue(expectedText)
  await expect(include).toBeHidden()
  await expect(references).toBeHidden()
  await button(dialog, '複製純文字').press('Enter')
  await expect(dialog.getByRole('status')).toHaveText('已複製純文字。')
  expect(await page.evaluate(() => sessionStorage.getItem('copied-component'))).toBe(expectedText)
  const textDownload = page.waitForEvent('download')
  await button(dialog, '下載 .txt').press('Enter')
  const textFile = await textDownload
  expect(textFile.suggestedFilename()).toBe('sigil-活動卡片.txt')
  const textPath = info.outputPath('exported-component.txt')
  await textFile.saveAs(textPath)
  expect(await readFile(textPath, 'utf8')).toBe(expectedText)
  await button(dialog, 'Markdown').press('Enter')
  const markdown = dialog.getByRole('textbox', { name: 'Markdown', exact: true })
  await expect(markdown).toHaveValue(expectedMarkdown)
  await button(dialog, '複製 Markdown').press('Enter')
  await expect(dialog.getByRole('status')).toHaveText('已複製 Markdown。')
  expect(await page.evaluate(() => sessionStorage.getItem('copied-component'))).toBe(
    expectedMarkdown,
  )
  const markdownDownload = page.waitForEvent('download')
  await button(dialog, '下載 .md').press('Enter')
  const markdownFile = await markdownDownload
  expect(markdownFile.suggestedFilename()).toBe('sigil-活動卡片.md')
  const markdownPath = info.outputPath('exported-component.md')
  await markdownFile.saveAs(markdownPath)
  expect(await readFile(markdownPath, 'utf8')).toBe(expectedMarkdown)
  await button(dialog, 'HTML 片段').press('Enter')
  await expect(include).toBeChecked()
  await expect(previewFrame).toHaveCount(0)
  await expect(source).toHaveValue(/data-sigil-document-style="event-theme"/)
  await layout.press('Enter')
  await expect(previewFrame).toHaveCSS('width', '481px')
  await expect(heading).toHaveCSS('font-size', '24px')
  const downloaded = page.waitForEvent('download')
  await button(dialog, '下載 .html').press('Enter')
  const file = await downloaded
  expect(file.suggestedFilename()).toBe('sigil-活動卡片.html')
  const path = info.outputPath('exported-component.html')
  await file.saveAs(path)
  const html = await readFile(path, 'utf8')
  expect(html).toContain('<html lang="zh-Hant" dir="ltr">')
  expect(html).toContain('<title>活動卡片</title>')
  expect(html).not.toContain('這段文字只在原活動頁')
  expect(html).not.toContain('outside-card')
  expect(html).toContain('<a aria-describedby="card-title">查看場次</a>')
  const preview = await page.context().newPage()
  await preview.setViewportSize({ width: 481, height: 740 })
  await preview.goto(pathToFileURL(path).href)
  await expect(preview.locator('.event-card')).toHaveCSS('background-color', 'rgb(245, 220, 192)')
  for (const [px, fontSize] of breakpointChecks) {
    await preview.setViewportSize({ width: px, height: 740 })
    await expect(preview.getByRole('heading', { name: '秋日版畫工作坊' })).toHaveCSS(
      'font-size',
      fontSize,
    )
  }
  await preview.close()

  await button(dialog, '關閉').press('Enter')
  await expect(previewFrame).toHaveCount(0)
  await expect(action).toBeFocused()
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(
    page.frameLocator('.sigil-canvas-iframe').getByRole('link', { name: '查看場次' }),
  ).toHaveAttribute('href', '#outside-card')
  expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
})

test.describe('320 px SDK 元件匯出', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })
  test('可從指令預覽元件，剪貼簿受限時切回 HTML 並選取內容', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async () => {
            throw new Error('Clipboard unavailable')
          },
        },
      })
    })
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate((fixture) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, { children: fixture.root.children })
      engine.select('event-card')
    }, fixture)
    await page.locator('.sigil-viewport-width-trigger').tap()
    const canvasWidth = page
      .getByRole('dialog', { name: 'Canvas width', exact: true })
      .getByRole('spinbutton', { name: 'Width (px)', exact: true })
    await canvasWidth.fill('417')
    await canvasWidth.press('Enter')
    const canvas = page.locator('.sigil-canvas-iframe')
    await expect(canvas).toHaveCSS('width', '417px')
    const trigger = button(page, 'Search commands')
    await trigger.tap()
    const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
    await palette.getByRole('combobox').fill('Export component HTML')
    await palette.getByRole('option', { name: 'Export component', exact: true }).tap()
    const dialog = page.getByRole('dialog', { name: 'Export component', exact: true })
    await expect(dialog.getByRole('checkbox', { name: 'Include page CSS' })).toHaveCount(0)
    await expect(dialog).toHaveCSS('color-scheme', 'dark')
    const references = dialog.locator('summary')
    await references.tap()
    const pageLink = dialog.getByRole('checkbox', { name: 'Link back to the original page' })
    const address = dialog.getByRole('textbox', { name: 'Original page URL' })
    await pageLink.tap()
    await expect(address).toHaveValue('')
    await expect(button(dialog, 'Download .html')).toBeDisabled()
    await address.fill('https://workshops.example/agenda#existing')
    await expect(address).toHaveAttribute('aria-invalid', 'true')
    await expect(button(dialog, 'Copy HTML')).toBeDisabled()
    await references.tap()
    await expect(references).toHaveText('Check the original page URL')
    await references.tap()
    await address.fill('https://workshops.example/agenda')
    await expect(dialog.getByRole('textbox', { name: 'HTML fragment' })).toHaveValue(
      /href="https:\/\/workshops\.example\/agenda#outside-card"/,
    )
    await expect(references).toHaveText('1 reference without a target in this fragment')
    await expect(button(dialog, 'Download .html')).toBeEnabled()
    if (info.project.name === 'chromium') {
      await page.screenshot({
        path: info.outputPath('component-export-original-links-320.png'),
        animations: 'disabled',
      })
    }
    await pageLink.tap()
    await dialog.getByRole('checkbox', { name: 'Remove references to the original page' }).tap()
    await expect(references).toHaveText('References outside the fragment removed')
    await references.tap()
    await button(dialog, 'Plain text').tap()
    const text = dialog.getByRole('textbox', { name: 'Plain text', exact: true })
    await expect(text).toHaveValue(expectedText)
    await button(dialog, 'Copy plain text').tap()
    await expect(dialog.getByRole('status')).toHaveText('Copy the selected plain text.')
    await expect(text).toBeFocused()
    expect(
      await text.evaluate(
        (el: HTMLTextAreaElement) => el.selectionStart === 0 && el.selectionEnd === el.value.length,
      ),
    ).toBe(true)
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('component-export-text-320.png') })
    await button(dialog, 'Markdown').tap()
    const markdown = dialog.getByRole('textbox', { name: 'Markdown', exact: true })
    await expect(markdown).toHaveValue(expectedMarkdown)
    await button(dialog, 'Copy Markdown').tap()
    await expect(dialog.getByRole('status')).toHaveText('Copy the selected Markdown.')
    await expect(markdown).toBeFocused()
    expect(
      await markdown.evaluate((el: HTMLTextAreaElement) => el.selectionEnd - el.selectionStart),
    ).toBe(expectedMarkdown.length)
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('component-export-markdown-320.png') })
    const source = dialog.getByRole('textbox', { name: 'HTML fragment', exact: true })
    await button(dialog, 'Layout preview').tap()
    await expect(button(dialog, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
    const preview = dialog.locator('iframe')
    const width = dialog.getByRole('spinbutton', { name: 'Preview width (px)', exact: true })
    await expect(width).toHaveValue('417')
    await expect(preview).toHaveCSS('width', '417px')
    await expect(preview).toHaveAttribute('sandbox', 'allow-same-origin')
    await expect(preview.contentFrame().getByRole('heading')).toHaveCSS('font-size', '18px')
    await width.fill('600')
    await width.press('Enter')
    await expect(button(dialog, 'Tablet')).toHaveAttribute('aria-pressed', 'true')
    await expect(preview).toHaveCSS('width', '600px')
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('component-export-preview-320.png') })
    await width.fill('601')
    await button(dialog, 'Copy HTML').tap()
    await expect(dialog.getByRole('status')).toHaveText('Copy the selected HTML.')
    await expect(source).toBeFocused()
    await expect(source).not.toHaveValue(/outside-card/)
    await expect(preview).toHaveCount(0)
    expect(
      await source.evaluate(
        (el: HTMLTextAreaElement) => el.selectionStart === 0 && el.selectionEnd === el.value.length,
      ),
    ).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('component-export-320.png') })
    await button(dialog, 'Close').tap()
    await expect(dialog).toBeHidden()
    await expect(trigger).toBeFocused()
    await expect(canvas).toHaveCSS('width', '417px')

    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.select('cleanup')
    })
    await trigger.tap()
    await palette.getByRole('combobox').fill('Export component HTML')
    await palette.getByRole('option', { name: 'Export component', exact: true }).tap()
    await button(dialog, 'Plain text').tap()
    await expect(text).toHaveValue('13. 整理桌面')
    await button(dialog, 'Markdown').tap()
    await expect(markdown).toHaveValue('13. 整理桌面')
    expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
  })
})
