import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const fields: ComponentNode[] = [
  {
    id: 'workshop-form',
    type: 'section',
    tagName: 'form',
    attributes: { id: 'workshop', method: 'dialog', 'aria-label': 'Workshop' },
    children: [
      {
        id: 'attendee',
        type: 'text',
        tagName: 'input',
        attributes: { 'aria-label': 'Attendee', name: 'attendee' },
      },
      {
        id: 'signup-email',
        type: 'text',
        tagName: 'input',
        attributes: { type: 'email', 'aria-label': 'Email' },
      },
      {
        id: 'time-options',
        type: 'section',
        tagName: 'fieldset',
        children: [
          { id: 'time-legend', type: 'text', tagName: 'legend', content: 'Session' },
          {
            id: 'morning',
            type: 'text',
            tagName: 'input',
            attributes: {
              type: 'radio',
              name: 'session',
              value: 'morning',
              required: '',
              'aria-label': 'Morning',
            },
          },
          {
            id: 'evening',
            type: 'text',
            tagName: 'input',
            attributes: {
              type: 'radio',
              name: 'session',
              value: 'evening',
              'aria-label': 'Evening',
            },
          },
        ],
      },
      {
        id: 'delivery',
        type: 'text',
        tagName: 'input',
        attributes: { type: 'radio', name: 'delivery', value: 'pickup', 'aria-label': 'Pickup' },
      },
      {
        id: 'locked-input',
        type: 'text',
        tagName: 'input',
        locked: true,
        attributes: { name: 'locked', 'aria-label': 'Locked field', disabled: '' },
      },
      {
        id: 'hidden-input',
        type: 'text',
        tagName: 'input',
        attributes: { name: 'internal-note', type: 'hidden', value: 'hidden-value' },
      },
      { id: 'send', type: 'button', content: 'Send', attributes: { type: 'submit' } },
    ],
  },
  {
    id: 'external-note',
    type: 'text',
    tagName: 'textarea',
    attributes: { form: 'workshop', name: 'note', 'aria-label': 'External note' },
  },
  {
    id: 'other-form',
    type: 'section',
    tagName: 'form',
    children: [
      {
        id: 'other-name',
        type: 'text',
        tagName: 'input',
        attributes: { 'aria-label': 'Other form field' },
      },
    ],
  },
]

const button = (owner: Page | Locator, name: string) =>
  owner.getByRole('button', { name, exact: true })
