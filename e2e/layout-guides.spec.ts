import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

test('switching layout tools preserves drafts until the user applies or discards them', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const container = frame.locator('[data-sigil-id="agenda"]')
  await expect(container).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', { style: { display: 'flex', 'flex-direction': 'row', gap: '12px' } })
    engine.select('agenda')
  })
  const trigger = page
    .getByRole('toolbar', { name: 'Component actions', exact: true })
    .getByRole('button', { name: 'Adjust flex layout', exact: true })
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const flex = panel.getByRole('form', { name: 'Adjust flex layout', exact: true })
  const gaps = panel.getByRole('form', { name: 'Adjust gaps', exact: true })
  const toGaps = panel.getByRole('button', { name: 'Adjust gaps', exact: true })
  const toFlex = panel.getByRole('button', { name: 'Adjust flex layout', exact: true })
  const prompt = panel.getByRole('group', { name: 'Switch layout tool', exact: true })
  const keep = prompt.getByRole('button', { name: 'Keep editing', exact: true })
  const apply = prompt.getByRole('button', { name: 'Apply and switch', exact: true })
  const discard = prompt.getByRole('button', { name: 'Discard and switch', exact: true })
  const direction = flex.getByRole('combobox', { name: 'Direction', exact: true })
  const row = gaps.getByRole('textbox', { name: 'Row gap', exact: true })
  const column = gaps.getByRole('textbox', { name: 'Column gap', exact: true })
  const saved = () =>
    page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      return engine.getTree().style
    })
  await trigger.press('Enter')
  await toGaps.press('Enter')
  await expect(row).toBeFocused()
  await toFlex.press('Enter')
  await expect(direction).toBeFocused()
  await direction.selectOption('column')
  await toGaps.press('Enter')
  await expect(keep).toBeFocused()
  await expect(flex).toBeHidden()
  await expect(container).toHaveCSS('flex-direction', 'column')
  expect((await saved())?.['flex-direction']).toBe('row')
  await keep.press('Escape')
  await expect(toGaps).toBeFocused()
  await expect(direction).toHaveValue('column')
  await toGaps.press('Enter')
  await apply.press('Enter')
  await expect(row).toBeFocused()
  expect((await saved())?.['flex-direction']).toBe('column')

  await gaps.getByRole('button', { name: '24 px', exact: true }).press('Enter')
  await expect(container).toHaveCSS('column-gap', '24px')
  await column.fill('-3px')
  await expect(container).toHaveCSS('row-gap', '24px')
  await toFlex.press('Enter')
  await expect(apply).toBeHidden()
  await expect(prompt).toContainText('These settings cannot be applied.')
  await discard.press('Enter')
  await expect(direction).toHaveValue('column')
  await expect(container).toHaveCSS('row-gap', '12px')
  await toGaps.press('Enter')
  await row.fill('28px')
  await toFlex.press('Enter')
  await frame.locator('head').evaluate((head) => {
    const style = head.ownerDocument.createElement('style')
    style.textContent = '[data-sigil-id="agenda"] { row-gap: 36px !important; }'
    head.append(style)
  })
  await apply.press('Enter')
  await expect(prompt).toBeHidden()
  await expect(gaps.getByRole('alert')).toHaveText(
    'A higher-priority CSS declaration controls this gap.',
  )
  await expect(row).toHaveValue('28px')
  await expect(container).toHaveCSS('row-gap', '36px')
  expect((await saved())?.['row-gap']).toBeUndefined()
  await row.press('Escape')
  await expect(panel).toBeHidden()
  await expect(trigger).toBeFocused()

  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(container).toHaveCSS('flex-direction', 'row')
  expect(errors).toEqual([])
})

test('container shortcuts match the selected layout and discard the previous preview when it changes', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const container = frame.locator('[data-sigil-id="agenda"]')
  await expect(container).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', { style: { display: 'flex', 'flex-direction': 'row' } })
    engine.select('session-0')
  })
  const toolbar = page.getByRole('toolbar', { name: 'Component actions', exact: true })
  const flex = toolbar.getByRole('button', { name: 'Adjust flex layout', exact: true })
  const grid = toolbar.getByRole('button', { name: 'Adjust grid columns', exact: true })
  await expect(flex).toBeHidden()
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('agenda'),
  )
  await expect(flex).toBeVisible()
  await expect(grid).toBeHidden()
  const search = page.getByRole('button', { name: 'Search commands', exact: true })
  await search.press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  const query = palette.getByRole('combobox')
  await query.fill('Adjust flex layout')
  await expect(
    palette.getByRole('option', { name: 'Adjust flex layout', exact: true }),
  ).toBeVisible()
  await query.press('Enter')
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const flexForm = panel.getByRole('form', { name: 'Adjust flex layout', exact: true })
  await flexForm.getByRole('combobox', { name: 'Direction', exact: true }).selectOption('column')
  await expect(container).toHaveCSS('flex-direction', 'column')
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('agenda', {
      style: { display: 'grid' },
    }),
  )
  await expect(panel).toBeHidden()
  await expect(flex).toBeHidden()
  await expect(grid).toBeVisible()
  await expect(container).toHaveCSS('flex-direction', 'row')

  expect(
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('adjust-grid-columns'),
    ),
  ).toBe(true)
  const gridForm = panel.getByRole('form', { name: 'Adjust grid columns', exact: true })
  await gridForm.getByRole('button', { name: '2 columns', exact: true }).press('Enter')
  await gridForm.getByRole('button', { name: 'Apply columns', exact: true }).press('Enter')
  await expect(panel).toBeHidden()
  const style = await page.evaluate(
    () => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree().style,
  )
  expect(style?.['flex-direction']).toBe('row')
  expect(style?.['grid-template-columns']).toBe('repeat(2, minmax(0, 1fr))')

  await page.getByRole('treeitem', { name: 'Page', exact: true }).press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Adjust grid columns', exact: true }).press('Enter')
  await expect(gridForm).toBeVisible()
  await gridForm.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  await expect(panel).toBeHidden()
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('agenda', {
      locked: true,
    }),
  )
  await expect(grid).toBeHidden()
  expect(
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('adjust-grid-columns'),
    ),
  ).toBe(false)
  expect(errors).toEqual([])
})

