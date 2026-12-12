import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilApp } from '@cluion/sigil-app'
import { prepareDemo } from './demo-fixture'

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 桌面鍵盤' : 'SDK 320 px 觸控', () => {
    test.use({ hasTouch: !studio, viewport: { width: studio ? 1360 : 320, height: 800 } })

    test('從區塊庫插入報名表單，調整場次後在畫布預覽試填', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&registration-block')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children: [] })
        engine.select(null)
      })
      const text = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const button = (zh: string, en: string) =>
        page.getByRole('button', { name: text(zh, en), exact: true })
      const title = text('活動報名', 'Workshop registration')
      const name = text('姓名（必填）', 'Full name (required)')
      const email = text('電子郵件（必填）', 'Email (required)')
      const session = text('場次（必填）', 'Session (required)')
      await act(button('加入第一個區塊', 'Add the first block'))
      await page
        .getByRole('searchbox', { name: text('搜尋區塊', 'Search blocks') })
        .fill(text('報名表單', 'Registration form'))
      await act(button('預覽 報名表單', 'Preview Registration form'))
      const preview = page.getByRole('dialog', { name: text('區塊預覽', 'Block preview') })
      const previewFrame = preview.locator('iframe[sandbox]').first()
      await expect(previewFrame).toHaveAttribute('sandbox', 'allow-same-origin')
      const sample = previewFrame.contentFrame().getByRole('form', { name: title })
      await expect(sample.getByRole('textbox', { name })).toBeDisabled()
      await expect(sample.getByRole('textbox', { name: email })).toHaveAttribute('type', 'email')
      await expect(sample.getByRole('combobox', { name: session })).toBeDisabled()
      await expect(
        sample.getByRole('button', { name: text('送出報名', 'Register') }),
      ).toBeDisabled()
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('registration-block-preview-320.png') })

      await act(button('插入區塊', 'Insert block'))
      await expect(preview).toBeHidden()
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const form = canvas.getByRole('form', { name: title })
      await expect(form).toHaveAttribute('method', 'dialog')
      await expect(form).not.toHaveAttribute('action')
      const nameInput = form.getByRole('textbox', { name })
      const emailInput = form.getByRole('textbox', { name: email })
      const sessions = form.getByRole('combobox', { name: session })
      await expect(nameInput).toHaveAttribute('autocomplete', 'name')
      await expect(emailInput).toHaveAttribute('autocomplete', 'email')
      const labelId = await sessions.locator('..').getAttribute('data-sigil-id')
      expect(labelId).not.toBeNull()
      await page.evaluate(
        async ({ id, embedded }) => {
          const app = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
          app.engine.select(id)
          if (embedded) await app.runCommand('open-component-properties')
        },
        { id: labelId!, embedded: !studio },
      )
      const editOptions = text('編輯下拉選項', 'Edit dropdown options')
      await act(page.getByRole('button', { name: editOptions, exact: true }))
      const options = page.getByRole('dialog', { name: editOptions })
      await options
        .getByRole('combobox', { name: text('目前選項', 'Current option') })
        .selectOption({
          label: text('下午場', 'Afternoon'),
        })
      await options.getByRole('textbox', { name: text('顯示文字', 'Display label') }).fill('14:30')
      await act(button('套用選項', 'Apply options'))
      await expect(sessions.locator('option[value="afternoon"]')).toHaveText('14:30')

      await act(button('預覽', 'Preview'))
      const submit = form.getByRole('button', { name: text('送出報名', 'Register') })
      await act(submit)
      await expect(
        page.getByText(text('有 3 個欄位未通過驗證。', '3 fields need attention.')),
      ).toBeVisible()
      await nameInput.fill('Ada')
      await emailInput.fill('ada@example.test')
      await sessions.selectOption('afternoon')
      if (!studio && info.project.name === 'chromium') {
        await form.evaluate((element) => element.scrollIntoView({ block: 'center' }))
        await page.screenshot({ path: info.outputPath('registration-form-320.png') })
      }
      await act(submit)
      const report = page.getByRole('dialog', { name: text('表單測試結果', 'Form test results') })
      await expect(report.locator('dt')).toHaveText(['name', 'email', 'session'])
      await expect(report.locator('dd')).toHaveText(['Ada', 'ada@example.test', 'afternoon'])
      await act(button('返回表單', 'Return to form'))
      await expect(submit).toBeFocused()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
        studio ? 1360 : 320,
      )
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
    })
  })
}
