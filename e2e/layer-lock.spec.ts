import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode, HistoryEngine } from '@cluion/sigil-core'
import { layerSearchActions, openLayerResultOptions, prepareDemo } from './demo-fixture'

type FixtureWindow = typeof window & { __sigil: SigilEditor<HistoryEngine> }

for (const touch of [false, true]) {
  test.describe(touch ? '320 px touch' : 'desktop keyboard', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 760 }, hasTouch: touch })

    test('locks a selection and unlocks matching siblings as single edits', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const originalHistoryCount = await page.evaluate(() => {
        const { engine } = (window as FixtureWindow).__sigil
        engine.update('reserve-0', { name: 'Morning reservation' })
        engine.update('reserve-1', { name: 'Evening reservation' })
        engine.insert('agenda', {
          id: 'annex',
          type: 'section',
          name: 'Annex',
          children: [
            { id: 'annex-booking', type: 'text', name: 'Annex reservation', locked: true },
            { id: 'annex-access', type: 'text', name: 'Annex reservation access', locked: true },
          ],
        })
        return engine.getHistory().entries.length
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const settings = page.locator('.sigil-sdk-settings')
      const row = (id: string) => settings.locator(`.sigil-layer-row[data-layer-id="${id}"]`)
      const node = (id: string) =>
        page.frameLocator('.sigil-canvas-iframe').locator(`[data-sigil-id="${id}"]`)
      const actions = settings.getByRole('button', { name: 'More layer actions', exact: true })
      const lock = page.getByRole('dialog', { name: 'Lock 2 layers?' })
      const confirmLock = lock.getByRole('button', { name: 'Lock layers', exact: true })
      const search = settings.getByRole('searchbox', { name: 'Search layers' })
      const undo = () => page.evaluate(() => (window as FixtureWindow).__sigil.engine.undo())
      const redo = () => page.evaluate(() => (window as FixtureWindow).__sigil.engine.redo())

      await node('reserve-0').evaluate((element) =>
        element.setAttribute('data-test-visited', 'yes'),
      )
      await use(settings.getByRole('button', { name: 'Select multiple layers', exact: true }))
      for (const id of ['reserve-0', 'reserve-1']) {
        if (touch) await row(id).tap()
        else await row(id).press('Space')
      }
      await use(actions)
      await use(page.getByRole('menuitem', { name: 'Lock selected layers', exact: true }))
      await expect(lock.getByRole('listitem')).toHaveText([
        'Morning reservation',
        'Evening reservation',
      ])
      await expect(lock.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused()
      if (touch) {
        await expect(confirmLock).toBeInViewport({ ratio: 1 })
        await expect(confirmLock).toHaveCSS('min-height', '44px')
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'lock-320' : 'lock-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await use(confirmLock)
      await expect(lock).toBeHidden()
      await expect(row('reserve-0')).toBeFocused()
      await expect(settings.getByText('Locked 2 layers', { exact: true })).toBeVisible()
      await expect(
        row('reserve-1').getByRole('button', { name: 'Unlock', exact: true }),
      ).toBeVisible()
      await expect(node('reserve-0')).toHaveAttribute('data-sigil-locked', '1')
      await expect(node('reserve-0')).toHaveAttribute('data-test-visited', 'yes')
      await expect(node('reserve-1')).toHaveAttribute('data-sigil-locked', '1')

      await search.fill('reservation')
      await use(settings.getByRole('button', { name: 'Filters', exact: true }))
      await settings.getByRole('combobox', { name: 'Layer state' }).selectOption('locked')
      await openLayerResultOptions(settings, use)
      if (!touch) await use(settings.getByRole('button', { name: 'Sibling groups', exact: true }))
      const result = settings.locator('[data-layer-result]')
      await expect(result).toHaveCount(4)
      const picker = settings.getByRole('combobox', { name: 'Selection group' })
      await expect(picker).toHaveValue('agenda')
      if (touch) {
        await expect(picker).toBeInViewport({ ratio: 1 })
        expect((await picker.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
      const batchUnlock = settings.getByRole('button', { name: 'Unlock matching siblings (2)' })
      const only = settings.getByRole('button', { name: 'Only this group' })
      const unlock = page.getByRole('dialog', { name: 'Unlock 2 layers?' })
      const confirmUnlock = unlock.getByRole('button', { name: 'Unlock layers', exact: true })
      await picker.selectOption('annex')
      await use(only)
      await expect(only).toHaveAttribute('aria-pressed', 'true')
      if (touch) expect((await only.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await expect(result).toHaveCount(2)
      await expect(result.first()).toHaveAttribute('data-layer-result', 'annex-booking')
      await use(batchUnlock)
      await expect(unlock.getByRole('listitem')).toHaveText([
        'Annex reservation',
        'Annex reservation access',
      ])
      await use(unlock.getByRole('button', { name: 'Cancel', exact: true }))
      await expect(batchUnlock).toBeFocused()
      await picker.selectOption('agenda')
      await expect(only).toHaveAttribute('aria-pressed', 'true')
      await expect(result.first()).toHaveAttribute('data-layer-result', 'reserve-0')
      await use(batchUnlock)
      await expect(unlock.getByRole('listitem')).toHaveText([
        'Morning reservation',
        'Evening reservation',
      ])
      if (!touch) {
        await page.evaluate(() => {
          const { engine } = (window as FixtureWindow).__sigil
          engine.update('heading', { name: 'New agenda title' })
        })
        await expect(confirmUnlock).toBeDisabled()
        await expect(unlock.getByRole('status')).toContainText('The page or selection changed')
        await use(unlock.getByRole('button', { name: 'Cancel', exact: true }))
        await expect(batchUnlock).toBeFocused()
        await expect(result).toHaveCount(2)
        await use(batchUnlock)
      }
      await use(confirmUnlock)
      await expect(unlock).toBeHidden()
      await expect(search).toBeFocused()
      await expect(settings.getByText('Unlocked 2 layers', { exact: true })).toBeVisible()
      await expect(result).toHaveCount(2)
      await expect(result.first()).toContainText('Annex reservation')
      await expect(only).toBeHidden()
      await expect(node('reserve-0')).not.toHaveAttribute('data-sigil-locked', '1')
      await expect(node('reserve-0')).toHaveAttribute('data-test-visited', 'yes')
      await expect(node('annex-booking')).toHaveAttribute('data-sigil-locked', '1')

      const history = await page.evaluate((start) => {
        const entries = (window as FixtureWindow).__sigil.engine.getHistory().entries
        return entries.slice(start).map((entry) => entry.kind)
      }, originalHistoryCount)
      expect(history).toEqual(touch ? ['lock', 'unlock'] : ['lock', 'rename', 'unlock'])
      await undo()
      await expect(result).toHaveCount(4)
      await expect(node('reserve-1')).toHaveAttribute('data-sigil-locked', '1')
      await redo()
      await expect(result).toHaveCount(2)
      await expect(node('reserve-1')).not.toHaveAttribute('data-sigil-locked', '1')
      expect(errors).toEqual([])
    })

    test('從搜尋鎖定和解鎖跨容器的圖層，保留排除與上層保護', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const settings = page.locator('.sigil-sdk-settings')
      const search = settings.getByRole('searchbox', { name: 'Search layers' })
      await expect(search).toBeVisible()
      const baseline = await page.evaluate(() => {
        const { engine } = (window as FixtureWindow).__sigil
        const card = (id: string, locked?: boolean): ComponentNode => ({
          id,
          type: 'text',
          name: 'Workshop note',
          content: 'Bring a pen',
          attributes: { id: id + '-anchor' },
          ...(locked ? { locked } : {}),
        })
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'east',
              type: 'section',
              name: 'East room',
              children: [
                card('east-1'),
                card('east-2'),
                card('east-3'),
                card('skip'),
                card('archive-1', true),
              ],
            },
            {
              id: 'west',
              type: 'section',
              name: 'West room',
              children: [card('west-1'), card('west-2'), card('west-3'), card('west-4')],
            },
            {
              id: 'staff',
              type: 'section',
              name: 'Staff room',
              locked: true,
              children: [card('staff-1', true), card('staff-2')],
            },
          ],
        })
        engine.select('east-1')
        return { doc: engine.toJSON(), historyCount: engine.getHistory().entries.length }
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const select = () => settings.getByRole('button', { name: 'Review matches', exact: true })
      const actions = layerSearchActions(page, settings, use)
      async function exclude(anchor: string) {
        await use(select())
        const review = page.getByRole('dialog', { name: 'Review matching layers', exact: true })
        await review.getByRole('searchbox', { name: 'Search matching layers' }).fill(anchor)
        const target = review.getByRole('checkbox', { name: 'Workshop note', exact: true })
        await (touch ? target.tap() : target.press('Space'))
        await use(review.getByRole('button', { name: 'Use selection', exact: true }))
      }
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const layer = (id: string) => canvas.locator(`[data-sigil-id="${id}"]`)
      const requested = ['east-1', 'east-2', 'east-3', 'west-1', 'west-2', 'west-3', 'west-4']
      const undo = () => page.evaluate(() => (window as FixtureWindow).__sigil.engine.undo())
      await search.fill('Workshop note')
      await openLayerResultOptions(settings, use)
      await exclude('skip-anchor')
      await actions.choose('Lock matches (7)')
      const lock = page.getByRole('dialog', { name: 'Lock 7 layers?', exact: true })
      const lockRows = lock.getByRole('listitem')
      const confirmLock = lock.getByRole('button', { name: 'Lock layers', exact: true })
      await expect(lockRows).toHaveCount(6)
      await expect(lockRows.first()).toContainText('East room')
      await use(lock.getByRole('button', { name: 'Show more layers', exact: true }))
      await expect(lockRows).toHaveCount(7)
      await expect(lockRows.last()).toContainText('West room')
      await expect(lockRows.last()).toContainText('#west-4-anchor')
      await expect(lockRows.last()).toBeFocused()
      await expect(confirmLock).toBeInViewport({ ratio: 1 })
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('search-lock-matches-320.png') })
      await use(confirmLock)
      await expect(lock).toBeHidden()
      await expect(settings.locator('.sigil-layer-search-status')).toContainText('Locked 7 layers')
      for (const id of requested) await expect(layer(id)).toHaveAttribute('data-sigil-locked', '1')
      await expect(layer('skip')).not.toHaveAttribute('data-sigil-locked', '1')

      await use(settings.getByRole('button', { name: 'Filters', exact: true }))
      await settings.getByRole('combobox', { name: 'Layer state' }).selectOption('locked')
      await openLayerResultOptions(settings, use)
      await use(actions.trigger)
      await expect(actions.item('Unlock matches (8)')).toBeVisible()
      await exclude('archive-1-anchor')
      await actions.choose('Unlock matches (7)')
      const unlock = page.getByRole('dialog', { name: 'Unlock 7 layers?', exact: true })
      await expect(unlock.getByRole('listitem').first()).toContainText('East room')
      await use(unlock.getByRole('button', { name: 'Unlock layers', exact: true }))
      await expect(unlock).toBeHidden()
      await expect(search).toBeFocused()
      await expect(search).toHaveValue('Workshop note')
      await expect(settings.locator('.sigil-layer-search-status')).toContainText(
        'Unlocked 7 layers',
      )
      for (const id of requested)
        await expect(layer(id)).not.toHaveAttribute('data-sigil-locked', '1')
      await expect(layer('archive-1')).toHaveAttribute('data-sigil-locked', '1')
      await expect(layer('staff-1')).toHaveAttribute('data-sigil-locked', '1')
      const edited = await page.evaluate((start) => {
        const { engine } = (window as FixtureWindow).__sigil
        return {
          doc: engine.toJSON(),
          kinds: engine
            .getHistory()
            .entries.slice(start)
            .map(({ kind }) => kind),
        }
      }, baseline.historyCount)
      expect(edited.doc).toEqual(baseline.doc)
      expect(edited.kinds).toEqual(['lock', 'unlock'])
      await undo()
      await expect(layer('west-4')).toHaveAttribute('data-sigil-locked', '1')
      await undo()
      await expect(layer('west-4')).not.toHaveAttribute('data-sigil-locked', '1')
      expect(errors).toEqual([])
    })
  })
}
