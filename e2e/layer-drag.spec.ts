import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode, HistoryEngine } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

test.use({ viewport: { width: 1440, height: 850 }, contextOptions: { reducedMotion: 'reduce' } })

async function point(locator: Locator, fraction = 0.5) {
  const box = (await locator.boundingBox())!
  return { x: box.x + box.width * 0.53, y: box.y + box.height * fraction }
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px sibling selection' : 'Keyboard sibling selection', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 850 }, hasTouch: touch })

    test('selects all editable siblings from a single layer without editing the page', async ({
      page,
    }) => {
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const initial = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        const row = (id: string, content: string, locked = false) => ({
          id,
          type: 'text' as const,
          tagName: 'p',
          content,
          locked,
        })
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'cards',
              type: 'section',
              tagName: 'section',
              name: 'Cards',
              children: [
                row('card-a', 'Card A'),
                row('card-b', 'Card B'),
                row('card-c', 'Card C'),
                row('boundary', 'Locked block', true),
                row('card-d', 'Card D'),
                row('card-e', 'Card E'),
              ],
            },
            row('outside', 'Outside the container'),
          ],
        })
        engine.select('card-b')
        return { doc: engine.toJSON(), entry: engine.getHistory().currentId }
      })
      const tree = page.getByRole('tree', { name: 'Layers', exact: true })
      const row = (id: string) => tree.locator(`[role="treeitem"][data-layer-id="${id}"]`)
      const selected = () =>
        tree
          .getByRole('treeitem', { selected: true })
          .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-layer-id')))
      const frame = page.frameLocator('.sigil-canvas-iframe')
      const primary = frame.locator('[data-sigil-selected="1"]')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const caption = 'Select all editable siblings'

      if (touch) {
        const search = button('Search commands')
        const palette = page.getByRole('dialog', { name: 'Command palette' })
        await use(search)
        await palette.getByRole('combobox').fill(caption)
        await use(palette.getByRole('option', { name: caption, exact: true }))
        await expect.poll(selected).toEqual(['card-a', 'card-b', 'card-c'])
        await expect(primary).toHaveText('Card B')
        const actions = button('Layer actions')
        await expect(actions).toBeFocused()

        await use(button('Clear multi-selection'))
        await use(button('Select layers on canvas'))
        await use(actions)
        await page.getByRole('searchbox', { name: 'Search selection actions' }).fill('select all')
        await use(page.getByRole('menuitem', { name: caption, exact: true }))
        await expect(actions).toBeFocused()
      } else {
        await expect(tree).toHaveAttribute('aria-keyshortcuts', /Control\+A Meta\+A/)
        await row('card-b').press('Control+a')
        await expect(row('card-b')).toBeFocused()
        await expect.poll(selected).toEqual(['card-a', 'card-b', 'card-c'])
        await expect(primary).toHaveText('Card B')

        await row('card-d').press('Meta+a')
        await expect(row('card-d')).toBeFocused()
        await expect.poll(selected).toEqual(['card-d', 'card-e'])
        await expect(primary).toHaveText('Card D')
        await row('card-d').press('Escape')
        await expect(tree).not.toHaveAttribute('aria-multiselectable', 'true')

        await row('card-b').press('F2')
        const field = page.getByRole('textbox', { name: 'Layer name', exact: true })
        await field.fill('Draft name')
        await field.press('End')
        await field.press('ControlOrMeta+a')
        expect(
          await field.evaluate((input: HTMLInputElement) => [
            input.selectionStart,
            input.selectionEnd,
          ]),
        ).toEqual([0, 10])
        await field.press('Escape')
        await row('card-b').press('Shift+F10')
        await use(page.getByRole('menuitem', { name: caption, exact: true }))
      }
      await expect.poll(selected).toEqual(['card-a', 'card-b', 'card-c'])
      await expect(primary).toHaveText('Card B')
      expect(
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          return { doc: engine.toJSON(), entry: engine.getHistory().currentId }
        }),
      ).toEqual(initial)
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px touch inversion' : 'Studio keyboard inversion', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 850 }, hasTouch: touch })

    test('inverts the current sibling selection inside its locked boundary', async ({ page }) => {
      const errors = await prepareDemo(page)
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections' : '/')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const row = (id: string, content: string, locked = false) => ({
          id,
          type: 'text' as const,
          tagName: 'p',
          content,
          locked,
          style: { 'min-height': '52px', margin: '0' },
        })
        engine.update(engine.getTree().id, {
          children: [
            row('keep-a', 'Keep A'),
            row('other', 'Remaining'),
            row('keep-b', 'Keep B'),
            row('boundary', 'Locked boundary', true),
            row('outside', 'Across the boundary'),
          ],
        })
        engine.select('keep-a')
      })
      const snapshot = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          return {
            children: engine.getTree().children,
            entries: engine.getHistory().entries.length,
          }
        })
      const before = await snapshot()
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const tree = page.getByRole('tree', { name: touch ? 'Layers' : '圖層', exact: true })
      const layer = (id: string) => tree.locator('[role="treeitem"][data-layer-id="' + id + '"]')
      const checkedIds = () =>
        tree
          .getByRole('treeitem', { selected: true })
          .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-layer-id')))
      const frame = page.frameLocator('.sigil-canvas-iframe')
      const primary = frame.locator('[data-sigil-selected="1"]')
      const palette = page.getByRole('dialog', { name: touch ? 'Command palette' : '指令面板' })
      const paletteButton = button(touch ? 'Search commands' : '搜尋指令')
      const query = palette.getByRole('combobox')
      const caption = touch ? 'Invert sibling selection' : '反選同層圖層'
      const command = palette.locator('[data-command-id="invert-layer-selection"]')
      await activate(paletteButton)
      await query.fill(caption)
      await expect(command).toHaveCount(0)
      await query.press('Escape')

      if (touch) {
        await activate(button('Select layers on canvas'))
        const target = frame.getByText('Keep B', { exact: true })
        const { x, y } = await point(target)
        await page.touchscreen.tap(x, y)
      } else {
        await button('多選圖層').press('Enter')
        await layer('keep-a').press('Space')
        await layer('keep-b').press('Space')
      }
      await expect.poll(checkedIds).toEqual(['keep-a', 'keep-b'])
      const actions = button(touch ? 'Layer actions' : '更多圖層動作')
      await activate(actions)
      const actionSearch = page.getByRole('searchbox', {
        name: touch ? 'Search selection actions' : '搜尋多選操作',
      })
      await actionSearch.fill(touch ? 'unselected' : '未選')
      await activate(page.getByRole('menuitem', { name: caption, exact: true }))
      await expect(actions).toBeFocused()
      await expect.poll(checkedIds).toEqual(['other'])
      await expect(primary).toHaveText('Remaining')
      expect(await snapshot()).toEqual(before)

      await activate(paletteButton)
      await query.fill(caption)
      await expect(command).toBeVisible()
      if (touch) await command.tap()
      else await query.press('Enter')
      await expect(palette).toBeHidden()
      await expect.poll(checkedIds).toEqual(['keep-a', 'keep-b'])
      await expect(primary).toHaveText('Keep A')
      await expect(button(touch ? 'Layer actions' : '圖層動作')).toBeFocused()
      await activate(button(touch ? 'Select siblings' : '選取同層'))
      await expect.poll(checkedIds).toEqual(['keep-a', 'other', 'keep-b'])
      await activate(paletteButton)
      await query.fill(caption)
      await expect(command).toHaveCount(0)
      await query.press('Escape')
      expect(await snapshot()).toEqual(before)
      expect(errors).toEqual([])
    })
  })
}

