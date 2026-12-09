import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilApp } from '@cluion/sigil-app'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

// Playwright's DOM snapshots inject scripts into the scriptless typography preview.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

function typographyPreview(dialog: Locator, property: string) {
  return dialog.locator('iframe').evaluate((frame: HTMLIFrameElement, property) => {
    const target = frame.contentDocument?.querySelector('[data-sigil-style-preview-target]')
    return target
      ? {
          id: target.getAttribute('data-sigil-id'),
          value: getComputedStyle(target).getPropertyValue(property),
        }
      : null
  }, property)
}

async function setBatchPreviewWidth(dialog: Locator, width: number, locale = 'en', touch = false) {
  const name = locale === 'zh' ? '預覽寬度' : 'Preview width'
  const applyLabel = locale === 'zh' ? '套用' : 'Apply'
  const trigger = dialog.getByRole('button', { name: new RegExp('^' + name + ' \\(') })
  if (touch) await trigger.tap()
  else await trigger.press('Enter')
  const settings = dialog.getByRole('dialog', { name, exact: true })
  await settings.getByRole('spinbutton').fill(String(width))
  const apply = settings.getByRole('button', { name: applyLabel, exact: true })
  if (touch) await apply.tap()
  else await apply.press('Enter')
  await expect(settings).toBeHidden()
  await expect(trigger).toHaveAccessibleName(`${name} (${width} px)`)
  await expect
    .poll(async () => {
      const widths = await dialog
        .locator('iframe')
        .evaluateAll((frames: HTMLIFrameElement[]) =>
          frames.map((frame) => frame.contentWindow?.innerWidth),
        )
      return widths.length > 0 && widths.every((size) => size === width)
    })
    .toBe(true)
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 多選操作搜尋' : '鍵盤多選操作搜尋', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 820 }, hasTouch: touch })

    test('可依寬度搜尋多選操作並一次套用至兩個區塊', async ({ page }, info) => {
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (scope: Page | Locator, name: string) =>
        scope.getByRole('button', { name, exact: true })
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const before = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            { id: 'early-card', type: 'section', name: 'Morning card', content: 'Morning' },
            { id: 'late-card', type: 'section', name: 'Evening card', content: 'Evening' },
          ],
        })
        return engine.toJSON()
      })
      const tree = page.getByRole('tree', { name: 'Layers', exact: true })
      await use(button(page, 'Select multiple layers'))
      for (const name of ['Morning card', 'Evening card']) {
        const row = tree.getByRole('treeitem', { name, exact: true })
        if (touch) await row.tap()
        else await row.press('Space')
      }
      const trigger = button(page, 'More layer actions')
      await use(trigger)
      const menu = page.getByRole('menu', { name: 'Selected layer actions', exact: true })
      const search = page.getByRole('searchbox', { name: 'Search selection actions', exact: true })
      if (touch) {
        await search.tap()
        expect((await search.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      } else {
        await page.keyboard.press('w')
        await expect(search).toBeFocused()
        await expect(search).toHaveValue('w')
      }
      await search.fill('no matching batch action')
      await expect(page.getByText('No matching actions. Try a shorter search.')).toBeVisible()
      await expect(menu.getByRole('menuitem')).toHaveCount(0)
      await search.press('Escape')
      await expect(search).toHaveValue('')
      await expect(menu.getByRole('menuitem', { name: 'Move selected', exact: true })).toBeVisible()

      const title = 'Adjust size for selected layers'
      const size = menu.getByRole('menuitem', { name: title, exact: true })
      await search.fill('寬度')
      await expect(size).toBeVisible()
      await search.fill('ＷＩＤＴＨ')
      await expect(menu.getByRole('menuitem')).toHaveCount(1)
      await expect(size).toBeVisible()
      if (touch && info.project.name === 'chromium') {
        const path = info.outputPath('batch-action-search.png')
        await page.screenshot({ path, animations: 'disabled' })
        await info.attach('batch-action-search', { path, contentType: 'image/png' })
      }
      if (touch) await size.tap()
      else {
        await search.press('ArrowDown')
        await expect(size).toBeFocused()
        await page.keyboard.press('Enter')
      }
      await expect(menu).toBeHidden()
      const dialog = page.getByRole('dialog', { name: title, exact: true })
      const width = dialog.getByRole('textbox', { name: 'Width', exact: true })
      await expect(width).toBeFocused()
      await width.fill('168')
      await use(button(dialog, 'Apply size'))
      await expect(dialog).toBeHidden()
      const frame = page.frameLocator('.sigil-canvas-iframe')
      await expect(frame.locator('[data-sigil-id="early-card"]')).toHaveCSS('width', '168px')
      await expect(frame.locator('[data-sigil-id="late-card"]')).toHaveCSS('width', '168px')
      const restored = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.undo()
        return engine.toJSON()
      })
      expect(restored).toEqual(before)
      expect(errors).toEqual([])
    })

    test('批次設定標題層級可預覽手機跳級，套用後保留其他圖層並一次復原', async ({ page }, info) => {
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (scope: Page | Locator, name: string) =>
        scope.getByRole('button', { name, exact: true })
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const before = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            { id: 'head-title', type: 'text', tagName: 'h1', content: 'Workshop guide' },
            {
              id: 'head-desktop',
              type: 'text',
              tagName: 'h2',
              content: 'Programme',
              hiddenOn: ['mobile'],
            },
            {
              id: 'head-morning',
              name: 'Morning heading',
              type: 'text',
              tagName: 'h2',
              attributes: { id: 'morning-schedule' },
              children: [
                { id: 'head-emphasis', type: 'text', tagName: 'em', content: 'Morning workshop' },
              ],
            },
            { id: 'head-note', type: 'text', tagName: 'p', content: 'Bring a notebook' },
            {
              id: 'head-evening',
              name: 'Evening heading',
              type: 'text',
              tagName: 'h4',
              content: 'Open studio',
            },
          ],
        })
        return engine.toJSON()
      })
      const tree = page.getByRole('tree', { name: 'Layers', exact: true })
      await use(button(page, 'Select multiple layers'))
      for (const name of ['Morning heading', 'Evening heading']) {
        const row = tree.getByRole('treeitem', { name, exact: true })
        if (touch) await row.tap()
        else await row.press('Space')
      }
      const trigger = button(page, 'More layer actions')
      await use(trigger)
      const search = page.getByRole('searchbox', { name: 'Search selection actions', exact: true })
      await search.fill('heading level')
      const title = 'Set heading level for selected layers'
      await use(page.getByRole('menuitem', { name: title, exact: true }))
      const dialog = page.getByRole('dialog', { name: title, exact: true })
      const level = dialog.getByRole('combobox', { name: 'New heading level', exact: true })
      const apply = button(dialog, 'Apply heading level')
      await expect(level).toBeFocused()
      await expect(level).toHaveValue('')
      await expect(apply).toBeDisabled()
      await level.selectOption('3')
      await expect(dialog.locator('[data-section-level-row]')).toHaveText([
        'Morning headingH2 → H3',
        'Evening headingH4 → H3',
      ])
      const impact = dialog.locator('[data-heading-review-impact]')
      await expect(impact).toContainText('H3 Morning workshop · Mobile')
      await expect(impact).not.toContainText('Desktop')
      const frame = page.frameLocator('.sigil-canvas-iframe')
      await expect(frame.locator('h2#morning-schedule > em')).toHaveText('Morning workshop')
      await expect(frame.locator('h4[data-sigil-id="head-evening"]')).toHaveText('Open studio')
      if (touch && info.project.name === 'chromium') {
        const path = info.outputPath('selected-heading-levels.png')
        await page.screenshot({ path, animations: 'disabled' })
        await info.attach('selected-heading-levels', { path, contentType: 'image/png' })
      }
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(trigger).toBeFocused()
      await expect(frame.locator('h3#morning-schedule > em')).toHaveText('Morning workshop')
      await expect(frame.locator('h3[data-sigil-id="head-evening"]')).toHaveText('Open studio')
      await expect(frame.locator('p[data-sigil-id="head-note"]')).toHaveText('Bring a notebook')
      const restored = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.undo()
        return engine.toJSON()
      })
      expect(restored).toEqual(before)
      expect(errors).toEqual([])
    })
  })

  test.describe(touch ? '320 px measurement' : 'Keyboard measurement', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 820 }, hasTouch: touch })

    test('zooms to the full selection and restores both canvas and nested scroll positions', async ({
      page,
    }) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const readDocument = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            { id: 'before-zoom', type: 'section', style: { 'min-height': '115vh' } },
            {
              id: 'zoom-scroller',
              type: 'section',
              style: { width: '140px', height: '140px', overflow: 'auto' },
              children: [
                { id: 'inset', type: 'section', style: { 'min-height': '180px' } },
                ...['Reserve', 'Details'].map((label, index) => ({
                  id: 'zoom-' + index,
                  type: 'button',
                  content: label,
                  style: {
                    display: 'block',
                    width: '64px',
                    height: '30px',
                    'margin-bottom': '12px',
                  },
                })),
                { id: 'end-inset', type: 'section', style: { 'min-height': '100px' } },
              ],
            },
            { id: 'after-zoom', type: 'section', style: { 'min-height': '100vh' } },
          ],
        })
        engine.select('zoom-0')
      })
      const initial = await readDocument()
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(page.getByRole('button', { name: 'Search commands', exact: true }))
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      const search = palette.getByRole('combobox')
      await search.fill('Select matching layers')
      const select = palette.getByRole('option', { name: 'Select matching layers', exact: true })
      await expect(select).toBeVisible()
      await use(touch ? select : search)
      const group = page.getByRole('group', { name: 'Canvas selection', exact: true })
      await expect(group.getByRole('status')).toHaveText('2 layers selected')
      const zoom = page.getByRole('combobox', { name: 'Editing zoom', exact: true })
      await zoom.selectOption('1.25')
      const frame = page.frameLocator('.sigil-canvas-iframe')
      const scrollport = frame.locator('[data-sigil-id="zoom-scroller"]')
      await scrollport.evaluate((port) => {
        port.ownerDocument.defaultView!.scrollTo(0, 70)
        port.scrollTop = 45
      })
      const position = () =>
        scrollport.evaluate((port) => ({
          page: port.ownerDocument.defaultView!.scrollY,
          nested: port.scrollTop,
          width: port.ownerDocument.defaultView!.innerWidth,
        }))
      const origin = await position()
      const actions = group.getByRole('button', { name: 'Layer actions', exact: true })
      const menu = page.getByRole('menu', { name: 'Selected layer actions', exact: true })
      await use(actions)
      await use(menu.getByRole('menuitem', { name: 'Zoom to selected layers' }))
      await expect(zoom).toHaveValue('2')
      await expect(actions).toBeFocused()
      await expect(frame.getByRole('button', { name: 'Reserve' })).toBeInViewport({ ratio: 0.98 })
      await expect(frame.getByRole('button', { name: 'Details' })).toBeInViewport({ ratio: 0.98 })
      const moved = await position()
      expect(moved.page).toBeGreaterThan(origin.page)
      expect(moved.nested).toBeGreaterThan(origin.nested)
      expect(moved.width).toBe(origin.width)
      await expect(group.getByRole('status')).toHaveText('2 layers selected')

      await use(actions)
      await use(menu.getByRole('menuitem', { name: 'Return to pre-zoom position' }))
      await expect(zoom).toHaveValue('1.25')
      await expect
        .poll(async () => {
          const restored = await position()
          return Math.max(
            Math.abs(restored.page - origin.page),
            Math.abs(restored.nested - origin.nested),
          )
        })
        .toBeLessThan(1)
      expect((await position()).width).toBe(origin.width)
      await expect(group.getByRole('status')).toHaveText('2 layers selected')
      expect(await readDocument()).toEqual(initial)
      expect(errors).toEqual([])
    })

    test('measures selected bounds across zoom, devices and live changes', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const initial = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'measurement-row',
              type: 'section',
              name: 'Registration actions',
              style: {
                display: 'flex',
                'column-gap': '24px',
                'align-items': 'flex-start',
                padding: '12px',
              },
              responsiveStyles: { mobile: { 'flex-direction': 'column', 'row-gap': '18px' } },
              children: ['Reserve', 'Details'].map((label, index) => ({
                id: 'measurement-' + index,
                type: 'button',
                content: label,
                style: {
                  width: '60px',
                  height: '32px',
                  'box-sizing': 'border-box',
                  margin: '0',
                  'flex-shrink': '0',
                },
              })),
            },
          ],
        })
        engine.select('measurement-0')
        return engine.toJSON()
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const commands = page.getByRole('button', { name: 'Search commands', exact: true })
      await use(commands)
      const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
      await query.fill('Select matching layers')
      const command = page.getByRole('option', { name: 'Select matching layers', exact: true })
      await expect(command).toBeVisible()
      await use(touch ? command : query)
      const group = page.getByRole('group', { name: 'Canvas selection', exact: true })
      await expect(group.getByRole('status')).toHaveText('2 layers selected')
      const measure = group.getByRole('button', { name: 'Measure spacing', exact: true })
      const text = group.locator('.sigil-canvas-layer-selection-measurement')
      const drawing = page.locator('.sigil-selection-measurement')
      const horizontal = drawing.locator('[data-axis="x"]')
      const vertical = drawing.locator('[data-axis="y"]')
      await expect(drawing).toBeHidden()
      await use(measure)
      await expect(measure).toHaveAttribute('aria-pressed', 'true')
      await expect(text).toHaveText('Horizontal 24 px')
      await expect(horizontal).toHaveCSS('width', '24px')
      await expect(vertical).toBeHidden()

      const zoom = page.getByRole('combobox', { name: 'Editing zoom', exact: true })
      await zoom.selectOption({ label: '150%' })
      await expect(text).toHaveText('Horizontal 24 px')
      await expect(horizontal).toHaveCSS('width', '36px')
      await zoom.selectOption({ label: '100%' })
      await use(page.getByRole('button', { name: 'Mobile', exact: true }))
      await expect(text).toHaveText('Vertical 18 px')
      await expect(vertical).toHaveCSS('height', '18px')
      await expect(horizontal).toBeHidden()
      expect(
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
        ),
      ).toEqual(initial)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'measure-spacing-320' : 'measure-spacing-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })

      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('measurement-1', {
          attributes: { 'aria-hidden': 'true' },
          responsiveStyles: { mobile: { 'margin-top': '-30px' } },
        })
      })
      await expect(text).toHaveText('Bounds overlap 60 × 12 px')
      await expect(drawing.locator('[data-overlap]')).toBeVisible()
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('measurement-1', { style: { visibility: 'hidden' } })
      })
      await expect(text).toHaveText('Both layers need visible bounds to measure spacing.')
      await expect(drawing).toBeHidden()
      await use(group.getByRole('button', { name: 'Clear multi-selection', exact: true }))
      await expect(text).toBeHidden()
      await expect(drawing).toBeHidden()
      expect(errors).toEqual([])
    })

    test('steps through selected sibling gaps without changing the selection', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const initial = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'spacing-actions',
              type: 'section',
              style: { display: 'flex', gap: '24px', 'align-items': 'flex-start', padding: '12px' },
              responsiveStyles: { mobile: { 'flex-direction': 'column', gap: '18px' } },
              children: ['Reserve', 'Details', 'Waitlist'].map((label, index) => ({
                id: 'spacing-action-' + index,
                type: 'button',
                content: label,
                style: {
                  width: '62px',
                  height: '32px',
                  margin: '0',
                  'flex-shrink': '0',
                  ...(index === 2 && { 'margin-inline-start': '20px' }),
                },
                ...(index === 2 && {
                  responsiveStyles: {
                    mobile: { 'margin-inline-start': '0', 'margin-block-start': '36px' },
                  },
                }),
              })),
            },
          ],
        })
        engine.select('spacing-action-1')
        return engine.toJSON()
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(page.getByRole('button', { name: 'Search commands', exact: true }))
      const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
      await query.fill('Select matching layers')
      const command = page.getByRole('option', { name: 'Select matching layers', exact: true })
      await expect(command).toBeVisible()
      await use(touch ? command : query)
      const group = page.getByRole('group', { name: 'Canvas selection', exact: true })
      const measure = group.getByRole('button', { name: 'Measure spacing', exact: true })
      const previous = group.getByRole('button', { name: 'Previous pair', exact: true })
      const next = group.getByRole('button', { name: 'Next pair', exact: true })
      const actions = group.getByRole('button', { name: 'Layer actions', exact: true })
      const adjust = page.getByRole('menuitem', { name: 'Adjust container gaps', exact: true })
      const adjustFromMeasure = group.getByRole('button', {
        name: 'Adjust container gaps',
        exact: true,
      })
      const pair = group.locator('.sigil-canvas-layer-selection-pair')
      const value = group.locator('.sigil-canvas-layer-selection-measurement')
      const canvas = page.frameLocator('iframe[title="Canvas"]')
      const layout = canvas.locator('[data-sigil-id="spacing-actions"]')
      const activeBounds = canvas.locator('[data-sigil-measured-bounds]')
      const selectedBounds = canvas.locator('[data-sigil-selected], [data-sigil-batch-selected]')
      const readDocument = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())

      await expect(group.getByRole('status')).toHaveText('3 layers selected')
      await expect(next).toBeHidden()
      await expect(adjustFromMeasure).toBeHidden()
      await use(actions)
      await expect(adjust).toHaveCount(0)
      await page.keyboard.press('Escape')
      await use(measure)
      await expect(pair).toHaveText('Pair 1 of 2 · Reserve ↔ Details')
      await expect(value).toHaveText('Horizontal 24 px')
      await expect(adjustFromMeasure).toBeVisible()
      await expect(activeBounds).toHaveText(['Reserve', 'Details'])
      await expect(activeBounds.first()).toHaveCSS('outline-color', 'rgb(162, 28, 175)')
      await expect(activeBounds.last()).toHaveCSS('outline-color', 'rgb(162, 28, 175)')
      await expect(previous).toBeDisabled()
      if (touch) {
        for (const control of [previous, next, adjustFromMeasure]) {
          const box = (await control.boundingBox())!
          expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(43.99)
          expect(box.x + box.width).toBeLessThanOrEqual(320)
        }
      }
      await use(next)
      await expect(pair).toHaveText('Pair 2 of 2 · Details ↔ Waitlist')
      await expect(value).toHaveText('Horizontal 44 px')
      await expect(activeBounds).toHaveText(['Details', 'Waitlist'])
      await expect(next).toBeDisabled()
      if (!touch) await expect(next).toBeFocused()

      await use(page.getByRole('button', { name: 'Mobile', exact: true }))
      await expect(pair).toHaveText('Pair 2 of 2 · Details ↔ Waitlist')
      await expect(value).toHaveText('Vertical 54 px')
      await expect(activeBounds.first()).toBeInViewport({ ratio: 0.9 })
      await expect(activeBounds.last()).toBeInViewport({ ratio: 0.9 })
      await expect(selectedBounds).toHaveCount(3)
      expect(await readDocument()).toEqual(initial)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'measure-pairs-320' : 'measure-pairs-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })

      const guides = page.getByRole('group', { name: 'Layout guides', exact: true })
      const readout = guides.getByRole('status', { name: 'Measured spacing', exact: true })
      const readings = readout.locator('dd')
      const displayed = readout.locator('[aria-current="true"] dt')
      const form = guides.getByRole('form', { name: 'Adjust gaps', exact: true })
      const row = form.getByRole('textbox', { name: 'Row gap', exact: true })
      const gapLine = page.locator('.sigil-selection-measurement [data-axis="y"]')
      async function openGapEditor(trigger: Locator) {
        await use(trigger)
        await expect(form).toBeVisible()
        await expect(group).toBeHidden()
        await expect(row).toHaveValue('18px')
        await expect(row).toBeFocused()
      }
      await openGapEditor(adjustFromMeasure)
      await expect(readings).toHaveText(['Vertical 54 px', 'Vertical 54 px'])
      await expect(displayed).toHaveText('Preview')
      await row.fill('24px')
      await expect(layout).toHaveCSS('row-gap', '24px')
      await expect(activeBounds.first()).toBeInViewport({ ratio: 0.9 })
      await expect(activeBounds.last()).toBeInViewport({ ratio: 0.9 })
      await expect(gapLine).toBeVisible()
      await expect(gapLine).toHaveCSS('height', '60px')
      await expect(readings).toHaveText(['Vertical 54 px', 'Vertical 60 px'])
      await use(guides.getByRole('button', { name: 'View original', exact: true }))
      await expect(layout).toHaveCSS('row-gap', '18px')
      await expect(gapLine).toHaveCSS('height', '54px')
      await expect(readings).toHaveText(['Vertical 54 px', 'Vertical 60 px'])
      await expect(displayed).toHaveText('Original')
      await use(guides.getByRole('button', { name: 'Back to preview', exact: true }))
      await expect(gapLine).toHaveCSS('height', '60px')
      await expect(displayed).toHaveText('Preview')
      if (info.project.name === 'chromium' && touch)
        await info.attach('adjust-measured-spacing-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(form.getByRole('button', { name: 'Cancel', exact: true }))
      await expect(readout).toBeHidden()
      await expect(adjustFromMeasure).toBeFocused()
      await expect(pair).toHaveText('Pair 2 of 2 · Details ↔ Waitlist')
      await expect(value).toHaveText('Vertical 54 px')
      expect(await readDocument()).toEqual(initial)

      await use(actions)
      await openGapEditor(adjust)
      await row.fill('24px')
      await use(form.getByRole('button', { name: 'Apply gaps', exact: true }))
      await expect(actions).toBeFocused()
      await expect(pair).toHaveText('Pair 2 of 2 · Details ↔ Waitlist')
      await expect(value).toHaveText('Vertical 60 px')
      await expect(selectedBounds).toHaveCount(3)
      const saved = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const updated = engine.getTree().children?.[0]
        const gaps = {
          desktop: updated?.style?.gap,
          mobile: updated?.responsiveStyles?.mobile?.['row-gap'],
        }
        engine.undo()
        return gaps
      })
      expect(saved).toEqual({ desktop: '24px', mobile: '24px' })
      await expect(value).toHaveText('Vertical 54 px')
      expect(await readDocument()).toEqual(initial)

      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('spacing-action-2', { style: { visibility: 'hidden' } })
      })
      await expect(value).toHaveText('Both layers need visible bounds to measure spacing.')
      await use(previous)
      await expect(pair).toHaveText('Pair 1 of 2 · Reserve ↔ Details')
      await expect(value).toHaveText('Vertical 18 px')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('spacing-actions', { style: { display: 'block' } })
      })
      await expect(adjustFromMeasure).toBeHidden()
      await expect(pair).toHaveText('Pair 1 of 2 · Reserve ↔ Details')
      await use(measure)
      await expect(value).toBeHidden()
      await expect(activeBounds).toHaveCount(0)
      await expect(selectedBounds).toHaveCount(3)
      expect(errors).toEqual([])
    })
  })
}

