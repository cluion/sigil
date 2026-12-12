import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilApp } from '@cluion/sigil-app'
import { prepareDemo } from './demo-fixture'

type Host = { __sigil: SigilApp | SigilEditor }

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 桌面鍵盤' : 'SDK 320 px 觸控', () => {
    test.use({ hasTouch: !studio, viewport: { width: studio ? 1360 : 320, height: 800 } })

    for (const kind of ['number', 'date'] as const) {
      const date = kind === 'date'
      test(date ? '日期欄位限制可選日期' : '數字欄位驗證範圍與遞增間隔', async ({ page }, info) => {
        const errors = await prepareDemo(page)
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
        const settingsTitle = date
          ? t('日期欄位設定', 'Date field settings')
          : t('數字欄位設定', 'Number field settings')
        const block = date ? t('日期欄位', 'Date field') : t('數字欄位', 'Number field')
        const initialLabel = date ? t('日期', 'Date') : t('人數', 'Number of guests')
        const label = date ? 'Visit day' : 'Guest count'
        const name = date ? 'visit_day' : 'guest_count'
        const values = date
          ? {
              min: '2030-04-04',
              max: '2030-04-24',
              default: '2030-04-12',
              invalid: '2030-04-25',
              change: '2030-04-13',
            }
          : { min: '2', max: '8', default: '4', invalid: '9', change: '6' }
        const canvas = page.frameLocator('.sigil-canvas-iframe')

        await act(button('加入第一個區塊', 'Add the first block'))
        await page.getByRole('searchbox', { name: t('搜尋區塊', 'Search blocks') }).fill(block)
        await act(page.getByRole('button', { name: t('預覽 ', 'Preview ') + block, exact: true }))
        const sample = page
          .getByRole('dialog', { name: t('區塊預覽', 'Block preview') })
          .locator('iframe[sandbox]')
          .first()
          .contentFrame()
          .getByLabel(initialLabel, { exact: true })
        await expect(sample).toHaveAttribute('type', kind)
        await expect(sample).toBeDisabled()
        await act(button('插入區塊', 'Insert block'))
        await expect(canvas.getByLabel(initialLabel, { exact: true })).toBeVisible()

        const id = await page.evaluate(() => {
          const { engine } = (window as unknown as Host).__sigil
          const root = engine.getTree()
          const field = root.children![0]!
          engine.update(root.id, {
            children: [
              {
                id: 'range-test-form',
                type: 'section',
                tagName: 'form',
                attributes: { 'aria-label': 'Reservation', method: 'dialog' },
                style: { display: 'grid', gap: '12px', padding: '12px' },
                children: [
                  field,
                  {
                    id: 'range-test-send',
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
        async function selectField() {
          await page.evaluate(
            async ({ id, studio }) => {
              const app = (window as unknown as Host).__sigil
              app.engine.select(id)
              if (!studio) await app.runCommand('open-component-properties')
            },
            { id, studio },
          )
        }
        const trigger = page.getByRole('button', { name: settingsTitle, exact: true })
        const dialog = page.getByRole('dialog', { name: settingsTitle })
        const form = canvas.getByRole('form', { name: 'Reservation' })
        const input = form.locator(`input[type="${kind}"]`)
        const submit = form.getByRole('button', { name: 'Send', exact: true })
        const apply = button('套用欄位設定', 'Apply settings')
        const min = dialog.getByLabel(
          date ? t('最早日期', 'Earliest date') : t('最小值', 'Minimum'),
          { exact: true },
        )
        const max = dialog.getByLabel(
          date ? t('最晚日期', 'Latest date') : t('最大值', 'Maximum'),
          { exact: true },
        )
        const initial = dialog.getByLabel(
          date ? t('預設日期', 'Default date') : t('預設值', 'Default value'),
          { exact: true },
        )
        const step = dialog.getByLabel(t('遞增間隔', 'Step'), { exact: true })
        await selectField()
        await act(trigger)
        await dialog.getByLabel(t('可見標籤', 'Visible label'), { exact: true }).fill(label)
        await dialog.getByLabel(t('提交名稱', 'Submission name'), { exact: true }).fill(name)
        await dialog.getByLabel(t('必填欄位', 'Required field'), { exact: true }).check()
        await min.fill(values.min)
        await max.fill(date ? '2030-04-03' : '1')
        await expect(max).toHaveAttribute('aria-invalid', 'true')
        await expect(apply).toBeDisabled()
        await max.fill(values.max)
        await initial.fill(values.invalid)
        await expect(initial).toHaveAttribute('aria-invalid', 'true')
        await expect(apply).toBeDisabled()
        if (!date) {
          await step.fill('0')
          await expect(step).toHaveAttribute('aria-invalid', 'true')
          await step.fill('2')
          await initial.fill('3')
          await expect(dialog.getByRole('status')).toHaveText(
            t('預設值不符合遞增間隔。', 'The default must match the allowed increment.'),
          )
        }
        await initial.fill(values.default)
        if (!studio && info.project.name === 'chromium') {
          expect(
            await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
          ).toBe(true)
          await page.screenshot({ path: info.outputPath(`${kind}-field-settings-320.png`) })
        }
        await act(apply)
        await expect(trigger).toBeFocused()
        await expect(input).toHaveAccessibleName(label)
        await expect(input).toHaveValue(values.default)
        await expect(input).toHaveAttribute('min', values.min)
        await expect(input).toHaveAttribute('max', values.max)
        await expect(input).toHaveAttribute('required')
        if (!date) await expect(input).toHaveAttribute('step', '2')
        await run('undo')
        await expect(input).toHaveAccessibleName(initialLabel)
        await expect(input).toHaveValue('')
        await expect(input).not.toHaveAttribute('min')
        await run('redo')

        await act(button('預覽', 'Preview'))
        await input.fill(values.invalid)
        await act(submit)
        await expect(
          page.getByText(t('有 1 個欄位未通過驗證。', '1 field needs attention.'), { exact: true }),
        ).toBeVisible()
        await act(button('查看問題欄位', 'Review fields'))
        const issues = page.getByRole('dialog', { name: t('查看問題欄位', 'Review fields') })
        const jump = issues.getByRole('button', { name: label })
        await expect(jump).toContainText(
          date
            ? t('請選擇 2030-04-24 或之前的日期。', 'Choose 2030-04-24 or earlier.')
            : t('請輸入 8 以下的數字。', 'Enter 8 or less.'),
        )
        await act(jump)
        if (!date) {
          await input.fill('3')
          await expect
            .poll(() =>
              input.evaluate((control: HTMLInputElement) => control.validity.stepMismatch),
            )
            .toBe(true)
        }
        await input.fill(values.change)
        await act(submit)
        const report = page.getByRole('dialog', { name: t('表單測試結果', 'Form test results') })
        await expect(report.locator('dt')).toHaveText([name])
        await expect(report.locator('dd')).toHaveText([values.change])
        await act(button('返回表單', 'Return to form'))
        await act(button('編輯', 'Back to editing'))

        await selectField()
        await act(trigger)
        await min.fill('')
        await initial.fill('')
        if (!date) {
          await dialog.getByLabel(t('允許任意小數', 'Allow any decimal'), { exact: true }).check()
          await expect(step).toBeHidden()
        }
        await act(apply)
        await expect(input).toHaveValue('')
        await expect(input).not.toHaveAttribute('value')
        await expect(input).not.toHaveAttribute('min')
        if (!date) {
          await expect(input).toHaveAttribute('step', 'any')
          await act(button('預覽', 'Preview'))
          await input.fill('3.25')
          await act(submit)
          await expect(report.locator('dd')).toHaveText(['3.25'])
          await act(button('返回表單', 'Return to form'))
          await act(button('編輯', 'Back to editing'))
        }
        await run('undo')
        await expect(input).toHaveValue(values.default)
        const sandboxDenial =
          "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
        expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
      })
    }
  })
}
