import { expect, test, type Locator } from '@playwright/test'
import type { SigilApp } from '@cluion/sigil-app'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const feedback: ComponentNode = {
  id: 'details-form',
  type: 'section',
  tagName: 'form',
  attributes: { method: 'dialog', 'aria-label': 'Guest details' },
  children: [
    {
      id: 'guest-label',
      type: 'section',
      tagName: 'label',
      children: [
        { id: 'guest-text', type: 'text', tagName: 'span', content: 'Guest' },
        {
          id: 'guest-name',
          type: 'text',
          tagName: 'input',
          attributes: { name: 'guest', type: 'text', required: '' },
        },
      ],
    },
    {
      id: 'guest-notes',
      type: 'text',
      tagName: 'textarea',
      content: 'Existing notes',
      attributes: { id: 'notes', name: 'notes', rows: '4' },
    },
    { id: 'guest-submit', type: 'button', content: 'Send', attributes: { type: 'submit' } },
  ],
}

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 桌面鍵盤' : 'SDK 320 px 觸控', () => {
    test.use({ hasTouch: !studio, viewport: { width: studio ? 1360 : 320, height: 800 } })

    test('編輯原生文字欄位並一次復原標籤與欄位設定', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
      await page.evaluate((fixture) => {
        const { engine } = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'guest-notes-label',
              type: 'text',
              tagName: 'label',
              content: 'Guest notes',
              attributes: { for: 'notes' },
            },
            fixture,
          ],
        })
      }, feedback)
      const text = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const selectField = (id: string) =>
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
      const title = text('文字欄位設定', 'Text field settings')
      const trigger = page.getByRole('button', { name: title, exact: true })
      const dialog = page.getByRole('dialog', { name: title, exact: true })
      const label = dialog.getByRole('textbox', { name: text('可見標籤', 'Visible label') })
      const type = dialog.getByRole('combobox', { name: text('輸入類型', 'Input type') })
      const name = dialog.getByRole('textbox', { name: text('提交名稱', 'Submission name') })
      const placeholder = dialog.getByRole('textbox', { name: text('提示文字', 'Placeholder') })
      const required = dialog.getByRole('checkbox', { name: text('必填欄位', 'Required field') })
      const apply = dialog.getByRole('button', { name: text('套用欄位設定', 'Apply settings') })
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const form = canvas.getByRole('form', { name: 'Guest details' })
      const guest = form.locator('input[data-sigil-id="guest-name"]')
      const notes = form.locator('textarea[data-sigil-id="guest-notes"]')

      await selectField('guest-label')
      await act(trigger)
      await expect(label).toBeFocused()
      await label.fill('   ')
      await expect(label).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await label.fill('Contact email')
      await type.selectOption('email')
      await name.fill('  contact[email]  ')
      await placeholder.fill('name@example.test')
      await required.uncheck()
      await expect(guest).toHaveAccessibleName('Guest')
      await expect(guest).toHaveAttribute('type', 'text')
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('text-field-settings-320.png') })
      await act(apply)
      await expect(trigger).toBeFocused()
      await expect(guest).toHaveAccessibleName('Contact email')
      await expect(guest).toHaveAttribute('type', 'email')
      await expect(guest).toHaveAttribute('name', 'contact[email]')
      await expect(guest).toHaveAttribute('placeholder', 'name@example.test')
      await expect(guest).not.toHaveAttribute('required')
      await run('undo')
      await expect(guest).toHaveAccessibleName('Guest')
      await expect(guest).toHaveAttribute('type', 'text')
      await expect(guest).toHaveAttribute('name', 'guest')
      await expect(guest).toHaveAttribute('required')
      await expect(guest).not.toHaveAttribute('placeholder')
      await run('redo')

      await selectField('guest-notes')
      await act(trigger)
      await expect(type).toBeHidden()
      await expect(label).toHaveValue('Guest notes')
      await label.fill('Accessibility notes')
      await name.fill('access_notes')
      await required.check()
      await act(apply)
      await expect(notes).toHaveAccessibleName('Accessibility notes')
      await expect(notes).toHaveValue('Existing notes')
      await expect(notes).toHaveAttribute('rows', '4')
      await expect(notes).toHaveAttribute('name', 'access_notes')
      await expect(notes).toHaveAttribute('required')

      await act(page.getByRole('button', { name: text('預覽', 'Preview'), exact: true }))
      await guest.fill('bad-email')
      await act(form.getByRole('button', { name: 'Send' }))
      await expect(
        page.getByText(text('有 1 個欄位未通過驗證。', '1 field needs attention.')),
      ).toBeVisible()
      await guest.fill('guest@example.test')
      await notes.fill('First line\nSecond line')
      await act(form.getByRole('button', { name: 'Send' }))
      const reported = page.getByRole('dialog', { name: text('表單測試結果', 'Form test results') })
      await expect(reported.locator('dt')).toHaveText(['contact[email]', 'access_notes'])
      await expect(reported.locator('dd').first()).toHaveText('guest@example.test')
      const submittedNotes = await reported.locator('dd').last().textContent()
      expect(submittedNotes?.replace(/\r\n/g, '\n')).toBe('First line\nSecond line')
      expect(errors).toEqual([])
    })

    test('從區塊庫預覽並插入多行文字欄位', async ({ page }) => {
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
      await act(button('加入第一個區塊', 'Add the first block'))
      await page
        .getByRole('searchbox', { name: text('搜尋區塊', 'Search blocks') })
        .fill(text('多行文字欄位', 'Multiline text field'))
      await act(button('預覽 多行文字欄位', 'Preview Multiline text field'))
      const preview = page.getByRole('dialog', { name: text('區塊預覽', 'Block preview') })
      const sample = preview
        .locator('iframe[sandbox]')
        .first()
        .contentFrame()
        .getByRole('textbox', { name: text('備註', 'Notes') })
      await expect(sample).toBeDisabled()
      await expect(sample).toHaveAttribute('rows', '3')
      await act(button('插入區塊', 'Insert block'))
      const live = page
        .frameLocator('.sigil-canvas-iframe')
        .getByRole('textbox', { name: text('備註', 'Notes') })
      await expect(live).toBeEnabled()
      await expect(live).toHaveAttribute('name', 'notes')
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
    })
  })
}