test('measured gaps focus the matching axis in vertical writing with an editable fallback', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const original = await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'vertical-gap-grid',
          type: 'section',
          style: {
            display: 'grid',
            'writing-mode': 'vertical-rl',
            'grid-template-columns': '32px 32px',
            'grid-template-rows': '96px',
            'row-gap': '12px',
            'column-gap': '25px',
          },
          children: ['First', 'Second'].map((content, index) => ({
            id: `vertical-gap-${index}`,
            type: 'button',
            content,
            style: { width: '96px', height: '32px', margin: '0' },
          })),
        },
      ],
    })
    engine.select('vertical-gap-0')
    return engine.toJSON()
  })
  await button(page, 'Search commands').press('Enter')
  const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
  await query.fill('Select matching layers')
  await query.press('Enter')
  const group = page.getByRole('group', { name: 'Canvas selection', exact: true })
  const measure = button(group, 'Measure spacing')
  await measure.press('Enter')
  const value = group.locator('.sigil-canvas-layer-selection-measurement')
  const adjust = button(group, 'Adjust container gaps')
  const form = page.getByRole('form', { name: 'Adjust gaps', exact: true })
  const row = form.getByRole('textbox', { name: 'Row gap', exact: true })
  const column = form.getByRole('textbox', { name: 'Column gap', exact: true })
  const scope = form.getByRole('combobox', { name: 'Apply presets to', exact: true })
  await expect(value).toHaveText('Vertical 25 px')
  await adjust.press('Enter')
  await expect(column).toBeFocused()
  await expect(scope).toHaveValue('column')
  await button(form, 'Cancel').press('Enter')
  await expect(adjust).toBeFocused()

  const frame = page.frameLocator('iframe[title="Canvas"]')
  await frame.locator('head').evaluate((head) => {
    const rule = head.ownerDocument.createElement('style')
    rule.textContent = '[data-sigil-id="vertical-gap-1"] { transform: translateX(120px); }'
    rule.id = 'test-measured-gap'
    head.append(rule)
  })
  await measure.press('Enter')
  await measure.press('Enter')
  await expect(value).toHaveText('Horizontal 24 px · Vertical 25 px')
  await adjust.press('Enter')
  await expect(row).toBeFocused()
  await expect(scope).toHaveValue('both')
  await button(form, 'Cancel').press('Enter')
  await frame.locator('#test-measured-gap').evaluate((rule) => {
    rule.textContent = '[data-sigil-id="vertical-gap-grid"] { column-gap: 31px !important; }'
  })
  await measure.press('Enter')
  await measure.press('Enter')
  await expect(value).toHaveText('Vertical 31 px')
  await adjust.press('Enter')
  await expect(column).toBeDisabled()
  await expect(row).toBeFocused()
  await expect(scope).toHaveCount(0)
  await button(form, 'Cancel').press('Enter')
  await expect(adjust).toBeFocused()
  expect(
    await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON()),
  ).toEqual(original)
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px grid alignment' : 'Keyboard flex alignment', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 820 }, hasTouch: touch })

    test('previews and applies alignment to selected layers in one undoable change', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (scope: Locator | Page, name: string) =>
        scope.getByRole('button', { name, exact: true })
      await page.goto('/fixtures/viewport-sdk.html?sections')
      if (touch) await use(button(page, 'Mobile'))
      const original = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'alignment-container',
              type: 'section',
              name: 'Registration actions',
              style: { display: 'flex', height: '180px', 'align-items': 'start', gap: '8px' },
              responsiveStyles: {
                mobile: { display: 'grid', 'grid-template-columns': 'repeat(3,minmax(0,1fr))' },
              },
              children: ['Register', 'Details', 'Contact'].map((content, index) => ({
                id: 'alignment-' + index,
                type: 'button',
                content,
                style: { margin: '0', padding: '2px 4px', height: '32px' },
                ...(index === 1 && { responsiveStyles: { mobile: { 'align-self': 'start' } } }),
              })),
            },
          ],
        })
        engine.select('alignment-0')
        return engine.toJSON()
      })
      const frame = page.frameLocator('iframe[title="Canvas"]')
      const first = frame.locator('[data-sigil-id="alignment-0"]')
      const guard = frame.locator('[data-sigil-id="alignment-2"]')
      await expect(first).toBeVisible()
      await guard.evaluate((element) => {
        const style = element.ownerDocument.createElement('style')
        style.textContent = '[data-sigil-id="alignment-2"]{align-self:start !important;}'
        element.ownerDocument.head.append(style)
      })
      await use(button(page, 'Search commands'))
      const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
      await query.fill('Select matching layers')
      const command = page.getByRole('option', { name: 'Select matching layers', exact: true })
      await expect(command).toBeVisible()
      await use(touch ? command : query)
      const selection = page.getByRole('group', { name: 'Canvas selection', exact: true })
      await expect(selection.getByRole('status')).toHaveText('3 layers selected')
      const menuItem = page.getByRole('menuitem', { name: 'Align selected layers', exact: true })
      const align = button(selection, 'Align selected layers')
      await expect(align).toBeInViewport({ ratio: 1 })
      await expect(align).toHaveAttribute('aria-haspopup', 'dialog')
      if (touch) {
        const box = (await align.boundingBox())!
        await expect(align).toHaveCSS('min-height', '44px')
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(43.99)
        await screenshot(page, info, 'canvas-align-action-320')
      }
      await use(align)
      const dialog = page.getByRole('dialog', { name: 'Align selected layers', exact: true })
      await expect(dialog).toContainText(
        touch ? 'Mobile · Grid · Registration actions' : 'Desktop · Flex · Registration actions',
      )
      const axis = dialog.getByRole('combobox', {
        name: touch ? 'Block-axis alignment' : 'Cross-axis alignment',
      })
      await expect(axis).toBeFocused()
      await axis.selectOption('center')
      const inline = dialog.getByRole('combobox', { name: 'Inline-axis alignment' })
      if (touch) await inline.selectOption('end')
      else await expect(inline).toHaveCount(0)
      await use(dialog.getByText('Review 3 selected layers', { exact: true }))
      await expect(dialog).toContainText('2 layers will change · 1 skipped')
      await expect(dialog.getByText('Other CSS declarations control alignment')).toBeVisible()
      if (info.project.name === 'chromium')
        await info.attach(
          touch ? 'grid-alignment-settings-320' : 'flex-alignment-settings-desktop',
          {
            body: await page.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          },
        )
      await use(button(dialog, 'Preview alignment'))
      const preview = dialog.frameLocator('iframe').locator('[data-sigil-id="alignment-0"]')
      await expect(preview).toHaveCSS('align-self', 'center')
      if (touch) await expect(preview).toHaveCSS('justify-self', 'end')
      await expect(first).toHaveCSS('align-self', 'auto')
      await use(button(dialog, 'Before'))
      await expect(preview).toHaveCSS('align-self', 'auto')
      await use(button(dialog, 'After'))
      await expect(preview).toHaveCSS('align-self', 'center')
      const previewDevice = dialog.getByRole('combobox', { name: 'Preview device' })
      await expect(previewDevice).toHaveValue(touch ? 'mobile' : 'desktop')
      await previewDevice.selectOption(touch ? 'desktop' : 'mobile')
      await expect(previewDevice).toBeInViewport({ ratio: 1 })
      await expect(button(dialog, 'After')).toHaveAttribute('aria-pressed', 'true')
      await expect(
        dialog.getByText(`Applying saves ${touch ? 'Mobile' : 'Desktop'} styles.`),
      ).toBeVisible()
      await expect(preview).toHaveCSS('align-self', touch ? 'auto' : 'center')
      if (touch) {
        await expect(preview).toHaveCSS('justify-self', 'auto')
        await setBatchPreviewWidth(dialog, 930, 'en', true)
        await use(button(dialog, 'Next component'))
        await use(button(dialog, 'Before'))
        await use(button(dialog, 'Back to alignment settings'))
        await expect(axis).toHaveValue('center')
        await expect(inline).toHaveValue('end')
        await use(button(dialog, 'Preview alignment'))
        await expect(previewDevice).toHaveValue('desktop')
        await expect(button(dialog, 'Preview width (930 px)')).toBeVisible()
        await expect(button(dialog, 'Before')).toHaveAttribute('aria-pressed', 'true')
        await expect(dialog.locator('.sigil-style-preview-location strong')).toHaveText('2 / 2')
        await expect(preview).toHaveCSS('align-self', 'auto')
      } else {
        const second = dialog.frameLocator('iframe').locator('[data-sigil-id="alignment-1"]')
        await expect(second).toHaveCSS('align-self', 'start')
        await use(button(dialog, 'Before'))
        await expect(preview).toHaveCSS('align-self', 'auto')
        await previewDevice.selectOption('tablet')
        await expect(button(dialog, 'Before')).toHaveAttribute('aria-pressed', 'true')
        await expect(preview).toHaveCSS('align-self', 'auto')
        await use(button(dialog, 'After'))
        await expect(preview).toHaveCSS('align-self', 'center')
      }
      const compare = button(dialog, 'Compare both')
      await use(compare)
      await expect(compare).toHaveAttribute('aria-pressed', 'true')
      if (touch) await previewDevice.selectOption('mobile')
      const beforeRegion = dialog.getByRole('region', { name: 'Before', exact: true })
      const afterRegion = dialog.getByRole('region', { name: 'After', exact: true })
      const target = '[data-sigil-style-preview-target]'
      const beforeTarget = dialog.frameLocator('iframe[title="Before"]').locator(target)
      const afterTarget = dialog.frameLocator('iframe[title="After"]').locator(target)
      await expect(beforeTarget).toHaveAttribute(
        'data-sigil-id',
        touch ? 'alignment-1' : 'alignment-0',
      )
      await expect(afterTarget).toHaveAttribute(
        'data-sigil-id',
        touch ? 'alignment-1' : 'alignment-0',
      )
      await expect(beforeTarget).toHaveCSS('align-self', touch ? 'start' : 'auto')
      await expect(afterTarget).toHaveCSS('align-self', 'center')
      const previewSizes = dialog.locator('.sigil-style-preview-pane-size')
      const sizeLabel = (target: Locator) =>
        target.evaluate((el) => {
          const { width, height } = el.getBoundingClientRect()
          const px = (value: number) => Math.round(value * 10) / 10
          return `${px(width)} × ${px(height)} px`
        })
      await expect(previewSizes).toHaveText([
        await sizeLabel(beforeTarget),
        await sizeLabel(afterTarget),
      ])
      const beforeBox = (await beforeRegion.boundingBox())!
      const afterBox = (await afterRegion.boundingBox())!
      if (touch) expect(afterBox.y).toBeGreaterThanOrEqual(beforeBox.y + beforeBox.height)
      else expect(afterBox.x).toBeGreaterThanOrEqual(beforeBox.x + beforeBox.width)
      const sync = button(dialog, 'Sync scrolling')
      if (touch) {
        await use(sync)
        await expect(sync).toHaveAttribute('aria-pressed', 'true')
      }
      await use(button(dialog, 'Back to alignment settings'))
      await use(button(dialog, 'Preview alignment'))
      await expect(compare).toBeFocused()
      await expect(sync).toHaveAttribute('aria-pressed', String(touch))
      await expect(beforeTarget).toHaveCSS('align-self', touch ? 'start' : 'auto')
      await expect(afterTarget).toHaveCSS('align-self', 'center')
      await use(button(dialog, 'Style differences'))
      const differences = dialog.getByRole('region', { name: 'Style differences', exact: true })
      await expect(
        differences.getByRole('row', { name: /^align-self/ }).getByRole('cell'),
      ).toHaveText([touch ? 'start' : 'auto', 'center'])
      await use(button(differences, 'Close style differences'))
      if (info.project.name === 'chromium')
        await info.attach(
          touch ? 'alignment-device-review-320' : 'alignment-device-review-desktop',
          {
            body: await page.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          },
        )
      await use(button(dialog, 'Before'))
      await expect(dialog.locator('iframe')).toHaveCount(1)
      await expect(dialog.locator('.sigil-style-preview-size-change')).toBeHidden()
      await expect(button(dialog, 'Before')).toHaveAttribute('aria-pressed', 'true')
      await use(button(dialog, 'Apply alignment'))
      await expect(dialog).toBeHidden()
      await expect(align).toBeFocused()
      await expect(selection.getByRole('status')).toHaveText('Updated alignment for 2 layers')
      await expect(first).toHaveCSS('align-self', 'center')
      await expect(guard).toHaveCSS('align-self', 'start')
      if (touch) {
        await expect(first).toHaveCSS('justify-self', 'end')
        await use(button(page, 'Desktop'))
        await expect(first).toHaveCSS('align-self', 'auto')
      }
      const restored = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.undo()
        return engine.toJSON()
      })
      expect(restored).toEqual(original)
      await expect(first).toHaveCSS('align-self', 'auto')
      if (!touch) {
        await use(button(selection, 'Layer actions'))
        await use(menuItem)
        await axis.selectOption('flex-end')
        await use(button(dialog, 'Preview alignment'))
        await expect(preview).toHaveCSS('align-self', 'flex-end')
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update('alignment-1', { content: 'Updated details' })
        })
        await expect(dialog).toContainText('The layout, canvas width, or selection changed.')
        await expect(button(dialog, 'Apply alignment')).toBeDisabled()
        await use(button(dialog, 'Cancel'))
        await expect(dialog).toBeHidden()
        await expect(first).toHaveCSS('align-self', 'auto')
      }
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('alignment-container', { style: { display: 'block' } })
      })
      await expect(align).toBeHidden()
      await expect(selection.getByRole('status')).toHaveText('3 layers selected')
      await use(button(selection, 'Layer actions'))
      await expect(menuItem).toHaveCount(0)
      await page.keyboard.press('Escape')
      expect(errors).toEqual([])
    })
  })
}

