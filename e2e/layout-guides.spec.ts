import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

test('drags on-canvas row and column gaps as a single reversible preview', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1100, height: 850 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const canvas = page.frameLocator('iframe[title="Canvas"]')
  const grid = canvas.locator('[data-sigil-id="gap-grid"]')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'gap-grid',
          type: 'section',
          style: {
            display: 'grid',
            'grid-template-columns': 'repeat(2,minmax(0,1fr))',
            'row-gap': '16px',
            'column-gap': '24px',
            'max-width': '360px',
            padding: '8px',
          },
          children: ['Morning', 'Noon', 'Afternoon', 'Evening'].map((name, index) => ({
            id: 'gap-card-' + index,
            type: 'text',
            tagName: 'p',
            content: name,
            style: { 'min-height': '64px', margin: '0', padding: '8px', background: '#e0f2fe' },
          })),
        },
      ],
    })
    engine.select('gap-grid')
  })
  const state = () =>
    page.evaluate(() => {
      const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
      return {
        html: editor.toHTML(),
        tree: editor.engine.toJSON(),
        selected: editor.engine.getSelection(),
      }
    })
  const before = await state()
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
  await query.fill('Layout guides')
  await query.press('Enter')
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const adjust = panel.getByRole('button', { name: 'Adjust gaps', exact: true })
  await adjust.press('Enter')
  const form = panel.getByRole('form', { name: 'Adjust gaps', exact: true })
  const row = page.getByRole('button', { name: 'Row gap on canvas', exact: true })
  const column = page.getByRole('button', { name: 'Column gap on canvas', exact: true })
  const begin = async (handle: Locator) => {
    await expect(handle).toBeVisible()
    const box = (await handle.boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(43.5)
    expect(box.height).toBeGreaterThanOrEqual(43.5)
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await page.mouse.move(point.x, point.y)
    await page.mouse.down()
    return point
  }
  const rowInput = form.getByRole('textbox', { name: 'Row gap', exact: true })
  const columnInput = form.getByRole('textbox', { name: 'Column gap', exact: true })
  const col = await begin(column)
  await page.mouse.move(col.x + 20, col.y, { steps: 4 })
  await page.mouse.up()
  await expect(columnInput).toHaveValue('44px')
  await expect(grid).toHaveCSS('column-gap', '44px')
  await expect(grid).toHaveCSS('row-gap', '16px')
  expect(await state()).toEqual(before)

  const lane = await begin(row)
  await page.mouse.move(lane.x, lane.y + 12, { steps: 3 })
  await expect(rowInput).toHaveValue('28px')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(rowInput).toHaveValue('16px')
  await expect(columnInput).toHaveValue('44px')
  await row.press('Shift+ArrowDown')
  await expect(rowInput).toHaveValue('26px')
  await expect(grid).toHaveCSS('row-gap', '26px')
  if (info.project.name === 'chromium')
    await info.attach('direct-gap-preview', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await panel.getByRole('button', { name: 'View original', exact: true }).press('Enter')
  await expect(row).toBeHidden()
  await expect(column).toBeHidden()
  await expect(grid).toHaveCSS('column-gap', '24px')
  await panel.getByRole('button', { name: 'Back to preview', exact: true }).press('Enter')
  await expect(column).toBeVisible()
  await expect(grid).toHaveCSS('column-gap', '44px')
  await form.getByRole('button', { name: 'Apply gaps', exact: true }).press('Enter')
  await expect(row).toBeHidden()
  await expect(column).toBeHidden()
  await expect(grid).toHaveCSS('row-gap', '26px')
  await expect(grid).toHaveCSS('column-gap', '44px')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect(await state()).toEqual(before)

  await canvas.locator('head').evaluate((head) => {
    const style = head.ownerDocument.createElement('style')
    style.id = 'test-gap-priority'
    style.textContent = '[data-sigil-id="gap-grid"] { column-gap: 25px !important; }'
    head.append(style)
  })
  await adjust.press('Enter')
  await expect(columnInput).toBeDisabled()
  await expect(column).toBeHidden()
  await expect(row).toBeVisible()
  await rowInput.press('Escape')
  await canvas.locator('#test-gap-priority').evaluate((style) => style.remove())
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('gap-grid', { style: { display: 'flex', 'flex-direction': 'column' } })
  })
  await adjust.press('Enter')
  await expect(column).toBeHidden()
  const flexRow = await begin(row)
  await page.mouse.move(flexRow.x, flexRow.y + 8, { steps: 3 })
  await page.mouse.up()
  await expect(grid).toHaveCSS('row-gap', '24px')
  await page.getByRole('button', { name: 'Tablet', exact: true }).press('Enter')
  await expect(form).toBeHidden()
  await expect(row).toBeHidden()
  await expect(grid).toHaveCSS('row-gap', '16px')
  expect(errors).toEqual([])
})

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