for (const width of [1440, 420]) {
  test.describe(`box selection at ${width}px`, () => {
    const compact = width === 420
    test.use({ viewport: { width, height: 850 }, hasTouch: compact })

    test('selects visible siblings inside the rectangle and respects locks and cancellation', async ({
      page,
      browserName,
    }, info) => {
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const cells: ComponentNode[] = [
        { id: 'box-a', type: 'text', tagName: 'p', content: 'Morning' },
        { id: 'box-b', type: 'text', tagName: 'p', content: 'Afternoon' },
        { id: 'box-hidden', type: 'text', tagName: 'p', content: 'Hidden', hidden: true },
        { id: 'box-lock', type: 'text', tagName: 'p', content: 'Locked card', locked: true },
        { id: 'box-other', type: 'text', tagName: 'p', content: 'Other section' },
      ]
      await page.evaluate((children) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'box-grid',
              type: 'section',
              style: { display: 'grid', 'grid-template-columns': '1fr 1fr', gap: '12px' },
              children: children.map((node) => ({
                ...node,
                style: { 'min-height': '52px', margin: '0', background: '#eef2ff' },
              })),
            },
          ],
        })
        engine.select('box-a')
      }, cells)
      const frame = page.frameLocator('.sigil-canvas-iframe')
      const grid = frame.locator('[data-sigil-id="box-grid"]')
      const primary = grid.locator('[data-sigil-selected="1"]')
      const marked = grid.locator('[data-sigil-batch-selected="1"]')
      const bar = page.getByRole('group', { name: 'Canvas selection', exact: true })
      const use = (button: Locator) => (compact ? button.tap() : button.press('Enter'))
      if (compact) {
        await use(page.getByRole('button', { name: 'Select layers on canvas', exact: true }))
      } else {
        const seed = await point(grid.locator('[data-sigil-id="box-a"]'))
        await page.keyboard.down('Shift')
        await page.mouse.click(seed.x, seed.y)
        await page.keyboard.up('Shift')
      }
      await expect(primary).toHaveText('Morning')
      await expect(marked).toHaveCount(0)
      const choose = bar.getByRole('button', { name: 'Box select siblings', exact: true })
      await use(choose)
      await expect(bar.getByRole('status')).toHaveText('Drag a rectangle over sibling layers.')
      const rectangle = page.locator('.sigil-canvas-box-select-rect')
      if (!compact) {
        const start = await point(primary)
        await page.mouse.move(start.x, start.y)
        await page.mouse.down()
        await page.mouse.move(start.x + 16, start.y + 8)
        await expect(rectangle).toBeVisible()
      }
      await page.keyboard.press('Escape')
      if (!compact) await page.mouse.up()
      await expect(choose).toBeFocused()
      await expect(rectangle).toBeHidden()
      await expect(primary).toHaveText('Morning')
      await expect(marked).toHaveCount(0)

      await use(choose)
      const view = page.locator('.sigil-canvas-box-select')
      await expect(view).toBeVisible()
      const { x, y, width: gridWidth, height } = (await grid.boundingBox())!
      const from = { x: Math.ceil(x + gridWidth - 4), y: Math.ceil(y + height - 4) }
      const to = { x: Math.ceil(x + 4), y: Math.ceil(y + 4) }
      if (compact && browserName === 'chromium') {
        const cdp = await page.context().newCDPSession(page)
        try {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] })
          await expect(rectangle).toBeVisible()
          await info.attach('canvas-box-select', {
            body: await page.screenshot(),
            contentType: 'image/png',
          })
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        } finally {
          await cdp.detach()
        }
      } else {
        await page.mouse.move(from.x, from.y)
        await page.mouse.down()
        await page.mouse.move(to.x, to.y, { steps: 6 })
        await expect(rectangle).toBeVisible()
        await page.mouse.up()
      }
      await expect(view).toBeHidden()
      await expect(primary).toHaveText('Morning')
      await expect(marked).toHaveText(['Afternoon'])
      await expect(bar.getByRole('status')).toHaveText('2 layers selected')
      await expect(bar.getByRole('button', { name: 'Layer actions' })).toBeFocused()
    })
  })
}

test('Alt-drag copies a component or selected layers between the canvas and Layers', async ({
  page,
}, info) => {
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const children: ComponentNode[] = [
    {
      id: 'morning',
      type: 'section',
      name: 'Morning workshop',
      children: [
        {
          id: 'schedule',
          type: 'text',
          tagName: 'h2',
          name: 'Session schedule',
          content: 'Session schedule',
          attributes: { id: 'session-one' },
        },
        { id: 'notes', type: 'text', tagName: 'p', content: 'Bring a notebook' },
        {
          id: 'signup',
          type: 'text',
          tagName: 'a',
          content: 'Read the schedule',
          attributes: { href: '#session-one' },
        },
      ],
    },
    {
      id: 'afternoon',
      type: 'section',
      name: 'Afternoon workshop',
      style: { 'min-height': '150px', background: '#dbeafe' },
    },
  ]
  await page.evaluate((nodes) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children: nodes })
  }, children)

  const tree = page.getByRole('tree', { name: 'Layers', exact: true })
  const row = (id: string) => tree.locator(`[role="treeitem"][data-layer-id="${id}"]`)
  const selection = tree.getByRole('treeitem', { selected: true })
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const canvas = (id: string) => frame.locator(`[data-sigil-id="${id}"]`)
  const dropLayer = row('afternoon')
  const target = canvas('afternoon')
  const inserted = target.locator(':scope > [data-sigil-id]')
  const feedback = page.locator('.sigil-drag-feedback')
  async function startDrag(from: Locator, to: Locator, { copying = false, fraction = 0.5 } = {}) {
    await to.scrollIntoViewIfNeeded()
    await from.scrollIntoViewIfNeeded()
    await expect(to).toBeInViewport({ ratio: 0.95 })
    const source = await point(from)
    const destination = await point(to, fraction)
    await page.mouse.move(source.x, source.y)
    if (copying) await page.keyboard.down('Alt')
    await page.mouse.down()
    await page.mouse.move(destination.x, destination.y, { steps: 6 })
  }
  async function undo() {
    expect(
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      ),
    ).toBe(true)
    await expect(inserted).toHaveCount(0)
  }

  await row('morning').press('ArrowRight')
  await row('notes').press('Enter')
  await expect(page.getByRole('button', { name: 'Move component', exact: true })).toHaveAttribute(
    'title',
    /Hold Alt or Option/,
  )
  await startDrag(canvas('schedule'), row('schedule'), { fraction: 0.8 })
  await expect(feedback.locator('span')).toHaveText('Cannot drop here')
  await page.keyboard.down('Alt')
  await expect(row('schedule')).toHaveAttribute('data-layer-drop', 'after')
  await expect(feedback.locator('strong')).toHaveText('Copy Session schedule')
  await page.keyboard.up('Alt')
  await expect(feedback.locator('span')).toHaveText('Cannot drop here')
  await expect(row('schedule')).not.toHaveAttribute('data-layer-drop')
  await page.keyboard.press('Escape')
  await page.mouse.up()

  await startDrag(canvas('schedule'), dropLayer)
  await expect(feedback.locator('strong')).toHaveText('Session schedule')
  await page.keyboard.down('Alt')
  await expect(feedback.locator('strong')).toHaveText('Copy Session schedule')
  await expect(feedback.locator('span')).toHaveText('Inside Afternoon workshop')
  await expect(dropLayer).toHaveAttribute('data-layer-drop', 'inside')
  await expect(inserted).toHaveCount(0)
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await expect(inserted).toHaveText('Session schedule')
  await expect(canvas('schedule')).toHaveAttribute('id', 'session-one')
  const firstId = (await inserted.getAttribute('data-sigil-id'))!
  expect(firstId).not.toBe('schedule')
  await expect(row(firstId)).toBeFocused()
  await undo()

  await startDrag(canvas('schedule'), dropLayer, { copying: true })
  await expect(feedback.locator('strong')).toHaveText('Copy Session schedule')
  await page.keyboard.up('Alt')
  await expect(feedback.locator('strong')).toHaveText('Session schedule')
  await page.mouse.up()
  await expect(inserted).toHaveAttribute('data-sigil-id', 'schedule')
  await undo()

  await page.getByRole('button', { name: 'Select multiple layers', exact: true }).click()
  await row('signup').press('Space')
  await row('schedule').press('Space')
  await expect(selection).toHaveCount(2)
  const layerSource = row('schedule').locator('.sigil-layer-label')
  await startDrag(layerSource, target, { copying: true })
  await expect(feedback.locator('strong')).toHaveText('Copy 2 components')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await expect(feedback).toHaveCount(0)
  await expect(inserted).toHaveCount(0)
  await expect(selection).toHaveCount(2)

  await startDrag(layerSource, target)
  await expect(feedback.locator('strong')).toHaveText('2 components')
  await page.keyboard.down('Alt')
  await expect(feedback.locator('strong')).toHaveText('Copy 2 components')
  await expect(feedback.locator('span')).toHaveText('Inside Afternoon workshop')
  await expect(frame.locator('[data-sigil-drop-indicator]')).toBeVisible()
  if (info.project.name === 'chromium') {
    const path = info.outputPath('alt-drag-copy.png')
    await page.screenshot({ path, animations: 'disabled' })
    await info.attach('alt-drag-copy', { path, contentType: 'image/png' })
  }
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await expect(inserted).toHaveText(['Session schedule', 'Read the schedule'])
  const targetAnchor = (await inserted.first().getAttribute('id'))!
  expect(targetAnchor).toBeTruthy()
  expect(targetAnchor).not.toBe('session-one')
  await expect(inserted.last()).toHaveAttribute('href', '#' + targetAnchor)
  await expect(canvas('signup')).toHaveAttribute('href', '#session-one')
  await expect(canvas('morning').locator(':scope > [data-sigil-id]')).toHaveCount(3)
  await expect(selection).toHaveCount(2)
  await expect(target.locator('[data-sigil-selected="1"]')).toHaveText('Session schedule')
  await expect(target.locator('[data-sigil-batch-selected]')).toHaveText('Read the schedule')
  await undo()
})