const state = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree())

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 鍵盤' : 'SDK 320 px 觸控', () => {
    test.use({
      viewport: { width: studio ? 1360 : 320, height: studio ? 860 : 680 },
      hasTouch: !studio,
    })

    test('整批核對表單名稱與必填，保留欄位歸屬並一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
      await page.evaluate((children) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children })
        engine.select('workshop-form')
      }, fields)
      const run = (id: string) =>
        page.evaluate(
          (id) => (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(id),
          id,
        )
      if (!studio) await run('open-component-properties')
      const before = await state(page)
      const t = (zh: string, en: string) => (studio ? zh : en)
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const title = t('表單欄位', 'Form fields')
      const trigger = button(page, title)
      const dialog = page.getByRole('dialog', { name: title, exact: true })
      const name = (label: string) =>
        dialog.getByRole('textbox', {
          name: t('提交名稱', 'Submission name') + ' · ' + label,
          exact: true,
        })
      const required = (label: string) =>
        dialog.getByRole('checkbox', { name: t('必填', 'Required') + ' · ' + label, exact: true })
      const apply = button(dialog, t('套用欄位變更', 'Apply field changes'))
      const search = dialog.getByRole('searchbox', { name: t('搜尋欄位', 'Search fields') })
      const filter = dialog.getByRole('combobox', { name: t('顯示欄位', 'Show fields') })
      const reviewTitle = t('核對變更', 'Review changes')
      const reviewButton = button(dialog, reviewTitle)
      await use(trigger)
      await expect(search).toBeFocused()
      await expect(reviewButton).toBeDisabled()
      await expect(name('Locked field')).toBeDisabled()
      await expect(name('Other form field')).toHaveCount(0)
      await expect(dialog.getByText('internal-note')).toHaveCount(0)
      await expect(required('Session')).toBeChecked()
      await filter.selectOption('missing')
      await expect(dialog.getByRole('listitem')).toHaveCount(1)
      await name('Email').fill('email')
      await required('Email').check()
      await filter.selectOption('all')
      await name('Session').fill('delivery')
      await expect(name('Session')).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await expect(button(dialog, t('套用並試填', 'Apply and test'))).toBeDisabled()
      await name('Session').fill('slot')
      await search.fill('External note')
      await filter.selectOption('all')
      await expect(dialog.getByRole('listitem')).toHaveCount(1)
      await use(button(dialog, t('將符合條件的欄位設為必填', 'Require matching fields')))
      await expect(required('External note')).toBeChecked()
      await expect(reviewButton).toBeFocused()
      await use(reviewButton)
      const review = page.getByRole('dialog', { name: reviewTitle, exact: true })
      const change = (label: string) =>
        review.getByRole('listitem').filter({ has: page.getByText(label, { exact: true }) })
      await expect(review.getByRole('heading', { name: reviewTitle })).toBeFocused()
      await expect(review.getByRole('listitem')).toHaveCount(3)
      await expect(change('Email').locator('dd')).toHaveText([
        t('缺少提交名稱', 'Missing submission name'),
        'email',
        t('選填', 'Optional'),
        t('必填', 'Required'),
      ])
      await expect(change('Session').locator('dd')).toHaveText(['session', 'slot'])
      await expect(change('External note').locator('dd')).toHaveText([
        t('選填', 'Optional'),
        t('必填', 'Required'),
      ])
      expect(await state(page)).toEqual(before)
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('form-field-changes.png'),
          animations: 'disabled',
        })
      await use(
        button(review, t('撤回「External note」的變更', 'Discard changes to “External note”')),
      )
      await expect(review.getByRole('listitem')).toHaveCount(2)
      await expect(change('External note')).toHaveCount(0)
      await expect(
        button(review, t('撤回「Session」的變更', 'Discard changes to “Session”')),
      ).toBeFocused()
      if (studio) await page.keyboard.press('Escape')
      else await use(button(review, 'Back to fields'))
      await expect(search).toHaveValue('External note')
      await expect(filter).toHaveValue('all')
      await expect(required('External note')).not.toBeChecked()
      await expect(reviewButton).toBeFocused()
      await use(button(dialog, t('將符合條件的欄位設為必填', 'Require matching fields')))
      await search.clear()
      await filter.selectOption('edited')
      await expect(dialog.getByRole('listitem')).toHaveCount(3)
      await expect(required('Attendee')).toHaveCount(0)
      await expect(dialog.getByText(t('多行文字', 'Multiline text'), { exact: true })).toBeVisible()
      expect(await state(page)).toEqual(before)
      await expect(apply).toBeInViewport({ ratio: 0.98 })
      if (!studio) {
        const makeRequired = await button(dialog, 'Require matching fields').boundingBox()
        const makeOptional = await button(dialog, 'Make matching fields optional').boundingBox()
        expect(Math.abs(makeRequired!.y - makeOptional!.y)).toBeLessThan(1)
      }
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('form-fields-320.png'),
          animations: 'disabled',
        })
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(trigger).toBeFocused()
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const email = canvas.getByRole('textbox', { name: 'Email', exact: true })
      const note = canvas.getByRole('textbox', { name: 'External note', exact: true })
      const morning = canvas.getByRole('radio', { name: 'Morning', exact: true })
      await expect(email).toHaveAttribute('name', 'email')
      await expect(email).toHaveAttribute('required', '')
      await expect(note).toHaveAttribute('required', '')
      await expect(morning).toHaveAttribute('name', 'slot')
      await expect(canvas.getByRole('radio', { name: 'Evening', exact: true })).toHaveAttribute(
        'name',
        'slot',
      )
      await run('undo')
      expect(await state(page)).toEqual(before)
      await run('redo')

      const changed = await state(page)
      await use(trigger)
      await use(button(dialog, t('試填此表單', 'Test this form')))
      await expect(dialog).toBeHidden()
      await expect(canvas.getByRole('textbox', { name: 'Attendee', exact: true })).toBeFocused()
      expect(await state(page)).toEqual(changed)
      await expect
        .poll(() => email.evaluate((control: HTMLInputElement) => control.validity.valueMissing))
        .toBe(true)
      await expect
        .poll(() => note.evaluate((control: HTMLTextAreaElement) => control.validity.valueMissing))
        .toBe(true)
      await email.fill('visitor@example.test')
      await note.fill('Window seat')
      await morning.check()
      await use(canvas.getByRole('button', { name: 'Send', exact: true }))
      const submitted = page.getByRole('dialog', { name: t('表單測試結果', 'Form test results') })
      await expect(submitted.locator('dt')).toContainText(['email', 'slot', 'note'])
      await expect(submitted.locator('dd')).toContainText([
        'visitor@example.test',
        'morning',
        'Window seat',
      ])
      expect(errors).toEqual([])
    })

    test('一次套用欄位變更並從預覽定位試填', async ({ page }) => {
      const errors = await prepareDemo(page)
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
      await page.evaluate((form) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'intro',
              type: 'text',
              tagName: 'p',
              content: 'Workshop guide',
              style: { height: '1000px' },
            },
            {
              id: 'registration-details',
              type: 'section',
              tagName: 'details',
              children: [
                {
                  id: 'registration-summary',
                  type: 'text',
                  tagName: 'summary',
                  content: 'Registration',
                },
                form,
              ],
            },
          ],
        })
        engine.select(form.id)
      }, fields[0]!)
      const run = (id: string) =>
        page.evaluate(
          (command) => (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(command),
          id,
        )
      if (!studio) await run('open-component-properties')
      const before = await state(page)
      const t = (zh: string, en: string) => (studio ? zh : en)
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const title = t('表單欄位', 'Form fields')
      await use(button(page, title))
      const dialog = page.getByRole('dialog', { name: title, exact: true })
      await dialog
        .getByRole('textbox', { name: t('提交名稱', 'Submission name') + ' · Attendee' })
        .fill('guest')
      await dialog.getByRole('checkbox', { name: t('必填', 'Required') + ' · Attendee' }).check()
      const reviewTitle = t('核對變更', 'Review changes')
      await use(button(dialog, reviewTitle))
      const review = page.getByRole('dialog', { name: reviewTitle, exact: true })
      const testForm = button(review, t('套用並試填', 'Apply and test'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const disclosure = canvas.locator('details')
      await disclosure.evaluate((element: HTMLElement) => (element.hidden = true))
      await use(testForm)
      await expect(
        review.getByText(
          t(
            '此表單在目前裝置的預覽中無法開啟。',
            'This form cannot open at the current preview size.',
          ),
        ),
      ).toBeVisible()
      await expect(review.getByRole('listitem').locator('dd')).toHaveText([
        'attendee',
        'guest',
        t('選填', 'Optional'),
        t('必填', 'Required'),
      ])
      expect(await state(page)).toEqual(before)

      await disclosure.evaluate((element: HTMLElement) => (element.hidden = false))
      await use(testForm)
      await expect(review).toBeHidden()
      const attendee = canvas.getByRole('textbox', { name: 'Attendee', exact: true })
      await expect(disclosure).toHaveAttribute('open', '')
      await expect(attendee).toBeFocused()
      await expect(attendee).toBeInViewport()
      await expect(attendee).toHaveAttribute('name', 'guest')
      await expect(attendee).toHaveAttribute('required', '')
      await use(button(canvas.locator('form'), 'Send'))
      await expect(
        page.getByText(t('有 2 個欄位未通過驗證。', '2 fields need attention.'), { exact: true }),
      ).toBeVisible()
      await use(button(page, t('編輯', 'Back to editing')))
      await run('undo')
      expect(await state(page)).toEqual(before)
      expect(errors).toEqual([])
    })

    test('可核對後續頁面的批次變更並排除個別欄位', async ({ page }) => {
      const errors = await prepareDemo(page)
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
      const children: ComponentNode[] = Array.from({ length: 27 }, (_, index) => ({
        id: 'guest-field-' + (index + 1),
        type: 'text',
        tagName: 'input',
        attributes: { 'aria-label': 'Guest ' + (index + 1), name: 'guest_' + (index + 1) },
      }))
      await page.evaluate(
        (form) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children: [form] })
          engine.select(form.id)
        },
        { ...fields[0]!, children },
      )
      const run = (id: string) =>
        page.evaluate(
          (command) => (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(command),
          id,
        )
      if (!studio) await run('open-component-properties')
      const before = await state(page)
      const t = (zh: string, en: string) => (studio ? zh : en)
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const title = t('表單欄位', 'Form fields')
      await use(button(page, title))
      const dialog = page.getByRole('dialog', { name: title, exact: true })
      await use(button(dialog, t('將符合條件的欄位設為必填', 'Require matching fields')))
      const reviewTitle = t('核對變更', 'Review changes')
      await use(button(dialog, reviewTitle))
      const review = page.getByRole('dialog', { name: reviewTitle, exact: true })
      const discard = (field: number) =>
        button(
          review,
          t('撤回「Guest {n}」的變更', 'Discard changes to “Guest {n}”').replace(
            '{n}',
            String(field),
          ),
        )
      await expect(review.getByRole('listitem')).toHaveCount(24)
      await expect(discard(25)).toHaveCount(0)
      await use(button(review, t('顯示更多變更', 'Show more changes')))
      await expect(discard(25)).toBeFocused()
      await expect(review.getByRole('listitem')).toHaveCount(27)
      await use(discard(26))
      await expect(discard(26)).toHaveCount(0)
      await expect(discard(27)).toBeFocused()
      expect(await state(page)).toEqual(before)
      await use(button(review, t('套用欄位變更', 'Apply field changes')))
      await expect(review).toBeHidden()
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator('input[required]')).toHaveCount(26)
      await expect(canvas.locator('input[name="guest_26"]:not([required])')).toHaveCount(1)
      await run('undo')
      expect(await state(page)).toEqual(before)
      expect(errors).toEqual([])
    })
  })
}
