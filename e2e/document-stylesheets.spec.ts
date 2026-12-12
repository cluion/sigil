import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { findNode, type HistoryEngine } from '@cluion/sigil-core'
import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { openLayerResultOptions, prepareDemo } from './demo-fixture'
import { enforcedPolicy } from './security-policy'

// Comparison frames disable scripts, including Playwright trace snapshot injection.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

for (const touch of [false, true]) {
  test.describe(touch ? '320 px class editing' : 'Keyboard class editing', () => {
    test.use({
      hasTouch: touch,
      viewport: touch ? { width: 320, height: 740 } : { width: 1440, height: 900 },
    })

    test('可先對照單一元件的 CSS 類別草稿，再套用最新預覽', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&button-links')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const originalNode = '[data-sigil-id="button-contact"]'
      const canvas = page.frameLocator('.sigil-canvas-iframe').locator(originalNode)
      await expect(canvas).toBeVisible()
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('button-contact', { attributes: { CLASS: 'legacy', title: 'Contact' } })
        engine.updateStylesheets?.(engine.toJSON().stylesheets, [
          {
            id: 'classes',
            rules: `.legacy { border-radius: 4px; }
              .review-card { border-radius: 26px; background-color: #bfdbfe; }
              @media (max-width: 400px) { .review-card { display: none; } }`,
          },
        ])
        engine.select('button-contact')
      })
      const snapshot = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          return {
            document: engine.toJSON(),
            history: (engine as HistoryEngine).getHistory().entries.length,
          }
        })
      const width = await page
        .locator('.sigil-canvas-iframe')
        .evaluate((frame) => frame.clientWidth)
      const original = await snapshot()
      const toolbar = page.getByRole('toolbar', { name: 'Component actions', exact: true })
      const openActions = toolbar.getByRole('button', {
        name: touch ? 'More component actions' : 'Search component actions',
        exact: true,
      })
      await use(openActions)
      const actionSearch = page.getByRole(touch ? 'searchbox' : 'combobox', {
        name: 'Search component actions',
        exact: true,
      })
      await actionSearch.fill('class names')
      await use(
        page.getByRole(touch ? 'button' : 'option', { name: 'Edit CSS classes', exact: true }),
      )
      const classes = page.locator('.sigil-sdk-props details.sigil-component-classes')
      const names = classes.getByRole('textbox', { name: 'Class names', exact: true })
      await expect(names).toBeFocused()
      await expect(names).toBeInViewport({ ratio: 1 })
      await expect(names).toHaveValue('legacy')
      const show = classes.getByRole('button', { name: 'Preview layout', exact: true })
      const preview = page.getByRole('dialog', { name: 'Preview class changes', exact: true })
      const action = (name: string) => preview.getByRole('button', { name, exact: true })
      const apply = action('Apply classes')
      const before = preview.frameLocator('iframe').first().locator(originalNode)
      const after = preview.frameLocator('iframe').nth(1).locator(originalNode)
      async function setWidth(value: string) {
        await use(preview.locator('.sigil-viewport-width-trigger'))
        const field = page
          .getByRole('dialog', { name: 'Preview width', exact: true })
          .getByRole('spinbutton')
        await field.fill(value)
        await field.press('Enter')
      }
      await expect(show).toBeHidden()
      await names.fill('review-card')
      await use(show)
      await expect(action('After')).toBeFocused()
      await expect(preview.locator('iframe')).toHaveCSS('width', width + 'px')
      await setWidth('420')
      await expect(before).toHaveCSS('border-top-left-radius', '26px')
      await setWidth('390')
      await expect(before).toBeHidden()
      const hidden = preview.getByText('This component is not visible at this size.')
      await expect(hidden).toBeVisible()
      await setWidth('420')
      await expect(hidden).toBeHidden()
      await use(action('Compare both'))
      await expect(before).toHaveCSS('border-top-left-radius', '4px')
      await expect(after).toHaveCSS('border-top-left-radius', '26px')
      await expect(apply).toBeInViewport({ ratio: 1 })
      await use(action('Style differences'))
      const differences = preview.getByRole('region', { name: 'Style differences' })
      await expect(differences.getByRole('row', { name: /border-radius/ })).toContainText('26px')
      await use(action('Close style differences'))
      await use(action('Overlay comparison'))
      await expect(preview.getByRole('slider', { name: 'Overlay divider position' })).toBeVisible()
      await use(action('Compare both'))
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('single-class-preview-320.png'),
          animations: 'disabled',
        })
      expect(await snapshot()).toEqual(original)
      await use(action('Back to class settings'))
      await expect(preview).toBeHidden()
      await expect(names).toBeFocused()
      await expect(names).toHaveValue('review-card')
      if (touch) {
        await use(button(page, 'Back to layers'))
        await use(button(page, 'Search commands'))
        const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
        await palette.getByRole('combobox').fill('Edit CSS classes')
        await use(palette.getByRole('option', { name: 'Edit CSS classes', exact: true }))
        await expect(names).toBeFocused()
        await expect(names).toHaveValue('review-card')
      }
      await use(show)
      await expect(action('Compare both')).toHaveAttribute('aria-pressed', 'true')
      await expect(preview.locator('iframe').last()).toHaveCSS('width', '420px')

      expect(
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          const sheets = engine.toJSON().stylesheets!
          return engine.updateStylesheets?.(sheets, [
            { ...sheets[0]!, rules: sheets[0]!.rules.replace('26px', '32px') },
          ])
        }),
      ).toBe(true)
      await expect(apply).toBeDisabled()
      await expect(
        preview.getByText('The page changed. Go back to refresh the preview.'),
      ).toBeVisible()
      await use(action('Back to class settings'))
      const updated = await snapshot()
      await use(show)
      await expect(after).toHaveCSS('border-top-left-radius', '32px')
      await expect(canvas).toHaveClass('legacy')
      await use(apply)
      await expect(preview).toBeHidden()
      await expect(canvas).toHaveClass('review-card')
      await expect(canvas).toHaveAttribute('title', 'Contact')
      await expect(names).toBeFocused()
      expect((await snapshot()).history).toBe(updated.history + 1)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect(canvas).toHaveClass('legacy')
      expect((await snapshot()).document).toEqual(updated.document)
      expect(errors).toEqual([])
    })

    test('可重用頁面類別、核對草稿並一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source&button-links')
      const component = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-sigil-id="button-contact"]')
      await expect(component).toBeVisible()
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('button-contact', { attributes: { CLASS: 'legacy', type: 'button' } })
        engine.select('button-contact')
      })
      if (touch) await button(page, 'Open component properties').tap()
      const classes = page.locator('.sigil-sdk-props details.sigil-component-classes')
      const summary = classes.locator(':scope > summary')
      await (touch ? summary.tap() : summary.press('Enter'))
      const names = classes.getByRole('textbox', { name: 'Class names', exact: true })
      const apply = classes.getByRole('button', { name: 'Apply classes', exact: true })
      const reuse = classes.getByText('Reuse page classes', { exact: true })
      await (touch ? reuse.tap() : reuse.press('Enter'))
      const search = classes.getByRole('searchbox', { name: 'Search page classes' })
      await search.fill('workshop-heading')
      const existing = classes.getByRole('button', {
        name: 'Add class workshop-heading, 1 component',
      })
      await (touch ? existing.tap() : existing.press('Enter'))
      await expect(names).toHaveValue('legacy workshop-heading')
      const legacy = classes.getByRole('button', { name: 'Remove class legacy', exact: true })
      await (touch ? legacy.tap() : legacy.press('Enter'))
      await expect(names).toHaveValue('workshop-heading')
      await expect(component).toHaveClass('legacy')
      if (info.project.name === 'chromium') {
        await apply.scrollIntoViewIfNeeded()
        await page.screenshot({ path: info.outputPath('component-classes.png') })
      }
      await (touch ? apply.tap() : names.press('Enter'))
      await expect(component).toHaveClass('workshop-heading')
      await expect(names).toBeFocused()
      await expect(names).toHaveValue('workshop-heading')
      expect(await classes.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      await expect(legacy).toHaveCount(0)
      const state = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        return engine.getTree().children?.find((node) => node.id === 'button-contact')
      })
      expect(state).toMatchObject({ className: 'workshop-heading', attributes: { type: 'button' } })
      expect(state?.attributes).not.toHaveProperty('CLASS')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect(component).toHaveClass('legacy')
      await expect(names).toHaveValue('legacy')
      await expect(apply).toBeDisabled()

      await names.fill('preview-draft')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('button-contact', { attributes: { CLASS: 'latest\nfrom-host' } })
      })
      await expect(names).toHaveValue('preview-draft')
      await expect(apply).toBeDisabled()
      await expect(classes.getByRole('status')).toContainText('The class list changed.')
      const discard = classes.getByRole('button', { name: 'Discard changes' })
      await (touch ? discard.tap() : discard.press('Enter'))
      await expect(names).toHaveValue('latest from-host')
      await names.fill('keep-but-cannot-write')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { locked: true })
      })
      await expect(names).toHaveJSProperty('readOnly', true)
      await expect(apply).toBeDisabled()
      await expect(component).toHaveClass(/latest\s+from-host/u)

      await search.fill('workshop-heading')
      const find = classes.getByRole('button', {
        name: 'Find layers using class workshop-heading',
        exact: true,
      })
      expect((await find.boundingBox())?.height).toBeGreaterThanOrEqual(44)
      await (touch ? find.tap() : find.press('Enter'))
      const layerSearch = page.getByRole('searchbox', { name: 'Search layers', exact: true })
      await expect(layerSearch).toBeFocused()
      await expect(layerSearch).toHaveValue('class:workshop-heading')
      await expect(component).toHaveAttribute('data-sigil-selected', '1')
      const matches = page.locator('.sigil-layer-search [data-layer-result]')
      await expect(matches).toHaveCount(1)
      await expect(matches.first()).toHaveAccessibleName(
        /Workshop agenda.*CSS classes workshop-heading/,
      )
      if (info.project.name === 'chromium' && touch) {
        await page.screenshot({ path: info.outputPath('class-usage.png'), animations: 'disabled' })
      }
      await (touch ? matches.first().tap() : matches.first().press('Enter'))
      await expect(layerSearch).toHaveValue('class:workshop-heading')
      await expect(
        page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]'),
      ).toHaveAttribute('data-sigil-selected', '1')
      await layerSearch.fill('agenda class:workshop-heading')
      const removeFilter = button(page, 'Remove CSS class filter workshop-heading')
      await (touch ? removeFilter.tap() : removeFilter.press('Enter'))
      await expect(layerSearch).toHaveValue('agenda')
      await expect(layerSearch).toBeFocused()
      const back = button(page, 'Back to CSS class')
      await (touch ? back.tap() : back.press('Enter'))
      await expect(find).toBeFocused()
      await expect(search).toHaveValue('workshop-heading')
      await expect(names).toHaveValue('keep-but-cannot-write')
      await expect(component).toHaveAttribute('data-sigil-selected', '1')
      expect(errors).toEqual([])
    })

    test('可預覽跨容器的 CSS 類別批次替換並一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const live = page.frameLocator('.sigil-canvas-iframe')
      await expect(live.getByRole('heading', { name: 'Workshop agenda' })).toBeVisible()
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'morning',
              type: 'section',
              name: 'Morning',
              children: [
                {
                  id: 'first-card',
                  type: 'text',
                  tagName: 'p',
                  name: 'Morning card',
                  content: 'Morning workshop',
                  className: 'legacy retained',
                },
              ],
            },
            {
              id: 'afternoon',
              type: 'section',
              name: 'Afternoon',
              children: [
                {
                  id: 'second-card',
                  type: 'text',
                  tagName: 'p',
                  name: 'Afternoon card',
                  content: 'Afternoon workshop',
                  attributes: { CLASS: 'legacy', title: 'Keep this' },
                },
              ],
            },
            {
              id: 'archive',
              type: 'section',
              name: 'Archived',
              locked: true,
              children: [
                {
                  id: 'locked-card',
                  type: 'text',
                  content: 'Archived workshop',
                  className: 'legacy',
                },
              ],
            },
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const first = live.locator('[data-sigil-id="first-card"]')
      const second = live.locator('[data-sigil-id="second-card"]')
      await expect(first).toBeVisible()
      const layers = page.locator('.sigil-sdk-layers')
      const search = layers.getByRole('searchbox', { name: 'Search layers', exact: true })
      await search.fill('class:legacy')
      await openLayerResultOptions(layers, activate)
      await activate(button(page, 'Batch actions'))
      const item = page.getByRole('menuitem', { name: 'Edit CSS classes (2)' })
      await activate(item)
      const dialog = page.getByRole('dialog', { name: 'Edit CSS classes in bulk' })
      const add = dialog.getByRole('textbox', { name: 'Classes to add' })
      const remove = dialog.getByRole('textbox', { name: 'Classes to remove' })
      const apply = dialog.getByRole('button', { name: 'Apply classes', exact: true })
      await expect(add).toBeFocused()
      await expect(apply).toBeDisabled()
      await add.fill('legacy')
      await remove.fill('legacy')
      await expect(add).toHaveAttribute('aria-invalid', 'true')
      await expect(apply).toBeDisabled()
      await add.fill('workshop-cover workshop-heading')
      await expect(
        dialog.getByText(/2 of 2 selected layers will change.*1 locked layer/),
      ).toBeVisible()
      const changes = dialog.getByRole('list', { name: 'Class changes' })
      await expect(changes.getByRole('listitem')).toHaveCount(2)
      await expect(changes.getByRole('listitem').first()).toContainText(
        'retained workshop-cover workshop-heading',
      )
      await expect(first).toHaveClass('legacy retained')
      await expect(second).toHaveClass('legacy')
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('bulk-css-class-changes.png'),
          animations: 'disabled',
        })
      }
      await activate(dialog.getByRole('button', { name: 'Preview layout' }))
      const sampled = dialog.frameLocator('iframe').first().locator('[data-sigil-id="first-card"]')
      await expect(sampled).toHaveClass('legacy retained')
      await expect(sampled).toHaveCSS('border-top-left-radius', '0px')
      await activate(dialog.getByRole('button', { name: 'After', exact: true }))
      await expect(sampled).toHaveClass('retained workshop-cover workshop-heading')
      await expect(sampled).toHaveCSS('border-top-left-radius', '12px')
      await expect(first).toHaveCSS('border-top-left-radius', '0px')
      await expect(dialog.getByText('This component is not visible at this size.')).toBeHidden()
      await dialog
        .getByRole('combobox', { name: 'Preview device', exact: true })
        .selectOption('mobile')
      await expect(sampled).toHaveCSS('letter-spacing', '2px')
      await activate(dialog.getByRole('button', { name: 'Compare both', exact: true }))
      await expect(
        dialog.frameLocator('iframe').nth(0).locator('[data-sigil-id="first-card"]'),
      ).toHaveClass('legacy retained')
      await expect(
        dialog.frameLocator('iframe').nth(1).locator('[data-sigil-id="first-card"]'),
      ).toHaveClass('retained workshop-cover workshop-heading')
      await expect(apply).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('bulk-css-classes.png'),
          animations: 'disabled',
        })
      }
      await activate(dialog.getByRole('button', { name: 'Back to class settings' }))
      await expect(add).toHaveValue('workshop-cover workshop-heading')
      await expect(remove).toHaveValue('legacy')
      await activate(apply)
      await expect(dialog).toBeHidden()
      await expect(first).toHaveClass('retained workshop-cover workshop-heading')
      await expect(second).toHaveClass('workshop-cover workshop-heading')
      await expect(second).toHaveAttribute('title', 'Keep this')
      await expect(live.locator('[data-sigil-id="locked-card"]')).toHaveClass('legacy')
      await expect(search).toHaveValue('class:legacy')
      await expect(page.getByText(/Updated CSS classes: 2/)).toBeVisible()
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect(first).toHaveClass('legacy retained')
      await expect(second).toHaveClass('legacy')
      expect(errors).toEqual([])
    })

    test('replaces reviewed exact CSS values across stylesheets in one edit', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="art-photo"]')
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      const original = [
        {
          id: 'cover-styles',
          rules: [
            '/* Leave border-radius: 12px in this note. */',
            '.workshop-cover, .sample-cover { border-radius: 12px /* shared radius */ !important; }',
            '.keep-radius { border-radius: 12px; }',
            '.mixed-radius { border-radius: 12px 24px; margin: 12px; }',
          ].join('\r\n'),
        },
        {
          id: 'phone-cover',
          rules: [
            '@media (max-width: 480px) {',
            '  .workshop-cover { border-radius: 12px ! important; }',
            '}',
          ].join('\n'),
        },
      ]
      await page.evaluate((sheets) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.updateStylesheets!(engine.toJSON().stylesheets, sheets)
      }, original)
      const read = () =>
        page.evaluate(
          () => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets,
        )
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Search commands'))
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      await palette.getByRole('combobox').fill('Document stylesheets')
      await activate(palette.getByRole('option', { name: /^Document stylesheets/ }))
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const replace = dialog.locator('details.sigil-sheet-value-replace')
      await activate(replace.locator('summary'))
      await replace.getByRole('combobox', { name: 'CSS property' }).selectOption('border-radius')
      await replace.getByRole('textbox', { name: 'Current value (exact match)' }).fill('12px')
      const newValue = replace.getByRole('textbox', { name: 'New value' })
      const find = button(page, 'Find matches')
      const stage = button(page, 'Stage changes')
      await newValue.fill('28px; opacity: 0')
      await activate(find)
      await expect(newValue).toHaveAttribute('aria-invalid', 'true')
      await expect(stage).toBeDisabled()
      const choose = replace.getByRole('checkbox')
      await expect(choose).toHaveCount(3)
      const sheetName = dialog.getByRole('textbox', { name: 'Stylesheet name' })
      await sheetName.fill('cover-styles-edited')
      await expect(stage).toBeDisabled()
      await expect(replace.getByRole('status')).toHaveText(
        'The CSS draft changed. Find matches again.',
      )
      await sheetName.fill(original[0]!.id)
      await newValue.fill('28px')
      await activate(find)
      const retained = replace.getByRole('checkbox', { name: /\.keep-radius/ })
      if (touch) await retained.tap()
      else await retained.press('Space')
      await expect(retained).not.toBeChecked()
      await expect(replace.getByRole('status')).toHaveText('2 of 3 selected')
      await expect(replace.getByRole('checkbox', { name: /\.mixed-radius/ })).toHaveCount(0)
      await expect(replace.getByText('@media (max-width: 480px)', { exact: true })).toBeVisible()
      if (info.project.name === 'chromium') {
        if (touch)
          await replace.locator('summary').evaluate((el) => el.scrollIntoView({ block: 'start' }))
        await page.screenshot({
          path: info.outputPath('stylesheet-bulk-replace.png'),
          animations: 'disabled',
        })
      }

      await activate(stage)
      await expect(replace).not.toHaveAttribute('open')
      expect(await read()).toEqual(original)
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      await activate(button(page, 'Undo draft change'))
      await expect(button(page, 'Apply stylesheets')).toBeDisabled()
      await activate(button(page, 'Redo draft change'))
      await activate(button(page, 'Preview layout'))
      const sample = dialog
        .frameLocator('.sigil-page-stylesheets-preview iframe')
        .locator('[data-sigil-id="art-photo"]')
      const device = dialog.getByRole('combobox', { name: 'Preview device' })
      for (const size of ['desktop', 'mobile']) {
        await device.selectOption(size)
        await expect(sample).toHaveCSS('border-top-left-radius', '28px')
        await activate(button(page, 'Before'))
        await expect(sample).toHaveCSS('border-top-left-radius', '12px')
        await activate(button(page, 'Draft'))
      }
      await activate(button(page, 'Apply stylesheets'))
      await expect(dialog).toBeHidden()
      const expected = [
        { ...original[0], rules: original[0]!.rules.replace('12px /* shared', '28px /* shared') },
        {
          ...original[1],
          rules: original[1]!.rules.replace('12px ! important', '28px ! important'),
        },
      ]
      expect(await read()).toEqual(expected)
      await expect(live).toHaveCSS('border-top-left-radius', '28px')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await read()).toEqual(original)
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      expect(errors).toEqual([])
    })

    test('從元件類別直接查找規則、改名和使用圖層，保留草稿', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const component = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-sigil-id="art-photo"]')
      await expect(component).toHaveClass('workshop-cover')
      const before = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const root = engine.getTree().id
        engine.insert(root, {
          id: 'second-use',
          type: 'text',
          content: 'Another cover',
          className: 'workshop-cover',
        })
        engine.insert(root, {
          id: 'different-class',
          type: 'text',
          content: 'Different class',
          className: 'workshop-cover-other',
        })
        engine.select('art-photo')
        return engine.toJSON()
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const search = page.getByRole('searchbox', { name: 'Search layers', exact: true })
      await search.fill('Workshop')
      if (touch) {
        await activate(button(page, 'Search commands'))
        const command = page.getByRole('combobox', { name: 'Search commands' })
        await command.fill('Open component properties')
        await activate(page.getByRole('option', { name: /^Open component properties/ }))
      }
      const classes = page.locator('.sigil-sdk-props details.sigil-component-classes')
      await activate(classes.locator(':scope > summary'))
      const names = classes.getByRole('textbox', { name: 'Class names', exact: true })
      await names.fill('workshop-cover mobile:accent')
      const pending = classes.getByRole('button', {
        name: 'Inspect class mobile:accent',
        exact: true,
      })
      const pendingPanel = classes.getByRole('region', { name: 'mobile:accent', exact: true })
      await activate(pending)
      await expect(pending).toHaveAttribute('aria-expanded', 'true')
      await expect(pendingPanel.getByRole('status')).toHaveText(
        '0 components · Pending on this component',
      )
      await expect(
        pendingPanel.getByRole('button', { name: 'Find layers using class mobile:accent' }),
      ).toBeHidden()
      const pendingRules = pendingPanel.getByRole('button', {
        name: 'Find CSS rules for class mobile:accent',
      })
      await expect(pendingRules).toBeFocused()
      if (touch) await activate(pendingPanel.getByRole('button', { name: 'Close', exact: true }))
      else await page.keyboard.press('Escape')
      await expect(pendingPanel).toBeHidden()
      await expect(pending).toBeFocused()
      await expect(pending).toBeInViewport()

      const inspect = classes.getByRole('button', {
        name: 'Inspect class workshop-cover',
        exact: true,
      })
      const details = classes.getByRole('region', { name: 'workshop-cover', exact: true })
      await activate(inspect)
      await expect(details.getByRole('status')).toHaveText('2 components')
      await expect(classes.getByRole('searchbox', { name: 'Search page classes' })).toBeHidden()
      const layers = details.getByRole('button', { name: 'Find layers using class workshop-cover' })
      const rules = details.getByRole('button', { name: 'Find CSS rules for class workshop-cover' })
      const rename = details.getByRole('button', { name: 'Rename CSS class workshop-cover' })
      await expect(layers).toBeFocused()
      if (info.project.name === 'chromium') {
        await details.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('inspect-assigned-class.png'),
          animations: 'disabled',
        })
      }
      if (touch) expect((await rules.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      else {
        await page.keyboard.press('Tab')
        await expect(rules).toBeFocused()
      }
      await activate(rules)
      const stylesheets = page.getByRole('dialog', { name: 'Document stylesheets' })
      const className = stylesheets.getByRole('searchbox', { name: 'Class name', exact: true })
      await expect(className).toBeFocused()
      await expect(className).toHaveValue('workshop-cover')
      await activate(stylesheets.getByRole('button', { name: 'Cancel', exact: true }))
      await expect(rules).toBeFocused()
      await expect(names).toHaveValue('workshop-cover mobile:accent')

      await activate(rename)
      const renameDialog = page.getByRole('dialog', { name: 'Rename CSS class', exact: true })
      await expect(renameDialog.getByRole('textbox', { name: 'New class name' })).toBeFocused()
      await activate(renameDialog.getByRole('button', { name: 'Cancel', exact: true }))
      await expect(rename).toBeFocused()
      await activate(layers)
      await expect(search).toHaveValue('class:workshop-cover')
      await expect(search).toBeFocused()
      await expect(page.locator('.sigil-layer-search [data-layer-result]')).toHaveCount(2)
      await expect(component).toHaveAttribute('data-sigil-selected', '1')
      const back = button(page, 'Back to CSS class')
      if (touch) expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await activate(page.locator('.sigil-layer-search [data-layer-result="second-use"]'))
      const other = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-sigil-id="second-use"]')
      await expect(other).toHaveAttribute('data-sigil-selected', '1')
      await activate(back)
      await expect(back).toBeHidden()
      await expect(page.locator('.sigil-layer-search-input')).toHaveValue('Workshop')
      await expect(component).toHaveAttribute('data-sigil-selected', '1')
      await expect(layers).toBeFocused()
      await expect(names).toHaveValue('workshop-cover mobile:accent')
      expect(
        await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON()),
      ).toEqual(before)
      expect(errors).toEqual([])
    })

    test('從選取元件查找 CSS 規則、草稿與斷點', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator('[data-sigil-id="heading"]')).toBeVisible()
      const width = await canvas
        .locator('html')
        .evaluate((html) => html.ownerDocument.defaultView!.innerWidth)
      const currentRule = 'section.showcase > p.sample, #featured-card[class~="sample"]'
      const source = [
        '#featured-card { padding: 8px; }',
        `@media (max-width: ${width}px) {`,
        `  ${currentRule} {`,
        '    border-radius: 12px;',
        '    border-radius: /* main */ 16px /* keep */ ! /* priority */ important /* trailing */',
        '  }',
        '}',
        `@media (min-width: ${width + 10}px) { .sample { border-radius: 24px; } }`,
        '.elsewhere .sample { border-radius: 40px; }',
        '.sample:unrecognized-sigil-state { color: coral; }',
      ].join('\n')
      const original = await page.evaluate((rules) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'showcase',
              type: 'section',
              className: 'showcase',
              children: [
                {
                  id: 'earlier',
                  type: 'text',
                  tagName: 'p',
                  content: 'Earlier card',
                  className: 'sample',
                },
                {
                  id: 'featured',
                  type: 'text',
                  tagName: 'p',
                  name: 'Featured card',
                  content: 'Featured card',
                  attributes: { id: 'featured-card' },
                  className: 'sample',
                },
              ],
            },
          ],
        })
        engine.updateStylesheets?.(engine.toJSON().stylesheets, [{ id: 'workshop', rules }])
        engine.select('featured')
        return engine.toJSON()
      }, source)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const featured = canvas.locator('[data-sigil-id="featured"]')
      await expect(featured).toHaveCSS('border-top-left-radius', '16px')
      if (touch) await activate(button(page, 'Open component properties'))
      const classes = page.locator('.sigil-sdk-props details.sigil-component-classes')
      await activate(classes.locator(':scope > summary'))
      const trigger = classes.getByRole('button', { name: 'Edit document stylesheets' })
      await activate(trigger)
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const mode = dialog.getByRole('combobox', { name: 'Search mode' })
      await expect(mode).toHaveValue('component')
      await expect(dialog.getByText(`Featured card · ${width} px canvas`)).toBeVisible()
      const search = dialog.getByRole('searchbox', {
        name: 'Filter by selector, property or value',
      })
      await expect(search).toBeFocused()
      const results = dialog.locator('.sigil-stylesheet-search-results button')
      await expect(results).toHaveCount(3)
      await expect(results.nth(1)).toContainText('Media query matches')
      await expect(results.nth(2)).toContainText('Outside the media query')
      await expect(results.first()).toContainText('#featured-card')
      await search.fill('border-radius 16px')
      await expect(results).toHaveCount(1)
      await expect(results.first()).toContainText(currentRule)
      await expect(results.first()).toContainText('border-radius: 16px')
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('component-css-rules.png'),
          animations: 'disabled',
        })
      }
      if (touch) await results.first().tap()
      else {
        await search.press('ArrowDown')
        await expect(results.first()).toBeFocused()
        await results.first().press('Enter')
      }
      const rules = dialog.getByRole('textbox', { name: 'CSS rules', exact: true })
      await expect(rules).toBeFocused()
      expect(
        await rules.evaluate((field: HTMLTextAreaElement) =>
          field.value.slice(field.selectionStart, field.selectionEnd),
        ),
      ).toBe(currentRule)
      await activate(dialog.getByRole('button', { name: 'Preview selector', exact: true }))
      const preview = dialog.frameLocator('iframe').locator('[data-sigil-id="featured"]')
      await expect(preview).toHaveAttribute('data-sigil-preview-current', '')
      await expect(preview).toHaveCSS('border-top-left-radius', '16px')
      expect(await preview.evaluate((el) => el.ownerDocument.defaultView!.innerWidth)).toBe(width)
      await activate(dialog.getByRole('button', { name: 'Compare rule breakpoint', exact: true }))
      const comparison = dialog.getByRole('group', {
        name: 'Rule breakpoint comparison',
        exact: true,
      })
      const atWidth = (px: number) =>
        comparison
          .getByRole('region', { name: `${px} px`, exact: true })
          .frameLocator('iframe')
          .locator('[data-sigil-id="featured"]')
      await expect(atWidth(width)).toHaveAttribute('data-sigil-preview-current', '')
      await expect(atWidth(width + 1)).toHaveAttribute('data-sigil-preview-current', '')
      await expect(atWidth(width + 1)).toHaveCSS('border-top-left-radius', '0px')
      await activate(dialog.getByRole('button', { name: 'Back to CSS editor', exact: true }))
      await activate(dialog.getByRole('button', { name: 'Edit property values', exact: true }))
      const propertyEditor = dialog.getByRole('region', { name: 'Edit property values' })
      await expect(propertyEditor.getByText(currentRule, { exact: true })).toBeVisible()
      await expect(
        propertyEditor.getByRole('textbox', { name: 'Corner radius · Declaration 1' }),
      ).toHaveValue('12px')
      const radius = propertyEditor.getByRole('textbox', { name: 'Corner radius · Declaration 2' })
      await expect(radius).toHaveValue('16px')
      await radius.fill('26px')
      const removeRadius = propertyEditor.getByRole('button', {
        name: 'Remove Corner radius · Declaration 2',
      })
      const restoreRadius = propertyEditor.getByRole('button', {
        name: 'Restore Corner radius · Declaration 2',
      })
      await activate(removeRadius)
      await expect(radius).toBeDisabled()
      await expect(restoreRadius).toBeFocused()
      await expect(
        propertyEditor.getByRole('status').filter({ hasText: 'Marked for removal' }),
      ).toBeVisible()
      await activate(restoreRadius)
      await expect(radius).toBeEnabled()
      await expect(radius).toHaveValue('26px')
      await activate(removeRadius)
      const stage = propertyEditor.getByRole('button', { name: 'Stage property changes' })
      const add = propertyEditor.getByRole('button', { name: 'Add property', exact: true })
      const additions = propertyEditor.locator('.sigil-sheet-declaration-addition')
      await activate(add)
      const paddingProperty = additions.nth(0).getByRole('combobox', { name: 'Property' })
      const padding = additions.nth(0).getByRole('textbox', { name: 'Value' })
      await expect(paddingProperty).toBeFocused()
      await expect(paddingProperty.getByRole('option', { name: 'Corner radius' })).toHaveCount(0)
      await paddingProperty.selectOption('padding')
      await expect(stage).toBeDisabled()
      await activate(results.first())
      await expect(padding).toBeFocused()
      await padding.fill('14px')
      await activate(add)
      const opacityProperty = additions.nth(1).getByRole('combobox', { name: 'Property' })
      const opacity = additions.nth(1).getByRole('textbox', { name: 'Value' })
      await expect(
        opacityProperty.getByRole('option', { name: 'Padding', exact: true }),
      ).toHaveJSProperty('disabled', true)
      await opacityProperty.selectOption('opacity')
      await opacity.fill('0.75; padding: 0')
      await expect(opacity).toHaveAttribute('aria-invalid', 'true')
      await expect(stage).toBeDisabled()
      await opacity.fill('0.75')
      await activate(add)
      await activate(additions.nth(2).getByRole('button', { name: /^Remove / }))
      await expect(additions).toHaveCount(2)
      await expect(add).toBeFocused()
      await expect(stage).toBeEnabled()
      if (info.project.name === 'chromium') {
        await restoreRadius.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('remove-css-declaration.png'),
          animations: 'disabled',
        })
      }
      await activate(stage)
      await expect(rules).toBeFocused()
      const staged = source.replace(
        'border-radius: /* main */ 16px /* keep */ ! /* priority */ important /* trailing */',
        '/* main */ /* keep */ /* priority */ /* trailing */\n    padding: 14px;\n    opacity: 0.75;',
      )
      await expect(rules).toHaveValue(staged)
      await expect(results).toHaveCount(0)
      await search.fill('border-radius 12px')
      await expect(results).toHaveCount(1)
      await expect(results.first()).toContainText('border-radius: 12px')
      await expect(featured).toHaveCSS('border-top-left-radius', '16px')
      await expect(featured).toHaveCSS('padding-top', '8px')
      await activate(dialog.getByRole('button', { name: 'Preview selector', exact: true }))
      await expect(preview).toHaveAttribute('data-sigil-preview-current', '')
      await expect(preview).toHaveCSS('border-top-left-radius', '12px')
      await expect(preview).toHaveCSS('padding-top', '14px')
      await expect(preview).toHaveCSS('opacity', '0.75')
      await activate(dialog.getByRole('button', { name: 'Before', exact: true }))
      await expect(preview).toHaveCSS('border-top-left-radius', '16px')
      await expect(preview).toHaveCSS('padding-top', '8px')
      await activate(dialog.getByRole('button', { name: 'Apply stylesheets', exact: true }))
      await expect(trigger).toBeFocused()
      await expect(featured).toHaveCSS('border-top-left-radius', '12px')
      await expect(featured).toHaveCSS('opacity', '0.75')
      expect(
        await page.evaluate(
          () =>
            (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets?.[0]
              ?.rules,
        ),
      ).toBe(staged)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect(featured).toHaveCSS('border-top-left-radius', '16px')
      expect(
        await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON()),
      ).toEqual(original)
      expect(errors).toEqual([])
    })

    test('可修改 CSS 選擇器並對照套用前後相符的元件', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator('[data-sigil-id="heading"]')).toBeVisible()
      const originalSelector = '.first, .shared'
      const source = [
        '.audit { opacity: 0.8; }',
        '@media (min-width: 1px) {',
        `  ${originalSelector}  { border-radius: 6px; border-radius: /* keep */ 16px !important; filter: blur(1px); padding-left: 2vw; }`,
        '}',
      ].join('\r\n')
      await page.evaluate((rules) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            { id: 'first', type: 'text', tagName: 'p', content: 'First card', className: 'first' },
            {
              id: 'second',
              type: 'text',
              tagName: 'p',
              content: 'Second card',
              className: 'second',
            },
            {
              id: 'shared',
              type: 'text',
              tagName: 'p',
              content: 'Shared card',
              className: 'shared',
            },
          ],
        })
        engine.updateStylesheets?.(engine.toJSON().stylesheets, [{ id: 'workshop', rules }])
      }, source)
      const liveFirst = canvas.locator('[data-sigil-id="first"]')
      const liveSecond = canvas.locator('[data-sigil-id="second"]')
      await expect(liveFirst).toHaveCSS('border-top-left-radius', '16px')
      await expect(liveSecond).toHaveCSS('border-top-left-radius', '0px')
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Document stylesheets')
      await activate(page.getByRole('option', { name: /^Document stylesheets/ }))
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      await activate(dialog.locator('.sigil-stylesheet-search > summary'))
      const search = dialog.getByRole('searchbox', { name: 'Search stylesheets' })
      const result = dialog.locator('.sigil-stylesheet-search-results button').first()
      const edit = dialog.getByRole('button', { name: 'Edit property values', exact: true })
      const properties = dialog.getByRole('region', { name: 'Edit property values' })
      const editSelector = properties.getByRole('button', { name: 'Edit selector', exact: true })
      const selector = properties.getByRole('textbox', { name: 'Selector', exact: true })
      const stage = properties.getByRole('button', { name: 'Stage property changes' })
      const rules = dialog.getByRole('textbox', { name: 'CSS rules', exact: true })
      const undo = dialog.getByRole('button', { name: 'Undo draft change', exact: true })
      const redo = dialog.getByRole('button', { name: 'Redo draft change', exact: true })

      await search.fill('16px')
      await activate(result)
      await activate(edit)
      await activate(editSelector)
      await expect(selector).toBeFocused()
      await expect(selector).toHaveValue(originalSelector)
      for (const invalid of ['p, [', '.second {}', '.second /* open']) {
        await selector.fill(invalid)
        await expect(selector).toHaveAttribute('aria-invalid', 'true')
        await expect(stage).toBeDisabled()
      }
      await activate(properties.getByRole('button', { name: 'Restore selector' }))
      await expect(editSelector).toBeFocused()
      await activate(editSelector)
      await expect(selector).toHaveValue(originalSelector)
      const next = '.second,\n    .unmatched, .shared'
      await selector.fill(next)
      await expect(selector).toHaveAttribute('aria-invalid', 'false')
      const effectiveRadius = properties.getByRole('textbox', {
        name: 'Corner radius · Declaration 2',
        exact: true,
      })
      await effectiveRadius.fill('24px')
      if (info.project.name === 'chromium') {
        await selector.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('edit-css-selector.png'),
          animations: 'disabled',
        })
      }
      await activate(stage)
      await expect(rules).toBeFocused()
      await expect(liveFirst).toHaveCSS('border-top-left-radius', '16px')
      await activate(undo)
      await expect(rules).toHaveValue(source.replaceAll('\r\n', '\n'))
      await activate(redo)
      await expect(rules).toHaveValue(
        source.replaceAll('\r\n', '\n').replace(originalSelector, next).replace('16px', '24px'),
      )

      // Editing an earlier rule and reselecting the changed rule keeps its Before selector.
      await search.fill('0.8')
      await activate(result)
      await activate(edit)
      await properties.getByRole('textbox', { name: 'Opacity' }).fill('0.85')
      await activate(stage)
      await search.fill('24px')
      await activate(result)
      await activate(edit)
      await activate(editSelector)
      await expect(selector).toHaveValue(next)
      const draftSelector = '.second,\n    .another, .shared'
      await selector.fill(draftSelector)
      await activate(stage)
      await expect(rules).toHaveValue(
        source
          .replaceAll('\r\n', '\n')
          .replace('0.8', '0.85')
          .replace(originalSelector, draftSelector)
          .replace('16px', '24px'),
      )
      await activate(dialog.getByRole('button', { name: 'Preview selector', exact: true }))
      const matches = dialog.getByRole('region', { name: 'Matching components' })
      const preview = dialog.frameLocator('iframe')
      const first = preview.locator('[data-sigil-id="first"]')
      const second = preview.locator('[data-sigil-id="second"]')
      await expect(matches.getByRole('status')).toContainText('Second card')
      await expect(second).toHaveAttribute('data-sigil-preview-current', '')
      await expect(second).toHaveCSS('border-top-left-radius', '24px')
      await expect(first).toHaveCSS('border-top-left-radius', '0px')
      await activate(dialog.getByRole('button', { name: 'Before', exact: true }))
      await expect(matches.getByText(originalSelector, { exact: true })).toBeVisible()
      await expect(matches.getByRole('status')).toContainText('First card')
      await expect(first).toHaveAttribute('data-sigil-preview-current', '')
      await expect(first).toHaveCSS('border-top-left-radius', '16px')
      await expect(second).toHaveCSS('border-top-left-radius', '0px')
      const compare = dialog.getByRole('button', { name: 'Compare draft', exact: true })
      const single = dialog.getByRole('button', { name: 'Back to single preview', exact: true })
      const initialWidth = await first.evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
      await activate(compare)
      const comparison = dialog.getByRole('group', { name: 'Before and draft comparison' })
      const beforePane = comparison.getByRole('region', { name: 'Before', exact: true })
      const draftPane = comparison.getByRole('region', { name: 'Draft', exact: true })
      const component = (pane: Locator, id: string) =>
        pane.frameLocator('iframe').locator(`[data-sigil-id="${id}"]`)
      const widthOf = (pane: Locator) =>
        pane
          .locator('iframe')
          .evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth)
      const beforeFirst = component(beforePane, 'first')
      const draftFirst = component(draftPane, 'first')
      const beforeSecond = component(beforePane, 'second')
      const draftSecond = component(draftPane, 'second')
      await expect(beforePane.getByText(originalSelector, { exact: true })).toBeVisible()
      await expect(draftPane.getByText(/\.second,\s+\.another/)).toBeVisible()
      await expect(beforeFirst).toHaveAttribute('data-sigil-preview-current', '')
      await expect(draftFirst).toHaveAttribute('data-sigil-preview-current', '')
      await expect(draftPane.getByRole('status')).toContainText('Selector does not match here')
      await expect
        .poll(() => Promise.all([widthOf(beforePane), widthOf(draftPane)]))
        .toEqual([initialWidth, initialWidth])
      const scope = matches.getByRole('combobox', { name: 'Match scope', exact: true })
      await expect(scope).toHaveValue('all')
      await expect(scope.getByRole('option')).toHaveText([
        'All matches (3)',
        'Changed matches (2)',
        'New matches (1)',
        'No longer matches (1)',
        'Matches both (1)',
      ])
      await scope.selectOption('changed')
      await expect(matches.getByRole('status')).toContainText('1 of 2')
      await activate(matches.getByRole('button', { name: 'Next component' }))
      await expect(matches.getByRole('status')).toContainText('2 of 2 · Second card')
      await activate(matches.getByRole('button', { name: 'Jump to component' }))
      const jump = matches.getByRole('search', { name: 'Jump to component' })
      const jumpQuery = jump.getByRole('searchbox', { name: 'Search matching components' })
      await jumpQuery.fill('Shared card')
      await expect(jump.getByRole('status')).toHaveText('No matching components.')
      await jumpQuery.fill('First')
      await activate(jump.getByRole('button', { name: 'First card', exact: true }))
      await expect(matches.getByRole('status')).toContainText('1 of 2 · First card')
      await scope.selectOption('shared')
      await expect(component(beforePane, 'shared')).toHaveAttribute(
        'data-sigil-preview-current',
        '',
      )
      await expect(component(draftPane, 'shared')).toHaveAttribute('data-sigil-preview-current', '')
      await scope.selectOption('removed')
      await expect(beforeFirst).toHaveAttribute('data-sigil-preview-current', '')
      await expect(draftFirst).toHaveAttribute('data-sigil-preview-current', '')
      await scope.selectOption('added')
      await expect(beforeSecond).toHaveAttribute('data-sigil-preview-current', '')
      await expect(draftSecond).toHaveAttribute('data-sigil-preview-current', '')
      await expect(beforePane.getByRole('status')).toContainText('Selector does not match here')
      await expect(draftPane.getByRole('status')).toContainText('Selector matches here')
      await expect(beforeSecond).toHaveCSS('border-top-left-radius', '0px')
      await expect(draftSecond).toHaveCSS('border-top-left-radius', '24px')
      const computedToggle = dialog.getByText('Computed style comparison', { exact: true })
      await activate(computedToggle)
      const table = dialog.getByRole('table', { name: 'Computed styles', exact: true })
      const styleSearch = dialog.getByRole('searchbox', { name: 'Search styles', exact: true })
      const values = (name: string) =>
        table
          .getByRole('row')
          .filter({ has: page.getByText(name, { exact: true }) })
          .getByRole('cell')
      await styleSearch.fill('border-radius')
      await expect(values('border-radius')).toHaveText(['0px', '24px'])
      await scope.selectOption('removed')
      await expect(values('border-radius')).toHaveText(['16px', '0px'])
      await expect(table.getByRole('button', { name: /Locate border-radius/ })).toHaveCount(0)
      await scope.selectOption('added')
      await styleSearch.fill('filter')
      await expect(values('filter')).toHaveText(['none', 'blur(1px)'])
      if (touch) await expect(values('filter').first()).toBeInViewport({ ratio: 0.5 })
      if (info.project.name === 'chromium') {
        await computedToggle.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('stylesheet-computed-differences.png'),
          animations: 'disabled',
        })
      }
      await styleSearch.fill('padding-left')
      const measuredPadding = () =>
        draftSecond.evaluate((el) => el.ownerDocument.defaultView!.getComputedStyle(el).paddingLeft)
      const beforeResize = await measuredPadding()
      await expect(values('padding-left')).toHaveText(['0px', beforeResize])
      await activate(dialog.getByRole('button', { name: /^Preview width \(/ }))
      const widths = page.getByRole('dialog', { name: 'Preview width', exact: true })
      await activate(widths.getByRole('button', { name: '481 px · Tablet', exact: true }))
      await expect(widths).toBeHidden()
      await expect
        .poll(() => Promise.all([widthOf(beforePane), widthOf(draftPane)]))
        .toEqual([481, 481])
      await expect(beforeSecond).toHaveAttribute('data-sigil-preview-current', '')
      await expect(draftSecond).toHaveAttribute('data-sigil-preview-current', '')
      await expect(scope).toHaveValue('added')
      const afterResize = await measuredPadding()
      expect(afterResize).not.toBe(beforeResize)
      await expect(styleSearch).toHaveValue('padding-left')
      await expect(values('padding-left')).toHaveText(['0px', afterResize])
      await styleSearch.fill('border-radius')
      await expect(draftPane.getByRole('status')).toContainText('Media query matches')
      await activate(
        table.getByRole('button', { name: '24px · Locate border-radius in this CSS rule' }),
      )
      await expect(comparison).toBeHidden()
      await expect(rules).toBeFocused()
      const sourceSelection = () =>
        rules.evaluate((field: HTMLTextAreaElement) =>
          field.value.slice(field.selectionStart, field.selectionEnd),
        )
      expect(await sourceSelection()).toBe('border-radius: 6px;')
      await expect(dialog.getByText('border-radius declaration · 1 of 2')).toBeVisible()
      await activate(dialog.getByRole('button', { name: 'Next declaration', exact: true }))
      expect(await sourceSelection()).toBe('border-radius: /* keep */ 24px !important;')
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('stylesheet-computed-source.png'),
          animations: 'disabled',
        })
      }
      await activate(edit)
      await effectiveRadius.fill('30px')
      await activate(stage)
      await activate(
        dialog.getByRole('button', { name: 'Return to draft comparison', exact: true }),
      )
      await expect(comparison).toBeVisible()
      await expect(scope).toHaveValue('added')
      await expect(draftSecond).toHaveAttribute('data-sigil-preview-current', '')
      await expect
        .poll(() => Promise.all([widthOf(beforePane), widthOf(draftPane)]))
        .toEqual([481, 481])
      await expect(styleSearch).toBeFocused()
      await expect(styleSearch).toHaveValue('border-radius')
      await expect(values('border-radius')).toHaveText(['0px', '30px'])
      await activate(computedToggle)
      await expect(table).toBeHidden()
      const beforeBox = (await beforePane.boundingBox())!
      const draftBox = (await draftPane.boundingBox())!
      if (touch) expect(draftBox.y).toBeGreaterThanOrEqual(beforeBox.y + beforeBox.height)
      else expect(draftBox.x).toBeGreaterThanOrEqual(beforeBox.x + beforeBox.width)
      if (info.project.name === 'chromium') {
        await scope.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('stylesheet-draft-match-scope.png'),
          animations: 'disabled',
        })
      }
      if (touch) await activate(single)
      else await page.keyboard.press('Escape')
      await expect(comparison).toBeHidden()
      await expect(scope).toBeHidden()
      await expect(compare).toBeFocused()
      await expect(dialog.getByRole('button', { name: 'Before', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect(first).toHaveCSS('border-top-left-radius', '16px')
      expect(await first.evaluate((el) => el.ownerDocument.defaultView!.innerWidth)).toBe(481)
      await activate(dialog.getByRole('button', { name: 'Apply stylesheets', exact: true }))
      await expect(liveSecond).toHaveCSS('border-top-left-radius', '30px')
      const saved = () =>
        page.evaluate(
          () =>
            (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets?.[0]
              ?.rules,
        )
      expect(await saved()).toBe(
        source
          .replace('0.8', '0.85')
          .replace(originalSelector, draftSelector.replaceAll('\n', '\r\n'))
          .replace('16px', '30px'),
      )
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await saved()).toBe(source)
      await expect(liveFirst).toHaveCSS('border-top-left-radius', '16px')
      expect(errors).toEqual([])
    })

    test('從 CSS 選擇器定位預覽元件並核對裝置和草稿效果', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const source = [
        '@media (min-width: 350px) and (max-width: 640px) { .showcase > .sample { border-radius: 16px } }',
        '.unused > .sample { border-radius: 40px }',
      ].join('\n')
      const original = await page.evaluate((rules) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'showcase',
              type: 'section',
              name: 'Workshop cards',
              className: 'showcase',
              children: [
                {
                  id: 'morning',
                  type: 'text',
                  tagName: 'p',
                  name: 'Morning card',
                  content: 'Morning',
                  className: 'sample',
                },
                {
                  id: 'evening',
                  type: 'text',
                  tagName: 'p',
                  name: 'Evening card',
                  content: 'Evening',
                  className: 'sample',
                  hiddenOn: ['mobile'],
                },
              ],
            },
            {
              id: 'other',
              type: 'text',
              tagName: 'p',
              name: 'Unrelated card',
              content: 'Unrelated',
              className: 'sample',
            },
          ],
        })
        engine.updateStylesheets?.(engine.toJSON().stylesheets, [{ id: 'cards', rules }])
        engine.select('other')
        return engine.toJSON()
      }, source)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Search commands'))
      const command = page.getByRole('combobox', { name: 'Search commands' })
      await command.fill('Document stylesheets')
      await activate(page.getByRole('option', { name: /^Document stylesheets/ }))
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      await activate(dialog.locator('.sigil-stylesheet-search > summary'))
      await dialog.getByRole('combobox', { name: 'Search mode' }).selectOption('class')
      await dialog.getByRole('searchbox', { name: 'Class name', exact: true }).fill('sample')
      await activate(dialog.getByRole('button', { name: /^cards · Line 1/ }))
      const launch = dialog.getByRole('button', { name: 'Preview selector', exact: true })
      const apply = dialog.getByRole('button', { name: 'Apply stylesheets', exact: true })
      await expect(apply).toBeDisabled()
      await activate(launch)
      const matches = dialog.getByRole('region', { name: 'Matching components', exact: true })
      const current = matches.getByRole('status')
      const device = dialog.getByRole('combobox', { name: 'Preview device', exact: true })
      const frame = dialog.frameLocator('iframe')
      const morning = frame.locator('[data-sigil-id="morning"]')
      const evening = frame.locator('[data-sigil-id="evening"]')
      await expect(dialog.locator('iframe')).toHaveAttribute('sandbox', 'allow-same-origin')
      await device.selectOption('desktop')
      await expect(current).toContainText(/1 of 2.*Morning card/)
      await expect(morning).toHaveAttribute('data-sigil-preview-current', '')
      const media = matches.getByText('This size is outside the rule’s media query.')
      await expect(media).toBeVisible()

      const width = dialog.getByRole('button', { name: /^Preview width \(/ })
      const widthDialog = page.getByRole('dialog', { name: 'Preview width', exact: true })
      const edges = widthDialog.getByRole('region', { name: 'Rule breakpoint edges' })
      const actualWidth = () =>
        dialog
          .locator('iframe')
          .evaluate((iframe: HTMLIFrameElement) => iframe.contentWindow!.innerWidth)
      async function chooseEdge(value: number) {
        if (!(await widthDialog.isVisible())) await activate(width)
        await activate(edges.getByRole('button', { name: `${value} px · Tablet`, exact: true }))
        await expect(widthDialog).toBeHidden()
        await expect(width).toBeFocused()
        await expect.poll(actualWidth).toBe(value)
        await expect(device).toHaveValue('tablet')
      }
      await activate(width)
      await expect(edges.getByRole('button')).toHaveCount(4)
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('selector-breakpoint-widths.png'),
          animations: 'disabled',
        })
      }
      await chooseEdge(640)
      await expect(media).toBeHidden()
      await expect(morning).toHaveAttribute('data-sigil-preview-current', '')
      await expect(morning).toHaveCSS('border-top-left-radius', '16px')
      await chooseEdge(641)
      await expect(media).toBeVisible()
      await expect(morning).toHaveCSS('border-top-left-radius', '0px')

      const compare = dialog.getByRole('button', { name: 'Compare rule breakpoint', exact: true })
      const comparison = dialog.getByRole('group', {
        name: 'Rule breakpoint comparison',
        exact: true,
      })
      const narrow = (pixels: number) =>
        comparison.getByRole('region', { name: `${pixels} px`, exact: true })
      const compared = (pixels: number, id: string) =>
        narrow(pixels).frameLocator('iframe').locator(`[data-sigil-id="${id}"]`)
      const pair = dialog.getByRole('combobox', { name: 'Width pair', exact: true })
      const single = dialog.getByRole('button', { name: 'Back to single preview', exact: true })
      await activate(compare)
      await expect(pair.locator('option:checked')).toHaveText('640 / 641 px')
      for (const pixels of [640, 641]) {
        await expect
          .poll(() =>
            narrow(pixels)
              .locator('iframe')
              .evaluate((iframe: HTMLIFrameElement) => iframe.contentWindow!.innerWidth),
          )
          .toBe(pixels)
      }
      await expect(narrow(640).getByText('Media query matches', { exact: true })).toBeVisible()
      await expect(narrow(641).getByText('Outside the media query', { exact: true })).toBeVisible()
      await expect(compared(640, 'morning')).toHaveAttribute('data-sigil-preview-current', '')
      await expect(compared(641, 'morning')).toHaveAttribute('data-sigil-preview-current', '')
      await expect(compared(640, 'morning')).toHaveCSS('border-top-left-radius', '16px')
      await expect(compared(641, 'morning')).toHaveCSS('border-top-left-radius', '0px')
      const firstPane = (await narrow(640).boundingBox())!
      const secondPane = (await narrow(641).boundingBox())!
      if (touch) expect(secondPane.y).toBeGreaterThanOrEqual(firstPane.y + firstPane.height)
      else expect(secondPane.x).toBeGreaterThanOrEqual(firstPane.x + firstPane.width)
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('selector-breakpoint-comparison.png'),
          animations: 'disabled',
        })
      }
      await activate(matches.getByRole('button', { name: 'Next component', exact: true }))
      await expect(compared(641, 'evening')).toHaveAttribute('data-sigil-preview-current', '')
      await pair.selectOption({ label: '349 / 350 px' })
      await expect(
        narrow(349).getByRole('status').filter({ hasText: 'Outside the media query' }),
      ).toBeVisible()
      await expect(
        narrow(350).getByRole('status').filter({ hasText: 'Media query matches' }),
      ).toBeVisible()
      await expect(
        narrow(350).getByRole('status').filter({ hasText: 'Component hidden at this width' }),
      ).toBeVisible()
      await expect(current).toContainText(/2 of 2.*Evening card/)
      await pair.selectOption({ label: '640 / 641 px' })
      await activate(single)
      await expect(comparison).toBeHidden()
      await expect.poll(actualWidth).toBe(641)
      await expect(evening).toHaveAttribute('data-sigil-preview-current', '')
      await activate(matches.getByRole('button', { name: 'Previous component', exact: true }))

      await activate(width)
      const pixels = widthDialog.getByRole('spinbutton', { name: 'Width (px)' })
      await pixels.fill('0')
      await activate(widthDialog.getByRole('button', { name: 'Apply', exact: true }))
      await expect(pixels).toHaveAttribute('aria-invalid', 'true')
      await expect.poll(actualWidth).toBe(641)
      await pixels.fill('612')
      await activate(widthDialog.getByRole('button', { name: 'Apply', exact: true }))
      await expect(widthDialog).toBeHidden()
      await expect.poll(actualWidth).toBe(612)
      await expect(media).toBeHidden()

      await activate(matches.getByRole('button', { name: 'Next component', exact: true }))
      await expect(current).toContainText(/2 of 2.*Evening card/)
      await expect(evening).toHaveAttribute('data-sigil-preview-current', '')
      await device.selectOption('mobile')
      await expect.poll(actualWidth).toBe(375)
      await expect(current).toContainText(/2 of 2.*Evening card.*not visible/)
      await expect(media).toBeHidden()
      const jump = matches.getByRole('button', { name: 'Jump to component', exact: true })
      await activate(jump)
      const search = matches.getByRole('searchbox', { name: 'Search matching components' })
      await expect(search).toBeFocused()
      await search.fill('Morning')
      if (touch) await activate(matches.getByRole('button', { name: /Morning card/ }))
      else await search.press('Enter')
      await expect(morning).toHaveAttribute('data-sigil-preview-current', '')
      await expect(morning).toHaveCSS('border-top-left-radius', '16px')
      expect(await matches.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      if (info.project.name === 'chromium') {
        await matches.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('selector-preview.png'),
          animations: 'disabled',
        })
      }

      const back = dialog.getByRole('button', { name: 'Back to CSS editor', exact: true })
      await activate(back)
      await expect(launch).toBeFocused()
      const rules = dialog.getByRole('textbox', { name: 'CSS rules', exact: true })
      await rules.fill(source.replace('16px', '26px'))
      await activate(launch)
      await chooseEdge(640)
      await expect(morning).toHaveAttribute('data-sigil-preview-current', '')
      await expect(morning).toHaveCSS('border-top-left-radius', '26px')
      await activate(compare)
      await activate(dialog.getByRole('button', { name: 'Before', exact: true }))
      await expect(compared(640, 'morning')).toHaveAttribute('data-sigil-preview-current', '')
      await expect(compared(640, 'morning')).toHaveCSS('border-top-left-radius', '16px')
      await activate(dialog.getByRole('button', { name: 'Draft', exact: true }))
      await expect(compared(640, 'morning')).toHaveAttribute('data-sigil-preview-current', '')
      await expect(compared(640, 'morning')).toHaveCSS('border-top-left-radius', '26px')
      await expect(compared(641, 'morning')).toHaveCSS('border-top-left-radius', '0px')
      if (touch) await activate(single)
      else await page.keyboard.press('Escape')
      await expect.poll(actualWidth).toBe(640)
      await expect(morning).toHaveAttribute('data-sigil-preview-current', '')
      await expect(morning).toHaveCSS('border-top-left-radius', '26px')
      await activate(width)
      await activate(widthDialog.getByRole('button', { name: 'Use device preset', exact: true }))
      await expect(widthDialog).toBeHidden()
      await expect.poll(actualWidth).toBe(768)
      await expect(media).toBeVisible()
      await activate(back)
      await expect(rules).toHaveValue(source.replace('16px', '26px'))
      await activate(dialog.getByRole('button', { name: /^cards · Line 2/ }))
      await activate(launch)
      await expect(current).toHaveText('No page components match this selector.')
      await expect(frame.locator('[data-sigil-preview-current]')).toHaveCount(0)
      await expect(jump).toBeHidden()
      await activate(back)
      expect(
        await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON()),
      ).toEqual(original)
      expect(errors).toEqual([])
    })

    test('可從元件類別跨樣式表查找規則並定位草稿文字', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      await expect(
        page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="art-photo"]'),
      ).toBeVisible()
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('art-photo'),
      )
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      if (touch) await button(page, 'Open component properties').tap()
      const classes = page.locator('.sigil-sdk-props details.sigil-component-classes')
      await activate(classes.locator(':scope > summary'))
      await activate(classes.getByText('Reuse page classes', { exact: true }))
      await activate(
        classes.getByRole('button', {
          name: 'Find CSS rules for class workshop-cover',
          exact: true,
        }),
      )
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets' })
      const className = dialog.getByRole('searchbox', { name: 'Class name', exact: true })
      const order = dialog.getByRole('listbox', { name: 'Stylesheet order' })
      const rules = dialog.getByRole('textbox', { name: 'CSS rules', exact: true })
      const results = dialog.locator('.sigil-stylesheet-search-results')
      const artRule = results.getByRole('button', { name: /^art-direction · Line 1/ })
      await expect(className).toBeFocused()
      await expect(className).toHaveValue('workshop-cover')
      await expect(results.getByRole('button')).toHaveCount(2)
      if (info.project.name === 'chromium' && touch)
        await page.screenshot({
          path: info.outputPath('stylesheet-search.png'),
          animations: 'disabled',
        })
      if (touch) await artRule.tap()
      else {
        await className.press('ArrowDown')
        await page.keyboard.press('ArrowDown')
        await expect(artRule).toBeFocused()
        await artRule.press('Enter')
      }
      const selection = () =>
        rules.evaluate((el: HTMLTextAreaElement) =>
          el.value.slice(el.selectionStart, el.selectionEnd),
        )
      await expect(order).toHaveValue('1')
      await expect(rules).toBeFocused()
      expect(await selection()).toBe('.workshop-cover')
      await expect(dialog.getByRole('button', { name: 'Apply stylesheets' })).toBeDisabled()
      const draft =
        '/* line */\n'.repeat(39) +
        '@media (max-width: 600px) {\n  .workshop-cover { border-radius: 14px; }\n}'
      await rules.fill(draft)
      if (!touch) {
        await rules.press('Control+f')
        await expect(className).toBeFocused()
      }
      await expect(results.getByRole('button', { name: /^art-direction · Line 41/ })).toContainText(
        '@media (max-width: 600px)',
      )
      await dialog.getByRole('combobox', { name: 'Search mode' }).selectOption('text')
      const query = dialog.getByRole('searchbox', { name: 'Search stylesheets', exact: true })
      await query.fill('border-radius')
      const draftRule = results.getByRole('button', { name: /^art-direction · Line 41/ })
      await expect(draftRule).toBeVisible()
      await activate(draftRule)
      await expect(rules).toHaveValue(draft)
      expect(await selection()).toBe('border-radius')
      expect(await rules.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
      await query.fill('nonexistent-css')
      await query.press('Enter')
      await expect(dialog).toBeVisible()
      await expect(rules).toHaveValue(draft)
      await activate(dialog.getByRole('button', { name: 'Cancel', exact: true }))
      const current = await page.evaluate(
        () =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets?.[1]?.rules,
      )
      expect(current).toContain('border-radius: 12px')
      expect(errors).toEqual([])
    })

    test('可編輯既有類別規則的屬性值並保留原始 CSS', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source', {
        waitUntil: 'domcontentloaded',
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="art-photo"]')
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      const original = [
        '/* Cover styles */',
        '@media (max-width: 480px) {',
        '  .workshop-cover {',
        '    object-fit: cover; /* Keep object fit */',
        '    Border-Radius: /* Keep this note */ 30px ! important;',
        '    visibility: visible;',
        '    content-visibility: visible;',
        '    opacity: 0.9',
        '  }',
        '}',
        '.workshop-heading { color: black; }',
      ].join('\r\n')
      await page.evaluate((rules) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const sheets = engine.toJSON().stylesheets
        engine.updateStylesheets!(sheets, [...(sheets ?? []), { id: 'mobile-cover', rules }])
        engine.select('art-photo')
      }, original)
      await activate(button(page, 'Mobile'))
      await expect(live).toHaveCSS('border-top-left-radius', '30px')
      if (touch) await button(page, 'Open component properties').tap()
      const classes = page.locator('.sigil-sdk-props details.sigil-component-classes')
      await activate(classes.locator(':scope > summary'))
      await activate(classes.getByText('Reuse page classes', { exact: true }))
      await activate(
        classes.getByRole('button', { name: 'Find CSS rules for class workshop-cover' }),
      )

      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const result = dialog.getByRole('button', { name: /^mobile-cover · Line 3/ })
      await activate(result)
      const edit = dialog.getByRole('button', { name: 'Edit property values', exact: true })
      await activate(edit)
      const fields = dialog.getByRole('region', { name: 'Edit property values' })
      const radius = fields.getByRole('textbox', { name: 'Corner radius' })
      const stage = fields.getByRole('button', { name: 'Stage property changes' })
      const raw = dialog.getByRole('textbox', { name: 'CSS rules', exact: true })
      await expect(radius).toBeFocused()
      await expect(radius).toHaveValue('30px')
      await expect(fields.getByRole('textbox', { name: 'Opacity' })).toHaveValue('0.9')
      await expect(fields.getByRole('textbox')).toHaveCount(4)
      await expect(fields.getByText('@media (max-width: 480px)', { exact: true })).toBeVisible()
      await expect(stage).toBeDisabled()
      await radius.fill('36px; opacity: 0')
      await expect(radius).toHaveAttribute('aria-invalid', 'true')
      await expect(stage).toBeDisabled()
      await radius.fill('36px')
      const visibility = fields.getByRole('textbox', { name: 'Visibility', exact: true })
      const contentVisibility = fields.getByRole('textbox', {
        name: 'Content visibility',
        exact: true,
      })
      await activate(
        fields
          .getByRole('group', { name: 'Visibility suggestions', exact: true })
          .getByRole('button', { name: 'hidden', exact: true }),
      )
      await expect(visibility).toHaveValue('hidden')
      await activate(
        fields
          .getByRole('group', { name: 'Content visibility suggestions', exact: true })
          .getByRole('button', { name: 'auto', exact: true }),
      )
      await expect(contentVisibility).toHaveValue('auto')
      await expect(raw).toHaveValue(original.replaceAll('\r\n', '\n'))
      await expect(
        dialog.getByText('Stage your property changes or cancel property editing.'),
      ).toBeVisible()
      if (info.project.name === 'chromium' && touch) {
        await stage.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('stylesheet-property-edit.png'),
          animations: 'disabled',
        })
      }
      await activate(stage)
      const updated = original
        .replace('30px ! important', '36px ! important')
        .replace('    visibility: visible;', '    visibility: hidden;')
        .replace('    content-visibility: visible;', '    content-visibility: auto;')
      await expect(fields).toBeHidden()
      await expect(raw).toBeFocused()
      await expect(raw).toHaveValue(updated.replaceAll('\r\n', '\n'))
      await expect(live).toHaveCSS('border-top-left-radius', '30px')

      await activate(dialog.getByRole('button', { name: 'Preview layout', exact: true }))
      const sample = dialog
        .frameLocator('.sigil-page-stylesheets-preview iframe')
        .locator('[data-sigil-id="art-photo"]')
      await expect(sample).toHaveCSS('border-top-left-radius', '36px')
      await expect(sample).toHaveCSS('visibility', 'hidden')
      await expect(sample).toHaveCSS('content-visibility', 'auto')
      await activate(dialog.getByRole('button', { name: 'Before', exact: true }))
      await expect(sample).toHaveCSS('border-top-left-radius', '30px')
      await expect(sample).toHaveCSS('visibility', 'visible')
      await expect(sample).toHaveCSS('content-visibility', 'visible')
      await activate(dialog.getByRole('button', { name: 'Apply stylesheets', exact: true }))
      const rules = () =>
        page.evaluate(
          () =>
            (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets?.at(-1)
              ?.rules,
        )
      expect(await rules()).toBe(updated)
      await expect(live).toHaveCSS('border-top-left-radius', '36px')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await rules()).toBe(original)
      await expect(live).toHaveCSS('border-top-left-radius', '30px')

      await activate(
        classes.getByRole('button', { name: 'Find CSS rules for class workshop-cover' }),
      )
      await activate(result)
      await activate(edit)
      await radius.fill('32px')
      const manual = original.replaceAll('\r\n', '\n') + '\n/* Edited manually */'
      await raw.fill(manual)
      await expect(
        fields.getByText(
          'This rule changed. Cancel property editing, then reopen it from the CSS search results.',
        ),
      ).toBeVisible()
      await expect(stage).toBeDisabled()
      await activate(fields.getByRole('button', { name: 'Cancel property editing' }))
      await expect(raw).toHaveValue(manual)
      await activate(dialog.getByRole('button', { name: 'Cancel', exact: true }))
      expect(await rules()).toBe(original)
      expect(errors).toEqual([])
    })

    test('可從類別建立手機規則、預覽並一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source', {
        waitUntil: 'domcontentloaded',
      })
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="art-photo"]')
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('art-photo'),
      )
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      if (touch) await button(page, 'Open component properties').tap()
      const classes = page.locator('.sigil-sdk-props details.sigil-component-classes')
      await activate(classes.locator(':scope > summary'))
      await activate(classes.getByText('Reuse page classes', { exact: true }))
      await activate(
        classes.getByRole('button', { name: 'Find CSS rules for class workshop-cover' }),
      )

      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const builder = dialog.locator('details.sigil-sheet-class-rule')
      const open = builder.getByText('Build a class rule', { exact: true })
      await activate(open)
      await expect(builder.getByRole('textbox', { name: 'Class name for rule' })).toHaveValue(
        'workshop-cover',
      )
      await builder.getByRole('combobox', { name: 'Rule viewport' }).selectOption('mobile')
      const destination = builder.getByRole('combobox', { name: 'Rule destination' })
      await destination.selectOption({ label: 'art-direction' })
      const properties = builder.getByRole('combobox', { name: 'Property', exact: true })
      const values = builder.getByRole('textbox', { name: 'Value', exact: true })
      await properties.first().selectOption('border-radius')
      const insert = builder.getByRole('button', { name: 'Insert rule into draft' })
      await values.first().fill('28px; color: red')
      await expect(values.first()).toHaveAttribute('aria-invalid', 'true')
      await expect(insert).toBeDisabled()
      await values.first().fill('28px')
      await activate(builder.getByRole('button', { name: 'Add property', exact: true }))
      await properties.nth(1).selectOption('opacity')
      await values.nth(1).fill('0.75')
      const generated =
        '@media (max-width: 480px) {\n  .workshop-cover {\n    border-radius: 28px;\n    opacity: 0.75;\n  }\n}'
      await expect(builder.locator('pre')).toHaveText(generated, { useInnerText: true })
      if (info.project.name === 'chromium' && touch)
        await page.screenshot({
          path: info.outputPath('class-rule-options.png'),
          animations: 'disabled',
        })
      const cssRules = dialog.getByRole('textbox', { name: 'CSS rules', exact: true })
      const artDirection = await page.evaluate(
        () =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets?.[1]?.rules,
      )
      const order = dialog.getByRole('listbox', { name: 'Stylesheet order' })
      await order.selectOption({ label: 'art-direction' })
      await cssRules.fill(artDirection + '\n/* unfinished comment')
      await activate(insert)
      await expect(builder.getByText(/Complete its CSS or choose New stylesheet/)).toBeVisible()
      await expect(cssRules).toHaveValue(artDirection + '\n/* unfinished comment')
      await cssRules.fill(artDirection!)
      await expect(builder.getByText(/Complete its CSS or choose New stylesheet/)).toBeHidden()

      if (info.project.name === 'chromium' && touch) {
        await insert.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('class-rule-builder.png'),
          animations: 'disabled',
        })
      }
      await activate(insert)
      await expect(cssRules).toHaveValue(artDirection + '\n\n' + generated)
      await expect(cssRules).toBeFocused()
      expect(
        await cssRules.evaluate((el: HTMLTextAreaElement) =>
          el.value.slice(el.selectionStart, el.selectionEnd),
        ),
      ).toBe(generated)
      await expect(live).toHaveCSS('border-top-left-radius', '12px')

      await activate(open)
      await destination.selectOption('new')
      await builder.getByRole('combobox', { name: 'Rule viewport' }).selectOption('')
      await builder
        .getByRole('combobox', { name: 'Interaction state' })
        .selectOption(':focus-visible')
      await activate(builder.getByRole('button', { name: 'Remove border-radius' }))
      await values.first().fill('0.9')
      await activate(insert)
      const focusRule = '.workshop-cover:focus-visible {\n  opacity: 0.9;\n}'
      await expect(order.locator('option:checked')).toHaveText('class-rules')
      await expect(cssRules).toHaveValue(focusRule)
      await activate(button(page, 'Undo draft change'))
      await expect(order.locator('option:checked')).toHaveText('art-direction')
      await expect(cssRules).toHaveValue(artDirection + '\n\n' + generated)
      await activate(button(page, 'Redo draft change'))
      await expect(cssRules).toHaveValue(focusRule)

      await activate(dialog.getByRole('button', { name: 'Preview layout', exact: true }))
      const device = dialog.getByRole('combobox', { name: 'Preview device' })
      await expect(device).toHaveValue('mobile')
      const sample = dialog
        .frameLocator('.sigil-page-stylesheets-preview iframe')
        .locator('[data-sigil-id="art-photo"]')
      await expect(sample).toHaveCSS('border-top-left-radius', '28px')
      await expect(sample).toHaveCSS('opacity', '0.75')
      await activate(dialog.getByRole('button', { name: /^Preview width \(/ }))
      const widths = page.getByRole('dialog', { name: 'Preview width', exact: true })
      await activate(
        widths
          .getByRole('region', { name: 'Breakpoint edges', exact: true })
          .getByRole('button', { name: '481 px · Tablet', exact: true }),
      )
      await expect(device).toHaveValue('tablet')
      await expect(sample).toHaveCSS('border-top-left-radius', '12px')
      await device.selectOption('desktop')
      await expect(sample).toHaveCSS('border-top-left-radius', '12px')
      await activate(dialog.getByRole('button', { name: 'Apply stylesheets', exact: true }))
      await expect(dialog).toHaveCount(0)
      await activate(button(page, 'Mobile'))
      await expect(live).toHaveCSS('border-top-left-radius', '28px')
      const sheets = () =>
        page.evaluate(
          () => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets,
        )
      expect(await sheets()).toContainEqual({ id: 'class-rules', rules: focusRule })
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      expect(await sheets()).not.toContainEqual({ id: 'class-rules', rules: focusRule })
      expect(errors).toEqual([])
    })

    test('可跨樣式表改名、比較預覽並一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source&button-links', {
        waitUntil: 'domcontentloaded',
      })
      const live = page.frameLocator('.sigil-canvas-iframe')
      const photo = live.locator('[data-sigil-id="art-photo"]')
      const contact = live.locator('[data-sigil-id="button-contact"]')
      await expect(photo).toHaveCSS('border-top-left-radius', '12px')
      const originalSheets = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('button-contact', {
          attributes: { CLASS: 'workshop-cover keep' },
          hiddenOn: ['tablet'],
        })
        engine.select('art-photo')
        const sheets = engine.toJSON().stylesheets
        engine.updateStylesheets!(sheets, [
          ...(sheets ?? []),
          {
            id: 'selector-review',
            rules: [
              '/* Keep source lines */',
              '@media (min-width: 330px) {',
              ...Array.from(
                { length: 8 },
                (_, index) =>
                  `  .workshop-cover:where([data-note="${'long-label-'.repeat(8)}${index}"]) { }`,
              ),
              '}',
            ].join('\r\n'),
          },
        ])
        return engine.toJSON().stylesheets
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      if (touch) await button(page, 'Open component properties').tap()
      const classes = page.locator('.sigil-sdk-props details.sigil-component-classes')
      await activate(classes.locator(':scope > summary'))
      const library = classes.getByText('Reuse page classes', { exact: true })
      await activate(library)
      await classes.getByRole('searchbox', { name: 'Search page classes' }).fill('workshop-cover')
      await activate(classes.getByRole('button', { name: 'Rename CSS class workshop-cover' }))

      const dialog = page.getByRole('dialog', { name: 'Rename CSS class', exact: true })
      const name = dialog.getByRole('textbox', { name: 'New class name', exact: true })
      const apply = dialog.getByRole('button', { name: 'Apply rename', exact: true })
      await expect(name).toBeFocused()
      await name.fill('workshop-heading')
      await expect(apply).toBeDisabled()
      await expect(dialog.getByText(/already uses this name/)).toBeVisible()
      await name.fill('session-cover')
      await expect(dialog.getByText('2 components on this page use this class.')).toBeVisible()
      await expect(dialog.getByText(/10 selector references in 3 stylesheets/)).toBeVisible()
      await activate(dialog.getByText('Stylesheets with selector changes', { exact: true }))
      const artSheet = dialog.getByText('art-direction · 1', { exact: true })
      await activate(artSheet)
      const artRule = dialog.locator('.sigil-class-rename-rule').filter({ hasText: 'Line 1' })
      await expect(artRule.locator('del')).toHaveText('.workshop-cover')
      await expect(artRule.locator('ins')).toHaveText('.session-cover')
      await name.fill('summer-cover')
      await expect(artRule.locator('ins')).toHaveText('.summer-cover')
      await name.fill('session-cover')
      await expect(artRule.locator('ins')).toHaveText('.session-cover')
      await activate(artSheet)
      const largeSheet = dialog
        .locator('.sigil-class-rename-sheet')
        .filter({ hasText: 'selector-review · 8' })
      await activate(largeSheet.locator('summary'))
      const ruleRows = largeSheet.locator('.sigil-class-rename-rule')
      await expect(ruleRows).toHaveCount(6)
      await expect(ruleRows.first()).toContainText('Line 3 · @media (min-width: 330px)')
      await expect(ruleRows.first().locator('ins')).toHaveText('.session-cover')
      expect(await ruleRows.first().evaluate((row) => row.scrollWidth <= row.clientWidth + 1)).toBe(
        true,
      )
      if (info.project.name === 'chromium' && touch) {
        await ruleRows.first().scrollIntoViewIfNeeded()
        await page.screenshot({ path: info.outputPath('class-rename.png'), animations: 'disabled' })
      }
      const showSelectors = largeSheet.getByRole('button', { name: 'Show more selectors' })
      await activate(showSelectors)
      await expect(ruleRows).toHaveCount(8)
      await expect(ruleRows.nth(6)).toBeFocused()
      await expect(ruleRows.last()).toContainText('Line 10')
      await expect(showSelectors).toBeHidden()

      await activate(dialog.getByRole('button', { name: 'Preview layout', exact: true }))
      const device = dialog.getByRole('combobox', { name: 'Preview device' })
      await expect(device).toHaveValue(touch ? 'mobile' : 'desktop')
      const preview = dialog.frameLocator('.sigil-class-rename-preview iframe')
      const sample = preview.locator('[data-sigil-id="art-photo"]')
      const sampleContact = preview.locator('[data-sigil-id="button-contact"]')
      await expect(sample).toHaveClass('session-cover')
      await expect(sample).toHaveCSS('border-top-left-radius', '12px')
      await expect(sample).toHaveAttribute('data-sigil-preview-current', '')
      await expect(photo).toHaveClass('workshop-cover')
      const position = dialog.locator('.sigil-class-rename-position')
      const jump = dialog.getByRole('button', { name: 'Jump to component', exact: true })
      const picker = dialog.getByRole('search', { name: 'Jump to component', includeHidden: true })
      await expect(jump).toHaveAttribute('aria-expanded', 'false')
      await expect(picker).toBeHidden()
      await expect(position).toContainText('Responsive cover')
      const step = dialog.getByRole('button', { name: 'Preview previous component' })
      await activate(step)
      await expect(position).toContainText('Contact the workshop')
      await expect(sampleContact).toHaveAttribute('data-sigil-preview-current', '')
      await expect(sample).not.toHaveAttribute('data-sigil-preview-current')
      await expect(step).toHaveAttribute('aria-disabled', 'true')
      if (info.project.name === 'chromium' && touch)
        await page.screenshot({
          path: info.outputPath('class-rename-preview.png'),
          animations: 'disabled',
        })
      await activate(dialog.getByRole('button', { name: 'Before', exact: true }))
      await expect(sample).toHaveClass('workshop-cover')
      await expect(sampleContact).toHaveAttribute('data-sigil-preview-current', '')
      await device.selectOption('tablet')
      await expect(position).toContainText('Contact the workshop')
      await expect(
        dialog.getByText('This component is not visible in this device preview.'),
      ).toBeVisible()
      await expect(sampleContact).not.toHaveAttribute('data-sigil-preview-current')
      await device.selectOption(touch ? 'mobile' : 'desktop')
      await expect(sampleContact).toHaveAttribute('data-sigil-preview-current', '')
      await expect(
        dialog.getByText('This component is not visible in this device preview.'),
      ).toBeHidden()
      await activate(jump)
      await expect(picker).toBeVisible()
      const query = dialog.getByRole('searchbox', { name: 'Search affected components' })
      await expect(query).toBeFocused()
      await query.fill('art-photo')
      const result = dialog.getByRole('button', { name: /Responsive cover/ })
      await expect(result).toBeVisible()
      if (info.project.name === 'chromium' && touch)
        await page.screenshot({
          path: info.outputPath('class-rename-jump.png'),
          animations: 'disabled',
        })
      if (touch) await result.tap()
      else {
        await query.press('ArrowDown')
        await expect(result).toBeFocused()
        await result.press('Enter')
      }
      await expect(jump).toBeFocused()
      await expect(jump).toHaveAttribute('aria-expanded', 'false')
      await expect(picker).toBeHidden()
      await expect(position).toContainText('Responsive cover')
      await expect(sample).toHaveAttribute('data-sigil-preview-current', '')
      await expect(sampleContact).not.toHaveAttribute('data-sigil-preview-current')
      await expect(sample).toHaveCSS('border-top-left-radius', '12px')
      await expect(photo).not.toHaveAttribute('data-sigil-preview-current')
      await activate(dialog.getByRole('button', { name: 'Back to rename settings' }))
      await activate(apply)
      await expect(dialog).toHaveCount(0)
      await expect(library).toBeFocused()
      await expect(photo).toHaveClass('session-cover')
      await expect(photo).toHaveCSS('border-top-left-radius', '12px')
      await expect(contact).toHaveClass('session-cover keep')
      const sheets = await page.evaluate(
        () => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets,
      )
      expect(sheets).toEqual(
        originalSheets?.map(({ id, rules }) => ({
          id,
          rules: rules.replaceAll('.workshop-cover', '.session-cover'),
        })),
      )
      const undoneSheets = await page.evaluate(() => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        editor.engine.undo()
        return editor.toJSON().stylesheets
      })
      expect(undoneSheets).toEqual(originalSheets)
      await expect(photo).toHaveClass('workshop-cover')
      await expect(contact).toHaveClass('workshop-cover keep')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('button-contact', { locked: true })
      })
      await activate(classes.getByRole('button', { name: 'Rename CSS class workshop-cover' }))
      await expect(dialog.getByText(/Unlock the listed components/)).toBeVisible()
      await expect(apply).toBeDisabled()
      await activate(dialog.getByRole('button', { name: 'Cancel', exact: true }))
      expect(errors).toEqual([])
    })

    test('規則大綱可跨樣式表篩選、定位巢狀規則與草稿', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator('[data-sigil-id="heading"]')).toBeVisible()
      const primary = [
        '@media (max-width: 640px) {',
        '  .workshop-heading { border-radius: 34px; }',
        '}',
        'article {',
        '  & > .nested { opacity: .8; }',
        '}',
        ...Array.from({ length: 9 }, (_, index) => `.sample-${index + 1} { color: navy; }`),
        '@keyframes fade { from { opacity: 0; } }',
      ].join('\r\n')
      const secondary = 'footer a { color: navy; }'
      const saved = await page.evaluate(
        ([first, second]) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.updateStylesheets?.(engine.toJSON().stylesheets, [
            { id: 'primary', rules: first! },
            { id: 'secondary', rules: second! },
          ])
          return engine.toJSON()
        },
        [primary, secondary],
      )
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Document stylesheets')
      await activate(page.getByRole('option', { name: /^Document stylesheets/ }))
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const trigger = dialog.getByRole('button', { name: 'Rule outline', exact: true })
      await activate(trigger)
      const filter = dialog.getByRole('searchbox', { name: 'Filter rules' })
      const scope = dialog.getByRole('combobox', { name: 'Stylesheet scope' })
      const mode = dialog.getByRole('combobox', { name: 'Search mode' })
      const results = dialog.locator('.sigil-stylesheet-search-results')
      await expect(filter).toBeFocused()
      await expect(mode).toHaveValue('outline')
      await expect(dialog.getByText('13 rules', { exact: true })).toBeVisible()
      await expect(results.getByRole('button')).toHaveCount(10)
      if (info.project.name === 'chromium') {
        await filter.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('stylesheet-rule-outline.png'),
          animations: 'disabled',
        })
      }
      await activate(dialog.getByRole('button', { name: 'Show more rules' }))
      const primaryGroup = results.getByRole('group', { name: 'primary', exact: true })
      const secondaryGroup = results.getByRole('group', { name: 'secondary', exact: true })
      await expect(primaryGroup.getByRole('button')).toHaveCount(12)
      await expect(secondaryGroup.getByRole('button')).toHaveCount(1)
      await expect(primaryGroup.getByRole('button', { name: /fade|from/ })).toHaveCount(0)
      await scope.selectOption({ label: 'secondary' })
      await expect(results.getByRole('button')).toHaveCount(1)
      await filter.fill('640px heading')
      await expect(dialog.getByText('No CSS rules match this filter.')).toBeVisible()
      await scope.selectOption({ label: 'All sheets' })
      const mediaRule = primaryGroup.getByRole('button', {
        name: /Line 2.*640px.*workshop-heading/,
      })
      await expect(mediaRule).toBeVisible()
      if (touch) await mediaRule.tap()
      else {
        await filter.press('ArrowDown')
        await expect(mediaRule).toBeFocused()
        await mediaRule.press('Enter')
      }
      const css = dialog.getByRole('textbox', { name: 'CSS rules', exact: true })
      const selectedCss = () =>
        css.evaluate((field: HTMLTextAreaElement) =>
          field.value.slice(field.selectionStart, field.selectionEnd),
        )
      await expect(css).toBeFocused()
      expect(await selectedCss()).toBe('.workshop-heading')
      const preview = dialog.getByRole('button', { name: 'Preview selector', exact: true })
      await activate(preview)
      await dialog.getByRole('combobox', { name: 'Preview device' }).selectOption('mobile')
      const heading = dialog.frameLocator('iframe').locator('[data-sigil-id="heading"]')
      await expect(heading).toHaveAttribute('data-sigil-preview-current', '')
      await expect(heading).toHaveCSS('border-top-left-radius', '34px')
      await activate(dialog.getByRole('button', { name: 'Back to CSS editor', exact: true }))
      await filter.fill('article nested')
      await activate(primaryGroup.getByRole('button', { name: /Line 5.*article.*nested/ }))
      expect(await selectedCss()).toBe('& > .nested')
      await expect(preview).toBeHidden()

      await filter.fill('secondary footer')
      await activate(secondaryGroup.getByRole('button', { name: /footer a/ }))
      await css.fill(secondary + '\n.hero-draft { padding: 12px; }')
      await filter.fill('secondary hero-draft')
      await activate(secondaryGroup.getByRole('button', { name: /Line 2.*hero-draft/ }))
      expect(await selectedCss()).toBe('.hero-draft')
      await expect(preview).toBeVisible()
      if (!touch) {
        await filter.press('Escape')
        await expect(trigger).toBeFocused()
      }
      await activate(dialog.getByRole('button', { name: 'Cancel', exact: true }))
      expect(
        await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON()),
      ).toEqual(saved)
      expect(errors).toEqual([])
    })

    test('可跨樣式表檢查 CSS 語法、跳回來源並在清單中修正', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
      await expect(live).toBeVisible()
      const original = [
        { id: 'workshop', rules: '.workshop-heading { border-radius: 12px; }' },
        { id: 'phone', rules: '.workshop-heading {\r\n  border-radius: calc(20px + 5px;\r\n}' },
        { id: 'editorial', rules: '.other { color: red; }\r\n}' },
      ]
      const replaceSheets = (stylesheets: typeof original) =>
        page.evaluate((next) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.updateStylesheets?.(engine.toJSON().stylesheets, next)
        }, stylesheets)
      const read = () =>
        page.evaluate(
          () => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets,
        )
      await replaceSheets(original)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function openStylesheets() {
        await activate(button(page, 'Search commands'))
        await page.getByRole('combobox', { name: 'Search commands' }).fill('Document stylesheets')
        await activate(page.getByRole('option', { name: /^Document stylesheets/ }))
      }
      await openStylesheets()
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const control = (name: string) => dialog.getByRole('button', { name, exact: true })
      const review = dialog.getByRole('region', { name: 'Document CSS syntax', exact: true })
      const scope = review.getByRole('combobox', { name: 'Check scope', exact: true })
      const css = dialog.getByRole('textbox', { name: 'CSS rules', exact: true })
      const allIssues = 'Syntax issues 2 · Stylesheets affected 2'
      const oneIssue = 'Syntax issues 1 · Stylesheets affected 1'
      const clear = (count: number) => `Stylesheets checked ${count} · Structural syntax clear`
      const check = control('Check CSS syntax')
      const resume = control('Return to syntax check')

      await expect(control('Apply stylesheets')).toBeDisabled()
      await activate(check)
      await expect(
        review.getByRole('heading', { name: 'Document CSS syntax', exact: true }),
      ).toBeFocused()
      await expect(review.getByRole('status').filter({ hasText: allIssues })).toBeVisible()
      await expect(
        review.getByRole('region', { name: 'phone · 1 issue', exact: true }),
      ).toBeVisible()
      await expect(
        review.getByRole('region', { name: 'editorial · 1 issue', exact: true }),
      ).toBeVisible()
      await expect(review.getByRole('region', { name: /workshop ·/ })).toHaveCount(0)
      await expect(scope.getByRole('option')).toHaveText([
        'All stylesheets',
        'workshop',
        'phone',
        'editorial',
      ])
      expect(await review.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('document-css-syntax-review.png'),
          animations: 'disabled',
        })
      }
      await scope.selectOption({ label: 'editorial' })
      await expect(review.getByText(oneIssue, { exact: true })).toBeVisible()
      await activate(
        review.getByRole('button', { name: 'Line 2, column 1 Unexpected }', exact: true }),
      )
      await expect(review).toBeHidden()
      await expect(css).toBeFocused()
      await expect(dialog.getByRole('textbox', { name: 'Stylesheet name' })).toHaveValue(
        'editorial',
      )
      expect(
        await css.evaluate((el: HTMLTextAreaElement) =>
          el.value.slice(el.selectionStart, el.selectionEnd),
        ),
      ).toBe('}')
      await activate(resume)
      await expect(scope.locator('option:checked')).toHaveText('editorial')

      await activate(
        review.getByRole('button', { name: 'Remove } at line 2, column 1', exact: true }),
      )
      await expect(review.getByText(clear(1), { exact: true })).toBeVisible()
      await activate(control('Undo draft change'))
      await expect(review.getByText(oneIssue, { exact: true })).toBeVisible()
      await activate(control('Redo draft change'))
      await expect(review.getByText(clear(1), { exact: true })).toBeVisible()
      await scope.selectOption({ label: 'All stylesheets' })
      await expect(review.getByText(oneIssue, { exact: true })).toBeVisible()
      await activate(review.getByRole('button', { name: /^Insert \) at line 2, column / }))
      await expect(review.getByText(clear(3), { exact: true })).toBeVisible()
      await activate(control('Back to CSS editor'))
      await expect(resume).toBeFocused()
      expect(await read()).toEqual(original)
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      await activate(resume)
      await activate(control('Apply stylesheets'))
      await expect(live).toHaveCSS('border-top-left-radius', '25px')
      expect(await read()).toEqual([
        original[0],
        { ...original[1], rules: original[1]!.rules.replace('5px;', '5px);') },
        { ...original[2], rules: original[2]!.rules.slice(0, -1) },
      ])

      await openStylesheets()
      await activate(check)
      await expect(review.getByText(clear(3), { exact: true })).toBeVisible()
      await replaceSheets([
        ...original,
        { id: 'extras', rules: Array.from({ length: 25 }, () => '}').join('\n') },
      ])
      await expect(review).toBeHidden()
      await expect(control('Reload stylesheets')).toBeFocused()
      await activate(control('Reload stylesheets'))
      await activate(check)
      await expect(
        review.getByText('Syntax issues 27 · Stylesheets affected 3', { exact: true }),
      ).toBeVisible()
      await expect(review.getByRole('listitem')).toHaveCount(24)
      await activate(control('Show more syntax issues'))
      await expect(review.getByRole('listitem')).toHaveCount(27)
      await expect(
        review
          .getByRole('region', { name: 'extras · 25 issues', exact: true })
          .getByRole('button', { name: 'Line 23, column 1 Unexpected }', exact: true }),
      ).toBeFocused()
      expect(errors).toEqual([])
    })

    test('可批次修正所選 CSS 語法提示並一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
      await expect(live).toBeVisible()
      const original = [
        { id: 'workshop', rules: '.workshop-heading { border-radius: 12px; }' },
        { id: 'phone', rules: '.workshop-heading {\r\n  border-radius: calc(20px + 5px;\r\n}' },
        { id: 'editorial', rules: '/* keep */\r\n.other { color: red; }\r\n}\r\n}\r\n' },
        { id: 'extras', rules: Array.from({ length: 25 }, () => '}').join('\n') },
      ]
      await page.evaluate((stylesheets) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.updateStylesheets?.(engine.toJSON().stylesheets, stylesheets)
      }, original)
      const read = () =>
        page.evaluate(
          () => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets,
        )
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const toggle = (checkbox: Locator) => (touch ? checkbox.tap() : checkbox.press('Space'))
      await activate(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Document stylesheets')
      await activate(page.getByRole('option', { name: /^Document stylesheets/ }))

      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const control = (name: string) => dialog.getByRole('button', { name, exact: true })
      const review = dialog.getByRole('region', { name: 'Document CSS syntax', exact: true })
      const scope = review.getByRole('combobox', { name: 'Check scope', exact: true })
      const batch = review.getByRole('region', { name: 'Review syntax fixes', exact: true })
      const stage = control('Stage selected fixes')
      const apply = control('Apply stylesheets')
      const undo = control('Undo draft change')
      const redo = control('Redo draft change')
      const selectAll = batch.getByRole('checkbox', { name: 'Select all fixes', exact: true })
      const selectedCount = (selected: number, total: number) =>
        batch.getByRole('status').filter({ hasText: `Selected ${selected} of ${total} fixes` })
      const allIssues = review.getByText('Syntax issues 28 · Stylesheets affected 3', {
        exact: true,
      })
      const remainingIssues = review.getByText('Syntax issues 25 · Stylesheets affected 1', {
        exact: true,
      })

      await activate(control('Check CSS syntax'))
      await scope.selectOption({ label: 'editorial' })
      const reviewEditorial = control('Review fixes (2)')
      await activate(reviewEditorial)
      await expect(batch.getByRole('heading')).toBeFocused()
      await expect(selectedCount(2, 2)).toBeVisible()
      await expect(batch.getByRole('listitem')).toHaveCount(2)
      await expect(
        batch.getByRole('checkbox', { name: /editorial Remove } at line 3, column 1/ }),
      ).toBeChecked()
      await expect(apply).toBeHidden()
      expect(await review.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('document-css-syntax-batch.png'),
          animations: 'disabled',
        })
      }
      if (touch) await activate(control('Cancel batch'))
      else await page.keyboard.press('Escape')
      await expect(batch).toBeHidden()
      await expect(reviewEditorial).toBeFocused()
      await expect(undo).toBeDisabled()
      await expect(apply).toBeDisabled()

      await scope.selectOption({ label: 'All stylesheets' })
      await activate(control('Review fixes (28)'))
      await expect(batch.getByRole('listitem')).toHaveCount(24)
      await expect(stage).toBeInViewport()
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('document-css-syntax-batch-all.png'),
          animations: 'disabled',
        })
      }
      await toggle(selectAll)
      await expect(stage).toBeDisabled()
      await expect(selectedCount(0, 28)).toBeVisible()
      await activate(control('Show more fixes'))
      const firstNew = batch.getByRole('checkbox', { name: /extras Remove } at line 22, column 1/ })
      await expect(firstNew).toBeFocused()
      await expect(firstNew).not.toBeChecked()
      await expect(batch.getByRole('listitem')).toHaveCount(28)
      await toggle(batch.getByRole('checkbox', { name: /phone Insert \) at line 2, column / }))
      for (const checkbox of await batch
        .getByRole('checkbox', { name: /^editorial Remove }/ })
        .all())
        await toggle(checkbox)
      await expect(selectedCount(3, 28)).toBeVisible()
      await activate(stage)
      await expect(batch).toBeHidden()
      await expect(remainingIssues).toBeVisible()
      await expect(
        dialog.getByText('Added the selected fixes to the draft. Undo reverts the whole batch.'),
      ).toBeVisible()
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      expect(await read()).toEqual(original)

      await activate(control('Review fixes (25)'))
      await activate(undo)
      await expect(batch).toBeHidden()
      await expect(allIssues).toBeVisible()
      await expect(undo).toBeDisabled()
      await expect(apply).toBeDisabled()
      await activate(redo)
      await expect(remainingIssues).toBeVisible()
      await activate(apply)
      await expect(live).toHaveCSS('border-top-left-radius', '25px')
      expect(await read()).toEqual([
        original[0],
        { ...original[1], rules: original[1]!.rules.replace('5px;', '5px);') },
        { ...original[2], rules: original[2]!.rules.replaceAll('\r\n}', '\r\n') },
        original[3],
      ])
      expect(errors).toEqual([])
    })

    test('可從語法修正核對草稿差異與版面，返回後接續原範圍', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
      await expect(live).toBeVisible()
      const original = [
        { id: 'layout', rules: ':root { --workshop-accent: blue; }' },
        {
          id: 'workshop',
          rules: [
            '.workshop-heading { border-radius: 12px; }',
            '/* Separate rules */',
            '.workshop-heading { opacity: .8; }',
          ].join('\n'),
        },
      ]
      await page.evaluate((stylesheets) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.updateStylesheets?.(engine.toJSON().stylesheets, stylesheets)
      }, original)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Document stylesheets')
      await activate(page.getByRole('option', { name: /^Document stylesheets/ }))

      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const control = (name: string) => dialog.getByRole('button', { name, exact: true })
      const editor = dialog.getByRole('textbox', { name: 'CSS rules' })
      const sheets = dialog.getByRole('listbox', { name: 'Stylesheet order' })
      const audit = dialog.getByRole('region', { name: 'Document CSS syntax' })
      const scope = audit.getByRole('combobox', { name: 'Check scope' })
      const review = dialog.getByRole('region', { name: 'Stylesheet draft changes' })
      const sheet = review.getByRole('combobox', { name: 'Changed stylesheet' })
      const block = review.getByRole('combobox', { name: 'CSS change block' })
      const compared = dialog.getByRole('group', { name: 'Before and draft comparison' })
      const headingIn = (name: string) =>
        compared
          .getByRole('region', { name, exact: true })
          .frameLocator('iframe')
          .locator('[data-sigil-id="heading"]')
      const compare = control('Compare draft layout')
      const diff = control('Review changes')
      const layout = original[0]!.rules.replace('blue', 'red')
      const invalid = original[1]!.rules.replace('12px;', 'calc(20px + 5px;').replace('.8;', '.5;')
      await editor.fill(layout)
      await sheets.selectOption({ label: 'workshop' })
      await editor.fill(invalid)
      await sheets.selectOption({ label: 'layout' })
      await activate(control('Check CSS syntax'))
      await scope.selectOption({ label: 'workshop' })
      await activate(control('Review fixes (1)'))
      await expect(diff).toBeHidden()
      await activate(control('Stage selected fixes'))
      await activate(diff)
      await expect(audit).toBeHidden()
      await expect(sheet.locator('option:checked')).toHaveText('workshop')
      const secondBlock = 'Block 2 · Draft line 3'
      await block.selectOption({ label: secondBlock })
      await activate(compare)
      await expect(review).toBeHidden()
      await expect(control('Back to single preview')).toBeFocused()
      await expect(headingIn('Before')).toHaveCSS('border-top-left-radius', '12px')
      await expect(headingIn('Draft')).toHaveCSS('border-top-left-radius', '25px')
      await expect(headingIn('Before')).toHaveCSS('opacity', '0.8')
      await expect(headingIn('Draft')).toHaveCSS('opacity', '0.5')
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      if (touch) {
        await dialog.getByRole('combobox', { name: 'Preview device' }).selectOption('mobile')
        for (const pane of ['Before', 'Draft']) {
          await expect(headingIn(pane)).toBeVisible()
          expect(
            await headingIn(pane).evaluate((el) => el.ownerDocument.defaultView!.innerWidth),
          ).toBe(375)
        }
      }
      if (info.project.name === 'chromium') {
        await headingIn('Before').scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('syntax-fix-layout-comparison.png'),
          animations: 'disabled',
        })
      }
      if (touch) await activate(control('Back to draft changes'))
      else await page.keyboard.press('Escape')
      await expect(compared).toBeHidden()
      await expect(compare).toBeFocused()
      await expect(sheet.locator('option:checked')).toHaveText('workshop')
      await expect(block.locator('option:checked')).toHaveText(secondBlock)
      await activate(control('Back to syntax check'))
      await expect(diff).toBeFocused()
      await expect(scope.locator('option:checked')).toHaveText('workshop')
      await expect(audit.getByText('Stylesheets checked 1 · Structural syntax clear')).toBeVisible()
      await activate(control('Undo draft change'))
      await expect(audit.getByText('Syntax issues 1 · Stylesheets affected 1')).toBeVisible()
      await activate(control('Redo draft change'))
      await expect(audit.getByText('Stylesheets checked 1 · Structural syntax clear')).toBeVisible()

      await activate(diff)
      await block.selectOption({ label: secondBlock })
      await activate(control('Go to draft source'))
      await expect(editor).toBeFocused()
      expect(
        await editor.evaluate((el: HTMLTextAreaElement) =>
          el.value.slice(el.selectionStart, el.selectionEnd),
        ),
      ).toBe('.workshop-heading { opacity: .5; }')
      await activate(control('Return to syntax check'))
      await expect(scope.locator('option:checked')).toHaveText('workshop')
      await activate(control('Apply stylesheets'))
      await expect(live).toHaveCSS('border-top-left-radius', '25px')
      await expect(live).toHaveCSS('opacity', '0.5')
      expect(
        await page.evaluate(
          () => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets,
        ),
      ).toEqual([
        { ...original[0], rules: layout },
        { ...original[1], rules: invalid.replace('5px;', '5px);') },
      ])
      expect(errors).toEqual([])
    })

    test('可快速修正個別 CSS 語法提示並保留原始換行', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
      await expect(live).toBeVisible()
      const original = [
        '.workshop-heading {',
        '  border-radius: calc(18px + 6px;',
        '}',
        '.workshop-heading::before {',
        '  content: "Agenda',
        '}',
        '}',
        '.other { opacity: .8; }',
        '/* keep this note *',
      ].join('\r\n')
      await page.evaluate((rules) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.updateStylesheets?.(engine.toJSON().stylesheets, [{ id: 'workshop', rules }])
      }, original)
      const saved = () =>
        page.evaluate(
          () =>
            (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets?.[0]
              ?.rules,
        )
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Document stylesheets')
      await activate(page.getByRole('option', { name: /^Document stylesheets/ }))
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const control = (name: string) => dialog.getByRole('button', { name, exact: true })
      const css = dialog.getByRole('textbox', { name: 'CSS rules', exact: true })
      const issues = dialog.locator('details.sigil-page-stylesheets-diagnostics')
      const summary = issues.locator('summary')
      await expect(summary).toHaveText('CSS syntax · 4 issues')
      await expect(control('Apply stylesheets')).toBeDisabled()
      await activate(summary)
      const closeParen = issues.getByRole('button', { name: /^Insert \) at line 2, column / })
      if (info.project.name === 'chromium') {
        await closeParen.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('stylesheet-syntax-quick-fixes.png'),
          animations: 'disabled',
        })
      }
      await activate(closeParen)
      const first = original.replace('6px;', '6px);')
      const normalized = (source: string) => source.replaceAll('\r\n', '\n')
      await expect(css).toHaveValue(normalized(first))
      await expect(css).toBeFocused()
      const caret = normalized(first).indexOf(');') + 1
      expect(
        await css.evaluate((field: HTMLTextAreaElement) => [
          field.selectionStart,
          field.selectionEnd,
        ]),
      ).toEqual([caret, caret])
      await expect(summary).toHaveText('CSS syntax · 3 issues')
      await expect(dialog.getByText('Added the syntax fix to the draft.')).toBeVisible()
      expect(await saved()).toBe(original)
      await activate(control('Undo draft change'))
      await expect(css).toHaveValue(normalized(original))
      await expect(summary).toHaveText('CSS syntax · 4 issues')
      await activate(control('Redo draft change'))
      await expect(css).toHaveValue(normalized(first))
      await expect(summary).toHaveText('CSS syntax · 3 issues')
      await activate(issues.getByRole('button', { name: /^Insert " at line 5, column / }))
      await activate(
        issues.getByRole('button', { name: 'Remove } at line 7, column 1', exact: true }),
      )
      await activate(issues.getByRole('button', { name: /^Insert \/ at line 9, column / }))
      const expected = first.replace('"Agenda', '"Agenda"').replace('}\r\n}\r\n', '}\r\n\r\n') + '/'
      await expect(css).toHaveValue(normalized(expected))
      await expect(issues).toBeHidden()
      await activate(control('Preview layout'))
      await expect(dialog.frameLocator('iframe').locator('[data-sigil-id="heading"]')).toHaveCSS(
        'border-top-left-radius',
        '24px',
      )
      await activate(control('Apply stylesheets'))
      expect(await saved()).toBe(expected)
      await expect(live).toHaveCSS('border-top-left-radius', '24px')
      expect(errors).toEqual([])
    })

    test('CSS 語法提示可定位問題並隨修正與復原更新', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
      await expect(live).toBeVisible()
      const original = [
        { id: 'workshop', rules: '.workshop-heading { border-radius: 12px; }' },
        { id: 'support', rules: '.other { opacity: .8; }' },
      ]
      await page.evaluate((sheets) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.updateStylesheets?.(engine.toJSON().stylesheets, sheets)
      }, original)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Document stylesheets')
      await activate(page.getByRole('option', { name: /^Document stylesheets/ }))
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const control = (name: string) => dialog.getByRole('button', { name, exact: true })
      const css = dialog.getByRole('textbox', { name: 'CSS rules', exact: true })
      const issues = dialog.locator('details.sigil-page-stylesheets-diagnostics')
      const summary = issues.locator('summary')
      const order = dialog.getByRole('listbox', { name: 'Stylesheet order' })
      const broken = [
        '.workshop-heading {',
        '  border-radius: 28px;',
        '  content: "unfinished',
        '}',
        '.other { padding: calc(2px;',
        '}',
      ].join('\n')
      await expect(issues).toBeHidden()
      await css.fill(broken)
      await expect(summary).toHaveText('CSS syntax · 2 issues')
      await expect(css).toHaveAccessibleDescription('CSS syntax · 2 issues')
      await expect(css).toBeFocused()
      await expect(control('Apply stylesheets')).toBeEnabled()
      await order.selectOption({ label: 'support' })
      await expect(issues).toBeHidden()
      await order.selectOption({ label: 'workshop' })
      await expect(summary).toHaveText('CSS syntax · 2 issues')
      await activate(summary)
      const stringIssue = issues.getByRole('button', {
        name: /Line 3, column 12.*String is missing/,
      })
      if (info.project.name === 'chromium') {
        await stringIssue.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('stylesheet-syntax-issues.png'),
          animations: 'disabled',
        })
      }
      await activate(stringIssue)
      await expect(css).toBeFocused()
      const selection = () =>
        css.evaluate((field: HTMLTextAreaElement) => ({
          start: field.selectionStart,
          text: field.value.slice(field.selectionStart, field.selectionEnd),
        }))
      expect(await selection()).toEqual({ start: broken.indexOf('"unfinished'), text: '"' })
      const repairedString = broken.replace('"unfinished', '"unfinished";')
      await css.fill(repairedString)
      await expect(summary).toHaveText('CSS syntax · 1 issue')
      const parenthesis = issues.getByRole('button', {
        name: /Line 5, column \d+.*Missing closing \)/,
      })
      await activate(parenthesis)
      await expect(css).toBeFocused()
      expect(await selection()).toEqual({ start: repairedString.indexOf('(2px'), text: '(' })
      const repaired = repairedString.replace('calc(2px;', 'calc(2px);')
      await css.fill(repaired)
      await expect(issues).toBeHidden()
      await expect(css).not.toHaveAttribute('aria-describedby')
      await activate(control('Undo draft change'))
      await expect(css).toHaveValue(repairedString)
      await expect(summary).toHaveText('CSS syntax · 1 issue')
      await activate(control('Redo draft change'))
      await expect(css).toHaveValue(repaired)
      await expect(issues).toBeHidden()
      await css.fill(repaired + '\n)))))))))')
      await expect(summary).toHaveText('CSS syntax · 9 issues')
      await expect(issues.getByRole('listitem')).toHaveCount(8)
      await activate(control('Show more syntax issues'))
      await expect(issues.getByRole('listitem')).toHaveCount(9)
      await expect(
        issues.getByRole('button', { name: /Line 7, column 9.*Unexpected \)/ }),
      ).toBeFocused()
      await activate(control('Undo draft change'))
      await expect(css).toHaveValue(repaired)
      await expect(issues).toBeHidden()
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      await activate(control('Apply stylesheets'))
      await expect(live).toHaveCSS('border-top-left-radius', '28px')
      expect(errors).toEqual([])
    })

    test('可從 CSS 游標開啟正確的規則操作', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
      await expect(live).toBeVisible()
      const source = [
        '/* File note */',
        '@supports (display: grid) {',
        '  .workshop-heading { border-radius: 18px; }',
        '}',
        'article {',
        '  & > a { opacity: .8; }',
        '}',
      ].join('\r\n')
      await page.evaluate((rules) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.updateStylesheets?.(engine.toJSON().stylesheets, [{ id: 'workshop', rules }])
      }, source)
      const saved = () =>
        page.evaluate(
          () =>
            (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets?.[0]
              ?.rules,
        )
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Document stylesheets')
      await activate(page.getByRole('option', { name: /^Document stylesheets/ }))
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const control = (name: string) => dialog.getByRole('button', { name, exact: true })
      const css = dialog.getByRole('textbox', { name: 'CSS rules', exact: true })
      const locate = control('Select rule at cursor')
      const selected = dialog.getByRole('region', { name: 'Selected CSS rule', exact: true })
      const more = dialog.getByText('More rule actions', { exact: true })
      const moveCursor = async (inside: string) => {
        await css.focus()
        return css.evaluate((field: HTMLTextAreaElement, text) => {
          const index = field.value.indexOf(text) + 1
          field.setSelectionRange(index, index)
          return index
        }, inside)
      }
      await moveCursor('File note')
      await activate(locate)
      const guidance = dialog.getByText('Place the cursor inside a complete CSS rule.', {
        exact: true,
      })
      await expect(guidance).toBeVisible()
      await expect(selected).toBeHidden()

      const nested = await moveCursor('opacity')
      const select = () => (touch ? activate(locate) : css.press('Alt+Enter'))
      await select()
      await expect(guidance).toBeHidden()
      await expect(selected).toBeFocused()
      await expect(selected.getByText('& > a', { exact: true })).toBeVisible()
      await expect(selected.getByText('article', { exact: true })).toBeVisible()
      await expect(selected).toHaveAccessibleDescription('& > a article')
      expect(
        await css.evaluate((field: HTMLTextAreaElement) => [
          field.selectionStart,
          field.selectionEnd,
        ]),
      ).toEqual([nested, nested])
      await expect(control('Preview selector')).toBeHidden()
      await expect(control('Duplicate CSS rule')).toBeHidden()
      await activate(more)
      await expect(control('Duplicate CSS rule')).toBeVisible()
      if (touch) await activate(more)
      else {
        await control('Duplicate CSS rule').press('Escape')
        await expect(more).toBeFocused()
      }
      await expect(control('Duplicate CSS rule')).toBeHidden()

      await moveCursor('18px')
      await select()
      await expect(selected).toBeFocused()
      await expect(selected.getByText('.workshop-heading', { exact: true })).toBeVisible()
      await expect(selected.getByText('@supports (display: grid)', { exact: true })).toBeVisible()
      await expect(control('Preview selector')).toBeVisible()
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('stylesheet-cursor-rule.png'),
          animations: 'disabled',
        })
      }
      await activate(control('Edit property values'))
      await dialog
        .getByRole('region', { name: 'Edit property values' })
        .getByRole('textbox', { name: 'Corner radius', exact: true })
        .fill('33px')
      await activate(control('Stage property changes'))
      await expect(css).toHaveValue(source.replace('18px', '33px').replaceAll('\r\n', '\n'))
      expect(await saved()).toBe(source)
      await expect(live).toHaveCSS('border-top-left-radius', '18px')
      await activate(control('Preview selector'))
      await expect(dialog.frameLocator('iframe').locator('[data-sigil-id="heading"]')).toHaveCSS(
        'border-top-left-radius',
        '33px',
      )
      await activate(control('Apply stylesheets'))
      await expect(live).toHaveCSS('border-top-left-radius', '33px')
      expect(await saved()).toBe(source.replace('18px', '33px'))
      expect(errors).toEqual([])
    })

    test('可複製 CSS 規則並用自訂寬度預覽', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
      await expect(live).toBeVisible()
      const rule = '.workshop-heading { border-radius: /* keep */ 14px; }'
      const originalLine = `  ${rule} /* original note */`
      const source = [
        '@supports (display: grid) {',
        originalLine,
        '}',
        '.other { opacity: .8; }',
      ].join('\r\n')
      await page.evaluate((rules) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.updateStylesheets?.(engine.toJSON().stylesheets, [{ id: 'workshop', rules }])
      }, source)
      const saved = () =>
        page.evaluate(
          () =>
            (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets?.[0]
              ?.rules,
        )
      await expect(live).toHaveCSS('border-top-left-radius', '14px')

      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Document stylesheets')
      await activate(page.getByRole('option', { name: /^Document stylesheets/ }))
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const control = (name: string) => dialog.getByRole('button', { name, exact: true })
      const css = dialog.getByRole('textbox', { name: 'CSS rules', exact: true })
      await activate(control('Rule outline'))
      const filter = dialog.getByRole('searchbox', { name: 'Filter rules' })
      await filter.fill('workshop-heading')
      await activate(dialog.locator('.sigil-stylesheet-search-results button'))
      await activate(dialog.getByText('More rule actions', { exact: true }))
      const trigger = control('Duplicate CSS rule')
      await activate(trigger)
      const copy = dialog.getByRole('region', { name: 'Duplicate CSS rule', exact: true })
      const condition = copy.getByRole('combobox', { name: 'Width condition for the copy' })
      await expect(condition).toBeFocused()
      await expect(condition).toHaveValue('same')
      await activate(control('Cancel copy'))
      await expect(trigger).toBeFocused()
      await expect(css).toHaveValue(source.replaceAll('\r\n', '\n'))
      await activate(trigger)
      await condition.selectOption({ label: 'Custom width range' })
      const minimum = copy.getByRole('textbox', { name: 'Minimum width (px)' })
      const maximum = copy.getByRole('textbox', { name: 'Maximum width (px)' })
      const stageCopy = control('Stage rule copy')
      await minimum.fill('650')
      await maximum.fill('640')
      await expect(minimum).toHaveAttribute('aria-invalid', 'true')
      await expect(stageCopy).toBeDisabled()
      await minimum.fill('350')
      const media = '@media (min-width: 350px) and (max-width: 640px)'
      await expect(copy.getByText(media, { exact: true })).toBeVisible()
      await expect(copy.getByText(/stays in its original scope/)).toBeVisible()
      if (info.project.name === 'chromium') {
        await condition.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('copy-css-rule.png'),
          animations: 'disabled',
        })
      }
      await activate(stageCopy)
      await expect(css).toBeFocused()
      await expect(control('Apply stylesheets')).toBeEnabled()
      await activate(control('Undo draft change'))
      await expect(css).toHaveValue(source.replaceAll('\r\n', '\n'))
      await expect(trigger).toBeVisible()
      await expect(control('Apply stylesheets')).toBeDisabled()
      await activate(control('Redo draft change'))
      const selected = await css.evaluate((field: HTMLTextAreaElement) => ({
        text: field.value.slice(field.selectionStart, field.selectionEnd),
        start: field.selectionStart,
        last: field.value.lastIndexOf('.workshop-heading'),
      }))
      expect(selected.text).toBe(rule)
      expect(selected.start).toBe(selected.last)
      expect(await saved()).toBe(source)

      await activate(control('Edit property values'))
      const properties = dialog.getByRole('region', { name: 'Edit property values' })
      await properties.getByRole('textbox', { name: 'Corner radius', exact: true }).fill('29px')
      await expect(control('Undo draft change')).toBeDisabled()
      await activate(control('Stage property changes'))
      await activate(control('Preview selector'))
      await activate(control('Compare rule breakpoint'))
      const comparison = dialog.getByRole('group', { name: 'Rule breakpoint comparison' })
      const pair = dialog.getByRole('combobox', { name: 'Width pair', exact: true })
      for (const [lower, upper, lowerRadius, upperRadius] of [
        [349, 350, '14px', '29px'],
        [640, 641, '29px', '14px'],
      ] as const) {
        await pair.selectOption({ label: `${lower} / ${upper} px` })
        for (const [width, radius] of [
          [lower, lowerRadius],
          [upper, upperRadius],
        ] as const) {
          const heading = comparison
            .getByRole('region', { name: `${width} px`, exact: true })
            .frameLocator('iframe')
            .locator('[data-sigil-id="heading"]')
          await expect(heading).toHaveCSS('border-top-left-radius', radius)
          expect(await heading.evaluate((el) => el.ownerDocument.defaultView!.innerWidth)).toBe(
            width,
          )
        }
      }
      await expect(live).toHaveCSS('border-top-left-radius', '14px')
      await activate(control('Apply stylesheets'))
      expect(await saved()).toBe(
        source.replace(
          originalLine,
          [originalLine, `  ${media} {`, `    ${rule.replace('14px', '29px')}`, '  }'].join('\r\n'),
        ),
      )
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await saved()).toBe(source)
      expect(errors).toEqual([])
    })

    test('可交換同範圍的 CSS 規則並對照層疊結果', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
      await expect(live).toBeVisible()
      const first = [
        '  /* Heading baseline */',
        '  .workshop-heading { border-radius: 8px; }',
      ].join('\r\n')
      const second = [
        '  /* Heading override */',
        '  [class~="workshop-heading"] { border-radius: 22px; } /* authored */',
      ].join('\r\n')
      const source = ['@supports (display: grid) {', first, second, '}'].join('\r\n')
      await page.evaluate((rules) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.updateStylesheets?.(engine.toJSON().stylesheets, [{ id: 'workshop', rules }])
      }, source)
      const saved = () =>
        page.evaluate(
          () =>
            (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets?.[0]
              ?.rules,
        )
      await expect(live).toHaveCSS('border-top-left-radius', '22px')
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Document stylesheets')
      await activate(page.getByRole('option', { name: /^Document stylesheets/ }))
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const control = (name: string) => dialog.getByRole('button', { name, exact: true })
      const css = dialog.getByRole('textbox', { name: 'CSS rules', exact: true })
      await activate(control('Rule outline'))
      await dialog.getByRole('searchbox', { name: 'Filter rules' }).fill('class~')
      await activate(dialog.locator('.sigil-stylesheet-search-results button'))
      await activate(control('Edit property values'))
      await dialog
        .getByRole('region', { name: 'Edit property values' })
        .getByRole('textbox', { name: 'Corner radius', exact: true })
        .fill('26px')
      await activate(control('Stage property changes'))
      await activate(dialog.getByText('More rule actions', { exact: true }))
      await activate(control('Reorder CSS rule'))
      const order = dialog.getByRole('region', { name: 'Reorder CSS rule', exact: true })
      const earlier = order.getByRole('button', { name: 'Move rule earlier', exact: true })
      const later = order.getByRole('button', { name: 'Move rule later', exact: true })
      await expect(earlier).toBeFocused()
      await expect(earlier).toHaveAccessibleDescription('.workshop-heading')
      await expect(later).toBeHidden()
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('stylesheet-rule-order.png'),
          animations: 'disabled',
        })
      }
      await activate(earlier)
      await expect(later).toBeFocused()
      await expect(earlier).toBeHidden()
      const expected = [
        '@supports (display: grid) {',
        second.replace('22px', '26px'),
        first,
        '}',
      ].join('\r\n')
      await expect(css).toHaveValue(expected.replaceAll('\r\n', '\n'))
      expect(
        await css.evaluate((field: HTMLTextAreaElement) =>
          field.value.slice(field.selectionStart, field.selectionEnd),
        ),
      ).toBe('[class~="workshop-heading"] { border-radius: 26px; }')
      expect(await saved()).toBe(source)
      const compare = control('Compare rule order')
      await activate(control('Undo draft change'))
      await expect(css).toHaveValue(source.replace('22px', '26px').replaceAll('\r\n', '\n'))
      await expect(compare).toBeHidden()
      await activate(control('Redo draft change'))
      await expect(css).toHaveValue(expected.replaceAll('\r\n', '\n'))
      await activate(compare)
      const comparison = dialog.getByRole('group', { name: 'Rule order comparison', exact: true })
      const heading = (name: string) =>
        comparison
          .getByRole('region', { name, exact: true })
          .frameLocator('iframe')
          .locator('[data-sigil-id="heading"]')
      await expect(heading('Before reordering')).toHaveCSS('border-top-left-radius', '26px')
      await expect(heading('After reordering')).toHaveCSS('border-top-left-radius', '8px')
      await expect(heading('After reordering')).toHaveAttribute('data-sigil-preview-current', '')
      await expect(live).toHaveCSS('border-top-left-radius', '22px')
      await activate(control('Apply stylesheets'))
      expect(await saved()).toBe(expected)
      await expect(live).toHaveCSS('border-top-left-radius', '8px')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await saved()).toBe(source)
      expect(errors).toEqual([])
    })

    test('可移除 CSS 規則並對照緊鄰的草稿狀態', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
      await expect(live).toBeVisible()
      const target = '  .workshop-heading { border-radius: 12px; }\r\n'
      const source =
        '.workshop-heading { border-radius: 6px; }\r\n' +
        '@supports (display: grid) {\r\n  /* Keep this note. */\r\n' +
        target +
        '  .other { opacity: .8; }\r\n}\r\n'
      await page.evaluate((rules) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.updateStylesheets?.(engine.toJSON().stylesheets, [{ id: 'workshop', rules }])
      }, source)
      const saved = () =>
        page.evaluate(
          () =>
            (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets?.[0]
              ?.rules,
        )
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Document stylesheets')
      await activate(page.getByRole('option', { name: /^Document stylesheets/ }))
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const control = (name: string) => dialog.getByRole('button', { name, exact: true })
      const css = dialog.getByRole('textbox', { name: 'CSS rules', exact: true })
      await activate(control('Rule outline'))
      const filter = dialog.getByRole('searchbox', { name: 'Filter rules' })
      await filter.fill('grid workshop-heading')
      const result = dialog.locator('.sigil-stylesheet-search-results button')
      await activate(result)
      await activate(control('Edit property values'))
      const properties = dialog.getByRole('region', { name: 'Edit property values' })
      await properties.getByRole('textbox', { name: 'Corner radius', exact: true }).fill('27px')
      await activate(control('Stage property changes'))
      const edited = source.replace('12px', '27px').replaceAll('\r\n', '\n')
      await activate(dialog.getByText('More rule actions', { exact: true }))
      const remove = control('Remove CSS rule')
      const review = dialog.getByRole('region', { name: 'Remove CSS rule', exact: true })
      await activate(remove)
      const cancel = control('Cancel removal')
      await expect(cancel).toBeFocused()
      if (touch) await activate(cancel)
      else await cancel.press('Escape')
      await expect(remove).toBeFocused()
      await expect(css).toHaveValue(edited)
      await activate(remove)
      await expect(
        review.getByText('workshop · @supports (display: grid)', { exact: true }),
      ).toBeVisible()
      await expect(review.locator('pre')).toHaveText(target.trim().replace('12px', '27px'))
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('stylesheet-remove-rule.png'),
          animations: 'disabled',
        })
      }
      await activate(control('Remove from draft'))
      const compare = control('Compare removal')
      await expect(compare).toBeFocused()
      const remaining = source.replace(target, '')
      await expect(css).toHaveValue(remaining.replaceAll('\r\n', '\n'))
      await expect(result).toHaveCount(0)
      expect(await saved()).toBe(source)
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      await activate(control('Undo draft change'))
      await expect(css).toHaveValue(edited)
      await expect(result).toHaveCount(1)
      await expect(remove).toBeVisible()
      await activate(control('Redo draft change'))
      await expect(css).toHaveValue(remaining.replaceAll('\r\n', '\n'))
      await activate(compare)
      const comparison = dialog.getByRole('group', { name: 'Rule removal comparison' })
      const heading = (name: string) =>
        comparison
          .getByRole('region', { name, exact: true })
          .frameLocator('iframe')
          .locator('[data-sigil-id="heading"]')
      await expect(heading('Before removal')).toHaveCSS('border-top-left-radius', '27px')
      await expect(heading('After removal')).toHaveCSS('border-top-left-radius', '6px')
      await expect(heading('After removal')).toHaveAttribute('data-sigil-preview-current', '')
      await activate(control('Back to single preview'))
      await expect(comparison).toBeHidden()
      await activate(control('Compare removal'))
      await expect(heading('Before removal')).toHaveCSS('border-top-left-radius', '27px')
      await activate(control('Apply stylesheets'))
      expect(await saved()).toBe(remaining)
      await expect(live).toHaveCSS('border-top-left-radius', '6px')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await saved()).toBe(source)
      expect(errors).toEqual([])
    })

    test('可對照移除僅存在草稿的巢狀 CSS 規則', async ({ page }) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
      await expect(live).toBeVisible()
      const baseline = '.workshop-heading {\n}\n'
      await page.evaluate((rules) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.updateStylesheets?.(engine.toJSON().stylesheets, [{ id: 'workshop', rules }])
      }, baseline)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Document stylesheets')
      await activate(page.getByRole('option', { name: /^Document stylesheets/ }))
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const control = (name: string) => dialog.getByRole('button', { name, exact: true })
      const css = dialog.getByRole('textbox', { name: 'CSS rules', exact: true })
      await css.fill(baseline.replace('}', '  & { border-radius: 31px; }\n}'))
      await activate(control('Rule outline'))
      await dialog.getByRole('searchbox', { name: 'Filter rules' }).fill('&')
      await activate(dialog.locator('.sigil-stylesheet-search-results button'))
      await expect(control('Preview selector')).toBeHidden()
      await activate(dialog.getByText('More rule actions', { exact: true }))
      await activate(control('Remove CSS rule'))
      await activate(control('Remove from draft'))
      await expect(css).toHaveValue(baseline)
      await expect(control('Apply stylesheets')).toBeDisabled()
      await activate(control('Compare removal'))
      const comparison = dialog.getByRole('group', { name: 'Rule removal comparison' })
      const heading = (name: string) =>
        comparison
          .getByRole('region', { name, exact: true })
          .frameLocator('iframe')
          .locator('[data-sigil-id="heading"]')
      await expect(heading('Before removal')).toHaveCSS('border-top-left-radius', '31px')
      await expect(heading('After removal')).toHaveCSS('border-top-left-radius', '0px')
      await expect(control('Apply stylesheets')).toBeHidden()
      await activate(control('Back to CSS editor'))
      await expect(control('Compare removal')).toBeFocused()
      await activate(control('Cancel'))
      await expect(live).toHaveCSS('border-top-left-radius', '0px')
      expect(errors).toEqual([])
    })

    test('可在樣式表草稿中復原輸入及排序並接續編輯', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
      await expect(live).toBeVisible()
      const original = [
        { id: 'base', rules: '/* Original */\r\n.workshop-heading { border-radius: 6px; }' },
        { id: 'theme', rules: '/* Override */\r\n.workshop-heading { border-radius: 12px; }' },
      ]
      await page.evaluate((sheets) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.updateStylesheets?.(engine.toJSON().stylesheets, sheets)
      }, original)
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      const saved = () =>
        page.evaluate(
          () => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets,
        )
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Document stylesheets')
      await activate(page.getByRole('option', { name: /^Document stylesheets/ }))
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const control = (name: string) => dialog.getByRole('button', { name, exact: true })
      const undo = control('Undo draft change')
      const redo = control('Redo draft change')
      const apply = control('Apply stylesheets')
      const css = dialog.getByRole('textbox', { name: 'CSS rules', exact: true })
      const name = dialog.getByRole('textbox', { name: 'Stylesheet name', exact: true })
      const order = dialog.getByRole('listbox', { name: 'Stylesheet order' })
      const rows = order.getByRole('option')
      const initial = original[1]!.rules.replaceAll('\r\n', '\n')
      const changed = initial.replace('12px', '24px')
      await expect(undo).toBeDisabled()
      await expect(redo).toBeDisabled()
      await order.selectOption({ label: 'theme' })
      await activate(control('Move up'))
      await expect(rows).toHaveText(['theme', 'base'])
      if (touch) await css.fill(changed)
      else {
        await css.focus()
        await css.evaluate((field: HTMLTextAreaElement) => {
          const position = field.value.indexOf('12px')
          field.setSelectionRange(position, position + 2)
        })
        await css.pressSequentially('24')
      }
      await expect(css).toHaveValue(changed)
      const undoText = () => (touch ? activate(undo) : css.press('ControlOrMeta+z'))
      const redoText = () => (touch ? activate(redo) : css.press('ControlOrMeta+Shift+z'))
      await undoText()
      await expect(css).toHaveValue(initial)
      await expect(rows).toHaveText(['theme', 'base'])
      if (!touch) {
        await expect(css).toBeFocused()
        expect(
          await css.evaluate((field: HTMLTextAreaElement) =>
            field.value.slice(field.selectionStart, field.selectionEnd),
          ),
        ).toBe('12')
      }
      await activate(undo)
      await expect(rows).toHaveText(['base', 'theme'])
      await expect(apply).toBeDisabled()
      await expect(redo).toBeFocused()
      await activate(redo)
      await expect(rows).toHaveText(['theme', 'base'])
      await redoText()
      await expect(css).toHaveValue(changed)
      await undoText()
      await expect(css).toHaveValue(initial)
      await name.fill('compact')
      await expect(redo).toBeDisabled()
      await activate(control('Remove stylesheet'))
      await expect(rows).toHaveText(['base'])
      await activate(undo)
      await expect(name).toHaveValue('compact')
      await expect(rows).toHaveText(['compact', 'base'])
      await activate(control('Add stylesheet'))
      await expect(rows).toHaveCount(3)
      await activate(undo)
      await expect(rows).toHaveText(['compact', 'base'])
      expect(await saved()).toEqual(original)
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('stylesheet-draft-history.png'),
          animations: 'disabled',
        })
      }
      await activate(control('Preview layout'))
      await expect(undo).toBeHidden()
      await expect(dialog.frameLocator('iframe').locator('[data-sigil-id="heading"]')).toHaveCSS(
        'border-top-left-radius',
        '6px',
      )
      await activate(apply)
      await expect(live).toHaveCSS('border-top-left-radius', '6px')
      expect(await saved()).toEqual([{ ...original[1], id: 'compact' }, original[0]])
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await saved()).toEqual(original)
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      expect(errors).toEqual([])
    })

    test('可核對樣式表草稿差異、返回改動行並套用', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
      await expect(live).toBeVisible()
      const original = [
        {
          id: 'base',
          rules: [
            '/* Workshop */',
            '.workshop-heading {',
            '  border-radius: 12px;',
            '}',
            'footer { opacity: .8; }',
          ].join('\r\n'),
        },
        { id: 'layout', rules: 'main { display: grid; }' },
        { id: 'obsolete', rules: '.legacy { opacity: .5; }' },
      ]
      await page.evaluate((sheets) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.updateStylesheets?.(engine.toJSON().stylesheets, sheets)
      }, original)
      const saved = () =>
        page.evaluate(
          () => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets,
        )
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Document stylesheets')
      await activate(page.getByRole('option', { name: /^Document stylesheets/ }))
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const control = (name: string) => dialog.getByRole('button', { name, exact: true })
      const names = dialog.getByRole('listbox', { name: 'Stylesheet order' })
      const name = dialog.getByRole('textbox', { name: 'Stylesheet name' })
      const source = dialog.getByRole('textbox', { name: 'CSS rules' })
      const review = control('Review changes')
      await expect(review).toBeHidden()
      const edited = original[0]!.rules.replaceAll('\r\n', '\n').replace('12px', '24px')
      await name.fill('compact')
      await source.fill(edited)
      await activate(control('Move down'))
      await names.selectOption({ label: 'obsolete' })
      await activate(control('Remove stylesheet'))
      await activate(control('Add stylesheet'))
      await name.fill('badges')
      const badges = Array.from(
        { length: 102 },
        (_, index) => `.badge-${index + 1} { opacity: .9; }`,
      ).join('\n')
      await source.fill(badges)
      await activate(review)

      const panel = dialog.getByRole('region', { name: 'Stylesheet draft changes', exact: true })
      await expect(panel.getByRole('heading', { name: 'Stylesheet draft changes' })).toBeFocused()
      const picker = panel.getByRole('combobox', { name: 'Changed stylesheet' })
      await expect(picker.getByRole('option')).toHaveText([
        'layout',
        'base → compact',
        'badges · Added',
        'obsolete · Removed',
      ])
      const lines = panel.getByRole('list', { name: 'CSS line differences' })
      await expect(picker.locator('option:checked')).toHaveText('badges · Added')
      await expect(lines.getByRole('listitem')).toHaveCount(96)
      await activate(control('Show more differences'))
      await expect(lines.getByRole('listitem')).toHaveCount(102)
      await expect(lines.getByText('.badge-102 { opacity: .9; }')).toBeVisible()
      await expect(control('Show more differences')).toBeHidden()
      await picker.selectOption({ label: 'base → compact' })
      await expect(panel.getByText(/Position 1 → 2/)).toBeVisible()
      await expect(panel.getByText('Lines added 1 · Lines removed 1')).toBeVisible()
      const removed = lines.locator('li[data-kind="removed"]')
      const added = lines.locator('li[data-kind="added"]')
      await expect(removed.locator('code')).toHaveText('border-radius: 12px;')
      await expect(added.locator('code')).toHaveText('border-radius: 24px;')
      await expect(removed.getByText('Removed · Before line 3', { exact: true })).toHaveCount(1)
      await expect(added.getByText('Added · Draft line 3', { exact: true })).toHaveCount(1)
      expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      if (info.project.name === 'chromium') {
        await lines.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('stylesheet-draft-differences.png'),
          animations: 'disabled',
        })
      }
      await activate(control('Go to draft source'))
      await expect(panel).toBeHidden()
      await expect(source).toBeFocused()
      expect(
        await source.evaluate((field: HTMLTextAreaElement) =>
          field.value.slice(field.selectionStart, field.selectionEnd),
        ),
      ).toBe('  border-radius: 24px;')
      await expect(name).toHaveValue('compact')
      await activate(review)
      await expect(picker.locator('option:checked')).toContainText('compact')
      await picker.selectOption({ label: 'obsolete · Removed' })
      await expect(lines.locator('li[data-kind="removed"] code')).toHaveText(
        '.legacy { opacity: .5; }',
      )
      await expect(control('Go to draft source')).toBeHidden()
      expect(await saved()).toEqual(original)
      await activate(control('Apply stylesheets'))
      await expect(live).toHaveCSS('border-top-left-radius', '24px')
      expect(await saved()).toEqual([
        original[1],
        { id: 'compact', rules: edited },
        { id: 'badges', rules: badges },
      ])
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await saved()).toEqual(original)
      expect(errors).toEqual([])
    })

    test('可從草稿差異還原單一 CSS 區段而保留其他改動', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
      await expect(live).toBeVisible()
      const original = [
        '/* Workshop */',
        '.workshop-heading { border-radius: 12px; }',
        '/* Separate the declarations. */',
        '.workshop-heading { opacity: .8; }',
        '/* Footer */',
      ].join('\r\n')
      await page.evaluate((rules) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.updateStylesheets?.(engine.toJSON().stylesheets, [{ id: 'workshop', rules }])
      }, original)
      const saved = () =>
        page.evaluate(
          () =>
            (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().stylesheets?.[0]
              ?.rules,
        )
      await expect(live).toHaveCSS('opacity', '0.8')
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function openStylesheets() {
        await activate(button(page, 'Search commands'))
        await page.getByRole('combobox', { name: 'Search commands' }).fill('Document stylesheets')
        await activate(page.getByRole('option', { name: /^Document stylesheets/ }))
      }
      await openStylesheets()
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const control = (name: string) => dialog.getByRole('button', { name, exact: true })
      const source = dialog.getByRole('textbox', { name: 'CSS rules' })
      const review = control('Review changes')
      const before = original.replaceAll('\r\n', '\n')
      const radiusOnly = before.replace('12px', '24px')
      const both = radiusOnly.replace('opacity: .8', 'opacity: .5')
      await source.fill(both)
      await activate(review)
      const panel = dialog.getByRole('region', { name: 'Stylesheet draft changes' })
      const block = panel.getByRole('combobox', { name: 'CSS change block' })
      const revert = control('Revert CSS change')
      await expect(block.getByRole('option')).toHaveText([
        'All changes',
        'Block 1 · Draft line 2',
        'Block 2 · Draft line 4',
      ])
      await expect(revert).toBeDisabled()
      await block.selectOption({ label: 'Block 2 · Draft line 4' })
      const lines = panel.getByRole('list', { name: 'CSS line differences' })
      const removed = lines.locator('li[data-kind="removed"] code')
      const added = lines.locator('li[data-kind="added"] code')
      await expect(removed).toHaveText('.workshop-heading { opacity: .8; }')
      await expect(added).toHaveText('.workshop-heading { opacity: .5; }')
      await expect(revert).toBeEnabled()
      if (info.project.name === 'chromium') {
        await block.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('stylesheet-revert-block.png'),
          animations: 'disabled',
        })
      }
      await activate(revert)
      await expect(panel.getByRole('heading')).toBeFocused()
      await expect(block).toBeHidden()
      await expect(removed).toHaveText('.workshop-heading { border-radius: 12px; }')
      await expect(added).toHaveText('.workshop-heading { border-radius: 24px; }')
      expect(await saved()).toBe(original)
      await activate(control('Back to CSS editor'))
      await expect(source).toHaveValue(radiusOnly)
      await activate(control('Undo draft change'))
      await expect(source).toHaveValue(both)
      await activate(control('Redo draft change'))
      await expect(source).toHaveValue(radiusOnly)
      await activate(review)
      await activate(control('Apply stylesheets'))
      await expect(live).toHaveCSS('border-top-left-radius', '24px')
      await expect(live).toHaveCSS('opacity', '0.8')
      expect(await saved()).toBe(radiusOnly.replace('opacity: .8; }\n', 'opacity: .8; }\r\n'))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await saved()).toBe(original)

      await openStylesheets()
      const originalRadius = await source.inputValue()
      await source.focus()
      await source.evaluate((field: HTMLTextAreaElement) => {
        const at = field.value.indexOf('12px')
        field.setSelectionRange(at, at)
      })
      await activate(control('Select rule at cursor'))
      await activate(control('Edit property values'))
      await dialog
        .getByRole('region', { name: 'Edit property values' })
        .getByRole('textbox', { name: 'Corner radius', exact: true })
        .fill('29px')
      await activate(control('Stage property changes'))
      await activate(review)
      await activate(revert)
      await expect(source).toHaveValue(originalRadius)
      await expect(source).toBeFocused()
      await expect(control('Apply stylesheets')).toBeDisabled()
      expect(await saved()).toBe(original)
      expect(errors).toEqual([])
    })

    test('樣式表外部更新後，載入會清除舊草稿的復原記錄', async ({ page }) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      await expect(
        page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]'),
      ).toBeVisible()
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Document stylesheets')
      await activate(page.getByRole('option', { name: /^Document stylesheets/ }))
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets', exact: true })
      const css = dialog.getByRole('textbox', { name: 'CSS rules', exact: true })
      const undo = button(page, 'Undo draft change')
      const redo = button(page, 'Redo draft change')
      await css.fill('.local { border-radius: 24px; }')
      await expect(undo).toBeEnabled()
      await activate(button(page, 'Review changes'))
      const draftReview = dialog.getByRole('region', { name: 'Stylesheet draft changes' })
      await expect(draftReview).toBeVisible()
      if (touch) {
        await activate(button(page, 'Compare draft layout'))
        await expect(
          dialog.getByRole('group', { name: 'Before and draft comparison' }),
        ).toBeVisible()
      }
      const external = '.external { opacity: .8; }'
      await page.evaluate((rules) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.updateStylesheets?.(engine.toJSON().stylesheets, [{ id: 'external', rules }])
      }, external)
      await expect(draftReview).toBeHidden()
      await expect(dialog.getByRole('group', { name: 'Before and draft comparison' })).toBeHidden()
      await expect(button(page, 'Reload stylesheets')).toBeFocused()
      await expect(undo).toBeDisabled()
      await expect(button(page, 'Apply stylesheets')).toBeDisabled()
      await expect(css).toHaveValue('.local { border-radius: 24px; }')
      await activate(button(page, 'Reload stylesheets'))
      await expect(css).toHaveValue(external)
      await expect(undo).toBeDisabled()
      await expect(redo).toBeDisabled()
      await activate(button(page, 'Cancel'))
      expect(errors).toEqual([])
    })

    test('可新增文件樣式表、檢查順序與裝置預覽並復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="art-photo"]')
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Search commands'))
      const search = page.getByRole('combobox', { name: 'Search commands' })
      await search.fill('Document stylesheets')
      const command = page.getByRole('option', { name: /^Document stylesheets/ })
      await expect(command).toBeVisible()
      await activate(touch ? command : search)
      const dialog = page.getByRole('dialog', { name: 'Document stylesheets' })
      const control = (name: string) => dialog.getByRole('button', { name, exact: true })
      const order = dialog.getByRole('listbox', { name: 'Stylesheet order' })
      const name = dialog.getByRole('textbox', { name: 'Stylesheet name' })
      const css = dialog.getByRole('textbox', { name: 'CSS rules' })
      const apply = control('Apply stylesheets')
      await expect(order).toBeFocused()
      await expect(order.getByRole('option')).toHaveText(['base-workshop', 'art-direction'])
      await name.fill('art-direction')
      await expect(apply).toBeDisabled()
      await name.fill('base-workshop')
      await activate(control('Add stylesheet'))
      await name.fill('workshop-corners')
      const rules =
        '.workshop-cover { border-radius: 36px }\n' +
        '@media (max-width: 480px) { .workshop-cover { border-radius: 20px } }'
      await css.fill(rules)
      await activate(control('Move up'))
      await expect(order.getByRole('option')).toHaveText([
        'base-workshop',
        'workshop-corners',
        'art-direction',
      ])
      await activate(control('Preview layout'))
      const sample = dialog.frameLocator('iframe').locator('[data-sigil-id="art-photo"]')
      await expect(sample).toHaveCSS('border-top-left-radius', '12px')
      await activate(control('Back to CSS editor'))
      await activate(control('Move down'))
      await expect(css).toHaveValue(rules)
      await activate(control('Preview layout'))
      await expect(sample).toHaveCSS('border-top-left-radius', '36px')
      await dialog.getByRole('combobox', { name: 'Preview device' }).selectOption('mobile')
      await expect(sample).toHaveCSS('border-top-left-radius', '20px')
      await activate(control('Before'))
      await expect(sample).toHaveCSS('border-top-left-radius', '12px')
      await activate(control('Draft'))
      await expect(sample).toHaveCSS('border-top-left-radius', '20px')
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      await activate(control('Compare draft'))
      const comparison = dialog.getByRole('group', { name: 'Before and draft comparison' })
      const sampleIn = (name: string) =>
        comparison
          .getByRole('region', { name, exact: true })
          .frameLocator('iframe')
          .locator('[data-sigil-id="art-photo"]')
      await expect(sampleIn('Before')).toHaveCSS('border-top-left-radius', '12px')
      await expect(sampleIn('Draft')).toHaveCSS('border-top-left-radius', '20px')
      await activate(control('Back to single preview'))
      await expect(comparison).toBeHidden()
      await expect(sample).toHaveCSS('border-top-left-radius', '20px')
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('document-css-preview.png'),
          animations: 'disabled',
        })
      await activate(control('Back to CSS editor'))
      await expect(css).toHaveValue(rules)
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('document-css-editor.png'),
          animations: 'disabled',
        })
      await activate(apply)
      await expect(dialog).toBeHidden()
      const state = await page.evaluate(() => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        return { dirty: editor.isDirty(), sheets: editor.toJSON().stylesheets }
      })
      expect(state.dirty).toBe(true)
      expect(state.sheets?.at(-1)).toEqual({ id: 'workshop-corners', rules })
      await expect(live).toHaveCSS('border-top-left-radius', touch ? '20px' : '36px')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect(live).toHaveCSS('border-top-left-radius', '12px')
      expect(
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.isDirty(),
        ),
      ).toBe(false)
      expect(errors).toEqual([])
    })
  })
}