test('extends a sibling selection with Shift and stops focus at locked boundaries', async ({
  page,
}) => {
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const leaf = (id: string, locked = false): ComponentNode => ({
    id,
    type: 'text',
    content: id,
    locked,
  })
  const nodes: ComponentNode[] = [
    {
      id: 'workshop',
      type: 'section',
      children: [
        leaf('locked-before', true),
        leaf('one'),
        { id: 'two', type: 'section', name: 'two', children: [leaf('inside')] },
        leaf('three'),
        leaf('four'),
        leaf('locked-after', true),
        leaf('after'),
      ],
    },
  ]
  await page.evaluate((children) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children })
  }, nodes)
  const tree = page.getByRole('tree', { name: 'Layers', exact: true })
  const row = (id: string) => tree.locator(`[role="treeitem"][data-layer-id="${id}"]`)
  const status = page.locator('.sigil-layer-batch').getByRole('status')
  const active = () =>
    tree
      .getByRole('treeitem', { selected: true })
      .evaluateAll((rows) => rows.map((item) => item.getAttribute('data-layer-id')))
  await row('workshop').press('ArrowRight')
  await row('two').press('ArrowRight')
  await expect(row('inside')).toBeVisible()

  await row('one').press('Enter')
  await row('locked-before')
    .locator('.sigil-layer-label')
    .click({ modifiers: ['Shift'] })
  expect(await active()).toEqual(['one'])
  await expect(tree).not.toHaveAttribute('aria-multiselectable')
  await expect(status).toContainText('same side of locked layers')

  await row('two').press('Shift+ArrowDown')
  expect(await active()).toEqual(['two', 'three'])
  await expect(row('three')).toBeFocused()
  await page.keyboard.press('Shift+End')
  expect(await active()).toEqual(['two', 'three', 'four'])
  await expect(row('four')).toBeFocused()
  await page.keyboard.press('Shift+ArrowDown')
  await expect(status).toHaveText('Reached the end of the selectable sibling range.')
  await expect(row('four')).toBeFocused()
  await page.keyboard.press('Shift+ArrowUp')
  expect(await active()).toEqual(['two', 'three'])
  await page.keyboard.press('Shift+Home')
  expect(await active()).toEqual(['one', 'two'])
  await expect(row('one')).toBeFocused()

  await row('four').press('Space')
  await row('three')
    .locator('.sigil-layer-label')
    .click({ modifiers: ['Shift'] })
  expect(await active()).toEqual(['one', 'two', 'three', 'four'])
  await row('two')
    .locator('.sigil-layer-label')
    .click({ modifiers: ['Shift'] })
  expect(await active()).toEqual(['one', 'two', 'four'])
  await row('after')
    .locator('.sigil-layer-label')
    .click({ modifiers: ['Shift'] })
  await expect(status).toContainText('same side of locked layers')
  expect(await active()).toEqual(['one', 'two', 'four'])

  await page.getByRole('button', { name: 'Select siblings', exact: true }).press('Enter')
  expect(await active()).toEqual(['one', 'two', 'three', 'four'])
  const frame = page.frameLocator('.sigil-canvas-iframe')
  await expect(frame.locator('[data-sigil-batch-selected]')).toHaveCount(3)
  await expect(frame.locator('[data-sigil-selected="1"]')).toHaveAttribute('data-sigil-id', 'two')
  expect(
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
      return engine.getHistory().entries.length
    }),
  ).toBe(2)
})