test('mobile cards preview and apply selected padding sides in one undoable change', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 780 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  const original = await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        { id: 'spacing-lead', type: 'section', style: { height: '1100px' } },
        {
          id: 'early-card',
          name: 'Morning card',
          type: 'section',
          style: { padding: '10px 20px', 'background-color': '#e0e7ff' },
          responsiveStyles: { mobile: { padding: '12px 16px', 'margin-top': '4px' } },
          children: [
            { id: 'early-heading', type: 'text', tagName: 'h2', content: 'Morning session' },
          ],
        },
        {
          id: 'late-card',
          name: 'Afternoon card',
          type: 'section',
          style: { padding: '22px 24px', 'background-color': '#dcfce7' },
          responsiveStyles: {
            mobile: {
              'padding-block-start': '7px',
              'padding-inline-start': '18px',
              color: '#14213d',
            },
          },
          children: [
            { id: 'late-heading', type: 'text', tagName: 'h2', content: 'Afternoon session' },
          ],
        },
        { id: 'spacing-tail', type: 'section', style: { height: '900px' } },
      ],
    })
    return engine.toJSON()
  })
  const button = (scope: Locator | Page, name: string) =>
    scope.getByRole('button', { name, exact: true })
  const tree = page.getByRole('tree', { name: 'Layers', exact: true })
  await button(page, 'Select multiple layers').click()
  await tree.getByRole('treeitem', { name: 'Morning card', exact: true }).press('Space')
  await tree.getByRole('treeitem', { name: 'Afternoon card', exact: true }).press('Space')
  const title = 'Adjust spacing for selected layers'
  const dialog = page.getByRole('dialog', { name: title, exact: true })
  const apply = button(dialog, 'Apply spacing')
  async function openSpacing() {
    await button(page, 'More layer actions').press('Enter')
    await page.getByRole('menuitem', { name: title, exact: true }).press('Enter')
  }
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const early = frame.locator('[data-sigil-id="early-card"]')
  const late = frame.locator('[data-sigil-id="late-card"]')
  await openSpacing()
  await expect(dialog.getByRole('combobox', { name: 'Spacing type' })).toBeFocused()
  await expect(dialog).toContainText('Mobile · 2 selected layers')
  const top = dialog.getByRole('textbox', { name: 'Top', exact: true })
  await top.fill('-3')
  await expect(top).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()
  await top.fill('32')
  await dialog.getByRole('textbox', { name: 'Bottom', exact: true }).fill('24')
  await expect(dialog).toContainText('2 layers will change')
  await button(dialog, 'Preview spacing').press('Enter')
  const preview = dialog.frameLocator('iframe')
  const earlyPreview = preview.locator('[data-sigil-id="early-card"]')
  const latePreview = preview.locator('[data-sigil-id="late-card"]')
  await expect(earlyPreview).toHaveCSS('padding-top', '32px')
  await expect(earlyPreview).toHaveCSS('padding-left', '16px')
  await expect(early).toHaveCSS('padding-top', '12px')
  await button(dialog, 'Before').press('Enter')
  await expect(earlyPreview).toHaveCSS('padding-top', '12px')
  await button(dialog, 'Next component').press('Enter')
  await button(dialog, 'After').press('Enter')
  await expect(latePreview).toHaveCSS('padding-top', '32px')
  await expect(latePreview).toHaveCSS('padding-left', '18px')
  const previewDevice = dialog.getByRole('combobox', { name: 'Preview device' })
  await setBatchPreviewWidth(dialog, 430)
  await expect(latePreview).toHaveCSS('padding-top', '32px')
  await previewDevice.selectOption('desktop')
  await setBatchPreviewWidth(dialog, 900)
  await expect(latePreview).toHaveCSS('padding-top', '22px')
  await expect(latePreview).toHaveCSS('padding-left', '24px')
  await expect(dialog.getByText('Afternoon card', { exact: true })).toBeVisible()
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.setLocale('zh'))
  const translated = page.getByRole('dialog', { name: '批次調整內外距', exact: true })
  await expect(button(translated, '套用後')).toHaveAttribute('aria-pressed', 'true')
  await expect(translated.getByRole('combobox', { name: '預覽裝置' })).toHaveValue('desktop')
  await expect(button(translated, '預覽寬度 (900 px)')).toBeVisible()
  await expect(translated.getByText('套用後會儲存手機樣式。')).toBeVisible()
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.setLocale('en'))
  await button(dialog, 'Actual size').press('Enter')
  await button(dialog, 'Before').press('Enter')
  await button(dialog, 'Back to spacing settings').press('Enter')
  await button(dialog, 'Preview spacing').press('Enter')
  await expect(previewDevice).toHaveValue('desktop')
  await expect(button(dialog, 'Preview width (900 px)')).toBeVisible()
  await expect(button(dialog, 'Before')).toBeFocused()
  await expect(button(dialog, 'Actual size')).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.getByText('Afternoon card', { exact: true })).toBeVisible()
  await previewDevice.selectOption('mobile')
  await expect(button(dialog, 'Preview width (430 px)')).toBeVisible()
  await button(dialog, 'After').press('Enter')
  await expect(latePreview).toHaveCSS('padding-top', '32px')
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await expect(apply).toBeInViewport({ ratio: 1 })
  await button(dialog, 'Compare both').press('Enter')
  const beforeCard = dialog
    .frameLocator('iframe[title="Before"]')
    .locator('[data-sigil-id="late-card"]')
  const afterCard = dialog
    .frameLocator('iframe[title="After"]')
    .locator('[data-sigil-id="late-card"]')
  await expect(beforeCard).toHaveCSS('padding-top', '7px')
  await expect(afterCard).toHaveCSS('padding-top', '32px')
  await expect(button(dialog, 'Actual size')).toHaveAttribute('aria-pressed', 'true')
  await expect(beforeCard.getByRole('heading')).toBeInViewport({ ratio: 0.5 })
  await expect(afterCard.getByRole('heading')).toBeInViewport({ ratio: 0.5 })
  const measured = dialog.locator('.sigil-style-preview-pane-size')
  await expect(measured).toHaveText([/^\d+ × \d+(?:\.\d+)? px$/, /^\d+ × \d+(?:\.\d+)? px$/])
  const actualSize = await measured.allTextContents()
  await button(dialog, 'Actual size').press('Enter')
  await expect(beforeCard).toBeInViewport({ ratio: 0.95 })
  await expect(afterCard).toBeInViewport({ ratio: 0.95 })
  await expect(measured).toHaveText(actualSize)
  const beforePane = dialog.getByRole('region', { name: 'Before', exact: true })
  const afterPane = dialog.getByRole('region', { name: 'After', exact: true })
  const sync = button(dialog, 'Sync scrolling')
  const readingPoint = (pane: Locator) =>
    pane.locator('iframe').evaluate((frame: HTMLIFrameElement) => {
      const doc = frame.contentDocument!
      const region = frame.closest('[role=region]')!
      const scale = frame.getBoundingClientRect().width / frame.clientWidth
      const x = (region.scrollLeft + region.clientWidth / 2) / scale
      const line = frame.clientHeight / 4
      const target = doc.elementFromPoint(x, line)?.closest('[data-sigil-id]')
      const box = target?.getBoundingClientRect()
      return {
        top: doc.scrollingElement!.scrollTop,
        id: target?.getAttribute('data-sigil-id'),
        fraction: box ? (line - box.top) / box.height : 0,
      }
    })
  async function expectSameReading(
    pane: Locator,
    reference: Awaited<ReturnType<typeof readingPoint>>,
  ) {
    await expect.poll(async () => (await readingPoint(pane)).id).toBe(reference.id)
    await expect
      .poll(async () => (await readingPoint(pane)).fraction)
      .toBeCloseTo(reference.fraction, 1)
  }
  const initialBefore = await readingPoint(beforePane)
  const initialAfter = await readingPoint(afterPane)
  await expect(sync).toHaveAttribute('aria-pressed', 'false')
  await beforePane.press('ArrowDown')
  await expect
    .poll(async () => (await readingPoint(beforePane)).top)
    .toBeGreaterThan(initialBefore.top)
  expect((await readingPoint(afterPane)).top).toBe(initialAfter.top)
  const firstReading = await readingPoint(beforePane)
  expect(firstReading.id).toMatch(/^late-/)
  await sync.press('Enter')
  await expect(sync).toHaveAttribute('aria-pressed', 'true')
  await expectSameReading(afterPane, firstReading)

  const beforeMove = (await readingPoint(afterPane)).top
  await afterPane.press('ArrowUp')
  await expect.poll(async () => (await readingPoint(afterPane)).top).toBeLessThan(beforeMove)
  const secondReading = await readingPoint(afterPane)
  await expectSameReading(beforePane, secondReading)
  await setBatchPreviewWidth(dialog, 452)
  await expectSameReading(afterPane, secondReading)
  await expectSameReading(beforePane, secondReading)
  await button(dialog, 'Actual size').press('Enter')
  await expectSameReading(afterPane, secondReading)
  await expectSameReading(beforePane, secondReading)
  await button(dialog, 'Actual size').press('Enter')
  await sync.press('Enter')
  await expect(sync).toHaveAttribute('aria-pressed', 'false')
  const stopped = (await readingPoint(afterPane)).top
  const previousBefore = (await readingPoint(beforePane)).top
  await beforePane.press('ArrowDown')
  await expect
    .poll(async () => (await readingPoint(beforePane)).top)
    .toBeGreaterThan(previousBefore)
  expect((await readingPoint(afterPane)).top).toBe(stopped)
  await sync.press('Enter')
  await button(dialog, 'Back to spacing settings').press('Enter')
  await button(dialog, 'Preview spacing').press('Enter')
  await expect(sync).toHaveAttribute('aria-pressed', 'true')
  await button(dialog, 'Style differences').press('Enter')
  const differences = dialog.getByRole('region', { name: 'Style differences', exact: true })
  await expect(differences.getByRole('row', { name: /^padding-top/ }).getByRole('cell')).toHaveText(
    ['7px', '32px'],
  )
  await expect(
    differences.getByRole('row', { name: /^padding-bottom/ }).getByRole('cell'),
  ).toHaveText(['22px', '24px'])
  await expect(differences.getByRole('row', { name: /^padding-left/ })).toHaveCount(0)
  if (info.project.name === 'chromium') {
    const path = info.outputPath('batch-spacing-differences-320.png')
    await page.screenshot({ path, animations: 'disabled' })
  }
  await button(differences, 'Close style differences').press('Escape')
  await expect(differences).toBeHidden()
  await expect(button(dialog, 'Style differences')).toBeFocused()
  await page.setViewportSize({ width: 320, height: 568 })
  const panes = dialog.locator('.sigil-style-preview-pane-view')
  await expect(panes).toHaveCount(2)
  expect((await panes.first().boundingBox())!.height).toBeGreaterThanOrEqual(60)
  await apply.scrollIntoViewIfNeeded()
  await expect(apply).toBeInViewport({ ratio: 1 })
  await page.setViewportSize({ width: 320, height: 780 })
  if (info.project.name === 'chromium') {
    const path = info.outputPath('batch-spacing-preview-320.png')
    await page.screenshot({ path, animations: 'disabled' })
    await info.attach('batch-spacing-preview-320', { path, contentType: 'image/png' })
  }
  await apply.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(early).toHaveCSS('padding', '32px 16px 24px')
  await expect(late).toHaveCSS('padding', '32px 24px 24px 18px')
  await expect(early).toHaveCSS('margin-top', '4px')
  async function undo() {
    expect(
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.undo()
        return engine.toJSON()
      }),
    ).toEqual(original)
  }
  await undo()

  await openSpacing()
  await dialog.getByRole('checkbox', { name: 'Inherit from wider device', exact: true }).check()
  await expect(dialog).toContainText('2 layers will change')
  await apply.press('Enter')
  await expect(early).toHaveCSS('padding', '10px 20px')
  await expect(late).toHaveCSS('padding', '22px 24px')
  await expect(early).toHaveCSS('margin-top', '4px')
  await expect(late).toHaveCSS('color', 'rgb(20, 33, 61)')
  await undo()

  await openSpacing()
  await dialog.getByRole('combobox', { name: 'Spacing type' }).selectOption('margin')
  await top.fill('-6')
  await expect(apply).toBeEnabled()
  await apply.press('Enter')
  await expect(early).toHaveCSS('margin-top', '-6px')
  await expect(late).toHaveCSS('margin-top', '-6px')
  await expect(early).toHaveCSS('padding', '12px 16px')
  await undo()

  await openSpacing()
  await top.fill('42px')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('late-card', { style: { 'background-color': '#fef3c7' } })
  })
  await expect(apply).toBeDisabled()
  await expect(dialog).toContainText('Reopen to review the current layout')
  await expect(early).toHaveCSS('padding-top', '12px')
  await expect(late).toHaveCSS('padding-top', '7px')
  await button(dialog, 'Cancel').press('Enter')
  expect(errors).toEqual([])
})

test('mobile batch size previews cards and buttons, preserves protected sizes, and inherits chosen fields', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 780 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const button = (scope: Locator | Page, name: string) =>
    scope.getByRole('button', { name, exact: true })
  await button(page, 'Mobile').press('Enter')
  const original = await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'early-size',
          name: 'Morning card',
          type: 'section',
          content: 'Morning session',
          style: { width: '240px', 'min-height': '80px', 'background-color': '#e0e7ff' },
          responsiveStyles: {
            mobile: { width: '102px', 'max-width': '200px', 'min-height': '48px' },
          },
        },
        {
          id: 'apply-size',
          name: 'Registration button',
          type: 'button',
          content: 'Register',
          style: { width: '130px', 'min-height': '44px' },
          responsiveStyles: { mobile: { width: '112px', 'min-height': '60px' } },
        },
        {
          id: 'guarded-size',
          name: 'Logical size card',
          type: 'section',
          style: { 'min-height': '38px' },
          responsiveStyles: { mobile: { 'inline-size': '84px' } },
        },
      ],
    })
    return engine.toJSON()
  })
  const tree = page.getByRole('tree', { name: 'Layers', exact: true })
  await button(page, 'Select multiple layers').press('Enter')
  for (const name of ['Morning card', 'Registration button', 'Logical size card']) {
    await tree.getByRole('treeitem', { name, exact: true }).press('Space')
  }
  const title = 'Adjust size for selected layers'
  const dialog = page.getByRole('dialog', { name: title, exact: true })
  const apply = button(dialog, 'Apply size')
  const card = page.frameLocator('iframe[title="Canvas"]').locator('[data-sigil-id="early-size"]')
  const registration = page
    .frameLocator('iframe[title="Canvas"]')
    .locator('[data-sigil-id="apply-size"]')
  const guarded = page
    .frameLocator('iframe[title="Canvas"]')
    .locator('[data-sigil-id="guarded-size"]')
  async function openSize() {
    await button(page, 'More layer actions').press('Enter')
    await page.getByRole('menuitem', { name: title, exact: true }).press('Enter')
  }
  async function undo() {
    const restored = await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.undo()
      return engine.toJSON()
    })
    expect(restored).toEqual(original)
  }

  await openSize()
  const width = dialog.getByRole('textbox', { name: 'Width', exact: true })
  await expect(width).toBeFocused()
  await expect(dialog.getByText('Set all sides', { exact: true })).toBeHidden()
  await expect(dialog).toContainText('Mobile · 3 selected layers')
  await width.fill('-2')
  await expect(width).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()
  await width.fill('220')
  await dialog.getByRole('textbox', { name: 'Maximum width', exact: true }).fill('180px')
  await dialog.getByRole('textbox', { name: 'Minimum height', exact: true }).fill('140')
  await expect(dialog).toContainText('2 layers will change')
  await expect(dialog).toContainText('Other CSS declarations control size on 1 layer.')
  await dialog.getByText('Review selected layers', { exact: true }).press('Enter')
  await expect(
    dialog.getByText('Other CSS declarations control size', { exact: true }),
  ).toBeVisible()
  if (info.project.name === 'chromium') {
    await page.screenshot({
      path: info.outputPath('batch-size-settings-320.png'),
      animations: 'disabled',
    })
  }
  await button(dialog, 'Preview size').press('Enter')
  await button(dialog, 'Compare both').press('Enter')
  const before = dialog
    .frameLocator('iframe[title="Before"]')
    .locator('[data-sigil-id="early-size"]')
  const after = dialog.frameLocator('iframe[title="After"]').locator('[data-sigil-id="early-size"]')
  await expect(before).toHaveCSS('width', '102px')
  await expect(after).toHaveCSS('width', '180px')
  await expect(after).toHaveCSS('min-height', '140px')
  await expect(card).toHaveCSS('min-height', '48px')
  if (info.project.name === 'chromium') {
    await page.screenshot({
      path: info.outputPath('batch-size-comparison-320.png'),
      animations: 'disabled',
    })
  }
  await apply.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(card).toHaveCSS('width', '180px')
  await expect(registration).toHaveCSS('min-height', '140px')
  await expect(guarded).toHaveCSS('width', '84px')
  await expect(guarded).toHaveCSS('min-height', '38px')
  const updated = await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    return engine.getTree().children![0]!
  })
  expect(updated.style).toEqual(original.root.children![0]!.style)
  expect(updated.responsiveStyles?.mobile).toEqual({
    width: '220px',
    'max-width': '180px',
    'min-height': '140px',
  })
  await undo()

  await openSize()
  await dialog.getByRole('checkbox', { name: 'Inherit from wider device', exact: true }).check()
  await expect(apply).toBeDisabled()
  await dialog.getByRole('checkbox', { name: 'Width', exact: true }).check()
  await apply.press('Enter')
  await expect(card).toHaveCSS('width', '200px')
  await expect(card).toHaveCSS('max-width', '200px')
  await expect(card).toHaveCSS('min-height', '48px')
  await expect(registration).toHaveCSS('width', '130px')
  await expect(guarded).toHaveCSS('width', '84px')
  await undo()
  expect(errors).toEqual([])
})