test('the SDK previews wrapped line distribution and clears a device override in one step', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const container = frame.locator('[data-sigil-id="agenda"]')
  await expect(container).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', {
      children: Array.from({ length: 4 }, (_, i) => ({
        id: 'line-card-' + i,
        type: 'section',
        style: {
          flex: '0 0 110px',
          height: '36px',
          background: '#dbeafe',
        },
      })),
      style: {
        display: 'flex',
        'flex-flow': 'row nowrap',
        'place-content': 'flex-start center',
        'align-items': 'flex-start',
        width: '260px',
        height: '270px',
        gap: '12px',
      },
      responsiveStyles: {
        mobile: { 'place-content': 'space-around flex-end', 'row-gap': '16px' },
      },
    })
    engine.select('agenda')
  })
  const readTree = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree())
  const originalNode = await readTree()
  const trigger = page
    .getByRole('toolbar', { name: 'Component actions', exact: true })
    .getByRole('button', { name: 'Adjust flex layout', exact: true })
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const form = panel.getByRole('form', { name: 'Adjust flex layout', exact: true })
  const wrap = form.getByRole('combobox', { name: 'Wrapping', exact: true })
  const lines = form.getByRole('combobox', { name: 'Line distribution', exact: true })
  const apply = form.getByRole('button', { name: 'Apply layout', exact: true })
  await trigger.press('Enter')
  await expect(lines).toBeHidden()
  await wrap.selectOption('wrap')
  await lines.selectOption('space-between')
  await expect(container).toHaveCSS('align-content', 'space-between')
  await expect(container).toHaveCSS('justify-content', 'center')
  const rowDistance = () =>
    container.evaluate(
      (el) =>
        el.children[2]!.getBoundingClientRect().top - el.children[0]!.getBoundingClientRect().top,
    )
  await expect.poll(rowDistance).toBeGreaterThan(170)
  expect(await readTree()).toEqual(originalNode)

  await panel.getByRole('button', { name: 'View original', exact: true }).press('Enter')
  await expect(container).toHaveCSS('flex-wrap', 'nowrap')
  await expect.poll(rowDistance).toBeLessThan(1)
  await panel.getByRole('button', { name: 'Back to preview', exact: true }).press('Enter')
  await expect(lines).toHaveValue('space-between')
  await wrap.selectOption('nowrap')
  await expect(lines).toBeHidden()
  await expect(apply).toBeDisabled()
  await wrap.selectOption('wrap')
  await expect(lines).toHaveValue('space-between')
  await expect.poll(rowDistance).toBeGreaterThan(170)
  await apply.press('Enter')
  await expect(form).toBeHidden()
  const desktop = await readTree()
  expect(desktop.style).toMatchObject({
    'place-content': 'flex-start center',
    'flex-wrap': 'wrap',
    'align-content': 'space-between',
  })
  const run = (id: string) =>
    page.evaluate(
      (id) => (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(id),
      id,
    )
  expect(await run('undo')).toBe(true)
  expect(await readTree()).toEqual(originalNode)
  expect(await run('redo')).toBe(true)

  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  await trigger.press('Enter')
  await expect(lines).toHaveValue('space-around')
  await form.getByRole('button', { name: 'Preview inherited layout', exact: true }).press('Enter')
  await expect(container).toHaveCSS('align-content', 'space-between')
  await expect(container).toHaveCSS('justify-content', 'center')
  await expect(container).toHaveCSS('row-gap', '16px')
  expect((await readTree()).responsiveStyles?.mobile).toEqual(desktop.responsiveStyles?.mobile)
  await apply.press('Enter')
  expect((await readTree()).responsiveStyles?.mobile).toEqual({ 'row-gap': '16px' })
  expect(await run('undo')).toBe(true)
  await expect(container).toHaveCSS('align-content', 'space-around')
  await expect(container).toHaveCSS('justify-content', 'flex-end')

  await page.setViewportSize({ width: 320, height: 700 })
  expect(await run('adjust-flex-layout')).toBe(true)
  await expect(lines).toBeInViewport({ ratio: 1 })
  expect((await lines.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await lines.selectOption('center')
  await expect(container).toHaveCSS('align-content', 'center')
  await form.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  await expect(container).toHaveCSS('align-content', 'space-around')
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
  const auto = form.getByRole('button', { name: 'Automatic columns', exact: true })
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
  await expect(form.getByRole('button', { name: 'Column ratio 2:1', exact: true })).toBeDisabled()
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
  await expect(form.getByLabel('Minimum column width', { exact: true })).toBeDisabled()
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

test('SDK grid ratio presets preview the layout and save one mobile override', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 820 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const base = 'repeat(2, minmax(0, 1fr))'
  await page.evaluate((base) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', {
      style: { display: 'grid', 'grid-template-columns': base, 'column-gap': '12px' },
      responsiveStyles: { mobile: { 'row-gap': '10px' } },
    })
    engine.select('session-0')
  }, base)
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const grid = frame.locator('[data-sigil-id="agenda"]')
  const tracks = () =>
    grid.evaluate((element) =>
      getComputedStyle(element).gridTemplateColumns.split(/\s+/).map(parseFloat),
    )
  const state = () =>
    page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      return engine.getTree()
    })
  const before = await state()
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
  await query.fill('Layout guides')
  await query.press('Enter')
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const columns = panel.getByRole('button', { name: 'Adjust grid columns', exact: true })
  const form = panel.getByRole('form', { name: 'Adjust grid columns', exact: true })
  const ratio = (value: string) =>
    form.getByRole('button', { name: `Column ratio ${value}`, exact: true })
  const apply = form.getByRole('button', { name: 'Apply columns', exact: true })

  await columns.press('Enter')
  await expect(ratio('2:1')).toBeInViewport({ ratio: 1 })
  const hitArea = (await ratio('2:1').boundingBox())!
  expect(Math.min(hitArea.width, hitArea.height)).toBeGreaterThanOrEqual(44)
  await ratio('2:1').press('Enter')
  await expect(ratio('2:1')).toHaveAttribute('aria-pressed', 'true')
  await expect
    .poll(async () => {
      const [first, second] = await tracks()
      return first! / second!
    })
    .toBeCloseTo(2, 1)
  expect(await state()).toEqual(before)
  await panel.getByRole('button', { name: 'View original', exact: true }).press('Enter')
  await expect
    .poll(async () => {
      const [first, second] = await tracks()
      return first! / second!
    })
    .toBeCloseTo(1, 1)
  await panel.getByRole('button', { name: 'Back to preview', exact: true }).press('Enter')
  await expect(ratio('2:1')).toHaveAttribute('aria-pressed', 'true')
  await form.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  expect(await state()).toEqual(before)

  await columns.press('Enter')
  await ratio('1:2').press('Enter')
  await expect(ratio('1:2')).toHaveAttribute('aria-pressed', 'true')
  await apply.press('Enter')
  await expect(form).toBeHidden()
  const saved = await state()
  expect(saved.style).toEqual(before.style)
  expect(saved.responsiveStyles?.mobile).toEqual({
    'row-gap': '10px',
    'grid-template-columns': 'minmax(0, 1fr) minmax(0, 2fr)',
  })
  await expect(grid).toHaveCSS('column-gap', '12px')
  await expect(grid).toHaveCSS('row-gap', '10px')
  await columns.press('Enter')
  await expect(ratio('1:2')).toBeFocused()
  await expect(ratio('1:2')).toHaveAttribute('aria-pressed', 'true')
  await form.getByText('Precise column width', { exact: true }).click()
  const preciseWidth = form.getByRole('spinbutton', { name: 'Width (px)', exact: true })
  await expect(preciseWidth).toBeInViewport({ ratio: 1 })
  expect((await preciseWidth.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  await expect(ratio('1:2')).toBeHidden()
  const previewHeight = async () =>
    (await page.locator('iframe[title="Canvas"]').boundingBox())?.height
  await expect.poll(previewHeight).toBeGreaterThan(220)
  await expect(frame.locator('[data-sigil-id="session-0"]')).toBeInViewport({ ratio: 0.25 })
  const requested = Math.round((await tracks())[0]!) + 8
  await preciseWidth.fill(String(requested))
  await preciseWidth.press('Enter')
  await expect.poll(async () => (await tracks())[0]).toBeCloseTo(requested, 1)
  expect(await state()).toEqual(saved)
  await panel.getByRole('button', { name: 'View original', exact: true }).press('Enter')
  await expect.poll(previewHeight).toBeGreaterThan(220)
  await expect.poll(async () => (await tracks())[0]).not.toBeCloseTo(requested, 1)
  await panel.getByRole('button', { name: 'Back to preview', exact: true }).press('Enter')
  await expect.poll(async () => (await tracks())[0]).toBeCloseTo(requested, 1)
  await preciseWidth.press('Escape')
  await expect(page.locator('.sigil-sdk-settings')).toBeVisible()
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect(await state()).toEqual(before)
  expect(errors).toEqual([])
})

test('SDK grid dividers redistribute adjacent columns at editing zoom and undo as one step', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'track-grid',
          type: 'section',
          style: {
            display: 'grid',
            'grid-template-columns': 'repeat(3, minmax(0, 1fr))',
            'column-gap': '12px',
            'row-gap': '16px',
            padding: '8px',
          },
          children: ['Morning', 'Noon', 'Evening'].map((content, index) => ({
            id: `track-card-${index}`,
            type: 'text',
            tagName: 'p',
            content,
            style: { margin: '0', 'min-height': '90px' },
          })),
        },
      ],
    })
    engine.select('track-grid')
  })
  const grid = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="track-grid"]')
  const tracks = () =>
    grid.evaluate((element) =>
      getComputedStyle(element).gridTemplateColumns.split(/\s+/).map(parseFloat),
    )
  const state = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  await page.getByRole('combobox', { name: 'Editing zoom', exact: true }).selectOption('1.5')
  await expect(page.locator('.sigil-canvas-viewport')).toHaveAttribute('data-viewport-scale', '1.5')
  const baseline = await tracks()
  expect(baseline).toHaveLength(3)
  const before = await state()

  const columns = page.getByRole('toolbar', { name: 'Component actions' }).getByRole('button', {
    name: 'Adjust grid columns',
    exact: true,
  })
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const form = panel.getByRole('form', { name: 'Adjust grid columns', exact: true })
  const first = page.getByRole('slider', { name: 'Resize columns 1 and 2', exact: true })
  const second = page.getByRole('slider', { name: 'Resize columns 2 and 3', exact: true })
  async function dragFirst() {
    await expect(first).toBeInViewport({ ratio: 1 })
    const box = (await first.boundingBox())!
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    expect(
      await first.evaluate(
        (element, { x, y }) => element.contains(element.ownerDocument.elementFromPoint(x, y)),
        start,
      ),
    ).toBe(true)
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(start.x + 36, start.y, { steps: 4 })
  }
  const firstChange = async () => (await tracks())[0]! - baseline[0]!
  await columns.press('Enter')
  await expect(second).toBeInViewport({ ratio: 1 })
  await dragFirst()
  await expect.poll(firstChange).toBeCloseTo(24, 0)
  expect((await tracks())[1]! - baseline[1]!).toBeCloseTo(-24, 0)
  expect((await tracks())[2]!).toBeCloseTo(baseline[2]!, 1)
  expect(await state()).toEqual(before)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(form).toBeVisible()
  await expect.poll(tracks).toEqual(baseline)

  await dragFirst()
  await page.mouse.up()
  await first.press('Shift+ArrowRight')
  await expect.poll(firstChange).toBeCloseTo(34, 0)
  await panel.getByRole('button', { name: 'View original', exact: true }).press('Enter')
  await expect(first).toBeHidden()
  await expect.poll(tracks).toEqual(baseline)
  await panel.getByRole('button', { name: 'Back to preview', exact: true }).press('Enter')
  await expect(first).toBeVisible()
  await expect.poll(firstChange).toBeCloseTo(34, 0)
  await form.getByRole('button', { name: 'Apply columns', exact: true }).press('Enter')
  await expect(first).toBeHidden()
  await expect.poll(firstChange).toBeCloseTo(34, 0)
  const readGrid = async () => (await state()).root.children!.find(({ id }) => id === 'track-grid')!
  const saved = await readGrid()
  expect(saved.responsiveStyles?.mobile?.['grid-template-columns']).toMatch(/minmax\(0, .+fr\)/)
  expect(saved.style?.['grid-template-columns']).toBe('repeat(3, minmax(0, 1fr))')
  await expect(grid).toHaveCSS('column-gap', '12px')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect(await state()).toEqual(before)

  await columns.press('Enter')
  await form.getByRole('button', { name: 'Automatic columns', exact: true }).press('Enter')
  await expect(first).toBeHidden()
  await expect(second).toBeHidden()
  expect(errors).toEqual([])
})

