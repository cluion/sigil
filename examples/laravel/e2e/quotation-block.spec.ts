import { pathToFileURL } from 'node:url'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { blockQuotation } from '@cluion/sigil-blocks'
import type { SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const title = '版畫工房開放日'
const initial: SigilDoc = {
  version: 1,
  meta: { title },
  root: {
    id: 'quotation-page',
    type: 'section',
    children: [
      { id: 'intro', type: 'text', tagName: 'h1', content: title },
      {
        id: 'notes',
        type: 'text',
        tagName: 'h2',
        content: '工房手記全文',
        attributes: { id: 'workshop-notes' },
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控引言' : '桌面鍵盤引言', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 780 }, hasTouch: touch })

    test('在引言內容面板一起編輯並復原引言、署名與出處', async ({ page }, info) => {
      const key = touch ? 'quotation-fields-touch' : 'quotation-fields-desktop'
      const draft = structuredClone(initial)
      const originalQuote = '原先的引言。'
      draft.root.children!.push(blockQuotation({ quote: originalQuote, author: '', source: '' }))
      await seedEditorPage(page, key, draft)
      const button = (name: string, scope: Pick<Page, 'getByRole'> | Locator = page) =>
        scope.getByRole('button', { name, exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function tool(name: string) {
        if (!(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const figure = page
        .frameLocator('iframe[title="編輯畫布"]')
        .getByRole('figure', { name: '引言與出處', exact: true })
      await figure.scrollIntoViewIfNeeded()
      const box = (await figure.boundingBox())!
      if (touch) await page.touchscreen.tap(box.x + 8, box.y + 9)
      else await page.mouse.click(box.x + 8, box.y + 9)
      await expect(figure).toHaveAttribute('data-sigil-selected', '1')
      if (touch) await use(button('編輯 引言與出處'))
      const form = page.getByRole('form', { name: '引言內容', exact: true })
      const quote = '把做過的試驗留下來。\n下一次就有線索。'
      const quoteInput = form.getByRole('textbox', { name: '引言文字', exact: true })
      const author = form.getByRole('textbox', { name: '作者或講者', exact: true })
      const source = form.getByRole('textbox', { name: '出處名稱', exact: true })
      const href = form.getByRole('textbox', { name: '出處連結', exact: true })
      const apply = button('套用引言', form)
      await expect(quoteInput).toHaveValue(originalQuote)
      await quoteInput.fill(quote)
      await author.fill('版畫工房講者')
      await href.fill('#workshop-notes')
      await use(apply)
      await expect(source).toHaveAccessibleDescription('請填寫這個連結的出處名稱。')
      await expect(source).toBeFocused()
      await expect(figure.locator('blockquote > p')).toHaveText(originalQuote)
      await source.fill('閱讀工房手記')
      await expect(button('存檔')).toBeDisabled()
      if (info.project.name === 'chromium') {
        await apply.scrollIntoViewIfNeeded()
        await info.attach(key, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(apply)
      await expect(form.getByRole('status')).toHaveText('已套用引言。')
      expect(await figure.locator('blockquote > p').textContent()).toBe(quote)
      await expect(figure.locator('figcaption > span')).toHaveText('版畫工房講者')
      await expect(figure.locator('figcaption cite a')).toHaveAttribute('href', '#workshop-notes')
      if (touch) await use(button('關閉面板', page.locator('[data-compact-panel="settings"]')))
      await tool('復原')
      await expect(figure.locator('blockquote > p')).toHaveText(originalQuote)
      await expect(figure.locator('figcaption')).toHaveCount(0)
      await expect(button('存檔')).toBeDisabled()
      await tool('重做')
      await expect(figure.locator('figcaption cite a')).toHaveAttribute('href', '#workshop-notes')
      const saved = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saved).status()).toBe(200)
      await page.reload()
      await expect(figure.locator('figcaption cite a')).toHaveText('閱讀工房手記')
      expect(await figure.locator('blockquote > p').textContent()).toBe(quote)
    })

    test('從區塊庫預覽並編輯多行引言，離線成品保留出處連結', async ({ page, browser }, info) => {
      const key = touch ? 'quotation-touch' : 'quotation-desktop'
      await seedEditorPage(page, key, initial)
      const button = (name: string, scope: Pick<Page, 'getByRole'> | Locator = page) =>
        scope.getByRole('button', { name, exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function tool(name: string) {
        if (!(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const figure = (scope: Pick<Page, 'getByRole'>) =>
        scope.getByRole('figure', { name: '引言與出處', exact: true })
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const inserted = figure(canvas)
      await tool(touch ? '區塊' : '新增區塊')
      const library = page.locator('.sigil-blocks-panel')
      await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('quote 出處')
      await use(button('預覽 引言與出處', library))
      const preview = page.getByRole('dialog', { name: '區塊預覽', exact: true })
      const sample = figure(preview.frameLocator('iframe'))
      const fontSize = () =>
        sample
          .locator('blockquote > p')
          .evaluate((node) => Number.parseFloat(getComputedStyle(node).fontSize))
      await expect(sample.locator('figcaption > cite > a')).toHaveText('填寫出處')
      await expect(sample.locator('a[href]')).toHaveCount(0)
      await use(button('桌面', preview))
      const desktopSize = await fontSize()
      await use(button('手機', preview))
      await expect.poll(fontSize).toBeLessThan(desktopSize)
      await expect(inserted).toHaveCount(0)
      await use(button('插入區塊', preview))
      await expect(preview).toBeHidden()
      const drawer = page.locator('[data-compact-panel="blocks"]')
      if (touch && (await button('關閉面板', drawer).isVisible()))
        await use(button('關閉面板', drawer))

      const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
      async function edit(field: Locator, text: string) {
        await field.scrollIntoViewIfNeeded()
        const box = (await field.boundingBox())!
        const x = box.x + Math.min(8, box.width / 2)
        const y = box.y + box.height / 2
        if (touch) await page.touchscreen.tap(x, y)
        else await page.mouse.click(x, y)
        await expect(field).toHaveAttribute('data-sigil-selected', '1')
        await use(button('編輯文字', toolbar))
        const editable = canvas.getByRole('textbox')
        const [first, second] = text.split('\n')
        await editable.fill(first!)
        if (second !== undefined) {
          await expect(editable).toHaveAttribute('aria-multiline', 'true')
          await editable.press('End')
          await editable.press('Enter')
          await expect(editable).toBeVisible()
          await page.keyboard.insertText(second)
        }
        await use(button('完成編輯', page.getByRole('group', { name: '正在編輯文字' })))
        await expect(field).toHaveText(text)
      }
      const quote = '每一次試印，都是下一次的線索。\n把未預期的痕跡也留下來。'
      const source = inserted.locator('figcaption > cite > a')
      await edit(inserted.locator('blockquote > p'), quote)
      await edit(inserted.locator('figcaption > span'), '版畫工作坊講者')
      await edit(source, '閱讀工作坊手記')
      const editLink = button('編輯連結', toolbar)
      if (!(await editLink.isVisible())) await use(button('更多元件操作', toolbar))
      await use(editLink)
      await page.getByLabel('連結網址', { exact: true }).fill('#workshop-notes')
      await use(button('套用', page.locator('.sigil-link-fields')))
      await expect(source).toHaveAttribute('href', '#workshop-notes')
      const settings = page.locator('[data-compact-panel="settings"]')
      if (touch && (await button('關閉面板', settings).isVisible()))
        await use(button('關閉面板', settings))
      await tool('復原')
      await expect(source).not.toHaveAttribute('href')
      await tool('重做')
      const saved = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      const response = await saved
      expect(response.status(), response.ok() ? undefined : await response.text()).toBe(200)
      await page.reload()
      await expect(source).toHaveAttribute('href', '#workshop-notes')

      await tool('匯出')
      const download = page.waitForEvent('download')
      await use(button('下載 .html', page.getByRole('dialog')))
      const path = info.outputPath('quotation.html')
      await (await download).saveAs(path)
      const offline = await browser.newPage({
        javaScriptEnabled: false,
        viewport: page.viewportSize()!,
      })
      try {
        await offline.route(/^https?:/, (route) => route.abort())
        await offline.goto(pathToFileURL(path).href)
        const result = figure(offline)
        expect(await result.locator('blockquote > p').textContent()).toBe(quote)
        await expect(result.locator('figcaption > span')).toHaveText('版畫工作坊講者')
        const link = result
          .locator('figcaption > cite')
          .getByRole('link', { name: '閱讀工作坊手記' })
        await expect(link).toHaveAttribute('href', '#workshop-notes')
        expect(await offline.evaluate(() => document.documentElement.scrollWidth)).toBe(
          touch ? 320 : 1440,
        )
        if (info.project.name === 'chromium')
          await info.attach(key, {
            body: await offline.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          })
        await link.click()
        await expect(offline).toHaveURL(/#workshop-notes$/)
      } finally {
        await offline.close()
      }
    })
  })
}