test('Shift-click shares the canvas selection with Layers and drags it as a group', async ({
  page,
}, info) => {
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const leaf = (id: string, content: string, locked = false): ComponentNode => ({
    id,
    type: 'text',
    tagName: 'p',
    content,
    locked,
    style: { padding: '10px' },
  })
  const nodes: ComponentNode[] = [
    {
      id: 'source',
      type: 'section',
      name: 'Check-in',
      children: [
        leaf('a', 'Arrival'),
        leaf('b', 'Directions'),
        leaf('c', 'Schedule'),
        leaf('fence', 'Staff only', true),
        leaf('far', 'Exit'),
      ],
    },
    {
      id: 'other',
      type: 'section',
      name: 'Afternoon activities',
      style: { 'min-height': '112px' },
    },
  ]
  await page.evaluate((children) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children })
  }, nodes)
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const node = (id: string) => frame.locator(`[data-sigil-id="${id}"]`)
  const canvas = page.locator('.sigil-canvas-overlay')
  const tree = page.getByRole('tree', { name: 'Layers', exact: true })
  const row = (id: string) => tree.locator(`[role="treeitem"][data-layer-id="${id}"]`)
  const bar = page.getByRole('group', { name: 'Canvas selection', exact: true })
  const click = async (id: string, shift = false) => {
    const { x, y } = await point(node(id))
    if (shift) await page.keyboard.down('Shift')
    try {
      await page.mouse.click(x, y)
    } finally {
      if (shift) await page.keyboard.up('Shift')
    }
  }
  await click('a')
  await click('c', true)
  await expect(bar.getByRole('status')).toHaveText('2 layers selected')
  await expect(node('a')).toHaveAttribute('data-sigil-selected', '1')
  await expect(node('c')).toHaveAttribute('data-sigil-batch-selected', '1')
  await expect(page.getByRole('toolbar', { name: 'Component actions' })).toBeHidden()
  await expect(row('a')).toHaveAttribute('aria-selected', 'true')
  await expect(row('c')).toHaveAttribute('aria-selected', 'true')
  await bar.getByRole('button', { name: 'Layer actions' }).click()
  await page.getByRole('menuitem', { name: 'Show in Layers', exact: true }).press('Enter')
  await expect(row('a')).toBeFocused()
  await row('b').press('Space')
  await expect(node('b')).toHaveAttribute('data-sigil-batch-selected', '1')
  await click('b', true)
  await expect(node('b')).not.toHaveAttribute('data-sigil-batch-selected', '1')
  await click('far', true)
  await expect(bar.getByRole('status')).toContainText('same side of locked layers')
  await expect(row('far')).toHaveAttribute('aria-selected', 'false')
  await click('other', true)
  await expect(node('other')).not.toHaveAttribute('data-sigil-batch-selected', '1')
  await click('c', true)
  await click('c', true)
  await expect(bar.getByRole('status')).toHaveText('2 layers selected')
  if (info.project.name === 'chromium')
    await info.attach('canvas-selected-sdk', {
      contentType: 'image/png',
      body: await page.screenshot(),
    })

  const from = await point(node('c'))
  const to = await point(node('other'))
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 7 })
  await expect(page.locator('.sigil-drag-feedback strong')).toHaveText('2 components')
  await page.mouse.up()
  await expect(node('other').locator(':scope > [data-sigil-id]')).toHaveText([
    'Arrival',
    'Schedule',
  ])
  await expect(node('source').locator(':scope > [data-sigil-id]')).toHaveText([
    'Directions',
    'Staff only',
    'Exit',
  ])
  await expect(node('c')).toHaveAttribute('data-sigil-batch-selected', '1')
  await canvas.press('Escape')
  await expect(bar).toBeHidden()
  await expect(node('c')).not.toHaveAttribute('data-sigil-batch-selected', '1')
  await click('c')
  await expect(node('c')).toHaveAttribute('data-sigil-selected', '1')
  await click('a', true)
  await expect(bar).toBeVisible()
  await canvas.press('Delete')
  const confirm = page.getByRole('dialog', { name: 'Delete 2 layers?' })
  await expect(confirm).toBeVisible()
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(confirm).toBeHidden()
  await expect(canvas).toBeFocused()
  await page.getByRole('button', { name: 'Preview', exact: true }).click()
  await expect(bar).toBeHidden()
  await expect(node('a')).not.toHaveAttribute('data-sigil-batch-selected', '1')
  await page.getByRole('button', { name: 'Back to editing', exact: true }).click()
  await expect(bar).toBeHidden()
  const stats = await page.evaluate(async () => {
    const { engine, runCommand } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> })
      .__sigil
    await runCommand('undo')
    return engine.getHistory().entries.length
  })
  expect(stats).toBe(3)
  await expect(node('source').locator(':scope > [data-sigil-id]')).toHaveText([
    'Arrival',
    'Directions',
    'Schedule',
    'Staff only',
    'Exit',
  ])
})

test('dragging layers previews order and nesting, scrolls the tree, and reveals the moved selection', async ({
  page,
}, info) => {
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const children: ComponentNode[] = [
    { id: 'drag-note', type: 'text', tagName: 'p', content: 'Bring a notebook' },
    { id: 'drag-agenda', type: 'text', tagName: 'p', content: 'Morning agenda' },
    {
      id: 'drag-private',
      type: 'section',
      name: 'Staff only',
      locked: true,
      children: [{ id: 'drag-private-note', type: 'text', tagName: 'p', content: 'Keys' }],
    },
    ...Array.from({ length: 28 }, (_, i): ComponentNode => ({
      id: 'drag-layer-' + i,
      type: 'text',
      tagName: 'p',
      content: 'Session ' + (i + 1),
    })),
    {
      id: 'drag-workshop',
      type: 'section',
      name: 'Afternoon workshop',
      children: [{ id: 'drag-tools', type: 'text', tagName: 'p', content: 'Find your tools' }],
    },
  ]
  await page.evaluate((nodes) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children: nodes })
  }, children)
  const panel = page.locator('.sigil-sdk-layers')
  const row = (id: string) => panel.locator(`[role="treeitem"][data-layer-id="${id}"]`)
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const note = frame.locator('[data-sigil-id="drag-note"]')
  const label = row('drag-note').locator('.sigil-layer-label')
  const agenda = row('drag-agenda')
  const locked = row('drag-private')
  const workshop = row('drag-workshop')
  const ghost = page.locator('.sigil-drag-feedback')
  const guides = panel.locator('[data-layer-drop]')
  const centerRow = (layer: Locator) =>
    layer.evaluate((element) =>
      element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }),
    )
  await expect(label).toBeInViewport()
  await label.click()
  await expect(row('drag-note')).toBeFocused()
  await expect(note).toHaveAttribute('data-sigil-selected', '1')
  await centerRow(agenda)
  await expect(agenda).toBeInViewport({ ratio: 1 })
  const { x, y } = await point(label)
  const afterAgenda = await point(agenda, 0.76)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 1, y + 1)
  await expect(ghost).toHaveCount(0)
  await page.mouse.move(afterAgenda.x, afterAgenda.y, { steps: 5 })
  await expect(agenda).toHaveAttribute('data-layer-drop', 'after')
  await expect(ghost.locator('span')).toHaveText('After Morning agenda')
  await centerRow(locked)
  await expect(locked).toBeInViewport({ ratio: 1 })
  const unavailable = await point(locked)
  await page.mouse.move(unavailable.x, unavailable.y, { steps: 3 })
  await expect(ghost.locator('span')).toHaveText('Cannot drop here')
  await expect(guides).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(ghost).toHaveCount(0)
  await expect(note.locator('+ [data-sigil-id]')).toHaveText('Morning agenda')

  const inner = panel.locator('.sigil-layer-tree')
  const scrollBox = (await inner.evaluate((el) => el.scrollHeight > el.clientHeight))
    ? inner
    : panel
  const bounds = (await scrollBox.boundingBox())!
  const scrollTop = () => scrollBox.evaluate((box) => box.scrollTop)
  const scrollOverFrames = () =>
    scrollBox.evaluate(async (box) => {
      const start = box.scrollTop
      for (let count = 0; count < 12; count++)
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      return box.scrollTop - start
    })
  await centerRow(row('drag-note'))
  const start = await point(label)
  const beforeScroll = await scrollTop()
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  const edgeX = bounds.x + bounds.width / 2
  const bottom = bounds.y + bounds.height
  await page.mouse.move(edgeX, bottom - 18, { steps: 10 })
  await expect.poll(scrollTop).toBeGreaterThan(beforeScroll)
  const slow = await scrollOverFrames()
  expect(slow).toBeGreaterThan(0)
  await page.mouse.move(edgeX, bottom - 6)
  expect(await scrollOverFrames()).toBeGreaterThan(slow * 2)
  await expect.poll(scrollTop).toBeGreaterThan(110)
  await expect
    .poll(async () =>
      workshop.evaluate(
        (row, { x, y }) => row.contains(row.ownerDocument.elementFromPoint(x, y)),
        await point(workshop),
      ),
    )
    .toBe(true)
  const destination = await point(workshop)
  await page.mouse.move(destination.x, destination.y)
  await expect(workshop).toHaveAttribute('data-layer-drop', 'inside')
  await expect(ghost.locator('span')).toHaveText('Inside Afternoon workshop')
  if (info.project.name === 'chromium')
    await info.attach('layers-drop', { contentType: 'image/png', body: await page.screenshot() })
  await page.mouse.up()
  await expect(ghost).toHaveCount(0)
  await expect(guides).toHaveCount(0)
  await expect(
    frame.locator('[data-sigil-id="drag-workshop"] > [data-sigil-id="drag-note"]'),
  ).toHaveText('Bring a notebook')
  await expect(workshop).toHaveAttribute('aria-expanded', 'true')
  await expect(row('drag-note')).toHaveAttribute('aria-selected', 'true')
  await expect(row('drag-note')).toBeFocused()
  expect(
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
    ),
  ).toBe(true)
  await expect(note.locator('+ [data-sigil-id]')).toHaveText('Morning agenda')

  await scrollBox.evaluate((box) => (box.scrollTop = 0))
  await centerRow(agenda)
  const again = await point(label)
  const after = await point(agenda, 0.76)
  await page.mouse.move(again.x, again.y)
  await page.mouse.down()
  await page.mouse.move(after.x, after.y, { steps: 4 })
  await expect(agenda).toHaveAttribute('data-layer-drop', 'after')
  await page.mouse.up()
  await expect(
    frame.locator('[data-sigil-id="drag-agenda"] + [data-sigil-id="drag-note"]'),
  ).toBeVisible()
})

