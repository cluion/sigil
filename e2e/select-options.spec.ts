import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilApp } from '@cluion/sigil-app'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const dropdown: ComponentNode = {
  id: 'workshop-time',
  type: 'select',
  tagName: 'select',
  name: 'Workshop slots',
  attributes: { 'aria-label': 'Choose a time', name: 'slot', required: '' },
  children: [
    {
      id: 'choose',
      type: 'text',
      tagName: 'option',
      content: 'Choose a time',
      attributes: { value: '', disabled: '', selected: '' },
    },
    {
      id: 'morning',
      type: 'section',
      tagName: 'optgroup',
      attributes: { label: 'Morning' },
      children: [
        { id: 'first-slot', type: 'text', tagName: 'option', content: '09:00' },
        { id: 'second-slot', type: 'text', tagName: 'option', content: '10:30' },
      ],
    },
    {
      id: 'evening',
      type: 'section',
      tagName: 'optgroup',
      attributes: { label: 'Evening' },
      locked: true,
      children: [{ id: 'kept', type: 'text', tagName: 'option', content: '18:00' }],
    },
  ],
}

function optionsOf(control: Locator) {
  return control.evaluate((el: HTMLSelectElement) =>
    Array.from(el.options, (option) => ({
      label: option.label,
      value: option.value,
      selected: option.defaultSelected,
      disabled: option.disabled,
    })),
  )
}