test.describe('320 px 批次外觀', () => {
  test.use({ viewport: { width: 320, height: 800 }, hasTouch: true })

  test('可預覽多選外觀與配色、略過受保護的圖層並一次復原', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const button = (scope: Locator | Page, name: string) =>
      scope.getByRole('button', { name, exact: true })
    await button(page, 'Mobile').tap()
    const original = await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'morning-appearance',
            name: 'Morning card',
            type: 'section',
            content: 'Morning workshop',
            style: {
              'border-radius': '8px',
              'background-color': '#a5b4fc',
              padding: '20px',
              margin: '8px',
              opacity: '0.9',
            },
            responsiveStyles: {
              mobile: {
                'border-top-left-radius': '18px',
                opacity: '0.8',
                'background-color': '#fda4af',
                background: '#a5b4fc linear-gradient(transparent, transparent)',
                color: '#172554',
              },
            },
          },
          {
            id: 'register-appearance',
            name: 'Registration button',
            type: 'button',
            content: 'Register',
            style: { 'border-radius': '4px', 'background-color': '#7dd3fc', padding: '10px' },
            responsiveStyles: { mobile: { 'border-radius': '6px', 'background-color': '#be123c' } },
          },
          {
            id: 'logical-appearance',
            name: 'Logical corner card',
            type: 'section',
            style: { opacity: '0.95' },
            responsiveStyles: { mobile: { 'border-start-start-radius': '11px' } },
          },
          {
            id: 'photo-appearance',
            name: 'Workshop photo',
            type: 'image',
            attributes: { src: '/batch-crop-print.webp', alt: 'Workshop photo' },
            style: { width: '90px' },
          },
          {
            id: 'other-appearance',
            name: 'Other card',
            type: 'section',
            style: { 'border-radius': '3px', opacity: '0.94', 'background-color': '#0f766e' },
          },
        ],
      })
      return engine.toJSON()
    })
    const layers = page.getByRole('tree', { name: 'Layers', exact: true })
    await button(page, 'Select multiple layers').tap()
    for (const name of [
      'Morning card',
      'Registration button',
      'Logical corner card',
      'Workshop photo',
    ]) {
      await layers.getByRole('treeitem', { name, exact: true }).tap()
    }
    const title = 'Adjust appearance for selected layers'
    const dialog = page.getByRole('dialog', { name: title, exact: true })
    const apply = button(dialog, 'Apply appearance')
    const canvas = page.frameLocator('iframe[title="Canvas"]')
    const card = canvas.locator('[data-sigil-id="morning-appearance"]')
    const registration = canvas.locator('[data-sigil-id="register-appearance"]')
    const guarded = canvas.locator('[data-sigil-id="logical-appearance"]')
    const photo = canvas.locator('[data-sigil-id="photo-appearance"]')
    const other = canvas.locator('[data-sigil-id="other-appearance"]')
    const openAppearance = async () => {
      await button(page, 'More layer actions').tap()
      await page.getByRole('menuitem', { name: title, exact: true }).tap()
    }
    const undo = async () => {
      const restored = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.undo()
        return engine.toJSON()
      })
      expect(restored).toEqual(original)
    }

    await openAppearance()
    await expect(dialog).toContainText('Mobile · 4 selected layers')
    const radius = dialog.getByRole('textbox', { name: 'Corner radius', exact: true })
    const opacity = dialog.getByRole('textbox', { name: 'Opacity (%)', exact: true })
    const background = dialog.getByRole('textbox', { name: 'Background color', exact: true })
    const ink = dialog.getByRole('textbox', { name: 'Text color', exact: true })
    await radius.fill('-2px')
    await expect(apply).toBeDisabled()
    await expect(radius).toHaveAttribute('aria-invalid', 'true')
    await radius.fill('24')
    await opacity.fill('101')
    await expect(apply).toBeDisabled()
    await expect(opacity).toHaveAttribute('aria-invalid', 'true')
    await opacity.fill('72.5')
    const pageBackgrounds = button(dialog, 'Page colors · Background color')
    const pageInks = button(dialog, 'Page colors · Text color')
    await pageBackgrounds.tap()
    const palette = dialog.getByRole('group', {
      name: 'Page colors · Background color',
      exact: true,
    })
    await button(palette, '#0f766e').tap()
    await expect(background).toHaveValue('#0f766e')
    await expect(pageBackgrounds).toBeFocused()
    await expect(card).toHaveCSS('background-color', 'rgb(165, 180, 252)')
    await ink.fill('linear-gradient(red, blue)')
    await expect(ink).toHaveAttribute('aria-invalid', 'true')
    await expect(apply).toBeDisabled()
    await dialog
      .getByRole('textbox', { name: 'Choose color · Text color', exact: true })
      .fill('#f8fafc')
    await expect(ink).toHaveValue('#f8fafc')
    await pageInks.tap()
    await button(dialog, 'Pin current color').tap()
    await pageInks.tap()
    await pageBackgrounds.tap()
    const pinned = dialog.getByRole('group', { name: 'Pinned colors', exact: true })
    await expect(button(pinned, '#f8fafc')).toBeVisible()
    await expect(apply).toBeInViewport({ ratio: 1 })
    await expect(button(dialog, 'Preview appearance')).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('batch-appearance-colors-320.png') })
    const settings = dialog.locator('.sigil-layer-spacing-fields')
    await settings.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    await expect(apply).toBeInViewport({ ratio: 1 })
    await pageBackgrounds.tap()
    await expect(dialog).toContainText('3 layers will change')
    await expect(dialog).toContainText('Other CSS declarations control appearance on 1 layer.')
    await dialog.getByText('Review selected layers', { exact: true }).tap()
    await expect(
      dialog.getByText('Other CSS declarations control appearance', { exact: true }),
    ).toBeVisible()
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(
      true,
    )
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('batch-appearance-320.png') })
    await button(dialog, 'Preview appearance').tap()
    await button(dialog, 'Compare both').tap()
    const sample = '[data-sigil-id="morning-appearance"]'
    const before = dialog.frameLocator('iframe[title="Before"]').locator(sample)
    const after = dialog.frameLocator('iframe[title="After"]').locator(sample)
    await expect(before).toHaveCSS('border-top-left-radius', '18px')
    await expect(before).toHaveCSS('opacity', '0.8')
    await expect(before).toHaveCSS('background-color', 'rgb(165, 180, 252)')
    const gradient = await before.evaluate((node) => getComputedStyle(node).backgroundImage)
    expect(gradient).toContain('linear-gradient')
    await expect(after).toHaveCSS('border-radius', '24px')
    await expect(after).toHaveCSS('opacity', '0.725')
    await expect(after).toHaveCSS('background-color', 'rgb(15, 118, 110)')
    await expect(after).toHaveCSS('color', 'rgb(248, 250, 252)')
    await expect(after).toHaveCSS('background-image', gradient)
    await expect(card).toHaveCSS('opacity', '0.8')
    await apply.tap()
    await expect(dialog).toBeHidden()
    await expect(card).toHaveCSS('border-radius', '24px')
    await expect(card).toHaveCSS('background-image', gradient)
    await expect(registration).toHaveCSS('opacity', '0.725')
    await expect(registration).toHaveCSS('background-color', 'rgb(15, 118, 110)')
    await expect(guarded).toHaveCSS('border-top-left-radius', '11px')
    await expect(guarded).toHaveCSS('opacity', '0.95')
    await expect(photo).toHaveCSS('border-radius', '24px')
    await expect(photo).toHaveCSS('opacity', '0.725')
    await expect(other).toHaveCSS('border-radius', '3px')
    await undo()

    await openAppearance()
    await dialog.getByRole('checkbox', { name: 'Inherit from wider device', exact: true }).check()
    await expect(apply).toBeDisabled()
    await dialog.getByRole('checkbox', { name: 'Corner radius', exact: true }).check()
    await dialog.getByRole('checkbox', { name: 'Background color', exact: true }).check()
    await apply.tap()
    await expect(card).toHaveCSS('border-radius', '8px')
    await expect(card).toHaveCSS('opacity', '0.8')
    await expect(registration).toHaveCSS('border-radius', '4px')
    await expect(card).toHaveCSS('background-image', gradient)
    await expect(card).toHaveCSS('background-color', 'rgb(165, 180, 252)')
    await expect(card).toHaveCSS('color', 'rgb(23, 37, 84)')
    await expect(registration).toHaveCSS('background-color', 'rgb(125, 211, 252)')
    await expect(guarded).toHaveCSS('border-top-left-radius', '11px')
    await undo()
    expect(errors).toEqual([])
  })

  test('批次配色可核對前後文字對比並前往需要檢查的文字', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const button = (scope: Locator | Page, name: string) =>
      scope.getByRole('button', { name, exact: true })
    await button(page, 'Mobile').tap()
    const original = await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'contrast-plain',
            type: 'section',
            name: 'Ticket card',
            content: 'Bring your ticket',
            style: {
              color: '#000000',
              'background-color': '#ffffff',
              'font-size': '16px',
              padding: '18px',
            },
          },
          {
            id: 'contrast-gradient',
            type: 'section',
            name: 'Doors card',
            content: 'Doors open at nine',
            style: { background: 'linear-gradient(white, #dbeafe)', padding: '18px' },
          },
          {
            id: 'contrast-outside',
            type: 'section',
            content: 'Outside selection',
            style: { color: '#aaaaaa', 'background-color': '#ffffff', padding: '18px' },
          },
        ],
      })
      return engine.toJSON()
    })
    await button(page, 'Select multiple layers').tap()
    for (const name of ['Ticket card', 'Doors card'])
      await page.getByRole('treeitem', { name, exact: true }).tap()
    await button(page, 'More layer actions').tap()
    const title = 'Adjust appearance for selected layers'
    await page.getByRole('menuitem', { name: title, exact: true }).tap()
    const dialog = page.getByRole('dialog', { name: title, exact: true })
    const ink = dialog.getByRole('textbox', { name: 'Text color', exact: true })
    await ink.fill('#777777')
    await button(dialog, 'Preview appearance').tap()
    await button(dialog, 'Compare both').tap()
    const check = button(dialog, 'Check text contrast')
    const returnToContrast = button(dialog, 'Return to text contrast')
    const report = dialog.getByRole('region', { name: 'Text contrast', exact: true })
    async function openReport(action = returnToContrast) {
      await action.tap()
      await expect(report).toBeVisible()
      await expect(report).toHaveAttribute('aria-busy', 'false')
    }
    const previewTarget = '[data-sigil-id="contrast-plain"]'
    await expect(dialog.frameLocator('iframe[title="After"]').locator(previewTarget)).toHaveCSS(
      'color',
      'rgb(119, 119, 119)',
    )
    await openReport(check)
    const failures = report.getByRole('button', { name: /^Needs adjustment/ })
    await expect(failures).toHaveAttribute('aria-pressed', 'true')
    await expect(failures).toContainText('1')
    const row = report.getByRole('listitem').filter({ hasText: 'Bring your ticket' })
    await expect(row.locator('[data-contrast-side="before"]')).toContainText('21:1')
    await expect(row.locator('[data-contrast-side="after"]')).toContainText('4.47:1')
    await expect(row).toContainText('4.5:1')
    await expect(button(row, 'Show in preview')).toBeInViewport({ ratio: 1 })
    await expect(report).not.toContainText('Outside selection')
    expect(await report.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    if (info.project.name === 'chromium') {
      await page.screenshot({ path: info.outputPath('batch-text-contrast-320.png') })
    }
    await page.keyboard.press('Escape')
    await expect(report).toBeHidden()
    await expect(returnToContrast).toBeFocused()
    await expect(dialog.frameLocator('iframe[title="Before"]').locator(previewTarget)).toHaveCSS(
      'color',
      'rgb(0, 0, 0)',
    )
    await expect(dialog.frameLocator('iframe[title="After"]').locator(previewTarget)).toHaveCSS(
      'color',
      'rgb(119, 119, 119)',
    )
    await openReport()
    const manualReview = report.getByRole('button', { name: /^Manual review/ })
    const query = report.getByRole('searchbox', { name: 'Search text or component path' })
    await manualReview.tap()
    await query.fill('doors open')
    const gradient = report.getByRole('listitem').filter({ hasText: 'Doors open at nine' })
    await expect(gradient).toContainText('Image or gradient background')
    await button(gradient, 'Show in preview').tap()
    await expect(report).toBeHidden()
    await expect(
      dialog.frameLocator('iframe[title="After"]').locator('[data-sigil-style-preview-target]'),
    ).toHaveAttribute('data-sigil-id', 'contrast-gradient')
    await expect(dialog.locator('iframe[title="Before"]')).toBeVisible()

    await openReport()
    await expect(query).toHaveValue('doors open')
    await expect(manualReview).toHaveAttribute('aria-pressed', 'true')
    await expect(button(gradient, 'Show in preview')).toBeFocused()
    if (info.project.name === 'chromium') {
      await page.screenshot({ path: info.outputPath('batch-text-contrast-return-320.png') })
    }
    await query.fill('your ticket')
    await expect(row).toBeVisible()
    await button(report, 'Back to color preview').tap()
    await setBatchPreviewWidth(dialog, 900, 'en', true)
    await openReport()
    await expect(query).toHaveValue('your ticket')
    await expect(failures).toContainText('0')
    await expect(row).toBeHidden()
    await button(report, 'Back to color preview').tap()
    await setBatchPreviewWidth(dialog, 375, 'en', true)
    await openReport()
    await expect(query).toHaveValue('your ticket')
    await expect(row.locator('[data-contrast-side="after"]')).toContainText('4.47:1')
    await button(report, 'Adjust appearance').tap()
    await expect(report).toBeHidden()
    await expect(ink).toBeFocused()
    await expect(ink).toBeInViewport({ ratio: 1 })
    await expect(ink).toHaveValue('#777777')
    await ink.fill('#555555')
    await button(dialog, 'Preview appearance').tap()
    await openReport()
    await expect(query).toHaveValue('your ticket')
    await expect(failures).toContainText('0')
    await expect(report.getByRole('button', { name: /^Meets target/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(row.locator('[data-contrast-side="after"]')).toContainText('7.45:1')
    await button(report, 'Back to color preview').tap()
    await button(dialog, 'Cancel').tap()
    expect(
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
      ),
    ).toEqual(original)
    expect(errors).toEqual([])
  })
})

test('Studio 可從圖層一次套用四邊同值的內距、尺寸與外觀', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/')
  const doc: SigilDoc = {
    version: 1,
    root: {
      id: 'workshop',
      type: 'section',
      children: ['上午卡片', '下午卡片', '其他卡片'].map((name, index) => ({
        id: `card-${index}`,
        name,
        type: 'section',
        style: {
          padding: '5px 10px',
          margin: '3px',
          'border-radius': `${4 + index}px`,
          opacity: '0.86',
        },
      })),
    },
  }
  await page.evaluate((value) => localStorage.setItem('sigil-demo', JSON.stringify(value)), doc)
  const button = (scope: Locator | Page, name: string) =>
    scope.getByRole('button', { name, exact: true })
  await button(page, '讀 localStorage').click()
  await button(page, '多選圖層').click()
  await page.getByRole('treeitem', { name: '上午卡片', exact: true }).press('Space')
  await page.getByRole('treeitem', { name: '下午卡片', exact: true }).press('Space')
  await button(page, '更多圖層動作').press('Enter')
  await page.getByRole('menuitem', { name: '批次調整內外距', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '批次調整內外距', exact: true })
  await button(dialog, '16px').press('Enter')
  await expect(dialog.getByRole('textbox', { name: '左', exact: true })).toHaveValue('16px')
  await button(dialog, '套用間距').press('Enter')
  await expect(node(page, 'card-0')).toHaveCSS('padding', '16px')
  await expect(node(page, 'card-1')).toHaveCSS('padding', '16px')
  await expect(node(page, 'card-2')).toHaveCSS('padding', '5px 10px')
  await expect(node(page, 'card-0')).toHaveCSS('margin', '3px')
  await button(page, '復原').press('Enter')
  await expect(node(page, 'card-0')).toHaveCSS('padding', '5px 10px')
  await expect(node(page, 'card-1')).toHaveCSS('padding', '5px 10px')
  const originalMinHeight = await node(page, 'card-1').evaluate(
    (el) => getComputedStyle(el).minHeight,
  )

  await button(page, '更多圖層動作').press('Enter')
  await page.getByRole('menuitem', { name: '批次調整尺寸', exact: true }).press('Enter')
  const sizeDialog = page.getByRole('dialog', { name: '批次調整尺寸', exact: true })
  await expect(sizeDialog.getByRole('checkbox', { name: '沿用上層裝置' })).toBeHidden()
  await sizeDialog.getByRole('textbox', { name: '最大寬度', exact: true }).fill('75%')
  await sizeDialog.getByRole('textbox', { name: '最小高度', exact: true }).fill('88')
  await button(sizeDialog, '套用尺寸').press('Enter')
  await expect(node(page, 'card-0')).toHaveCSS('max-width', '75%')
  await expect(node(page, 'card-1')).toHaveCSS('min-height', '88px')
  await expect(node(page, 'card-2')).toHaveCSS('max-width', 'none')
  await expect(node(page, 'card-0')).toHaveCSS('padding', '5px 10px')
  await button(page, '復原').press('Enter')
  await expect(node(page, 'card-0')).toHaveCSS('max-width', 'none')
  await expect(node(page, 'card-1')).toHaveCSS('min-height', originalMinHeight)

  await button(page, '更多圖層動作').press('Enter')
  await page.getByRole('menuitem', { name: '批次調整外觀', exact: true }).press('Enter')
  const appearance = page.getByRole('dialog', { name: '批次調整外觀', exact: true })
  const radius = appearance.getByRole('textbox', { name: '圓角', exact: true })
  await expect(radius).toBeFocused()
  await expect(appearance.getByRole('checkbox', { name: '沿用上層裝置' })).toBeHidden()
  await radius.fill('50%')
  await button(appearance, '套用外觀').press('Enter')
  await expect(node(page, 'card-0')).toHaveCSS('border-radius', '50%')
  await expect(node(page, 'card-1')).toHaveCSS('border-radius', '50%')
  await expect(node(page, 'card-2')).toHaveCSS('border-radius', '6px')
  await expect(node(page, 'card-0')).toHaveCSS('opacity', '0.86')
  await button(page, '復原').press('Enter')
  await expect(node(page, 'card-0')).toHaveCSS('border-radius', '4px')
  expect(errors).toEqual([])
})

test('jumps through selected layer previews by content and applies the retained range', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 730 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const original = await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'reception-desk',
          type: 'section',
          children: Array.from({ length: 16 }, (_, index) => ({
            id: `registration-${index + 1}`,
            type: 'button',
            name: 'Registration desk',
            content: index === 15 ? 'Calico kiosk' : `Regular booking ${index + 1}`,
          })),
        },
      ],
    })
    engine.select('registration-1')
    return engine.toJSON()
  })
  await button(page, 'Search commands').press('Enter')
  const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
  await query.fill('Select matching layers')
  await query.press('Enter')
  const selection = page.getByRole('group', { name: 'Canvas selection', exact: true })
  await expect(selection.getByRole('status')).toHaveText('16 layers selected')
  await button(selection, 'Layer actions').press('Enter')
  await page.getByRole('menuitem', { name: 'Review selected layers', exact: true }).press('Enter')
  const review = page.getByRole('dialog', { name: 'Review selected layers', exact: true })
  await review
    .getByRole('button', { name: 'View canvas: Registration desk', exact: true })
    .first()
    .press('Enter')
  const preview = page.getByRole('dialog', { name: 'Layer canvas preview', exact: true })
  await expect(preview.getByText('1 of 16 layers', { exact: true })).toBeVisible()
  const jump = button(preview, 'Jump to layer')
  await expect(jump).toBeInViewport({ ratio: 1 })
  await jump.press('Enter')
  const lookup = preview.getByRole('searchbox', { name: 'Search preview layers' })
  await lookup.fill('ＣＡＬＩＣＯ kiosk')
  await lookup.press('ArrowDown')
  const result = button(preview, 'Registration desk · Calico kiosk')
  await expect(result).toBeFocused()
  await result.press('Enter')
  await expect(jump).toBeFocused()
  await expect(preview.getByText('16 of 16 layers', { exact: true })).toBeVisible()
  await expect
    .poll(() =>
      preview
        .locator('iframe')
        .evaluate(
          (frame: HTMLIFrameElement) =>
            frame.contentDocument?.querySelector('[data-sigil-batch-preview-current]')?.textContent,
        ),
    )
    .toBe('Calico kiosk')
  await preview.getByRole('checkbox', { name: 'Keep this layer' }).press('Space')
  await expect(preview.getByText('Keep 15 · Deselect 1', { exact: true })).toBeVisible()
  await jump.press('Enter')
  await expect(lookup).toHaveValue('ＣＡＬＩＣＯ kiosk')
  await expect(result).toHaveAttribute('aria-current', 'true')
  await expect(result).toHaveAccessibleDescription('Excluded')
  await lookup.fill('Registration desk')
  await expect(result).toBeHidden()
  await button(preview, 'Show more layers').press('Enter')
  const resultList = preview.locator('.sigil-style-preview-jump-results')
  await result.scrollIntoViewIfNeeded()
  const readScroll = () => resultList.evaluate((element) => element.scrollTop)
  const scroll = await readScroll()
  expect(scroll).toBeGreaterThan(0)
  await result.press('Enter')
  await jump.press('Enter')
  await expect(lookup).toHaveValue('Registration desk')
  await expect.poll(readScroll).toBeCloseTo(scroll, 0)
  await lookup.press('ArrowDown')
  await expect(result).toBeFocused()
  await result.press('ArrowUp')
  const adjacent = button(preview, 'Registration desk · Regular booking 15')
  await expect(adjacent).toBeFocused()
  await expect(adjacent).toHaveAccessibleDescription('Kept')
  await adjacent.press('Enter')
  await expect(preview.getByText('15 of 16 layers', { exact: true })).toBeVisible()

  await button(preview, 'Back to review').press('Enter')
  await review
    .getByRole('button', { name: 'View canvas: Registration desk', exact: true })
    .first()
    .press('Enter')
  await jump.press('Enter')
  await expect(lookup).toHaveValue('')
  await lookup.press('Escape')
  await expect(lookup).toBeHidden()
  await button(preview, 'Apply selection').press('Enter')
  await expect(selection.getByRole('status')).toHaveText('15 layers selected')
  expect(
    await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON()),
  ).toEqual(original)
  expect(errors).toEqual([])
})