test('Studio 可用指令編輯文件樣式表並更新畫布', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const heading = page
    .frameLocator('.sigil-canvas-iframe')
    .getByRole('heading', { name: '秋日設計工作坊', exact: true })
  await expect(heading).toBeVisible()
  await button(page, '搜尋指令').press('Enter')
  const query = page.getByRole('combobox', { name: '搜尋指令' })
  await query.fill('文件樣式表')
  await expect(page.getByRole('option', { name: /^文件樣式表/ })).toBeVisible()
  await query.press('Enter')
  const dialog = page.getByRole('dialog', { name: '文件樣式表' })
  await dialog.getByRole('button', { name: '新增樣式表' }).press('Enter')
  await dialog.getByRole('textbox', { name: 'CSS 規則' }).fill('h1 { border-radius: 41px }')
  const replace = dialog.locator('details.sigil-sheet-value-replace')
  await replace.getByText('批次取代屬性值', { exact: true }).press('Enter')
  await replace.getByRole('combobox', { name: 'CSS 屬性' }).selectOption('border-radius')
  await replace.getByRole('textbox', { name: '原值（完全相符）' }).fill('41px')
  await replace.getByRole('textbox', { name: '新值' }).fill('43px')
  await button(page, '查找相符值').press('Enter')
  await expect(replace.getByRole('checkbox', { name: /h1/ })).toBeChecked()
  await button(page, '將取代結果加入草稿').press('Enter')
  await expect(dialog.getByRole('textbox', { name: 'CSS 規則' })).toHaveValue(
    'h1 { border-radius: 43px }',
  )
  await dialog.getByRole('button', { name: '套用樣式表' }).press('Enter')
  await expect(dialog).toBeHidden()
  await expect(heading).toHaveCSS('border-top-left-radius', '43px')
  await page.getByRole('treeitem', { name: '活動標題', exact: true }).press('Enter')
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await page.getByRole('tab', { name: '進階', exact: true }).click()
  const classes = page.locator('.sigil-component-classes')
  const edit = classes.getByRole('button', { name: '編輯文件樣式表' })
  await edit.press('Enter')
  const mode = dialog.getByRole('combobox', { name: '搜尋方式' })
  await expect(mode).toHaveValue('component')
  await expect(
    dialog
      .locator('.sigil-stylesheet-search-results button')
      .filter({ hasText: 'border-radius: 43px' }),
  ).toBeVisible()
  await mode.selectOption('text')
  const search = dialog.getByRole('searchbox', { name: '搜尋樣式表' })
  await search.fill('43px')
  await search.press('Enter')
  const source = dialog.getByRole('textbox', { name: 'CSS 規則', exact: true })
  await expect(source).toHaveValue('h1 { border-radius: 43px }')
  expect(
    await source.evaluate((field: HTMLTextAreaElement) =>
      field.value.slice(field.selectionStart, field.selectionEnd),
    ),
  ).toBe('43px')
  await dialog.getByRole('button', { name: '編輯屬性值', exact: true }).press('Enter')
  const form = dialog.getByRole('region', { name: '編輯屬性值' })
  await expect(form.getByText('h1', { exact: true })).toBeVisible()
  const radius = form.getByRole('textbox', { name: '圓角' })
  await expect(radius).toHaveValue('43px')
  await radius.fill('45px')
  await form.getByRole('button', { name: '將屬性變更加入草稿' }).press('Enter')
  await expect(source).toHaveValue('h1 { border-radius: 45px }')
  await expect(heading).toHaveCSS('border-top-left-radius', '43px')
  await dialog.getByRole('button', { name: '套用樣式表', exact: true }).press('Enter')
  await expect(edit).toBeFocused()
  await expect(heading).toHaveCSS('border-top-left-radius', '45px')
  await button(page, '復原').press('Enter')
  await expect(heading).toHaveCSS('border-top-left-radius', '43px')
  await button(page, '復原').press('Enter')
  await expect(heading).not.toHaveCSS('border-top-left-radius', '43px')
  const classNames = classes.getByRole('textbox', { name: '類別名稱', exact: true })
  await classNames.fill('workshop-preview')
  await classes.getByRole('button', { name: '預覽版面', exact: true }).press('Enter')
  const classPreview = page.getByRole('dialog', { name: '預覽類別變更', exact: true })
  await expect(
    classPreview.frameLocator('iframe').getByRole('heading', {
      name: '秋日設計工作坊',
      exact: true,
    }),
  ).toHaveClass('workshop-preview')
  await classPreview.getByRole('button', { name: '返回類別設定', exact: true }).press('Enter')
  await expect(classNames).toBeFocused()
  await expect(classNames).toHaveValue('workshop-preview')
  expect(errors).toEqual([])
})

