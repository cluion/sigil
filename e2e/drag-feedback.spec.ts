import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'

test.use({ viewport: { width: 1440, height: 850 }, contextOptions: { reducedMotion: 'reduce' } })

async function point(locator: Locator, vertical = 0.5) {
  const bounds = (await locator.boundingBox())!
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height * vertical }
}

const component = (id: string) => `[data-sigil-id="${id}"]`

test('names precise drop targets, cancels cleanly, and scrolls with a stationary pointer', async ({
  page,
}, info) => {
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const source: ComponentNode = {
    id: 'drag-source',
    type: 'text',
    tagName: 'p',
    content: 'Portable amplifier',
    style: { padding: '18px 12px' },
  }
  const near: ComponentNode = {
    id: 'drag-near',
    type: 'text',
    tagName: 'p',
    content: 'Entrance instructions',
    style: { padding: '18px 12px' },
  }
  const locked: ComponentNode = {
    id: 'drag-locked',
    type: 'section',
    name: 'Closed wing',
    tagName: 'section',
    locked: true,
    style: { 'min-height': '100px', background: '#e2e8f0' },
  }
  const bands: ComponentNode[] = Array.from({ length: 6 }, (_, index) => ({
    id: `drag-band-${index}`,
    type: 'text',
    tagName: 'p',
    content: `Station ${index + 1}`,
    style: {
      'min-height': '180px',
      padding: '12px',
      background: index % 2 ? '#f1f5f9' : '#f8fafc',
    },
  }))
  const dest: ComponentNode = {
    id: 'drag-destination',
    type: 'section',
    name: 'Afternoon studio',
    tagName: 'section',
    style: { 'min-height': '156px', background: '#dbeafe' },
  }
  const ending: ComponentNode = {
    id: 'drag-end',
    type: 'text',
    tagName: 'p',
    content: 'End of program',
    style: { 'min-height': '200px' },
  }
  await page.evaluate(
    (children) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, { children })
      document.body.style.cursor = 'crosshair'
    },
    [source, near, locked, ...bands, dest, ending],
  )

  const frame = page.locator('.sigil-canvas-iframe')
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const original = canvas.locator(component(source.id))
  const sibling = canvas.locator(component(near.id))
  const restricted = canvas.locator(component(locked.id))
  const destination = canvas.locator(component(dest.id))
  const ghost = page.locator('.sigil-drag-feedback')
  const indicator = canvas.locator('[data-sigil-drop-indicator]')
  await expect(original).toBeVisible()
  const start = await point(original)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 1, start.y + 1)
  await expect(ghost).toHaveCount(0)
  const before = await point(sibling, 0.15)
  await page.mouse.move(before.x, before.y, { steps: 5 })
  await expect(ghost).toHaveAttribute('aria-hidden', 'true')
  await expect(ghost).toHaveAttribute('data-placement', 'before')
  await expect(ghost.locator('strong')).toHaveText(source.content!)
  await expect(ghost.locator('span')).toHaveText('Before Entrance instructions')
  await expect(indicator).toBeVisible()
  const after = await point(sibling, 0.85)
  await page.mouse.move(after.x, after.y)
  await expect(ghost).toHaveAttribute('data-placement', 'after')
  await expect(ghost.locator('span')).toHaveText('After Entrance instructions')
  const noDrop = await point(restricted)
  await page.mouse.move(noDrop.x, noDrop.y, { steps: 5 })
  await expect(ghost).toHaveAttribute('data-placement', 'invalid')
  await expect(ghost.locator('span')).toHaveText('Cannot drop here')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(ghost).toHaveCount(0)
  await expect(indicator).toHaveCount(0)
  await expect(original.locator('+ p')).toHaveText(near.content!)
  expect(await page.locator('body').evaluate((body) => body.style.cursor)).toBe('crosshair')

  const viewport = (await frame.boundingBox())!
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  const edge = { x: viewport.x + viewport.width * 0.64, y: viewport.y + viewport.height - 22 }
  await page.mouse.move(edge.x, edge.y, { steps: 6 })
  await expect
    .poll(() => frame.evaluate((element: HTMLIFrameElement) => element.contentWindow?.scrollY ?? 0))
    .toBeGreaterThan(550)
  await expect(destination).toBeInViewport({ ratio: 1 })
  const target = await point(destination)
  await page.mouse.move(target.x, target.y)
  await expect(ghost).toHaveAttribute('data-placement', 'inside')
  await expect(ghost.locator('span')).toHaveText('Inside Afternoon studio')
  expect(
    await ghost.evaluate((element) => {
      const rect = element.getBoundingClientRect()
      return (
        rect.left >= 0 &&
        rect.top >= 0 &&
        rect.right <= innerWidth &&
        rect.bottom <= innerHeight &&
        getComputedStyle(element).pointerEvents === 'none'
      )
    }),
  ).toBe(true)
  if (info.project.name === 'chromium')
    await info.attach('stationary-drag', {
      contentType: 'image/png',
      body: await page.screenshot(),
    })
  await page.mouse.up()
  await expect(destination.locator(component(source.id))).toHaveText(source.content!)
  await expect(ghost).toHaveCount(0)
  await expect(indicator).toHaveCount(0)
  await expect(canvas.locator('[data-sigil-guides]')).toHaveCount(0)
  const afterDropScroll = await frame.evaluate(
    (element: HTMLIFrameElement) => element.contentWindow!.scrollY,
  )
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
  expect(await frame.evaluate((element: HTMLIFrameElement) => element.contentWindow!.scrollY)).toBe(
    afterDropScroll,
  )
  expect(
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
    ),
  ).toBe(true)
  await expect(original.locator('+ p')).toHaveText(near.content!)
})