test('SDK grid dividers resize fixed and flexible columns and preview exact widths', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const setGrid = (tracks: string, alignment: string) =>
    page.evaluate(
      ({ tracks, alignment }) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'fixed-grid',
              type: 'section',
              style: {
                display: 'grid',
                width: '500px',
                'column-gap': '10px',
                'grid-template-columns': tracks,
                'justify-content': alignment,
              },
              children: [1, 2, 3].map((column) => ({
                id: `fixed-card-${column}`,
                type: 'section',
                style: { 'min-height': '100px' },
              })),
            },
          ],
        })
        engine.select('fixed-grid')
      },
      { tracks, alignment },
    )
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const grid = frame.locator('[data-sigil-id="fixed-grid"]')
  const sizes = () =>
    grid.evaluate((element) =>
      getComputedStyle(element).gridTemplateColumns.split(/\s+/).map(parseFloat),
    )
  const authoredTracks = () =>
    page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      return engine.getTree().children?.find(({ id }) => id === 'fixed-grid')?.style?.[
        'grid-template-columns'
      ]
    })
  const edit = page.getByRole('toolbar', { name: 'Component actions' }).getByRole('button', {
    name: 'Adjust grid columns',
    exact: true,
  })
  const form = page.getByRole('form', { name: 'Adjust grid columns', exact: true })
  const apply = form.getByRole('button', { name: 'Apply columns', exact: true })
  const first = page.getByRole('slider', { name: 'Resize columns 1 and 2', exact: true })
  const readout = first.locator('.sigil-grid-track-readout')

  const mixed = '120px minmax(0px, 1fr) minmax(0px, 1fr)'
  await setGrid(mixed, 'normal')
  await expect.poll(sizes).toEqual([120, 180, 180])
  await edit.press('Enter')
  await expect(first).toBeInViewport({ ratio: 1 })
  const box = (await first.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await expect(readout).toHaveText('120 px and 180 px')
  await expect(readout).toBeVisible()
  await page.mouse.down()
  await page.mouse.move(x + 30, y, { steps: 4 })
  await expect(readout).toBeVisible()
  await expect(readout).toHaveText('150 px and 150 px')
  await expect(first).toHaveAttribute('aria-valuetext', '150 px and 150 px')
  expect((await sizes())[2]).toBeCloseTo(180, 1)
  expect(await authoredTracks()).toBe(mixed)
  await page.mouse.up()
  await apply.press('Enter')
  expect(await authoredTracks()).toBe('150px minmax(0, 0.833333fr) minmax(0px, 1fr)')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect(await authoredTracks()).toBe(mixed)

  await setGrid('100px 140px 70px', 'space-between')
  await edit.press('Enter')
  await expect(first).toBeInViewport({ ratio: 1 })
  const divider = (await first.boundingBox())!
  const leading = (await frame.locator('[data-sigil-id="fixed-card-1"]').boundingBox())!
  const following = (await frame.locator('[data-sigil-id="fixed-card-2"]').boundingBox())!
  expect(divider.x + divider.width / 2).toBeCloseTo(
    (leading.x + leading.width + following.x) / 2,
    0,
  )
  await first.press('Shift+ArrowRight')
  await expect(readout).toBeVisible()
  await expect(readout).toHaveText('110 px and 130 px')
  await apply.press('Enter')
  expect(await authoredTracks()).toBe('110px 130px 70px')
  await expect(grid).toHaveCSS('justify-content', 'space-between')
  await expect(grid).toHaveCSS('column-gap', '10px')

  await edit.press('Enter')
  const precision = form.getByText('Precise column width', { exact: true })
  const column = form.getByRole('combobox', { name: 'Column', exact: true })
  const width = form.getByRole('spinbutton', { name: 'Width (px)', exact: true })
  await precision.click()
  await column.selectOption({ label: 'Column 3' })
  await expect(width).toHaveValue('70')
  await width.fill('999')
  await width.press('Enter')
  await expect(form.getByRole('alert')).toHaveText('Enter a width from 24 to 176 px.')
  await expect(width).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()
  expect(await sizes()).toEqual([110, 130, 70])

  await width.fill('95.5')
  await form.getByRole('button', { name: 'Preview width', exact: true }).click()
  await expect.poll(sizes).toEqual([110, 104.5, 95.5])
  await expect(form.getByRole('note')).toHaveText(
    'Column 2 adjusts with it and is currently 104.5 px.',
  )
  expect(await authoredTracks()).toBe('110px 130px 70px')
  await page.getByRole('button', { name: 'View original', exact: true }).press('Enter')
  await expect.poll(sizes).toEqual([110, 130, 70])
  await page.getByRole('button', { name: 'Back to preview', exact: true }).press('Enter')
  await expect(width).toHaveValue('95.5')
  await width.fill('100')
  await expect(apply).toBeDisabled()
  await precision.click()
  await expect(apply).toBeEnabled()
  await apply.press('Enter')
  expect(await authoredTracks()).toBe('110px 104.5px 95.5px')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect(await authoredTracks()).toBe('110px 130px 70px')

  await edit.press('Enter')
  await form.getByRole('button', { name: 'Automatic columns', exact: true }).press('Enter')
  await expect(precision).toBeHidden()
  expect(errors).toEqual([])
})

