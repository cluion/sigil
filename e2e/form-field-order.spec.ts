import { expect, test, type Locator } from '@playwright/test'
import type { SigilApp } from '@cluion/sigil-app'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { blockFileField, blockRadioGroup, blockTextField } from '@cluion/sigil-blocks'
import { prepareDemo } from './demo-fixture'

type Host = { __sigil: SigilApp | SigilEditor }

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 桌面鍵盤' : 'SDK 320 px 觸控', () => {
    test.use({ hasTouch: !studio, viewport: { width: studio ? 1360 : 320, height: 800 } })

    test('排列欄位時保留標籤與單選群組，兩個欄位容器可分別預覽及復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
      const email = blockTextField({ kind: 'email', label: 'Email address', name: 'email' })
      const track = blockRadioGroup({
        label: 'Workshop track',
        name: 'track',
        defaultIndex: 1,
        choices: [
          { label: 'Morning', value: 'am' },
          { label: 'Evening', value: 'pm' },
        ],
      })
      const notes = blockTextField({ kind: 'textarea', label: 'Notes', name: 'notes' })
      const file = blockFileField({ label: 'Attachment' })
      const form: ComponentNode = {
        id: 'field-order-form',
        type: 'section',
        tagName: 'form',
        name: 'Workshop signup',
        attributes: { method: 'dialog', 'aria-label': 'Workshop signup' },
        style: { display: 'grid', gap: '8px', padding: '12px' },
        children: [
          { id: 'field-order-heading', type: 'text', tagName: 'h2', content: 'Registration' },
          email,
          track,
          {
            id: 'field-order-container',
            type: 'section',
            tagName: 'div',
            name: 'Additional details',
            children: [notes, file],
          },
          { id: 'field-order-send', type: 'button', content: 'Send' },
        ],
      }
      const before = await page.evaluate(
        async ({ form, studio }) => {
          const app = (window as unknown as Host).__sigil
          app.engine.update(app.engine.getTree().id, { children: [form] })
          app.engine.select(form.id)
          if (!studio) await app.runCommand('open-component-properties')
          return app.toJSON()
        },
        { form, studio },
      )

      const t = (zh: string, en: string) => (studio ? zh : en)
      const act = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const button = (zh: string, en: string) =>
        page.getByRole('button', { name: t(zh, en), exact: true })
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const live = canvas.getByRole('form', { name: 'Workshop signup' })
      const fieldIds = (parent: Locator) =>
        parent
          .locator(':scope > [data-sigil-id]')
          .evaluateAll((items) => items.map((item) => item.getAttribute('data-sigil-id')))
      const original = form.children!.map(({ id }) => id)
      const containers = page.getByRole('combobox', { name: t('欄位容器', 'Field container') })
      await expect(containers.locator('option')).toHaveCount(2)
      await expect(containers).toHaveValue(form.id)
      const opener = button('排列欄位', 'Reorder form fields')
      await act(opener)
      const editor = page.getByRole('dialog', { name: t('排列欄位', 'Reorder form fields') })
      const list = editor.getByRole('listbox', { name: t('欄位順序', 'Field order') })
      const moveEarlier = editor.getByRole('button', {
        name: t('往前移', 'Move earlier'),
        exact: true,
      })
      await expect(list).toBeFocused()
      await expect(list.getByRole('option', { name: /Registration/ })).toContainText(
        t('固定位置', 'Fixed position'),
      )
      await expect(list.getByRole('option', { name: /Send/ })).toContainText(
        t('固定位置', 'Fixed position'),
      )
      const group = list.getByRole('option', { name: /Workshop track/ })
      if (studio) {
        await list.press('ArrowDown')
        await expect(group).toHaveAttribute('aria-selected', 'true')
        await list.press('Alt+ArrowUp')
      } else {
        await group.tap()
        await act(moveEarlier)
      }
      await expect(moveEarlier).toBeDisabled()
      await expect(list.getByRole('option').nth(1)).toContainText('Workshop track')
      await expect.poll(() => fieldIds(live)).toEqual(original)
      if (!studio && info.project.name === 'chromium') {
        expect(await editor.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        await page.screenshot({
          path: info.outputPath('reorder-form-fields-320.png'),
          animations: 'disabled',
        })
      }
      await act(button('比較排列前後', 'Compare before and after'))
      const comparison = page.locator('dialog.sigil-reorder-preview')
      const earlier = comparison.locator('iframe').nth(0).contentFrame()
      const later = comparison.locator('iframe').nth(1).contentFrame()
      const groupBefore = earlier.getByRole('group', { name: 'Workshop track' })
      const groupAfter = later.getByRole('group', { name: 'Workshop track' })
      await expect(groupBefore.locator('xpath=preceding-sibling::*[1]')).toContainText(
        'Email address',
      )
      await expect(groupAfter.locator('xpath=following-sibling::*[1]')).toContainText(
        'Email address',
      )
      await page.keyboard.press('Escape')
      await expect(comparison).toBeHidden()
      await act(button('套用順序', 'Apply order'))
      await expect(editor).toBeHidden()
      await expect
        .poll(() => fieldIds(live))
        .toEqual([original[0], track.id, email.id, ...original.slice(3)])
      await expect(live.getByRole('radio', { name: 'Evening' })).toBeChecked()

      if (!studio && !(await opener.isVisible())) {
        await page.evaluate(() =>
          (window as unknown as Host).__sigil.runCommand('open-component-properties'),
        )
      }
      await containers.selectOption('field-order-container')
      await act(opener)
      if (studio) {
        await list.press('ArrowDown')
        await list.press('Alt+ArrowUp')
      } else {
        await list.getByRole('option', { name: /Attachment/ }).tap()
        await act(moveEarlier)
      }
      await act(button('套用順序', 'Apply order'))
      await expect(editor).toBeHidden()
      const container = live.locator('[data-sigil-id="field-order-container"]')
      await expect.poll(() => fieldIds(container)).toEqual([file.id, notes.id])

      await act(button('預覽', 'Preview'))
      await act(live.getByRole('button', { name: 'Send', exact: true }))
      const result = page.getByRole('dialog', { name: t('表單測試結果', 'Form test results') })
      await expect(result.locator('dt')).toHaveText(['track', 'email', 'attachment', 'notes'])
      await expect(result.locator('dd').first()).toHaveText('pm')
      await act(button('返回表單', 'Return to form'))
      await act(button('編輯', 'Back to editing'))

      const undo = () => page.evaluate(() => (window as unknown as Host).__sigil.runCommand('undo'))
      await undo()
      await expect.poll(() => fieldIds(container)).toEqual([notes.id, file.id])
      await undo()
      expect(await page.evaluate(() => (window as unknown as Host).__sigil.toJSON())).toEqual(
        before,
      )
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
    })
  })
}