test('one pointer gesture can move between the canvas and Layers in both directions', async ({
  page,
}, info) => {
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const nodes: ComponentNode[] = [
    {
      id: 'supplies',
      type: 'text',
      tagName: 'p',
      content: 'Supplies checklist',
      attributes: { id: 'supplies-link' },
      style: { padding: '18px 0' },
    },
    {
      id: 'afternoon',
      type: 'section',
      tagName: 'section',
      name: 'Afternoon workshop',
      style: { 'min-height': '140px', background: '#dbeafe' },
    },
    {
      id: 'checkout',
      type: 'text',
      tagName: 'p',
      content: 'Closing notes',
      style: { padding: '18px 0' },
    },
  ]
  await page.evaluate((children) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children })
  }, nodes)
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const row = (id: string) => page.locator(`[role="treeitem"][data-layer-id="${id}"]`)
  const copy = (id: string) => frame.locator(`[data-sigil-id="${id}"]`)
  const canvasSource = copy('supplies')
  const canvasGroup = copy('afternoon')
  const layerGroup = row('afternoon')
  const ghost = page.locator('.sigil-drag-feedback')
  const line = frame.locator('[data-sigil-drop-indicator]')
  await expect(canvasSource).toBeInViewport()
  await layerGroup.scrollIntoViewIfNeeded()
  await expect(layerGroup).toBeInViewport({ ratio: 1 })

  async function lockDestination(locked: boolean) {
    await page.evaluate((value) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('afternoon', { locked: value })
    }, locked)
  }

  const start = await point(canvasSource)
  const layerPoint = await point(layerGroup)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(layerPoint.x, layerPoint.y, { steps: 7 })
  await expect(layerGroup).toHaveAttribute('data-layer-drop', 'inside')
  await lockDestination(true)
  await page.mouse.up()
  await expect(canvasGroup.locator('#supplies-link')).toHaveCount(0)
  await expect(page.locator('[data-layer-drop]')).toHaveCount(0)
  await expect(ghost).toHaveCount(0)
  await lockDestination(false)

  const canvasPoint = await point(canvasGroup)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(canvasPoint.x, canvasPoint.y)
  await expect(line).toBeVisible()
  await page.mouse.move(layerPoint.x, layerPoint.y, { steps: 7 })
  await expect(layerGroup).toHaveAttribute('data-layer-drop', 'inside')
  await expect(line).toHaveCount(0)
  await expect(ghost).toHaveCount(1)
  await expect(ghost.locator('span')).toHaveText('Inside Afternoon workshop')
  await page.mouse.move(canvasPoint.x, canvasPoint.y)
  await expect(page.locator('[data-layer-drop]')).toHaveCount(0)
  await expect(line).toBeVisible()
  await page.mouse.move(layerPoint.x, layerPoint.y)
  await expect(layerGroup).toHaveAttribute('data-layer-drop', 'inside')
  if (info.project.name === 'chromium')
    await info.attach('canvas-to-layers', {
      contentType: 'image/png',
      body: await page.screenshot(),
    })
  await page.mouse.up()
  await expect(canvasGroup.locator(':scope > #supplies-link')).toBeVisible()
  await expect(row('supplies')).toBeFocused()
  await expect(ghost).toHaveCount(0)

  const fromLayers = await point(row('supplies').locator('.sigil-layer-label'))
  const onCanvas = await point(copy('checkout'), 0.85)
  await page.mouse.move(fromLayers.x, fromLayers.y)
  await page.mouse.down()
  await page.mouse.move(onCanvas.x, onCanvas.y, { steps: 7 })
  await expect(ghost.locator('span')).toHaveText('After Closing notes')
  await expect(line).toBeVisible()
  if (info.project.name === 'chromium')
    await info.attach('layers-to-canvas', {
      contentType: 'image/png',
      body: await page.screenshot(),
    })
  await page.mouse.up()
  await expect(copy('checkout').locator('+ #supplies-link')).toHaveText('Supplies checklist')
  await expect(canvasSource).toHaveAttribute('data-sigil-selected', '1')
  await expect(page.locator('.sigil-canvas-overlay')).toBeFocused()
  await expect(ghost).toHaveCount(0)
  await expect(line).toHaveCount(0)
  expect(
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
    ),
  ).toBe(true)
  await expect(canvasGroup.locator(':scope > #supplies-link')).toBeVisible()
})