test('the SDK previews retained empty grid columns without changing the authored minimum', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1420, height: 850 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const grid = frame.locator('[data-sigil-id="agenda"]')
  await expect(grid).toBeVisible()
  const originalTracks = 'repeat(auto-fit, minmax(100px, 1fr))'
  await page.evaluate((tracks) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', {
      children: [
        { id: 'grid-card-a', type: 'section', style: { height: '32px' } },
        { id: 'grid-card-b', type: 'section', style: { height: '32px' } },
      ],
      style: {
        display: 'grid',
        width: '520px',
        'max-width': '100%',
        padding: '0',
        gap: '12px',
        'grid-template-columns': tracks,
      },
    })
    engine.select('agenda')
  }, originalTracks)
  const readTree = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree())
  const cardWidth = () =>
    frame
      .locator('[data-sigil-id="grid-card-a"]')
      .evaluate((el) => el.getBoundingClientRect().width)
  const trigger = page
    .getByRole('toolbar', { name: 'Component actions', exact: true })
    .getByRole('button', { name: 'Adjust grid columns', exact: true })
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const form = panel.getByRole('form', { name: 'Adjust grid columns', exact: true })
  const mode = form.getByRole('combobox', { name: 'Empty columns', exact: true })
  const minimum = form.getByRole('spinbutton', { name: 'Minimum column width', exact: true })
  const apply = form.getByRole('button', { name: 'Apply columns', exact: true })
  const original = panel.getByRole('button', { name: 'View original', exact: true })
  const preview = panel.getByRole('button', { name: 'Back to preview', exact: true })
  const custom = form.getByRole('textbox', { name: 'Custom track sizes', exact: true })
  const originalNode = await readTree()
  await expect.poll(cardWidth).toBeGreaterThan(220)
  const expandedWidth = await cardWidth()
  await trigger.press('Enter')
  await expect(mode).toHaveValue('auto-fit')
  await expect(minimum).toHaveValue('100')
  await expect(apply).toBeDisabled()
  await mode.selectOption({ label: 'Keep empty columns' })
  await expect.poll(cardWidth).toBeLessThan(expandedWidth * 0.6)
  const retainedWidth = await cardWidth()
  expect(await readTree()).toEqual(originalNode)
  await original.press('Enter')
  await expect.poll(cardWidth).toBe(expandedWidth)
  await preview.press('Enter')
  await expect(mode).toHaveValue('auto-fill')
  await expect.poll(cardWidth).toBe(retainedWidth)

  await form.getByRole('button', { name: 'Custom CSS', exact: true }).press('Enter')
  const retainedTracks = 'repeat(auto-fill, minmax(100px, 1fr))'
  await expect(custom).toHaveValue(retainedTracks)
  await expect(mode).toBeHidden()
  await form.getByRole('button', { name: 'Automatic columns', exact: true }).press('Enter')
  await expect(mode).toHaveValue('auto-fill')
  await minimum.fill('0')
  await mode.selectOption('auto-fit')
  await expect(apply).toBeDisabled()
  await expect(form.getByRole('alert')).toHaveText('Enter a column width greater than zero.')
  await minimum.fill('100')
  await expect(mode).toHaveValue('auto-fit')
  await expect.poll(cardWidth).toBe(expandedWidth)
  await mode.selectOption('auto-fill')
  await apply.press('Enter')
  const generated = 'repeat(auto-fill, minmax(min(100%, 100px), 1fr))'
  expect((await readTree()).style).toEqual({
    ...originalNode.style,
    'grid-template-columns': generated,
  })
  await expect.poll(cardWidth).toBe(retainedWidth)
  const run = (id: string) =>
    page.evaluate(
      (id) => (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(id),
      id,
    )
  expect(await run('undo')).toBe(true)
  expect(await readTree()).toEqual(originalNode)
  await expect.poll(cardWidth).toBe(expandedWidth)
  expect(await run('redo')).toBe(true)
  await expect.poll(cardWidth).toBe(retainedWidth)

  await page.setViewportSize({ width: 320, height: 700 })
  expect(await run('adjust-grid-columns')).toBe(true)
  await expect(mode).toHaveValue('auto-fill')
  await expect(mode).toBeInViewport({ ratio: 1 })
  expect((await mode.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await form.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  expect(
    await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML()),
  ).toContain(generated)
  expect(errors).toEqual([])
})

test('the SDK builds grid rows on the canvas and keeps both track axes in one draft', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 820 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const grid = frame.locator('[data-sigil-id="agenda"]')
  const card = frame.locator('[data-sigil-id="session-0"]')
  await expect(grid).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', {
      style: { display: 'grid', 'grid-template': '40px / repeat(2, minmax(0, 1fr))', gap: '8px' },
      responsiveStyles: {
        mobile: { 'grid-template-columns': 'repeat(3, minmax(0, 1fr))', 'row-gap': '12px' },
      },
    })
    engine.select('agenda')
  })
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  const toolbar = page.getByRole('toolbar', { name: 'Component actions', exact: true })
  const open = toolbar.getByRole('button', { name: 'Adjust grid columns', exact: true })
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const form = panel.getByRole('form', { name: 'Adjust grid columns', exact: true })
  const showRows = form.getByText('Grid rows', { exact: true })
  const count = form.getByRole('combobox', { name: 'Row count', exact: true })
  const minimum = form.getByRole('spinbutton', { name: 'Minimum row height (px)', exact: true })
  const custom = form.getByRole('textbox', { name: 'Custom row sizes', exact: true })
  const applyGrid = form.getByRole('button', { name: 'Apply grid layout', exact: true })
  const applyRows = form.getByRole('button', { name: 'Apply rows', exact: true })
  const read = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
  const tracks = () =>
    grid.evaluate((element) => {
      const { gridTemplateColumns, gridTemplateRows } = getComputedStyle(element)
      return {
        columns: gridTemplateColumns.split(' ').length,
        rows: gridTemplateRows.split(' ').map(parseFloat),
      }
    })
  const before = await read()
  const baseline = await tracks()
  expect(baseline.columns).toBe(3)
  expect(baseline.rows[0]).toBe(40)
  await open.press('Enter')
  await form.getByRole('button', { name: '2 columns', exact: true }).press('Enter')
  await showRows.click()
  await expect(
    panel.getByText('Mobile · Grid layout preview · 2 columns', { exact: true }),
  ).toBeVisible()
  await expect(count).toHaveValue('custom')
  await expect(custom).toHaveValue('40px')
  await expect(count).toBeInViewport({ ratio: 1 })
  await expect(grid).toBeInViewport({ ratio: 0.5 })
  await count.selectOption({ label: '3 rows' })
  const valid = await tracks()
  await minimum.fill('-1')
  await expect(form.getByRole('alert')).toContainText('Enter a positive height')
  await expect(applyGrid).toBeDisabled()
  expect(await tracks()).toEqual(valid)
  await showRows.click()
  await expect(applyGrid).toBeEnabled()
  await showRows.click()
  await expect(minimum).toHaveValue('')
  await count.selectOption({ label: 'Custom CSS' })
  await custom.fill('88px 104px 116px')
  await expect.poll(async () => (await tracks()).rows).toEqual([88, 104, 116])
  await count.selectOption({ label: '3 rows' })
  await minimum.fill('84')
  await expect.poll(async () => Math.min(...(await tracks()).rows)).toBeGreaterThanOrEqual(84)
  await form.getByRole('button', { name: 'Fix current row heights', exact: true }).press('Enter')
  const rowHandle = page.getByRole('slider', { name: 'Resize rows 1 and 2', exact: true })
  await expect(rowHandle).toBeInViewport({ ratio: 1 })
  expect((await rowHandle.boundingBox())?.height).toBeGreaterThanOrEqual(43.999)
  const firstHeight = (await tracks()).rows[0]!
  await rowHandle.press('Shift+ArrowDown')
  await expect.poll(async () => (await tracks()).rows[0]).toBeCloseTo(firstHeight + 10, 1)
  await count.selectOption({ label: '3 rows' })
  await minimum.fill('84')
  expect(await read()).toEqual(before)
  await panel.getByRole('button', { name: 'View original', exact: true }).press('Enter')
  await expect.poll(tracks).toEqual(baseline)
  await panel.getByRole('button', { name: 'Back to preview', exact: true }).press('Enter')
  await expect(minimum).toHaveValue('84')
  await expect.poll(async () => (await tracks()).columns).toBe(2)
  await applyGrid.press('Enter')
  const combined = await read()
  expect(combined.root.style).toEqual(before.root.style)
  expect(combined.root.responsiveStyles?.mobile).toEqual({
    'grid-template-columns': 'repeat(2, minmax(0, 1fr))',
    'grid-template-rows': 'repeat(3, minmax(84px, auto))',
    'row-gap': '12px',
  })

  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('session-0'),
  )
  await toolbar.getByRole('button', { name: 'Adjust column span', exact: true }).press('Enter')
  await panel.getByText('Row placement', { exact: true }).click()
  await panel
    .getByRole('combobox', { name: 'Start row', exact: true })
    .selectOption({ label: 'Row 3' })
  await expect(card).toHaveCSS('grid-row-start', '3')
  await panel.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  expect(await read()).toEqual(combined)

  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('agenda'),
  )
  await open.press('Enter')
  await showRows.click()
  await expect(count).toHaveValue('3')
  await expect(minimum).toHaveValue('84')
  await form.getByRole('button', { name: 'Preview inherited rows', exact: true }).press('Enter')
  await expect.poll(async () => (await tracks()).rows[0]).toBe(40)
  expect((await tracks()).columns).toBe(2)
  await applyRows.press('Enter')
  const restored = await read()
  expect(restored.root.responsiveStyles?.mobile).toEqual({
    'grid-template-columns': 'repeat(2, minmax(0, 1fr))',
    'row-gap': '12px',
  })
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect(await read()).toEqual(combined)
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect(await read()).toEqual(before)
  expect(errors).toEqual([])
})