test('the SDK edits flex layout beside protected styles and preserves flex-flow', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  await expect(frame.getByText('Evening session', { exact: true })).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', { style: { display: 'flex', 'flex-flow': 'row wrap' } })
    engine.select('session-0')
  })
  await frame.locator('head').evaluate((head) => {
    const style = head.ownerDocument.createElement('style')
    style.id = 'host-flex-direction'
    style.textContent = '[data-sigil-id="agenda"] { flex-direction: row !important; }'
    head.append(style)
  })
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
  await query.fill('Layout guides')
  await query.press('Enter')
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const open = panel.getByRole('button', { name: 'Adjust flex layout', exact: true })
  const form = panel.getByRole('form', { name: 'Adjust flex layout', exact: true })
  const direction = form.getByRole('combobox', { name: 'Direction', exact: true })
  const wrap = form.getByRole('combobox', { name: 'Wrapping', exact: true })
  const cross = form.getByRole('combobox', { name: 'Cross axis alignment', exact: true })
  const apply = form.getByRole('button', { name: 'Apply layout', exact: true })
  const flex = frame.locator('[data-sigil-id="agenda"]')
  await open.press('Enter')
  await expect(direction).toBeDisabled()
  await expect(form.getByText('Controlled by page styles')).toBeVisible()
  await expect(wrap).toBeFocused()
  await cross.selectOption('flex-end')
  await expect(flex).toHaveCSS('align-items', 'flex-end')
  await apply.press('Enter')
  await expect(form).toBeHidden()
  await expect(flex).toHaveCSS('flex-direction', 'row')
  await expect(flex).toHaveCSS('align-items', 'flex-end')
  await frame.locator('#host-flex-direction').evaluate((element) => element.remove())

  await open.press('Enter')
  await expect(direction).toBeFocused()
  await direction.selectOption('column')
  await wrap.selectOption('nowrap')
  await expect(flex).toHaveCSS('flex-direction', 'column')
  await expect(flex).toHaveCSS('flex-wrap', 'nowrap')
  await apply.press('Enter')
  await expect(form).toBeHidden()
  await expect(flex).toHaveCSS('flex-direction', 'column')
  await expect(flex).toHaveCSS('flex-wrap', 'nowrap')
  const style = await page.evaluate(
    () => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree().style,
  )
  expect(style?.['flex-flow']).toBe('row wrap')
  expect(Object.keys(style ?? {}).indexOf('flex-flow')).toBeLessThan(
    Object.keys(style ?? {}).indexOf('flex-direction'),
  )

  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', {
      responsiveStyles: {
        tablet: { 'place-items': 'stretch center', 'align-items': 'center' },
        mobile: {
          'flex-flow': 'row-reverse wrap',
          'align-items': 'start',
          'justify-content': 'flex-end',
          'row-gap': '16px',
        },
      },
    })
  })
  await frame.locator('head').evaluate((head) => {
    const style = head.ownerDocument.createElement('style')
    style.id = 'host-flex-inheritance'
    style.textContent = '[data-sigil-id="agenda"] { flex-direction: row !important; }'
    head.append(style)
  })
  const devices = page.getByRole('group', { name: 'Canvas controls', exact: true })
  const inherit = form.getByRole('button', { name: 'Preview inherited layout', exact: true })
  const cancel = form.getByRole('button', { name: 'Cancel', exact: true })
  await devices.getByRole('button', { name: 'Tablet', exact: true }).press('Enter')
  await open.press('Enter')
  await expect(direction).toBeDisabled()
  await expect(inherit).toBeEnabled()
  await inherit.press('Enter')
  await expect(flex).toHaveCSS('align-items', 'stretch')
  await apply.press('Enter')
  await expect(form).toBeHidden()
  await expect(flex).toHaveCSS('align-items', 'stretch')
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree().responsiveStyles
          ?.tablet,
    ),
  ).toEqual({ 'place-items': 'stretch center' })

  await devices.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  await open.press('Enter')
  await expect(wrap).toBeEnabled()
  await expect(inherit).toBeDisabled()
  await cancel.press('Enter')
  await frame.locator('#host-flex-inheritance').evaluate((element) => element.remove())
  await open.press('Enter')
  await inherit.press('Enter')
  await expect(flex).toHaveCSS('flex-direction', 'column')
  await expect(flex).toHaveCSS('flex-wrap', 'nowrap')
  await expect(flex).toHaveCSS('align-items', 'stretch')
  await apply.press('Enter')
  await expect(form).toBeHidden()
  await expect(flex).toHaveCSS('flex-direction', 'column')
  await expect(flex).toHaveCSS('row-gap', '16px')
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree().responsiveStyles
          ?.mobile,
    ),
  ).toEqual({ 'row-gap': '16px' })
  expect(errors).toEqual([])
})