test('moves a non-adjacent layer selection in document order and cancels if a member is locked', async ({
  page,
}, info) => {
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const children: ComponentNode[] = [
    {
      id: 'morning',
      type: 'section',
      name: 'Morning workshop',
      children: [
        {
          id: 'arrival-time',
          type: 'text',
          tagName: 'p',
          content: 'Arrive at nine',
          attributes: { id: 'arrival-time-link' },
        },
        { id: 'bring-water', type: 'text', tagName: 'p', content: 'Bring water' },
        {
          id: 'workshop-map',
          type: 'text',
          tagName: 'p',
          content: 'Workshop map',
          attributes: { id: 'map-link' },
        },
        { id: 'staff', type: 'text', tagName: 'p', content: 'Staff instructions', locked: true },
        { id: 'take-home', type: 'text', tagName: 'p', content: 'Take-home notes' },
      ],
    },
    {
      id: 'afternoon',
      type: 'section',
      name: 'Afternoon workshop',
      style: { 'min-height': '150px', background: '#dbeafe' },
    },
  ]
  await page.evaluate((nodes) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children: nodes })
  }, children)
  const tree = page.getByRole('tree', { name: 'Layers', exact: true })
  const row = (id: string) => tree.locator(`[role="treeitem"][data-layer-id="${id}"]`)
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const host = (id: string) => canvas.locator(`[data-sigil-id="${id}"]`)
  const ids = (id: string) =>
    host(id)
      .locator(':scope > [data-sigil-id]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-sigil-id')))
  const original = ['arrival-time', 'bring-water', 'workshop-map', 'staff', 'take-home']
  const group = page.getByRole('button', { name: 'Select multiple layers', exact: true })
  const actions = page.getByRole('button', { name: 'More layer actions', exact: true })
  const moveSelected = page.getByRole('menuitem', { name: 'Move selected', exact: true })
  const feedback = page.locator('.sigil-drag-feedback')
  await row('morning').press('ArrowRight')
  await group.click()
  await expect(tree).toHaveAttribute('aria-multiselectable', 'true')
  await row('workshop-map').press('Space')
  await row('arrival-time').press('Space')
  await expect(tree.getByRole('treeitem', { selected: true })).toHaveCount(2)
  await actions.press('Enter')
  await expect(moveSelected).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(actions).toBeFocused()
  await row('take-home').press('Space')
  await expect(
    page.getByRole('status').filter({ hasText: 'same side of locked layers' }),
  ).toBeVisible()
  await expect(row('take-home')).toHaveAttribute('aria-selected', 'false')

  async function pointerToCanvas() {
    await row('arrival-time').scrollIntoViewIfNeeded()
    const from = await point(row('arrival-time').locator('.sigil-layer-label'))
    const to = await point(host('afternoon'))
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 7 })
    await expect(feedback.locator('strong')).toHaveText('2 components')
    await expect(feedback.locator('span')).toHaveText('Inside Afternoon workshop')
  }
  async function lock(locked: boolean) {
    await page.evaluate((value) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('arrival-time', { locked: value })
    }, locked)
  }
  await pointerToCanvas()
  await lock(true)
  await page.mouse.up()
  await expect(feedback).toHaveCount(0)
  expect(await ids('morning')).toEqual(original)
  expect(await ids('afternoon')).toEqual([])
  await lock(false)
  await row('arrival-time').press('Space')
  await pointerToCanvas()
  if (info.project.name === 'chromium')
    await info.attach('batch-layer-drag', {
      contentType: 'image/png',
      body: await page.screenshot(),
    })
  await page.mouse.up()
  await expect(host('afternoon').locator(':scope > #arrival-time-link')).toBeVisible()
  await expect(host('afternoon').locator(':scope > #map-link')).toBeVisible()
  expect(await ids('afternoon')).toEqual(['arrival-time', 'workshop-map'])
  expect(await ids('morning')).toEqual(['bring-water', 'staff', 'take-home'])
  await expect(page.locator('.sigil-canvas-overlay')).toBeFocused()
  expect(
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
    ),
  ).toBe(true)
  expect(await ids('morning')).toEqual(original)
  expect(await ids('afternoon')).toEqual([])

  await row('arrival-time').scrollIntoViewIfNeeded()
  await row('bring-water').scrollIntoViewIfNeeded()
  const layerSource = await point(row('arrival-time').locator('.sigil-layer-label'))
  const afterWater = await point(row('bring-water'), 0.78)
  await page.mouse.move(layerSource.x, layerSource.y)
  await page.mouse.down()
  await page.mouse.move(afterWater.x, afterWater.y, { steps: 5 })
  await expect(row('bring-water')).toHaveAttribute('data-layer-drop', 'after')
  await expect(feedback.locator('strong')).toHaveText('2 components')
  await page.mouse.up()
  expect(await ids('morning')).toEqual([
    'bring-water',
    'arrival-time',
    'workshop-map',
    'staff',
    'take-home',
  ])
  await expect(row('workshop-map')).toBeFocused()
})

test('duplicates the selected layers in place and keeps another destination copy selected as a group', async ({
  page,
}, info) => {
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const children: ComponentNode[] = [
    {
      id: 'agenda-heading',
      type: 'text',
      tagName: 'h2',
      content: 'Workshop agenda',
      attributes: { id: 'public-agenda' },
    },
    { id: 'agenda-note', type: 'text', tagName: 'p', content: 'Keep this note here' },
    {
      id: 'agenda-link',
      type: 'text',
      tagName: 'a',
      content: 'Read the agenda',
      attributes: { href: '#public-agenda' },
    },
    { id: 'boundary', type: 'section', name: 'Staff only', locked: true },
    {
      id: 'afternoon-copy-target',
      type: 'section',
      tagName: 'section',
      name: 'Afternoon workshop',
      style: { 'min-height': '126px', background: '#dbeafe' },
    },
  ]
  await page.evaluate((nodes) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children: nodes })
  }, children)
  const tree = page.getByRole('tree', { name: 'Layers', exact: true })
  const row = (id: string) => tree.locator(`[role="treeitem"][data-layer-id="${id}"]`)
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const selectedIds = () =>
    tree
      .getByRole('treeitem', { selected: true })
      .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-layer-id')))
  const undo = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'))

  await button('Select multiple layers').press('Enter')
  await row('agenda-link').press('Space')
  const actions = button('More layer actions')
  const duplicate = page.getByRole('menuitem', { name: 'Duplicate selected layers', exact: true })
  await actions.press('Enter')
  await expect(duplicate).toBeDisabled()
  await page.keyboard.press('Escape')
  await row('agenda-heading').press('Space')
  await actions.press('Enter')
  await duplicate.press('Enter')
  const heading = canvas.locator('[data-sigil-id="agenda-link"] + #public-agenda-copy')
  const link = heading.locator('+ a[href="#public-agenda-copy"]')
  await expect(heading).toHaveText('Workshop agenda')
  await expect(link).toHaveText('Read the agenda')
  await expect(link.locator('+ [data-sigil-id="boundary"]')).toHaveCount(1)
  await expect(canvas.locator('[data-sigil-id="agenda-link"]')).toHaveAttribute(
    'href',
    '#public-agenda',
  )
  const firstCopies = [
    await heading.getAttribute('data-sigil-id'),
    await link.getAttribute('data-sigil-id'),
  ]
  expect(await selectedIds()).toEqual(firstCopies)
  await expect(row(firstCopies[1]!)).toBeFocused()
  await expect(page.getByRole('status').filter({ hasText: 'Created 2 copies' })).toBeVisible()
  if (info.project.name === 'chromium')
    await info.attach('batch-created-in-place', {
      contentType: 'image/png',
      body: await page.screenshot(),
    })

  await actions.press('Enter')
  await page.getByRole('menuitem', { name: 'Move selected', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('radio', { name: 'Create a copy', exact: true }).press('Space')
  await dialog
    .getByRole('searchbox', { name: 'Search destinations', exact: true })
    .fill('Afternoon workshop')
  await expect(dialog.getByRole('combobox', { name: 'Destination', exact: true })).toHaveValue(
    'afternoon-copy-target',
  )
  await dialog.getByRole('button', { name: 'Create copy', exact: true }).press('Enter')
  await expect(dialog).toHaveCount(0)
  const destination = canvas.locator('[data-sigil-id="afternoon-copy-target"]')
  const nextHeading = destination.locator(':scope > #public-agenda-copy-2')
  const nextLink = nextHeading.locator('+ a[href="#public-agenda-copy-2"]')
  await expect(nextLink).toHaveText('Read the agenda')
  const secondCopies = [
    await nextHeading.getAttribute('data-sigil-id'),
    await nextLink.getAttribute('data-sigil-id'),
  ]
  expect(await selectedIds()).toEqual(secondCopies)
  await expect(row(secondCopies[1]!)).toBeFocused()
  await expect(link).toHaveAttribute('href', '#public-agenda-copy')

  expect(await undo()).toBe(true)
  await expect(nextHeading).toHaveCount(0)
  await expect(link).toBeVisible()
  expect(await undo()).toBe(true)
  await expect(heading).toHaveCount(0)
  await expect(canvas.locator('[data-sigil-id="agenda-note"]')).toHaveText('Keep this note here')
})

