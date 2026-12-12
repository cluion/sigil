import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { layerSearchActions, openLayerResultOptions, prepareDemo } from './demo-fixture'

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
      await openLayerResultOptions(panel, use)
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
      await openLayerResultOptions(panel, use)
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

for (const touch of [false, true]) {
  test.describe(touch ? '320 px SDK layer selection' : 'Studio keyboard layer selection', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 780 }, hasTouch: touch })

    test('names a canvas selection and recalls the complete group from the command palette', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(
        touch
          ? '/fixtures/viewport-sdk.html?sections&theme=dark&selection-pin-scope=canvas-batch'
          : '/',
      )
      const groupId = 'registration-actions'
      const children = [
        room(groupId, [
          booking('arrival', 'Arrival'),
          { id: 'caption', type: 'text', content: 'Tickets are limited.' },
          booking('departure', 'Departure'),
        ]),
      ]
      const readDocument = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
      const updateLayer = (id: string, patch: Partial<ComponentNode>) =>
        page.evaluate(
          ({ id, patch }) =>
            (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update(id, patch),
          { id, patch },
        )
      const t = (zh: string, en: string) => (touch ? en : zh)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const batch = page.getByRole('group', { name: t('畫布多選', 'Canvas selection') })
      const trigger = button(batch, t('圖層動作', 'Layer actions'))
      const palette = page.getByRole('dialog', { name: t('指令面板', 'Command palette') })
      const dialogTitle = t('儲存所選圖層', 'Save layer selection')
      const dialog = page.getByRole('dialog', { name: dialogTitle, exact: true })
      const name = dialog.getByRole('textbox', { name: t('組合名稱', 'Selection name') })
      const submit = button(dialog, t('儲存', 'Save selection'))
      const option = (label: string) => palette.getByRole('option', { name: label, exact: true })
      const savedLabel = t('選取已儲存圖層「Registration」', 'Select saved layers “Registration”')
      const searchLabel = t('使用常用搜尋「Registration」', 'Run saved search “Registration”')
      const selected = () =>
        canvas
          .locator('[data-sigil-batch-selected], [data-sigil-selected]')
          .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-sigil-id')))

      async function searchCommands(query: string) {
        await use(button(page, t('搜尋指令', 'Search commands')))
        await palette.getByRole('combobox').fill(query)
      }
      async function runCommand(label: string) {
        const choice = option(label)
        await expect(choice).toBeVisible()
        if (touch) return choice.tap()
        const input = palette.getByRole('combobox')
        const count = await palette.getByRole('option').count()
        for (let tries = 0; tries < count; tries++) {
          if ((await choice.getAttribute('aria-selected')) === 'true') break
          await input.press('ArrowDown')
        }
        await expect(choice).toHaveAttribute('aria-selected', 'true')
        await input.press('Enter')
      }
      async function selectMatching() {
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('arrival'),
        )
        const label = t('選取同類圖層', 'Select matching layers')
        await searchCommands(label)
        await runCommand(label)
        await expect.poll(selected).toEqual(['arrival', 'departure'])
      }
      async function seedPage() {
        await expect(canvas.locator('[data-sigil-id]').first()).toBeVisible()
        await seed(page, children)
        await expect(canvas.locator('[data-sigil-id="arrival"]')).toBeVisible()
      }
      async function openSave(actionMenu = trigger) {
        await use(actionMenu)
        await use(page.getByRole('menuitem', { name: dialogTitle, exact: true }))
        await expect(dialog).toBeVisible()
        await expect(name).toBeFocused()
      }

      await seedPage()
      await selectMatching()
      if (!touch) {
        await openSave()
        await name.fill('Stale selection')
        await updateLayer('caption', { locked: true })
        await expect(submit).toBeDisabled()
        await expect(dialog.getByRole('status')).toContainText('選取已變更')
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
        await updateLayer('caption', { locked: false })
        await selectMatching()
      }

      const before = await readDocument()
      await openSave()
      await expect(dialog).toContainText('Arrival · Departure')
      await name.fill('Registration')
      if (info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('save-layer-selection.png') })
      }
      await use(submit)
      await expect(dialog).toBeHidden()
      await expect(trigger).toBeFocused()
      await expect(batch.getByRole('status')).toContainText(
        t('已加入常用搜尋', 'Selection added to Saved searches'),
      )
      await expect.poll(selected).toEqual(['arrival', 'departure'])
      expect(await readDocument()).toEqual(before)

      if (touch) {
        await page.reload()
        await seedPage()
      } else {
        const layerActions = button(page, '更多圖層動作')
        await openSave(layerActions)
        await name.fill('Replacement name')
        await use(submit)
        await expect(dialog.getByRole('status')).toContainText('這批圖層已儲存')
        await page.keyboard.press('Escape')
        await expect(layerActions).toBeFocused()
        await use(button(batch, '取消多選'))
      }
      await expect(canvas.locator('[data-sigil-batch-selected]')).toHaveCount(0)
      await updateLayer(groupId, {
        children: [
          booking('departure', 'Updated departure'),
          booking('new', 'New action'),
          booking('arrival'),
        ],
      })
      const reordered = await readDocument()
      await searchCommands('Registration')
      await runCommand(savedLabel)
      await expect.poll(selected).toEqual(['departure', 'arrival'])
      expect(await readDocument()).toEqual(reordered)

      await updateLayer('new', { locked: true })
      await searchCommands('Registration')
      await expect(option(savedLabel)).toHaveCount(0)
      await runCommand(searchLabel)
      const panel = page.locator('.sigil-layer-search')
      await expect(
        panel.getByText(t('固定範圍 · Registration', 'Saved layers · Registration')),
      ).toBeVisible()
      await expect(panel.locator('[data-layer-result]')).toHaveCount(2)
      expect(errors).toEqual([])
    })
  })
}
