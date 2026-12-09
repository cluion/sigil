import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { layerSearchActions, prepareDemo } from './demo-fixture'

const booking = (id: string, name = 'Ticket registration'): ComponentNode => ({
  id,
  type: 'button',
  name,
  content: 'Reserve a place',
  attributes: { id: `${id}-anchor` },
})
const room = (id: string, children: ComponentNode[]): ComponentNode => ({
  id,
  type: 'section',
  name: id,
  children,
})

async function seed(page: Page, children: ComponentNode[]) {
  await page.evaluate((children) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children })
  }, children)
}

const button = (owner: Page | Locator, name: string | RegExp) =>
  owner.getByRole('button', { name, exact: true })

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控' : '桌面鍵盤', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 780 }, hasTouch: touch })

    test('重新開啟固定圖層後可直接批次編輯改名與搬移的成員', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&selection-pin-scope=saved-batch')
      await seed(page, [
        room('Morning room', [booking('keep-morning'), booking('skip-morning')]),
        room('Evening room', [booking('keep-evening'), booking('skip-evening')]),
      ])
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-layer-search')
      const query = panel.getByRole('searchbox', { name: 'Search layers' })
      const saved = panel.locator('.sigil-layer-saved-searches')
      const results = panel.locator('[data-layer-result]')
      const resultIds = () =>
        results.evaluateAll((rows) => rows.map((row) => row.getAttribute('data-layer-result')))
      async function openSaved() {
        const filters = button(panel, /^Filters(?:\s|$)/)
        if (
          (await filters.isVisible()) &&
          (await filters.getAttribute('aria-expanded')) === 'false'
        )
          await use(filters)
        const toggle = saved.getByText('Saved searches', { exact: true })
        if ((await saved.getAttribute('open')) === null) await use(toggle)
      }

      await query.fill('Ticket registration')
      await expect(results).toHaveCount(4)
      await use(button(panel, 'Review matches'))
      const review = page.getByRole('dialog', { name: 'Review matching layers' })
      const options = review.getByRole('checkbox', { name: 'Ticket registration', exact: true })
      for (const index of [1, 3]) {
        const skip = options.nth(index)
        await expect(skip).toHaveAccessibleDescription(/#skip-/)
        if (touch) await skip.tap()
        else await skip.press('Space')
        await expect(skip).not.toBeChecked()
      }
      await use(button(review, 'Use selection'))
      await expect(panel.getByRole('status')).toContainText('Batch selection: 2 of 4')
      await openSaved()
      const save = button(saved, 'Save these layers')
      await use(save)
      await expect(save).toBeDisabled()
      await expect(button(saved, /^Ticket registration/)).toContainText('2 saved layers')
      await use(button(saved, /^Rename search “Ticket registration/))
      await saved.getByRole('textbox', { name: 'Search name' }).fill('Event check-in')
      await use(button(saved, 'Save name'))

      await page.reload()
      await seed(page, [
        room('New foyer', [
          booking('keep-evening', 'Draft Evening check-in'),
          booking('new-booking', 'Draft Ticket registration'),
        ]),
        room('Outdoor lobby', [
          booking('keep-morning', 'Draft Morning check-in'),
          booking('skip-morning', 'Draft Ticket registration'),
        ]),
      ])
      if (touch) {
        await openSaved()
        await use(button(saved, /^Event check-in/))
      } else {
        await use(button(page, 'Search commands'))
        const palette = page.getByRole('dialog', { name: 'Command palette' })
        const command = palette.getByRole('combobox', { name: 'Search commands' })
        await command.fill('Event check-in')
        await expect(
          palette.getByRole('option', { name: 'Run saved search “Event check-in”' }),
        ).toContainText('2 saved layers')
        await command.press('Enter')
      }
      await expect(query).toBeFocused()
      await expect(panel.getByText('Saved layers · Event check-in')).toBeVisible()
      await expect.poll(resultIds).toEqual(['keep-evening', 'keep-morning'])
      await query.fill('Morning check-in')
      await expect.poll(resultIds).toEqual(['keep-morning'])
      await query.clear()
      await expect.poll(resultIds).toEqual(['keep-evening', 'keep-morning'])
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('saved-layer-batch-320.png') })

      await layerSearchActions(page, panel, use).choose('Rename matches (2)')
      const renameDialog = page.getByRole('dialog', { name: 'Rename matching layers' })
      await renameDialog.getByRole('textbox', { name: 'Find text' }).fill('Draft ')
      await expect(renameDialog.getByRole('status')).toHaveText('2 layer names will change.')
      await use(button(renameDialog, 'Apply names'))
      const names = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        return Object.fromEntries(
          engine
            .getTree()
            .children!.flatMap((room) => room.children!.map((node) => [node.id, node.name])),
        )
      })
      expect(names).toEqual({
        'keep-evening': 'Evening check-in',
        'keep-morning': 'Morning check-in',
        'new-booking': 'Draft Ticket registration',
        'skip-morning': 'Draft Ticket registration',
      })
      await expect.poll(resultIds).toEqual(['keep-evening', 'keep-morning'])
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('keep-morning', { locked: true })
      })
      const unlockedBatch = layerSearchActions(page, panel, use)
      await use(unlockedBatch.trigger)
      await expect(unlockedBatch.item('Rename matches (1)')).toBeVisible()
      await expect(unlockedBatch.item('Rename matches (2)')).toHaveCount(0)
      await page.keyboard.press('Escape')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('keep-morning', { locked: false })
        engine.remove('keep-morning')
        engine.remove('keep-evening')
      })
      await expect(results).toHaveCount(0)
      await expect(button(panel, 'Batch actions')).toBeHidden()
      await use(button(panel, 'Leave saved layers'))
      await query.fill('Ticket registration')
      await expect.poll(resultIds).toEqual(['new-booking', 'skip-morning'])
      expect(errors).toEqual([])
    })
  })
}
