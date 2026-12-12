import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilApp } from '@cluion/sigil-app'
import type { SigilDoc } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { registrationCardPage } from './copy-destination'
import { prepareDemo } from './demo-fixture'

const pricing = 'Pricing 方案價格'
// Playwright can initialize its script in the script-free preview frame.
const sandboxDenial =
  "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."

for (const touch of [false, true]) {
  test.describe(touch ? '320 px insertion history' : 'Desktop insertion history', () => {
    test.use({
      viewport: { width: touch ? 320 : 1360, height: touch ? 680 : 840 },
      hasTouch: touch,
    })

    test('returns to the insertion point and updates visibility within one device size', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&batch-blocks')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const snapshot = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
      const stylesheetSaved = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'session-intro',
              type: 'text',
              tagName: 'h2',
              content: 'Workshop timeline',
              style: { height: '1480px', margin: '0' },
            },
            {
              id: 'evening-destination',
              type: 'section',
              name: 'Evening session',
              className: 'evening-destination',
              children: [
                { id: 'evening-intro', type: 'text', tagName: 'h3', content: 'Bring an apron' },
              ],
            },
          ],
        })
        return engine.updateStylesheets?.(engine.toJSON().stylesheets, [
          {
            id: 'evening-layout',
            rules: '@media (max-width: 400px) { .evening-destination { display: none; } }',
          },
        ])
      })
      expect(stylesheetSaved).toBe(true)
      const before = await snapshot()
      const dialog = page.locator('dialog.sigil-block-preview-dialog')
      async function setWidth(label: 'Preview width' | 'Comparison width', width: string) {
        await use(dialog.getByRole('button', { name: new RegExp('^' + label) }))
        const input = page.getByRole('dialog', { name: label, exact: true }).getByRole('spinbutton')
        await input.fill(width)
        await input.press('Enter')
      }
      await use(button(page, 'Preview Note'))
      await use(button(dialog, 'Choose insertion target'))
      await dialog.getByRole('searchbox', { name: 'Search layers' }).fill('Evening session')
      const results = dialog.getByLabel('Matching insertion targets')
      await expect(results.getByRole('option', { selected: true })).toHaveAttribute(
        'data-target-id',
        'evening-destination',
      )
      await use(button(dialog, 'Use this target'))
      await dialog.getByRole('combobox', { name: 'Insertion position' }).selectOption('last')
      if (touch) await setWidth('Preview width', '460')
      await use(button(dialog, 'Preview in page'))

      const panes = dialog.locator('.sigil-block-preview-panes > section')
      const primary = panes.first()
      const viewport = primary.getByRole('region', { name: 'Scroll preview content', exact: true })
      const scrollTop = () =>
        viewport.evaluate(
          (element) =>
            element.querySelector('iframe')!.contentDocument!.scrollingElement!.scrollTop,
        )
      async function returnAfterScrolling(action: Locator) {
        await expect(action).toBeEnabled()
        await expect.poll(scrollTop).toBeGreaterThan(900)
        await viewport.press('Home')
        await expect.poll(scrollTop).toBe(0)
        await use(action)
        await expect.poll(scrollTop).toBeGreaterThan(900)
        await expect(viewport).toBeFocused()
      }
      const inserted = button(primary, 'Show inserted block')
      await returnAfterScrolling(inserted)
      await use(button(dialog, 'Before insertion'))
      await returnAfterScrolling(button(primary, 'Show insertion position'))
      await expect(inserted).toHaveCount(0)
      await use(button(dialog, 'After insertion'))
      expect(await snapshot()).toEqual(before)

      await use(button(dialog, 'Mobile'))
      await setWidth('Preview width', '420')
      const hidden = 'A new block is hidden in this preview.'
      await expect(inserted).toBeEnabled()
      await expect(primary.getByText(hidden, { exact: true })).toBeHidden()
      await setWidth('Preview width', '390')
      await expect(inserted).toBeDisabled()
      await expect(primary.getByText(hidden, { exact: true })).toBeVisible()
      await setWidth('Preview width', '420')
      await expect(inserted).toBeEnabled()
      await expect(primary.getByText(hidden, { exact: true })).toBeHidden()

      await use(button(dialog, 'Compare devices'))
      const reference = panes.nth(1)
      const referenceLocate = button(reference, 'Show inserted block')
      await setWidth('Comparison width', '390')
      await expect(referenceLocate).toBeDisabled()
      await expect(reference.getByText(hidden, { exact: true })).toBeInViewport()
      await expect(inserted).toBeEnabled()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('locate-block-in-context-320.png'),
          animations: 'disabled',
        })
      await setWidth('Comparison width', '420')
      await expect(referenceLocate).toBeEnabled()
      await use(referenceLocate)
      await expect(reference.getByRole('region', { name: 'Scroll preview content' })).toBeFocused()
      expect(await snapshot()).toEqual(before)
      await use(button(dialog, 'Insert block'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(
        canvas.locator('[data-sigil-id="evening-destination"] > :last-child'),
      ).toContainText('Bring a notebook')
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('finds same-name insertion containers by their visible page copy', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&batch-blocks')
      const original = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const root = engine.getTree()
        engine.insert(root.id, {
          id: 'tracks',
          type: 'section',
          name: 'Workshop tracks',
          children: [
            {
              id: 'track-a',
              type: 'section',
              name: 'Session card',
              children: [
                {
                  id: 'title-a',
                  type: 'text',
                  name: 'Title',
                  tagName: 'h3',
                  content: 'Ink painting',
                },
              ],
            },
            {
              id: 'track-b',
              type: 'section',
              name: 'Session card',
              children: [
                {
                  id: 'title-b',
                  type: 'text',
                  name: 'Title',
                  tagName: 'h3',
                  content: 'Paper collage',
                },
                {
                  id: 'detail-b',
                  type: 'text',
                  name: 'Details',
                  tagName: 'p',
                  content: 'Bring your own scissors',
                },
              ],
            },
            {
              id: 'track-hidden',
              type: 'section',
              name: 'Session card',
              style: { display: 'none' },
              children: [
                {
                  id: 'hidden-title',
                  type: 'text',
                  name: 'Title',
                  tagName: 'h3',
                  content: 'Ink painting',
                },
              ],
            },
          ],
        })
        return engine.getTree()
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const preview = page.locator('dialog.sigil-block-preview-dialog')
      const batch = page.locator('dialog.sigil-block-batch-dialog')
      const canvas = page.frameLocator('.sigil-canvas-iframe')

      async function chooseByCopy(dialog: Locator, copy: string, target: string) {
        await use(button(dialog, 'Choose insertion target'))
        const search = dialog.getByRole('searchbox', { name: 'Search layers' })
        const results = dialog.getByLabel('Matching insertion targets')
        await expect(search).toBeFocused()
        await dialog.getByRole('checkbox', { name: 'Containers only' }).press('Space')
        await search.fill('Session card')
        const first = results.getByRole('option', { name: /Ink painting.*Workshop tracks/ })
        const second = results.getByRole('option', { name: /Paper collage.*Workshop tracks/ })
        await expect(first).toBeVisible()
        await expect(second).toBeVisible()
        if (touch) {
          await second.tap()
          const bounds = (await second.boundingBox())!
          expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
          expect(bounds.x + bounds.width).toBeLessThanOrEqual(320)
          expect(await second.evaluate((item) => item.scrollWidth <= item.clientWidth)).toBe(true)
        } else {
          await search.press('ArrowDown')
          await expect(results).toBeFocused()
          await results.press('Home')
          const index = await second.evaluate((item) =>
            Array.from(item.parentElement!.children).indexOf(item),
          )
          for (let step = 0; step < index; step++) await results.press('ArrowDown')
        }
        await expect(second).toHaveAttribute('aria-selected', 'true')
        await expect(results).toHaveAttribute(
          'aria-activedescendant',
          (await second.getAttribute('id'))!,
        )
        if (touch && target === 'track-a' && info.project.name === 'chromium') {
          await page.screenshot({ path: info.outputPath('insertion-target-cards-320.png') })
        }
        await search.fill(copy)
        await expect(results.getByRole('option')).toHaveCount(1)
        await expect(results.getByRole('option')).toContainText(copy)
        await expect(results.getByRole('option')).toContainText('Workshop tracks › Session card')
        await expect(results.getByRole('option', { selected: true })).toHaveAttribute(
          'data-target-id',
          target,
        )
        await expect(
          dialog.getByText(/Inside Page › Workshop tracks › Session card/),
        ).toBeInViewport()
        if (touch && target === 'track-a' && info.project.name === 'chromium') {
          await page.screenshot({ path: info.outputPath('insertion-target-by-heading.png') })
        }
        await use(button(dialog, 'Use this target'))
        await expect(dialog.getByRole('combobox', { name: 'Insertion position' })).toHaveValue(
          'last',
        )
      }

      await use(button(page, 'Preview Note'))
      await chooseByCopy(preview, 'Ink painting', 'track-a')
      expect(
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree(),
        ),
      ).toEqual(original)
      await use(button(preview, 'Insert block'))
      await expect(canvas.locator('[data-sigil-id=track-a] > :last-child')).toContainText(
        'Bring a notebook',
      )
      await expect(canvas.locator('[data-sigil-id=track-b] > :last-child')).toHaveText(
        'Bring your own scissors',
      )

      await use(button(page, 'Add in batch'))
      await batch.getByRole('checkbox', { name: 'Reminder', exact: true }).press('Space')
      await use(button(batch, 'Review block order'))
      await chooseByCopy(batch, 'Bring your own scissors', 'track-b')
      await use(button(batch, 'Insert together'))
      await expect(canvas.locator('[data-sigil-id=track-b] > :last-child')).toContainText(
        'Arrive early',
      )
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('reuses successful positions across single and batch insertion', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&batch-blocks')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const state = () =>
        page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree(),
        )
      const preview = page.locator('dialog.sigil-block-preview-dialog')
      const batch = page.locator('dialog.sigil-block-batch-dialog')
      const note = button(page, 'Preview Note')
      const position = (dialog: Locator) =>
        dialog.getByRole('combobox', { name: 'Insertion position', exact: true })
      const choose = (dialog: Locator) => button(dialog, 'Choose insertion target')
      const recent = (dialog: Locator) => dialog.locator('.sigil-block-recent-targets')
      const disclosure = (dialog: Locator) => recent(dialog).locator('summary')
      const beforeSession = /^Insert before .*Evening session/
      const afterSession = /^Insert after .*Evening session/

      await use(note)
      await use(choose(preview))
      await expect(recent(preview)).toBeHidden()
      await preview.getByRole('searchbox', { name: 'Search layers' }).fill('Evening session')
      const placement = preview.locator('.sigil-block-target-details')
      const beforeInsert = await state()
      await expect(position(placement)).toHaveValue('after')
      await expect(placement).toContainText('Evening session → New content')
      if (!touch) {
        const results = preview.getByLabel('Matching insertion targets')
        await results.press('Tab')
        await expect(position(placement)).toBeFocused()
      }
      await position(placement).selectOption('before')
      await expect(placement).toContainText('New content → Evening session')
      if (touch && info.project.name === 'chromium') {
        await info.attach('insertion-target-order-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(button(preview, 'Use this target'))
      await expect(position(preview)).toHaveValue('before')
      expect(await state()).toEqual(beforeInsert)
      await use(button(preview, 'Insert block'))
      const evening = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-sigil-id="session-1"]')
      await expect
        .poll(() => evening.evaluate((el) => el.previousElementSibling?.textContent))
        .toContain('Bring a notebook')

      await use(button(page, 'Add in batch'))
      await batch.getByRole('checkbox', { name: 'Reminder', exact: true }).press('Space')
      await use(button(batch, 'Review block order'))
      const beforeBatch = await state()
      await use(choose(batch))
      await use(disclosure(batch))
      await use(recent(batch).getByRole('button', { name: beforeSession }))
      await expect(position(batch)).toHaveValue('before')
      await expect(position(batch)).toBeFocused()
      expect(await state()).toEqual(beforeBatch)
      await position(batch).selectOption('after')
      await use(button(batch, 'Insert together'))
      await expect
        .poll(() => evening.evaluate((el) => el.nextElementSibling?.textContent))
        .toContain('Arrive early')

      await use(note)
      await use(choose(preview))
      await use(disclosure(preview))
      const entries = recent(preview).getByRole('button')
      await expect(entries).toHaveText([afterSession, beforeSession])
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('recent-insertion-positions.png') })
      }
      await entries.first().press('Escape')
      await expect(recent(preview)).not.toHaveAttribute('open', '')
      await expect(disclosure(preview)).toBeFocused()
      await use(disclosure(preview))
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('session-1', { name: 'Late session' })
      })
      await expect(entries.first()).toContainText('Late session')
      await entries.first().focus()
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.insert(engine.getTree().id, { id: 'new-container', type: 'section', children: [] })
        engine.move('session-1', 'new-container')
      })
      await expect(
        page
          .frameLocator('.sigil-canvas-iframe')
          .locator('[data-sigil-id="new-container"] > [data-sigil-id="session-1"]'),
      ).toHaveCount(1)
      await expect(recent(preview)).toBeHidden()
      await expect(preview.getByRole('searchbox', { name: 'Search layers' })).toBeFocused()
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('saves insertion positions for single and batch previews in the same tab', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(
        '/fixtures/viewport-sdk.html?sections&batch-blocks&workspace-session=placement-test',
      )
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const state = () =>
        page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree(),
        )
      const preview = page.locator('dialog.sigil-block-preview-dialog')
      const batch = page.locator('dialog.sigil-block-batch-dialog')
      const note = button(page, 'Preview Note')
      const choose = (dialog: Locator) => button(dialog, 'Choose insertion target')
      const saved = (dialog: Locator) => dialog.locator('.sigil-block-saved-targets')
      const detail = preview.locator('.sigil-block-target-details')
      const position = (dialog: Locator) =>
        dialog.getByRole('combobox', { name: 'Insertion position' })
      const original = await state()

      await use(note)
      await use(choose(preview))
      await preview.getByRole('searchbox', { name: 'Search layers' }).fill('Evening session')
      await position(detail).selectOption('before')
      const save = button(detail, 'Save this position')
      await use(save)
      await expect(save).toHaveAttribute('aria-pressed', 'true')
      await expect(saved(preview)).toBeVisible()
      expect(await state()).toEqual(original)

      await page.reload()
      const insertionCanvas = page.locator('.sigil-canvas-iframe')
      const scroll = () =>
        insertionCanvas.evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.scrollY)
      const previousScroll = await scroll()
      await page.evaluate(() => {
        ;(window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('session-0')
      })
      const marked = insertionCanvas.contentFrame().locator('[data-sigil-insertion-location]')
      const selected = insertionCanvas.contentFrame().locator('[data-sigil-selected="1"]')
      const commandEntry = button(page, 'Search commands')
      const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
      const commandSearch = palette.getByRole('combobox', { name: 'Search commands' })
      const insertionCommand = palette.getByRole('option', {
        name: /^Insert before .*Evening session/,
      })
      await use(commandEntry)
      await commandSearch.fill('Evening session')
      await expect(insertionCommand).toBeVisible()
      if (touch) await insertionCommand.tap()
      else {
        await expect(insertionCommand).toHaveAttribute('aria-selected', 'true')
        await commandSearch.press('Enter')
      }
      const placement = page.locator('.sigil-blocks-placement')
      const blockSearch = page.getByRole('searchbox', { name: 'Search blocks', exact: true })
      const direction = position(placement)
      const toggle = placement.getByRole('button', { name: /^Insertion options/ })
      const repeat = placement.getByRole('checkbox', { name: 'Keep adding blocks' })
      await expect(placement).toContainText('Insert before Evening session')
      await expect(blockSearch).toBeFocused()
      await expect(marked).toHaveAttribute('data-sigil-id', 'session-1')
      await expect(marked).toBeInViewport()
      await expect(page.locator('.sigil-insert-button')).toBeHidden()
      await expect(selected).toHaveAttribute('data-sigil-id', 'session-0')
      expect(await state()).toEqual(original)
      if (touch) {
        await expect(toggle).toHaveAttribute('aria-expanded', 'false')
        await expect(direction).toBeHidden()
        await expect(repeat).toBeHidden()
        await expect(button(placement, 'Insert image or album')).toBeHidden()
        await expect(blockSearch).toBeInViewport({ ratio: 1 })
        await expect(button(page, 'Insert Note')).toBeInViewport({ ratio: 0.8 })
      } else {
        await expect(toggle).toBeHidden()
        await expect(direction).toBeVisible()
      }
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(
            touch ? 'saved-position-command-320.png' : 'saved-position-command-desktop.png',
          ),
          animations: 'disabled',
        })
      }
      if (touch) await use(toggle)
      await expect(direction).toHaveValue('before')
      await expect(direction.locator('option:checked')).toHaveText('Before this layer')
      if (touch) {
        await expect(repeat).toBeVisible()
        await expect(button(placement, 'Insert image or album')).toBeVisible()
        await direction.selectOption('after')
        await repeat.check()
        await direction.press('Escape')
        await expect(toggle).toBeFocused()
        await expect(toggle).toHaveAccessibleName(/Insert after Evening session/)
        await expect(toggle).toHaveAttribute('aria-expanded', 'false')
        await use(toggle)
        await expect(direction).toHaveValue('after')
        await expect(repeat).toBeChecked()
        await direction.press('Escape')
        await toggle.press('Escape')
      } else await blockSearch.press('Escape')
      await expect(placement).toBeHidden()
      await expect(marked).toHaveCount(0)
      await expect.poll(scroll).toBe(previousScroll)
      await expect(commandEntry).toBeFocused()

      await use(note)
      await use(choose(preview))
      await use(saved(preview).locator('summary'))
      const entries = saved(preview).getByRole('button', {
        name: /^Insert before .*Evening session/,
      })
      await expect(entries).toBeVisible()
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(touch ? 'saved-insertion-320.png' : 'saved-insertion-desktop.png'),
          animations: 'disabled',
        })
      }
      await use(entries)
      await expect(position(preview)).toBeFocused()
      await expect(position(preview)).toHaveValue('before')
      expect(await state()).toEqual(original)
      await use(button(preview, 'Close'))

      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('session-1', { name: 'Late session' })
      })
      await use(button(page, 'Add in batch'))
      await batch.getByRole('checkbox', { name: 'Reminder', exact: true }).press('Space')
      await use(button(batch, 'Review block order'))
      await use(choose(batch))
      await use(saved(batch).locator('summary'))
      await use(saved(batch).getByRole('button', { name: /^Insert before .*Late session/ }))
      await expect(position(batch)).toHaveValue('before')
      await use(button(batch, 'Insert together'))
      const evening = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-sigil-id="session-1"]')
      await expect
        .poll(() => evening.evaluate((el) => el.previousElementSibling?.textContent))
        .toContain('Arrive early')

      await use(note)
      await use(choose(preview))
      await use(saved(preview).locator('summary'))
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.insert(engine.getTree().id, { id: 'new-container', type: 'section', children: [] })
        engine.move('session-1', 'new-container')
      })
      await expect(saved(preview)).toContainText('Position changed or unavailable')
      await expect(saved(preview).getByRole('button', { name: /^Insert before/ })).toHaveCount(0)
      await use(button(preview, 'Back to preview'))
      await use(button(preview, 'Close'))
      await use(commandEntry)
      await commandSearch.fill('Late session')
      await expect(
        palette.getByRole('option', { name: /^Insert before .*Late session/ }),
      ).toHaveCount(0)
      await commandSearch.press('Escape')
      await use(note)
      await use(choose(preview))
      await use(saved(preview).locator('summary'))
      await use(saved(preview).getByRole('button', { name: /^Remove saved position/ }))
      await expect(saved(preview)).toBeHidden()
      await expect(preview.getByRole('searchbox', { name: 'Search layers' })).toBeFocused()
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('keeps an insertion draft pending until a moved target is chosen again', async ({
      page,
    }, info) => {
      await page.goto('/fixtures/viewport-sdk.html?sections&batch-blocks')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const state = () =>
        page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree(),
        )
      const preview = page.locator('dialog.sigil-block-preview-dialog')
      await use(button(page, 'Preview Note'))
      await use(button(preview, 'Choose insertion target'))
      const search = preview.getByRole('searchbox', { name: 'Search layers' })
      const results = preview.getByLabel('Matching insertion targets')
      const details = preview.locator('.sigil-block-target-details')
      const direction = details.getByRole('combobox', { name: 'Insertion position' })
      const confirm = button(preview, 'Use this target')
      await search.fill('session')
      const evening = results.locator('[role="option"][data-target-id="session-1"]')
      if (touch) await evening.tap()
      else await evening.click()
      await expect(results.getByRole('option', { selected: true })).toHaveAttribute(
        'data-target-id',
        'session-1',
      )
      await direction.selectOption('before')
      await expect(details).toContainText('New content → Evening session')
      await confirm.focus()

      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.insert('agenda', {
          id: 'late-track',
          type: 'section',
          name: 'Late track',
        })
      })
      await expect(confirm).toBeEnabled()
      await expect(direction).toHaveValue('before')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.move('session-1', 'late-track')
      })
      const moved = await state()
      const warning = preview.getByRole('status').filter({ hasText: /Evening session.*changed/ })
      await expect(warning).toBeVisible()
      await expect(search).toHaveValue('session')
      await expect(confirm).toBeDisabled()
      await expect(results.getByRole('option', { selected: true })).toHaveCount(0)
      await expect(results).toBeFocused()

      await search.fill('Evening session')
      const choices = results.getByRole('option')
      await expect(choices).toHaveCount(2)
      await expect(choices.first()).toHaveAccessibleName('Page › Late track › Evening session')
      await expect(choices.last()).toHaveAccessibleName('Evening session Page › Late track')
      await expect(warning).toBeVisible()
      await expect(confirm).toBeDisabled()
      if (touch && info.project.name === 'chromium') {
        await info.attach('insertion-target-needs-reselection-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      if (touch) await choices.first().tap()
      else {
        await search.press('ArrowDown')
        await expect(results).toBeFocused()
        await results.press('Home')
        await results.press('Enter')
        await expect(confirm).toBeFocused()
      }
      await expect(warning).toBeHidden()
      await expect(confirm).toBeEnabled()
      await expect(direction).toHaveValue('before')
      await expect(details).toContainText('Inside Page › Late track')
      await use(confirm)
      expect(await state()).toEqual(moved)
      await use(button(preview, 'Insert block'))
      const inserted = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-sigil-id=late-track] > :first-child')
      await expect(inserted).toContainText('Bring a notebook')
      await expect(inserted.locator('xpath=following-sibling::*[1]')).toHaveAttribute(
        'data-sigil-id',
        'session-1',
      )
    })
  })
}

