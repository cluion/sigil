import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilApp } from '@cluion/sigil-app'
import { blockRadioGroup } from '@cluion/sigil-blocks'
import { prepareDemo } from './demo-fixture'

type Host = { __sigil: SigilApp | SigilEditor }

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 桌面鍵盤' : 'SDK 320 px 觸控', () => {
    test.use({ hasTouch: !studio, viewport: { width: studio ? 1360 : 320, height: 800 } })

    test('貼上單選選項並依提交值搜尋，套用後可試填及整批復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
      const group = blockRadioGroup({
        label: 'Workshop tracks',
        name: 'track',
        defaultIndex: 1,
        required: true,
        choices: [
          { label: 'Early track', value: 'early' },
          { label: 'Late track', value: 'late' },
        ],
      })
      const original = await page.evaluate(
        async ({ group, studio }) => {
          const app = (window as unknown as Host).__sigil
          const { engine } = app
          engine.update(engine.getTree().id, {
            children: [
              {
                id: 'track-form',
                type: 'section',
                tagName: 'form',
                attributes: { method: 'dialog', 'aria-label': 'Workshop registration' },
                children: [
                  group,
                  {
                    id: 'track-send',
                    type: 'button',
                    content: 'Send',
                    attributes: { type: 'submit' },
                  },
                ],
              },
            ],
          })
          engine.select(group.id)
          if (!studio) await app.runCommand('open-component-properties')
          return app.toJSON()
        },
        { group, studio },
      )
      const t = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const button = (scope: typeof page | Locator, zh: string, en: string) =>
        scope.getByRole('button', { name: t(zh, en), exact: true })
      const title = t('單選群組設定', 'Radio group settings')
      const dialog = page.getByRole('dialog', { name: title, exact: true })
      const apply = button(dialog, '套用群組設定', 'Apply group settings')
      await act(button(page, '單選群組設定', 'Radio group settings'))
      const paste = button(dialog, '貼上選項', 'Paste options')
      await act(paste)
      const pane = dialog.getByRole('region', {
        name: t('加入「Workshop tracks」', 'Add to “Workshop tracks”'),
      })
      const input = pane.getByRole('textbox', { name: t('貼上的選項', 'Pasted options') })
      const stage = button(pane, '加入草稿', 'Add to draft')
      await expect(input).toBeFocused()
      await expect(apply).toBeHidden()
      await input.fill('Label\tvalue\tunexpected')
      await expect(input).toHaveAttribute('aria-invalid', 'true')
      await expect(pane.getByRole('status')).toContainText(
        t('第 1 列最多可使用兩欄。', 'Row 1 can have at most two columns.'),
      )
      await expect(stage).toBeDisabled()
      const entries =
        'Early track\tearly\n"Evening workshop"\tevening-18\nNo track\t\nWalk-in  session\nWalk-in  session'
      await input.fill(entries)
      await expect(pane.getByRole('listitem')).toHaveCount(3)
      await expect(pane.getByRole('listitem').nth(1)).toContainText(t('空白值', 'Empty value'))
      await expect(pane.getByRole('status')).toContainText(
        t('略過 2 個重複選項。', 'Identical options skipped: 2.'),
      )
      await input.press('Escape')
      await expect(pane).toBeHidden()
      await expect(paste).toBeFocused()
      await act(paste)
      await expect(input).toHaveValue(entries)
      if (!studio && info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('paste-radio-options-320.png'),
          animations: 'disabled',
        })
      }
      await act(stage)
      const options = dialog.getByRole('combobox', { name: t('選項', 'Options'), exact: true })
      await expect(options).toBeFocused()
      await expect(options.locator('option:checked')).toHaveText('Evening workshop')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const form = canvas.getByRole('form', { name: 'Workshop registration' })
      const radio = form.getByRole('radio')
      await expect(radio).toHaveCount(2)
      await expect(form.getByRole('radio', { name: 'Late track' })).toBeChecked()

      await act(button(dialog, '尋找選項', 'Find option'))
      const search = dialog.getByRole('searchbox', { name: t('搜尋選項', 'Search options') })
      const matches = dialog.getByRole('list', { name: t('符合的選項', 'Matching options') })
      await expect(search).toBeFocused()
      await search.fill('evening-18')
      const result = matches.getByRole('button', { name: /Evening workshop/ })
      await search.press('ArrowDown')
      await expect(result).toBeFocused()
      if (!studio && info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('search-radio-options-320.png'),
          animations: 'disabled',
        })
      }
      await act(result)
      await expect(
        dialog.getByRole('textbox', { name: t('選項文字', 'Option label') }),
      ).toBeFocused()
      await expect(
        dialog.getByRole('textbox', { name: t('提交值', 'Submitted value') }),
      ).toHaveValue('evening-18')
      await dialog.getByRole('checkbox', { name: t('設為預設答案', 'Select by default') }).check()
      await act(apply)
      await expect(dialog).toBeHidden()
      await expect(radio).toHaveCount(5)
      expect(
        await radio.evaluateAll((items) => items.map((item) => (item as HTMLInputElement).value)),
      ).toEqual(['early', 'late', 'evening-18', '', 'Walk-in session'])
      await expect(form.getByRole('radio', { name: 'Evening workshop' })).toBeChecked()
      await act(button(page, '預覽', 'Preview'))
      await act(form.getByRole('button', { name: 'Send', exact: true }))
      const report = page.getByRole('dialog', { name: t('表單測試結果', 'Form test results') })
      await expect(report.locator('dt')).toHaveText(['track'])
      await expect(report.locator('dd')).toHaveText(['evening-18'])
      await act(button(page, '返回表單', 'Return to form'))
      await act(button(page, '編輯', 'Back to editing'))
      await page.evaluate(() => (window as unknown as Host).__sigil.runCommand('undo'))
      const restored = await page.evaluate(() => (window as unknown as Host).__sigil.toJSON())
      expect(restored).toEqual(original)
      await expect(form.getByRole('radio', { name: 'Late track' })).toBeChecked()
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
    })

    test('預覽、複製與編輯單選群組後實際試填表單', async ({ page }, info) => {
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
        page.evaluate(async (id) => (window as unknown as Host).__sigil.runCommand(id), id)
      const initialQuestion = t('選擇場次', 'Choose a session')
      const morning = t('上午場', 'Morning')
      const afternoon = t('下午場', 'Afternoon')
      const canvas = page.frameLocator('.sigil-canvas-iframe')

      await act(button('加入第一個區塊', 'Add the first block'))
      await page
        .getByRole('searchbox', { name: t('搜尋區塊', 'Search blocks') })
        .fill(t('單選群組', 'Radio group'))
      await act(button('預覽 單選群組', 'Preview Radio group'))
      const preview = page.getByRole('dialog', { name: t('區塊預覽', 'Block preview') })
      const sample = preview
        .locator('iframe[sandbox]')
        .first()
        .contentFrame()
        .getByRole('group', { name: initialQuestion })
      await expect(sample.getByRole('radio')).toHaveCount(2)
      await expect(sample.getByRole('radio', { name: morning })).toBeDisabled()
      await expect(sample.getByRole('radio', { name: afternoon })).not.toBeChecked()
      await act(button('插入區塊', 'Insert block'))
      await expect(canvas.getByRole('group', { name: initialQuestion })).toBeVisible()

      const original = await page.evaluate(async () => {
        const app = (window as unknown as Host).__sigil
        const group = app.engine.getTree().children!.find((node) => node.tagName === 'fieldset')!
        app.engine.update(app.engine.getTree().id, {
          children: [
            {
              id: 'session-form',
              type: 'section',
              tagName: 'form',
              attributes: { method: 'dialog', 'aria-label': 'Workshop signup' },
              style: { display: 'grid', gap: '8px', padding: '12px' },
              children: [
                group,
                {
                  id: 'session-submit',
                  type: 'button',
                  content: 'Send',
                  attributes: { type: 'submit' },
                },
              ],
            },
          ],
        })
        app.engine.select(group.id)
        await app.runCommand('duplicate')
        return { inputId: group.children![1]!.children![0]!.id, name: group.attributes!.name! }
      })
      const form = canvas.getByRole('form', { name: 'Workshop signup' })
      const matchingGroups = form.getByRole('group', { name: initialQuestion, exact: true })
      await expect(matchingGroups).toHaveCount(2)
      const duplicateName = (await matchingGroups
        .nth(1)
        .getByRole('radio')
        .first()
        .getAttribute('name'))!
      expect(duplicateName).toBeTruthy()
      expect(duplicateName).not.toBe(original.name)
      const choose = (group: Locator, name: string) =>
        studio
          ? group.getByRole('radio', { name, exact: true }).press('Space')
          : group.getByText(name, { exact: true }).tap()
      const submit = form.getByRole('button', { name: 'Send' })
      const report = page.getByRole('dialog', { name: t('表單測試結果', 'Form test results') })
      await act(button('預覽', 'Preview'))
      await choose(matchingGroups.first(), morning)
      await choose(matchingGroups.nth(1), afternoon)
      await expect(matchingGroups.first().getByRole('radio', { name: morning })).toBeChecked()
      await expect(matchingGroups.nth(1).getByRole('radio', { name: afternoon })).toBeChecked()
      await act(submit)
      await expect(report.locator('dt')).toHaveText([original.name, duplicateName])
      await expect(report.locator('dd')).toHaveText(['morning', 'afternoon'])
      await act(button('返回表單', 'Return to form'))
      await act(button('編輯', 'Back to editing'))

      await page.evaluate(
        async ({ id, studio }) => {
          const app = (window as unknown as Host).__sigil
          app.engine.select(id)
          if (!studio) await app.runCommand('open-component-properties')
        },
        { id: original.inputId, studio },
      )
      const trigger = button('單選群組設定', 'Radio group settings')
      await act(trigger)
      const dialog = page.getByRole('dialog', { name: t('單選群組設定', 'Radio group settings') })
      const question = dialog.getByRole('textbox', { name: t('題目', 'Question'), exact: true })
      const label = dialog.getByRole('textbox', { name: t('選項文字', 'Option label') })
      const value = dialog.getByRole('textbox', { name: t('提交值', 'Submitted value') })
      const picker = dialog.getByRole('combobox', { name: t('選項', 'Options'), exact: true })
      const apply = button('套用群組設定', 'Apply group settings')
      await expect(question).toBeFocused()
      await expect(apply).toBeDisabled()
      await question.fill('Preferred session')
      await dialog.getByRole('textbox', { name: t('提交名稱', 'Submission name') }).fill('session')
      await dialog.getByRole('checkbox', { name: t('必填題目', 'Required question') }).check()
      await act(button('新增選項', 'Add option'))
      await expect(label).toBeFocused()
      await label.fill('')
      await expect(apply).toBeDisabled()
      await expect(label).toHaveAttribute('aria-invalid', 'true')
      await label.fill('Evening workshop')
      await value.fill('evening')
      await dialog.getByRole('checkbox', { name: t('設為預設答案', 'Select by default') }).check()
      await act(button('上移', 'Move up'))
      await act(button('上移', 'Move up'))
      await picker.selectOption({ label: afternoon })
      await act(button('刪除選項', 'Remove option'))
      await picker.selectOption({ label: 'Evening workshop' })
      await expect(
        dialog.getByRole('checkbox', { name: t('設為預設答案', 'Select by default') }),
      ).toBeChecked()
      if (!studio && info.project.name === 'chromium') {
        expect(
          await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
        ).toBe(true)
        await page.screenshot({
          path: info.outputPath('radio-group-settings-320.png'),
          animations: 'disabled',
        })
      }
      await act(apply)
      await expect(dialog).toBeHidden()
      await expect(trigger).toBeFocused()
      const edited = form.getByRole('group', { name: 'Preferred session' })
      const evening = edited.getByRole('radio', { name: 'Evening workshop' })
      await expect(edited.getByRole('radio').first()).toHaveAccessibleName('Evening workshop')
      await expect(edited.getByRole('radio')).toHaveCount(2)
      await expect(evening).toBeChecked()
      await expect(evening).toHaveAttribute('name', 'session')
      await expect(evening).toHaveAttribute('required')
      await run('undo')
      await expect(matchingGroups).toHaveCount(2)
      await expect(matchingGroups.first().getByRole('radio', { name: afternoon })).toBeVisible()
      await expect(matchingGroups.first().getByRole('radio', { name: morning })).toHaveAttribute(
        'name',
        original.name,
      )
      await run('redo')
      await expect(evening).toBeChecked()

      await act(button('預覽', 'Preview'))
      await act(submit)
      await expect(report.locator('dt')).toHaveText(['session'])
      await expect(report.locator('dd')).toHaveText(['evening'])
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
    })
  })
}
