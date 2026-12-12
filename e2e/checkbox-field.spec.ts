import { expect, test, type Locator } from '@playwright/test'
import type { SigilApp } from '@cluion/sigil-app'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 桌面鍵盤' : 'SDK 320 px 觸控', () => {
    test.use({ hasTouch: !studio, viewport: { width: studio ? 1360 : 320, height: 800 } })

    test('設定核取方塊的提交值、預設狀態及必填驗證', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'updates-form',
              type: 'section',
              tagName: 'form',
              attributes: { method: 'dialog', 'aria-label': 'Updates signup' },
              style: { display: 'grid', gap: '8px', padding: '12px' },
              children: [
                {
                  id: 'updates-label',
                  type: 'section',
                  tagName: 'label',
                  style: {
                    display: 'flex',
                    gap: '8px',
                    'align-items': 'center',
                    'min-height': '44px',
                  },
                  children: [
                    {
                      id: 'updates-input',
                      type: 'text',
                      tagName: 'input',
                      attributes: { type: 'checkbox', name: 'updates' },
                    },
                    { id: 'updates-text', type: 'text', tagName: 'span', content: 'Get updates' },
                  ],
                },
                {
                  id: 'updates-submit',
                  type: 'button',
                  content: 'Send',
                  attributes: { type: 'submit' },
                },
              ],
            },
          ],
        })
      })
      const text = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const select = (id: string) =>
        page.evaluate(
          async ({ id, studio }) => {
            const app = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
            app.engine.select(id)
            if (!studio) await app.runCommand('open-component-properties')
          },
          { id, studio },
        )
      const run = (id: string) =>
        page.evaluate(async (id) => {
          await (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil.runCommand(id)
        }, id)
      const button = (zh: string, en: string) =>
        page.getByRole('button', { name: text(zh, en), exact: true })
      const title = text('核取方塊設定', 'Checkbox settings')
      const trigger = page.getByRole('button', { name: title, exact: true })
      const dialog = page.getByRole('dialog', { name: title, exact: true })
      const label = dialog.getByRole('textbox', { name: text('可見標籤', 'Visible label') })
      const name = dialog.getByRole('textbox', { name: text('提交名稱', 'Submission name') })
      const value = dialog.getByRole('textbox', { name: text('提交值', 'Submitted value') })
      const custom = dialog.getByRole('checkbox', {
        name: text('使用自訂提交值', 'Use a custom submitted value'),
      })
      const checked = dialog.getByRole('checkbox', { name: text('預設勾選', 'Checked by default') })
      const required = dialog.getByRole('checkbox', { name: text('必填欄位', 'Required field') })
      const apply = dialog.getByRole('button', { name: text('套用欄位設定', 'Apply settings') })
      const form = page
        .frameLocator('.sigil-canvas-iframe')
        .getByRole('form', { name: 'Updates signup' })
      const input = form.getByRole('checkbox')
      const submit = form.getByRole('button', { name: 'Send' })
      const report = page.getByRole('dialog', { name: text('表單測試結果', 'Form test results') })
      const editedLabel = 'Receive schedule updates'
      const toggleInput = () =>
        studio ? input.press('Space') : form.getByText(editedLabel, { exact: true }).tap()
      const returnToForm = async () => {
        await act(button('返回表單', 'Return to form'))
        await expect(report).toBeHidden()
        await expect(submit).toBeFocused()
      }

      await select('updates-label')
      await act(trigger)
      await expect(label).toBeFocused()
      await expect(custom).not.toBeChecked()
      await expect(value).toBeHidden()
      await expect(input).toHaveValue('on')
      await label.fill(editedLabel)
      await name.fill('consent[updates]')
      await custom.check()
      await value.fill('yes')
      await required.check()
      await expect(input).toHaveAccessibleName('Get updates')
      await act(apply)
      await expect(trigger).toBeFocused()
      await expect(input).toHaveAccessibleName(editedLabel)
      await expect(input).toHaveAttribute('name', 'consent[updates]')
      await expect(input).toHaveAttribute('required')
      await expect(input).toHaveValue('yes')
      await run('undo')
      await expect(input).toHaveAccessibleName('Get updates')
      await expect(input).not.toHaveAttribute('value')
      await expect(input).not.toHaveAttribute('required')
      await run('redo')
      await expect(input).toHaveAccessibleName(editedLabel)

      await act(button('預覽', 'Preview'))
      await act(submit)
      await expect(
        page.getByText(text('有 1 個欄位未通過驗證。', '1 field needs attention.')),
      ).toBeVisible()
      await toggleInput()
      await act(submit)
      await expect(report.locator('dt')).toHaveText(['consent[updates]'])
      await expect(report.locator('dd')).toHaveText(['yes'])
      await returnToForm()
      await toggleInput()
      await expect(input).not.toBeChecked()
      await act(button('編輯', 'Back to editing'))

      await select('updates-input')
      await act(trigger)
      await checked.check()
      await required.uncheck()
      await value.fill('')
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('checkbox-field-settings-320.png'),
          animations: 'disabled',
        })
      await act(apply)
      await expect(input).toHaveAttribute('checked')
      await expect(input).toBeChecked()
      await expect(input).toHaveAttribute('value', '')
      await expect(input).not.toHaveAttribute('required')

      await act(button('預覽', 'Preview'))
      await act(submit)
      await expect(report.locator('dd')).toHaveText([text('空白值', 'Empty value')])
      await returnToForm()
      await toggleInput()
      await act(submit)
      await expect(report.locator('dt')).toHaveCount(0)
      await expect(report).toContainText(
        text('這次提交沒有包含任何欄位值。', 'This submission contains no field values.'),
      )
      expect(errors).toEqual([])
    })

    test('從區塊庫預覽並插入核取方塊', async ({ page }) => {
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
      const name = text('接收活動通知', 'Receive event updates')
      await act(button('加入第一個區塊', 'Add the first block'))
      await page
        .getByRole('searchbox', { name: text('搜尋區塊', 'Search blocks') })
        .fill(text('核取方塊', 'Checkbox field'))
      await act(button('預覽 核取方塊', 'Preview Checkbox field'))
      const preview = page.getByRole('dialog', { name: text('區塊預覽', 'Block preview') })
      const sample = preview
        .locator('iframe[sandbox]')
        .first()
        .contentFrame()
        .getByRole('checkbox', { name })
      await expect(sample).toBeDisabled()
      await expect(sample).not.toBeChecked()
      await act(button('插入區塊', 'Insert block'))
      const live = page.frameLocator('.sigil-canvas-iframe').getByRole('checkbox', { name })
      await expect(live).toBeEnabled()
      await expect(live).not.toBeChecked()
      await expect(live).toHaveAttribute('name', 'notifications')
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
    })
  })
}