test('the SDK changes one flex item and preserves its shorthand and neighbouring items', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1420, height: 850 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const target = frame.locator('[data-sigil-id="session-0"]')
  const other = frame.locator('[data-sigil-id="session-1"]')
  await expect(target).toBeVisible()
  const before = await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', {
      style: { display: 'flex', 'align-items': 'flex-start', gap: '8px', 'min-height': '160px' },
    })
    for (const child of engine.getTree().children!)
      engine.update(child.id, {
        style: { flex: '0 0 64px', 'min-width': '0', height: '36px', margin: '0' },
      })
    engine.select('session-0')
    return engine.toJSON()
  })
  const size = (el: Locator) =>
    el.evaluate((element) => {
      const bounds = element.getBoundingClientRect()
      return {
        width: bounds.width,
        top: bounds.top - element.parentElement!.getBoundingClientRect().top,
      }
    })
  const originalSize = await size(target)
  const otherSize = await size(other)
  await frame.locator('head').evaluate((head) => {
    const style = head.ownerDocument.createElement('style')
    style.id = 'host-flex-item'
    style.textContent =
      '[data-sigil-id="session-0"] { flex-grow: 0 !important; flex-basis: 64px !important; min-width: 64px !important; }'
    head.append(style)
  })
  const launcher = page.getByRole('button', { name: 'Search commands', exact: true })
  const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
  await launcher.press('Enter')
  await query.fill('Adjust flex item')
  await query.press('Enter')
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const form = panel.getByRole('form', { name: 'Adjust flex item', exact: true })
  const align = form.getByRole('combobox', { name: 'Item alignment', exact: true })
  const grow = form.getByRole('combobox', { name: 'Extra space', exact: true })
  const basis = form.getByRole('textbox', { name: 'Starting size', exact: true })
  const shrink = form.getByRole('combobox', { name: 'When space is tight', exact: true })
  const apply = form.getByRole('button', { name: 'Apply item layout', exact: true })
  await expect(align).toBeFocused()
  await expect(grow).toBeDisabled()
  await expect(basis).toBeDisabled()
  await expect(shrink.locator('option[value="below-minimum"]')).toHaveCount(0)
  await align.selectOption('flex-end')
  await expect.poll(async () => (await size(target)).top).toBeGreaterThan(originalSize.top)
  await panel.getByRole('button', { name: 'View original', exact: true }).press('Enter')
  await expect.poll(() => size(target)).toEqual(originalSize)
  await panel.getByRole('button', { name: 'Back to preview', exact: true }).press('Enter')
  await expect(align).toHaveValue('flex-end')
  await form.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  await expect(launcher).toBeFocused()
  await expect.poll(() => size(target)).toEqual(originalSize)
  await frame.locator('#host-flex-item').evaluate((element) => element.remove())

  const toolbar = page.getByRole('toolbar', { name: 'Component actions', exact: true })
  const adjust = toolbar.getByRole('button', { name: 'Adjust flex item', exact: true })
  await adjust.press('Enter')
  await align.selectOption('center')
  await grow.selectOption('2')
  await basis.fill('auto')
  await expect(target).toHaveCSS('flex-basis', 'auto')
  await basis.fill('90px')
  await expect.poll(async () => (await size(target)).width).toBeGreaterThan(originalSize.width)
  await expect
    .poll(() => size(other))
    .toEqual({
      width: otherSize.width,
      top: otherSize.top,
    })
  expect(
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
    ),
  ).toEqual(before)
  await apply.press('Enter')
  await expect(adjust).toBeFocused()
  const style = await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    return engine.getTree().children?.find((child) => child.id === 'session-0')?.style
  })
  expect(style).toMatchObject({
    flex: '0 0 64px',
    'align-self': 'center',
    'flex-grow': '2',
    'flex-basis': '90px',
  })
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect.poll(() => size(target)).toEqual(originalSize)
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', { style: { 'flex-direction': 'column', 'align-items': 'stretch' } })
    engine.update('session-0', { style: { 'min-width': '32px', 'min-height': '54px' } })
  })
  await adjust.press('Enter')
  await shrink.selectOption('below-minimum')
  await expect(target).toHaveCSS('min-height', '0px')
  await expect(target).toHaveCSS('min-width', '32px')
  await apply.press('Enter')
  await expect(target).toHaveCSS('flex-shrink', '1')
  await expect(target).toHaveCSS('min-height', '0px')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(target).toHaveCSS('min-height', '54px')
  await expect(target).toHaveCSS('flex-shrink', '0')
  expect(errors).toEqual([])
})