test('Studio 從圖層選單或指令直達 CSS 類別，保留草稿並辨識鎖定容器', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/activity/')
  const title = page
    .frameLocator('.sigil-canvas-iframe')
    .getByRole('heading', { name: '秋日設計工作坊', exact: true })
  const layer = page.getByRole('treeitem', { name: '活動標題', exact: true })
  const parent = page.getByRole('treeitem', { name: '主視覺', exact: true })
  const original = await title.getAttribute('class')
  await layer.press('Enter')
  await layer.press('Shift+F10')
  const edit = page.getByRole('menuitem', { name: '編輯 CSS 類別', exact: true })
  await edit.press('Enter')
  const classes = page.locator('.sigil-component-classes')
  const names = classes.getByRole('textbox', { name: '類別名稱', exact: true })
  await expect(page.getByRole('tab', { name: '進階', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(names).toBeFocused()
  await names.fill('workshop-draft')
  await page.getByRole('tab', { name: '內容', exact: true }).click()
  const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
  const option = palette.getByRole('option', { name: '編輯 CSS 類別', exact: true })
  async function searchCommand() {
    await button(page, '搜尋指令').press('Enter')
    await palette.getByRole('combobox').fill('編輯 CSS 類別')
  }
  await searchCommand()
  await expect(option).toBeEnabled()
  await option.press('Enter')
  await expect(names).toBeFocused()
  await expect(names).toHaveValue('workshop-draft')
  await expect(title).toHaveAttribute('data-sigil-selected', '1')
  expect(await title.getAttribute('class')).toBe(original)

  await parent.getByRole('button', { name: '鎖定', exact: true }).first().press('Enter')
  await expect(names).toHaveJSProperty('readOnly', true)
  await searchCommand()
  await expect(option).toBeDisabled()
  await expect(option).toHaveAccessibleDescription(/鎖定容器/)
  await page.keyboard.press('Escape')
  await layer.press('Shift+F10')
  await expect(page.getByRole('menu')).toBeVisible()
  await expect(edit).toHaveCount(0)
  await page.keyboard.press('Escape')
  expect(await title.getAttribute('class')).toBe(original)
  expect(errors).toEqual([])
})

test.describe('Studio 320 px 類別捷徑', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

  test('Studio 觸控從畫布直達類別，查看畫布後接續輸入', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/activity/')
    const title = page
      .frameLocator('.sigil-canvas-iframe')
      .getByRole('heading', { name: '秋日設計工作坊', exact: true })
    await expect(title).toBeVisible()
    const target = (await title.boundingBox())!
    await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2)
    await expect(title).toHaveAttribute('data-sigil-selected', '1')
    const original = await title.getAttribute('class')
    const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
    await toolbar.getByRole('button', { name: '更多元件操作', exact: true }).tap()
    await toolbar.getByRole('searchbox', { name: '搜尋元件操作', exact: true }).fill('類別名稱')
    const action = toolbar.getByRole('button', { name: '編輯 CSS 類別', exact: true })
    await expect(action).toBeInViewport({ ratio: 1 })
    await action.tap()
    const classes = page.locator('.sigil-component-classes')
    const names = classes.getByRole('textbox', { name: '類別名稱', exact: true })
    await expect(names).toBeFocused()
    await expect(names).toBeInViewport({ ratio: 1 })
    await names.fill('workshop-draft')
    await expect(names).toBeInViewport({ ratio: 1 })
    await expect(classes.getByRole('button', { name: '預覽版面', exact: true })).toBeInViewport({
      ratio: 1,
    })
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('studio-class-action-320.png'),
        animations: 'disabled',
      })
    await button(page, '看畫布').tap()
    await expect(names).toBeHidden()
    await expect(title).toHaveAttribute('data-sigil-selected', '1')
    expect(await title.getAttribute('class')).toBe(original)
    await button(page, '繼續編輯').press('Enter')
    await expect(names).toBeFocused()
    await expect(names).toHaveValue('workshop-draft')
    await expect(names).toBeInViewport({ ratio: 1 })
    expect(errors).toEqual([])
  })
})