test('the SDK can find a new insertion target from the normal block preview', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 812 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&batch-blocks')
  const state = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
  const before = await state()
  const open = button(page, 'Preview Note')
  await open.press('Enter')
  const preview = page.getByRole('dialog', { name: 'Block preview', exact: true })
  const picker = page.getByRole('dialog', { name: 'Choose insertion target', exact: true })
  const search = picker.getByRole('searchbox', { name: 'Search layers' })
  const containersOnly = picker.getByRole('checkbox', { name: 'Containers only' })
  const targets = picker.getByLabel('Matching insertion targets')
  const change = button(preview, 'Choose insertion target')
  const confirm = button(picker, 'Use this target')
  const fromSelection = button(picker, 'Use selection')
  const pageEnd = button(picker, 'Use page end')
  const position = preview.getByRole('combobox', { name: 'Insertion position' })
  const insert = button(preview, 'Insert block')
  await expect(preview.getByText('Insert at the end of Page', { exact: true })).toBeVisible()
  await expect(button(preview, 'Mobile')).toHaveAttribute('aria-pressed', 'true')

  await change.press('Enter')
  await expect(search).toBeFocused()
  await search.fill('no matching destination')
  await expect(confirm).toBeDisabled()
  await expect(picker.getByRole('status')).toContainText('No matching layers')
  await expect(fromSelection).toBeHidden()
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('session-0'),
  )
  await expect(fromSelection).toHaveAccessibleDescription(/Morning session/)
  await fromSelection.press('Enter')
  await expect(position).toBeFocused()
  await expect(position).toHaveValue('after')
  await expect(preview.locator('[data-block-order="previous"]')).toContainText('Morning session')
  await change.press('Enter')
  await expect(search).toHaveValue('no matching destination')
  await pageEnd.press('Enter')
  await expect(position).toHaveValue('last')
  await expect(preview.getByText('Insert at the end of Page', { exact: true })).toBeVisible()
  await change.press('Enter')
  await search.press('Escape')
  await expect(change).toBeFocused()
  await expect(preview.getByText('Insert at the end of Page', { exact: true })).toBeVisible()

  await change.press('Enter')
  await search.fill('Evening session')
  await expect(targets.getByRole('option', { selected: true })).toHaveAttribute(
    'data-target-id',
    'session-1',
  )
  await containersOnly.press('Space')
  await expect(containersOnly).toBeChecked()
  await expect(confirm).toBeDisabled()
  await expect(picker.getByRole('status')).toContainText('No matching containers')
  await containersOnly.press('Space')
  await expect(search).toHaveValue('Evening session')
  await expect(targets.getByRole('option', { selected: true })).toHaveAttribute(
    'data-target-id',
    'session-1',
  )
  if (info.project.name === 'chromium') {
    await page.setViewportSize({ width: 320, height: 680 })
    await expect(containersOnly.locator('..')).toBeInViewport({ ratio: 1 })
    await page.screenshot({
      path: info.outputPath('block-preview-target-picker.png'),
      animations: 'disabled',
    })
    await page.setViewportSize({ width: 390, height: 812 })
  }
  await search.press('Enter')
  await expect(confirm).toBeFocused()
  await confirm.press('Enter')
  await expect(position).toBeFocused()
  await expect(position).toHaveValue('after')
  await expect(preview.locator('[data-block-order="previous"]')).toContainText('Evening session')
  await button(preview, 'Preview in page').press('Enter')
  const tablet = button(preview, 'Tablet')
  await tablet.press('Enter')
  const comparison = preview.getByRole('group', { name: 'Before and after insertion' })
  const beforeInsert = button(comparison, 'Before insertion')
  const afterInsert = button(comparison, 'After insertion')
  await expect(afterInsert).toHaveAttribute('aria-pressed', 'true')
  const context = preview.frameLocator('iframe')
  const proposed = context.locator('[data-sigil-incoming-block]')
  const heading = context.getByRole('heading', { name: 'Workshop agenda' })
  await expect(proposed.getByText('Notebook sample', { exact: true })).toBeVisible()
  await expect(proposed.locator('xpath=preceding-sibling::*[1]')).toHaveText('Evening session')
  await expect(preview.locator('iframe')).toHaveCSS('width', '768px')
  await expect(heading).toHaveCSS('font-size', '24px')
  const compareDevices = button(preview, 'Compare devices')
  await compareDevices.press('Enter')
  const tabletPreview = preview.getByRole('region', { name: 'Tablet', exact: true })
  const mobilePreview = preview.getByRole('region', { name: 'Mobile', exact: true })
  const incoming = '[data-sigil-incoming-block]'
  await expect(compareDevices).toHaveAttribute('aria-pressed', 'true')
  await expect(tabletPreview.frameLocator('iframe').locator(incoming)).toContainText(
    'Notebook sample',
  )
  await expect(mobilePreview.frameLocator('iframe').locator(incoming)).toContainText(
    'Notebook sample',
  )
  await beforeInsert.press('Enter')
  await expect(tabletPreview.frameLocator('iframe').locator(incoming)).toHaveCount(0)
  await expect(mobilePreview.frameLocator('iframe').locator(incoming)).toHaveCount(0)
  await expect(
    mobilePreview.frameLocator('iframe').locator('[data-sigil-preview-focus]'),
  ).toHaveText('Evening session')
  await afterInsert.press('Enter')
  await compareDevices.press('Enter')
  await expect(preview.locator('iframe')).toHaveCount(1)
  await beforeInsert.press('Enter')
  await expect(beforeInsert).toHaveAttribute('aria-pressed', 'true')
  await expect(beforeInsert).toBeFocused()
  await expect(context.locator('[data-sigil-preview-focus]')).toHaveText('Evening session')
  await expect(proposed).toHaveCount(0)
  await expect(heading).toHaveCSS('font-size', '24px')
  await afterInsert.press('Enter')
  await expect(proposed.getByText('Notebook sample', { exact: true })).toBeVisible()
  await expect(tablet).toHaveAttribute('aria-pressed', 'true')
  expect((await state()).root).toEqual(before.root)

  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.remove('session-1'),
  )
  await expect(insert).toBeDisabled()
  await expect(preview.getByRole('status')).toContainText(
    'This insertion position is no longer available.',
  )
  await expect(change).toBeFocused()
  const withoutAnchor = await state()
  await change.press('Enter')
  await search.fill('Morning session')
  await expect(targets.getByRole('option', { selected: true })).toHaveAttribute(
    'data-target-id',
    'session-0',
  )
  await confirm.press('Enter')
  await position.selectOption('before')
  await expect(preview.locator('[data-block-order="next"]')).toContainText('Morning session')
  await insert.press('Enter')
  const canvas = page.frameLocator('iframe[title="Canvas"]')
  const inserted = canvas
    .locator('[data-sigil-selected="1"]')
    .filter({ hasText: 'Bring a notebook' })
  await expect(inserted).toBeVisible()
  await expect(inserted.locator('xpath=following-sibling::*[1]')).toHaveText('Morning session')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(canvas.getByText('Bring a notebook', { exact: true })).toHaveCount(0)
  expect((await state()).root).toEqual(withoutAnchor.root)
  expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
})

