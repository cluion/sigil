import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode, HistoryEngine } from '@cluion/sigil-core'

test.use({ viewport: { width: 1440, height: 850 }, contextOptions: { reducedMotion: 'reduce' } })

async function point(locator: Locator, fraction = 0.5) {
  const box = (await locator.boundingBox())!
  return { x: box.x + box.width * 0.53, y: box.y + box.height * fraction }
}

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
  await expect(label).toBeInViewport()
  await label.click()
  await expect(row('drag-note')).toBeFocused()
  await expect(note).toHaveAttribute('data-sigil-selected', '1')
  const { x, y } = await point(label)
  const afterAgenda = await point(agenda, 0.76)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 1, y + 1)
  await expect(ghost).toHaveCount(0)
  await page.mouse.move(afterAgenda.x, afterAgenda.y, { steps: 5 })
  await expect(agenda).toHaveAttribute('data-layer-drop', 'after')
  await expect(ghost.locator('span')).toHaveText('After Morning agenda')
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
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height - 10, { steps: 10 })
  await expect.poll(() => scrollBox.evaluate((box) => box.scrollTop)).toBeGreaterThan(110)
  await expect(workshop).toBeInViewport({ ratio: 0.99 })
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

test.describe('compact SDK canvas', () => {
  test.use({ viewport: { width: 420, height: 820 }, hasTouch: true })

  test('starts, changes and cancels a layer selection from the canvas', async ({ page }) => {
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
    await dialog.getByRole('textbox', { name: 'Name prefix' }).fill('Session')
    await expect(dialog.getByRole('listitem')).toHaveText([
      'Workshop card $& → Session 1',
      'Schedule card → Session 2',
    ])
    await dialog.getByRole('button', { name: 'Apply names' }).tap()
    await expect(dialog).toBeHidden()
    await expect(bar.getByRole('status')).toHaveText('Renamed 2 layers')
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