test('the embedded editor selects matching sibling links and changes their destination', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 730 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  await expect(frame.getByRole('heading', { name: 'Morning session' })).toBeVisible()
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  const before = await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const link = (id: string) => ({
      id,
      type: 'text',
      tagName: 'a',
      content: id,
      attributes: { href: '#section' },
    })
    const root = engine.getTree().id
    engine.insert(root, {
      id: 'sibling-links',
      type: 'section',
      children: [
        link('Book'),
        { id: 'note', type: 'text', content: 'Printed note' },
        link('Confirm'),
        link('Observe'),
        { id: 'protected', type: 'text', content: 'Staff', locked: true },
        link('Manage'),
      ],
    })
    engine.select('Book')
    return engine.toJSON()
  })
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
  await query.fill('Select matching layers')
  await expect(
    page.getByRole('option', { name: 'Select matching layers', exact: true }),
  ).toBeVisible()
  await query.press('Enter')
  const group = page.getByRole('group', { name: 'Canvas selection' })
  await expect(group.getByRole('button', { name: 'Layer actions' })).toBeFocused()
  await expect(group.getByRole('status')).toContainText('3 layers selected')
  await expect(frame.locator('[data-sigil-id="Book"]')).toHaveAttribute('data-sigil-selected', '1')
  await expect(frame.locator('[data-sigil-batch-selected]')).toHaveText(['Confirm', 'Observe'])
  expect(
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
    ),
  ).toEqual(before)
  const actions = group.getByRole('button', { name: 'Layer actions', exact: true })
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: 'Review selected layers', exact: true }).press('Enter')
  const review = page.getByRole('dialog', { name: 'Review selected layers', exact: true })
  const reviewSearch = review.getByRole('searchbox', {
    name: 'Search selected layers',
    exact: true,
  })
  await reviewSearch.fill('o')
  const inspect = button(review, 'View canvas: Confirm')
  await inspect.press('Enter')
  const preview = page.getByRole('dialog', { name: 'Layer canvas preview', exact: true })
  const applyPreview = button(preview, 'Apply selection')
  await expect(applyPreview).toBeDisabled()
  const previewFrame = preview.locator('iframe[sandbox="allow-same-origin"]')
  const currentPreview = () =>
    previewFrame.evaluate(
      (iframe: HTMLIFrameElement) =>
        iframe.contentDocument?.querySelector('[data-sigil-batch-preview-current]')?.textContent,
    )
  const previewDevice = preview.getByRole('combobox', { name: 'Preview device', exact: true })
  await expect(previewDevice).toHaveValue('canvas')
  await expect.poll(currentPreview).toBe('Confirm')
  await previewDevice.selectOption('tablet')
  await expect.poll(currentPreview).toBe('Confirm')
  await button(preview, 'Next').press('Enter')
  await expect.poll(currentPreview).toBe('Observe')
  await expect(preview.getByText('3 of 3 layers', { exact: true })).toBeVisible()
  const keep = preview.getByRole('checkbox', { name: 'Keep this layer', exact: true })
  await keep.press('Space')
  await expect(keep).not.toBeChecked()
  await expect(preview.getByText('Keep 2 · Deselect 1', { exact: true })).toBeVisible()
  await expect(applyPreview).toBeInViewport({ ratio: 1 })
  await expect(applyPreview).toBeEnabled()
  await expect(frame.locator('[data-sigil-batch-selected]')).toHaveText(['Confirm', 'Observe'])
  await screenshot(page, info, 'review-selected-canvas-320')
  await keep.press('Escape')
  await expect(inspect).toBeFocused()
  await expect(reviewSearch).toHaveValue('o')
  await expect(review.getByRole('checkbox', { name: 'Observe', exact: true })).not.toBeChecked()
  await inspect.press('Enter')
  await expect(applyPreview).toBeEnabled()
  await applyPreview.press('Enter')
  await expect(actions).toBeFocused()
  await expect(group.getByRole('status')).toHaveText('2 layers selected')
  await expect(frame.locator('[data-sigil-batch-selected]')).toHaveText(['Confirm'])
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: 'Apply typography preset', exact: true }).press('Enter')
  const typography = page.getByRole('dialog', { name: 'Apply typography preset', exact: true })
  const preset = typography.getByRole('combobox', { name: 'Typography preset', exact: true })
  await expect(preset).toBeFocused()
  await preset.selectOption('caption')
  await expect(typography.getByRole('status')).toHaveText('2 layers will change')
  await expect(typography).toBeInViewport({ ratio: 1 })
  expect(await typography.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(320)
  await preset.press('Escape')
  await expect(typography).toBeHidden()
  await expect(actions).toBeFocused()
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: 'Apply typography preset', exact: true }).press('Enter')
  await preset.selectOption('caption')
  await typography.getByRole('button', { name: 'Apply typography', exact: true }).press('Enter')
  await expect(group.getByRole('status')).toHaveText('Updated typography for 2 layers')
  await expect(frame.locator('[data-sigil-id="Book"]')).toHaveCSS('font-size', '14px')
  await expect(frame.locator('[data-sigil-id="Confirm"]')).toHaveCSS('font-size', '14px')
  expect(
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.undo()
      return engine.toJSON()
    }),
  ).toEqual(before)
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: 'Apply typography preset', exact: true }).press('Enter')
  await preset.selectOption('custom')
  const customSize = typography.getByRole('textbox', { name: 'Font size', exact: true })
  const customWeight = typography.getByRole('textbox', { name: 'Font weight', exact: true })
  const applyType = typography.getByRole('button', { name: 'Apply typography', exact: true })
  await expect(applyType).toBeDisabled()
  await customSize.fill('24')
  await customWeight.fill('650')
  await expect(customSize).toHaveAttribute('aria-invalid', 'true')
  await expect(applyType).toBeDisabled()
  await customSize.clear()
  await expect(applyType).toBeEnabled()
  await expect(typography.getByRole('status')).toHaveText('2 layers will change')
  await expect(typography).toBeInViewport({ ratio: 1 })
  const previewType = typography.getByRole('button', { name: 'Preview typography', exact: true })
  await previewType.press('Enter')
  await expect(typography.locator('iframe')).toHaveAttribute('sandbox', 'allow-same-origin')
  await expect
    .poll(() => typographyPreview(typography, 'font-weight'))
    .toEqual({ id: 'Book', value: '650' })
  await expect(typography).toBeInViewport({ ratio: 1 })
  expect(
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
    ),
  ).toEqual(before)
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.updatePageMetadata?.(engine.toJSON().meta, { direction: 'rtl' })
  })
  await expect(typography.locator('iframe')).toHaveCount(0)
  await expect(typography.getByRole('status')).toHaveText(
    'The canvas or available settings changed. Preview again.',
  )
  await expect(customWeight).toHaveValue('650')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await previewType.press('Enter')
  const after = typography.getByRole('button', { name: 'After', exact: true })
  await expect(after).toBeFocused()
  await after.press('Escape')
  await expect(typography.locator('iframe')).toHaveCount(0)
  await expect(previewType).toBeFocused()
  await applyType.press('Enter')
  await expect(actions).toBeFocused()
  await expect(frame.locator('[data-sigil-id="Book"]')).toHaveCSS('font-weight', '650')
  await expect(frame.locator('[data-sigil-id="Confirm"]')).toHaveCSS('font-weight', '650')
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: 'Apply typography preset', exact: true }).press('Enter')
  await preset.selectOption('inherit')
  await expect(applyType).toBeDisabled()
  await typography.getByRole('checkbox', { name: 'Font weight', exact: true }).press('Space')
  await expect(typography.getByRole('status')).toHaveText('2 layers will change')
  await expect(typography).toBeInViewport({ ratio: 1 })
  await applyType.press('Enter')
  await expect(actions).toBeFocused()
  expect(
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
    ),
  ).toEqual(before)
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(frame.locator('[data-sigil-id="Book"]')).toHaveCSS('font-weight', '650')
  expect(
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.undo()
      return engine.toJSON()
    }),
  ).toEqual(before)
  await actions.press('Enter')
  await page
    .getByRole('menuitem', { name: 'Change link opening behavior', exact: true })
    .press('Enter')
  const opening = page.getByRole('dialog', { name: 'Change how links open', exact: true })
  await opening.getByRole('combobox', { name: 'Opening behavior' }).selectOption('new-tab')
  await expect(opening.getByRole('status')).toHaveText('Links to update: 2.')
  await opening.getByRole('button', { name: 'Apply opening behavior', exact: true }).press('Enter')
  await expect(actions).toBeFocused()
  await expect(group.getByRole('status')).toHaveText('Updated link opening settings: 2')
  for (const id of ['Book', 'Confirm']) {
    const link = frame.locator(`[data-sigil-id="${id}"]`)
    await expect(link).toHaveAttribute('href', '#section')
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', 'noopener')
  }
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(frame.locator('[data-sigil-id="Book"]')).not.toHaveAttribute('target', '_blank')
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: 'Change link destinations', exact: true }).press('Enter')
  const retarget = page.getByRole('dialog', { name: 'Change link destinations', exact: true })
  await expect(retarget.getByRole('textbox', { name: 'Web address' })).toBeFocused()
  await retarget.getByRole('combobox', { name: 'Destination type' }).selectOption('email')
  const mailbox = retarget.getByRole('textbox', { name: 'Email', exact: true })
  await mailbox.fill('workshops@example.com')
  await expect(retarget.getByRole('status')).toContainText('mailto:workshops@example.com')
  await mailbox.press('Enter')
  await expect(retarget).toBeHidden()
  await expect(actions).toBeFocused()
  await expect(group.getByRole('status')).toHaveText('Updated 2 link destinations')
  await expect(frame.locator('[data-sigil-id="Book"]')).toHaveAttribute(
    'href',
    'mailto:workshops@example.com',
  )
  await expect(frame.locator('[data-sigil-id="Confirm"]')).toHaveAttribute(
    'href',
    'mailto:workshops@example.com',
  )
  await expect(frame.locator('[data-sigil-id="Manage"]')).toHaveAttribute('href', '#section')
  await expect(frame.locator('[data-sigil-id="Observe"]')).toHaveAttribute('href', '#section')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(frame.locator('[data-sigil-id="Book"]')).toHaveAttribute('href', '#section')
  await expect(frame.locator('[data-sigil-id="Confirm"]')).toHaveAttribute('href', '#section')
  expect(errors).toEqual([])
})

const draft: SigilDoc = {
  version: 1,
  meta: { title: '版畫工作室開放日' },
  root: {
    id: 'program',
    type: 'section',
    name: '版畫工作室開放日',
    style: { padding: '20px', color: '#233648', background: '#f3f1e9' },
    children: [
      { id: 'title', type: 'text', tagName: 'h1', content: '版畫工作室開放日' },
      ...['上午', '下午'].map((session, index) => ({
        id: 'card-' + index,
        type: 'section',
        name: '體驗卡',
        tagName: 'article',
        style: {
          background: '#ffffff',
          padding: '20px',
          'margin-bottom': '12px',
          border: '1px solid #bbc9c2',
        },
        children: [
          { id: 'title-' + index, type: 'text', tagName: 'h2', content: session + '場次' },
          { id: 'note-' + index, type: 'text', tagName: 'p', content: '報名須知' },
          {
            id: 'link-' + index,
            type: 'text',
            tagName: 'a',
            content: '報名',
            attributes: { href: '#fees-' + index },
            style: { display: 'inline-block', padding: '6px 12px', color: '#24523b' },
          },
        ],
      })),
    ],
  },
}

const frame = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const node = (page: Page, id: string) => frame(page).locator('[data-sigil-id="' + id + '"]')
const panel = (page: Page) => page.locator('.sigil-layer-search')
const results = (page: Page) => panel(page).locator('[data-layer-result]')
const ids = (rows: Locator) =>
  rows.evaluateAll((items) => items.map((item) => item.getAttribute('data-layer-result')))
const button = (host: Locator | Page, name: string) =>
  host.getByRole('button', { name, exact: true })
const query = (page: Page) => panel(page).getByRole('searchbox')
const kind = (page: Page) =>
  panel(page).getByRole('combobox', { name: /^(元件類型|Component type)$/ })

async function pickOnCanvas(
  page: Page,
  target: Locator,
  action: 'click' | 'tap' | 'context',
  padding = false,
) {
  await target.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }))
  const box = (await target.boundingBox())!
  const x = box.x + (padding ? 7 : box.width / 2)
  const y = box.y + (padding ? 10 : box.height / 2)
  if (action === 'tap') await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y, { button: action === 'context' ? 'right' : 'left' })
}

async function expectCardNumber(page: Page, number: number) {
  const scope = panel(page).locator('.sigil-layer-search-scope-name')
  const ordinal = '(' + number + '/2)'
  await expect(scope).toContainText('體驗卡 ' + ordinal)
  await expect(query(page)).toHaveAccessibleDescription(new RegExp('體驗卡 .*' + number + '/2'))
  const visible = await scope.evaluate((el, value) => {
    const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let part = walker.nextNode(); part; part = walker.nextNode()) {
      const offset = part.textContent?.indexOf(value) ?? -1
      if (offset < 0) continue
      const range = el.ownerDocument.createRange()
      range.setStart(part, offset)
      range.setEnd(part, offset + value.length)
      const text = range.getBoundingClientRect()
      const clip = el.getBoundingClientRect()
      return text.width > 0 && text.left >= clip.left - 1 && text.right <= clip.right + 1
    }
    return false
  }, ordinal)
  expect(visible, '同名容器項次完整顯示').toBe(true)
}

async function openActivity(page: Page, doc = draft) {
  const errors = await prepareDemo(page)
  await page.addInitScript((doc) => {
    localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
  }, doc)
  await page.goto('/activity/')
  await expect(node(page, 'title')).toHaveText('版畫工作室開放日')
  return errors
}

