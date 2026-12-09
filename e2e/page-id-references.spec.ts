import { expect, test, type Locator, type Page } from '@playwright/test'
import type { ComponentNode, Engine } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const children: ComponentNode[] = [
  { id: 'title', type: 'text', tagName: 'h1', content: 'Workshop', attributes: { id: 'title' } },
  {
    id: 'ticket-label',
    type: 'text',
    tagName: 'label',
    content: 'Ticket number',
    attributes: { for: 'old-ticket' },
  },
  {
    id: 'ticket-field',
    type: 'input',
    tagName: 'input',
    attributes: { id: 'ticket-number', 'aria-describedby': 'field-help' },
  },
  {
    id: 'help',
    type: 'text',
    tagName: 'p',
    content: 'Check your confirmation email',
    attributes: { id: 'field-help', hidden: '' },
  },
  { id: 'duplicate-a', type: 'text', tagName: 'p', attributes: { id: 'collision' } },
  { id: 'duplicate-b', type: 'text', tagName: 'p', attributes: { id: 'collision' } },
  {
    id: 'mobile-options',
    type: 'button',
    content: 'Mobile options',
    hiddenOn: ['desktop', 'tablet'],
    attributes: { 'aria-describedby': 'title collision' },
  },
]

const button = (scope: Locator | Page, name: string | RegExp) =>
  scope.getByRole('button', { name, exact: typeof name === 'string' })

test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

for (const touch of [false, true]) {
  test.describe(touch ? 'SDK at 320 px' : 'Studio on desktop', () => {
    test.use({
      viewport: touch ? { width: 320, height: 568 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })
    test('repairs label and description references, with device scope and a return to the same finding', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections' : '/?lang=en')
      await page.evaluate((nodes) => {
        const editor = (
          window as unknown as { __sigil: { engine: Engine; setLocale?(locale: string): void } }
        ).__sigil
        editor.setLocale?.('en')
        editor.engine.update(editor.engine.getTree().id, { children: nodes })
      }, children)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
      await use(page.getByRole('option', { name: 'Review page', exact: true }))
      const quality = page.getByRole('dialog', { name: 'Review page', exact: true })
      const row = button(quality, 'Label and description references')
      const device = quality.getByRole('combobox', { name: 'Review device' })
      await device.selectOption('desktop')
      await expect(row).toHaveAccessibleDescription('References to review: 1')
      await device.selectOption('mobile')
      await expect(row).toHaveAccessibleDescription('References to review: 2')
      await use(row)

      const report = page.getByRole('dialog', { name: 'Label and description references' })
      const query = report.getByRole('searchbox', { name: 'Search sources, attributes or IDs' })
      const targetQuery = report.getByRole('searchbox', { name: 'Search replacement targets' })
      const target = report.getByRole('combobox', { name: 'Replacement target' })
      const apply = button(report, 'Apply reference')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const label = canvas.locator('[data-sigil-id=ticket-label]')
      const mobile = canvas.locator('[data-sigil-id=mobile-options]')

      await expect(query).toBeFocused()
      await use(button(report, /Ticket number.*Target missing.*old-ticket/))
      await expect(targetQuery).toBeFocused()
      await expect(target.locator('option[value="ticket-number"]')).toHaveCount(1)
      await expect(target.locator('option[value="field-help"]')).toHaveCount(0)
      await targetQuery.fill('ticket-number')
      await target.selectOption('ticket-number')
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('review-at-320.png') })
      }
      await use(apply)
      await expect(label).toHaveAttribute('for', 'ticket-number')
      await expect(query).toBeFocused()
      await query.fill('collision')
      await use(button(report, /Mobile options.*Several elements share this ID.*collision/))
      await use(button(report, 'Show on canvas'))
      await expect(mobile).toHaveAttribute('data-sigil-selected', '1')
      await use(button(page, 'Return to reference review'))
      await expect(targetQuery).toBeFocused()
      await use(button(report, 'Back to references'))
      await expect(query).toHaveValue('collision')
      await use(button(report, /Mobile options.*collision/))
      await targetQuery.fill('field-help')
      await target.selectOption('field-help')
      await use(apply)
      await expect(mobile).toHaveAttribute('aria-describedby', 'title field-help')
      await expect(report.getByRole('status')).toHaveText(/Updated the aria-describedby reference/)
      await use(button(report, 'Close'))
      await expect(row).toHaveAccessibleDescription('References to review: 0')
      await page.evaluate(() => {
        ;(window as unknown as { __sigil: { engine: Engine } }).__sigil.engine.undo()
      })
      await expect(row).toHaveAccessibleDescription('References to review: 1')
      await expect(label).toHaveAttribute('for', 'ticket-number')
      await expect(mobile).toHaveAttribute('aria-describedby', 'title collision')
      expect(errors).toEqual([])
    })
  })
}