test('SDK grid row dividers resize fixed and flexible tracks at editing zoom', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const grid = frame.locator('[data-sigil-id="resize-rows"]')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'resize-rows',
          type: 'section',
          style: {
            display: 'grid',
            width: '310px',
            height: '296px',
            'grid-template-columns': 'repeat(2, minmax(0, 1fr))',
            'grid-template-rows': 'repeat(3, minmax(72px, auto))',
            'row-gap': '10px',
            'column-gap': '8px',
            'align-content': 'space-between',
          },
          children: Array.from({ length: 6 }, (_, i) => ({
            id: `resize-row-card-${i}`,
            type: 'section',
          })),
        },
      ],
    })
    engine.select('resize-rows')
  })
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  await page.getByRole('combobox', { name: 'Editing zoom', exact: true }).selectOption('1.5')
  const state = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
  const sizes = () =>
    grid.evaluate((element) =>
      getComputedStyle(element).gridTemplateRows.split(/\s+/).map(parseFloat),
    )
  const open = page
    .getByRole('toolbar', { name: 'Component actions' })
    .getByRole('button', { name: 'Adjust grid columns', exact: true })
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const form = panel.getByRole('form', { name: 'Adjust grid columns', exact: true })
  const showRows = form.getByText('Grid rows', { exact: true })
  const apply = form.getByRole('button', { name: 'Apply rows', exact: true })
  const divider = page.getByRole('slider', { name: 'Resize rows 1 and 2', exact: true })
  const readout = divider.locator('.sigil-grid-track-readout')
  const css = form.getByRole('textbox', { name: 'Custom row sizes', exact: true })
  const before = await state()
  const baseline = await sizes()
  expect(baseline).toHaveLength(3)
  expect(Math.min(...baseline)).toBeGreaterThan(72)
  const [top, middle, bottom] = baseline as [number, number, number]
  const dragged = [top + 20, middle - 20, bottom]
  const nudged = [top + 10, middle - 10, bottom]
  const rowCss = (values: number[]) => values.map((size) => `${size}px`).join(' ')
  await open.press('Enter')
  await showRows.click()
  await expect(divider).toBeHidden()
  await form.getByRole('button', { name: 'Fix current row heights', exact: true }).click()
  await expect(css).toHaveValue(rowCss(baseline))
  await expect(divider).toHaveAttribute('aria-orientation', 'vertical')
  await expect(divider).toBeInViewport({ ratio: 1 })
  const [handleBox, firstCard, secondCard] = await Promise.all([
    divider.boundingBox(),
    frame.locator('[data-sigil-id="resize-row-card-0"]').boundingBox(),
    frame.locator('[data-sigil-id="resize-row-card-2"]').boundingBox(),
  ])
  expect(handleBox!.height).toBeGreaterThanOrEqual(43.5)
  expect(handleBox!.y + handleBox!.height / 2).toBeCloseTo(
    (firstCard!.y + firstCard!.height + secondCard!.y) / 2,
    0,
  )
  const drag = async () => {
    const box = (await divider.boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y + 30, { steps: 4 })
    await expect(readout).toBeVisible()
    await expect(readout).toHaveText(
      `${Math.round(dragged[0]!)} px and ${Math.round(dragged[1]!)} px`,
    )
    expect(await sizes()).toEqual(dragged)
  }
  await drag()
  expect(await state()).toEqual(before)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(css).toHaveValue(rowCss(baseline))
  await drag()
  await page.mouse.up()
  await divider.press('Shift+ArrowUp')
  await expect(css).toHaveValue(rowCss(nudged))
  await panel.getByRole('button', { name: 'View original', exact: true }).press('Enter')
  await expect(divider).toBeHidden()
  await expect.poll(sizes).toEqual(baseline)
  await panel.getByRole('button', { name: 'Back to preview', exact: true }).press('Enter')
  await expect.poll(sizes).toEqual(nudged)
  await apply.press('Enter')
  const saved = (await state()).root.children?.find(({ id }) => id === 'resize-rows')
  expect(saved?.responsiveStyles?.mobile).toEqual({ 'grid-template-rows': rowCss(nudged) })
  await expect(grid).toHaveCSS('row-gap', '10px')
  await expect(grid).toHaveCSS('align-content', 'space-between')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect(await state()).toEqual(before)

  await open.press('Enter')
  await showRows.click()
  await form
    .getByRole('combobox', { name: 'Row count', exact: true })
    .selectOption({ label: 'Custom CSS' })
  await css.fill('repeat(3, minmax(0, 1fr))')
  await expect.poll(sizes).toEqual([92, 92, 92])
  await divider.press('Shift+ArrowDown')
  await expect.poll(async () => (await sizes())[0]).toBeCloseTo(102, 1)
  await expect(readout).toHaveText('102 px and 82 px')
  expect((await sizes())[2]).toBeCloseTo(92, 1)
  await apply.press('Enter')
  const flex = (await state()).root.children?.find(({ id }) => id === 'resize-rows')
  expect(flex?.responsiveStyles?.mobile?.['grid-template-rows']).toMatch(
    /^minmax\(0, .+fr\) minmax\(0, .+fr\) minmax\(0(?:px)?, 1fr\)$/,
  )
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
  await expect(form.getByRole('combobox', { name: 'Start column', exact: true })).toBeDisabled()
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

test('the SDK previews a grid item start column and preserves its span and row on Mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 820 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const card = frame.locator('[data-sigil-id="session-0"]')
  await expect(card).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', {
      style: { display: 'grid', 'grid-template-columns': 'repeat(4, minmax(0, 1fr))', gap: '12px' },
    })
    engine.update('session-0', { style: { 'grid-area': '2 / 1 / auto / 3' } })
    engine.select('session-0')
  })
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  const open = page.getByRole('toolbar', { name: 'Component actions' }).getByRole('button', {
    name: 'Adjust column span',
    exact: true,
  })
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const form = panel.getByRole('form', { name: 'Adjust column span', exact: true })
  const start = form.getByRole('combobox', { name: 'Start column', exact: true })
  const apply = form.getByRole('button', { name: 'Apply span', exact: true })
  const document = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
  const bounds = () =>
    card.evaluate((element) => {
      const { left, width } = element.getBoundingClientRect()
      return { left, width }
    })
  const before = await document()
  const originalBounds = await bounds()
  await open.press('Enter')
  await expect(start).toBeFocused()
  await expect(start).toHaveValue('1')
  expect((await start.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  await expect(start.locator('option')).toHaveText([
    'Automatic',
    'Column 1',
    'Column 2',
    'Column 3',
  ])
  await expect(apply).toBeDisabled()
  await start.selectOption({ label: 'Column 3' })
  await expect(card).toHaveCSS('grid-column-start', '3')
  await expect(card).toHaveCSS('grid-column-end', 'span 2')
  await expect(card).toHaveCSS('grid-row-start', '2')
  await expect(card).toBeInViewport({ ratio: 0.9 })
  const [panelBox, cardBox] = await Promise.all([panel.boundingBox(), card.boundingBox()])
  expect(cardBox!.y).toBeGreaterThanOrEqual(panelBox!.y + panelBox!.height)
  const previewBounds = await bounds()
  expect(previewBounds.left).toBeGreaterThan(originalBounds.left + 80)
  expect(previewBounds.width).toBeCloseTo(originalBounds.width, 1)
  expect(await document()).toEqual(before)

  await panel.getByRole('button', { name: 'View original', exact: true }).press('Enter')
  await expect(card).toHaveCSS('grid-column-start', '1')
  await panel.getByRole('button', { name: 'Back to preview', exact: true }).press('Enter')
  await expect(start).toHaveValue('3')
  await expect(card).toHaveCSS('grid-column-start', '3')
  await start.selectOption({ label: 'Automatic' })
  await expect(card).toHaveCSS('grid-column-start', 'span 2')
  await expect(card).toHaveCSS('grid-row-start', '2')
  await start.selectOption({ label: 'Column 1' })
  await expect(apply).toBeDisabled()
  await expect(card).toHaveCSS('grid-column-end', '3')
  await start.selectOption({ label: 'Column 3' })
  await start.press('Escape')
  await expect(page.locator('.sigil-sdk-settings')).toBeVisible()
  await expect(card).toHaveCSS('grid-column-start', '1')
  expect(await document()).toEqual(before)

  await open.press('Enter')
  await start.selectOption({ label: 'Column 3' })
  await apply.press('Enter')
  const saved = await document()
  const savedItem = saved.root.children?.find(({ id }) => id === 'session-0')
  expect(savedItem?.style).toEqual(
    before.root.children?.find(({ id }) => id === 'session-0')?.style,
  )
  expect(savedItem?.responsiveStyles?.mobile).toEqual({ 'grid-column': '3 / span 2' })
  expect(saved.root.children?.map(({ id }) => id)).toEqual(
    before.root.children?.map(({ id }) => id),
  )
  await expect(card).toHaveCSS('grid-column-start', '3')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect(await document()).toEqual(before)
  expect(errors).toEqual([])
})