async function screenshot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('layer-scope-' + name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

test.describe('Studio touch spacing', () => {
  test.use({ viewport: { width: 320, height: 820 }, hasTouch: true })

  test('adjusts a grid gap from canvas measurement in Studio', async ({ page }, info) => {
    const errors = await openActivity(page, {
      version: 1,
      root: {
        id: 'spacing-page',
        type: 'section',
        children: [
          { id: 'title', type: 'text', tagName: 'h1', content: '版畫工作室開放日' },
          {
            id: 'activity-grid',
            type: 'section',
            style: {
              display: 'grid',
              'grid-template-columns': 'repeat(2,minmax(0,1fr))',
              gap: '18px',
            },
            children: ['登記', '須知'].map((name, index) => ({
              id: 'activity-link-' + index,
              type: 'button',
              content: name,
              style: { margin: '0' },
            })),
          },
        ],
      },
    })
    await pickOnCanvas(page, node(page, 'activity-link-0'), 'tap')
    await button(page, '搜尋指令').tap()
    const query = page.getByRole('dialog', { name: '指令面板' }).getByRole('combobox')
    await query.fill('選取同類圖層')
    await query.press('Enter')
    const group = page.getByRole('group', { name: '畫布多選', exact: true })
    const adjustFromMeasure = button(group, '調整容器間距')
    const value = group.locator('.sigil-canvas-layer-selection-measurement')
    await expect(group.getByRole('status')).toHaveText('已選 2 個元件')
    const align = button(group, '對齊所選圖層')
    await expect(align).toBeInViewport({ ratio: 1 })
    await screenshot(page, info, 'studio-align-action-320')
    await align.tap()
    const alignment = page.getByRole('dialog', { name: '對齊所選圖層', exact: true })
    await expect(alignment).toBeVisible()
    await button(alignment, '取消').tap()
    await expect(align).toBeFocused()
    await button(group, '量測距離').tap()
    await expect(value).toHaveText('水平 18 px')
    await expect(adjustFromMeasure).toBeInViewport({ ratio: 1 })
    await screenshot(page, info, 'edit-gap-action-320')
    await adjustFromMeasure.tap()

    const form = page.getByRole('form', { name: '調整間距', exact: true })
    const column = form.getByRole('textbox', { name: '欄間距', exact: true })
    const row = form.getByRole('textbox', { name: '列間距', exact: true })
    await expect(column).toBeFocused()
    await expect(form.getByRole('combobox', { name: '預設套用至' })).toHaveValue('column')
    await button(form, '24 px').tap()
    await expect(column).toHaveValue('24px')
    await expect(row).toHaveValue('18px')
    await expect(node(page, 'activity-grid')).toHaveCSS('column-gap', '24px')
    await expect(node(page, 'activity-grid')).toHaveCSS('row-gap', '18px')
    const measurements = page.getByRole('status', { name: '外框量測', exact: true })
    await expect(measurements.locator('dd')).toHaveText(['水平 18 px', '水平 24 px'])
    await expect(measurements.locator('[aria-current="true"] dt')).toHaveText('試排')
    await screenshot(page, info, 'column-gap-preset-320')
    await column.fill('28px')
    await expect(node(page, 'activity-grid')).toHaveCSS('column-gap', '28px')
    await expect(measurements.locator('dd')).toHaveText(['水平 18 px', '水平 28 px'])
    await expect(node(page, 'activity-link-0')).toBeInViewport({ ratio: 0.9 })
    await screenshot(page, info, 'adjust-grid-gap-320')
    await button(form, '套用間距').tap()
    await expect(form).toBeHidden()
    await expect(adjustFromMeasure).toBeFocused()
    await expect(group.getByRole('status')).toHaveText('已選 2 個元件')
    await expect(value).toHaveText('水平 28 px')
    await expect(node(page, 'activity-grid')).toHaveCSS('row-gap', '18px')
    expect(errors).toEqual([])
  })
})

function cropFixture(): ComponentNode {
  const photo = (id: string, name: string): ComponentNode => ({
    id,
    type: 'image',
    name,
    attributes: { src: '/batch-crop-print.webp', alt: name },
    style: { width: '148px', height: 'auto', 'aspect-ratio': '16 / 9', 'object-fit': 'cover' },
    responsiveStyles: { mobile: { 'aspect-ratio': '4 / 3', 'object-position': '20% 75%' } },
  })
  return {
    id: 'crop-groups',
    type: 'section',
    children: [
      photo('wide-print', '版畫主圖'),
      { id: 'crop-note', type: 'text', content: '展覽介紹' },
      {
        id: 'detail-picture',
        type: 'section',
        tagName: 'picture',
        name: '版畫細節',
        attributes: { 'data-mobile-picture': 'v1' },
        children: [
          {
            id: 'detail-mobile',
            type: 'section',
            tagName: 'source',
            attributes: {
              'data-mobile-image': 'v1',
              media: '(max-width: 480px)',
              srcset: '/batch-crop-detail.svg',
            },
          },
          photo('detail-print', '版畫細節照片'),
        ],
      },
      { id: 'crop-divider', type: 'text', content: '其他作品', locked: true },
      photo('unselected-print', '其他照片'),
    ],
  }
}

async function routeCropImages(page: Page) {
  await page.route('**/batch-crop-*', (route) =>
    route.fulfill({
      path: route.request().url().endsWith('.svg')
        ? 'examples/laravel/public/placeholder.svg'
        : 'examples/laravel/public/workshop-printmaking.webp',
    }),
  )
}

test('批次編輯圖片替代文字可跨篩選保留草稿並一次復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await routeCropImages(page)
  const gallery = cropFixture()
  delete gallery.children![2]!.children![1]!.attributes!.alt
  const errors = await openActivity(page, {
    version: 1,
    root: {
      id: 'workshop-description',
      type: 'section',
      children: [
        { id: 'title', type: 'text', tagName: 'h1', content: '版畫工作室開放日' },
        gallery,
      ],
    },
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.getByRole('treeitem', { name: '版畫主圖', exact: true }).press('Enter')
  await button('搜尋指令').press('Enter')
  const search = page.getByRole('dialog', { name: '指令面板' }).getByRole('combobox')
  await search.fill('選取同類圖層')
  await search.press('Enter')
  const group = page.getByRole('group', { name: '畫布多選' })
  const actions = group.getByRole('button', { name: '圖層動作', exact: true })
  await expect(group.getByRole('status')).toHaveText('已選 2 個元件')
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: '批次編輯替代文字', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '批次編輯替代文字', exact: true })
  const first = dialog.locator('[data-layer-alt-image="wide-print"] textarea')
  const second = dialog.locator('[data-layer-alt-image="detail-print"] textarea')
  const filter = dialog.getByRole('combobox', { name: '圖片狀態', exact: true })
  const apply = dialog.getByRole('button', { name: '套用替代文字', exact: true })
  await expect(first).toBeFocused()
  await first.fill('兩雙手在工作檯上比對木刻版畫。')
  await filter.selectOption('missing')
  await expect(first).toBeHidden()
  await expect(second).toHaveValue('')
  await second.fill('圖'.repeat(2050))
  await apply.press('Enter')
  await expect(second).toBeFocused()
  await expect(second).toHaveAttribute('aria-invalid', 'true')
  await expect(node(page, 'wide-print')).toHaveAttribute('alt', '版畫主圖')
  await expect(node(page, 'detail-print')).not.toHaveAttribute('alt')
  await second.fill('試印紙上的藍色與橘色幾何圖形。')
  await filter.selectOption('all')
  await expect(first).toHaveValue('兩雙手在工作檯上比對木刻版畫。')
  await expect(second).toHaveValue('試印紙上的藍色與橘色幾何圖形。')
  const images = dialog.getByRole('searchbox', { name: '搜尋所選圖片' })
  await images.fill('細節')
  await expect(first).toBeHidden()
  await expect(second).toBeVisible()
  await images.clear()
  if (info.project.name === 'chromium') {
    const path = info.outputPath('batch-image-alt-review.png')
    await dialog.screenshot({ path, animations: 'disabled' })
    await info.attach('batch-image-alt-review', { path, contentType: 'image/png' })
  }
  await apply.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(actions).toBeFocused()
  await expect(group.getByRole('status')).toHaveText('已更新 2 張圖片的替代文字')
  await expect(node(page, 'wide-print')).toHaveAttribute('alt', '兩雙手在工作檯上比對木刻版畫。')
  await expect(node(page, 'detail-print')).toHaveAttribute('alt', '試印紙上的藍色與橘色幾何圖形。')
  await expect(node(page, 'unselected-print')).toHaveAttribute('alt', '其他照片')
  await expect(node(page, 'detail-picture').locator('source')).toHaveAttribute(
    'srcset',
    '/batch-crop-detail.svg',
  )
  await button('復原').press('Enter')
  await expect(node(page, 'wide-print')).toHaveAttribute('alt', '版畫主圖')
  await expect(node(page, 'detail-print')).not.toHaveAttribute('alt')
  await expect(button('復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('the compact SDK keeps image description drafts until the author discards them', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const errors = await prepareDemo(page)
  await routeCropImages(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  await expect(frame.getByRole('heading', { name: 'Morning session' })).toBeVisible()
  const gallery = cropFixture()
  gallery.children!.splice(
    3,
    0,
    ...Array.from({ length: 11 }, (_, index): ComponentNode => ({
      id: 'extra-print-' + index,
      type: 'image',
      name: 'Print ' + (index + 3),
      attributes: { src: '/batch-crop-print.webp', alt: 'Woodblock print' },
    })),
  )
  await page.evaluate((fixture) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.insert(engine.getTree().id, fixture)
    engine.select('wide-print')
  }, gallery)
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const search = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
  await search.fill('Select matching layers')
  await expect(
    page.getByRole('option', { name: 'Select matching layers', exact: true }),
  ).toBeVisible()
  await search.press('Enter')
  const group = page.getByRole('group', { name: 'Canvas selection' })
  const actions = group.getByRole('button', { name: 'Layer actions', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Edit image descriptions', exact: true })
  const first = dialog.locator('[data-layer-alt-image="wide-print"] textarea')
  const apply = dialog.getByRole('button', { name: 'Apply alternative text' })
  async function openDescriptions() {
    await actions.press('Enter')
    await page
      .getByRole('menuitem', { name: 'Edit image descriptions', exact: true })
      .press('Enter')
    await expect(first).toBeFocused()
  }
  await openDescriptions()
  await expect(dialog).toBeInViewport({ ratio: 1 })
  await first.fill('Draft description for the print.')
  await dialog.getByRole('button', { name: 'Next images', exact: true }).press('Enter')
  await expect(first).toBeHidden()
  await expect(dialog.getByText('13–13 of 13 images', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Previous images', exact: true }).press('Enter')
  await expect(first).toHaveValue('Draft description for the print.')
  await first.press('Escape')
  await expect(dialog.getByText('Discard these image description drafts?')).toBeVisible()
  await dialog.getByRole('button', { name: 'Keep editing', exact: true }).press('Enter')
  await expect(first).toHaveValue('Draft description for the print.')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('wide-print', { attributes: { alt: 'Revised elsewhere' } })
  })
  await expect(dialog.getByRole('status')).toHaveText(
    'The document or selection changed. You can still copy your draft.',
  )
  await expect(first).toHaveValue('Draft description for the print.')
  await expect(apply).toBeDisabled()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  await dialog.getByRole('button', { name: 'Discard and close', exact: true }).press('Enter')
  await openDescriptions()
  await expect(first).toHaveValue('Revised elsewhere')
  await first.fill('A pair of hands comparing woodblock prints.')
  await apply.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(group.getByRole('status')).toHaveText('Updated the description of 1 image')
  await expect(frame.locator('[data-sigil-id="wide-print"]')).toHaveAttribute(
    'alt',
    'A pair of hands comparing woodblock prints.',
  )
  expect(errors).toEqual([])
})

test('batch decoration protects a button with multiple image labels and supports a reviewed replacement', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const errors = await prepareDemo(page)
  await routeCropImages(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  await expect(frame.getByRole('heading', { name: 'Morning session' })).toBeVisible()
  const gallery = cropFixture()
  const first = gallery.children![0]!
  const second = gallery.children![2]!.children![1]!
  first.attributes = { ...first.attributes, id: 'first-caption', alt: 'Print overview' }
  second.attributes = { ...second.attributes, id: 'second-caption', alt: 'Ink detail' }
  gallery.children!.splice(3, 0, {
    id: 'print-decoration',
    type: 'image',
    name: 'Pattern',
    attributes: { src: '/batch-crop-detail.svg' },
  })
  await page.evaluate((fixture) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const root = engine.getTree().id
    engine.insert(root, fixture)
    engine.insert(root, {
      id: 'photo-labeled-action',
      type: 'button',
      attributes: { 'aria-labelledby': 'first-caption second-caption' },
    })
    engine.select('wide-print')
  }, gallery)
  async function command(name: string) {
    await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
    const search = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
    await search.fill(name)
    await expect(page.getByRole('option', { name, exact: true })).toBeVisible()
    await search.press('Enter')
  }
  await command('Select matching layers')
  const group = page.getByRole('group', { name: 'Canvas selection' })
  await group.getByRole('button', { name: 'Layer actions', exact: true }).press('Enter')
  await page.getByRole('menuitem', { name: 'Edit image descriptions', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Edit image descriptions', exact: true })
  const row = (id: string) => dialog.locator('[data-layer-alt-image="' + id + '"]')
  const markFirst = row('wide-print').getByRole('checkbox')
  const markSecond = row('detail-print').getByRole('checkbox')
  const markPattern = row('print-decoration').getByRole('checkbox')
  const detail = row('detail-print').getByRole('textbox')
  const apply = dialog.getByRole('button', { name: 'Apply alternative text', exact: true })
  const button = frame.locator('[data-sigil-id="photo-labeled-action"]')
  await expect(button).toHaveAccessibleName('Print overview Ink detail')
  await detail.fill('View printmaking workshop details')
  await markFirst.check()
  await markSecond.check()
  await markPattern.check()
  await apply.press('Enter')
  await expect(markFirst).toBeFocused()
  await expect(markFirst).toHaveAttribute('aria-invalid', 'true')
  await expect(markSecond).toHaveAttribute('aria-invalid', 'true')
  await expect(markPattern).not.toHaveAttribute('aria-invalid')
  await expect(button).toHaveAccessibleName('Print overview Ink detail')
  await expect(frame.locator('[data-sigil-id="print-decoration"]')).not.toHaveAttribute('alt')
  if (info.project.name === 'chromium') {
    const path = info.outputPath('batch-decorative-name-review.png')
    await dialog.screenshot({ path, animations: 'disabled' })
    await info.attach('batch-decorative-name-review', { path, contentType: 'image/png' })
  }
  await markSecond.uncheck()
  await expect(detail).toHaveValue('View printmaking workshop details')
  await expect(markFirst).not.toHaveAttribute('aria-invalid')
  await apply.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(frame.locator('[data-sigil-id="wide-print"]')).toHaveAttribute('alt', '')
  await expect(frame.locator('[data-sigil-id="print-decoration"]')).toHaveAttribute('alt', '')
  await expect(button).toHaveAccessibleName('View printmaking workshop details')
  await command('Undo')
  await expect(button).toHaveAccessibleName('Print overview Ink detail')
  await expect(frame.locator('[data-sigil-id="print-decoration"]')).not.toHaveAttribute('alt')
  expect(errors).toEqual([])
})

test('the SDK crops only the mobile layer and can restore inherited cropping', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const errors = await prepareDemo(page)
  await routeCropImages(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await expect(
    page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { name: 'Morning session' }),
  ).toBeVisible()
  const device = (name: string) => page.getByRole('button', { name, exact: true })
  await device('Mobile').press('Enter')
  await page.evaluate((fixture) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.insert(engine.getTree().id, fixture)
    engine.select('wide-print')
  }, cropFixture())
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const search = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
  await search.fill('Select matching layers')
  await expect(
    page.getByRole('option', { name: 'Select matching layers', exact: true }),
  ).toBeVisible()
  await search.press('Enter')
  const group = page.getByRole('group', { name: 'Canvas selection' })
  const actions = group.getByRole('button', { name: 'Layer actions', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Crop selected images', exact: true })
  const ratio = dialog.getByRole('combobox', { name: 'Crop ratio', exact: true })
  const scope = dialog.getByRole('combobox', { name: 'Apply to', exact: true })
  const apply = dialog.getByRole('button', { name: 'Apply crop', exact: true })
  async function openCrop() {
    await actions.press('Enter')
    await page.getByRole('menuitem', { name: 'Crop selected images', exact: true }).press('Enter')
    await expect(ratio).toBeFocused()
  }
  await openCrop()
  await scope.selectOption('current')
  await ratio.selectOption('auto')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('crop-note', { content: 'Reviewed description' })
  })
  await expect(dialog.getByRole('status')).toHaveText(
    'The document or selection changed. Reopen crop settings.',
  )
  await expect(apply).toBeDisabled()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  await openCrop()
  await expect(scope).toHaveValue('all')
  await expect(ratio.getByRole('option', { name: 'Inherit crop' })).toHaveCount(0)
  await scope.selectOption('current')
  await ratio.selectOption('1 / 1')
  await expect(dialog).toBeInViewport({ ratio: 1 })
  if (info.project.name === 'chromium') {
    const path = info.outputPath('mobile-crop-scope.png')
    await dialog.screenshot({ path, animations: 'disabled' })
    await info.attach('mobile-crop-scope', { path, contentType: 'image/png' })
  }
  await dialog.getByRole('button', { name: 'Preview crop', exact: true }).press('Enter')
  const previewDevice = dialog.getByRole('combobox', { name: 'Preview device', exact: true })
  await expect(previewDevice).toHaveAccessibleDescription('Apply to Mobile')
  const preview = dialog.frameLocator('iframe')
  await expect(previewDevice).toHaveValue('mobile')
  await expect(preview.locator('[data-sigil-id="wide-print"]')).toHaveCSS('aspect-ratio', '1 / 1')
  await previewDevice.selectOption('desktop')
  await expect(preview.locator('[data-sigil-id="wide-print"]')).toHaveCSS('aspect-ratio', '16 / 9')
  const widthControl = dialog.getByRole('button', { name: /^Preview width \(/ })
  expect((await widthControl.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await widthControl.press('Enter')
  const width = page.getByRole('dialog', { name: 'Preview width', exact: true })
  await width.getByRole('spinbutton').press('Escape')
  await expect(width).toBeHidden()
  await expect(widthControl).toBeFocused()
  await expect(previewDevice).toHaveValue('desktop')
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  if (info.project.name === 'chromium') {
    const path = info.outputPath('mobile-crop-preview-device.png')
    await dialog.screenshot({ path, animations: 'disabled' })
  }
  await dialog.getByRole('button', { name: 'Back to crop settings', exact: true }).press('Enter')
  await expect(scope).toHaveValue('current')
  await dialog.getByRole('button', { name: 'Preview crop', exact: true }).press('Enter')
  await expect(previewDevice).toHaveValue('desktop')
  await apply.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(group.getByRole('status')).toHaveText('Updated the crop of 2 images')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  await expect(frame.locator('[data-sigil-id="wide-print"]')).toHaveCSS('aspect-ratio', '1 / 1')
  await expect(frame.locator('[data-sigil-id="detail-print"]')).toHaveCSS('aspect-ratio', '1 / 1')
  await expect(frame.getByText('Reviewed description', { exact: true })).toBeVisible()
  await device('Desktop').press('Enter')
  await expect(frame.locator('[data-sigil-id="wide-print"]')).toHaveCSS('aspect-ratio', '16 / 9')
  await expect(frame.locator('[data-sigil-id="detail-print"]')).toHaveCSS('aspect-ratio', '16 / 9')
  await device('Tablet').press('Enter')
  await expect(frame.locator('[data-sigil-id="wide-print"]')).toHaveCSS('aspect-ratio', '16 / 9')
  await device('Mobile').press('Enter')
  await expect(frame.locator('[data-sigil-id="wide-print"]')).toHaveCSS('aspect-ratio', '1 / 1')
  await openCrop()
  await scope.selectOption('current')
  await ratio.selectOption('inherit')
  await apply.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(frame.locator('[data-sigil-id="wide-print"]')).toHaveCSS('aspect-ratio', '16 / 9')
  await expect(frame.locator('[data-sigil-id="detail-print"]')).toHaveCSS('aspect-ratio', '16 / 9')
  await expect(frame.locator('[data-sigil-id="wide-print"]')).toHaveCSS(
    'object-position',
    '20% 75%',
  )
  expect(errors).toEqual([])
})

test('批次裁切同層圖片可比較前後並一次復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await routeCropImages(page)
  const errors = await openActivity(page, {
    version: 1,
    root: {
      id: 'workshop-crops',
      type: 'section',
      children: [
        { id: 'title', type: 'text', tagName: 'h1', content: '版畫工作室開放日' },
        cropFixture(),
      ],
    },
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('手機').press('Enter')
  await page.getByRole('treeitem', { name: '版畫主圖', exact: true }).press('Enter')
  await button('搜尋指令').press('Enter')
  const query = page.getByRole('dialog', { name: '指令面板' }).getByRole('combobox')
  await query.fill('選取同類圖層')
  await query.press('Enter')
  const group = page.getByRole('group', { name: '畫布多選' })
  const actions = group.getByRole('button', { name: '圖層動作', exact: true })
  await expect(actions).toBeFocused()
  await expect(group.getByRole('status')).toHaveText('已選 2 個元件')
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: '批次裁切圖片', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '批次裁切圖片', exact: true })
  const ratio = dialog.getByRole('combobox', { name: '裁切比例', exact: true })
  const scope = dialog.getByRole('combobox', { name: '套用範圍', exact: true })
  await expect(ratio).toBeFocused()
  await expect(scope).toHaveValue('all')
  const wide = node(page, 'wide-print')
  const detail = node(page, 'detail-print')
  await expect(wide).toHaveCSS('aspect-ratio', '4 / 3')
  await expect(detail).toHaveJSProperty('naturalHeight', 600)
  await ratio.selectOption('1 / 1')
  await expect(dialog.getByRole('status')).toHaveText('將更新 2 張圖片')
  await button('預覽裁切').press('Enter')
  const preview = dialog.frameLocator('iframe')
  const first = preview.locator('[data-sigil-id="wide-print"]')
  const second = preview.locator('[data-sigil-id="detail-print"]')
  const previewDevice = dialog.getByRole('combobox', { name: '預覽裝置', exact: true })
  const widthControl = dialog.getByRole('button', { name: /^預覽寬度 \(/ })
  await expect(previewDevice).toHaveValue('mobile')
  await expect(dialog.getByText('套用所有裝置', { exact: true })).toBeVisible()
  await expect(first).toHaveCSS('aspect-ratio', '1 / 1')
  await button('套用前').press('Enter')
  await expect(first).toHaveCSS('aspect-ratio', '4 / 3')
  await button('套用後').press('Enter')
  await button('下一個元件').press('Enter')
  await expect(second).toHaveCSS('aspect-ratio', '1 / 1')
  await setBatchPreviewWidth(dialog, 480, 'zh')
  await expect(previewDevice).toHaveValue('mobile')
  await expect(second).toHaveJSProperty('naturalHeight', 600)
  await setBatchPreviewWidth(dialog, 481, 'zh')
  await expect(previewDevice).toHaveValue('tablet')
  await expect(second).toHaveJSProperty('naturalHeight', 800)
  await expect(second).toHaveCSS('aspect-ratio', '1 / 1')
  await expect(wide).toHaveCSS('aspect-ratio', '4 / 3')
  await expect(detail).toHaveCSS('aspect-ratio', '4 / 3')
  await button('同時對照').press('Enter')
  const original = dialog
    .frameLocator('iframe[title="套用前"]')
    .locator('[data-sigil-style-preview-target]')
  const updated = dialog
    .frameLocator('iframe[title="套用後"]')
    .locator('[data-sigil-style-preview-target]')
  await expect(original).toHaveAttribute('data-sigil-id', 'detail-print')
  await expect(updated).toHaveAttribute('data-sigil-id', 'detail-print')
  await expect(original).toHaveJSProperty('naturalHeight', 800)
  await expect(updated).toHaveJSProperty('naturalHeight', 800)
  await expect(original).toHaveCSS('aspect-ratio', '16 / 9')
  await expect(updated).toHaveCSS('aspect-ratio', '1 / 1')
  const compareSizes = dialog.locator('.sigil-style-preview-pane-size')
  const delta = dialog.locator('.sigil-style-preview-size-change')
  await expect(compareSizes).toHaveText(['148 × 83.3 px', '148 × 148 px'])
  await expect(delta).toHaveText('高 +64.7 px')
  await previewDevice.selectOption('mobile')
  await expect(compareSizes).toHaveText(['148 × 111 px', '148 × 148 px'])
  await expect(delta).toHaveText('高 +37 px')
  await previewDevice.selectOption('tablet')
  await expect(compareSizes).toHaveText(['148 × 83.3 px', '148 × 148 px'])
  await expect(delta).toHaveText('高 +64.7 px')
  const originalWidth = await original.evaluate((image: HTMLImageElement) => {
    const value = image.style.width
    image.style.width = '160px'
    return value
  })
  await expect(compareSizes).toHaveText(['160 × 90 px', '148 × 148 px'])
  await expect(delta).toHaveText('寬 -12 px · 高 +58 px')
  await original.evaluate((image: HTMLImageElement, width) => {
    image.style.width = width
  }, originalWidth)
  await expect(compareSizes).toHaveText(['148 × 83.3 px', '148 × 148 px'])
  await expect(delta).toHaveText('高 +64.7 px')
  await button('樣式差異').press('Enter')
  const differences = dialog.getByRole('region', { name: '樣式差異', exact: true })
  await expect(
    differences.getByRole('row', { name: /^aspect-ratio/ }).getByRole('cell'),
  ).toHaveText(['16 / 9', '1 / 1'])
  await expect(differences.getByRole('row', { name: /^object-fit/ })).toHaveCount(0)
  await button('關閉樣式差異').press('Enter')
  if (info.project.name === 'chromium') {
    const path = info.outputPath('batch-crop-preview.png')
    await dialog.screenshot({ path, animations: 'disabled' })
    await info.attach('batch-crop-preview', { path, contentType: 'image/png' })
  }
  await button('套用前').press('Enter')
  await expect(second).toHaveCSS('aspect-ratio', '16 / 9')
  await button('返回裁切設定').press('Enter')
  await expect(ratio).toHaveValue('1 / 1')
  await expect(scope).toHaveValue('all')
  await button('預覽裁切').press('Enter')
  await expect(previewDevice).toHaveValue('tablet')
  await expect(widthControl).toHaveAccessibleName('預覽寬度 (481 px)')
  await expect(button('套用前')).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.locator('.sigil-style-preview-location')).toContainText('2 / 2')
  await expect(second).toHaveCSS('aspect-ratio', '16 / 9')
  await button('套用裁切').press('Enter')
  await expect(dialog).toBeHidden()
  await expect(actions).toBeFocused()
  await expect(group.getByRole('status')).toHaveText('已更新 2 張圖片的裁切')
  await expect(wide).toHaveCSS('aspect-ratio', '1 / 1')
  await expect(wide).toHaveCSS('object-position', '20% 75%')
  await expect(detail).toHaveCSS('aspect-ratio', '1 / 1')
  await expect(detail).toHaveJSProperty('naturalHeight', 600)
  await expect(node(page, 'unselected-print')).toHaveCSS('aspect-ratio', '4 / 3')
  await button('桌面').press('Enter')
  await expect(wide).toHaveCSS('aspect-ratio', '1 / 1')
  await button('復原').press('Enter')
  await expect(wide).toHaveCSS('aspect-ratio', '16 / 9')
  await expect(detail).toHaveCSS('aspect-ratio', '16 / 9')
  await expect(button('復原')).toBeDisabled()
  await button('手機').press('Enter')
  await expect(wide).toHaveCSS('aspect-ratio', '4 / 3')
  await expect(detail).toHaveCSS('aspect-ratio', '4 / 3')
  expect(errors).toEqual([])
})

test('批次套用手機文字排版，略過相同樣式並單步復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const title = (id: string, content: string, style: Record<string, string>, locked = false) => ({
    id,
    type: 'text',
    tagName: 'h2',
    content,
    style,
    ...(locked && { locked }),
  })
  const doc: SigilDoc = {
    version: 1,
    root: {
      id: 'program',
      type: 'section',
      children: [
        { ...title('title', '版畫工作室開放日', {}, true), tagName: 'h1' },
        {
          ...title('opening', '開幕場次', {
            font: 'italic 500 24px/1.5 Georgia, serif',
            color: '#253c75',
          }),
          responsiveStyles: { tablet: { 'line-height': '1.75' } },
        },
        title('talk', '講座場次', { 'font-size': '18px', 'line-height': '1.5' }),
        title('workshop', '工作坊場次', {
          'font-size': '2rem',
          'font-weight': '600',
          'line-height': '1.25',
          'letter-spacing': '-0.015em',
        }),
        title('closing', '閉幕場次', { 'font-size': '22px' }, true),
        title('outside', '會後場次', { 'font-size': '20px' }),
      ],
    },
  }
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const errors = await prepareDemo(page)
  await page.goto('/')
  await page.evaluate((value) => localStorage.setItem('sigil-demo', JSON.stringify(value)), doc)
  await button('讀 localStorage').click()
  await expect(node(page, 'title')).toHaveText('版畫工作室開放日')
  const opening = node(page, 'opening')
  const talk = node(page, 'talk')
  await expect(opening).toHaveCSS('font-size', '24px')
  await button('手機').press('Enter')
  await page.getByRole('treeitem', { name: '開幕場次', exact: true }).press('Enter')
  await button('搜尋指令').press('Enter')
  const query = page.getByRole('dialog', { name: '指令面板' }).getByRole('combobox')
  await query.fill('選取同類圖層')
  await query.press('Enter')
  const group = page.getByRole('group', { name: '畫布多選' })
  const actions = group.getByRole('button', { name: '圖層動作', exact: true })
  await expect(actions).toBeFocused()
  await expect(group.getByRole('status')).toHaveText('已選 3 個元件')
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: '批次套用文字排版', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '批次套用文字排版' })
  const preset = dialog.getByRole('combobox', { name: '文字排版預設', exact: true })
  await expect(preset).toBeFocused()
  await expect(dialog.getByText('手機 · 已選 3 個圖層', { exact: true })).toBeVisible()
  await preset.selectOption('heading')
  await expect(dialog.getByRole('status')).toHaveText('將更新 2 個圖層')
  await expect(opening).toHaveCSS('font-size', '24px')
  await expect(talk).toHaveCSS('font-size', '18px')
  await expect(button('復原')).toBeDisabled()
  await screenshot(page, info, 'batch-typography-mobile')
  await dialog.getByRole('button', { name: '套用排版', exact: true }).press('Enter')
  await expect(dialog).toBeHidden()
  await expect(actions).toBeFocused()
  await expect(group.getByRole('status')).toHaveText('已更新 2 個圖層的文字排版')
  await expect(opening).toHaveCSS('font-size', '32px')
  await expect(opening).toHaveCSS('font-style', 'italic')
  await expect(opening).toHaveCSS('font-family', /Georgia/)
  await expect(talk).toHaveCSS('font-size', '32px')
  await expect(node(page, 'closing')).toHaveCSS('font-size', '22px')
  await expect(node(page, 'outside')).toHaveCSS('font-size', '20px')
  expect(
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilApp }).__sigil
      return engine
        .getTree()
        .children?.filter((layer) => layer.responsiveStyles?.mobile)
        .map(({ id }) => id)
    }),
  ).toEqual(['opening', 'talk'])
  await button('復原').press('Enter')
  await expect(opening).toHaveCSS('font-size', '24px')
  await expect(talk).toHaveCSS('font-size', '18px')
  await expect(button('復原')).toBeDisabled()
  await button('重做').press('Enter')
  await expect(opening).toHaveCSS('font-size', '32px')
  await button('桌面').press('Enter')
  await expect(opening).toHaveCSS('font-size', '24px')
  await expect(talk).toHaveCSS('font-size', '18px')

  await button('復原').press('Enter')
  await button('手機').press('Enter')
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: '批次套用文字排版', exact: true }).press('Enter')
  await preset.selectOption('custom')
  await dialog.getByRole('textbox', { name: '行高', exact: true }).fill('1.25')
  await expect(dialog.getByRole('status')).toHaveText('將更新 2 個圖層')
  await dialog.getByText('查看所選圖層', { exact: true }).press('Enter')
  await expect(dialog.getByRole('listitem').filter({ hasText: '開幕場次' })).toContainText('將更新')
  await expect(dialog.getByRole('listitem').filter({ hasText: '工作坊場次' })).toContainText(
    '已符合',
  )
  await screenshot(page, info, 'batch-typography-custom')
  await dialog.getByRole('button', { name: '套用排版', exact: true }).press('Enter')
  await expect(opening).toHaveCSS('line-height', '30px')
  await expect(opening).toHaveCSS('font-size', '24px')
  await expect(opening).toHaveCSS('font-style', 'italic')
  await expect(talk).toHaveCSS('font-size', '18px')
  const mobileStyles = () =>
    page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilApp }).__sigil
      return engine
        .getTree()
        .children?.filter((layer) => layer.responsiveStyles?.mobile)
        .map(({ id, responsiveStyles }) => [id, responsiveStyles?.mobile])
    })
  expect(await mobileStyles()).toEqual([
    ['opening', { 'line-height': '1.25' }],
    ['talk', { 'line-height': '1.25' }],
  ])
  const shorthand = { font: 'italic 600 2rem/1.1 Georgia, serif', 'line-height': '1.1' }
  await page.evaluate((style) => {
    const { engine } = (window as unknown as { __sigil: SigilApp }).__sigil
    engine.update('workshop', { responsiveStyles: { mobile: style } })
  }, shorthand)
  const beforeInheritance = await mobileStyles()
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: '批次套用文字排版', exact: true }).press('Enter')
  await preset.selectOption('inherit')
  await dialog.getByRole('checkbox', { name: '行高', exact: true }).press('Space')
  await expect(dialog.getByRole('status')).toHaveText('將更新 2 個圖層')
  await dialog.getByText('查看所選圖層', { exact: true }).press('Enter')
  await expect(dialog.getByRole('listitem').filter({ hasText: '工作坊場次' })).toContainText(
    '保留 行高（簡寫）',
  )
  await expect(opening).toHaveCSS('line-height', '30px')
  await screenshot(page, info, 'batch-typography-inherit')
  await dialog.getByRole('button', { name: '預覽排版', exact: true }).press('Enter')
  await expect
    .poll(() => typographyPreview(dialog, 'line-height'))
    .toEqual({ id: 'opening', value: '42px' })
  const deviceReview = dialog.getByRole('combobox', { name: '預覽裝置' })
  await deviceReview.selectOption('desktop')
  await expect(dialog.getByText('套用後會儲存手機樣式。')).toBeVisible()
  await expect
    .poll(() => typographyPreview(dialog, 'line-height'))
    .toEqual({ id: 'opening', value: '36px' })
  await deviceReview.selectOption('tablet')
  await expect
    .poll(() => typographyPreview(dialog, 'line-height'))
    .toEqual({ id: 'opening', value: '42px' })
  await deviceReview.selectOption('mobile')
  await expect(opening).toHaveCSS('line-height', '30px')
  await dialog.getByRole('button', { name: '套用前', exact: true }).press('Enter')
  await setBatchPreviewWidth(dialog, 480, 'zh')
  await expect
    .poll(() => typographyPreview(dialog, 'line-height'))
    .toEqual({ id: 'opening', value: '30px' })
  await setBatchPreviewWidth(dialog, 481, 'zh')
  await expect(deviceReview).toHaveValue('tablet')
  await expect
    .poll(() => typographyPreview(dialog, 'line-height'))
    .toEqual({ id: 'opening', value: '42px' })
  await deviceReview.selectOption('mobile')
  await expect(dialog.getByRole('button', { name: '預覽寬度 (480 px)', exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: '套用後', exact: true }).press('Enter')
  await dialog.getByRole('button', { name: '下一個元件', exact: true }).press('Enter')
  await expect
    .poll(() => typographyPreview(dialog, 'line-height'))
    .toEqual({ id: 'talk', value: '27px' })
  await dialog.getByRole('button', { name: '套用前', exact: true }).press('Enter')
  await dialog.getByRole('button', { name: '返回排版設定', exact: true }).press('Enter')
  await dialog.getByRole('button', { name: '預覽排版', exact: true }).press('Enter')
  await expect(dialog.getByRole('button', { name: '套用前', exact: true })).toBeFocused()
  await expect(dialog.getByRole('button', { name: '預覽寬度 (480 px)', exact: true })).toBeVisible()
  await expect.poll(async () => (await typographyPreview(dialog, 'line-height'))?.id).toBe('talk')
  await dialog.getByRole('button', { name: '套用後', exact: true }).press('Enter')
  await dialog.getByRole('button', { name: '同時對照', exact: true }).press('Enter')
  const originalTalk = dialog
    .frameLocator('iframe[title="套用前"]')
    .locator('[data-sigil-id="talk"]')
  const updatedTalk = dialog
    .frameLocator('iframe[title="套用後"]')
    .locator('[data-sigil-id="talk"]')
  await expect(originalTalk).toHaveCSS('line-height', '22.5px')
  await expect(updatedTalk).toHaveCSS('line-height', '27px')
  const styleDifferences = dialog.getByRole('button', { name: '樣式差異', exact: true })
  await styleDifferences.press('Enter')
  const differencePanel = dialog.getByRole('region', { name: '樣式差異', exact: true })
  const lineHeight = differencePanel.getByRole('row', { name: /^line-height/ })
  await expect(lineHeight.getByRole('cell')).toHaveText(['22.5px', '27px'])
  await deviceReview.selectOption('desktop')
  await expect(differencePanel.getByRole('status')).toHaveText('這個寬度下的樣式值相同。')
  await expect(lineHeight).toHaveCount(0)
  await deviceReview.selectOption('mobile')
  await expect(lineHeight.getByRole('cell')).toHaveText(['22.5px', '27px'])
  await button('上一個元件').press('Enter')
  await expect(lineHeight.getByRole('cell')).toHaveText(['30px', '42px'])
  await button('下一個元件').press('Enter')
  await expect(lineHeight.getByRole('cell')).toHaveText(['22.5px', '27px'])
  await dialog.getByRole('region', { name: '套用後', exact: true }).press('Escape')
  await expect(differencePanel).toBeHidden()
  await expect(styleDifferences).toBeFocused()
  await expect(dialog.locator('iframe')).toHaveCount(2)
  await screenshot(page, info, 'batch-typography-preview')
  expect(await mobileStyles()).toEqual(beforeInheritance)
  await dialog.getByRole('button', { name: '套用排版', exact: true }).press('Enter')
  await expect(opening).toHaveCSS('line-height', '42px')
  await expect(talk).toHaveCSS('line-height', '27px')
  expect(await mobileStyles()).toEqual([['workshop', shorthand]])
  await button('復原').press('Enter')
  await expect(opening).toHaveCSS('line-height', '30px')
  expect(await mobileStyles()).toEqual(beforeInheritance)
  await button('重做').press('Enter')
  await expect(opening).toHaveCSS('line-height', '42px')
  await button('桌面').press('Enter')
  await expect(opening).toHaveCSS('line-height', '36px')
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: '批次套用文字排版', exact: true }).press('Enter')
  await expect(preset.getByRole('option', { name: '使用繼承', exact: true })).toHaveCount(0)
  await preset.press('Escape')

  await button('平板').press('Enter')
  await expect(opening).toHaveCSS('line-height', '42px')
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: '批次套用文字排版', exact: true }).press('Enter')
  await preset.selectOption('inherit')
  await dialog.getByRole('checkbox', { name: '行高', exact: true }).press('Space')
  await expect(dialog.getByRole('status')).toHaveText('將更新 1 個圖層')
  await dialog.getByRole('button', { name: '套用排版', exact: true }).press('Enter')
  await expect(opening).toHaveCSS('line-height', '36px')
  await button('手機').press('Enter')
  await expect(opening).toHaveCSS('line-height', '36px')
  expect(errors).toEqual([])
})