function button(page: Page | Locator, name: string) {
  return page.getByRole('button', { name, exact: true })
}

for (const batch of [false, true]) {
  test(`${batch ? '批次' : '單一'}區塊預覽依相同內容同步捲動，且可回到獨立閱讀`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const errors = await prepareDemo(page)
    const doc: SigilDoc = {
      version: 1,
      root: {
        id: 'long-programme',
        type: 'section',
        children: [
          ...Array.from({ length: 9 }, (_, i) => ({
            id: 'station-' + i,
            type: 'text',
            tagName: 'h2',
            content: '工作站 ' + (i + 1),
            style: { height: '410px', margin: '0', background: i % 2 ? '#eef3f9' : '#f7f2e8' },
            responsiveStyles: { mobile: { height: '680px' } },
          })),
          {
            id: 'mobile-directions',
            type: 'text',
            tagName: 'h2',
            content: '手機專用路線',
            hiddenOn: ['desktop', 'tablet'],
            style: { margin: '0', height: '1700px' },
          },
        ],
      },
    }
    await page.addInitScript(
      (data) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(data)),
      doc,
    )
    await page.goto('/activity/')
    await button(page, '新增區塊').click()
    const library = page.locator('.sigil-blocks-panel')
    await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('活動流程')
    const dialog = page.locator(
      batch ? 'dialog.sigil-block-batch-dialog' : 'dialog.sigil-block-preview-dialog',
    )
    if (batch) {
      await button(library, '批次加入').click()
      await dialog.getByRole('checkbox', { name: /^活動流程/ }).check()
      await button(dialog, '核對區塊順序').click()
      await button(dialog, '預覽版面').click()
    } else await button(library, '預覽 活動流程').click()
    await button(dialog, '在頁面預覽').click()
    await button(dialog, '插入前').click()
    await button(dialog, '比較裝置').click()
    const viewport = (device: string) =>
      dialog
        .getByRole('region', { name: batch ? device + '預覽' : device, exact: true })
        .getByRole('region', { name: '捲動預覽內容', exact: true })
    const desktop = viewport('桌面')
    const mobile = viewport('手機')
    const sync = button(dialog, '同步捲動')
    function reading(pane: Locator) {
      return pane.evaluate((el) => {
        const frame = el.querySelector('iframe')!
        const inner = frame.contentDocument!
        const line = frame.clientHeight / 4
        const section = inner.elementFromPoint(frame.clientWidth / 2, line)?.closest('h2')
        const rect = section?.getBoundingClientRect()
        return {
          text: section?.textContent,
          fraction: rect ? (line - rect.top) / rect.height : 0,
          top: inner.scrollingElement!.scrollTop,
        }
      })
    }
    async function matches() {
      const [left, right] = await Promise.all([reading(desktop), reading(mobile)])
      return (
        !!left.text && left.text === right.text && Math.abs(left.fraction - right.fraction) < 0.04
      )
    }
    await expect(sync).toHaveAttribute('aria-pressed', 'false')
    await desktop.press('Home')
    await mobile.press('Home')
    for (let i = 0; i < 3; i++) await mobile.press('PageDown')
    expect((await reading(desktop)).top).toBe(0)
    expect((await reading(mobile)).top).toBeGreaterThan(400)
    await sync.press('Enter')
    await expect(sync).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(matches).toBe(true)
    const aligned = await reading(mobile)
    await desktop.press('PageDown')
    await expect.poll(async () => (await reading(mobile)).top).toBeGreaterThan(aligned.top + 40)
    await expect.poll(matches).toBe(true)
    const beforeWheel = await reading(desktop)
    const mobileBeforeWheel = await reading(mobile)
    const bounds = (await mobile.boundingBox())!
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
    await page.mouse.wheel(0, -190)
    await expect
      .poll(async () => (await reading(mobile)).top)
      .toBeLessThan(mobileBeforeWheel.top - 40)
    await expect.poll(async () => (await reading(desktop)).top).toBeLessThan(beforeWheel.top - 40)
    await expect.poll(matches).toBe(true)

    if (batch) {
      const comparison = dialog.getByRole('combobox', { name: '對照裝置' })
      const before = await reading(desktop)
      await comparison.selectOption('tablet')
      await expect.poll(async () => (await reading(viewport('平板'))).text).toBe(before.text)
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      await comparison.selectOption('mobile')
      await expect.poll(matches).toBe(true)
      await button(dialog, '對照寬度').press('Enter')
      const width = page.getByRole('dialog', { name: '對照寬度', exact: true })
      await width.getByRole('spinbutton', { name: '寬度（px）' }).fill('420')
      await button(width, '套用').press('Enter')
      await expect(mobile.locator('iframe')).toHaveCSS('width', '420px')
      await expect.poll(matches).toBe(true)
    }

    const desktopBeforeHidden = await reading(desktop)
    await mobile.evaluate((el) => {
      const frame = el.querySelector('iframe')!
      const scale = frame.getBoundingClientRect().width / frame.offsetWidth
      const target = Array.from(frame.contentDocument!.querySelectorAll('h2')).find(
        (heading) => heading.textContent === '手機專用路線',
      )!
      el.scrollTop += (target.getBoundingClientRect().top + 280) * scale
    })
    await expect.poll(async () => (await reading(mobile)).text).toBe('手機專用路線')
    await expect(dialog.getByText('目前沒有可對齊的內容。')).toBeVisible()
    expect((await reading(desktop)).top).toBe(desktopBeforeHidden.top)
    await desktop.press('PageDown')
    await expect.poll(matches).toBe(true)
    await expect(dialog.getByText('目前沒有可對齊的內容。')).toBeHidden()
    await sync.press('Enter')
    const independent = await reading(desktop)
    await mobile.press('PageDown')
    await expect(sync).toHaveAttribute('aria-pressed', 'false')
    expect((await reading(desktop)).top).toBe(independent.top)
    if (batch) {
      await button(dialog, '返回區塊順序').click()
      await button(dialog, '修改選取').click()
    }
    await button(dialog, batch ? '取消' : '關閉').click()
    await expect(dialog).toBeHidden()
    await expect(canvas(page).getByRole('heading', { name: '工作站 9' })).toHaveCount(1)
    await expect(canvas(page).getByRole('heading', { name: '活動流程', exact: true })).toHaveCount(
      0,
    )
    expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
  })
}
function canvas(page: Page) {
  return page.frameLocator('iframe[title="編輯畫布"]')
}
async function activate(control: Locator, touch = false) {
  if (touch) await control.tap()
  else await control.press('Enter')
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 內建區塊文案' : '桌面內建區塊文案', () => {
    test.use({
      viewport: { width: touch ? 320 : 1360, height: touch ? 740 : 880 },
      hasTouch: touch,
    })

    test('在預覽中編輯主視覺，插入或重新開啟批次時保留這次的文案', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const draft: SigilDoc = {
        version: 1,
        root: {
          id: 'block-copy-workshop',
          type: 'section',
          children: [{ id: 'programme', type: 'text', tagName: 'h2', content: '工作坊流程' }],
        },
      }
      await page.addInitScript((doc) => {
        if (!localStorage.getItem('sigil-demo-activity-v1'))
          localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
      }, draft)
      await page.goto('/activity/')
      const library = page.locator('.sigil-blocks-panel')
      const libraryToggle = button(page, touch ? '區塊' : '新增區塊')
      const openLibrary = async () => {
        if ((await libraryToggle.getAttribute('aria-expanded')) !== 'true')
          await activate(libraryToggle, touch)
      }
      const preview = page.getByRole('dialog', { name: '區塊預覽', exact: true })
      const title = '冬日版畫工作坊'
      const defaultTitle = '讓每個想法，都能快速成為漂亮頁面'
      const heading = canvas(page).getByRole('heading', { name: title, exact: true })
      const copy = preview.getByRole('region', { name: '這次插入的文案' })
      const field = copy.getByRole('textbox', { name: '主標題', exact: true })
      const openHero = async () => {
        await openLibrary()
        await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('主視覺')
        await activate(button(library, '預覽 Hero 主視覺'), touch)
        await activate(button(preview, '編輯插入文案'), touch)
      }
      await openHero()
      await expect(field).toHaveValue(defaultTitle)
      await field.fill(title)
      await activate(button(preview, touch ? '平板' : '手機'), touch)
      await expect(field).toHaveValue(title)
      await expect(
        preview.frameLocator('iframe').getByRole('heading', { name: title }),
      ).toBeVisible()
      await expect(heading).toHaveCount(0)

      const locate = button(copy, '在預覽定位「主標題」')
      const backToField = button(preview, '返回文案欄位')
      const marked = () => preview.frameLocator('iframe').locator('[data-sigil-preview-current]')
      await activate(locate, touch)
      await expect(marked()).toHaveText(title)
      await expect(backToField).toBeFocused()
      if (touch) await backToField.tap()
      else await backToField.press('Escape')
      await expect(field).toBeFocused()
      await expect(marked()).toHaveCount(0)

      await activate(button(preview, '在頁面預覽'), touch)
      await activate(button(preview, '插入前'), touch)
      await activate(locate, touch)
      await expect(button(preview, '插入後')).toHaveAttribute('aria-pressed', 'true')
      await expect(marked()).toHaveText(title)
      expect(await marked().evaluate((el) => !!el.closest('[data-sigil-incoming-block]'))).toBe(
        true,
      )
      await activate(button(preview, '比較裝置'), touch)
      await activate(locate, touch)
      const frames = preview.locator('.sigil-block-preview-panes iframe')
      await expect(frames).toHaveCount(2)
      const primaryMarker = frames.first().contentFrame().locator('[data-sigil-preview-current]')
      await expect(primaryMarker).toBeInViewport({ ratio: 0.75 })
      for (const i of [0, 1])
        await expect(
          frames.nth(i).contentFrame().locator('[data-sigil-preview-current]'),
        ).toHaveText(title)
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('block-copy-located.png'),
          animations: 'disabled',
        })
      }
      await activate(backToField, touch)
      await expect(field).toBeFocused()
      await expect(field).toHaveValue(title)
      await activate(button(preview, '比較裝置'), touch)
      await activate(button(preview, '在頁面預覽'), touch)
      await expect(heading).toHaveCount(0)

      if (info.project.name === 'chromium') {
        await field.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('built-in-block-copy.png'),
          animations: 'disabled',
        })
      }

      if (!touch) {
        await activate(button(copy, '還原原始文案'))
        await expect(field).toHaveValue(defaultTitle)
        await field.fill(title)
        await activate(button(preview, '插入區塊'))
        await expect(heading).toBeVisible()
        await openHero()
        await expect(field).toHaveValue(defaultTitle)
        await activate(button(preview, '關閉'))
        await expect(heading).toHaveCount(1)
      } else {
        const batch = page.locator('dialog.sigil-block-batch-dialog')
        await activate(button(preview, '加入批次'), touch)
        await activate(button(preview, '核對批次（1）'), touch)
        if (await button(batch, '核對區塊順序').isVisible())
          await activate(button(batch, '核對區塊順序'), touch)
        await expect(batch.getByRole('listitem').filter({ hasText: title })).toHaveCount(1)
        await activate(button(batch, '稍後繼續'), touch)
        await expect(batch).toBeHidden()
        await page.reload()
        await openLibrary()
        await activate(button(library, '繼續批次加入（1）'), touch)
        await expect(batch.getByRole('listitem').filter({ hasText: title })).toHaveCount(1)
        await activate(batch.getByRole('button', { name: /^編輯 Hero 主視覺.*的文案$/ }), touch)
        await expect(batch).toHaveAccessibleName('編輯區塊文案')
        const resumed = batch.getByRole('textbox', { name: '主標題', exact: true })
        await expect(resumed).toHaveValue(title)
        const finalTitle = title + '報名開始'
        await resumed.fill(finalTitle)
        await activate(button(batch, '套用文案'), touch)
        await expect(heading).toHaveCount(0)
        const insert = button(batch, '一次加入')
        await expect(insert).toBeEnabled()
        await activate(insert, touch)
        await expect(batch).toBeHidden()
        await expect(
          canvas(page).getByRole('heading', { name: finalTitle, exact: true }),
        ).toBeVisible()
      }
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })
  })
}