test('the SDK previews grid row and column placement together with scoped inheritance', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 820 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const item = frame.locator('[data-sigil-id="session-0"]')
  await expect(item).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', {
      style: {
        display: 'grid',
        'grid-template-columns': 'repeat(4, minmax(0, 1fr))',
        'grid-template-rows': 'repeat(4, 68px)',
        gap: '8px',
      },
    })
    engine.update('session-0', { style: { 'grid-area': '1 / 1 / 2 / 2' } })
    engine.select('session-0')
  })
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  const open = page.getByRole('toolbar', { name: 'Component actions' }).getByRole('button', {
    name: 'Adjust column span',
    exact: true,
  })
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const form = panel.getByRole('form', { name: 'Adjust column span', exact: true })
  const showRows = form.getByText('Row placement', { exact: true })
  const column = form.getByRole('combobox', { name: 'Start column', exact: true })
  const row = form.getByRole('combobox', { name: 'Start row', exact: true })
  const rowSpan = form.getByRole('button', { name: 'Span 2 rows', exact: true })
  const apply = form.getByRole('button', { name: 'Apply placement', exact: true })
  const inheritRows = form.getByRole('button', { name: 'Preview inherited rows', exact: true })
  const document = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
  const savedItem = async () =>
    (await document()).root.children?.find(({ id }) => id === 'session-0')
  const undo = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())

  const before = await document()
  await open.press('Enter')
  await expect(row).toBeHidden()
  await column.selectOption({ label: 'Column 3' })
  await showRows.click()
  await expect(row).toHaveValue('1')
  await rowSpan.press('Enter')
  await expect(row.locator('option')).toHaveText(['Automatic', 'Row 1', 'Row 2', 'Row 3'])
  await row.selectOption({ label: 'Row 3' })
  await expect(item).toHaveCSS('grid-row-start', '3')
  await expect(item).toHaveCSS('grid-row-end', 'span 2')
  await expect(item).toHaveCSS('grid-column-start', '3')
  await expect(item).toBeInViewport({ ratio: 0.75 })
  expect(await document()).toEqual(before)
  await panel.getByRole('button', { name: 'View original', exact: true }).press('Enter')
  await expect(item).toHaveCSS('grid-row-start', '1')
  await expect(item).toHaveCSS('grid-column-start', '1')
  await panel.getByRole('button', { name: 'Back to preview', exact: true }).press('Enter')
  await expect(row).toHaveValue('3')
  await expect(column).toHaveValue('3')
  await apply.press('Enter')
  const both = await document()
  expect((await savedItem())?.responsiveStyles?.mobile).toEqual({
    'grid-column': '3 / span 1',
    'grid-row': '3 / span 2',
  })
  expect((await savedItem())?.style?.['grid-area']).toBe('1 / 1 / 2 / 2')
  await undo()
  expect(await document()).toEqual(before)
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.redo())

  await open.press('Enter')
  await showRows.click()
  await inheritRows.press('Enter')
  await expect(item).toHaveCSS('grid-row-start', '1')
  await expect(item).toHaveCSS('grid-column-start', '3')
  await column.selectOption({ label: 'Column 2' })
  await expect(item).toHaveCSS('grid-row-start', '1')
  await expect(item).toHaveCSS('grid-column-start', '2')
  expect(await document()).toEqual(both)
  await apply.press('Enter')
  expect((await savedItem())?.responsiveStyles?.mobile).toEqual({ 'grid-column': '2 / span 1' })
  await undo()
  expect(await document()).toEqual(both)

  await open.press('Enter')
  await showRows.click()
  await form
    .getByRole('button', { name: 'Preview inherited placement', exact: true })
    .press('Enter')
  await inheritRows.press('Enter')
  await expect(item).toHaveCSS('grid-row-start', '1')
  await expect(item).toHaveCSS('grid-column-start', '1')
  await apply.press('Enter')
  expect((await savedItem())?.responsiveStyles?.mobile).toBeUndefined()

  await frame.locator('head').evaluate((head) => {
    const style = head.ownerDocument.createElement('style')
    style.textContent = '[data-sigil-id="session-0"] { grid-row-end: 2 !important; }'
    head.append(style)
  })
  await open.press('Enter')
  await showRows.click()
  await expect(rowSpan).toBeDisabled()
  await expect(row).toBeDisabled()
  await expect(form.getByRole('note')).toHaveText('Page styles control this row placement.')
  await column.selectOption({ label: 'Column 3' })
  await expect(item).toHaveCSS('grid-column-start', '3')
  await expect(item).toHaveCSS('grid-row-end', '2')
  await form.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  await expect(item).toHaveCSS('grid-column-start', '1')
  expect(errors).toEqual([])
})

test('the SDK previews a two-axis grid move from the position map with pointer and keyboard', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 820 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const item = frame.locator('[data-sigil-id="session-0"]')
  await expect(item).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', {
      style: {
        display: 'grid',
        'grid-template-columns': 'repeat(4, minmax(0, 1fr))',
        'grid-template-rows': 'repeat(4, 64px)',
        gap: '8px',
      },
    })
    engine.update('session-0', { style: { 'grid-area': '1 / 1 / 3 / 3' } })
    engine.select('session-0')
  })
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  const open = page.getByRole('toolbar', { name: 'Component actions' }).getByRole('button', {
    name: 'Adjust column span',
    exact: true,
  })
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const form = panel.getByRole('form', { name: 'Adjust column span', exact: true })
  const summary = form.locator('summary').filter({ hasText: 'Grid position map' })
  const map = form.getByRole('group', { name: 'Grid position map', exact: true })
  const cell = (row: number, column: number) =>
    map.getByRole('button', {
      name: `Row ${row}, column ${column}`,
      exact: true,
    })
  const document = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
  const before = await document()
  await open.press('Enter')
  await summary.click()
  await expect(map).toBeVisible()
  await expect(
    panel.getByText('Mobile · Grid placement preview · 4 columns', { exact: true }),
  ).toBeVisible()
  await expect(cell(1, 1)).toHaveAttribute('aria-pressed', 'true')
  await expect(cell(4, 1)).toBeDisabled()
  await expect(cell(1, 4)).toBeDisabled()
  expect((await cell(1, 1).boundingBox())?.height).toBeGreaterThanOrEqual(44)
  await summary.press('Tab')
  await expect(cell(1, 1)).toBeFocused()
  await cell(1, 1).press('ArrowRight')
  await expect(cell(1, 2)).toBeFocused()
  await cell(1, 2).press('ArrowDown')
  await expect(cell(2, 2)).toBeFocused()
  await expect(item).toHaveCSS('grid-row-start', '1')
  await cell(2, 2).press('Enter')
  await expect(cell(2, 2)).toHaveAttribute('aria-pressed', 'true')
  await expect(map.locator('[data-covered]')).toHaveCount(4)
  await expect(item).toHaveCSS('grid-column-start', '2')
  await expect(item).toHaveCSS('grid-row-start', '2')
  await expect(item).toHaveCSS('grid-column-end', 'span 2')
  await expect(item).toHaveCSS('grid-row-end', 'span 2')
  await expect(item).toBeInViewport({ ratio: 0.75 })
  expect(await document()).toEqual(before)
  await panel.getByRole('button', { name: 'View original', exact: true }).press('Enter')
  await expect(item).toHaveCSS('grid-row-start', '1')
  await expect(item).toHaveCSS('grid-column-start', '1')
  await panel.getByRole('button', { name: 'Back to preview', exact: true }).press('Enter')
  await expect(cell(2, 2)).toHaveAttribute('aria-pressed', 'true')
  await cell(3, 2).click()
  await expect(item).toHaveCSS('grid-row-start', '3')
  await cell(3, 2).press('Escape')
  await expect(form).toBeHidden()
  expect(await document()).toEqual(before)
  await expect(item).toHaveCSS('grid-row-start', '1')

  await open.press('Enter')
  await summary.click()
  await cell(3, 2).click()
  await form.getByRole('button', { name: 'Apply placement', exact: true }).press('Enter')
  const saved = (await document()).root.children?.find(({ id }) => id === 'session-0')
  expect(saved?.responsiveStyles?.mobile).toEqual({
    'grid-column': '2 / span 2',
    'grid-row': '3 / span 2',
  })
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect(await document()).toEqual(before)

  await open.press('Enter')
  await form.getByRole('button', { name: 'Full row', exact: true }).press('Enter')
  await summary.click()
  await expect(cell(2, 2)).toBeDisabled()
  await cell(3, 1).click()
  await expect(item).toHaveCSS('grid-column-end', '-1')
  await expect(item).toHaveCSS('grid-row-start', '3')
  await form.getByRole('button', { name: 'Apply placement', exact: true }).press('Enter')
  const fullRow = (await document()).root.children?.find(({ id }) => id === 'session-0')
  expect(fullRow?.responsiveStyles?.mobile).toEqual({
    'grid-column': '1 / -1',
    'grid-row': '3 / span 2',
  })
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect(await document()).toEqual(before)
  expect(errors).toEqual([])
})