test('樣式表在閱讀、裝置比較與獨立 HTML 依寬度生效，並侷限於文件', async ({
  page,
  browser,
}, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const response = await page.goto('/fixtures/viewport-sdk.html?responsive-source')
  expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
  const sdk = () =>
    page.evaluate(() => {
      const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
      return { doc: editor.toJSON(), dirty: editor.isDirty() }
    })
  const before = await sdk()
  expect(before.dirty).toBe(false)
  expect(before.doc.stylesheets?.map((sheet) => sheet.id)).toEqual([
    'base-workshop',
    'art-direction',
  ])
  expect(findNode(before.doc.root, 'art-photo')?.style).not.toHaveProperty('object-fit')
  await button(page, 'Preview').press('Enter')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const photo = frame.getByRole('img', { name: 'Workshop artwork' })
  const title = frame.getByRole('heading', { name: 'Workshop agenda' })
  for (const [device, position, height] of [
    ['Desktop', '22% 45%', 800],
    ['Mobile', '78% 55%', 600],
    ['Desktop', '22% 45%', 800],
  ] as const) {
    await button(page, device).press('Enter')
    await expect(photo).toHaveCSS('object-fit', 'cover')
    await expect(photo).toHaveCSS('object-position', position)
    await expect(photo).toHaveJSProperty('naturalHeight', height)
    await expect(title).toHaveCSS('font-size', device === 'Mobile' ? '16px' : '32px')
    await expect(title).toHaveCSS('letter-spacing', device === 'Mobile' ? '2px' : '1px')
  }
  await button(page, 'Compare devices').press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Compare devices' })
  const pane = (index: number) =>
    dialog
      .locator('iframe')
      .nth(index)
      .evaluate((frame: HTMLIFrameElement) => {
        const win = frame.contentWindow!
        const element = frame.contentDocument?.querySelector('.workshop-cover')
        const heading = frame.contentDocument?.querySelector('h1')
        if (!element || !heading) return
        const style = win.getComputedStyle(element)
        const title = win.getComputedStyle(heading)
        return {
          width: win.innerWidth,
          fit: style.objectFit,
          position: style.objectPosition,
          fontSize: title.fontSize,
          letterSpacing: title.letterSpacing,
        }
      })
  const layouts = [
    { width: 1024, fit: 'cover', position: '22% 45%', fontSize: '32px', letterSpacing: '1px' },
    { width: 375, fit: 'cover', position: '78% 55%', fontSize: '16px', letterSpacing: '2px' },
  ]
  await expect.poll(() => Promise.all([pane(0), pane(1)])).toEqual(layouts)
  const comparison = await Promise.all([pane(0), pane(1)])
  if (info.project.name === 'chromium')
    await info.attach('document-stylesheets-compare', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await dialog.getByRole('button', { name: 'Close', exact: true }).press('Enter')
  await button(page, 'Back to editing').press('Enter')
  expect(await sdk()).toEqual(before)
  expect(
    await page
      .locator('html')
      .evaluate((root) => getComputedStyle(root).getPropertyValue('--workshop-focus')),
  ).toBe('')

  const rendered = []
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    const published = await reader.newPage()
    for (const mode of ['static', 'hydrated'] as const) {
      const html = await page.evaluate(
        (mode) => (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML(mode),
        mode,
      )
      const file = info.outputPath('workshop-' + mode + '.html')
      await writeFile(file, html)
      await published.goto(pathToFileURL(file).href)
      const exportedPhoto = published.getByRole('img', { name: 'Workshop artwork' })
      const exportedTitle = published.getByRole('heading', { name: 'Workshop agenda' })
      for (const layout of layouts) {
        await published.setViewportSize({ width: layout.width, height: 800 })
        await expect(exportedPhoto).toHaveCSS('object-fit', layout.fit)
        await expect(exportedPhoto).toHaveCSS('object-position', layout.position)
        await expect(exportedTitle).toHaveCSS('font-size', layout.fontSize)
        await expect(exportedTitle).toHaveCSS('letter-spacing', layout.letterSpacing)
        await expect
          .poll(() => exportedPhoto.evaluate((el: HTMLImageElement) => el.naturalHeight))
          .toBe(layout.width > 600 ? 800 : 600)
        rendered.push({
          mode,
          width: layout.width,
          ...(await exportedTitle.evaluate((el) => ({
            fontSize: getComputedStyle(el).fontSize,
            letterSpacing: getComputedStyle(el).letterSpacing,
          }))),
          ...(await exportedPhoto.evaluate((el: HTMLImageElement) => ({
            fit: getComputedStyle(el).objectFit,
            position: getComputedStyle(el).objectPosition,
            source: new URL(el.currentSrc).pathname,
            naturalHeight: el.naturalHeight,
          }))),
        })
      }
    }
  } finally {
    await reader.close()
  }
  await info.attach('document-stylesheets', {
    contentType: 'application/json',
    body: JSON.stringify({ comparison, rendered }),
  })
  expect(errors).toEqual([])
})