async function selectCard(page: Page, touch = false) {
  const card = canvas(page).locator('article#workshop-card')
  await card.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const box = (await card.boundingBox())!
  if (touch) await page.touchscreen.tap(box.x + 6, box.y + 6)
  else await page.mouse.click(box.x + 6, box.y + 6)
  await expect(card).toHaveAttribute('data-sigil-selected', '1')
}
async function planPositions(list: Locator) {
  return list.locator(':scope > [role="listitem"]').evaluateAll((cards) =>
    cards.map((card) => {
      const rect = card.getBoundingClientRect()
      return {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        bottom: Math.round(rect.bottom),
        name: card.getAttribute('aria-label'),
      }
    }),
  )
}

async function checkPrices(dialog: Locator, mobile: boolean) {
  const frame = dialog.locator('iframe')
  const prices = mobile ? ['免費'] : ['免費', 'NT$990', '聯絡我們']
  await expect(dialog.frameLocator('iframe').getByText('免費', { exact: true })).toBeVisible()
  const measured = await frame.evaluate((iframe: HTMLIFrameElement, prices) => {
    const inner = iframe.contentDocument!
    const host = iframe.getBoundingClientRect()
    const scale = host.width / iframe.offsetWidth
    let clip = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
    for (let el: HTMLElement | null = iframe; el; el = el.parentElement) {
      const style = getComputedStyle(el)
      if (el !== iframe && !/auto|hidden|scroll|clip/.test(style.overflow)) continue
      const rect = el.getBoundingClientRect()
      clip = {
        left: Math.max(clip.left, rect.left),
        top: Math.max(clip.top, rect.top),
        right: Math.min(clip.right, rect.right),
        bottom: Math.min(clip.bottom, rect.bottom),
      }
    }
    return {
      clip,
      scroll: inner.scrollingElement!.scrollTop,
      prices: prices.map((label) => {
        const price = Array.from(inner.querySelectorAll('strong')).find(
          (el) => el.textContent === label,
        )!
        const range = inner.createRange()
        range.selectNodeContents(price)
        const r = range.getBoundingClientRect()
        return {
          label,
          top: host.top + r.top * scale,
          bottom: host.top + r.bottom * scale,
          left: host.left + r.left * scale,
          right: host.left + r.right * scale,
        }
      }),
    }
  }, prices)
  expect(measured.scroll).toBe(0)
  for (const bounds of measured.prices) {
    expect(bounds.top, bounds.label).toBeGreaterThanOrEqual(measured.clip.top)
    expect(bounds.left, bounds.label).toBeGreaterThanOrEqual(measured.clip.left)
    expect(bounds.bottom, bounds.label).toBeLessThanOrEqual(measured.clip.bottom)
    expect(bounds.right, bounds.label).toBeLessThanOrEqual(measured.clip.right)
  }
  await expect(button(dialog, '關閉')).toBeInViewport({ ratio: 1 })
  return measured
}