test('the SDK maps occupied RTL grid cells and keeps intentional overlap possible', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 820 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const selected = frame.locator('[data-sigil-id="session-0"]')
  const pinned = frame.locator('[data-sigil-id="session-1"]')
  const marked = frame.locator('[data-sigil-grid-placement-overlap="preview"]')
  await expect(selected).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('agenda', {
      style: {
        display: 'grid',
        direction: 'rtl',
        'grid-template-columns': '38px 52px 48px 44px',
        'grid-template-rows': 'repeat(4, 72px)',
        'min-height': '360px',
        'justify-content': 'space-between',
        'align-content': 'space-between',
        padding: '8px 12px',
        gap: '8px',
      },
    })
    engine.update('session-0', { style: { 'grid-area': '1 / 1 / 2 / 2' } })
    engine.update('session-1', { name: 'Pinned session', style: { 'grid-area': '3 / 3 / 4 / 4' } })
    engine.update('reserve-0', { style: { 'grid-area': '3 / 3 / 4 / 4', visibility: 'hidden' } })
    engine.select('session-0')
  })
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  const open = page.getByRole('toolbar', { name: 'Component actions' }).getByRole('button', {
    name: 'Adjust column span',
    exact: true,
  })
  const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
  const form = panel.getByRole('form', { name: 'Adjust column span', exact: true })
  const label = form.getByText('Grid position map', { exact: true })
  const map = form.getByRole('group', { name: 'Grid position map', exact: true })
  const cell = (row: number, column: number) =>
    map.getByRole('button', { name: `Row ${row}, column ${column}`, exact: true })
  const overlapCell = cell(3, 3)
  const freeCell = cell(2, 2)
  const status = form.getByRole('status')
  const apply = form.getByRole('button', { name: 'Apply placement', exact: true })
  const read = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
  const before = await read()
  await open.press('Enter')
  await label.click()
  await expect(status).toBeEmpty()
  await expect(map).toHaveAttribute('dir', 'rtl')
  await expect(cell(1, 2)).toHaveAccessibleDescription('Contains Workshop agenda')
  await expect(overlapCell).toHaveAttribute('data-occupied', '')
  await expect(overlapCell).toHaveAccessibleDescription('Contains Pinned session')
  await expect(freeCell).not.toHaveAttribute('data-occupied')
  await cell(3, 2).press('ArrowLeft')
  await expect(overlapCell).toBeFocused()
  await expect(form.getByText('Contains Pinned session', { exact: true })).toBeVisible()
  if (info.project.name === 'chromium')
    await info.attach('occupied-grid-cells-390', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await overlapCell.press('Enter')
  await expect(status).toHaveText('Overlaps Pinned session.')
  await expect(cell(1, 1)).toHaveAccessibleDescription('Contains Workshop agenda')
  await expect(marked).toHaveCount(1)
  await expect(pinned).toHaveCSS('outline-color', 'rgb(180, 83, 9)')
  await expect(apply).toBeEnabled()
  await expect(pinned).toBeInViewport({ ratio: 0.75 })
  expect(await read()).toEqual(before)
  expect(
    await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML()),
  ).not.toContain('data-sigil-grid-placement-overlap')

  await panel.getByRole('button', { name: 'View original', exact: true }).press('Enter')
  await expect(marked).toHaveCount(0)
  await expect(selected).toHaveCSS('grid-row-start', '1')
  await panel.getByRole('button', { name: 'Back to preview', exact: true }).press('Enter')
  await expect(status).toHaveText('Overlaps Pinned session.')
  await freeCell.click()
  await expect(status).toBeEmpty()
  await expect(marked).toHaveCount(0)
  await overlapCell.click()
  await expect(marked).toHaveCount(1)
  await form.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  await expect(marked).toHaveCount(0)
  expect(await read()).toEqual(before)

  await open.press('Enter')
  await label.click()
  await overlapCell.click()
  await expect(status).toHaveText('Overlaps Pinned session.')
  await apply.press('Enter')
  await expect(marked).toHaveCount(0)
  const saved = (await read()).root.children?.find(({ id }) => id === 'session-0')
  expect(saved?.responsiveStyles?.mobile).toEqual({
    'grid-column': '3 / span 1',
    'grid-row': '3 / span 1',
  })
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect(await read()).toEqual(before)
  expect(errors).toEqual([])
})