test('the SDK equalizes an entire flex row or leaves it alone when a card is protected', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const row = frame.locator('[data-sigil-id="agenda"]')
  await expect(row).toBeVisible()
  const snapshot = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', { style: { display: 'flex', 'flex-flow': 'row nowrap', gap: '8px' } })
    for (const [index, child] of engine.getTree().children!.entries()) {
      engine.update(child.id, {
        style: { flex: '0 0 auto', width: `${64 + index * 16}px`, margin: '0', padding: '4px' },
      })
    }
    engine.select('agenda')
  })
  const original = await snapshot()
  const widths = () =>
    row
      .locator(':scope > [data-sigil-id]')
      .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().width))
  const spread = async () => {
    const sizes = await widths()
    return Math.max(...sizes) - Math.min(...sizes)
  }
  const initialWidths = await widths()
  expect(await spread()).toBeGreaterThan(16)
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
  await query.fill('Layout guides')
  await query.press('Enter')
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const opener = panel.getByRole('button', { name: 'Equal card widths', exact: true })
  const form = panel.getByRole('form', { name: 'Equal card widths', exact: true })
  const apply = form.getByRole('button', { name: 'Apply equal widths', exact: true })
  const cancel = form.getByRole('button', { name: 'Cancel', exact: true })
  await frame.locator('head').evaluate((head) => {
    const style = head.ownerDocument.createElement('style')
    style.id = 'protect-flex-card'
    style.textContent = '[data-sigil-id="session-0"] { flex-grow: 0 !important; }'
    head.append(style)
  })
  await opener.press('Enter')
  await expect(form.getByRole('alert')).toBeVisible()
  await expect(apply).toBeDisabled()
  expect(await widths()).toEqual(initialWidths)
  expect(await snapshot()).toEqual(original)
  await cancel.press('Enter')
  await expect(opener).toBeFocused()
  await frame.locator('#protect-flex-card').evaluate((style) => style.remove())
  await opener.press('Enter')
  await expect.poll(spread).toBeLessThanOrEqual(1)
  await panel.getByRole('button', { name: 'View original', exact: true }).press('Enter')
  await expect.poll(widths).toEqual(initialWidths)
  await panel.getByRole('button', { name: 'Back to preview', exact: true }).press('Enter')
  await expect.poll(spread).toBeLessThanOrEqual(1)
  expect(await snapshot()).toEqual(original)
  await apply.press('Enter')
  await expect(form).toBeHidden()
  await expect(opener).toBeFocused()
  await expect.poll(spread).toBeLessThanOrEqual(1)
  await expect(row).toHaveCSS('gap', '8px')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect.poll(widths).toEqual(initialWidths)
  expect(await snapshot()).toEqual(original)

  await panel.getByRole('button', { name: 'Close layout guides', exact: true }).press('Enter')
  await expect(panel).toBeHidden()
  const card = frame.locator('[data-sigil-id="session-0"]')
  await card.scrollIntoViewIfNeeded()
  const { x, y, width, height } = (await card.boundingBox())!
  await page.mouse.click(x + width / 2, y + height / 2, { button: 'right' })
  const menuAction = page.getByRole('menuitem', { name: 'Equal card widths', exact: true })
  await expect(menuAction).toBeVisible()
  await menuAction.press('Enter')
  await expect(form).toBeVisible()
  await expect(card).toHaveAttribute('data-sigil-selected', '1')
  await expect(row).toHaveAttribute('data-sigil-layout-guides', '')
  await expect.poll(spread).toBeLessThanOrEqual(1)
  await cancel.press('Escape')
  await expect(panel).toBeHidden()
  await expect.poll(widths).toEqual(initialWidths)
  await expect(card).toHaveAttribute('data-sigil-selected', '1')

  const launcher = page.getByRole('button', { name: 'Search commands', exact: true })
  await launcher.press('Enter')
  await query.fill('Equal card widths')
  await query.press('Enter')
  await expect(form).toBeVisible()
  await expect(card).toHaveAttribute('data-sigil-selected', '1')
  await cancel.press('Enter')
  await expect(panel).toBeHidden()
  await expect(launcher).toBeFocused()
  expect(await snapshot()).toEqual(original)
  expect(
    await page.evaluate(() => {
      const sigil = (window as unknown as { __sigil: SigilEditor }).__sigil
      sigil.engine.update('agenda', { style: { 'flex-flow': 'row wrap' } })
      return sigil.runCommand('equalize-flex-widths')
    }),
  ).toBe(false)
  expect(errors).toEqual([])
})