for (const width of [1440, 375]) {
  const touch = width === 375
  test.describe(width + 'px 區塊預覽', () => {
    test.use({ viewport: { width, height: touch ? 812 : 900 }, hasTouch: touch })

    test('從指令搜尋使用已儲存位置插入分隔線', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const doc: SigilDoc = {
        version: 1,
        root: {
          id: 'saved-target-page',
          type: 'section',
          children: [
            { id: 'morning', type: 'text', tagName: 'h2', content: '上午場' },
            { id: 'afternoon', type: 'text', tagName: 'h2', content: '下午場' },
          ],
        },
      }
      await page.addInitScript(
        (data) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(data)),
        doc,
      )
      await page.goto('/activity/')
      await activate(button(page, touch ? '區塊' : '新增區塊'), touch)
      const library = page.locator('.sigil-blocks-panel')
      const search = library.getByRole('searchbox', { name: '搜尋區塊' })
      await search.fill('horizontal rule')
      await activate(button(library, '預覽 分隔線'), touch)
      const preview = page.getByRole('dialog', { name: '區塊預覽', exact: true })
      await activate(button(preview, '選擇插入目標'), touch)
      const picker = page.getByRole('dialog', { name: '選擇插入目標' })
      await picker.getByRole('searchbox', { name: '搜尋圖層' }).fill('下午場')
      await picker.getByRole('combobox', { name: '插入位置' }).selectOption('before')
      await activate(button(picker, '儲存這個位置'), touch)
      await activate(button(picker, '返回預覽'), touch)
      await activate(button(preview, '關閉'), touch)
      if (touch)
        await activate(button(page.locator('[data-compact-panel="blocks"]'), '關閉面板'), touch)

      await activate(button(page, '搜尋指令'), touch)
      const palette = page.getByRole('dialog', { name: '指令面板' })
      await palette.getByRole('combobox', { name: '搜尋指令' }).fill('下午場')
      const saved = palette.getByRole('option', { name: /^插入於.*下午場.*之前/ })
      await expect(saved).toBeVisible()
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(
            touch ? 'saved-position-search-375.png' : 'saved-position-search-desktop.png',
          ),
          animations: 'disabled',
        })
      }
      if (touch) await saved.tap()
      else await saved.click()
      const placement = library.locator('.sigil-blocks-placement')
      await expect(placement).toContainText('下午場')
      await expect(search).toBeFocused()
      const direction = placement.getByRole('combobox', { name: '插入位置' })
      if (touch) {
        const toggle = placement.getByRole('button', { name: /^插入選項/ })
        await expect(toggle).toHaveAttribute('aria-expanded', 'false')
        await expect(direction).toBeHidden()
        await activate(toggle, touch)
        await expect(direction).toHaveValue('before')
        await expect(placement.locator('option:checked')).toHaveText('此圖層之前')
        await direction.press('Escape')
        await expect(toggle).toBeFocused()
      } else {
        await expect(direction).toHaveValue('before')
        await expect(placement.locator('option:checked')).toHaveText('此圖層之前')
      }
      const children = canvas(page).locator('[data-sigil-id="saved-target-page"] > *')
      await expect(children).toHaveText(['上午場', '下午場'])
      const marked = canvas(page).locator('[data-sigil-insertion-location]')
      if (!touch) await expect(marked).toHaveAttribute('data-sigil-id', 'afternoon')
      await search.fill('horizontal rule')
      await activate(button(library, '插入 分隔線'), touch)
      await expect(children).toHaveText(['上午場', '', '下午場'])
      await expect(canvas(page).getByRole('separator')).toHaveCount(1)
      await expect(marked).toHaveCount(0)
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('以分隔線區隔章節，可點留白選取與更換線條顏色', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const doc: SigilDoc = {
        version: 1,
        root: {
          id: 'divider-page',
          type: 'section',
          children: [
            { id: 'morning', type: 'text', tagName: 'h2', content: '上午場' },
            { id: 'afternoon', type: 'text', tagName: 'h2', content: '下午場' },
          ],
        },
      }
      await page.addInitScript(
        (data) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(data)),
        doc,
      )
      await page.goto('/activity/')
      await activate(button(page, touch ? '區塊' : '新增區塊'), touch)
      const library = page.locator('.sigil-blocks-panel')
      await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('horizontal rule')
      await activate(button(library, '預覽 分隔線'), touch)
      const dialog = page.getByRole('dialog', { name: '區塊預覽', exact: true })
      const sample = dialog.frameLocator('iframe').getByRole('separator')
      const divider = canvas(page).getByRole('separator')
      await expect(sample).toBeVisible()
      await expect(sample).toHaveCSS('background-clip', 'content-box')
      expect(await sample.evaluate((el) => el.getBoundingClientRect().height)).toBe(44)
      await expect(divider).toHaveCount(0)
      await activate(button(dialog, '選擇插入目標'), touch)
      const picker = page.getByRole('dialog', { name: '選擇插入目標' })
      await picker.getByRole('searchbox', { name: '搜尋圖層' }).fill('上午場')
      const results = picker.getByLabel('符合的插入目標')
      const filter = picker.getByRole('checkbox', { name: '只看可插入的容器' })
      await expect(button(picker, '選擇頁尾')).toBeVisible()
      const switchFilter = () => (touch ? filter.locator('..').tap() : filter.press('Space'))
      await switchFilter()
      await expect(button(picker, '使用此目標')).toBeDisabled()
      await expect(picker.getByRole('status')).toContainText('找不到符合的容器')
      await switchFilter()
      await expect(results.getByRole('option', { selected: true })).toHaveAttribute(
        'data-target-id',
        'morning',
      )
      await activate(button(picker, '使用此目標'), touch)
      await dialog.getByRole('combobox', { name: '插入位置' }).selectOption('after')
      await activate(button(dialog, '插入區塊'), touch)
      await expect(divider).toBeVisible()
      await expect(canvas(page).locator('[data-sigil-id="divider-page"] > *')).toHaveText([
        '上午場',
        '',
        '下午場',
      ])

      const morning = canvas(page).getByRole('heading', { name: '上午場' })
      if (touch) await button(page.locator('[data-compact-panel="blocks"]'), '關閉面板').tap()
      const headingBox = (await morning.boundingBox())!
      const box = (await divider.boundingBox())!
      if (touch) {
        await page.touchscreen.tap(headingBox.x + 8, headingBox.y + 8)
        await expect(morning).toHaveAttribute('data-sigil-selected', '1')
        await page.touchscreen.tap(box.x + box.width / 2, box.y + 8)
      } else {
        await page.mouse.click(headingBox.x + 8, headingBox.y + 8)
        await expect(morning).toHaveAttribute('data-sigil-selected', '1')
        await page.mouse.click(box.x + box.width / 2, box.y + 8)
      }
      await expect(divider).toHaveAttribute('data-sigil-selected', '1')
      const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
      const openColor = button(toolbar, '調整背景顏色')
      if (!(await openColor.isVisible())) {
        const more = button(toolbar, '更多元件操作')
        await expect(more).toBeVisible()
        await activate(more, touch)
      }
      await activate(openColor, touch)
      const panel = page.getByRole('group', { name: '調整背景顏色', exact: true })
      await panel.getByRole('textbox', { name: '背景顏色', exact: true }).fill('#334155')
      await activate(button(panel, '套用背景顏色'), touch)
      await expect(divider).toHaveCSS('background-color', 'rgb(51, 65, 85)')
      await expect(divider).toHaveCSS('background-clip', 'content-box')
      if (info.project.name === 'chromium') {
        await info.attach(`divider-${width}`, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      if (!touch) {
        await activate(button(page, '匯出'))
        const exported = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
        await expect(exported.locator('textarea')).toHaveValue(
          /<hr\b[^>]*background-color:\s*#334155/,
        )
        await page.keyboard.press('Escape')
        await activate(button(page, '復原'))
        await expect(divider).toHaveCSS('background-color', 'rgb(148, 163, 184)')
        await activate(button(page, '復原'))
        await expect(divider).toHaveCount(0)
      }
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('重點提示可預覽後插在章節之間，並直接修改提示文字', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const doc: SigilDoc = {
        version: 1,
        root: {
          id: 'callout-page',
          type: 'section',
          children: [
            { id: 'morning', type: 'text', tagName: 'h2', content: '上午場' },
            { id: 'afternoon', type: 'text', tagName: 'h2', content: '下午場' },
          ],
        },
      }
      await page.addInitScript(
        (data) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(data)),
        doc,
      )
      await page.goto('/activity/')
      await activate(button(page, touch ? '區塊' : '新增區塊'), touch)
      const library = page.locator('.sigil-blocks-panel')
      await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('注意事項')
      await activate(button(library, '預覽 重點提示'), touch)
      const dialog = page.getByRole('dialog', { name: '區塊預覽', exact: true })
      const sample = dialog.frameLocator('iframe').getByRole('note')
      const callout = canvas(page).getByRole('note')
      await expect(sample).toContainText('活動提醒')
      await expect(sample).toHaveCSS('border-top-width', '4px')
      await expect(callout).toHaveCount(0)
      await activate(button(dialog, '選擇插入目標'), touch)
      const picker = page.getByRole('dialog', { name: '選擇插入目標' })
      await picker.getByRole('searchbox', { name: '搜尋圖層' }).fill('上午場')
      await expect(
        picker.getByLabel('符合的插入目標').getByRole('option', { selected: true }),
      ).toHaveAttribute('data-target-id', 'morning')
      await activate(button(picker, '使用此目標'), touch)
      await dialog.getByRole('combobox', { name: '插入位置' }).selectOption('after')
      await activate(button(dialog, '插入區塊'), touch)
      await expect(canvas(page).locator('[data-sigil-id="morning"] + aside + h2')).toHaveText(
        '下午場',
      )
      await expect(callout).toBeVisible()
      if (touch) await button(page.locator('[data-compact-panel="blocks"]'), '關閉面板').tap()

      const body = callout.locator('p')
      await body.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      const box = (await body.boundingBox())!
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      if (touch) await page.touchscreen.tap(x, y)
      else await page.mouse.click(x, y)
      const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
      await activate(button(toolbar, '編輯文字'), touch)
      await expect(body).toBeFocused()
      const updated = '請帶報名確認信，從東側入口報到。'
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.insertText(updated)
      await activate(button(page.getByRole('group', { name: '正在編輯文字' }), '完成編輯'), touch)
      await expect(body).toHaveText(updated)
      await expect(callout.locator('strong')).toHaveText('活動提醒')
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('callout-mobile.png'),
          animations: 'disabled',
        })
      if (!touch) {
        await activate(button(page, '匯出'))
        const output = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
        await expect(output.locator('textarea')).toHaveValue(
          /<aside\b[^>]*role="note"[\s\S]*東側入口報到。/,
        )
        await page.keyboard.press('Escape')
        await activate(button(page, '復原'))
        await expect(body).toContainText('十分鐘')
        await activate(button(page, '復原'))
        await expect(callout).toHaveCount(0)
      }
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('單一區塊可比較兩個自訂寬度，切換結果與批次時保留尺寸', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: 812 })
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const original = await canvas(page).locator('body').innerText()
      await activate(button(page, touch ? '區塊' : '新增區塊'), touch)
      const library = page.locator('.sigil-blocks-panel')
      await activate(button(library, '預覽 活動流程'), touch)
      const preview = page.getByRole('dialog', { name: '區塊預覽', exact: true })
      const compare = button(preview, '比較裝置')
      const widthOf = (name: string) =>
        preview.getByRole('region', { name, exact: true }).locator('iframe')
      async function openWidth(title: string, trigger = title) {
        await activate(button(preview, trigger), touch)
        return page.getByRole('dialog', { name: title, exact: true })
      }
      async function applyWidth(control: Locator, width: number) {
        await control.getByRole('spinbutton', { name: '寬度（px）' }).fill(String(width))
        await activate(button(control, '套用'), touch)
        await expect(control).toBeHidden()
      }
      await applyWidth(await openWidth('預覽寬度'), 390)
      await activate(compare, touch)
      await applyWidth(await openWidth('對照寬度'), 420)
      const primary = widthOf('手機 · 390 px')
      const reference = widthOf('手機 · 420 px')
      await expect(primary).toHaveCSS('width', '390px')
      await expect(reference).toHaveCSS('width', '420px')
      if (touch && info.project.name === 'chromium') {
        expect(await preview.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        await page.screenshot({ path: info.outputPath('custom-block-widths-320.png') })
      }
      const previous = button(preview, '上一個結果')
      const next = button(preview, '下一個結果')
      const first = (await previous.getAttribute('aria-disabled')) === 'true'
      await activate(first ? next : previous, touch)
      await expect(primary).toHaveCSS('width', '390px')
      await expect(reference).toHaveCSS('width', '420px')
      await activate(first ? previous : next, touch)
      await expect(preview.locator('.sigil-block-preview-label strong')).toHaveText('活動流程')
      const width = await openWidth('預覽寬度', '預覽寬度 (390 px)')
      await width.getByRole('spinbutton', { name: '寬度（px）' }).press('Escape')
      await expect(width).toBeHidden()
      await expect(preview).toBeVisible()
      await openWidth('預覽寬度', '預覽寬度 (390 px)')
      await applyWidth(width, 481)
      await expect(widthOf('平板 · 481 px')).toHaveCSS('width', '481px')
      await expect(reference).toHaveCSS('width', '420px')
      await activate(button(preview, '在頁面預覽'), touch)
      await expect(widthOf('平板 · 481 px')).toHaveCSS('width', '481px')
      await expect(reference).toHaveCSS('width', '420px')
      await activate(button(preview, '加入批次'), touch)
      await activate(button(preview, '核對批次（1）'), touch)
      const batch = page.locator('dialog.sigil-block-batch-dialog')
      const reviewOrder = button(batch, '核對區塊順序')
      if (await reviewOrder.isVisible()) await activate(reviewOrder, touch)
      await activate(button(batch, '預覽版面'), touch)
      await expect(batch.locator('iframe').first()).toHaveCSS('width', '481px')
      await expect(batch.locator('iframe').last()).toHaveCSS('width', '420px')
      await expect(batch.locator('iframe')).toHaveCount(2)
      expect(await canvas(page).locator('body').innerText()).toBe(original)
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('活動流程可搜尋並預覽寬窄版面，確認後插入三個場次', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      await activate(button(page, touch ? '區塊' : '新增區塊'), touch)
      const library = page.locator('.sigil-blocks-panel')
      await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('event schedule')
      await activate(button(library, '預覽 活動流程'), touch)
      const dialog = page.getByRole('dialog', { name: '區塊預覽', exact: true })
      const compare = button(dialog, '比較裝置')
      await activate(compare, touch)
      const desktop = dialog.getByRole('region', { name: '桌面', exact: true })
      const mobile = dialog.getByRole('region', { name: '手機', exact: true })
      await expect(desktop.locator('iframe')).toHaveCSS('width', '960px')
      await expect(mobile.locator('iframe')).toHaveCSS('width', '375px')
      const desktopBox = (await desktop.boundingBox())!
      const mobileBox = (await mobile.boundingBox())!
      if (touch) {
        expect(desktopBox.x).toBe(mobileBox.x)
        expect(desktopBox.y).toBeGreaterThan(mobileBox.y)
      } else {
        expect(desktopBox.y).toBe(mobileBox.y)
        expect(desktopBox.x).toBeLessThan(mobileBox.x)
      }
      const reference = dialog.getByRole('combobox', { name: '對照裝置' })
      await reference.selectOption('tablet')
      await expect(dialog.locator('iframe[title="平板版面預覽"]')).toHaveCSS('width', '768px')
      await activate(button(dialog, '平板'), touch)
      await expect(reference).toHaveValue(touch ? 'mobile' : 'desktop')
      await expect(compare).toHaveAttribute('aria-pressed', 'true')
      if (info.project.name === 'chromium')
        await info.attach('agenda-device-comparison-' + width, {
          body: await page.screenshot({ animations: 'disabled', caret: 'hide' }),
          contentType: 'image/png',
        })
      await activate(compare, touch)
      await expect(dialog.locator('iframe')).toHaveCount(1)
      for (const [mode, stacked] of [
        ['桌面', false],
        ['手機', true],
      ] as const) {
        await activate(button(dialog, mode), touch)
        const preview = dialog.locator(`iframe[title="${mode}版面預覽"]`)
        await expect(preview).toHaveAttribute('sandbox', 'allow-same-origin')
        const position = await preview.evaluate((frame: HTMLIFrameElement) => {
          const sessions = frame.contentDocument!.querySelectorAll('ul[role=list] > li')
          const item = sessions.item(0)
          const time = item.querySelector('span')!.getBoundingClientRect()
          const title = item.querySelector('h3')!.getBoundingClientRect()
          return {
            count: sessions.length,
            stacked: title.top >= time.bottom,
            timeLeft: time.left,
            titleLeft: title.left,
          }
        })
        expect(position.count).toBe(3)
        expect(position.stacked).toBe(stacked)
        if (stacked) expect(position.titleLeft).toBe(position.timeLeft)
        else expect(position.titleLeft).toBeGreaterThan(position.timeLeft)
        if (info.project.name === 'chromium' && stacked === touch)
          await info.attach('agenda-preview-' + width, {
            body: await page.screenshot({ animations: 'disabled', caret: 'hide' }),
            contentType: 'image/png',
          })
      }
      const heading = canvas(page).getByRole('heading', { name: '活動流程', exact: true })
      await expect(heading).toHaveCount(0)
      await activate(button(dialog, '插入區塊'), touch)
      await expect(dialog).toBeHidden()
      await expect(heading).toBeVisible()
      const inserted = heading.locator('..')
      await expect(inserted.getByRole('listitem')).toHaveCount(3)
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('預覽定價的三種版面，關閉後保留文件、搜尋、釘選和焦點', async ({ page }, info) => {
      await page.goto('/activity/')
      const root = canvas(page).locator('[data-sigil-id="activity-root"]')
      const before = await root.innerHTML()
      await activate(button(page, touch ? '區塊' : '新增區塊'), touch)
      const library = page.locator('.sigil-blocks-panel')
      const search = library.getByRole('searchbox', { name: '搜尋區塊' })
      await search.fill('方案')
      const pinned = button(library, '只看已釘選')
      await activate(button(library, '釘選 ' + pricing), touch)
      await activate(pinned, touch)
      const trigger = button(library, '預覽 ' + pricing)
      await activate(trigger, touch)
      const dialog = page.getByRole('dialog', { name: '區塊預覽', exact: true })
      await expect(dialog).toBeVisible()
      const initialDevice = button(dialog, touch ? '手機' : '桌面')
      await expect(initialDevice).toBeFocused()
      await expect(initialDevice).toHaveAttribute('aria-pressed', 'true')
      const previewPin = button(dialog, '釘選 ' + pricing)
      await expect(previewPin).toHaveAttribute('aria-pressed', 'true')
      await activate(previewPin, touch)
      await expect(previewPin).toHaveAttribute('aria-pressed', 'false')
      await expect(previewPin).toBeFocused()
      await activate(previewPin, touch)
      await expect(previewPin).toHaveAttribute('aria-pressed', 'true')
      await info.attach('initial-prices', {
        body: JSON.stringify(await checkPrices(dialog, touch)),
        contentType: 'application/json',
      })
      const measurements = []
      for (const [mode, pixels, columns] of [
        ['桌面', 960, 3],
        ['平板', 768, 2],
        ['手機', 375, 1],
      ] as const) {
        const modeButton = button(dialog, mode)
        await activate(modeButton, touch)
        await expect(modeButton).toHaveAttribute('aria-pressed', 'true')
        const body = dialog.frameLocator('iframe[title="' + mode + '版面預覽"]').locator('body')
        await expect(body.getByRole('heading', { name: '選擇適合你的成長方案' })).toBeVisible()
        const plans = body.getByRole('list', { name: '方案列表' })
        await expect(plans.locator(':scope > [role="listitem"]')).toHaveCount(3)
        const cards = await planPositions(plans)
        expect(new Set(cards.map((c) => c.x)).size).toBe(columns)
        if (columns === 1) {
          expect(cards[1]!.y).toBeGreaterThan(cards[0]!.bottom)
          expect(cards[2]!.y).toBeGreaterThan(cards[1]!.bottom)
        } else if (columns === 2) {
          expect(cards[1]!.y).toBe(cards[0]!.y)
          expect(cards[2]!.y).toBeGreaterThan(Math.max(cards[0]!.bottom, cards[1]!.bottom))
        } else {
          expect(Math.min(...cards.map((card) => card.bottom))).toBeGreaterThan(
            Math.max(...cards.map((card) => card.y)),
          )
        }
        const logicalWidth = await body.evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
        expect(logicalWidth).toBe(pixels)
        measurements.push({ mode, logicalWidth, cards })
        if (
          info.project.name === 'chromium' &&
          ((touch && mode === '手機') || (!touch && mode === '桌面'))
        ) {
          // The native tap highlight outlives the device switch on Chromium.
          if (touch) await page.waitForTimeout(350)
          await info.attach('pricing-preview-' + width, {
            body: await page.screenshot({ animations: 'disabled', caret: 'hide' }),
            contentType: 'image/png',
          })
        }
      }
      if (touch) {
        for (const control of [
          button(dialog, '手機'),
          button(dialog, '平板'),
          button(dialog, '桌面'),
          button(dialog, '插入區塊'),
          button(dialog, '關閉'),
        ]) {
          const r = (await control.boundingBox())!
          expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(44)
          expect(r.x).toBeGreaterThanOrEqual(0)
          expect(r.x + r.width).toBeLessThanOrEqual(width)
        }
        await button(dialog, '關閉').tap()
      } else {
        await page.keyboard.press('Tab')
        await expect(button(dialog, '預覽寬度')).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(button(dialog, '比較裝置')).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(button(dialog, '編輯插入文案')).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(dialog.getByRole('region', { name: '捲動預覽內容' })).toBeFocused()
        const preview = dialog.frameLocator('iframe[title="手機版面預覽"]')
        const scrollTop = () =>
          preview.locator('body').evaluate((body) => body.ownerDocument.scrollingElement!.scrollTop)
        await page.keyboard.press('PageDown')
        await expect.poll(scrollTop).toBeGreaterThan(0)
        await page.keyboard.press('Home')
        await expect.poll(scrollTop).toBe(0)
        await preview.getByRole('heading', { name: '選擇適合你的成長方案' }).click()
        await page.keyboard.press('Escape')
      }
      await expect(dialog).toHaveCount(0)
      await expect(trigger).toBeFocused()
      await expect(search).toHaveValue('方案')
      await expect(pinned).toHaveAttribute('aria-pressed', 'true')
      expect(await root.innerHTML()).toBe(before)
      if (touch) {
        await page
          .locator('[data-compact-panel="blocks"]')
          .getByRole('button', { name: '關閉面板' })
          .tap()
        await button(page, '更多工具').tap()
      }
      await activate(button(page, '編輯歷程'), touch)
      const history = page.getByRole('dialog', { name: '編輯歷程' })
      await expect(history.getByRole('option')).toHaveCount(1)
      await expect(history.getByRole('option')).toContainText('開啟文件')
      await info.attach('responsive-cards', {
        body: JSON.stringify(measurements),
        contentType: 'application/json',
      })
    })

    test('活動自訂範本可預覽並插在指定位置，內部連結與一次復原都正確', async ({ page }, info) => {
      await page.addInitScript((doc) => {
        if (!localStorage.getItem('sigil-demo-activity-v1'))
          localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
      }, registrationCardPage)
      await page.goto('/activity/')
      await selectCard(page, touch)
      if (touch) await button(page, '更多工具').tap()
      await activate(button(page, '存為範本'), touch)
      const form = page.getByRole('dialog', { name: '存為範本' })
      await form.getByRole('textbox', { name: '範本名稱' }).fill('活動報名卡')
      await form.getByRole('textbox', { name: '分類（選填）' }).fill('活動元件')
      await activate(button(form, '儲存範本'), touch)
      await expect(form.getByRole('status')).toHaveText('已儲存「活動報名卡」。')
      await activate(button(form, '完成'), touch)
      await page.reload()
      await selectCard(page, touch)
      const addHere = button(page, '在此新增區塊')
      if (touch && !(await addHere.isVisible())) await button(page, '更多元件操作').tap()
      await activate(addHere, touch)
      const library = page.locator('.sigil-blocks-panel')
      await expect(library).toContainText('插入於「報名卡」之後')
      const search = library.getByRole('searchbox', { name: '搜尋區塊' })
      await search.fill('活動報名卡')
      await activate(button(library, '預覽 活動報名卡'), touch)
      const dialog = page.getByRole('dialog', { name: '區塊預覽' })
      const rendered = dialog.frameLocator('iframe').locator('article')
      await expect(rendered.getByRole('heading', { name: '報名須知' })).toBeVisible()
      await expect(rendered.locator('a')).toHaveText('閱讀本卡須知')
      const root = canvas(page).locator('[data-sigil-id="workshops"]')
      const ids = () =>
        root
          .locator(':scope > [data-sigil-id]')
          .evaluateAll((els) => els.map((el) => el.getAttribute('data-sigil-id')))
      expect(await ids()).toEqual(['card', 'destination'])
      const position = dialog.getByRole('combobox', { name: '插入位置' })
      await expect(position).toHaveValue('after')
      await position.selectOption('before')
      await expect(button(dialog, '插入區塊')).toHaveAccessibleDescription('插入於「報名卡」之前')
      await activate(button(dialog, '插入區塊'), touch)
      const source = root.locator('#workshop-card')
      const copy = root.locator(':scope > article').first()
      await expect(copy).toHaveAttribute('data-sigil-selected', '1')
      const id = await copy.getAttribute('data-sigil-id')
      expect(await ids()).toEqual([id, 'card', 'destination'])
      const copiedHeading = await copy.locator('h2').getAttribute('id')
      expect(copiedHeading).toBeTruthy()
      expect(copiedHeading).not.toBe('terms')
      await expect(source.locator('a')).toHaveAttribute('href', '#terms')
      await expect(copy.locator('a')).toHaveAttribute('href', '#' + copiedHeading)
      const undo = button(page, '復原')
      if (touch && !(await undo.isVisible())) await button(page, '更多工具').tap()
      await activate(undo, touch)
      expect(await ids()).toEqual(['card', 'destination'])
      await expect(undo).toBeDisabled()
      await info.attach('inserted-position', {
        body: JSON.stringify({ id, copiedHeading, sourceHeading: 'terms' }),
        contentType: 'application/json',
      })
    })
  })
}