test('從大綱選取整節內容，搬到另一個容器並一次復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const doc: SigilDoc = {
    ...draft,
    root: {
      ...draft.root,
      children: [
        { id: 'title', type: 'text', tagName: 'h1', content: '版畫工作室開放日' },
        { id: 'morning', type: 'text', tagName: 'h2', content: '上午工作坊' },
        { id: 'intro', type: 'text', tagName: 'p', content: '帶上圍裙和畫具。' },
        {
          id: 'check-in',
          type: 'text',
          tagName: 'h3',
          content: '報到須知',
          attributes: { id: 'check-in-info' },
        },
        {
          id: 'link',
          type: 'text',
          tagName: 'a',
          content: '查看報到',
          attributes: { href: '#check-in-info' },
        },
        { id: 'afternoon', type: 'text', tagName: 'h2', content: '下午工作坊' },
        { id: 'afternoon-info', type: 'text', tagName: 'p', content: '下午兩點開放。' },
        { id: 'destination', type: 'section', tagName: 'section', name: '會後資料' },
      ],
    },
  }
  const errors = await openActivity(page, doc)
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('標題大綱').click()
  await button('H2 上午工作坊').press('Enter')
  await expect(node(page, 'morning')).toHaveAttribute('data-sigil-selected', '1')
  await button('搜尋指令').press('Enter')
  const query = page.getByRole('dialog', { name: '指令面板' }).getByRole('combobox')
  await query.fill('選取目前章節內容')
  await query.press('Enter')
  const group = page.getByRole('group', { name: '畫布多選' })
  const actions = group.getByRole('button', { name: '圖層動作' })
  await expect(actions).toBeFocused()
  await expect(group.getByRole('status')).toHaveText('已選 4 個元件')
  await expect(frame.locator('[data-sigil-batch-selected]')).toHaveText([
    '帶上圍裙和畫具。',
    '報到須知',
    '查看報到',
  ])
  await expect(button('復原')).toBeDisabled()
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: '移動所選', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '移動元件' })
  await dialog.getByRole('searchbox', { name: '搜尋目的地' }).fill('會後資料')
  await expect(dialog.getByRole('combobox', { name: '目的地', exact: true })).toHaveValue(
    'destination',
  )
  await screenshot(page, info, 'move-section-studio')
  await dialog.getByRole('button', { name: '移動', exact: true }).press('Enter')
  await expect(dialog).toBeHidden()

  const moved = node(page, 'destination').locator(':scope > [data-sigil-id]')
  await expect(moved).toHaveText(['上午工作坊', '帶上圍裙和畫具。', '報到須知', '查看報到'])
  await expect(node(page, 'afternoon').locator('+ [data-sigil-id]')).toHaveText('下午兩點開放。')
  await expect(node(page, 'link')).toHaveAttribute('href', '#check-in-info')
  await button('復原').press('Enter')
  await expect(moved).toHaveCount(0)
  await expect(node(page, 'title').locator('+ [data-sigil-id]')).toHaveText('上午工作坊')
  await expect(node(page, 'link').locator('+ [data-sigil-id]')).toHaveText('下午工作坊')
  await expect(button('復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320px 章節多選', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('從段落觸控選取目前章節，保護鎖定範圍並建立完整副本', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'workshop',
            type: 'text',
            tagName: 'h2',
            content: 'Morning workshop',
            attributes: { id: 'morning-workshop' },
          },
          { id: 'intro', type: 'text', tagName: 'p', content: 'Workshop instructions' },
          {
            id: 'link',
            type: 'text',
            tagName: 'a',
            content: 'Review workshop',
            attributes: { href: '#morning-workshop' },
            locked: true,
          },
          { id: 'afternoon', type: 'text', tagName: 'h2', content: 'Afternoon workshop' },
        ],
      })
    })
    const intro = node(page, 'intro')
    await intro.scrollIntoViewIfNeeded()
    const box = (await intro.boundingBox())!
    await page.touchscreen.tap(box.x + 14, box.y + box.height / 2)
    await expect(intro).toHaveAttribute('data-sigil-selected', '1')
    const group = page.getByRole('group', { name: 'Canvas selection' })
    expect(
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(
          'select-section-content',
        ),
      ),
    ).toBe(false)
    await expect(group).toBeHidden()
    await expect(intro).toHaveAttribute('data-sigil-selected', '1')

    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('link', {
        locked: false,
      }),
    )
    await page.getByRole('button', { name: 'Search commands', exact: true }).tap()
    const palette = page.getByRole('dialog', { name: 'Command palette' })
    await palette.getByRole('combobox').fill('Select current section content')
    await palette.getByRole('option', { name: 'Select current section content', exact: true }).tap()
    const actions = group.getByRole('button', { name: 'Layer actions', exact: true })
    await expect(actions).toBeFocused()
    await expect(group.getByRole('status')).toHaveText('3 layers selected')
    await expect(node(page, 'workshop')).toHaveAttribute('data-sigil-selected', '1')
    await expect(node(page, 'intro')).toHaveAttribute('data-sigil-batch-selected', '1')
    await expect(node(page, 'link')).toHaveAttribute('data-sigil-batch-selected', '1')
    await expect(node(page, 'afternoon')).not.toHaveAttribute('data-sigil-batch-selected', '1')
    await screenshot(page, info, 'select-section-sdk')
    await actions.tap()
    await page.getByRole('menuitem', { name: 'Duplicate selected layers', exact: true }).tap()
    const frame = page.frameLocator('.sigil-canvas-iframe')
    const copy = frame.locator('#morning-workshop-copy')
    await expect(copy).toHaveText('Morning workshop')
    await expect(copy.locator('+ p')).toHaveText('Workshop instructions')
    await expect(copy.locator('+ p + a')).toHaveAttribute('href', '#morning-workshop-copy')
    await expect(node(page, 'link')).toHaveAttribute('href', '#morning-workshop')
    expect(
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      ),
    ).toBe(true)
    await expect(copy).toHaveCount(0)
    await expect(node(page, 'link').locator('+ [data-sigil-id]')).toHaveText('Afternoon workshop')
    expect(errors).toEqual([])
  })
})

test('從畫布指定同名卡片，檢查容器的搜尋、篩選與方向鍵預覽，再切回全頁比較', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openActivity(page)
  const search = query(page)
  await search.fill('報名')
  await kind(page).selectOption('link')
  await expect.poll(() => ids(results(page))).toEqual(['link-0', 'link-1'])
  await screenshot(page, info, 'entire-page')
  const card = node(page, 'card-1')
  await pickOnCanvas(page, card, 'context', true)
  await page.getByRole('menuitem', { name: '搜尋此容器', exact: true }).click()
  await expect(search).toBeFocused()
  await expectCardNumber(page, 2)
  await expect(search).toHaveValue('報名')
  await expect(kind(page)).toHaveValue('link')
  await expect.poll(() => ids(results(page))).toEqual(['link-1'])
  await expect(kind(page).locator('option[value="all"]')).toContainText('(2)')
  await search.press('ArrowDown')
  await expect(results(page)).toBeFocused()
  await expect(frame(page).locator('[data-sigil-layer-preview]')).toHaveAttribute(
    'data-sigil-id',
    'link-1',
  )
  await expect(card).toHaveAttribute('data-sigil-selected', '1')
  await screenshot(page, info, 'desktop')
  await results(page).press('ArrowUp')
  await expect(search).toBeFocused()
  await expect(frame(page).locator('[data-sigil-layer-preview]')).toHaveCount(0)
  await button(panel(page), '搜尋整頁').click()
  await expect(search).toHaveValue('報名')
  await expect(kind(page)).toHaveValue('link')
  await expect.poll(() => ids(results(page))).toEqual(['link-0', 'link-1'])
  await button(panel(page), '搜尋此容器').click()
  await search.press('Escape')
  await expect(search).toHaveValue('')
  await expect(kind(page)).toHaveValue('all')
  await expect.poll(() => ids(results(page))).toEqual(['title-1', 'note-1', 'link-1'])
  await search.press('Escape')
  await expect(page.getByRole('tree', { name: '圖層', exact: true })).toBeVisible()
  await expect(button(panel(page), '搜尋整頁')).toBeHidden()
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320px 觸控', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true })
  test('從卡片內的連結開啟容器範圍，點選結果後回到原本的搜尋', async ({ page }, info) => {
    const errors = await openActivity(page)
    const link = node(page, 'link-0')
    await pickOnCanvas(page, link, 'tap')
    await expect(link).toHaveAttribute('data-sigil-selected', '1')
    await button(page, '搜尋指令').tap()
    const palette = page.getByRole('dialog', { name: '指令面板' })
    await palette.getByRole('combobox').fill('搜尋此容器')
    await palette.getByRole('option').tap()
    const search = query(page)
    await expect(search).toBeFocused()
    await expectCardNumber(page, 1)
    await expect.poll(() => ids(results(page))).toEqual(['title-0', 'note-0', 'link-0'])
    await search.fill('報名')
    await expect.poll(() => ids(results(page))).toEqual(['note-0', 'link-0'])
    const entire = button(panel(page), '搜尋整頁')
    const position = () =>
      entire.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return {
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          width: r.width,
          height: r.height,
          hit: el.contains(hit),
          covering: hit?.className,
        }
      })
    await screenshot(page, info, 'compact')
    await info.attach('compact-scope-geometry', {
      body: JSON.stringify(await position()),
      contentType: 'application/json',
    })
    expect((await position()).height).toBeGreaterThanOrEqual(44)
    await expect.poll(async () => (await position()).hit).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await panel(page).locator('[data-layer-result="note-0"]').tap()
    const drawer = page.locator('[data-compact-panel="settings"]')
    await expect(drawer.getByRole('textbox', { name: '內容', exact: true })).toHaveValue('報名須知')
    await button(drawer, '圖層').tap()
    await expect(search).toHaveValue('報名')
    await expect.poll(() => ids(results(page))).toEqual(['note-0', 'link-0'])
    await entire.tap()
    await expect.poll(() => ids(results(page))).toEqual(['note-0', 'link-0', 'note-1', 'link-1'])
    await button(drawer, '關閉面板').tap()
    await button(page, '更多工具').tap()
    await expect(button(page, '復原')).toBeDisabled()
    expect(errors).toEqual([])
  })
})

function canvasWidth(page: Page) {
  return page
    .locator('.sigil-canvas-iframe')
    .evaluate((frame: HTMLIFrameElement) => frame.contentWindow?.innerWidth)
}

async function chooseSearchCanvasWidth(page: Page, width: number) {
  const trigger = page.locator('.sigil-viewport-width-trigger')
  if (!(await trigger.isVisible())) await button(page, '更多工具').click()
  await trigger.click()
  const chooser = page.getByRole('dialog', { name: /^(畫布寬度|Canvas width)$/ })
  const number = chooser.getByRole('spinbutton')
  await number.fill(String(width))
  await number.press('Enter')
  await expect(chooser).toBeHidden()
  await expect.poll(() => canvasWidth(page)).toBe(width)
}