test('the SDK previews grid columns, respects page styles, and keeps authored grid shorthand', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  await expect(frame.getByText('Evening session', { exact: true })).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', {
      style: { display: 'grid', 'grid-template': 'none / minmax(0, 1fr)', 'row-gap': '11px' },
    })
    engine.select('session-0')
  })
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
  await query.fill('Layout guides')
  await query.press('Enter')
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const columns = panel.getByRole('button', { name: 'Adjust grid columns', exact: true })
  const form = panel.getByRole('form', { name: 'Adjust grid columns', exact: true })
  const choice = form.getByRole('button', { name: '2 columns', exact: true })
  const auto = form.getByRole('button', { name: 'Auto-fit columns', exact: true })
  const minimum = form.getByRole('spinbutton', { name: 'Minimum column width', exact: true })
  const original = panel.getByRole('button', { name: 'View original', exact: true })
  const preview = panel.getByRole('button', { name: 'Back to preview', exact: true })
  const grid = frame.locator('[data-sigil-id="agenda"]')
  const tracks = () =>
    grid.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)
  await frame.locator('head').evaluate((head) => {
    const style = head.ownerDocument.createElement('style')
    style.id = 'host-columns'
    style.textContent = '[data-sigil-id="agenda"] { grid-template-columns: 50px 70px !important; }'
    head.append(style)
  })
  await columns.press('Enter')
  await expect(choice).toBeDisabled()
  await expect(auto).toBeDisabled()
  await expect(form.getByRole('alert')).toHaveText('Page styles control these track sizes.')
  await expect(grid).toHaveCSS('grid-template-columns', '50px 70px')
  await form.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  await frame.locator('#host-columns').evaluate((element) => element.remove())
  await expect.poll(tracks).toBe(1)

  await columns.press('Enter')
  await expect(original).toBeHidden()
  await auto.press('Enter')
  await minimum.fill('-1')
  await expect(form.getByRole('alert')).toHaveText('Enter a column width greater than zero.')
  await choice.press('Enter')
  await expect(minimum).toBeHidden()
  await expect(form.getByRole('spinbutton', { includeHidden: true })).toBeDisabled()
  await expect.poll(tracks).toBe(2)
  await original.press('Enter')
  await expect(preview).toBeFocused()
  await expect.poll(tracks).toBe(1)
  await expect(panel.locator('form[inert]')).toBeVisible()
  await preview.press('Escape')
  await expect(choice).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(tracks).toBe(2)
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('agenda', {
      locked: true,
    }),
  )
  await expect(form).toBeHidden()
  await expect.poll(tracks).toBe(1)
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await columns.press('Enter')
  await choice.press('Enter')
  await form.getByRole('button', { name: 'Apply columns', exact: true }).press('Enter')
  await expect(form).toBeHidden()
  await expect.poll(tracks).toBe(2)
  await expect(grid).toHaveCSS('row-gap', '11px')
  const style = await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    return engine.getTree().style
  })
  expect(style?.['grid-template']).toBe('none / minmax(0, 1fr)')
  expect(style?.['grid-template-columns']).toBe('repeat(2, minmax(0, 1fr))')

  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', {
      responsiveStyles: {
        tablet: {
          'grid-template': '90px / 80px 120px 100px',
          'Grid-Template-Columns': '60px 80px',
        },
      },
    })
  })
  const device = page.getByRole('group', { name: 'Canvas controls', exact: true })
  await device.getByRole('button', { name: 'Tablet', exact: true }).press('Enter')
  const restore = form.getByRole('button', { name: 'Preview original grid template', exact: true })
  const apply = form.getByRole('button', { name: 'Apply columns', exact: true })
  await expect(grid).toHaveCSS('grid-template-columns', '60px 80px')
  await columns.press('Enter')
  await restore.press('Enter')
  await expect(grid).toHaveCSS('grid-template-columns', '80px 120px 100px')
  await expect(grid).toHaveCSS('grid-template-rows', /^90px/)
  await original.press('Enter')
  await expect(grid).toHaveCSS('grid-template-columns', '60px 80px')
  await preview.press('Enter')
  await expect(grid).toHaveCSS('grid-template-columns', '80px 120px 100px')

  await frame.locator('head').evaluate((head) => {
    const style = head.ownerDocument.createElement('style')
    style.id = 'host-inherit-columns'
    style.textContent = '[data-sigil-id="agenda"] { grid-template-columns: 50px 70px !important; }'
    head.append(style)
  })
  await apply.press('Enter')
  await expect(form.getByRole('alert')).toHaveText('Page styles control these track sizes.')
  await frame.locator('#host-inherit-columns').evaluate((element) => element.remove())
  await expect(grid).toHaveCSS('grid-template-columns', '60px 80px')
  await restore.press('Enter')
  await apply.press('Enter')
  await expect(form).toBeHidden()
  await expect(grid).toHaveCSS('grid-template-columns', '80px 120px 100px')
  await expect(grid).toHaveCSS('grid-template-rows', /^90px/)
  await expect(grid).toHaveCSS('row-gap', '11px')
  const tablet = await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    return engine.getTree().responsiveStyles?.tablet
  })
  expect(tablet).toEqual({ 'grid-template': '90px / 80px 120px 100px' })
  expect(errors).toEqual([])
})

test('the SDK previews item spans and preserves grid areas and protected boundaries', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const card = frame.locator('[data-sigil-id="session-0"]')
  await expect(card).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', {
      style: {
        display: 'grid',
        'grid-template-columns': '[start] repeat(3, minmax(0, 1fr)) [end]',
      },
    })
    engine.update('session-0', { style: { 'grid-area': '2 / 1 / auto / 2' } })
    engine.select('session-0')
  })
  await frame.locator('head').evaluate((head) => {
    const style = head.ownerDocument.createElement('style')
    style.id = 'host-grid-item'
    style.textContent = '[data-sigil-id="session-0"] { grid-column-end: 2 !important; }'
    head.append(style)
  })
  const search = page.getByRole('button', { name: 'Search commands', exact: true })
  await search.press('Enter')
  const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
  await query.fill('Adjust column span')
  await expect(page.getByRole('option', { name: 'Adjust column span', exact: true })).toBeVisible()
  await query.press('Enter')
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const toolbar = page.getByRole('toolbar', { name: 'Component actions', exact: true })
  const open = toolbar.getByRole('button', { name: 'Adjust column span', exact: true })
  const form = panel.getByRole('form', { name: 'Adjust column span', exact: true })
  const span = form.getByRole('button', { name: 'Span 2 columns', exact: true })
  const apply = form.getByRole('button', { name: 'Apply span', exact: true })
  const cancel = form.getByRole('button', { name: 'Cancel', exact: true })
  await expect(span).toBeDisabled()
  await expect(cancel).toBeFocused()
  await expect(form.getByRole('alert')).toHaveText('Page styles control this column span.')
  await cancel.press('Enter')
  await expect(search).toBeFocused()
  await expect(panel).toBeHidden()
  await frame.locator('#host-grid-item').evaluate((element) => element.remove())
  await open.press('Enter')
  await span.press('Enter')
  await expect(card).toHaveCSS('grid-column-start', 'span 2')
  await expect(card).toHaveCSS('grid-row-start', '2')
  await panel.getByRole('button', { name: 'View original', exact: true }).press('Enter')
  await expect(card).toHaveCSS('grid-column-start', '1')
  await panel.getByRole('button', { name: 'Back to preview', exact: true }).press('Enter')
  await expect(card).toHaveCSS('grid-column-start', 'span 2')
  await apply.press('Enter')
  await expect(panel).toBeHidden()
  await expect(open).toBeFocused()
  await expect(card).toHaveCSS('grid-column-start', 'span 2')
  await expect(card).toHaveCSS('grid-row-start', '2')
  const { html, style } = await page.evaluate(() => {
    const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
    return {
      html: editor.toHTML(),
      style: editor.engine.getTree().children?.find((node) => node.id === 'session-0')?.style,
    }
  })
  expect(style?.['grid-area']).toBe('2 / 1 / auto / 2')
  expect(style?.['grid-column']).toBe('span 2')
  expect(html).not.toContain('data-sigil-layout-preview')

  await card.scrollIntoViewIfNeeded()
  const { x, y, width, height } = (await card.boundingBox())!
  await page.mouse.click(x + width / 2, y + height / 2, { button: 'right' })
  await page.getByRole('menuitem', { name: 'Adjust column span', exact: true }).press('Enter')
  await expect(form).toBeVisible()
  await cancel.press('Enter')

  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('session-0', { locked: true })
  })
  await expect(open).toBeHidden()
  expect(errors).toEqual([])
})

