import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilApp } from '@cluion/sigil-app'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const form: ComponentNode = {
  id: 'preview-test-form',
  type: 'section',
  tagName: 'form',
  attributes: { id: 'test-registration', action: '/preview-test-submit', method: 'post' },
  style: { display: 'grid', gap: '8px', padding: '12px' },
  children: [
    {
      id: 'preview-test-title',
      type: 'text',
      tagName: 'h2',
      content: 'Test registration',
    },
    {
      id: 'preview-test-email',
      type: 'text',
      tagName: 'input',
      attributes: { type: 'email', name: 'email', 'aria-label': 'Email', required: '' },
    },
    {
      id: 'preview-test-slot',
      type: 'select',
      tagName: 'select',
      attributes: { name: 'slot', 'aria-label': 'Session', required: '' },
      children: [
        {
          id: 'preview-test-choose',
          type: 'text',
          tagName: 'option',
          content: 'Choose a session',
          attributes: { value: '', selected: '', disabled: '' },
        },
        {
          id: 'preview-test-morning',
          type: 'text',
          tagName: 'option',
          content: 'Morning',
          attributes: { value: 'am-session' },
        },
      ],
    },
    {
      id: 'preview-test-topics',
      type: 'select',
      tagName: 'select',
      attributes: { name: 'topics', 'aria-label': 'Topics', multiple: '' },
      children: [
        { id: 'preview-test-topic-design', type: 'text', tagName: 'option', content: 'Design' },
        { id: 'preview-test-topic-web', type: 'text', tagName: 'option', content: 'Web' },
      ],
    },
    {
      id: 'preview-test-password',
      type: 'text',
      tagName: 'input',
      attributes: { type: 'password', name: 'code', 'aria-label': 'Access code' },
    },
    {
      id: 'preview-test-hidden',
      type: 'text',
      tagName: 'input',
      attributes: { type: 'hidden', name: 'method', value: 'hidden-fixture-value' },
    },
    {
      id: 'preview-test-disabled',
      type: 'text',
      tagName: 'input',
      attributes: { name: 'ignored', value: 'disabled-fixture-value', disabled: '' },
    },
    {
      id: 'preview-test-file',
      type: 'text',
      tagName: 'input',
      attributes: { type: 'file', name: 'attachment', 'aria-label': 'Attachment' },
    },
    {
      id: 'preview-test-note',
      type: 'text',
      tagName: 'textarea',
      attributes: { name: 'note', 'aria-label': 'Note' },
    },
    {
      id: 'preview-test-send',
      type: 'button',
      content: 'Send registration',
      attributes: { type: 'submit', name: 'intent', value: 'register' },
    },
    {
      id: 'preview-test-save',
      type: 'button',
      content: 'Save partial entry',
      attributes: {
        type: 'submit',
        name: 'intent',
        value: 'draft',
        formaction: '/preview-test-submit-draft?source=draft',
        formmethod: 'get',
        formnovalidate: '',
      },
    },
  ],
}

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 桌面鍵盤' : 'SDK 320 px 觸控', () => {
    test.use({ hasTouch: !studio, viewport: { width: studio ? 1360 : 320, height: 800 } })

    test('可補入通過驗證的範例文字，接著處理需要手動填寫的欄位', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const requests: string[] = []
      await page.route('**/preview-test-submit*', (route) => {
        requests.push(route.request().url())
        return route.abort()
      })
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
      const original = await page.evaluate((fixture) => {
        const { engine } = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
        const field = (
          id: string,
          name: string,
          attributes: Record<string, string> = {},
        ): ComponentNode => ({
          id,
          type: 'text',
          tagName: 'input',
          attributes: { name: id, 'aria-label': name, required: '', ...attributes },
        })
        const registration = {
          ...fixture,
          children: [
            ...fixture.children!.filter(
              (node) =>
                node.tagName !== 'input' ||
                ['preview-test-email', 'preview-test-file'].includes(node.id),
            ),
            { ...field('sample-message', 'Message'), tagName: 'textarea' },
            field('sample-code', 'Reference code', { pattern: '[A-Z]{2}[0-9]{4}' }),
            field('sample-password', 'Password', { type: 'password' }),
            field('sample-checkbox', 'Consent', { type: 'checkbox' }),
          ],
        }
        engine.update(engine.getTree().id, {
          children: [
            registration,
            field('sample-associated', 'Additional name', { form: 'test-registration' }),
            {
              id: 'sample-other-form',
              type: 'section',
              tagName: 'form',
              children: [field('sample-unrelated', 'Other name')],
            },
          ],
        })
        return engine.toJSON()
      }, form)
      const text = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      await act(page.getByRole('button', { name: text('預覽', 'Preview'), exact: true }))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const registration = canvas.locator('form[data-sigil-id="preview-test-form"]')
      const send = registration.getByRole('button', { name: 'Send registration', exact: true })
      const email = registration.getByRole('textbox', { name: 'Email', exact: true })
      const note = registration.getByRole('textbox', { name: 'Note', exact: true })
      const message = registration.getByRole('textbox', { name: 'Message', exact: true })
      const password = registration.locator('input[type=password]')
      const file = registration.locator('input[type=file]')
      const reference = registration.getByRole('textbox', { name: 'Reference code', exact: true })
      const consent = registration.getByRole('checkbox', { name: 'Consent', exact: true })
      const session = registration.getByRole('combobox', { name: 'Session', exact: true })
      const associated = canvas.getByRole('textbox', { name: 'Additional name', exact: true })
      const reviewName = text('查看問題欄位', 'Review fields')
      const review = page.getByRole('button', { name: reviewName, exact: true })
      const issues = page.getByRole('dialog', { name: reviewName, exact: true })
      const fill = issues.getByRole('button', {
        name: text('填入範例文字', 'Fill sample text'),
        exact: true,
      })
      const close = issues.getByRole('button', { name: text('關閉', 'Close'), exact: true })
      await file.setInputFiles({
        name: 'trial-note.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('plain sample note'),
      })
      await note.focus()
      await expect(note).toBeFocused()
      await note.fill('Keep this draft note')
      await expect(note).toHaveValue('Keep this draft note')
      await act(send)
      await act(review)
      await expect(issues.getByRole('listitem')).toHaveCount(7)
      await expect(fill).toBeInViewport({ ratio: 1 })
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('form-sample-text-320.png') })
      await act(fill)
      await expect(issues.getByRole('listitem')).toHaveCount(4)
      await expect(issues.getByRole('status')).toHaveText(
        text('已填入 3 個範例值。', 'Filled 3 sample values.'),
      )
      await expect(fill).toBeHidden()
      await expect(issues.getByRole('button', { name: 'Session', exact: true })).toBeFocused()
      await act(close)
      await expect(email).toHaveValue('attendee@example.test')
      await expect(note).toHaveValue('Keep this draft note')
      await expect(file).toHaveValue(/trial-note\.txt$/)
      await expect(message).toHaveValue(text('測試範例', 'Sample entry'))
      await expect(associated).toHaveValue(text('測試範例', 'Sample entry'))
      await expect(canvas.getByRole('textbox', { name: 'Other name', exact: true })).toHaveValue('')
      await expect(password).toHaveValue('')
      await expect(reference).toHaveValue('')
      await expect(consent).not.toBeChecked()
      await expect(session).toHaveValue('')

      await reference.fill('AB1234')
      await password.fill('preview-only')
      await consent.check()
      await session.selectOption('am-session')
      await email.fill('')
      await act(send)
      await act(review)
      await expect(issues.getByRole('listitem')).toHaveCount(1)
      await act(fill)
      await expect(issues).toBeHidden()
      await expect(email).toBeFocused()
      await expect(email).toHaveValue('attendee@example.test')
      await act(send)
      const submitted = page.getByRole('dialog', {
        name: text('表單測試結果', 'Form test results'),
      })
      await expect(submitted).toContainText('attendee@example.test')
      await expect(submitted).not.toContainText('preview-only')
      expect(requests).toEqual([])
      expect(
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
          return engine.toJSON()
        }),
      ).toEqual(original)
      expect(errors).toEqual([])
    })

    test('從問題與提交結果恢復表單預設值，保留其他表單及文件', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const requests: string[] = []
      await page.route('**/preview-test-submit*', (route) => {
        requests.push(route.request().url())
        return route.abort()
      })
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
      const original = await page.evaluate((fixture) => {
        const { engine } = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
        const registration: ComponentNode = {
          ...fixture,
          children: fixture.children!.map((node) =>
            node.id === 'preview-test-note'
              ? {
                  ...node,
                  content: 'Bring a pen',
                  attributes: { ...node.attributes, name: 'reset' },
                }
              : node,
          ),
        }
        engine.update(engine.getTree().id, {
          children: [
            registration,
            {
              id: 'reset-associated',
              type: 'text',
              tagName: 'input',
              attributes: { form: 'test-registration', name: 'location', value: 'Main hall' },
            },
            {
              id: 'reset-other-form',
              type: 'section',
              tagName: 'form',
              children: [
                {
                  id: 'reset-unrelated',
                  type: 'text',
                  tagName: 'input',
                  attributes: { value: 'Original' },
                },
              ],
            },
          ],
        })
        return engine.toJSON()
      }, form)
      const text = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const button = (scope: typeof page | Locator, name: string) =>
        scope.getByRole('button', { name, exact: true })
      await act(button(page, text('預覽', 'Preview')))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const registration = canvas.locator('[data-sigil-id="preview-test-form"]')
      const send = button(registration, 'Send registration')
      const email = registration.getByRole('textbox', { name: 'Email', exact: true })
      const note = registration.getByRole('textbox', { name: 'Note', exact: true })
      const session = registration.getByRole('combobox', { name: 'Session', exact: true })
      const file = registration.locator('input[type="file"]')
      const associated = canvas.locator('[data-sigil-id="reset-associated"]')
      const unrelated = canvas.locator('[data-sigil-id="reset-unrelated"]')
      const resetName = text('恢復表單預設值', 'Reset to defaults')
      const reviewName = text('查看問題欄位', 'Review fields')
      const issues = page.getByRole('dialog', { name: reviewName, exact: true })
      const report = page.getByRole('dialog', { name: text('表單測試結果', 'Form test results') })
      const fillTrial = async (address: string) => {
        await email.fill(address)
        await note.fill('Temporary note')
        await session.selectOption('am-session')
        await associated.fill('Annex')
        await file.setInputFiles({
          name: 'trial.txt',
          mimeType: 'text/plain',
          buffer: Buffer.from('trial'),
        })
      }
      const expectDefaults = async () => {
        await expect(email).toBeFocused()
        await expect(email).toHaveValue('')
        await expect(note).toHaveValue('Bring a pen')
        await expect(session).toHaveValue('')
        await expect(file).toHaveValue('')
        await expect(associated).toHaveValue('Main hall')
        await expect(unrelated).toHaveValue('Edited separately')
      }
      await unrelated.fill('Edited separately')
      await fillTrial('missing-at-sign')
      await act(send)
      await act(button(page, reviewName))
      const resetIssues = button(issues, resetName)
      await registration.evaluate((element) => {
        element.addEventListener('reset', (event) => event.preventDefault(), { once: true })
      })
      await act(resetIssues)
      await expect(issues.getByRole('status')).toHaveText(
        text('無法恢復表單預設值。', 'Could not restore the form defaults.'),
      )
      await expect(email).toHaveValue('missing-at-sign')
      await act(resetIssues)
      await expect(issues).toBeHidden()
      await expect(button(page, reviewName)).toBeHidden()
      await expectDefaults()

      await fillTrial('visitor@example.test')
      await act(send)
      const resetReport = button(report, resetName)
      await expect(resetReport).toBeInViewport({ ratio: 1 })
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('reset-form-320.png'),
          animations: 'disabled',
        })
      await act(resetReport)
      await expect(report).toBeHidden()
      await expectDefaults()

      expect(
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil.engine.toJSON(),
        ),
      ).toEqual(original)
      expect(requests).toEqual([])
      expect(errors).toEqual([])
    })

    test('辨識未提交欄位的原因並返回畫布修正', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const requests: string[] = []
      await page.route('**/preview-test-submit', (route) => {
        requests.push(route.request().url())
        return route.abort()
      })
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
      const original = await page.evaluate((fixture) => {
        const { engine } = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
        const input = (
          id: string,
          label: string,
          attributes: Record<string, string>,
        ): ComponentNode => ({
          id,
          type: 'text',
          tagName: 'input',
          attributes: { 'aria-label': label, ...attributes },
        })
        engine.update(engine.getTree().id, {
          children: [
            {
              ...fixture,
              children: [
                input('test-contact', 'Contact', { name: 'contact', value: 'reader@example.test' }),
                input('test-news', 'Newsletter', {
                  type: 'checkbox',
                  name: 'contact',
                  value: 'private-unchecked',
                }),
                input('test-name', 'Missing field name', { value: 'private-unnamed' }),
                {
                  id: 'test-disabled-group',
                  type: 'section',
                  tagName: 'fieldset',
                  attributes: { disabled: '' },
                  children: [
                    {
                      id: 'test-disabled-legend',
                      type: 'text',
                      tagName: 'legend',
                      children: [
                        input('test-legend-value', 'Legend value', {
                          name: 'legend',
                          value: 'submitted-legend',
                        }),
                      ],
                    },
                    input('test-count', 'Disabled count', {
                      name: 'count',
                      value: 'private-disabled',
                    }),
                  ],
                },
                {
                  id: 'test-session-group',
                  type: 'section',
                  tagName: 'fieldset',
                  children: [
                    {
                      id: 'test-session-legend',
                      type: 'text',
                      tagName: 'legend',
                      content: 'Preferred session',
                    },
                    input('test-radio-morning', 'Morning', {
                      name: 'session',
                      type: 'radio',
                      value: 'am',
                    }),
                    input('test-radio-afternoon', 'Afternoon', {
                      name: 'session',
                      type: 'radio',
                      value: 'pm',
                    }),
                  ],
                },
                {
                  id: 'test-location',
                  type: 'select',
                  tagName: 'select',
                  attributes: { name: 'location', 'aria-label': 'Location', multiple: '' },
                  children: [
                    {
                      id: 'test-locations-unavailable',
                      type: 'section',
                      tagName: 'optgroup',
                      attributes: { disabled: '', label: 'Unavailable' },
                      children: [
                        {
                          id: 'test-location-disabled',
                          type: 'text',
                          tagName: 'option',
                          content: 'Office',
                          attributes: { selected: '', value: 'private-location' },
                        },
                      ],
                    },
                    {
                      id: 'test-location-remote',
                      type: 'text',
                      tagName: 'option',
                      content: 'Remote',
                      attributes: { value: 'remote' },
                    },
                  ],
                },
                fixture.children!.find(({ id }) => id === 'preview-test-send')!,
              ],
            },
            input('test-associated', 'Associated field', { form: 'test-registration' }),
            {
              id: 'test-other-form',
              type: 'section',
              tagName: 'form',
              children: [input('test-unrelated', 'Other form field', {})],
            },
          ],
        })
        return engine.toJSON()
      }, form)

      const t = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      await act(page.getByRole('button', { name: t('預覽', 'Preview'), exact: true }))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const send = canvas.getByRole('button', { name: 'Send registration' })
      const report = page.getByRole('dialog', { name: t('表單測試結果', 'Form test results') })
      await act(send)
      await expect(report).toContainText('reader@example.test')
      await expect(report).toContainText('submitted-legend')
      const inspectName = t('查看「contact」的欄位', 'Inspect fields for contact')
      await act(report.getByRole('button', { name: inspectName, exact: true }))
      const lookup = page.getByRole('dialog', { name: inspectName, exact: true })
      await expect(lookup.getByRole('listitem')).toHaveCount(1)
      await expect(lookup.getByRole('button', { name: 'Contact', exact: true })).toBeVisible()
      await act(lookup.getByRole('button', { name: t('返回提交結果', 'Back to results') }))

      const omissions = report.locator('.sigil-preview-form-omissions')
      const summary = omissions.locator('summary')
      await expect(summary).toHaveText(t('未提交的欄位 · 6', 'Omitted fields · 6'))
      await act(summary)
      const reasons = [
        ['Newsletter', t('此核取方塊未勾選。', 'This checkbox is unchecked.')],
        ['Missing field name', t('缺少提交名稱。', 'This field has no submission name.')],
        ['Disabled count', t('此欄位已停用。', 'This field is disabled.')],
        [
          'Preferred session',
          t('此單選題未選擇答案。', 'No answer was selected for this radio group.'),
        ],
        ['Location', t('沒有選到可提交的選項。', 'No eligible option was selected.')],
        ['Associated field', t('缺少提交名稱。', 'This field has no submission name.')],
      ] as const
      for (const [label, reason] of reasons) {
        await expect(omissions.getByRole('listitem').filter({ hasText: label })).toContainText(
          reason,
        )
      }
      await expect(omissions.getByRole('listitem')).toHaveCount(6)
      await expect(report).not.toContainText(/private-|Other form field/)
      await expect(
        omissions.getByRole('button', { name: 'Disabled count', exact: true }),
      ).toHaveCount(0)
      const newsletter = omissions.getByRole('button', { name: 'Newsletter', exact: true })
      if (!studio && info.project.name === 'chromium') {
        await summary.scrollIntoViewIfNeeded()
        expect(await report.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        await page.screenshot({
          path: info.outputPath('form-omissions-320.png'),
          animations: 'disabled',
        })
      }
      await act(newsletter)
      await expect(report).toBeHidden()
      const checkbox = canvas.getByRole('checkbox', { name: 'Newsletter', exact: true })
      await expect(checkbox).toBeFocused()
      await checkbox.check()
      await act(send)
      await expect(report).toContainText('private-unchecked')
      await expect(summary).toHaveText(t('未提交的欄位 · 5', 'Omitted fields · 5'))
      expect(requests).toEqual([])
      expect(
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
          return engine.toJSON()
        }),
      ).toEqual(original)
      await act(summary)
      await act(
        omissions.getByRole('button', {
          name: t('編輯「Missing field name」的設定', 'Edit settings for Missing field name'),
        }),
      )
      const settings = page.getByRole('dialog', { name: t('文字欄位設定', 'Text field settings') })
      await expect(
        settings.getByRole('textbox', { name: t('提交名稱', 'Submission name') }),
      ).toHaveValue('')
      expect(errors).toEqual([])
    })

    test('從提交結果定位同名欄位並修改指定欄位的提交名稱', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const requests: string[] = []
      await page.route('**/preview-test-submit', (route) => {
        requests.push(route.request().url())
        return route.abort()
      })
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
      await page.evaluate(
        (fixture) => {
          const { engine } = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children: fixture })
        },
        [
          {
            ...form,
            children: [
              {
                id: 'submission-optional-details',
                type: 'section',
                tagName: 'details',
                children: [
                  {
                    id: 'submission-optional-summary',
                    type: 'text',
                    tagName: 'summary',
                    content: 'Additional notes',
                  },
                  {
                    id: 'submission-internal-note',
                    type: 'text',
                    tagName: 'input',
                    attributes: { name: 'note', 'aria-label': 'Message', value: 'Hello' },
                  },
                ],
              },
              ...form.children!.filter(({ id }) =>
                ['preview-test-hidden', 'preview-test-send'].includes(id),
              ),
            ],
          },
          {
            id: 'submission-external-note',
            type: 'text',
            tagName: 'input',
            locked: true,
            attributes: {
              name: 'note',
              'aria-label': 'Staff note',
              form: 'test-registration',
              value: 'Internal',
            },
          },
        ] satisfies ComponentNode[],
      )

      const t = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      await act(page.getByRole('button', { name: t('預覽', 'Preview'), exact: true }))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const send = canvas.getByRole('button', { name: 'Send registration' })
      const result = page.getByRole('dialog', { name: t('表單測試結果', 'Form test results') })
      const inspectName = t('查看「note」的欄位', 'Inspect fields for note')
      const inspect = result.getByRole('button', { name: inspectName })
      const lookup = page.getByRole('dialog', { name: inspectName })
      const message = canvas.getByRole('textbox', { name: 'Message' })
      const editorName = t('編輯「Message」的設定', 'Edit settings for Message')
      await expect(message).toBeHidden()
      await act(send)
      await act(result.getByRole('button', { name: t('設為比較基準', 'Set comparison baseline') }))
      await expect(
        result.getByText(
          t('已記下這份表單的提交基準。', 'Comparison baseline saved for this form.'),
        ),
      ).toBeVisible()
      await expect(inspect).toHaveCount(1)
      await expect(
        result.getByRole('button', {
          name: t('查看「method」的欄位', 'Inspect fields for method'),
        }),
      ).toHaveCount(0)
      await expect(result).not.toContainText('hidden-fixture-value')
      await act(inspect)
      await expect(lookup.getByRole('heading')).toBeFocused()
      await expect(lookup.getByRole('listitem')).toHaveCount(2)
      await expect(lookup.getByRole('button', { name: 'Staff note', exact: true })).toBeVisible()
      await expect(
        lookup.getByRole('button', {
          name: t('編輯「Staff note」的設定', 'Edit settings for Staff note'),
        }),
      ).toHaveCount(0)
      if (!studio && info.project.name === 'chromium') {
        expect(await lookup.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        await page.screenshot({
          path: info.outputPath('inspect-form-result-320.png'),
          animations: 'disabled',
        })
      }
      await page.keyboard.press('Escape')
      await expect(inspect).toBeFocused()
      await act(inspect)
      await act(lookup.getByRole('button', { name: 'Message', exact: true }))
      await expect(lookup).toBeHidden()
      await expect(message).toBeFocused()
      await message.fill('Preserve this draft')
      await act(send)
      await act(inspect)
      await act(lookup.getByRole('button', { name: editorName }))

      const editor = page.getByRole('dialog', { name: t('文字欄位設定', 'Text field settings') })
      const inputType = editor.getByRole('combobox', { name: t('輸入類型', 'Input type') })
      const submissionName = editor.getByRole('textbox', { name: t('提交名稱', 'Submission name') })
      await expect(inputType).toBeFocused()
      if (studio) await inputType.press('Tab')
      else await submissionName.tap()
      await expect(submissionName).toBeFocused()
      await submissionName.fill('message')
      await act(editor.getByRole('button', { name: t('套用欄位設定', 'Apply settings') }))
      await act(
        page.getByRole('button', { name: t('返回表單測試', 'Resume form test'), exact: true }),
      )
      await expect(message).toBeFocused()
      await expect(message).toHaveValue('Preserve this draft')
      await act(send)
      await expect(
        result.getByRole('button', {
          name: t('查看「message」的欄位', 'Inspect fields for message'),
        }),
      ).toBeVisible()
      await expect(result.locator('dt')).toHaveText(['message', 'method', 'intent', 'note'])
      await expect(result.locator('dd')).toHaveText([
        'Preserve this draft',
        t('已隱藏', 'Hidden value'),
        'register',
        'Internal',
      ])
      const compare = t('比較兩次提交', 'Compare submissions')
      await act(result.locator('summary').filter({ hasText: compare }))
      const differences = result.getByRole('table', { name: compare, exact: true })
      const field = (name: string) =>
        differences.getByRole('row').filter({
          has: page.getByRole('rowheader', {
            name: `${t('欄位', 'Field')} · ${name}`,
            exact: true,
          }),
        })
      await expect(field('note').getByRole('cell')).toHaveText(['2', '1'])
      await expect(field('message').getByRole('cell')).toHaveText(['0', '1'])
      await expect(differences).not.toContainText(
        /Preserve this draft|Internal|hidden-fixture-value/,
      )
      await act(result.getByRole('button', { name: t('清除基準', 'Clear baseline') }))
      await expect(differences).toBeHidden()
      await expect(
        result.getByRole('button', { name: t('設為比較基準', 'Set comparison baseline') }),
      ).toBeFocused()
      expect(requests).toEqual([])
      expect(errors).toEqual([])
    })

    test('從表單問題開啟欄位設定並返回同一份試填', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const requests: string[] = []
      await page.route('**/preview-test-submit', async (route) => {
        requests.push(route.request().url())
        await route.fulfill({ body: 'unexpected form request' })
      })
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
      await page.evaluate(
        (fixture) => {
          const { engine } = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children: [fixture] })
        },
        {
          ...form,
          children: [
            {
              id: 'settings-seats',
              type: 'input',
              tagName: 'input',
              attributes: {
                type: 'number',
                name: 'seats',
                min: '6',
                'aria-label': 'Seats',
                required: '',
              },
            },
            {
              id: 'settings-agreement',
              type: 'input',
              tagName: 'input',
              locked: true,
              attributes: {
                type: 'checkbox',
                name: 'agreement',
                'aria-label': 'Agreement',
                required: '',
              },
            },
            ...form.children!.filter(({ id }) =>
              ['preview-test-slot', 'preview-test-note', 'preview-test-send'].includes(id),
            ),
          ],
        } satisfies ComponentNode,
      )

      const text = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const control = (name: string) => page.getByRole('button', { name, exact: true })
      await act(control(text('預覽', 'Preview')))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const registration = canvas.locator('#test-registration')
      const seats = registration.getByRole('spinbutton', { name: 'Seats' })
      const expanded = registration.getByRole('textbox', { name: 'Note' })
      const submit = registration.getByRole('button', { name: 'Send registration' })
      const width = () => registration.evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
      const originalWidth = await width()
      await seats.fill('3')
      await expanded.fill('Keep this note')
      await act(submit)

      const reviewName = text('查看問題欄位', 'Review fields')
      const review = page.getByRole('dialog', { name: reviewName })
      const resume = control(text('返回表單測試', 'Resume form test'))
      const editSettings = (field: string) =>
        review.getByRole('button', {
          name: text(`編輯「${field}」的設定`, `Edit settings for ${field}`),
          exact: true,
        })
      await act(control(reviewName))
      await expect(review.getByRole('listitem')).toHaveCount(3)
      await expect(editSettings('Agreement')).toHaveCount(0)
      await expect(editSettings('Seats')).toBeInViewport({ ratio: 1 })
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('edit-form-settings-320.png') })
      await act(editSettings('Seats'))
      const number = page.getByRole('dialog', {
        name: text('數字欄位設定', 'Number field settings'),
      })
      const minimum = number.getByRole('spinbutton', { name: text('最小值', 'Minimum') })
      await expect(review).toBeHidden()
      await expect(minimum).toHaveValue('6')
      await minimum.fill('2')
      await act(number.getByRole('button', { name: text('套用欄位設定', 'Apply settings') }))
      await act(resume)
      await expect(seats).toBeFocused()
      await expect(seats).toHaveValue('3')
      await expect(expanded).toHaveValue('Keep this note')
      await expect.poll(width).toBe(originalWidth)

      await act(control(reviewName))
      await expect(review.getByRole('listitem')).toHaveCount(2)
      await expect(editSettings('Seats')).toHaveCount(0)
      await act(editSettings('Session'))
      const dropdown = page.getByRole('dialog', {
        name: text('編輯下拉選項', 'Edit dropdown options'),
      })
      await act(
        dropdown.getByRole('button', { name: text('欄位設定', 'Field settings'), exact: true }),
      )
      await dropdown.getByRole('checkbox', { name: text('必填欄位', 'Required field') }).uncheck()
      await act(dropdown.getByRole('button', { name: text('套用變更', 'Apply changes') }))
      await act(resume)
      await expect(registration.getByRole('combobox', { name: 'Session' })).toBeFocused()
      await expect(
        page.getByText(text('有 1 個欄位未通過驗證。', '1 field needs attention.'), {
          exact: true,
        }),
      ).toBeVisible()
      await registration.getByRole('checkbox', { name: 'Agreement' }).check()
      await act(submit)
      const results = page.getByRole('dialog', { name: text('表單測試結果', 'Form test results') })
      await expect(results.getByText('3', { exact: true })).toBeVisible()
      await expect(results.getByText('Keep this note')).toBeVisible()
      expect(requests).toEqual([])
      expect(errors).toEqual([])
    })

    test('畫布預覽驗證原生表單並在本機顯示提交值', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const requests: string[] = []
      await page.route('**/preview-test-submit*', async (route) => {
        requests.push(route.request().url())
        await route.fulfill({ body: 'unexpected form request' })
      })
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
      const original = await page.evaluate((fixture) => {
        const { engine } = (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil
        engine.insert(engine.getTree().id, fixture)
        engine.insert(engine.getTree().id, {
          id: 'preview-external-control',
          type: 'text',
          tagName: 'input',
          attributes: {
            type: 'hidden',
            name: 'outside-form',
            form: 'test-registration',
            value: 'associated-secret-fixture-value',
          },
        })
        engine.insert(engine.getTree().id, {
          id: 'preview-external-submit',
          type: 'button',
          content: 'Send a copy',
          attributes: {
            type: 'submit',
            form: 'test-registration',
            name: 'intent',
            value: 'copy',
            formaction: '/preview-test-submit-copy',
            formenctype: 'multipart/form-data',
          },
        })
        return engine.toJSON()
      }, form)
      const text = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      await act(page.getByRole('button', { name: text('預覽', 'Preview'), exact: true }))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const registration = canvas.locator('form[data-sigil-id="preview-test-form"]')
      await registration.evaluate((el) => {
        for (const type of ['submit', 'formdata']) {
          el.addEventListener(type, () => el.setAttribute(`data-${type}-handler`, 'called'))
        }
      })
      const send = registration.getByRole('button', { name: 'Send registration' })
      const draft = registration.getByRole('button', { name: 'Save partial entry' })
      const email = registration.getByRole('textbox', { name: 'Email' })
      const session = registration.getByRole('combobox', { name: 'Session' })
      const report = page.getByRole('dialog', { name: text('表單測試結果', 'Form test results') })
      const submitterReview = report.locator('.sigil-preview-form-submitters')
      const submitterSummary = submitterReview.getByText(
        text('比較送出按鈕', 'Compare submit buttons'),
        { exact: true },
      )
      const openSubmitterReview = async () => {
        if ((await submitterReview.getAttribute('open')) === null) await act(submitterSummary)
      }
      const submitterCard = (name: string) =>
        submitterReview.getByRole('listitem').filter({
          has: page.getByRole('heading', { name, exact: true }),
        })
      const testAlternate = async (name: string) => {
        await openSubmitterReview()
        await act(
          submitterCard(name).getByRole('button', {
            name: text(`以「${name}」試填`, `Test ${name}`),
            exact: true,
          }),
        )
      }
      const deliverySummary = report
        .locator('summary')
        .filter({ hasText: text('提交明細', 'Submission details') })
      const delivery = report.getByRole('table', { name: text('提交明細', 'Submission details') })
      const routeRow = (zh: string, en: string) =>
        delivery.getByRole('row').filter({
          has: page.getByRole('rowheader', { name: text(zh, en), exact: true }),
        })
      const reviewName = text('查看問題欄位', 'Review fields')
      const review = page.getByRole('button', { name: reviewName, exact: true })
      const issues = page.getByRole('dialog', { name: reviewName })
      const firstField = page.getByRole('button', {
        name: text('前往第一個欄位', 'Go to first field'),
      })
      const invalid = page.getByText(text('有 2 個欄位未通過驗證。', '2 fields need attention.'), {
        exact: true,
      })
      await act(send)
      await expect(invalid).toBeVisible()
      await act(review)
      await expect(issues.getByRole('listitem')).toHaveCount(2)
      await expect(issues.getByRole('button', { name: /^Email/ })).toContainText(
        text('請填寫此欄位。', 'Fill in this field.'),
      )
      await page.keyboard.press('Escape')
      await expect(review).toBeFocused()
      await act(firstField)
      await expect(email).toBeFocused()
      await expect(report).toBeHidden()
      expect(requests).toEqual([])

      await email.fill('private-invalid-email')
      await expect(invalid).toBeVisible()
      await act(review)
      await expect(issues.getByRole('button', { name: /^Email/ })).toContainText(
        text('請輸入有效的電子郵件地址。', 'Enter a valid email address.'),
      )
      await expect(issues).not.toContainText('private-invalid-email')
      if (!studio && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('form-validation-review-320.png') })
      }
      await page.keyboard.press('Escape')
      await email.fill('ada@example.test')
      await expect(invalid).toBeHidden()
      await expect(
        page.getByText(text('有 1 個欄位未通過驗證。', '1 field needs attention.'), {
          exact: true,
        }),
      ).toBeVisible()
      await act(review)
      await expect(issues.getByRole('listitem')).toHaveCount(1)
      const jump = issues.getByRole('button', { name: /^Session/ })
      await expect(jump).toContainText(text('請選擇一個選項。', 'Choose an option.'))
      await act(jump)
      await expect(issues).toBeHidden()
      await expect(session).toBeFocused()

      await act(send)
      await act(review)
      const issueSubmitters = issues.locator('.sigil-preview-form-submitters')
      await act(issueSubmitters.getByText(text('比較送出按鈕', 'Compare submit buttons')))
      await expect(issueSubmitters.getByText(text('略過驗證', 'Skip validation'))).toBeVisible()
      await act(
        issueSubmitters.getByRole('button', {
          name: text('以「Save partial entry」試填', 'Test Save partial entry'),
          exact: true,
        }),
      )
      await expect(report).toBeVisible()
      await expect(submitterSummary).toBeFocused()
      await expect(
        report
          .locator('dt')
          .filter({ hasText: /^intent$/ })
          .locator('+ dd'),
      ).toHaveText('draft')
      await expect(delivery).toBeHidden()
      await expect(deliverySummary).toContainText('GET')
      await act(deliverySummary)
      await expect(routeRow('送出按鈕', 'Submit button')).toContainText('Save partial entry')
      await expect(routeRow('提交方式', 'Method')).toContainText(
        text('按鈕覆寫', 'Button override'),
      )
      const draftUrl = routeRow('設定的提交網址', 'Configured URL')
      await expect(draftUrl.locator('bdi')).toHaveText('/preview-test-submit-draft?source=draft')
      await expect(draftUrl).toContainText(text('按鈕覆寫', 'Button override'))
      await expect(routeRow('提交編碼', 'Encoding')).toHaveCount(0)
      const draftValidation = routeRow('欄位驗證', 'Validation')
      await expect(draftValidation).toContainText(text('略過驗證', 'Skip validation'))
      await expect(draftValidation).toContainText(text('按鈕覆寫', 'Button override'))
      await expect(delivery).not.toContainText('ada@example.test')
      if (!studio && info.project.name === 'chromium') {
        const body = report.locator('.sigil-preview-form-report-body')
        const back = report.getByRole('button', { name: 'Return to form', exact: true })
        expect(await body.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        await expect(back).toBeInViewport({ ratio: 1 })
        await body.evaluate((el) => {
          el.scrollTop = el.scrollHeight
        })
        await expect(back).toBeInViewport({ ratio: 1 })
        await body.evaluate((el) => {
          el.scrollTop = 0
        })
        await page.screenshot({
          path: info.outputPath('form-delivery-details-320.png'),
          animations: 'disabled',
        })
      }
      await openSubmitterReview()
      await expect(submitterReview.getByRole('heading')).toHaveText([
        'Save partial entry',
        'Send registration',
        'Send a copy',
      ])
      await expect(submitterCard('Save partial entry')).toContainText(
        text('略過驗證', 'Skip validation'),
      )
      await expect(submitterCard('Send registration')).toContainText(
        text('會因 1 個欄位未通過驗證而停止。', 'Blocked by 1 invalid field.'),
      )
      await expect(submitterCard('Send a copy')).toContainText('/preview-test-submit-copy')
      await expect(submitterReview).not.toContainText('ada@example.test')
      await testAlternate('Send registration')
      await expect(report).toBeHidden()
      await expect(issues.getByRole('listitem')).toHaveCount(1)
      await expect(issues.getByRole('button', { name: 'Session', exact: true })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(review).toBeFocused()
      await expect(email).toHaveValue('ada@example.test')
      await act(draft)
      await act(deliverySummary)
      await act(
        report.getByRole('button', {
          name: text('設為比較基準', 'Set comparison baseline'),
        }),
      )
      await act(
        report.getByRole('button', {
          name: text('開啟按鈕設定', 'Open button settings'),
          exact: true,
        }),
      )
      const buttonSettings = page.getByRole('dialog', {
        name: text('送出按鈕設定', 'Submit button settings'),
        exact: true,
      })
      await expect(report).toBeHidden()
      await expect(
        buttonSettings.getByRole('combobox', { name: text('提交方式', 'Submission method') }),
      ).toHaveValue('get')
      await act(buttonSettings.getByRole('button', { name: text('取消', 'Cancel'), exact: true }))
      await act(
        page.getByRole('button', { name: text('返回表單測試', 'Resume form test'), exact: true }),
      )
      await expect(draft).toBeFocused()

      await session.selectOption('am-session')
      await registration.getByRole('listbox', { name: 'Topics' }).selectOption(['Design', 'Web'])
      await registration.locator('input[type="password"]').fill('password-fixture-value')
      await registration.locator('input[type="file"]').setInputFiles({
        name: 'notes.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('file-fixture-content'),
      })
      await act(draft)
      await openSubmitterReview()
      await expect(submitterCard('Save partial entry')).toContainText(
        text('省略所選附件內容。', 'Omits selected file contents.'),
      )
      await expect(submitterCard('Send a copy')).toContainText(
        text('包含所選附件內容。', 'Includes selected file contents.'),
      )
      await expect(submitterCard('Send registration')).toContainText(
        text('目前欄位值可通過驗證。', 'Current field values pass validation.'),
      )
      if (!studio && info.project.name === 'chromium') {
        const body = report.locator('.sigil-preview-form-report-body')
        expect(await body.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        await submitterCard('Send a copy').scrollIntoViewIfNeeded()
        await page.screenshot({ path: info.outputPath('form-compare-submitters-320.png') })
      }
      await testAlternate('Send a copy')
      await expect(submitterSummary).toBeFocused()
      await expect(submitterCard('Send a copy')).toContainText(text('本次測試', 'Current test'))
      await expect(
        report
          .locator('dt')
          .filter({ hasText: /^intent$/ })
          .locator('+ dd'),
      ).toHaveText('copy')
      await testAlternate('Send registration')
      await expect(report).toBeVisible()
      await expect(delivery).toBeHidden()
      await expect(deliverySummary).toContainText('POST')
      await act(deliverySummary)
      await expect(routeRow('送出按鈕', 'Submit button')).toContainText('Send registration')
      await expect(routeRow('設定的提交網址', 'Configured URL').locator('bdi')).toHaveText(
        '/preview-test-submit',
      )
      await expect(routeRow('設定的提交網址', 'Configured URL')).toContainText(
        text('表單設定', 'Form setting'),
      )
      await expect(routeRow('提交編碼', 'Encoding')).toContainText(
        'application/x-www-form-urlencoded',
      )
      await expect(routeRow('欄位驗證', 'Validation')).toContainText(
        text('驗證欄位', 'Validate fields'),
      )
      await expect(report.locator('dt')).toHaveText([
        'email',
        'slot',
        'topics',
        'topics',
        'code',
        'method',
        'attachment',
        'note',
        'intent',
        'outside-form',
      ])
      const hidden = text('已隱藏', 'Hidden value')
      await expect(report.locator('dd')).toHaveText([
        'ada@example.test',
        'am-session',
        'Design',
        'Web',
        hidden,
        hidden,
        text('檔案「notes.txt」', 'File “notes.txt”'),
        text('空白值', 'Empty value'),
        'register',
        hidden,
      ])
      await expect(report).not.toContainText(
        /password-fixture-value|hidden-fixture-value|associated-secret-fixture-value|file-fixture-content/,
      )
      const comparisonName = text('比較兩次提交', 'Compare submissions')
      await act(report.locator('summary').filter({ hasText: comparisonName }))
      const comparison = report.getByRole('table', { name: comparisonName })
      const comparisonRow = (name: string) =>
        comparison
          .getByRole('row')
          .filter({
            has: page.getByRole('rowheader', { name, exact: true }),
          })
          .getByRole('cell')
      await expect(comparisonRow(text('提交方式', 'Method'))).toHaveText(['GET', 'POST'])
      await expect(comparisonRow(text('提交編碼', 'Encoding'))).toHaveText([
        '—',
        'application/x-www-form-urlencoded',
      ])
      await expect(comparisonRow(text('欄位驗證', 'Validation'))).toHaveText([
        text('略過驗證', 'Skip validation'),
        text('驗證欄位', 'Validate fields'),
      ])
      await expect(comparisonRow(`${text('欄位', 'Field')} · topics`)).toHaveText(['0', '2'])
      await expect(comparison).not.toContainText(
        /ada@example.test|notes\.txt|am-session|test-submit/,
      )
      if (!studio && info.project.name === 'chromium') {
        await comparison.evaluate((table) =>
          table.closest('details')?.scrollIntoView({ block: 'start' }),
        )
        await expect(comparison.getByRole('rowheader', { name: 'Method' })).toBeInViewport({
          ratio: 1,
        })
        await page.screenshot({ path: info.outputPath('form-preview-report-320.png') })
      }
      await act(report.getByRole('button', { name: text('返回表單', 'Return to form') }))
      await expect(report).toBeHidden()
      await expect(send).toBeFocused()
      await expect(session).toHaveValue('am-session')
      await expect(registration).not.toHaveAttribute('data-submit-handler')
      await expect(registration).not.toHaveAttribute('data-formdata-handler')
      expect(requests).toEqual([])
      const current = await page.evaluate(() =>
        (window as unknown as { __sigil: SigilApp | SigilEditor }).__sigil.engine.toJSON(),
      )
      expect(current).toEqual(original)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
        studio ? 1360 : 320,
      )

      await email.fill('missing-at-sign')
      await act(draft)
      await act(
        report.getByRole('button', {
          name: text('編輯送出按鈕設定', 'Edit submit button settings'),
          exact: true,
        }),
      )
      await buttonSettings
        .getByRole('checkbox', {
          name: text('按此按鈕時略過欄位驗證', 'Skip validation for this button'),
        })
        .uncheck()
      await act(
        buttonSettings.getByRole('button', {
          name: text('套用按鈕設定', 'Apply button settings'),
          exact: true,
        }),
      )
      await act(
        page.getByRole('button', {
          name: text('重測這次提交', 'Retest this submission'),
          exact: true,
        }),
      )
      await expect(report).toBeHidden()
      await expect(review).toBeVisible()
      await expect(email).toHaveValue('missing-at-sign')
      await expect(session).toHaveValue('am-session')
      await act(review)
      await expect(issues.getByRole('listitem')).toHaveCount(1)
      await act(issues.getByRole('button', { name: /^Email/ }))
      await expect(email).toBeFocused()
      expect(requests).toEqual([])
      expect(errors).toEqual([])
    })
  })
}