test('identifies a library block while dragging and inserts only at the indicated destination', async ({
  page,
}) => {
  await page.goto('/fixtures/viewport-sdk.html?insert-blocks&sections')
  const control = page.getByRole('button', { name: 'Insert Note', exact: true })
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const target = canvas.locator('[data-sigil-id="heading"]')
  await expect(target).toBeVisible()
  const origin = await point(control)
  const destination = await point(target, 0.84)
  await page.mouse.move(origin.x, origin.y)
  await page.mouse.down()
  const ghost = page.locator('.sigil-drag-feedback')
  await page.mouse.move(origin.x + 9, origin.y)
  await expect(ghost).toHaveAttribute('data-placement', 'outside')
  await expect(ghost.locator('strong')).toHaveText('Note')
  await expect(canvas.getByText('Bring a notebook')).toHaveCount(0)
  await page.mouse.move(destination.x, destination.y, { steps: 10 })
  await expect(ghost).toHaveAttribute('data-placement', 'after')
  await expect(ghost.locator('span')).toHaveText('After ' + (await target.textContent()))
  await page.mouse.up()
  await expect(target.locator('+ [data-sigil-id]')).toHaveText('Bring a notebook')
  await expect(ghost).toHaveCount(0)
})

test('a block can be dropped after a layer and rejects a destination locked before release', async ({
  page,
}) => {
  await page.goto('/fixtures/viewport-sdk.html?insert-blocks&sections')
  const block = page.getByRole('button', { name: 'Insert Note', exact: true })
  const tree = page.getByRole('tree', { name: 'Layers', exact: true })
  const row = tree.locator('[role="treeitem"][data-layer-id="heading"]')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const heading = frame.locator('[data-sigil-id="heading"]')
  const ghost = page.locator('.sigil-drag-feedback')
  async function dragAfterLayer() {
    const origin = await point(block)
    const destination = await point(row, 0.79)
    await page.mouse.move(origin.x, origin.y)
    await page.mouse.down()
    await page.mouse.move(destination.x, destination.y, { steps: 8 })
    await expect(row).toHaveAttribute('data-layer-drop', 'after')
    await expect(ghost.locator('span')).toHaveText('After ' + (await heading.textContent()))
  }
  async function lock(locked: boolean) {
    await page.evaluate((value) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('heading', { locked: value })
    }, locked)
  }
  await expect(row).toBeInViewport({ ratio: 1 })
  await dragAfterLayer()
  await lock(true)
  await page.mouse.up()
  await expect(frame.getByText('Bring a notebook')).toHaveCount(0)
  await expect(ghost).toHaveCount(0)
  await lock(false)
  await dragAfterLayer()
  await page.mouse.up()
  const added = heading.locator('+ [data-sigil-id]')
  await expect(added).toHaveText('Bring a notebook')
  const id = (await added.getAttribute('data-sigil-id'))!
  await expect(tree.locator(`[role="treeitem"][data-layer-id="${id}"]`)).toBeFocused()
  await expect(ghost).toHaveCount(0)
})