test('the SDK previews inherited grid placement with local areas and authored inline styles', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const area = frame.locator('[data-sigil-id="session-0"]')
  const authored = frame.locator('[data-sigil-id="session-1"]')
  await expect(area).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', {
      style: { display: 'grid', 'grid-template-columns': 'repeat(3, minmax(0, 1fr))' },
    })
    engine.update('session-0', {
      responsiveStyles: {
        mobile: {
          'grid-area': '2 / 1 / auto / 2',
          'grid-column': '1 / -1',
          'grid-column-start': 'span 2',
          'Grid-Column-End': '4',
        },
      },
    })
    engine.update('session-1', {
      attributes: { style: 'grid-column:2 / 4; color:#243b53' },
      responsiveStyles: { mobile: { 'grid-column': '1 / 2' } },
    })
    engine.select('session-0')
  })
  const device = page.getByRole('group', { name: 'Canvas controls', exact: true })
  await device.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  const open = page
    .getByRole('toolbar', { name: 'Component actions', exact: true })
    .getByRole('button', { name: 'Adjust column span', exact: true })
  const form = page.getByRole('form', { name: 'Adjust column span', exact: true })
  const restore = form.getByRole('button', { name: 'Preview original grid area', exact: true })
  const inherit = form.getByRole('button', { name: 'Preview inherited placement', exact: true })
  const apply = form.getByRole('button', { name: 'Apply span', exact: true })
  const document = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
  const before = await document()
  await expect(area).toHaveCSS('grid-column-end', '4')
  await open.press('Enter')
  await restore.press('Enter')
  await expect(area).toHaveCSS('grid-column-start', '1')
  await expect(area).toHaveCSS('grid-column-end', '2')
  await expect(area).toHaveCSS('grid-row-start', '2')
  expect(await document()).toEqual(before)
  await apply.press('Enter')
  await expect(form).toBeHidden()
  expect(
    (await document()).root.children?.find((node) => node.id === 'session-0')?.responsiveStyles,
  ).toEqual({ mobile: { 'grid-area': '2 / 1 / auto / 2' } })

  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('session-1'),
  )
  await expect(authored).toHaveCSS('grid-column-start', '1')
  await open.press('Enter')
  await inherit.press('Enter')
  await expect(authored).toHaveCSS('grid-column-start', '2')
  await expect(authored).toHaveCSS('grid-column-end', '4')
  await inherit.press('Escape')
  await expect(authored).toHaveCSS('grid-column-start', '1')
  await open.press('Enter')
  await inherit.press('Enter')
  await apply.press('Enter')
  await expect(form).toBeHidden()
  await expect(authored).toHaveCSS('grid-column-start', '2')
  await expect(authored).toHaveCSS('color', 'rgb(36, 59, 83)')
  const card = (await document()).root.children?.find((node) => node.id === 'session-1')
  expect(card?.responsiveStyles).toBeUndefined()
  expect(card?.attributes?.style).toBe('grid-column:2 / 4; color:#243b53')

  await device.getByRole('button', { name: 'Tablet', exact: true }).press('Enter')
  await open.press('Enter')
  await form.getByRole('button', { name: 'Full row', exact: true }).press('Enter')
  await apply.press('Enter')
  await expect(authored).toHaveCSS('grid-column-end', '-1')
  await open.press('Enter')
  await inherit.press('Enter')
  await expect(authored).toHaveCSS('grid-column-end', '4')
  await apply.press('Enter')
  await expect(form).toBeHidden()
  expect(
    (await document()).root.children?.find((node) => node.id === 'session-1')?.responsiveStyles,
  ).toBeUndefined()
  expect(errors).toEqual([])
})

test('the SDK previews margins from the command palette and preserves protected sides', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const session = frame.locator('[data-sigil-id="session-0"]')
  await expect(session).toBeVisible()
  await frame.locator('head').evaluate((head) => {
    const sheet = head.ownerDocument.createElement('style')
    sheet.textContent = '[data-sigil-id="session-0"] { margin-right: 12px !important; }'
    head.append(sheet)
  })
  const before = await page.evaluate(() => {
    const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
    editor.engine.select('session-0')
    return editor.toHTML()
  })
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  const query = palette.getByRole('combobox')
  await query.fill('Adjust margin')
  await expect(palette.getByRole('option', { name: 'Adjust margin', exact: true })).toBeVisible()
  await query.press('Enter')
  const group = page.getByRole('group', { name: 'Adjust margin', exact: true })
  const side = group.getByRole('combobox', { name: 'Side' })
  const value = group.getByRole('spinbutton', { name: 'Margin (px)' })
  await side.selectOption('horizontal')
  await expect(value).not.toBeEditable()
  await expect(
    group.getByText('Page styles control the margin on one or more selected sides.'),
  ).toBeVisible()
  await side.selectOption('vertical')
  await expect(value).toBeEditable()
  await value.fill('-4')
  await expect(session).toHaveCSS('margin-top', '-4px')
  await expect(session).toHaveCSS('margin-right', '12px')
  expect(
    await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML()),
  ).toBe(before)
  await group.getByRole('button', { name: 'Apply margin', exact: true }).press('Enter')
  await expect(group).toBeHidden()
  await expect(session).toHaveCSS('margin-bottom', '-4px')
  await expect(session).toHaveCSS('margin-right', '12px')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect(
    await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML()),
  ).toBe(before)
  expect(errors).toEqual([])
})