for (const width of [320, 375]) {
  test.describe(width + '×568 區塊預覽', () => {
    test.use({ viewport: { width, height: 568 }, hasTouch: true })
    test('短手機初次開啟即可讀到價格，關閉後回到原區塊', async ({ page }, info) => {
      await page.goto('/activity/')
      await button(page, '區塊').tap()
      const library = page.locator('.sigil-blocks-panel')
      await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('方案')
      const trigger = button(library, '預覽 ' + pricing)
      await trigger.tap()
      const dialog = page.getByRole('dialog', { name: '區塊預覽' })
      await expect(button(dialog, '手機')).toHaveAttribute('aria-pressed', 'true')
      await info.attach('initial-prices', {
        body: JSON.stringify(await checkPrices(dialog, true)),
        contentType: 'application/json',
      })
      if (info.project.name === 'chromium') {
        await page.waitForTimeout(350)
        await info.attach(width === 320 ? 'pricing-preview-320' : 'pricing-preview-375-short', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await button(dialog, '關閉').tap()
      await expect(trigger).toBeFocused()
    })
  })
}

test('預覽期間宿主改選、移動或移除原插入目標時，不會落入頁尾', async ({ page }) => {
  await prepareDemo(page)
  await page.goto('/')
  await page.evaluate(
    (doc) => localStorage.setItem('sigil-demo', JSON.stringify(doc)),
    registrationCardPage,
  )
  for (const mutation of ['select', 'move', 'remove'] as const) {
    await button(page, '讀 localStorage').click()
    await selectCard(page)
    await button(page, '在此新增區塊').click()
    const library = page.locator('.sigil-blocks-panel')
    await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('Pricing')
    await button(library, '預覽 ' + pricing).click()
    const dialog = page.getByRole('dialog', { name: '區塊預覽' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('combobox', { name: '插入位置' }).selectOption('before')
    const snapshot = await page.evaluate((mutation) => {
      const app = (window as unknown as { __sigil: SigilApp }).__sigil
      if (mutation === 'select') app.engine.select('destination')
      else if (mutation === 'move') app.engine.move('card', 'destination', 0)
      else app.engine.remove('card')
      return app.toJSON()
    }, mutation)
    if (await dialog.isVisible()) {
      const insert = button(dialog, '插入區塊')
      if (await insert.isEnabled()) await insert.press('Enter')
      if (await dialog.isVisible()) {
        await expect(insert).toBeDisabled()
        await button(dialog, '關閉').click()
      }
    }
    expect(
      await page.evaluate(() => (window as unknown as { __sigil: SigilApp }).__sigil.toJSON()),
    ).toEqual(snapshot)
    await expect(canvas(page).getByRole('list', { name: '方案列表' })).toHaveCount(0)
  }
})

async function screenshotPhotoColors(source: Locator, preview: Locator, png: Buffer) {
  const area = await preview.evaluate((el) => {
    const iframe = el.ownerDocument.defaultView!.frameElement as HTMLIFrameElement
    const host = iframe.getBoundingClientRect()
    const scale = host.width / iframe.offsetWidth
    const rect = el.getBoundingClientRect()
    return {
      x: host.x + scale * rect.x,
      y: host.y + scale * rect.y,
      width: rect.width * scale,
      height: rect.height * scale,
      right: Math.min(host.right, host.x + rect.right * scale),
      bottom: Math.min(host.bottom, host.y + rect.bottom * scale),
    }
  })
  return source.evaluate(
    async (img: HTMLImageElement, { area, png }) => {
      const bytes = Uint8Array.from(atob(png), (ch) => ch.charCodeAt(0))
      const screenshot = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const canvas = img.ownerDocument.createElement('canvas')
      canvas.width = canvas.height = 16
      const brush = canvas.getContext('2d')!
      function mean(image: CanvasImageSource, x: number, y: number, width: number, height: number) {
        brush.drawImage(image, x, y, width, height, 0, 0, 16, 16)
        const data = brush.getImageData(0, 0, 16, 16).data
        return [0, 1, 2].map((channel) => {
          let sum = 0
          for (let i = channel; i < data.length; i += 4) sum += data[i]!
          return Math.round(sum / 256)
        })
      }
      const points = []
      const size = 24
      for (const yFraction of [0.2, 0.65]) {
        for (const xFraction of [0.17, 0.51, 0.84]) {
          const x = Math.round(area.x + (area.right - area.x - size) * xFraction)
          const y = Math.round(area.y + (area.bottom - area.y - size) * yFraction)
          const sx = img.naturalWidth / area.width
          const sy = img.naturalHeight / area.height
          const original = mean(img, (x - area.x) * sx, (y - area.y) * sy, size * sx, size * sy)
          const displayed = mean(screenshot, x, y, size, size)
          points.push({ x, y, original, displayed })
        }
      }
      screenshot.close()
      return points
    },
    { area, png: png.toString('base64') },
  )
}

test('比對畫布版畫與預覽截圖的像素，兩種裝置皆正確繪出已載入的照片', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/activity/')
  const source = canvas(page).getByRole('img')
  await expect(source).toHaveJSProperty('naturalWidth', 1200)
  await expect(source).toHaveJSProperty('naturalHeight', 800)
  const knownURL = await source.evaluate((img: HTMLImageElement) => img.currentSrc)
  const requests: string[] = []
  page.on('request', (req) => {
    if (req.resourceType() === 'image' && /^https?:/.test(req.url())) requests.push(req.url())
  })
  await button(page, '新增區塊').click()
  const library = page.locator('.sigil-blocks-panel')
  await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('圖片')
  await button(library, '預覽 圖片').click()
  const dialog = page.getByRole('dialog', { name: '區塊預覽' })
  const copies = []
  for (const mode of ['桌面', '手機']) {
    await button(dialog, mode).click()
    const image = dialog.frameLocator('iframe[title="' + mode + '版面預覽"]').getByRole('img')
    await expect(image).toBeVisible()
    await expect(image).toHaveJSProperty('naturalWidth', 1200)
    await expect(image).toHaveJSProperty('naturalHeight', 800)
    const png = await page.screenshot({ animations: 'disabled', scale: 'css' })
    const displayed = await screenshotPhotoColors(source, image, png)
    const worst = Math.max(
      ...displayed.flatMap((point) =>
        point.displayed.map((value, i) => Math.abs(value - point.original[i]!)),
      ),
    )
    expect(worst, JSON.stringify(displayed)).toBeLessThanOrEqual(12)
    copies.push({ mode, displayed, worst })
    if (mode === '桌面' && info.project.name === 'chromium') {
      await info.attach('cover-preview-1440', {
        body: png,
        contentType: 'image/png',
      })
    }
  }
  expect(requests.filter((url) => url !== knownURL)).toEqual([])
  await info.attach('cover-pixels', {
    body: JSON.stringify({ sourceSize: [1200, 800], knownURL, copies, requests }),
    contentType: 'application/json',
  })
})