async function showExistingDropdown(page: Page, studio: boolean, fixture = dropdown) {
  if (studio) {
    await page.goto('/')
    await page.evaluate((value) => {
      const { engine } = (window as unknown as { __sigil: SigilApp }).__sigil
      engine.insert(engine.getTree().id, value)
    }, fixture)
    await page.getByRole('treeitem', { name: 'Workshop slots', exact: true }).press('Enter')
  } else {
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const opened = await page.evaluate(async (value) => {
      const sdk = (window as unknown as { __sigil: SigilEditor }).__sigil
      sdk.engine.insert(sdk.engine.getTree().id, value)
      sdk.engine.select(value.id)
      return sdk.runCommand('open-component-properties')
    }, fixture)
    expect(opened).toBe(true)
  }
}

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 桌面鍵盤' : 'SDK 320 px 觸控', () => {
    test.use({ hasTouch: !studio, viewport: { width: studio ? 1360 : 320, height: 800 } })

    if (!studio) {
      test('SDK 可用內容搜尋指令與自訂快捷鍵定位下拉選項設定', async ({ page }, info) => {
        const errors = await prepareDemo(page)
        await showExistingDropdown(page, false)
        const properties = page.locator('.sigil-sdk-props')
        const finder = properties.locator('.sigil-content-field-finder')
        const query = finder.getByRole('searchbox', { name: 'Find content settings' })
        const paletteButton = page.getByRole('button', { name: 'Search commands', exact: true })
        const palette = page.getByRole('dialog', { name: 'Command palette' })
        const commandQuery = palette.getByRole('combobox', { name: 'Search commands', exact: true })
        const option = palette.getByRole('option', { name: 'Find content settings', exact: true })
        const back = page.getByRole('button', { name: 'Back to layers', exact: true })
        await back.tap()
        await paletteButton.tap()
        await commandQuery.fill('Find content settings')
        await palette.getByRole('button', { name: 'Pin selected command', exact: true }).tap()
        await expect(palette.getByRole('button', { name: 'Unpin selected command' })).toBeVisible()
        await palette.getByRole('button', { name: 'Set shortcut', exact: true }).tap()
        const shortcutEditor = page.getByRole('dialog', {
          name: 'Custom shortcut for Find content settings',
        })
        await shortcutEditor
          .getByRole('textbox', { name: 'Press a new key combination' })
          .press('ControlOrMeta+Alt+y')
        await shortcutEditor.getByRole('button', { name: 'Save shortcut', exact: true }).tap()
        await expect(commandQuery).toHaveValue('Find content settings')
        await option.tap()
        await expect(palette).toBeHidden()
        await expect(query).toBeFocused()
        await back.tap()
        await page.locator('.sigil-canvas-overlay').press('ControlOrMeta+Alt+y')
        await expect(query).toBeFocused()
        await query.fill('dropdown option')
        const result = finder.getByRole('button', {
          name: 'Go to Edit dropdown options',
          exact: true,
        })
        await expect(result).toBeVisible()
        if (info.project.name === 'chromium')
          await page.screenshot({
            path: info.outputPath('content-field-finder-320.png'),
            animations: 'disabled',
          })
        await result.tap()
        const edit = properties.getByRole('button', { name: 'Edit dropdown options', exact: true })
        const dialog = page.getByRole('dialog', { name: 'Edit dropdown options', exact: true })
        await expect(edit).toBeFocused()
        await expect(dialog).toBeHidden()
        await edit.tap()
        await expect(dialog).toBeVisible()
        await dialog.getByRole('button', { name: 'Cancel', exact: true }).tap()
        await expect(dialog).toBeHidden()
        await expect(edit).toBeFocused()

        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.insert(engine.getTree().id, {
            id: 'no-content',
            type: 'section',
            name: 'Empty section',
          })
          engine.select('no-content')
        })
        await page.locator('.sigil-canvas-overlay').press('ControlOrMeta+Alt+y')
        await expect(query).toBeFocused()
        await expect(query).toHaveValue('')
        await expect(finder.getByRole('status')).toHaveText(
          'This component has no content settings to locate.',
        )
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
        expect(errors).toEqual([])
      })
    }

    test('從區塊庫預覽並插入帶標籤的下拉欄位', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&dropdown-block')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children: [] })
        engine.select(null)
      })
      const text = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const choose = (zh: string, en: string) =>
        page.getByRole('button', { name: text(zh, en), exact: true })
      const libraryLabel = text('下拉欄位', 'Dropdown field')
      const fieldLabel = text('場次', 'Workshop session')
      await act(choose('加入第一個區塊', 'Add the first block'))
      await page
        .getByRole('searchbox', { name: text('搜尋區塊', 'Search blocks') })
        .fill(libraryLabel)
      await act(choose('預覽 下拉欄位', 'Preview Dropdown field'))
      const preview = page.getByRole('dialog', {
        name: text('區塊預覽', 'Block preview'),
        exact: true,
      })
      const frame = preview.locator('iframe[sandbox]').first()
      await expect(frame).toHaveAttribute('sandbox', 'allow-same-origin')
      const sample = frame.contentFrame().getByRole('combobox', { name: fieldLabel, exact: true })
      await expect(sample).toBeDisabled()
      await expect(sample.locator('option:checked')).toHaveText(
        text('請選擇場次', 'Choose a session'),
      )
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('dropdown-field-preview-320.png') })

      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const field = canvas.getByRole('combobox', { name: fieldLabel, exact: true })
      await expect(field).toHaveCount(0)
      await act(choose('插入區塊', 'Insert block'))
      await expect(preview).toBeHidden()
      await expect(field).toBeEnabled()
      await expect(field).toHaveAttribute('name', 'session')
      await expect(field).toHaveAttribute('required', '')
      await expect(field).toHaveValue('')
      await expect(field.locator('..')).toHaveAttribute('data-sigil-selected', '1')
      if (!studio) {
        expect(
          await page.evaluate(() =>
            (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(
              'open-component-properties',
            ),
          ),
        ).toBe(true)
      }
      await act(choose('編輯下拉選項', 'Edit dropdown options'))
      const options = page.getByRole('dialog', {
        name: text('編輯下拉選項', 'Edit dropdown options'),
      })
      const choices = options.getByRole('combobox', { name: text('目前選項', 'Current option') })
      await choices.selectOption({ label: text('上午場', 'Morning') })
      const optionLabel = options.getByRole('textbox', { name: text('顯示文字', 'Display label') })
      await optionLabel.fill('10:00')
      await act(choose('欄位設定', 'Field settings'))
      const label = options.getByRole('textbox', { name: text('可見標籤', 'Visible label') })
      await expect(label).toBeFocused()
      await expect(label).toHaveValue(fieldLabel)
      const apply = choose('套用變更', 'Apply changes')
      await label.fill(' ')
      await expect(label).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      const newLabel = text('選擇工作坊場次', 'Choose your workshop session')
      await label.fill(newLabel)
      await options
        .getByRole('textbox', { name: text('提交名稱', 'Submission name') })
        .fill('booking[session]')
      await options.getByRole('checkbox', { name: text('必填欄位', 'Required field') }).uncheck()
      await expect(field).toHaveAttribute('name', 'session')
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('dropdown-field-settings-320.png') })
      await act(choose('返回選項', 'Back to options'))
      await expect(optionLabel).toHaveValue('10:00')
      await act(apply)
      const edited = canvas.getByRole('combobox', { name: newLabel, exact: true })
      await expect(edited.locator('option[value="morning"]')).toHaveText('10:00')
      await expect(edited).toHaveAttribute('name', 'booking[session]')
      await expect(edited).not.toHaveAttribute('required')
      expect(
        await edited.evaluate((select: HTMLSelectElement) => select.validity.valueMissing),
      ).toBe(false)
      await page.evaluate(async () => {
        const app = (window as unknown as { __sigil: SigilEditor | SigilApp }).__sigil
        await app.runCommand('undo')
      })
      await expect(field).toHaveAttribute('name', 'session')
      await expect(field).toHaveAttribute('required', '')
      await expect(field.locator('option[value="morning"]')).toHaveText(text('上午場', 'Morning'))
      expect(
        await field.evaluate((select: HTMLSelectElement) => select.validity.valueMissing),
      ).toBe(true)
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
    })

    test('編輯分組的下拉選項並一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await showExistingDropdown(page, studio)
      const text = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const native = canvas.locator('select[data-sigil-id="workshop-time"]')
      const original = await optionsOf(native)
      const caption = text('編輯下拉選項', 'Edit dropdown options')
      const edit = page.getByRole('button', { name: caption, exact: true })
      const dialog = page.getByRole('dialog', { name: caption })
      const button = (zh: string, en: string) =>
        dialog.getByRole('button', { name: text(zh, en), exact: true })
      const choice = dialog.getByRole('combobox', { name: text('目前選項', 'Current option') })
      const group = dialog.getByRole('combobox', { name: text('選項群組', 'Option group') })
      const label = dialog.getByRole('textbox', { name: text('顯示文字', 'Display label') })
      const value = dialog.getByRole('textbox', {
        name: text('提交值', 'Submitted value'),
        exact: true,
      })
      const custom = dialog.getByRole('checkbox', {
        name: text('使用自訂提交值', 'Use a custom submitted value'),
      })
      const apply = button('套用選項', 'Apply options')

      await act(edit)
      await expect(choice).toBeFocused()
      await expect(custom).toBeChecked()
      await expect(value).toHaveValue('')
      await label.fill('Changed draft text')
      await act(button('取消', 'Cancel'))
      await expect(edit).toBeFocused()
      expect(await optionsOf(native)).toEqual(original)

      await act(edit)
      await group.selectOption({ label: 'Evening' })
      await expect(label).toBeDisabled()
      await expect(button('新增選項', 'Add option')).toHaveAttribute('aria-disabled', 'true')
      await group.selectOption({ label: 'Morning' })
      await act(button('新增選項', 'Add option'))
      await expect(label).toBeFocused()
      await label.fill('11:30')
      await custom.check()
      await value.fill('late-morning')
      await dialog.getByRole('checkbox', { name: text('預設選項', 'Select by default') }).check()
      await act(button('上移', 'Move up'))
      await expect(choice.locator('option')).toHaveText([
        '09:00',
        text('11:30 · 預設', '11:30 · Default'),
        '10:30',
      ])
      await choice.selectOption('second-slot')
      await act(button('移除選項', 'Remove option'))
      expect(await optionsOf(native)).toEqual(original)
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('select-options-sdk-320.png') })
      await act(apply)
      await expect(dialog).toBeHidden()
      await expect(edit).toBeFocused()
      const expected = [
        { label: 'Choose a time', value: '', selected: false, disabled: true },
        { label: '09:00', value: '09:00', selected: false, disabled: false },
        { label: '11:30', value: 'late-morning', selected: true, disabled: false },
        { label: '18:00', value: '18:00', selected: false, disabled: false },
      ]
      await expect.poll(() => optionsOf(native)).toEqual(expected)
      await expect(native).toHaveValue('late-morning')
      await expect(native.locator('optgroup[label="Morning"] option')).toHaveCount(2)
      await expect(native).toHaveAttribute('name', 'slot')
      await expect(native).toHaveAttribute('required', '')
      const html = await page.evaluate(() =>
        (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil.toHTML('static'),
      )
      expect(html).toContain('value="late-morning"')

      if (studio) await page.getByRole('button', { name: '復原', exact: true }).press('Enter')
      else
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
        )
      await expect.poll(() => optionsOf(native)).toEqual(original)
      expect(errors).toEqual([])
    })

    test('貼上分組的下拉選項，預覽重複項和空白值後一次套用', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await showExistingDropdown(page, studio)
      const text = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const native = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('select[data-sigil-id="workshop-time"]')
      const original = await optionsOf(native)
      const title = text('編輯下拉選項', 'Edit dropdown options')
      await act(page.getByRole('button', { name: title, exact: true }))
      const dialog = page.getByRole('dialog', { name: title, exact: true })
      const group = dialog.getByRole('combobox', { name: text('選項群組', 'Option group') })
      const paste = dialog.getByRole('button', {
        name: text('貼上選項', 'Paste options'),
        exact: true,
      })
      await group.selectOption({ label: 'Evening' })
      await expect(paste).toHaveAttribute('aria-disabled', 'true')
      await group.selectOption({ label: 'Morning' })
      await act(paste)
      const pane = dialog.getByRole('region', { name: text('加入「Morning」', 'Add to “Morning”') })
      const input = pane.getByRole('textbox', { name: text('貼上的選項', 'Pasted options') })
      await expect(input).toBeFocused()
      const apply = dialog.getByRole('button', {
        name: text('套用選項', 'Apply options'),
        exact: true,
      })
      await expect(apply).toBeHidden()
      const stage = pane.getByRole('button', { name: text('加入草稿', 'Add to draft') })
      await input.fill('11:30\nBad entry\textra\textra again')
      await expect(input).toHaveAttribute('aria-invalid', 'true')
      await expect(pane.getByRole('status')).toHaveText(
        text('第 2 列最多可使用兩欄。', 'Row 2 can have at most two columns.'),
      )
      await expect(stage).toBeDisabled()

      const rows = pane.getByRole('listitem')
      await input.fill(Array.from({ length: 15 }, (_, index) => `Session ${index + 1}`).join('\n'))
      await expect(rows).toHaveCount(12)
      await act(pane.getByRole('button', { name: text('顯示更多預覽', 'Show more in preview') }))
      await expect(rows).toHaveCount(15)
      const entries = '09:00\t09:00\n"11:30（加場）"\textra\n保留空白\t\n13:00\n13:00'
      await input.fill(entries)
      await expect(input).toHaveAttribute('aria-invalid', 'false')
      await expect(rows).toHaveCount(3)
      await expect(rows.nth(1)).toContainText(text('空白值', 'Empty value'))
      await expect(pane.getByRole('status')).toContainText(
        text('略過 2 個重複選項。', 'Identical options skipped: 2.'),
      )
      await input.press('Escape')
      await expect(pane).toBeHidden()
      await expect(paste).toBeFocused()
      await act(paste)
      await expect(input).toHaveValue(entries)
      const skip = pane.getByRole('checkbox', {
        name: text('略過同群組相同的選項', 'Skip identical options in this group'),
      })
      await skip.uncheck()
      await expect(rows).toHaveCount(5)
      await skip.check()
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('paste-dropdown-options-320.png') })
      await act(stage)
      await expect(pane).toBeHidden()
      const choices = dialog.getByRole('combobox', { name: text('目前選項', 'Current option') })
      await expect(choices).toBeFocused()
      await expect(choices.locator('option:checked')).toHaveText('11:30（加場）')
      expect(await optionsOf(native)).toEqual(original)
      await act(apply)
      await expect(dialog).toBeHidden()
      await expect(native.locator('optgroup[label="Morning"] option')).toHaveText([
        '09:00',
        '10:30',
        '11:30（加場）',
        '保留空白',
        '13:00',
      ])
      await expect(native.locator('option').filter({ hasText: '11:30（加場）' })).toHaveAttribute(
        'value',
        'extra',
      )
      await expect(native.locator('option').filter({ hasText: '保留空白' })).toHaveAttribute(
        'value',
        '',
      )
      await expect(native.locator('option').filter({ hasText: /^13:00$/ })).not.toHaveAttribute(
        'value',
      )
      await expect(native.locator('optgroup[label="Evening"] option')).toHaveText('18:00')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil.runCommand('undo'),
      )
      await expect.poll(() => optionsOf(native)).toEqual(original)
      expect(errors).toEqual([])
    })
    test('整理群組並移動選項後可一次套用與復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await showExistingDropdown(page, studio)
      const text = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const native = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('select[data-sigil-id="workshop-time"]')
      const original = await optionsOf(native)
      const title = text('編輯下拉選項', 'Edit dropdown options')
      await act(page.getByRole('button', { name: title, exact: true }))
      const dialog = page.getByRole('dialog', { name: title })
      const button = (zh: string, en: string) =>
        dialog.getByRole('button', { name: text(zh, en), exact: true })
      const picker = (zh: string, en: string) =>
        dialog.getByRole('combobox', { name: text(zh, en), exact: true })
      const manage = button('整理群組', 'Manage groups')
      const group = picker('選項群組', 'Option group')
      const editor = picker('要編輯的群組', 'Group to edit')
      const name = dialog.getByRole('textbox', { name: text('群組名稱', 'Group name') })
      const create = button('建立群組', 'Create group')
      const rename = button('更名群組', 'Rename group')
      const remove = button('移除空群組', 'Remove empty group')
      await act(manage)
      await expect(name).toBeFocused()
      await expect(create).toBeDisabled()
      await name.fill(' Morning ')
      await expect(name).toHaveAttribute('aria-invalid', 'true')
      await expect(create).toBeDisabled()
      await editor.selectOption('evening')
      await expect(name).toBeDisabled()
      await expect(rename).toBeDisabled()
      await editor.selectOption('morning')
      await expect(remove).toBeDisabled()
      await editor.selectOption('')
      await name.fill('Afternoon')
      if (studio) await name.press('Enter')
      else await act(create)
      await expect(group.locator('option:checked')).toHaveText('Afternoon')
      await expect(group).toBeFocused()

      await act(manage)
      await expect(name).toHaveValue('Afternoon')
      await name.fill('Extra sessions')
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('manage-dropdown-groups-320.png') })
      await act(rename)
      await act(manage)
      await editor.selectOption('')
      await name.fill('Spare')
      await act(create)
      await act(manage)
      await act(remove)
      await expect(group.locator('option')).toHaveText([
        text('未分組的選項', 'Ungrouped options'),
        'Morning',
        'Evening',
        'Extra sessions',
      ])

      const move = button('移至群組', 'Move to group')
      const destination = picker('目的群組', 'Destination group')
      const confirmMove = button('移動選項', 'Move option')
      const choices = picker('目前選項', 'Current option')
      await group.selectOption('evening')
      await expect(move).toHaveAttribute('aria-disabled', 'true')
      await group.selectOption('morning')
      await choices.selectOption('first-slot')
      await dialog
        .getByRole('checkbox', { name: text('使用自訂提交值', 'Use a custom submitted value') })
        .check()
      await dialog.getByRole('textbox', { name: text('提交值', 'Submitted value') }).fill('slot-09')
      await dialog
        .getByRole('checkbox', { name: text('停用此選項', 'Disable this option') })
        .check()
      await act(move)
      await expect(destination).toBeFocused()
      await expect(destination.locator('option[value="evening"]')).toHaveJSProperty(
        'disabled',
        true,
      )
      await destination.selectOption({ label: 'Extra sessions' })
      await destination.press('Escape')
      await expect(move).toBeFocused()
      await expect(choices).toHaveValue('first-slot')
      await act(move)
      await destination.selectOption({ label: 'Extra sessions' })
      await act(confirmMove)
      await expect(choices).toBeFocused()
      await expect(choices).toHaveValue('first-slot')
      await expect(group.locator('option:checked')).toHaveText('Extra sessions')

      await group.selectOption('morning')
      await choices.selectOption('second-slot')
      await act(move)
      await destination.selectOption('')
      await act(confirmMove)
      await expect(choices).toHaveValue('second-slot')
      expect(await optionsOf(native)).toEqual(original)
      await expect(native.locator('optgroup')).toHaveCount(2)
      await act(button('套用選項', 'Apply options'))
      await expect(dialog).toBeHidden()
      await expect(native.locator('optgroup[label="Extra sessions"] option')).toHaveText('09:00')
      await expect(native.locator('optgroup[label="Morning"] option')).toHaveCount(0)
      await expect(native.locator('optgroup[label="Evening"] option')).toHaveText('18:00')
      await expect(native.locator(':scope > option')).toHaveText(['Choose a time', '10:30'])
      const applied = await optionsOf(native)
      expect(applied.find(({ label }) => label === 'Choose a time')).toEqual(original[0])
      expect(applied.find(({ label }) => label === '09:00')).toEqual({
        label: '09:00',
        value: 'slot-09',
        selected: false,
        disabled: true,
      })
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil.runCommand('undo'),
      )
      await expect.poll(() => optionsOf(native)).toEqual(original)
      await expect(native.locator('optgroup[label="Extra sessions"]')).toHaveCount(0)
      expect(errors).toEqual([])
    })
    test('跨群組搜尋下拉選項的草稿並跳至正確位置', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const extra: ComponentNode[] = Array.from({ length: 14 }, (_, index) => ({
        id: `extra-slot-${index}`,
        type: 'text',
        tagName: 'option',
        content: `Session ${index + 1}`,
      }))
      await showExistingDropdown(page, studio, {
        ...dropdown,
        children: [...(dropdown.children ?? []), ...extra],
      })
      const text = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const native = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('select[data-sigil-id="workshop-time"]')
      const original = await optionsOf(native)
      const title = text('編輯下拉選項', 'Edit dropdown options')
      await act(page.getByRole('button', { name: title, exact: true }))
      const dialog = page.getByRole('dialog', { name: title })
      const findName = text('尋找選項', 'Find option')
      const find = dialog.getByRole('button', { name: findName, exact: true })
      const group = dialog.getByRole('combobox', { name: text('選項群組', 'Option group') })
      const choices = dialog.getByRole('combobox', { name: text('目前選項', 'Current option') })
      const label = dialog.getByRole('textbox', { name: text('顯示文字', 'Display label') })
      await group.selectOption('morning')
      await choices.selectOption('first-slot')
      await label.fill('Early registration')
      await dialog
        .getByRole('checkbox', { name: text('使用自訂提交值', 'Use a custom submitted value') })
        .check()
      await dialog
        .getByRole('textbox', { name: text('提交值', 'Submitted value') })
        .fill('Early-９')
      await group.selectOption('')
      await act(find)
      const pane = dialog.getByRole('region', { name: findName })
      const input = pane.getByRole('searchbox', { name: text('搜尋選項', 'Search options') })
      const results = pane.getByRole('list', { name: text('符合的選項', 'Matching options') })
      const rows = results.getByRole('button')
      const apply = dialog.getByRole('button', { name: text('套用選項', 'Apply options') })
      await expect(input).toBeFocused()
      await expect(apply).toBeHidden()
      await expect(rows).toHaveCount(12)
      await act(pane.getByRole('button', { name: text('顯示更多選項', 'Show more options') }))
      await expect(rows).toHaveCount(18)
      await expect(rows.nth(12)).toBeFocused()
      await input.fill('only-a-non-matching-value')
      await expect(results).toBeHidden()
      await expect(pane.getByRole('status')).toHaveText(
        text('找不到選項。請試試其他關鍵字。', 'No matching options. Try a different search.'),
      )
      await input.press('Escape')
      await expect(find).toBeFocused()
      await expect(group).toHaveValue('')

      await act(find)
      await expect(input).toHaveValue('only-a-non-matching-value')
      await input.fill('morning early-9')
      await expect(rows).toHaveCount(1)
      await expect(rows.first()).toContainText('Early registration')
      await expect(rows.first()).toContainText('Early-９')
      await expect(rows.first().locator('mark')).toHaveText(['Morning', 'Early-９'])
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('find-dropdown-options-320.png') })
      if (studio) {
        await input.press('ArrowDown')
        await expect(rows.first()).toBeFocused()
        await page.keyboard.press('Enter')
      } else await rows.first().tap()
      await expect(choices).toBeFocused()
      await expect(group).toHaveValue('morning')
      await expect(choices).toHaveValue('first-slot')
      await expect(label).toHaveValue('Early registration')
      expect(await optionsOf(native)).toEqual(original)

      await act(find)
      await input.fill('evening 18:00')
      await expect(rows.first()).toContainText(text('已鎖定', 'Locked'))
      await act(rows.first())
      await expect(group).toHaveValue('evening')
      await expect(choices).toHaveValue('kept')
      await expect(label).toBeDisabled()
      await act(apply)
      await expect(native.locator('option[value="Early-９"]')).toHaveText('Early registration')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil.runCommand('undo'),
      )
      await expect.poll(() => optionsOf(native)).toEqual(original)
      expect(errors).toEqual([])
    })
  })
}