test('預覽保留 method=dialog 的原生關閉行為', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.insert(engine.getTree().id, {
      id: 'preview-native-dialog',
      type: 'section',
      tagName: 'dialog',
      children: [
        {
          id: 'preview-close-form',
          type: 'section',
          tagName: 'form',
          attributes: { method: 'dialog' },
          children: [
            {
              id: 'preview-native-close',
              type: 'button',
              content: 'Close native dialog',
              attributes: { type: 'submit', value: 'confirmed' },
            },
          ],
        },
      ],
    })
  })
  await page.getByRole('button', { name: 'Preview', exact: true }).press('Enter')
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const native = canvas.locator('dialog[data-sigil-id="preview-native-dialog"]')
  await native.evaluate((el: HTMLDialogElement) => el.showModal())
  await native.getByRole('button', { name: 'Close native dialog' }).press('Enter')
  await expect(native).toBeHidden()
  await expect(native).toHaveJSProperty('returnValue', 'confirmed')
  await expect(page.getByRole('dialog', { name: 'Form test results' })).toBeHidden()
  expect(errors).toEqual([])
})

test('單選題只列一次，並可跳到收合區域內的選項', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const label = (id: string, text: string): ComponentNode => ({
      id,
      type: 'section',
      tagName: 'label',
      children: [
        {
          id: id + '-input',
          type: 'text',
          tagName: 'input',
          attributes: { name: 'attendance', type: 'radio', value: id, required: '' },
        },
        { id: id + '-text', type: 'text', tagName: 'span', content: text },
      ],
    })
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'review-form',
          type: 'section',
          tagName: 'form',
          attributes: { 'aria-label': 'Attendance form', method: 'dialog' },
          style: { padding: '12px', display: 'grid', gap: '12px' },
          children: [
            {
              id: 'review-label',
              type: 'text',
              tagName: 'label',
              content: 'First name',
              attributes: { for: 'review-name' },
            },
            {
              id: 'review-name',
              type: 'text',
              tagName: 'input',
              attributes: { id: 'review-name', name: 'elements', required: '' },
            },
            {
              id: 'review-details',
              type: 'section',
              tagName: 'details',
              attributes: { open: '' },
              children: [
                { id: 'review-summary', type: 'text', tagName: 'summary', content: 'More details' },
                {
                  id: 'review-fieldset',
                  type: 'section',
                  tagName: 'fieldset',
                  attributes: { 'data-sigil-radio-group': 'v1', name: 'attendance' },
                  children: [
                    { id: 'review-legend', type: 'text', tagName: 'legend', content: 'Attendance' },
                    label('in-person', 'In person'),
                    label('remote', 'Remote'),
                  ],
                },
              ],
            },
            {
              id: 'review-submit',
              type: 'button',
              content: 'Send',
              attributes: { type: 'submit' },
            },
            {
              id: 'review-reset',
              type: 'button',
              content: 'Reset',
              attributes: { type: 'reset' },
            },
          ],
        },
      ],
    })
  })
  await page.getByRole('button', { name: 'Preview', exact: true }).click()
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const send = canvas.getByRole('button', { name: 'Send', exact: true })
  const review = page.getByRole('button', { name: 'Review fields', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Review fields' })
  await send.click()
  await expect(page.getByText('2 fields need attention.', { exact: true })).toBeVisible()
  await canvas.getByText('More details', { exact: true }).click()
  await expect(canvas.locator('details')).not.toHaveAttribute('open')
  await review.click()
  await expect(dialog.getByRole('listitem')).toHaveCount(2)
  await expect(dialog.getByRole('button', { name: /^First name/ })).toBeVisible()
  await dialog.getByRole('button', { name: /^Attendance/ }).click()
  const inPerson = canvas.getByRole('radio', { name: 'In person' })
  await expect(canvas.locator('details')).toHaveAttribute('open')
  await expect(inPerson).toBeFocused()
  await inPerson.press('Space')
  await expect(inPerson).toBeChecked()
  await expect(page.getByText('1 field needs attention.', { exact: true })).toBeVisible()
  await canvas.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(review).toBeHidden()
  await send.click()
  await expect(page.getByText('2 fields need attention.', { exact: true })).toBeVisible()
  await review.click()
  await dialog.getByRole('button', { name: 'Edit settings for Attendance' }).click()
  const settings = page.getByRole('dialog', { name: 'Radio group settings' })
  await expect(settings.getByRole('textbox', { name: 'Question', exact: true })).toHaveValue(
    'Attendance',
  )
  await settings.getByRole('checkbox', { name: 'Required question' }).uncheck()
  await settings.getByRole('button', { name: 'Apply group settings' }).click()
  await page.getByRole('button', { name: 'Resume form test', exact: true }).click()
  await expect(inPerson).toBeFocused()
  await expect(inPerson).not.toHaveAttribute('required')
  await expect(page.getByText('1 field needs attention.', { exact: true })).toBeVisible()
  expect(errors).toEqual([])
})