test('the SDK shows grid guides, follows live layout changes and exports clean HTML', async ({
  page,
}) => {
  await page.setViewportSize({ width: 980, height: 780 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const subject = frame.getByText('Evening session', { exact: true })
  await expect(subject).toBeVisible()
  const before = await page.evaluate(() => {
    const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
    editor.engine.update('agenda', {
      style: { display: 'grid', 'row-gap': '6px', 'column-gap': '19px' },
    })
    editor.engine.select('session-0')
    return [editor.toHTML(), editor.engine.toJSON()]
  })

  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  const query = palette.getByRole('combobox')
  await query.fill('Layout guides')
  await expect(palette.getByRole('option', { name: 'Layout guides', exact: true })).toBeVisible()
  await query.press('Enter')
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const status = panel.getByRole('status')
  const guides = frame.locator('[data-sigil-layout-guides]')
  await expect(status).toHaveText('Grid layout · Row gap 6px · Column gap 19px · 1 column')
  await expect(guides).toHaveAttribute('data-sigil-id', 'agenda')
  await expect(subject).toHaveCSS('outline-color', 'rgb(3, 105, 161)')
  const after = await page.evaluate(() => {
    const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
    return [editor.toHTML(), editor.engine.toJSON()]
  })
  expect(after).toEqual(before)
  const widths = panel.getByRole('button', { name: 'Column widths', exact: true })
  const list = panel.getByRole('list', { name: 'Column widths', exact: true })
  await frame.locator('head').evaluate((head) => {
    const style = head.ownerDocument.createElement('style')
    style.id = 'test-grid-widths'
    style.textContent = `
      [data-sigil-id="agenda"] {
        box-sizing:content-box; padding:0; border:0; width:460px;
        grid-template-columns:[first] 92.5px [hidden] 0px [last] 170px;
      }`
    head.append(style)
  })
  await expect(status).toContainText('2 columns')
  await widths.press('Enter')
  await expect(widths).toHaveAttribute('aria-expanded', 'true')
  await expect(list.getByRole('listitem')).toHaveCount(2)
  await expect(list.getByText('92.5 px', { exact: true })).toBeVisible()
  await expect(list.getByText('Column 3', { exact: true })).toBeVisible()
  await expect(list.getByText('170 px', { exact: true })).toBeVisible()
  const sheet = frame.locator('#test-grid-widths')
  for (const size of [410, 240]) {
    await sheet.evaluate((style, width) => {
      style.textContent = `
        [data-sigil-id="agenda"] {
          box-sizing:content-box; padding:0; border:0; width:${width}px;
          grid-template-columns:repeat(auto-fit,minmax(150px,1fr));
        }`
    }, size)
    await expect(list.getByRole('listitem')).toHaveCount(size === 410 ? 2 : 1)
    await expect(list.getByText(size === 410 ? '195.5 px' : '240 px')).toHaveCount(
      size === 410 ? 2 : 1,
    )
  }
  await expect(status).toContainText('1 column')
  await sheet.evaluate((style) => {
    style.textContent = `
      [data-sigil-id="agenda"] {
        box-sizing:content-box; padding:0; border:0; width:420px;
        column-gap:0 !important; grid-template-columns:repeat(32,12px);
      }`
  })
  await expect(list.getByRole('listitem')).toHaveCount(32)
  await list.focus()
  await expect(list).toBeFocused()
  await list.press('ArrowDown')
  await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
  await list.press('Escape')
  await expect(widths).toBeFocused()
  await expect(list).toBeHidden()
  await sheet.evaluate((style) => style.remove())

  const adjust = panel.getByRole('button', { name: 'Adjust gaps', exact: true })
  const form = panel.getByRole('form', { name: 'Adjust gaps', exact: true })
  const row = form.getByRole('textbox', { name: 'Row gap', exact: true })
  const column = form.getByRole('textbox', { name: 'Column gap', exact: true })
  const presets = form.getByRole('group', { name: 'Equal gap presets (px)', exact: true })
  const zero = presets.getByRole('button', { name: '0 px', exact: true })
  const even = presets.getByRole('button', { name: '24 px', exact: true })
  await adjust.press('Enter')
  await expect(row).toBeFocused()
  await zero.press('Enter')
  await expect(zero).toHaveAttribute('aria-pressed', 'true')
  await expect(guides).toHaveCSS('row-gap', '0px')
  await expect(guides).toHaveCSS('column-gap', '0px')
  await even.press('Enter')
  await expect(even).toHaveAttribute('aria-pressed', 'true')
  await expect(row).toHaveValue('24px')
  await expect(column).toHaveValue('24px')
  await row.fill('14px')
  await expect(even).toHaveAttribute('aria-pressed', 'false')
  await column.fill('23px')
  await expect(guides).toHaveCSS('row-gap', '14px')
  await expect(guides).toHaveCSS('column-gap', '23px')
  await expect(guides).toHaveAttribute('data-sigil-layout-preview')
  expect(
    await page.evaluate(() => {
      const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
      return [editor.toHTML(), editor.engine.toJSON()]
    }),
  ).toEqual(before)

  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', { style: { display: 'block' } })
  })
  await expect(form).toBeHidden()
  await expect(guides).toHaveCount(0)
  await expect(frame.locator('[data-sigil-layout-preview]')).toHaveCount(0)
  await expect(status).toHaveText('Select a flex or grid container to show its layout.')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.undo()
  })
  await expect(status).toHaveText('Grid layout · Row gap 6px · Column gap 19px · 1 column')
  await frame.locator('head').evaluate((head) => {
    const sheet = head.ownerDocument.createElement('style')
    sheet.textContent = '[data-sigil-id="agenda"] { column-gap: 27px !important; }'
    head.append(sheet)
  })
  await adjust.press('Enter')
  await expect(column).toBeDisabled()
  await expect(presets).toBeHidden()
  await expect(form.getByText('A higher-priority CSS declaration controls this gap.')).toBeVisible()
  await row.fill('16px')
  await form.getByRole('button', { name: 'Apply gaps', exact: true }).press('Enter')
  await expect(form).toBeHidden()
  await expect(guides).toHaveCSS('row-gap', '16px')
  await expect(guides).toHaveCSS('column-gap', '27px')
  await panel.getByRole('button', { name: 'Close layout guides' }).press('Escape')
  await expect(panel).toBeHidden()
  await expect(guides).toHaveCount(0)
  expect(errors).toEqual([])
})