test('previews literal replacements in layer names and undoes them together', async ({ page }) => {
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const longName = '層'.repeat(166)
  const children: ComponentNode[] = [
    { id: 'morning', type: 'text', tagName: 'p', name: 'Morning.', content: 'Morning agenda' },
    { id: 'afternoon', type: 'text', tagName: 'p', content: 'Afternoon.' },
    { id: 'evening', type: 'text', tagName: 'p', name: longName, content: 'Evening agenda' },
  ]
  await page.evaluate((children) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children })
  }, children)
  const snapshot = () =>
    page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
      return {
        children: engine.getTree().children,
        entries: engine.getHistory().entries.length,
      }
    })
  const original = await snapshot()
  const tree = page.getByRole('tree', { name: 'Layers', exact: true })
  const first = tree.locator('[role="treeitem"][data-layer-id="morning"]')
  await first.press('Enter')
  await first.press('Shift+End')
  const bar = page.getByRole('group', { name: 'Canvas selection', exact: true })
  await expect(bar.getByRole('status')).toHaveText('3 layers selected')
  const actions = bar.getByRole('button', { name: 'Layer actions' })
  const dialog = page.getByRole('dialog', { name: 'Rename layers', exact: true })
  const method = dialog.getByRole('combobox', { name: 'Rename method' })
  const find = dialog.getByRole('textbox', { name: 'Find text' })
  const replace = dialog.getByRole('textbox', { name: 'Replace with' })
  const apply = dialog.getByRole('button', { name: 'Apply names' })
  const status = dialog.getByRole('status')
  const preview = dialog.getByRole('listitem')
  const open = async () => {
    await actions.click()
    await page.getByRole('menuitem', { name: 'Rename layers', exact: true }).press('Enter')
  }
  await open()
  const prefix = dialog.getByRole('textbox', { name: 'Name prefix' })
  const format = dialog.getByRole('combobox', { name: 'Number format' })
  const padding = dialog.getByRole('combobox', { name: 'Minimum digits' })
  await prefix.fill('a'.repeat(496))
  await padding.selectOption('3')
  await expect(apply).toBeEnabled()
  await padding.selectOption('4')
  await expect(prefix).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()
  await expect(preview).toHaveCount(0)
  await padding.selectOption('2')
  await format.selectOption('before')
  await expect(status).toContainText('The numbered name for layer 3 is invalid.')
  await expect(apply).toBeDisabled()
  await expect(preview).toHaveCount(0)
  await padding.selectOption('1')
  await expect(preview.locator('strong')).toHaveText([
    '1 Morning.',
    '2 Afternoon.',
    '3 ' + longName,
  ])
  await expect(preview).toHaveCount(3)
  await method.selectOption('replace')
  await expect(preview).toHaveCount(0)
  await expect(apply).toBeDisabled()
  await find.fill('morning')
  await expect(status).toHaveText('No selected layer names match.')
  await find.fill('Morning.')
  await expect(replace).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()
  await find.fill('.')
  await expect(preview).toHaveText(['Morning. → Morning', 'Afternoon. → Afternoon'])
  await replace.fill('$&')
  await expect(status).toHaveText('2 layer names will change.')
  await expect(preview).toHaveText(['Morning. → Morning$&', 'Afternoon. → Afternoon$&'])
  await find.fill('Morning')
  await expect(preview).toHaveText(['Morning. → $&.'])
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(actions).toBeFocused()
  expect(await snapshot()).toEqual(original)

  await open()
  await method.selectOption('replace')
  await find.fill('.')
  await replace.fill(' 🎟'.repeat(105))
  await expect(replace).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()
  await replace.fill('$&')
  await apply.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(bar.getByRole('status')).toHaveText('Renamed 2 layers')
  await expect(first).toHaveAccessibleName('Morning$&')
  await expect(tree.getByRole('treeitem', { name: 'Afternoon$&', exact: true })).toBeVisible()
  expect(await snapshot()).toEqual({
    children: [
      { ...original.children![0], name: 'Morning$&' },
      { ...original.children![1], name: 'Afternoon$&' },
      original.children![2],
    ],
    entries: original.entries + 1,
  })
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
  )
  expect((await snapshot()).children).toEqual(original.children)
  await expect(first).toHaveAccessibleName('Morning.')
})