test.describe('touch component moves at 320px', () => {
  test.use({ viewport: { width: 320, height: 760 }, hasTouch: true })

  async function openTouchPage(page: Page) {
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const children: ComponentNode[] = [
      {
        id: 'touch-source',
        type: 'text',
        tagName: 'p',
        content: 'Portable amplifier',
        style: { padding: '16px 0' },
      },
      {
        id: 'touch-locked',
        type: 'section',
        tagName: 'section',
        name: 'Closed wing',
        locked: true,
        style: { height: '68px', background: '#e2e8f0' },
      },
      {
        id: 'touch-band',
        type: 'text',
        tagName: 'p',
        content: 'Program',
        style: { height: '720px', background: '#f8fafc' },
      },
      {
        id: 'touch-destination',
        type: 'section',
        tagName: 'section',
        name: 'Afternoon studio',
        style: { 'min-height': '145px', background: '#dbeafe' },
      },
      {
        id: 'touch-tail',
        type: 'text',
        tagName: 'p',
        content: 'Closing notes',
        style: { height: '68px' },
      },
    ]
    await page.evaluate((nodes) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, { children: nodes })
    }, children)
    const frame = page.locator('.sigil-canvas-iframe')
    const canvas = page.frameLocator('.sigil-canvas-iframe')
    const source = canvas.locator(component('touch-source'))
    const locked = canvas.locator(component('touch-locked'))
    const destination = canvas.locator(component('touch-destination'))
    const handle = page.getByRole('button', { name: 'Drag to move component', exact: true })
    const dialog = page.getByRole('dialog', { name: 'Move component', exact: true })
    const ghost = page.locator('.sigil-drag-feedback')
    await expect(source).toBeVisible()
    return { frame, source, locked, destination, handle, dialog, ghost }
  }

  test('tapping the grip opens the destination picker and protected components have no grip', async ({
    page,
  }) => {
    const { source, locked, handle, dialog, ghost } = await openTouchPage(page)
    const lockedPoint = await point(locked)
    await page.touchscreen.tap(lockedPoint.x, lockedPoint.y)
    await expect(locked).toHaveAttribute('data-sigil-selected', '1')
    await expect(handle).toHaveCount(0)
    const sourcePoint = await point(source)
    await page.touchscreen.tap(sourcePoint.x, sourcePoint.y)
    await expect(source).toHaveAttribute('data-sigil-selected', '1')
    await expect(handle).toBeVisible()
    expect(
      await handle.evaluate((button) => {
        const { x, y, width, height } = button.getBoundingClientRect()
        return (
          width >= 44 &&
          height >= 44 &&
          button.contains(document.elementFromPoint(x + width / 2, y + height / 2)) &&
          document.documentElement.scrollWidth === innerWidth
        )
      }),
    ).toBe(true)
    await handle.tap()
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).tap()
    await expect(dialog).toHaveCount(0)
    await expect(handle).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(source.locator('+ section')).toHaveAttribute('data-sigil-id', 'touch-locked')
    await expect(ghost).toHaveCount(0)
  })

  test('a finger can pan the canvas, cancel a move, and drag beyond the viewport', async ({
    page,
    browserName,
  }, info) => {
    test.skip(browserName !== 'chromium', 'Real touch sequences require the Chromium CDP driver.')
    const { frame, source, locked, destination, handle, dialog, ghost } = await openTouchPage(page)
    const scroll = () =>
      frame.evaluate((element: HTMLIFrameElement) => element.contentWindow?.scrollY ?? 0)
    const session = await page.context().newCDPSession(page)
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
      position?: { x: number; y: number },
    ) => session.send('Input.dispatchTouchEvent', { type, touchPoints: position ? [position] : [] })
    try {
      const sourcePoint = await point(source)
      await page.touchscreen.tap(sourcePoint.x, sourcePoint.y)
      await expect(handle).toBeVisible()
      const viewport = (await frame.boundingBox())!
      const pan = { x: viewport.x + viewport.width / 2, y: viewport.y + viewport.height - 46 }
      await touch('touchStart', pan)
      await touch('touchMove', { ...pan, y: pan.y - 70 })
      await touch('touchMove', { ...pan, y: pan.y - 150 })
      await touch('touchEnd')
      await expect.poll(scroll).toBeGreaterThan(50)
      await expect(ghost).toHaveCount(0)
      await expect(source.locator('+ section')).toHaveAttribute('data-sigil-id', 'touch-locked')
      await frame.evaluate((element: HTMLIFrameElement) =>
        element.contentWindow!.scrollTo({ top: 0, behavior: 'instant' }),
      )

      const start = await point(handle)
      await touch('touchStart', start)
      await touch('touchMove', { x: start.x + 2, y: start.y + 2 })
      await expect(ghost).toHaveCount(0)
      await touch('touchMove', await point(locked))
      await expect(ghost).toHaveAttribute('data-placement', 'invalid')
      await touch('touchCancel')
      await expect(ghost).toHaveCount(0)
      await expect(dialog).toHaveCount(0)
      await expect(source.locator('+ section')).toHaveAttribute('data-sigil-id', 'touch-locked')

      await touch('touchStart', await point(handle))
      await touch('touchMove', { ...pan, y: viewport.y + viewport.height - 20 })
      await expect.poll(scroll).toBeGreaterThan(550)
      await expect(destination).toBeInViewport({ ratio: 1 })
      const drop = await point(destination)
      await touch('touchMove', drop)
      await expect(ghost).toHaveAttribute('data-placement', 'inside')
      await expect(ghost).toHaveText('Portable amplifierInside Afternoon studio')
      expect((await ghost.boundingBox())!.y + (await ghost.boundingBox())!.height).toBeLessThan(
        drop.y,
      )
      await info.attach('touch-drop-preview', {
        contentType: 'image/png',
        body: await page.screenshot(),
      })
      await touch('touchEnd')
      await expect(ghost).toHaveCount(0)
      await expect(dialog).toHaveCount(0)
      await expect(destination.locator(`:scope > ${component('touch-source')}`)).toBeVisible()
      await expect(source).toHaveAttribute('data-sigil-selected', '1')
      expect(
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
        ),
      ).toBe(true)
      await expect(source.locator('+ section')).toHaveAttribute('data-sigil-id', 'touch-locked')
    } finally {
      await session.detach()
    }
  })
})