test('英文嵌入版可從相片縮小搜尋範圍，接著用鍵盤選取結果', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?image-width&sections')
  const photo = node(page, 'cover-photo')
  await pickOnCanvas(page, photo, 'click')
  const gallery = page.getByRole('tree').locator('[role=treeitem][data-layer-id="gallery"]')
  await gallery.press('Enter')
  await expect(node(page, 'gallery')).toHaveAttribute('data-sigil-selected', '1')
  const local = button(panel(page), 'Search within container')
  await expect(local).toBeEnabled()
  await local.click()
  await expect(query(page)).toBeFocused()
  await expect.poll(() => ids(results(page))).toEqual(['cover-link', 'cover-photo'])
  await kind(page).selectOption('image')
  await expect.poll(() => ids(results(page))).toEqual(['cover-photo'])
  await expect(button(panel(page), 'Search entire page')).toBeVisible()
  await screenshot(page, info, 'sdk')
  await query(page).press('ArrowDown')
  await expect(results(page)).toBeFocused()
  await results(page).press('Enter')
  await expect(photo).toHaveAttribute('data-sigil-selected', '1')
  await query(page).fill('Workshop cover')
  const saved = panel(page).locator('.sigil-layer-saved-searches')
  await saved.getByText('Saved searches', { exact: true }).press('Enter')
  await button(saved, 'Save current search').press('Enter')
  await saved.getByRole('button', { name: /^Rename search “Workshop cover/ }).press('Enter')
  await saved.getByRole('textbox', { name: 'Search name' }).fill('Cover check')
  await button(saved, 'Save name').press('Enter')
  await chooseSearchCanvasWidth(page, 420)
  const remember = saved.getByRole('checkbox', { name: 'Remember canvas size for “Cover check”' })
  await remember.press('Space')
  await expect(remember).toBeChecked()
  await expect(remember).toBeFocused()
  await chooseSearchCanvasWidth(page, 680)
  await query(page).press('Escape')
  await expect(query(page)).toHaveValue('')
  await button(page, 'Search commands').press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  const commandQuery = palette.getByRole('combobox', { name: 'Search commands' })
  await commandQuery.fill('Cover check')
  await expect(
    palette.getByRole('option', { name: 'Run saved search “Cover check”' }),
  ).toContainText('420 px')
  await commandQuery.press('Enter')
  await expect.poll(() => canvasWidth(page)).toBe(420)
  await expect(query(page)).toBeFocused()
  await expect(query(page)).toHaveValue('Workshop cover')
  await expect(kind(page)).toHaveValue('image')
  await expect.poll(() => ids(results(page))).toEqual(['cover-photo'])
  await expect(page.locator('.sigil-sdk')).toHaveClass(/sigil-theme-dark/)
  expect(errors).toEqual([])
})

for (const hidden of [false, true]) {
  test(
    '圖層面板' + (hidden ? '關閉' : '開啟') + '時，宿主移除並重用容器 ID，搜尋保留原邊界與查詢',
    async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      const errors = await prepareDemo(page)
      await page.goto('/')
      await page.evaluate((doc) => localStorage.setItem('sigil-demo', JSON.stringify(doc)), draft)
      await button(page, '讀 localStorage').click()
      await pickOnCanvas(page, node(page, 'card-1'), 'click', true)
      await button(panel(page), '搜尋此容器').click()
      const search = query(page)
      await search.fill('報名')
      await kind(page).selectOption('link')
      await expect.poll(() => ids(results(page))).toEqual(['link-1'])
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilApp }).__sigil.engine.update('card-1', {
          name: '晚間加場',
        }),
      )
      await expect(panel(page)).toContainText('晚間加場')
      await expect.poll(() => ids(results(page))).toEqual(['link-1'])
      const toggle = button(page, '頁面結構')
      if (hidden) {
        await toggle.click()
        await expect(search).toBeHidden()
      }
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilApp }).__sigil.engine.remove('card-1'),
      )
      const removed = panel(page).getByRole('status')
      if (!hidden) {
        await expect(removed).toContainText('搜尋的容器已不存在')
        await expect(results(page)).toHaveCount(0)
      }
      const replacement = draft.root.children![2]!
      await page.evaluate(
        (node) =>
          (window as unknown as { __sigil: SigilApp }).__sigil.engine.insert('program', node),
        replacement,
      )
      if (hidden) await toggle.click()
      await expect(removed).toContainText('搜尋的容器已不存在')
      await expect(results(page)).toHaveCount(0)
      await button(panel(page), '搜尋整頁').click()
      await expect(search).toHaveValue('報名')
      await expect(kind(page)).toHaveValue('link')
      await expect.poll(() => ids(results(page))).toEqual(['link-0', 'link-1'])
      await expect(button(panel(page), '搜尋整頁')).toBeHidden()
      expect(errors).toEqual([])
    },
  )
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 常用搜尋' : '鍵盤常用搜尋', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 820 }, hasTouch: touch })

    test('儲存圖層條件與同名容器，重新整理可重用且依草稿隔離', async ({ page }, info) => {
      const fixture = structuredClone(draft)
      for (const card of fixture.root.children?.slice(1) ?? []) card.children![2]!.locked = true
      const errors = await prepareDemo(page)
      await page.addInitScript((doc) => {
        localStorage.setItem('sigil-demo-activity-page-v1:副本', JSON.stringify(doc))
        if (sessionStorage.getItem('sigil-test-without-saved-search-container'))
          doc.root.children = doc.root.children?.filter(({ id }) => id !== 'card-1')
        localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
      }, fixture)
      await page.goto('/activity/')
      await expect(node(page, 'title')).toHaveText('版畫工作室開放日')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function showFilters() {
        if (!touch) return
        const filters = panel(page).getByRole('button', { name: /^篩選(?:\s|$)/ })
        if ((await filters.getAttribute('aria-expanded')) === 'false') await use(filters)
      }
      async function showLayers() {
        if (!(await query(page).isVisible()) && touch) {
          const drawer = button(page, '圖層／設定')
          if ((await drawer.getAttribute('aria-expanded')) !== 'true') await drawer.tap()
          if (!(await query(page).isVisible()))
            await button(page.locator('[data-compact-panel="settings"]'), '圖層').tap()
        } else if (!(await query(page).isVisible())) await button(page, '頁面結構').press('Enter')
        await showFilters()
      }
      await pickOnCanvas(page, node(page, 'card-1'), touch ? 'tap' : 'click', true)
      await showLayers()
      await use(button(panel(page), '搜尋此容器'))
      const search = query(page)
      const state = panel(page).getByRole('combobox', { name: '圖層狀態' })
      const saved = panel(page).locator('.sigil-layer-saved-searches')
      const toggle = saved.getByText('常用搜尋', { exact: true })
      const save = button(saved, '儲存目前搜尋')
      await search.fill('報名')
      await kind(page).selectOption('link')
      await state.selectOption('locked')
      await expect.poll(() => ids(results(page))).toEqual(['link-1'])
      await use(toggle)
      await use(save)
      const unnamed = saved.getByRole('button', { name: /^報名 · 連結 · 已鎖定/ })
      await expect(unnamed).toContainText('體驗卡 (2/2)')
      await expect(unnamed).toBeFocused()
      await expect(save).toBeDisabled()
      const rename = saved.getByRole('button', { name: /^重新命名搜尋「報名/ })
      const name = saved.getByRole('textbox', { name: '搜尋名稱', exact: true })
      const saveName = button(saved, '儲存名稱')
      await use(rename)
      await expect(name).toBeFocused()
      await name.fill('未儲存的草稿')
      await name.press('Escape')
      await expect(name).toBeHidden()
      await expect(rename).toBeFocused()
      await expect(unnamed).toBeVisible()
      await use(rename)
      await name.fill('下午場報名檢查')
      await use(saveName)
      const preset = saved.getByRole('button', { name: /^下午場報名檢查/ })
      await expect(preset).toContainText('報名 · 連結 · 已鎖定')
      await expect(preset).toContainText('體驗卡 (2/2)')
      await expect(button(saved, '重新命名搜尋「下午場報名檢查」')).toBeFocused()
      await chooseSearchCanvasWidth(page, 420)
      await showLayers()
      if (!(await preset.isVisible())) await use(toggle)
      const remember = saved.getByRole('checkbox', { name: '記住「下午場報名檢查」的畫布尺寸' })
      if (touch) await remember.locator('..').tap()
      else await remember.press('Space')
      await expect(remember).toBeChecked()
      await expect(preset).toContainText('手機 420 px')
      await screenshot(page, info, touch ? 'saved-search-320' : 'saved-search-desktop')
      await preset.press('Escape')
      await expect(toggle).toBeFocused()
      await expect(search).toHaveValue('報名')

      const palette = page.getByRole('dialog', { name: '指令面板' })
      const commandInput = palette.getByRole('combobox')
      const command = palette.getByRole('option', {
        name: '使用常用搜尋「下午場報名檢查」',
        exact: true,
      })
      async function searchCommands() {
        await use(button(page, '搜尋指令'))
        await commandInput.fill('下午場報名檢查')
      }
      await page.reload()
      await chooseSearchCanvasWidth(page, 680)
      await searchCommands()
      await expect(command).toContainText('報名 · 連結 · 已鎖定')
      await expect(command).toContainText('420 px')
      await use(button(palette, '管理固定指令'))
      await expect(command).toHaveCount(0)
      await use(button(palette, '完成固定指令'))
      await expect(command).toBeVisible()
      await screenshot(
        page,
        info,
        touch ? 'saved-search-command-320' : 'saved-search-command-desktop',
      )
      await use(touch ? command : commandInput)
      await expect.poll(() => canvasWidth(page)).toBe(420)
      await expect(search).toBeFocused()
      await expect(search).toHaveValue('報名')
      await showFilters()
      await expect(kind(page)).toHaveValue('link')
      await expect(state).toHaveValue('locked')
      await expectCardNumber(page, 2)
      await expect.poll(() => ids(results(page))).toEqual(['link-1'])

      await page.goto('/activity/?draft=' + encodeURIComponent('副本'))
      await searchCommands()
      await expect(command).toHaveCount(0)
      await use(button(palette, '關閉'))
      await showLayers()
      await use(toggle)
      await expect(saved.getByText('尚未儲存圖層搜尋。')).toBeVisible()
      await page.goto('/activity/')
      await showLayers()
      await use(toggle)
      await expect(preset).toBeEnabled()
      await expect(remember).toBeChecked()
      await chooseSearchCanvasWidth(page, 680)
      await showLayers()
      if (!(await preset.isVisible())) await use(toggle)
      if (touch) await remember.locator('..').tap()
      else await remember.press('Space')
      await expect(remember).not.toBeChecked()
      await use(preset)
      await expect.poll(() => canvasWidth(page)).toBe(680)
      await use(toggle)
      await use(button(saved, '重新命名搜尋「下午場報名檢查」'))
      await expect(name).toHaveValue('下午場報名檢查')
      await name.fill('')
      await use(saveName)
      await expect(preset).toBeHidden()
      await expect(unnamed).toBeEnabled()
      await page.evaluate(() =>
        sessionStorage.setItem('sigil-test-without-saved-search-container', '1'),
      )
      await page.reload()
      await showLayers()
      await use(toggle)
      await expect(unnamed).toBeDisabled()
      await expect(unnamed).toContainText('原搜尋容器已移除')
      await use(saved.getByRole('button', { name: /^移除搜尋「報名/ }))
      await expect(saved.getByText('尚未儲存圖層搜尋。')).toBeVisible()
      expect(errors).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 鎖定來源' : '鍵盤鎖定來源', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 820 }, hasTouch: touch })

    test('受上層鎖定的圖層可定位到最外層來源並接續檢查', async ({ page }, info) => {
      const fixture = structuredClone(draft)
      fixture.root.children![1]!.children![2]!.locked = true
      const outer = fixture.root.children![2]!
      outer.name = '下午場編排'
      outer.locked = true
      const link = outer.children!.pop()!
      outer.children!.push({
        id: 'signup-lock',
        type: 'section',
        name: '報名區段',
        locked: true,
        children: [link],
      })
      const errors = await openActivity(page, fixture)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      if (touch) {
        await use(button(page, '圖層／設定'))
        await use(button(panel(page), '篩選'))
      }
      const search = query(page)
      const state = panel(page).getByRole('combobox', { name: '圖層狀態' })
      const source = (name: string) => button(panel(page), `前往「報名」的鎖定來源「${name}」`)
      const row = (id: string) =>
        page.getByRole('tree').locator(`[role="treeitem"][data-layer-id="${id}"]`)
      const back = button(page, '返回搜尋結果')
      await kind(page).selectOption('link')
      await state.selectOption('ancestorLocked')
      await search.fill('下午場編排')
      await expect.poll(() => ids(results(page))).toEqual(['link-1'])
      await expect(results(page)).toContainText('由「下午場編排」鎖定')
      await expect(source('下午場編排')).toBeVisible()
      await screenshot(page, info, touch ? 'lock-source-320' : 'lock-source-desktop')
      await use(source('下午場編排'))
      await expect(row('card-1')).toBeFocused()
      await expect(row('card-1')).toHaveAttribute('aria-selected', 'true')
      const unlockOuter = row('card-1').getByRole('button', { name: '解鎖', exact: true }).first()
      await expect(unlockOuter).toBeEnabled()
      await use(unlockOuter)
      await use(back)
      await expect(search).toHaveValue('下午場編排')
      await expect(state).toHaveValue('ancestorLocked')
      await expect(results(page)).toHaveCount(0)

      await search.fill('')
      await expect.poll(() => ids(results(page))).toEqual(['link-1'])
      await expect(results(page)).toContainText('由「報名區段」鎖定')
      await use(source('報名區段'))
      await expect(row('signup-lock')).toBeFocused()
      await use(back)
      await use(button(panel(page), '搜尋此容器'))
      await expect(source('報名區段')).toBeVisible()
      await use(source('報名區段'))
      const unlockInner = row('signup-lock')
        .getByRole('button', { name: '解鎖', exact: true })
        .first()
      await use(unlockInner)
      await use(back)
      await expect(results(page)).toHaveCount(0)
      await use(button(panel(page), '搜尋整頁'))
      await state.selectOption('locked')
      await expect.poll(() => ids(results(page))).toEqual(['link-0'])
      expect(errors).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 隱藏來源' : '鍵盤隱藏來源', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 820 }, hasTouch: touch })

    test('受上層隱藏的圖層會隨裝置更新並可跳到來源', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'desktop-wrapper',
              type: 'section',
              name: 'Desktop wrapper',
              style: { display: 'none' },
              responsiveStyles: { tablet: { display: 'block' }, mobile: { display: 'block' } },
              children: [
                {
                  id: 'desktop-css-child',
                  type: 'text',
                  tagName: 'a',
                  content: 'Desktop link',
                  attributes: { href: '#desktop' },
                },
              ],
            },
            {
              id: 'mobile-wrapper',
              type: 'section',
              name: 'Mobile wrapper',
              hiddenOn: ['mobile'],
              children: [
                {
                  id: 'tablet-wrapper',
                  type: 'section',
                  name: 'Tablet wrapper',
                  responsiveStyles: { tablet: { visibility: 'hidden' } },
                  children: [
                    {
                      id: 'tablet-child',
                      type: 'text',
                      tagName: 'a',
                      content: 'Registration link',
                      attributes: { href: '#registration' },
                    },
                    {
                      id: 'tablet-visible-child',
                      type: 'text',
                      tagName: 'a',
                      content: 'Always visible on tablet',
                      attributes: { href: '#tablet' },
                      responsiveStyles: { tablet: { visibility: 'visible' } },
                    },
                  ],
                },
              ],
            },
            {
              id: 'direct-hidden',
              type: 'text',
              tagName: 'a',
              content: 'Directly hidden',
              attributes: { href: '#direct' },
              hiddenOn: ['mobile'],
            },
          ],
        })
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const state = panel(page).getByRole('combobox', { name: 'Layer state' })
      if (touch) await use(button(panel(page), 'Filters'))
      await kind(page).selectOption('link')
      await state.selectOption('ancestorHidden')
      await expect.poll(() => ids(results(page))).toEqual(['desktop-css-child'])
      await expect(results(page)).toContainText('Hidden on Desktop by “Desktop wrapper”')

      await use(button(page, 'Tablet'))
      await expect.poll(() => ids(results(page))).toEqual(['tablet-child'])
      await expect(results(page)).toContainText('Hidden on Tablet by “Tablet wrapper”')
      await use(button(page, 'Mobile'))
      await expect.poll(() => ids(results(page))).toEqual(['tablet-child', 'tablet-visible-child'])
      const mobileSource = button(
        panel(page),
        'Go to “Mobile wrapper”, the visibility source for “Registration link”',
      )
      await expect(mobileSource).toBeVisible()
      await screenshot(page, info, touch ? 'visibility-source-320' : 'visibility-source-desktop')
      await use(mobileSource)
      await expect(
        page.getByRole('treeitem', { name: 'Mobile wrapper', exact: true }),
      ).toBeFocused()
      await use(button(page, 'Back to search results'))
      await expect(state).toHaveValue('ancestorHidden')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('mobile-wrapper', { hiddenOn: [] })
      })
      await expect.poll(() => ids(results(page))).toEqual(['tablet-child'])
      await expect(results(page)).toContainText('Hidden on Mobile by “Tablet wrapper”')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('tablet-wrapper', { responsiveStyles: { tablet: { visibility: 'visible' } } })
      })
      await expect(results(page)).toHaveCount(0)
      await state.selectOption('device')
      await expect.poll(() => ids(results(page))).toEqual(['direct-hidden'])
      expect(errors).toEqual([])
    })
  })
}

test('宿主開啟另一份含相同卡片 ID 的文件，回到新文件的圖層樹', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const load = async (doc: SigilDoc) => {
    await page.evaluate((value) => localStorage.setItem('sigil-demo', JSON.stringify(value)), doc)
    await button(page, '讀 localStorage').click()
  }
  await load(draft)
  await pickOnCanvas(page, node(page, 'card-1'), 'click', true)
  await button(panel(page), '搜尋此容器').click()
  await query(page).fill('報名')
  await expect.poll(() => ids(results(page))).toEqual(['note-1', 'link-1'])
  const next = structuredClone(draft)
  next.root.id = 'autumn'
  next.root.name = '秋季版畫工作室'
  await load(next)
  await expect(node(page, 'autumn')).toBeAttached()
  await expect(page.getByRole('treeitem', { name: '秋季版畫工作室', exact: true })).toBeVisible()
  await expect(button(panel(page), '搜尋整頁')).toBeHidden()
  await query(page).fill('報名')
  await kind(page).selectOption('link')
  await expect.poll(() => ids(results(page))).toEqual(['link-0', 'link-1'])
  expect(errors).toEqual([])
})

test.describe('320px 英文嵌入', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('從畫布工具列進入指定範圍後，搜尋欄會出現在實際可點位置', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?image-width')
    const photo = node(page, 'cover-photo')
    await pickOnCanvas(page, photo, 'tap')
    const toolbar = page.getByRole('toolbar', { name: 'Component actions' })
    const within = button(toolbar, 'Search within container')
    if (!(await within.isVisible())) await button(toolbar, 'More component actions').tap()
    await within.tap()
    const search = query(page)
    await expect(search).toBeFocused()
    const point = () =>
      search.evaluate((el) => {
        const rect = el.getBoundingClientRect()
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
        return {
          top: rect.top,
          bottom: rect.bottom,
          x: rect.x,
          width: rect.width,
          viewportHeight: innerHeight,
          hit: el.contains(hit),
        }
      })
    await info.attach('embedded-search-geometry', {
      body: JSON.stringify(await point()),
      contentType: 'application/json',
    })
    await screenshot(page, info, 'sdk-compact')
    await expect.poll(async () => (await point()).hit).toBe(true)
    await expect(search).toBeInViewport({ ratio: 1 })
    await expect.poll(() => ids(results(page))).toEqual(['cover-photo'])
    await search.fill('Workshop cover')
    await expect(results(page)).toHaveCount(1)
    expect(errors).toEqual([])
  })
})