test.describe('swapping positions on a touch grid', () => {
  test.use({ viewport: { width: 390, height: 820 }, hasTouch: true })

  test('previews and swaps two explicit grid slots on Mobile in one undoable edit', async ({
    page,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const frame = page.frameLocator('iframe[title="Canvas"]')
    const morning = frame.locator('[data-sigil-id="session-0"]')
    const evening = frame.locator('[data-sigil-id="session-1"]')
    const locked = frame.locator('[data-sigil-id="reserve-0"]')
    await expect(morning).toBeVisible()
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('agenda', {
        style: {
          display: 'grid',
          'grid-template-columns': 'repeat(3, minmax(0, 1fr))',
          'grid-template-rows': 'repeat(4, 64px)',
          gap: '8px',
        },
      })
      engine.update('session-0', {
        name: 'Morning card',
        style: { 'grid-area': '1 / 1 / 2 / 3', 'background-color': '#dbeafe' },
      })
      engine.update('session-1', {
        name: 'Evening card',
        className: 'evening-card',
        style: { 'grid-area': '2 / 2 / 3 / 4', 'background-color': '#fef3c7' },
      })
      engine.update('reserve-0', {
        name: 'Locked card',
        style: { 'grid-area': '3 / 1 / 4 / 3' },
        locked: true,
      })
      engine.select('session-0')
    })
    await page.getByRole('button', { name: 'Mobile', exact: true }).tap()
    const open = page.getByRole('toolbar', { name: 'Component actions' }).getByRole('button', {
      name: 'Adjust column span',
      exact: true,
    })
    const panel = page.getByRole('group', { name: 'Layout guides', exact: true })
    const form = panel.getByRole('form', { name: 'Adjust column span', exact: true })
    const status = form.getByRole('status')
    const button = (name: string) => form.getByRole('button', { name, exact: true })
    const map = form.getByRole('group', { name: 'Grid position map', exact: true })
    const cell = (row: number, column: number) =>
      map.getByRole('button', { name: `Row ${row}, column ${column}`, exact: true })
    const swap = button('Preview swap with Evening card')
    const apply = button('Apply swap')
    const read = () =>
      page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
    const before = await read()
    const openMap = async () => {
      await open.tap()
      await form.locator('summary').filter({ hasText: 'Grid position map' }).tap()
    }
    const checkSlots = async (swapped: boolean) => {
      await expect(morning).toHaveCSS('grid-column-start', swapped ? '2' : '1')
      await expect(morning).toHaveCSS('grid-row-start', swapped ? '2' : '1')
      await expect(evening).toHaveCSS('grid-column-start', swapped ? '1' : '2')
      await expect(evening).toHaveCSS('grid-row-start', swapped ? '1' : '2')
      await expect(locked).toHaveCSS('grid-row-start', '3')
    }

    await openMap()
    await cell(3, 1).tap()
    await expect(status).toHaveText('Overlaps Locked card.')
    await expect(form.getByRole('button', { name: /Preview swap/ })).toHaveCount(0)
    await expect(button('Apply placement')).toBeEnabled()
    await cell(2, 2).tap()
    await expect(status).toHaveText('Overlaps Evening card.')
    await expect(swap).toBeVisible()
    expect((await swap.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    await swap.press('Enter')
    await checkSlots(true)
    await expect(map).toBeHidden()
    await expect(morning).toBeInViewport({ ratio: 0.8 })
    await expect(evening).toBeInViewport({ ratio: 0.8 })
    await expect(status).toBeEmpty()
    expect(await read()).toEqual(before)
    await panel.getByRole('button', { name: 'View original', exact: true }).press('Enter')
    await checkSlots(false)
    await expect(apply).toBeDisabled()
    await panel.getByRole('button', { name: 'Back to preview', exact: true }).tap()
    await checkSlots(true)
    await button('Move only the selected component').tap()
    await expect(map).toBeVisible()
    await expect(status).toHaveText('Overlaps Evening card.')
    await swap.tap()
    await apply.press('Escape')
    await expect(form).toBeHidden()
    await checkSlots(false)
    expect(await read()).toEqual(before)

    await openMap()
    await cell(2, 2).tap()
    await swap.tap()
    if (info.project.name === 'chromium') {
      const path = info.outputPath('grid-swap-390.png')
      await page.screenshot({ path, animations: 'disabled' })
      await info.attach('grid swap preview', { path, contentType: 'image/png' })
    }
    await apply.tap()
    await expect(form).toBeHidden()
    await checkSlots(true)
    const expected = structuredClone(before)
    for (const item of expected.root.children ?? []) {
      if (item.id !== 'session-0' && item.id !== 'session-1') continue
      const start = item.id === 'session-0' ? 2 : 1
      item.responsiveStyles = {
        ...item.responsiveStyles,
        mobile: { 'grid-column': `${start} / span 2`, 'grid-row': `${start} / span 1` },
      }
    }
    expect(await read()).toEqual(expected)
    await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
    await checkSlots(false)
    expect(await read()).toEqual(before)

    const installed = await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      const stylesheets = engine.toJSON().stylesheets
      return engine.updateStylesheets?.(stylesheets, [
        ...(stylesheets ?? []),
        {
          id: 'protect-evening-row',
          rules: '.evening-card { grid-row: 2 / span 1 !important }',
        },
      ])
    })
    expect(installed).toBe(true)
    const protectedDocument = await read()
    await openMap()
    await cell(2, 2).tap()
    await swap.tap()
    await expect(form.getByRole('alert')).toHaveText(
      'These positions could not be swapped. You can still apply the original move.',
    )
    await expect(button('Apply placement')).toBeEnabled()
    await expect(evening).toHaveCSS('grid-row-start', '2')
    await expect(evening).toHaveCSS('grid-column-start', '2')
    expect(await read()).toEqual(protectedDocument)
    await button('Cancel').tap()
    await checkSlots(false)
    expect(errors).toEqual([])
  })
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
  await expect(page.locator('[data-padding-handle="right"]')).toBeHidden()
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

test('drags on-canvas margins through zero and commits one responsive edit', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 840 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const session = page.frameLocator('iframe[title="Canvas"]').locator('[data-sigil-id="session-0"]')
  await expect(session).toBeVisible()
  const state = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('session-0', {
      style: { margin: '12px 14px 10px', 'min-height': '84px', background: '#e0f2fe' },
      responsiveStyles: { mobile: { 'margin-bottom': '8px' } },
    })
    engine.select('session-0')
  })
  const before = await state()
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  await expect(session).toHaveCSS('margin-bottom', '8px')
  await session.scrollIntoViewIfNeeded()
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
  await query.fill('Adjust margin')
  await query.press('Enter')
  const group = page.getByRole('group', { name: 'Adjust margin', exact: true })
  const value = group.getByRole('spinbutton', { name: 'Margin (px)' })
  const overlay = page.locator('[data-spacing-property="margin"]')
  const negative = overlay.locator('.sigil-padding-band[data-side="top"]')
  async function drag(side: 'top' | 'bottom', delta: number) {
    const handle = overlay.locator(`[data-padding-handle="${side}"]`)
    await expect(handle).toBeVisible()
    const bounds = (await handle.boundingBox())!
    const x = bounds.x + bounds.width / 2
    const y = bounds.y + bounds.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y + delta, { steps: 5 })
  }

  await drag('bottom', 18)
  await page.mouse.up()
  await expect(value).toHaveValue('26')
  await expect(session).toHaveCSS('margin-bottom', '26px')
  await drag('top', 22)
  await expect(value).toHaveValue('-10')
  await expect(negative).toHaveAttribute('data-negative', '')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(value).toHaveValue('12')
  await expect(session).toHaveCSS('margin-bottom', '26px')
  await drag('top', 16)
  await page.mouse.up()
  await expect(session).toHaveCSS('margin-top', '-4px')
  expect((await state()).root).toEqual(before.root)
  if (info.project.name === 'chromium')
    await page.screenshot({
      path: info.outputPath('live-margin-preview.png'),
      animations: 'disabled',
    })

  await group.getByRole('button', { name: 'Apply margin', exact: true }).press('Enter')
  await expect(group).toBeHidden()
  await expect(session).toHaveCSS('margin-bottom', '26px')
  await page.getByRole('button', { name: 'Desktop', exact: true }).press('Enter')
  await expect(session).toHaveCSS('margin-top', '12px')
  await expect(session).toHaveCSS('margin-bottom', '10px')
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  await expect(session).toHaveCSS('margin-top', '-4px')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(session).toHaveCSS('margin-bottom', '8px')
  expect((await state()).root).toEqual(before.root)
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
  const presets = form.getByRole('group', { name: 'Gap presets (px)', exact: true })
  const scope = presets.getByRole('combobox', { name: 'Apply presets to', exact: true })
  const zero = presets.getByRole('button', { name: '0 px', exact: true })
  const even = presets.getByRole('button', { name: '24 px', exact: true })
  await adjust.press('Enter')
  await expect(row).toBeFocused()
  await expect(scope).toHaveValue('both')
  await zero.press('Enter')
  await expect(zero).toHaveAttribute('aria-pressed', 'true')
  await expect(guides).toHaveCSS('row-gap', '0px')
  await expect(guides).toHaveCSS('column-gap', '0px')
  await even.press('Enter')
  await expect(even).toHaveAttribute('aria-pressed', 'true')
  await expect(row).toHaveValue('24px')
  await expect(column).toHaveValue('24px')
  await scope.selectOption('column')
  await expect(row).toHaveValue('24px')
  await expect(column).toHaveValue('24px')
  const small = presets.getByRole('button', { name: '8 px', exact: true })
  await small.press('Enter')
  await expect(row).toHaveValue('24px')
  await expect(column).toHaveValue('8px')
  await expect(small).toHaveAttribute('aria-pressed', 'true')
  await scope.selectOption('both')
  await expect(small).toHaveAttribute('aria-pressed', 'false')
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
  await expect(presets.getByText('Row gap presets', { exact: true })).toBeVisible()
  await expect(scope).toHaveCount(0)
  await expect(form.getByText('A higher-priority CSS declaration controls this gap.')).toBeVisible()
  await presets.getByRole('button', { name: '16 px', exact: true }).press('Enter')
  await expect(row).toHaveValue('16px')
  await expect(column).toHaveValue('27px')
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