test('pastes a column of layer names with an ordered preview and a single undo', async ({
  page,
}, info) => {
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const original: ComponentNode[] = Array.from({ length: 14 }, (_, index) => ({
    id: 'slot-' + (index + 1),
    type: 'text',
    tagName: 'p',
    name: 'Reservation card',
    content: 'Existing schedule entry ' + (index + 1),
  }))
  await page.evaluate((children) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children })
  }, original)
  const snapshot = () =>
    page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
      return {
        children: engine.getTree().children,
        entries: engine.getHistory().entries.length,
      }
    })
  const baseline = await snapshot()
  const tree = page.getByRole('tree', { name: 'Layers', exact: true })
  const first = tree.locator('[role="treeitem"][data-layer-id="slot-1"]')
  await first.press('Enter')
  await first.press('Shift+End')
  const bar = page.getByRole('group', { name: 'Canvas selection', exact: true })
  await expect(bar.getByRole('status')).toHaveText('14 layers selected')
  await bar.getByRole('button', { name: 'Layer actions' }).click()
  await page.getByRole('menuitem', { name: 'Rename layers', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Rename layers', exact: true })
  await dialog.getByRole('combobox', { name: 'Rename method' }).selectOption('paste')
  const names = dialog.getByRole('textbox', { name: 'New names', exact: true })
  const apply = dialog.getByRole('button', { name: 'Apply names', exact: true })
  const preview = dialog.getByRole('list', { name: 'Name preview', exact: true })
  const status = dialog.getByRole('status')
  await names.fill('One\nTwo')
  await expect(status).toHaveText('There are 2 lines. Enter 14 to match the selected layers.')
  await expect(apply).toBeDisabled()

  const values = original.map((_, index) => (index === 2 ? '' : 'Workshop slot ' + (index + 1)))
  values[10] = '南區工作坊 & 名額'
  const invalid = [...values]
  invalid[10] += '\tExtra column'
  await names.fill(invalid.join('\n'))
  await expect(status).toContainText('Line 11 is invalid')
  await expect(names).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()

  await names.fill(values.join('\r\n') + '\r\n')
  await expect(status).toHaveText('13 layer names will change.')
  await expect(preview.getByRole('listitem')).toHaveCount(10)
  await expect(preview.getByRole('listitem').nth(2)).toContainText('Existing schedule entry 3')
  await expect(preview.getByRole('listitem').nth(2).locator('strong')).toBeHidden()
  const next = dialog.getByRole('button', { name: 'Next page', exact: true })
  const previous = dialog.getByRole('button', { name: 'Previous page', exact: true })
  await next.press('Enter')
  await expect(previous).toBeFocused()
  await expect(dialog.getByText('11–14 / 14', { exact: true })).toBeVisible()
  await expect(preview.getByRole('listitem')).toHaveCount(4)
  await expect(preview.getByRole('listitem').first()).toContainText('南區工作坊 & 名額')
  await expect(preview.getByRole('listitem').last()).toContainText('Workshop slot 14')
  await preview.getByRole('listitem').last().getByRole('checkbox').press('Space')
  await expect(status).toHaveText('12 layer names will change. 1 layer will keep its name.')
  expect(await snapshot()).toEqual(baseline)
  if (info.project.name === 'chromium')
    await info.attach('paste-layer-names', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
  await page.setViewportSize({ width: 390, height: 740 })
  await expect(names).toBeInViewport({ ratio: 1 })
  await expect(apply).toBeInViewport({ ratio: 1 })
  if (info.project.name === 'chromium')
    await info.attach('paste-layer-names-compact', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
  await page.setViewportSize({ width: 1440, height: 850 })
  await apply.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(bar.getByRole('status')).toHaveText('Renamed 12 layers')
  expect(await snapshot()).toEqual({
    children: original.map((node, index) =>
      values[index] && index !== 13 ? { ...node, name: values[index] } : node,
    ),
    entries: baseline.entries + 1,
  })
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
  )
  expect((await snapshot()).children).toEqual(original)
})

test.describe('compact SDK canvas', () => {
  test.use({ viewport: { width: 420, height: 820 }, hasTouch: true })

  test('starts, changes and cancels a layer selection from the canvas', async ({ page }, info) => {
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'workshop-card',
            type: 'section',
            name: 'Workshop card $&',
            children: [
              { id: 'intro', type: 'text', tagName: 'p', content: 'Welcome' },
              { id: 'map', type: 'text', tagName: 'p', content: 'Map' },
            ],
          },
          {
            id: 'schedule-card',
            type: 'section',
            name: 'Schedule card',
            children: [{ id: 'schedule', type: 'text', tagName: 'p', content: 'Schedule' }],
          },
        ],
      })
      engine.select(null)
    })
    const toggle = page.getByRole('button', { name: 'Select layers on canvas', exact: true })
    const bar = page.getByRole('group', { name: 'Canvas selection', exact: true })
    const frame = page.frameLocator('.sigil-canvas-iframe')
    const tap = async (name: string) => {
      const target = frame.getByText(name, { exact: true })
      const box = (await target.boundingBox())!
      await page.touchscreen.tap(box.x + 12, box.y + box.height / 2)
    }
    await tap('Welcome')
    await toggle.tap()
    await expect(bar.getByRole('status')).toHaveText('1 layer selected')
    await tap('Map')
    await expect(bar.getByRole('status')).toHaveText('2 layers selected')
    await expect(frame.getByText('Map', { exact: true })).toHaveAttribute(
      'data-sigil-batch-selected',
      '1',
    )
    const actions = bar.getByRole('button', { name: 'Layer actions' })
    await actions.tap()
    await page.getByRole('menuitem', { name: 'Select parent' }).tap()
    await expect(bar.getByRole('status')).toHaveText('Selected parent “Workshop card $&”')
    await expect(actions).toBeFocused()
    await actions.tap()
    await page.getByRole('menuitem', { name: 'Select layer range', exact: true }).tap()
    await expect(bar.getByRole('status')).toHaveText(
      'Select a range from “Workshop card $&”. Choose an endpoint.',
    )
    await tap('Schedule')
    await expect(bar.getByRole('status')).toHaveText('2 layers selected')
    await expect(frame.locator('[data-sigil-id="schedule-card"]')).toHaveAttribute(
      'data-sigil-batch-selected',
      '1',
    )
    await actions.tap()
    await page.getByRole('menuitem', { name: 'Rename layers', exact: true }).tap()
    const dialog = page.getByRole('dialog', { name: 'Rename layers', exact: true })
    const method = dialog.getByRole('combobox', { name: 'Rename method' })
    await method.selectOption('replace')
    const find = dialog.getByRole('textbox', { name: 'Find text' })
    await find.fill(' card')
    await expect(dialog.getByRole('listitem')).toHaveText([
      'Workshop card $& → Workshop $&',
      'Schedule card → Schedule',
    ])
    await page.setViewportSize({ width: 320, height: 620 })
    expect((await find.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await expect(find).toBeInViewport({ ratio: 1 })
    await expect(dialog.getByRole('textbox', { name: 'Replace with' })).toBeInViewport({ ratio: 1 })
    await expect(dialog.getByRole('button', { name: 'Apply names' })).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium')
      await info.attach('compact-layer-name-replacement', {
        contentType: 'image/png',
        body: await page.screenshot(),
      })
    await page.setViewportSize({ width: 420, height: 820 })
    await method.selectOption('number')
    await dialog.getByRole('textbox', { name: 'Name prefix' }).fill('Session')
    await expect(dialog.getByRole('listitem')).toHaveText([
      'Workshop card $& → Session 1',
      'Schedule card → Session 2',
    ])
    const format = dialog.getByRole('combobox', { name: 'Number format' })
    const padding = dialog.getByRole('combobox', { name: 'Minimum digits' })
    const start = dialog.getByRole('spinbutton', { name: 'Start number' })
    await format.selectOption('before')
    await padding.selectOption('3')
    await start.fill('9')
    await expect(dialog.getByRole('listitem')).toHaveText([
      'Workshop card $& → 009 Workshop card $&',
      'Schedule card → 010 Schedule card',
    ])
    await format.selectOption('after')
    await expect(dialog.getByRole('listitem')).toHaveText([
      'Workshop card $& → Workshop card $& 009',
      'Schedule card → Schedule card 010',
    ])
    const keepWorkshop = dialog.getByRole('listitem').first().getByRole('checkbox')
    const keepSchedule = dialog.getByRole('listitem').last().getByRole('checkbox')
    await keepWorkshop.locator('..').tap()
    await keepSchedule.locator('..').tap()
    await expect(dialog.getByRole('button', { name: 'Apply names' })).toBeDisabled()
    await keepSchedule.locator('..').tap()
    await page.setViewportSize({ width: 320, height: 620 })
    await expect(format).toBeInViewport({ ratio: 1 })
    await expect(padding).toBeInViewport({ ratio: 1 })
    expect((await format.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    const applyNumbering = dialog.getByRole('button', { name: 'Apply names' })
    await expect(applyNumbering).toBeInViewport({ ratio: 1 })
    const finalPreviewRow = keepSchedule.locator('..')
    await finalPreviewRow.scrollIntoViewIfNeeded()
    await expect(finalPreviewRow).toBeInViewport({ ratio: 1 })
    const rowBox = (await finalPreviewRow.boundingBox())!
    expect(rowBox.y + rowBox.height).toBeLessThan((await applyNumbering.boundingBox())!.y)
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('number-layer-names-320.png'),
        animations: 'disabled',
      })
    await applyNumbering.tap()
    await expect(dialog).toBeHidden()
    await expect(bar.getByRole('status')).toHaveText('Renamed 1 layer')
    const names = () =>
      page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        return engine.getTree().children?.map((node) => node.name)
      })
    expect(await names()).toEqual(['Workshop card $&', 'Schedule card 010'])
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
    )
    expect(await names()).toEqual(['Workshop card $&', 'Schedule card'])
    await expect(frame.getByText('Welcome', { exact: true })).toBeVisible()
    await page.setViewportSize({ width: 420, height: 820 })
    await toggle.press('Escape')
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await expect(toggle).toBeFocused()
    await expect(bar).toBeHidden()
    await tap('Schedule')
    await expect(frame.getByText('Schedule', { exact: true })).toHaveAttribute(
      'data-sigil-selected',
      '1',
    )
    await expect(frame.getByText('Map', { exact: true })).not.toHaveAttribute(
      'data-sigil-batch-selected',
    )
  })
})
