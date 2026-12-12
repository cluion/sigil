import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilApp } from '@cluion/sigil-app'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

async function showForm(page: Page, studio: boolean, overrides = false) {
  await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
  const opened = await page.evaluate(
    async ({ studio, overrides }) => {
      const app = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
      const root = app.engine.getTree().id
      app.engine.update(root, {
        children: [
          {
            id: 'submission-settings-form',
            type: 'section',
            tagName: 'form',
            attributes: {
              id: 'signup-form',
              'aria-label': 'Workshop signup',
              method: overrides ? 'post' : 'dialog',
              ...(overrides && { action: '/registrations' }),
            },
            children: [
              {
                id: 'signup-email',
                type: 'text',
                tagName: 'input',
                attributes: { type: 'email', name: 'email', required: '', 'aria-label': 'Email' },
              },
              {
                id: 'signup-submit',
                type: 'button',
                content: 'Send',
                attributes: { type: 'submit' },
              },
            ],
          },
        ],
      })
      if (overrides) {
        app.engine.insert(root, {
          id: 'external-submit',
          type: 'button',
          content: 'Submit from outside',
          attributes: {
            type: 'submit',
            form: 'signup-form',
            formmethod: 'post',
            formaction: '/elsewhere',
          },
        })
      }
      app.engine.select('submission-settings-form')
      return studio || app.runCommand('open-component-properties')
    },
    { studio, overrides },
  )
  expect(opened).toBe(true)
  return page.frameLocator('.sigil-canvas-iframe').getByRole('form', { name: 'Workshop signup' })
}

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 桌面鍵盤' : 'SDK 320 px 觸控', () => {
    test.use({ hasTouch: !studio, viewport: { width: studio ? 1360 : 320, height: 800 } })

    test('從試填發現附件提交問題、修正表單編碼並保留原檔案', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const requests: string[] = []
      await page.route('**/attachment-settings-test/**', (route) => {
        requests.push(route.request().url())
        return route.abort()
      })
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
      await page.evaluate((isStudio) => {
        const { engine } = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'attachment-check-form',
              type: 'section',
              tagName: 'form',
              attributes: {
                id: 'attachment-check',
                'aria-label': 'Workshop signup',
                method: 'get',
                action: '/attachment-settings-test/submit',
              },
              children: [
                { id: 'attachment-check-send', type: 'button', content: 'Send registration' },
              ],
            },
            {
              id: 'attachment-check-external-file',
              type: 'text',
              tagName: 'input',
              attributes: {
                form: 'attachment-check',
                'aria-label': 'Workshop attachment',
                type: 'file',
                name: 'materials',
              },
            },
            {
              id: 'attachment-check-external-submit',
              type: isStudio ? 'button' : 'text',
              tagName: isStudio ? 'button' : 'input',
              ...(isStudio && { content: 'Quick send' }),
              attributes: {
                form: 'attachment-check',
                type: 'submit',
                formmethod: 'post',
                formenctype: 'text/plain',
                formaction: '/attachment-settings-test/quick',
                ...(!isStudio && { value: 'Quick send' }),
              },
            },
          ],
        })
      }, studio)

      const t = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const button = (scope: Page | Locator, zh: string, en: string) =>
        scope.getByRole('button', { name: t(zh, en), exact: true })
      await act(button(page, '預覽', 'Preview'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const form = canvas.getByRole('form', { name: 'Workshop signup' })
      const send = form.getByRole('button', { name: 'Send registration' })
      const file = canvas.getByLabel('Workshop attachment')
      const report = page.getByRole('dialog', { name: t('表單測試結果', 'Form test results') })
      const editSubmission = button(report, '編輯提交設定', 'Edit submission settings')
      const editButton = button(report, '編輯送出按鈕設定', 'Edit submit button settings')
      const quickSend = canvas.getByRole('button', { name: 'Quick send' })
      const closeReport = button(report, '返回表單', 'Return to form')
      const retest = button(page, '重測這次提交', 'Retest this submission')
      await act(send)
      await expect(report.locator('dd')).toHaveText([t('未選擇檔案', 'No file selected')])
      await expect(editSubmission).toBeHidden()
      await act(closeReport)

      await file.setInputFiles({
        name: 'schedule.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('test schedule'),
      })
      await act(send)
      await expect(
        report.getByText(t('這次使用的送出方式是 GET。', 'This submission uses GET.'), {
          exact: false,
        }),
      ).toBeVisible()
      await act(editSubmission)
      await expect(report).toBeHidden()
      const settings = page.getByRole('dialog', {
        name: t('表單提交設定', 'Form submission settings'),
      })
      const method = settings.getByRole('combobox', { name: t('提交方式', 'Submission method') })
      const encoding = settings.getByRole('combobox', {
        name: t('提交編碼', 'Submission encoding'),
      })
      const useAttachments = button(settings, '改為含檔案的 POST', 'Use POST with files')
      await expect(settings.getByRole('listitem')).toHaveText(['Quick send'])
      await expect(method).toBeFocused()
      if (!studio && info.project.name === 'chromium') {
        expect(await settings.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        await page.screenshot({
          path: info.outputPath('attachment-delivery-check-320.png'),
          animations: 'disabled',
        })
      }
      await act(useAttachments)
      await expect(method).toHaveValue('post')
      await expect(encoding).toHaveValue('multipart/form-data')
      await expect(encoding).toBeFocused()
      await expect(useAttachments).toBeHidden()
      await expect(settings.getByRole('listitem')).toHaveText(['Quick send'])
      await expect(form).toHaveAttribute('method', 'get')
      await act(button(settings, '套用提交設定', 'Apply settings'))
      await expect(form).toHaveAttribute('method', 'post')
      await expect(form).toHaveAttribute('enctype', 'multipart/form-data')
      await expect(retest).toBeInViewport({ ratio: 1 })
      await expect(report).toBeHidden()
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('form-retest-320.png') })
      await act(retest)
      await expect
        .poll(() => file.evaluate((node: HTMLInputElement) => node.files?.[0]?.name))
        .toBe('schedule.pdf')

      await expect(report.locator('dd')).toHaveText([
        t('檔案「schedule.pdf」', 'File “schedule.pdf”'),
      ])
      await expect(editSubmission).toBeHidden()
      await act(closeReport)
      await expect(send).toBeFocused()
      await act(quickSend)
      await expect(
        report.getByText(
          t('這次使用的 POST 編碼未包含檔案內容。', 'This POST encoding omits file contents.'),
          { exact: false },
        ),
      ).toBeVisible()
      await act(editButton)
      const buttonSettings = page.getByRole('dialog', {
        name: t('送出按鈕設定', 'Submit button settings'),
      })
      const buttonMethod = buttonSettings.getByRole('combobox', {
        name: t('提交方式', 'Submission method'),
      })
      const buttonEncoding = buttonSettings.getByRole('combobox', {
        name: t('提交編碼', 'Submission encoding'),
      })
      const buttonUrl = buttonSettings.getByRole('textbox', {
        name: t('提交網址', 'Submission URL'),
      })
      const buttonApply = button(buttonSettings, '套用按鈕設定', 'Apply button settings')
      await expect(buttonMethod).toBeFocused()
      await expect(buttonEncoding).toHaveValue('text/plain')
      await expect(buttonUrl).toHaveValue('/attachment-settings-test/quick')
      if (!studio && info.project.name === 'chromium') {
        expect(await buttonSettings.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(
          true,
        )
        await page.screenshot({
          path: info.outputPath('submit-button-settings-320.png'),
          animations: 'disabled',
        })
      }
      await buttonUrl.fill('//different.example.test/submit')
      await expect(buttonApply).toBeDisabled()
      await expect(buttonUrl).toHaveAttribute('aria-invalid', 'true')
      await buttonUrl.fill('/attachment-settings-test/quick')
      await act(button(buttonSettings, '修正附件提交', 'Fix attachment submission'))
      await expect(buttonEncoding).toHaveValue('')
      await expect(buttonEncoding).toBeFocused()
      await expect(quickSend).toHaveAttribute('formenctype', 'text/plain')
      await buttonSettings
        .getByRole('checkbox', {
          name: t('按此按鈕時略過欄位驗證', 'Skip validation for this button'),
        })
        .check()
      await act(buttonApply)
      await expect(quickSend).not.toHaveAttribute('formenctype')
      await expect(quickSend).toHaveAttribute('formmethod', 'post')
      await expect(quickSend).toHaveAttribute('formaction', '/attachment-settings-test/quick')
      await expect(quickSend).toHaveAttribute('formnovalidate')
      await expect(form).toHaveAttribute('enctype', 'multipart/form-data')
      await act(retest)
      await expect(report.locator('dd')).toHaveText([
        t('檔案「schedule.pdf」', 'File “schedule.pdf”'),
      ])
      await expect(editButton).toBeHidden()
      await act(report.locator('summary').filter({ hasText: t('提交明細', 'Submission details') }))
      const delivery = report.getByRole('table', { name: t('提交明細', 'Submission details') })
      await expect(delivery).toContainText('Quick send')
      await expect(delivery).toContainText('/attachment-settings-test/quick')
      await act(closeReport)
      await expect(quickSend).toBeFocused()
      await act(button(page, '編輯', 'Back to editing'))
      await page.evaluate(async (studio) => {
        const app = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
        app.engine.select('attachment-check-external-submit')
        if (!studio) await app.runCommand('open-component-properties')
      }, studio)
      await act(button(page, '送出按鈕設定', 'Submit button settings'))
      await act(button(buttonSettings, '全部沿用表單', 'Inherit all form settings'))
      await expect(buttonMethod).toHaveValue('')
      await act(buttonApply)
      await expect(quickSend).not.toHaveAttribute('formmethod')
      await expect(quickSend).not.toHaveAttribute('formaction')
      await expect(quickSend).not.toHaveAttribute('formnovalidate')
      const undo = () =>
        page.evaluate(() =>
          (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil.runCommand('undo'),
        )
      await undo()
      await expect(quickSend).toHaveAttribute('formaction', '/attachment-settings-test/quick')
      await undo()
      await expect(quickSend).toHaveAttribute('formenctype', 'text/plain')
      await expect(quickSend).not.toHaveAttribute('formnovalidate')
      await expect(form).toHaveAttribute('method', 'post')
      await undo()
      await expect(form).toHaveAttribute('method', 'get')
      await expect(form).not.toHaveAttribute('enctype')
      expect(requests).toEqual([])
      expect(errors).toEqual([])
    })

    test('設定提交網址、一步復原並在畫布模擬提交', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const requests: string[] = []
      await page.context().route('**/form-settings-test/**', async (route) => {
        requests.push(route.request().method())
        await route.fulfill({ status: 200, body: 'unexpected submission' })
      })
      const form = await showForm(page, studio)
      const text = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const title = text('表單提交設定', 'Form submission settings')
      const trigger = page.getByRole('button', { name: title, exact: true })
      const dialog = page.getByRole('dialog', { name: title, exact: true })
      const method = dialog.getByRole('combobox', { name: text('提交方式', 'Submission method') })
      const action = dialog.getByRole('textbox', { name: text('提交網址', 'Submission URL') })
      const apply = dialog.getByRole('button', {
        name: text('套用提交設定', 'Apply settings'),
      })
      await expect(form).toHaveAttribute('method', 'dialog')
      await act(trigger)
      await expect(method).toBeFocused()
      await expect(action).toBeHidden()
      await expect(apply).toBeDisabled()
      await method.selectOption('post')
      await action.fill('//other.example.test/collect')
      await expect(action).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await action.fill('   /form-settings-test/receive   ')
      await expect(action).toHaveAttribute('aria-invalid', 'false')
      await expect(form).not.toHaveAttribute('action')
      await action.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(trigger).toBeFocused()
      await expect(form).toHaveAttribute('method', 'dialog')

      await act(trigger)
      await method.selectOption('post')
      await action.fill('/form-settings-test/receive')
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('form-submission-settings-320.png') })
      await act(apply)
      await expect(form).toHaveAttribute('method', 'post')
      await expect(form).toHaveAttribute('action', '/form-settings-test/receive')
      await expect(trigger).toBeFocused()
      await expect(trigger).toHaveAccessibleDescription('POST · /form-settings-test/receive')
      const run = (name: string) =>
        page.evaluate(async (id) => {
          await (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil.runCommand(id)
        }, name)
      await run('undo')
      await expect(form).toHaveAttribute('method', 'dialog')
      await expect(form).not.toHaveAttribute('action')
      await run('redo')
      await expect(form).toHaveAttribute('method', 'post')
      if (!studio && !(await trigger.isVisible())) await run('open-component-properties')

      await act(trigger)
      await action.fill('/form-settings-test/replacement')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
        engine.update('submission-settings-form', {
          attributes: { action: '/form-settings-test/host' },
        })
      })
      await expect(apply).toBeDisabled()
      await expect(dialog.getByRole('status')).toContainText(
        text('表單設定已變更。', 'The form settings changed.'),
      )
      await act(dialog.getByRole('button', { name: text('取消', 'Cancel'), exact: true }))
      await expect(form).toHaveAttribute('action', '/form-settings-test/host')

      await act(trigger)
      await method.selectOption('get')
      await act(apply)
      await expect(form).toHaveAttribute('method', 'get')
      await act(trigger)
      await method.selectOption('dialog')
      await act(apply)
      await expect(form).toHaveAttribute('method', 'dialog')
      await expect(form).not.toHaveAttribute('action')
      await run('undo')
      await expect(form).toHaveAttribute('method', 'get')
      await expect(form).toHaveAttribute('action', '/form-settings-test/host')

      await act(page.getByRole('button', { name: text('預覽', 'Preview'), exact: true }))
      await form.getByRole('textbox', { name: 'Email', exact: true }).fill('test@example.test')
      await act(form.getByRole('button', { name: 'Send' }))
      const report = page.getByRole('dialog', { name: text('表單測試結果', 'Form test results') })
      await expect(report.locator('dd')).toHaveText(['test@example.test'])
      expect(requests).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
        studio ? 1360 : 320,
      )
      expect(errors).toEqual([])
    })
  })
}

test('有外部按鈕覆寫 HTTP 提交方式時，保留現有設定', async ({ page }) => {
  const errors = await prepareDemo(page)
  const form = await showForm(page, false, true)
  await page.getByRole('button', { name: 'Form submission settings', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Form submission settings', exact: true })
  await expect(
    dialog.getByText('Some submit buttons have their own submission settings.'),
  ).toBeVisible()
  await dialog.getByRole('combobox', { name: 'Submission method' }).selectOption('dialog')
  const apply = dialog.getByRole('button', { name: 'Apply settings' })
  await expect(apply).toBeDisabled()
  await expect(dialog.getByRole('status')).toContainText('Remove the HTTP method overrides')
  await expect(form).toHaveAttribute('method', 'post')
  await expect(form).toHaveAttribute('action', '/registrations')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('external-submit', { attributes: { type: 'button' } })
  })
  await expect(apply).toBeEnabled()
  await apply.press('Enter')
  await expect(form).toHaveAttribute('method', 'dialog')
  await expect(form).not.toHaveAttribute('action')
  expect(errors).toEqual([])
})