test('inherited gaps respect page CSS and keep other responsive declarations', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const container = frame.locator('[data-sigil-id="agenda"]')
  await expect(container).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', {
      style: { display: 'grid', gap: '12px 24px' },
      responsiveStyles: {
        tablet: { 'row-gap': '16px' },
        mobile: { 'Grid-Gap': '8px 3px', 'column-gap': '5px', 'grid-template-columns': '1fr' },
      },
    })
    engine.select('session-0')
  })
  const devices = page.getByRole('group', { name: 'Canvas controls', exact: true })
  await devices.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
  await query.fill('Layout guides')
  await query.press('Enter')
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const adjust = panel.getByRole('button', { name: 'Adjust gaps', exact: true })
  const form = panel.getByRole('form', { name: 'Adjust gaps', exact: true })
  const inherit = form.getByRole('button', { name: 'Preview inherited gaps', exact: true })
  const apply = form.getByRole('button', { name: 'Apply gaps', exact: true })
  const original = panel.getByRole('button', { name: 'View original', exact: true })
  const preview = panel.getByRole('button', { name: 'Back to preview', exact: true })
  const mobile = () =>
    page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      return engine.getTree().responsiveStyles?.mobile
    })
  const before = await mobile()
  await expect(container).toHaveCSS('row-gap', '8px')
  await expect(container).toHaveCSS('column-gap', '5px')
  await adjust.press('Enter')
  await inherit.press('Enter')
  await expect(form.getByRole('note')).toContainText('Row gap 16px · Column gap 24px')
  await expect(container).toHaveCSS('column-gap', '24px')
  await original.press('Enter')
  await expect(container).toHaveCSS('row-gap', '8px')
  await expect(container).toHaveCSS('column-gap', '5px')
  await preview.press('Enter')
  await expect(container).toHaveCSS('column-gap', '24px')
  expect(await mobile()).toEqual(before)

  await frame.locator('head').evaluate((head) => {
    const style = head.ownerDocument.createElement('style')
    style.id = 'gap-protection'
    style.textContent = '[data-sigil-id="agenda"] { column-gap: 29px !important; }'
    head.append(style)
  })
  await apply.press('Enter')
  await expect(form.getByRole('alert')).toHaveText(
    'A higher-priority CSS declaration controls this gap.',
  )
  await expect(container).toHaveCSS('row-gap', '8px')
  await expect(container).toHaveCSS('column-gap', '29px')
  expect(await mobile()).toEqual(before)
  await frame.locator('#gap-protection').evaluate((element) => element.remove())

  await inherit.press('Enter')
  await apply.press('Enter')
  await expect(form).toBeHidden()
  await expect(adjust).toBeFocused()
  await expect(container).toHaveCSS('row-gap', '16px')
  await expect(container).toHaveCSS('column-gap', '24px')
  expect(await mobile()).toEqual({ 'grid-template-columns': '1fr' })
  await adjust.press('Enter')
  await expect(inherit).toBeHidden()

  await devices.getByRole('button', { name: 'Tablet', exact: true }).press('Enter')
  await expect(form).toBeHidden()
  await adjust.press('Enter')
  await inherit.press('Enter')
  await expect(form.getByRole('note')).toContainText('Row gap 12px · Column gap 24px')
  await apply.press('Enter')
  await expect(container).toHaveCSS('row-gap', '12px')
  expect(await mobile()).toEqual({ 'grid-template-columns': '1fr' })

  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', { responsiveStyles: { tablet: { 'row-gap': '22px' } } })
  })
  await adjust.press('Enter')
  await inherit.press('Enter')
  await original.press('Enter')
  await expect(container).toHaveCSS('row-gap', '22px')
  await container.evaluate((element) => {
    ;(element as HTMLElement).style.setProperty('color', 'rgb(36, 59, 83)')
    const host = element.ownerDocument.defaultView!.frameElement!.ownerDocument
    host.querySelector<HTMLButtonElement>('[data-guide-compare]')!.click()
  })
  await expect(form).toBeHidden()
  await expect(container).toHaveCSS('row-gap', '22px')
  await expect(container).toHaveCSS('color', 'rgb(36, 59, 83)')
  await expect(container).not.toHaveAttribute('data-sigil-layout-preview')
  expect(errors).toEqual([])
})
