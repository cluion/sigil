import { expect, test, type Locator } from '@playwright/test'
import { once } from 'node:events'
import { createServer } from 'node:http'
import type { SigilApp } from '@cluion/sigil-app'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

type Host = { __sigil: SigilApp | SigilEditor }
const destination = '/file-field-workflow/receive'

async function serveExport(html: string) {
  const requests: { method?: string; type?: string; body: string }[] = []
  const server = createServer(async (request, response) => {
    if (request.url === destination) {
      const chunks: Buffer[] = []
      for await (const chunk of request) chunks.push(chunk)
      requests.push({
        method: request.method,
        type: request.headers['content-type'],
        body: Buffer.concat(chunks).toString(),
      })
      response.end('Received')
    } else {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      response.end(html)
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No local upload server address')
  return { server, requests, url: `http://127.0.0.1:${address.port}/` }
}

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 桌面鍵盤' : 'SDK 320 px 觸控', () => {
    test.use({ hasTouch: !studio, viewport: { width: studio ? 1360 : 320, height: 800 } })

    test('插入附件欄位、試填多個檔案並以匯出的表單提交', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const unexpectedSubmissions: string[] = []
      await page.context().route('**' + destination, (route) => {
        unexpectedSubmissions.push(route.request().url())
        return route.abort()
      })
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&registration-block')
      await page.evaluate(() => {
        const { engine } = (window as unknown as Host).__sigil
        engine.update(engine.getTree().id, { children: [] })
        engine.select(null)
      })

      const t = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const button = (zh: string, en: string) =>
        page.getByRole('button', { name: t(zh, en), exact: true })
      const run = (id: string) =>
        page.evaluate((id) => (window as unknown as Host).__sigil.runCommand(id), id)
      const select = (id: string) =>
        page.evaluate(
          async ({ id, studio }) => {
            const app = (window as unknown as Host).__sigil
            app.engine.select(id)
            if (!studio) await app.runCommand('open-component-properties')
          },
          { id, studio },
        )
      const inputLabel = t('附件', 'Attachment')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await act(button('加入第一個區塊', 'Add the first block'))
      await page
        .getByRole('searchbox', { name: t('搜尋區塊', 'Search blocks') })
        .fill(t('檔案欄位', 'File field'))
      await act(button('預覽 檔案欄位', 'Preview File field'))
      const preview = page.getByRole('dialog', { name: t('區塊預覽', 'Block preview') })
      await expect(
        preview.locator('iframe[sandbox]').first().contentFrame().getByLabel(inputLabel),
      ).toBeDisabled()
      await act(button('插入區塊', 'Insert block'))
      await expect(canvas.getByLabel(inputLabel)).toBeVisible()

      const fieldId = await page.evaluate(() => {
        const { engine } = (window as unknown as Host).__sigil
        const { id, children } = engine.getTree()
        const field = children!.find((node) => node.tagName === 'label')!
        engine.update(id, {
          children: [
            {
              id: 'attachment-form',
              type: 'section',
              tagName: 'form',
              attributes: { method: 'dialog', 'aria-label': 'Workshop materials' },
              style: { display: 'grid', gap: '8px', padding: '12px' },
              children: [
                field,
                {
                  id: 'attachment-submit',
                  type: 'button',
                  content: 'Send',
                  attributes: { type: 'submit' },
                },
              ],
            },
          ],
        })
        return field.id
      })

      await select(fieldId)
      const fieldTitle = t('檔案欄位設定', 'File field settings')
      const inputSettings = page.getByRole('dialog', { name: fieldTitle, exact: true })
      const visibleLabel = inputSettings.getByRole('textbox', {
        name: t('可見標籤', 'Visible label'),
      })
      const formats = inputSettings.getByRole('textbox', { name: t('可選檔案格式', 'File types') })
      const apply = button('套用欄位設定', 'Apply settings')
      await act(button('檔案欄位設定', 'File field settings'))
      await expect(visibleLabel).toBeFocused()
      await formats.fill('application/pdf; charset=utf-8')
      await expect(formats).toHaveAttribute('aria-invalid', 'true')
      await expect(inputSettings.getByRole('status')).toContainText('.pdf')
      await expect(apply).toBeDisabled()
      await formats.fill('.pdf, image/*, .PDF')
      await visibleLabel.fill('Supporting documents')
      await inputSettings
        .getByRole('textbox', { name: t('提交名稱', 'Submission name') })
        .fill('materials[]')
      await inputSettings.getByRole('checkbox', { name: t('必填欄位', 'Required field') }).check()
      await inputSettings
        .getByRole('checkbox', { name: t('允許選擇多個檔案', 'Allow multiple files') })
        .check()
      if (!studio && info.project.name === 'chromium') {
        expect(await inputSettings.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(
          true,
        )
        await page.screenshot({
          path: info.outputPath('file-field-settings-320.png'),
          animations: 'disabled',
        })
      }
      const form = canvas.getByRole('form', { name: 'Workshop materials' })
      await expect(form.getByLabel(inputLabel)).not.toHaveAttribute('accept')
      await act(apply)
      await expect(button('檔案欄位設定', 'File field settings')).toBeFocused()
      const file = form.getByLabel('Supporting documents')
      await expect(file).toHaveAttribute('accept', '.pdf,image/*')
      await expect(file).toHaveAttribute('multiple')
      await expect(file).toHaveAttribute('required')
      await run('undo')
      await expect(form.getByLabel(inputLabel)).not.toHaveAttribute('multiple')
      await expect(form.getByLabel(inputLabel)).not.toHaveAttribute('accept')
      await run('redo')
      await expect(file).toHaveAttribute('name', 'materials[]')

      await select('attachment-form')
      const submission = page.getByRole('dialog', {
        name: t('表單提交設定', 'Form submission settings'),
      })
      await act(button('表單提交設定', 'Form submission settings'))
      const encoding = submission.getByRole('combobox', {
        name: t('提交編碼', 'Submission encoding'),
      })
      await expect(encoding).toBeHidden()
      await submission
        .getByRole('combobox', { name: t('提交方式', 'Submission method') })
        .selectOption('post')
      await submission
        .getByRole('textbox', { name: t('提交網址', 'Submission URL') })
        .fill(destination)
      await encoding.selectOption('multipart/form-data')
      await act(submission.getByRole('button', { name: t('套用提交設定', 'Apply settings') }))
      await expect(form).toHaveAttribute('enctype', 'multipart/form-data')
      await run('undo')
      await expect(form).not.toHaveAttribute('enctype')
      await expect(form).toHaveAttribute('method', 'dialog')
      await run('redo')
      await expect(form).toHaveAttribute('enctype', 'multipart/form-data')

      await act(button('預覽', 'Preview'))
      const send = form.getByRole('button', { name: 'Send', exact: true })
      await act(send)
      await expect(
        page.getByText(t('有 1 個欄位未通過驗證。', '1 field needs attention.')),
      ).toBeVisible()
      const files = [
        {
          name: 'schedule.pdf',
          mimeType: 'application/pdf',
          buffer: Buffer.from('example schedule'),
        },
        { name: 'map.png', mimeType: 'image/png', buffer: Buffer.from('example map') },
      ]
      await file.setInputFiles(files)
      await act(send)
      const report = page.getByRole('dialog', { name: t('表單測試結果', 'Form test results') })
      await expect(report.locator('dt')).toHaveText(['materials[]', 'materials[]'])
      await expect(report.locator('dd')).toHaveText([
        t('檔案「schedule.pdf」', 'File “schedule.pdf”'),
        t('檔案「map.png」', 'File “map.png”'),
      ])
      expect(unexpectedSubmissions).toEqual([])

      const html = await page.evaluate(() => (window as unknown as Host).__sigil.toHTML())
      const exported = await page.context().newPage()
      const { server, requests, url } = await serveExport(html)
      await exported.route(url + destination.slice(1), (route) => route.continue())
      try {
        await exported.goto(url)
        await exported.getByLabel('Supporting documents').setInputFiles(files)
        await exported.getByRole('button', { name: 'Send', exact: true }).click()
        await expect(exported.getByText('Received')).toBeVisible()
        expect(requests).toHaveLength(1)
        expect(requests[0]?.method).toBe('POST')
        expect(requests[0]?.type).toMatch(/^multipart\/form-data; boundary=/)
        const body = requests[0]?.body
        expect(body).toContain('name="materials[]"; filename="schedule.pdf"')
        expect(body).toContain('example schedule')
        expect(body).toContain('name="materials[]"; filename="map.png"')
        expect(body).toContain('example map')
      } finally {
        server.close()
        await exported.close()
      }
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
    })
  })
}