test('a host edit to an option invalidates an open dropdown draft', async ({ page }) => {
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate((value) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.insert(engine.getTree().id, value)
    engine.select(value.id)
  }, dropdown)
  await page.getByRole('button', { name: 'Edit dropdown options', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Edit dropdown options' })
  await dialog.getByRole('textbox', { name: 'Display label' }).fill('Local change')
  await expect(dialog.getByRole('button', { name: 'Apply options' })).toBeEnabled()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('choose', { content: 'Host update' })
  })
  await expect(dialog.getByRole('status')).toContainText('The dropdown changed.')
  await expect(dialog.getByRole('button', { name: 'Apply options' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(
    page.frameLocator('.sigil-canvas-iframe').locator('option[data-sigil-id="choose"]'),
  ).toHaveText('Host update')
})

test('multiple dropdowns retain other default options and native fallback values', async ({
  page,
}) => {
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate((value) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const root = engine.getTree().id
    engine.insert(root, { ...value, attributes: { multiple: '' } })
    engine.update('first-slot', { attributes: { label: 'Early morning', selected: '' } })
    engine.select(value.id)
  }, dropdown)
  await page.getByRole('button', { name: 'Edit dropdown options', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Edit dropdown options' })
  await dialog.getByRole('combobox', { name: 'Option group' }).selectOption('morning')
  await dialog.getByRole('textbox', { name: 'Display label' }).fill('First morning slot')
  await dialog.getByRole('combobox', { name: 'Current option' }).selectOption('second-slot')
  await dialog.getByRole('checkbox', { name: 'Select by default' }).check()
  await dialog.getByRole('button', { name: 'Field settings' }).press('Enter')
  await expect(dialog.getByRole('textbox', { name: 'Visible label' })).toHaveCount(0)
  await dialog.getByRole('textbox', { name: 'Submission name' }).fill('times[]')
  await dialog.getByRole('checkbox', { name: 'Required field' }).check()
  await dialog.getByRole('button', { name: 'Apply changes' }).press('Enter')
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const native = canvas.locator('select[data-sigil-id="workshop-time"]')
  await expect(native).toHaveAttribute('name', 'times[]')
  await expect(native).toHaveAttribute('required', '')
  await expect
    .poll(() => optionsOf(native))
    .toEqual([
      { label: 'Choose a time', value: '', selected: true, disabled: true },
      { label: 'First morning slot', value: '09:00', selected: true, disabled: false },
      { label: '10:30', value: '10:30', selected: true, disabled: false },
      { label: '18:00', value: '18:00', selected: false, disabled: false },
    ])
})
