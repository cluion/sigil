import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { findNode } from '@cluion/sigil-core'
import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { prepareDemo } from './demo-fixture'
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
      expect(errors).toEqual([])
    })

    test('可預覽跨容器的 CSS 類別批次替換並一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?responsive-source')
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
      const search = page.getByRole('searchbox', { name: 'Search layers', exact: true })
      await search.fill('class:legacy')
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
      const live = page.frameLocator('.sigil-canvas-iframe')
      const first = live.locator('[data-sigil-id="first-card"]')
      const second = live.locator('[data-sigil-id="second-card"]')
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
      await expect(fields.getByRole('textbox')).toHaveCount(2)
      await expect(fields.getByText('@media (max-width: 480px)', { exact: true })).toBeVisible()
      await expect(stage).toBeDisabled()
      await radius.fill('36px; opacity: 0')
      await expect(radius).toHaveAttribute('aria-invalid', 'true')
      await expect(stage).toBeDisabled()
      await radius.fill('36px')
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
      const updated = original.replace('30px ! important', '36px ! important')
      await expect(fields).toBeHidden()
      await expect(raw).toBeFocused()
      await expect(raw).toHaveValue(updated.replaceAll('\r\n', '\n'))
      await expect(live).toHaveCSS('border-top-left-radius', '30px')

      await activate(dialog.getByRole('button', { name: 'Preview layout', exact: true }))
      const sample = dialog
        .frameLocator('.sigil-page-stylesheets-preview iframe')
        .locator('[data-sigil-id="art-photo"]')
      await expect(sample).toHaveCSS('border-top-left-radius', '36px')
      await activate(dialog.getByRole('button', { name: 'Before', exact: true }))
      await expect(sample).toHaveCSS('border-top-left-radius', '30px')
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
        fields.getByText('This rule changed. Reopen it from the CSS search results.'),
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

      await activate(dialog.getByRole('button', { name: 'Preview layout', exact: true }))
      const device = dialog.getByRole('combobox', { name: 'Preview device' })
      await expect(device).toHaveValue('mobile')
      const sample = dialog
        .frameLocator('.sigil-page-stylesheets-preview iframe')
        .locator('[data-sigil-id="art-photo"]')
      await expect(sample).toHaveCSS('border-top-left-radius', '28px')
      await expect(sample).toHaveCSS('opacity', '0.75')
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
  await button(page, '復原').press('Enter')
  await expect(heading).not.toHaveCSS('border-top-left-radius', '43px')
  expect(errors).toEqual([])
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
