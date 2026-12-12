import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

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

async function openTransferPage(page: Page, withClipboard = false) {
  await page.goto(
    '/fixtures/viewport-sdk.html?sections' + (withClipboard ? '&layer-clipboard' : ''),
  )
  const children: ComponentNode[] = [
    { id: 'move-note', type: 'text', tagName: 'p', content: 'Registration note' },
    {
      id: 'move-workshop',
      type: 'section',
      name: 'Workshop directory',
      children: Array.from({ length: 8 }, (_, i) => ({
        id: 'move-anchor-' + i,
        type: 'text',
        tagName: 'p',
        content: 'Station ' + i,
      })),
    },
  ]
  await page.evaluate((children) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children })
    engine.select('move-note')
  }, children)
}

test('moves a component with the keyboard from destination search through anchor review', async ({
  page,
}) => {
  await openTransferPage(page)
  await page.getByRole('button', { name: 'Move component', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Move component', exact: true })
  const search = dialog.getByRole('searchbox', { name: 'Search destinations', exact: true })
  const destination = dialog.getByRole('combobox', { name: 'Destination', exact: true })
  const position = dialog.getByRole('combobox', { name: 'Placement', exact: true })
  await expect(search).toBeFocused()
  await expect(search).toHaveAccessibleDescription('↓ Results · Enter to continue')
  await search.fill('Workshop directory')
  await search.press('ArrowDown')
  await expect(destination).toBeFocused()
  await search.press('Enter')
  await expect(position).toBeFocused()
  await position.selectOption('before')

  const anchorSearch = dialog.getByRole('searchbox', { name: 'Search insertion anchors' })
  const anchor = dialog.getByRole('combobox', { name: 'Place before this component', exact: true })
  const confirm = dialog.getByRole('button', { name: 'Move', exact: true })
  await anchorSearch.fill('Station')
  await anchorSearch.press('Enter')
  await expect(anchor).toBeFocused()
  await anchorSearch.fill('Station 5')
  await page.keyboard.down('Enter')
  await expect(confirm).toBeFocused()
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await expect(dialog).toBeVisible()

  const workshop = page.frameLocator('.sigil-canvas-iframe').locator(component('move-workshop'))
  await expect(workshop.locator(component('move-note'))).toHaveCount(0)
  await confirm.press('Enter')
  await expect(
    workshop.locator(component('move-note') + ' + ' + component('move-anchor-5')),
  ).toHaveText('Station 5')
})

test('pastes a copied layer using the same keyboard search and explicit confirmation', async ({
  page,
}) => {
  await openTransferPage(page, true)
  const opened = await page.evaluate(async () => {
    const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
    return [
      await editor.runCommand('copy-layer-to-clipboard'),
      await editor.runCommand('paste-layer-from-clipboard'),
    ]
  })
  expect(opened).toEqual([true, true])
  const dialog = page.getByRole('dialog', { name: 'Paste copied layers', exact: true })
  const search = dialog.getByRole('searchbox', { name: 'Search destinations', exact: true })
  const destination = dialog.getByRole('combobox', { name: 'Destination', exact: true })
  const position = dialog.getByRole('combobox', { name: 'Position', exact: true })
  const confirm = dialog.getByRole('button', { name: 'Paste', exact: true })
  await expect(search).toHaveAccessibleDescription('↓ Results · Enter to continue')
  await search.fill('Workshop directory')
  await search.press('ArrowDown')
  await expect(destination).toBeFocused()
  await search.press('Enter')
  await expect(position).toBeFocused()
  await position.selectOption('before')

  const anchorSearch = dialog.getByRole('searchbox', { name: 'Search insertion anchors' })
  await anchorSearch.fill('Station 5')
  await page.keyboard.down('Enter')
  await expect(confirm).toBeFocused()
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await expect(dialog).toBeVisible()
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const workshop = canvas.locator(component('move-workshop'))
  await expect(workshop.getByText('Registration note', { exact: true })).toHaveCount(0)

  const layout = dialog.getByRole('button', { name: 'Preview layout', exact: true })
  await layout.press('Enter')
  await expect(dialog.getByRole('button', { name: 'Back to placement settings' })).toBeFocused()
  const preview = dialog.frameLocator('iframe')
  const outlined = preview.locator('[data-sigil-preview-focus="outlined"]')
  await expect(outlined).toHaveText('Registration note')
  await expect(preview.locator('[data-sigil-preview-focus="outlined"] + p')).toHaveText('Station 5')
  await dialog.getByRole('button', { name: 'Before placement', exact: true }).press('Enter')
  await expect(outlined).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(layout).toBeFocused()
  await expect(dialog.getByRole('combobox', { name: 'Insertion anchor', exact: true })).toHaveValue(
    'move-anchor-5',
  )
  await confirm.press('Enter')
  await expect(workshop.locator('p').nth(5)).toHaveText('Registration note')
  await expect(workshop.locator('p').nth(6)).toHaveText('Station 5')
  await expect(canvas.locator(component('move-note'))).toHaveText('Registration note')

  expect(
    await page.evaluate(() => {
      const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
      editor.engine.select('move-note')
      return editor.runCommand('paste-layer-from-clipboard')
    }),
  ).toBe(true)
  const recent = dialog.getByRole('button', {
    name: /Last placement.*Workshop directory.*Before Station 5/,
  })
  await expect(recent).toBeVisible()
  await recent.press('Enter')
  await expect(destination).toHaveValue('move-workshop')
  await expect(position).toBeFocused()
  await expect(position).toHaveValue('before')
  await expect(dialog.getByRole('combobox', { name: 'Insertion anchor' })).toHaveValue(
    'move-anchor-5',
  )
  await expect(confirm).toBeEnabled()
  await expect(workshop.getByText('Registration note', { exact: true })).toHaveCount(1)
  await position.selectOption('end')
  await confirm.press('Enter')
  await expect(workshop.locator('p').last()).toHaveText('Registration note')
  await expect(workshop.getByText('Registration note', { exact: true })).toHaveCount(2)
})

test.describe('320px recent destinations', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } })

  test('reuses the last placement across move, copy, and paste while its anchor is available', async ({
    page,
  }) => {
    await openTransferPage(page, true)
    const run = (id: string) =>
      page.evaluate((id) => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        editor.engine.select('move-note')
        return editor.runCommand(id)
      }, id)
    const dialog = (name: string) => page.getByRole('dialog', { name, exact: true })
    const target = (dialog: Locator) => dialog.getByRole('combobox', { name: 'Destination' })
    const last = (dialog: Locator, name: RegExp) => dialog.getByRole('button', { name })
    const canvas = page.frameLocator('.sigil-canvas-iframe')
    const workshop = canvas.locator(component('move-workshop'))
    const notes = workshop.getByText('Registration note', { exact: true })
    const anchorId = 'move-anchor-5'

    expect(await run('move-to')).toBe(true)
    const move = dialog('Move component')
    await target(move).selectOption('move-workshop')
    await move.getByRole('combobox', { name: 'Placement' }).selectOption('before')
    await move.getByRole('combobox', { name: 'Place before this component' }).selectOption(anchorId)
    await move.getByRole('button', { name: 'Move', exact: true }).tap()
    await expect(notes).toHaveCount(1)

    expect(await run('copy-to')).toBe(true)
    const copy = dialog('Copy to')
    const reuse = last(copy, /Last placement.*Workshop directory.*Before Station 5/)
    await expect(reuse).toBeVisible()
    expect((await reuse.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await reuse.tap()
    await expect(target(copy)).toHaveValue('move-workshop')
    await expect(copy.getByRole('combobox', { name: 'Placement' })).toBeFocused()
    await expect(copy.getByRole('combobox', { name: 'Place before this component' })).toHaveValue(
      anchorId,
    )
    await expect(notes).toHaveCount(1)
    await copy.getByRole('button', { name: 'Create copy', exact: true }).tap()
    await expect(notes).toHaveCount(2)
    await expect(
      workshop.locator(component(anchorId) + ' + ' + component('move-anchor-6')),
    ).toHaveCount(1)

    expect(await run('copy-layer-to-clipboard')).toBe(true)
    expect(await run('paste-layer-from-clipboard')).toBe(true)
    const paste = dialog('Paste copied layers')
    await last(paste, /Last placement.*Before Station 5/).press('Enter')
    await expect(paste.getByRole('combobox', { name: 'Insertion anchor' })).toHaveValue(anchorId)
    const position = paste.getByRole('combobox', { name: 'Position' })
    await expect(position).toHaveValue('before')
    await position.selectOption('after')
    await paste.getByRole('button', { name: 'Paste', exact: true }).tap()
    await expect(workshop.locator(component(anchorId) + ' + p')).toHaveText('Registration note')
    await expect(notes).toHaveCount(3)

    expect(await run('copy-to')).toBe(true)
    await expect(last(copy, /Last placement.*After Station 5/)).toBeVisible()
    await page.evaluate((id) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(id, { name: 'Printing table' })
    }, anchorId)
    await expect(last(copy, /Last placement.*After Printing table/)).toBeVisible()
    await target(copy).selectOption(
      (await target(copy).locator('option').first().getAttribute('value'))!,
    )
    await expect(target(copy)).not.toHaveValue('move-workshop')
    await page.evaluate((id) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.remove(id)
    }, anchorId)
    await expect(last(copy, /Last placement/)).toBeHidden()
    await expect(last(copy, /Last destination.*Workshop directory/)).toBeVisible()
    await expect(notes).toHaveCount(3)
  })

  test('move, copy and clipboard paste share recent destinations', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await openTransferPage(page, true)
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      const tree = engine.getTree()
      engine.update(tree.id, {
        children: [
          ...(tree.children ?? []),
          { id: 'move-handout', type: 'section', name: 'Handout table' },
          { id: 'move-desk', type: 'section', name: 'Registration desk' },
        ],
      })
    })
    const runFromNote = (commands: string[]) =>
      page.evaluate(async (ids) => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        editor.engine.select('move-note')
        const results = []
        for (const id of ids) results.push(await editor.runCommand(id))
        return results
      }, commands)
    const canvas = page.frameLocator('.sigil-canvas-iframe')
    const workshop = canvas.locator(component('move-workshop'))
    const handout = canvas.locator(component('move-handout'))
    const note = (inContainer: Locator) =>
      inContainer.getByText('Registration note', { exact: true })

    expect(await runFromNote(['move-to'])).toEqual([true])
    const move = page.getByRole('dialog', { name: 'Move component', exact: true })
    await move
      .getByRole('combobox', { name: 'Destination', exact: true })
      .selectOption('move-workshop')
    await move.getByRole('button', { name: 'Move', exact: true }).tap()
    await expect(note(workshop)).toHaveCount(1)

    expect(await runFromNote(['copy-to'])).toEqual([true])
    const copy = page.getByRole('dialog', { name: 'Copy to', exact: true })
    await copy
      .getByRole('combobox', { name: 'Destination', exact: true })
      .selectOption('move-handout')
    await copy.getByRole('button', { name: 'Create copy', exact: true }).tap()
    await expect(note(handout)).toHaveCount(1)

    expect(await runFromNote(['copy-layer-to-clipboard', 'paste-layer-from-clipboard'])).toEqual([
      true,
      true,
    ])
    const paste = page.getByRole('dialog', { name: 'Paste copied layers', exact: true })
    const latest = paste.getByRole('button', { name: /Last destination.*Handout table/ })
    const recent = paste.getByText('Recent destinations', { exact: true })
    const older = paste.getByRole('button', { name: /Workshop directory/ })
    const search = paste.getByRole('searchbox', { name: 'Search destinations', exact: true })
    const destination = paste.getByRole('combobox', { name: 'Destination', exact: true })
    const position = paste.getByRole('combobox', { name: 'Position', exact: true })
    await destination.selectOption('move-workshop')
    await expect(latest).toBeVisible()
    await expect(recent).toBeHidden()
    await destination.selectOption('move-desk')
    await expect(older).toBeHidden()
    await recent.tap()
    await expect(older).toBeInViewport({ ratio: 1 })
    for (const control of [recent, older]) {
      const rect = (await control.boundingBox())!
      expect(Math.min(rect.height, rect.width)).toBeGreaterThanOrEqual(44)
    }
    expect(await paste.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('recent-transfer-destinations-320.png') })
    await older.press('Escape')
    await expect(recent).toBeFocused()
    await expect(older).toBeHidden()
    await expect(paste).toBeVisible()
    await search.fill('Not a real destination')
    await expect(destination).toBeDisabled()
    await recent.press('Enter')
    await older.tap()
    await expect(search).toHaveValue('')
    await expect(destination).toHaveValue('move-workshop')
    await expect(position).toBeFocused()
    await expect(older).toBeHidden()
    await expect(note(workshop)).toHaveCount(1)
    await position.selectOption('end')
    await paste.getByRole('button', { name: 'Paste', exact: true }).tap()
    await expect(note(workshop)).toHaveCount(2)
    await expect(note(handout)).toHaveCount(1)
    expect(errors).toEqual([])
  })

  test('a pinned destination follows its name and availability across move, copy and paste', async ({
    page,
  }, info) => {
    const errors = await prepareDemo(page)
    await openTransferPage(page, true)
    const commands = (ids: string[]) =>
      page.evaluate(async (ids) => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        const results = []
        for (const id of ids) results.push(await editor.runCommand(id))
        return results
      }, ids)
    const snapshot = () =>
      page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
    const original = await snapshot()
    expect(await commands(['move-to'])).toEqual([true])
    const move = page.getByRole('dialog', { name: 'Move component', exact: true })
    await move
      .getByRole('combobox', { name: 'Destination', exact: true })
      .selectOption('move-workshop')
    const movePin = move.getByRole('button', { name: 'Pin destination', exact: true })
    await movePin.tap()
    await expect(movePin).toHaveAttribute('aria-pressed', 'true')
    await expect(movePin).toBeFocused()
    await move.getByRole('button', { name: 'Cancel', exact: true }).tap()
    expect(await snapshot()).toEqual(original)

    expect(await commands(['copy-to'])).toEqual([true])
    const copy = page.getByRole('dialog', { name: 'Copy to', exact: true })
    const copyPins = copy.getByText('Pinned destinations', { exact: true })
    await copyPins.tap()
    const beforeRename = copyPins.locator('..').getByRole('button', { name: /Workshop directory/ })
    await expect(beforeRename).toBeVisible()
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('move-workshop', { name: 'Afternoon workshop' })
    })
    const afterRename = copyPins.locator('..').getByRole('button', { name: /Afternoon workshop/ })
    await expect(afterRename).toBeVisible()
    await afterRename.tap()
    await expect(copy.getByRole('combobox', { name: 'Destination' })).toHaveValue('move-workshop')
    await expect(copy.getByRole('button', { name: 'Pin destination' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await copy.getByRole('button', { name: 'Cancel', exact: true }).tap()

    expect(await commands(['copy-layer-to-clipboard', 'paste-layer-from-clipboard'])).toEqual([
      true,
      true,
    ])
    const paste = page.getByRole('dialog', { name: 'Paste copied layers', exact: true })
    const summary = paste.getByText('Pinned destinations', { exact: true })
    await summary.tap()
    const chosen = summary.locator('..').getByRole('button', { name: /Afternoon workshop/ })
    await expect(chosen).toBeVisible()
    const setLocked = (locked: boolean) =>
      page.evaluate((locked) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('move-workshop', { locked })
      }, locked)
    await setLocked(true)
    await expect(summary).toBeHidden()
    await setLocked(false)
    await expect(summary).toBeVisible()
    await paste.getByRole('searchbox', { name: 'Search destinations' }).fill('No such container')
    await summary.tap()
    await expect(chosen).toBeVisible()
    if (info.project.name === 'chromium')
      await info.attach('pinned-destinations-320', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await chosen.tap()
    await expect(paste.getByRole('combobox', { name: 'Destination' })).toHaveValue('move-workshop')
    await expect(paste.getByRole('combobox', { name: 'Position' })).toBeFocused()
    const pastePin = paste.getByRole('button', { name: 'Pin destination', exact: true })
    await expect(pastePin).toHaveAttribute('aria-pressed', 'true')
    await pastePin.tap()
    await expect(pastePin).toHaveAttribute('aria-pressed', 'false')
    await expect(summary).toBeHidden()
    await paste.getByRole('combobox', { name: 'Position' }).selectOption('end')
    await paste.getByRole('button', { name: 'Paste', exact: true }).tap()
    await expect(paste).toBeHidden()
    const workshop = page.frameLocator('.sigil-canvas-iframe').locator(component('move-workshop'))
    await expect(workshop.locator('p').last()).toHaveText('Registration note')
    expect(errors).toEqual([])
  })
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

  async function visibleCanvasPoint(frame: Locator, id: string) {
    return frame.evaluate((element: HTMLIFrameElement, id) => {
      const doc = element.contentDocument!
      const target = doc.querySelector(`[data-sigil-id="${CSS.escape(id)}"]`)!
      const bounds = target.getBoundingClientRect()
      const iframe = element.getBoundingClientRect()
      const viewport = element.parentElement!.getBoundingClientRect()
      const originX = iframe.left + element.clientLeft
      const originY = iframe.top + element.clientTop
      const left = Math.max(bounds.left, 0, viewport.left - originX)
      const top = Math.max(bounds.top, 0, viewport.top - originY)
      const right = Math.min(
        bounds.right,
        doc.documentElement.clientWidth,
        viewport.right - originX,
      )
      const bottom = Math.min(
        bounds.bottom,
        doc.documentElement.clientHeight,
        viewport.bottom - originY,
      )
      if (left >= right || top >= bottom) return null
      const x = (left + right) / 2
      const y = (top + bottom) / 2
      if (!target.contains(doc.elementFromPoint(x, y))) return null
      return { x: originX + x, y: originY + y }
    }, id)
  }

  async function openTouchPage(page: Page, horizontal = false) {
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
    const nodes = horizontal
      ? [
          children[0]!,
          {
            ...children[3]!,
            style: { ...children[3]!.style, 'margin-inline-start': '710px' },
          },
        ]
      : children
    await page.evaluate((nodes) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, { children: nodes })
    }, nodes)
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
      frame.evaluate((element: HTMLIFrameElement) => {
        const root = element.contentDocument!.scrollingElement!
        return { y: root.scrollTop, end: root.scrollHeight - root.clientHeight }
      })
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
      await expect.poll(async () => (await scroll()).y).toBeGreaterThan(50)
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
      await expect
        .poll(async () => {
          const { end, y } = await scroll()
          return end - y
        })
        .toBeLessThan(2)
      expect((await scroll()).y).toBeGreaterThan(550)
      const drop = await visibleCanvasPoint(frame, 'touch-destination')
      expect(drop).not.toBeNull()
      await touch('touchMove', drop!)
      await expect(ghost).toHaveAttribute('data-placement', 'inside')
      await expect(ghost).toHaveText('Portable amplifierInside Afternoon studio')
      expect((await ghost.boundingBox())!.y + (await ghost.boundingBox())!.height).toBeLessThan(
        drop!.y,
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

  test('a touch drag scrolls a wide canvas from either visible side and drops in the revealed container', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Real touch sequences require the Chromium CDP driver.')
    const { frame, source, destination, handle, ghost } = await openTouchPage(page, true)
    await page.locator('.sigil-viewport-width-trigger').press('Enter')
    const width = page.getByRole('spinbutton', { name: 'Width (px)', exact: true })
    await width.fill('960')
    await width.press('Enter')

    const sourcePoint = await visibleCanvasPoint(frame, 'touch-source')
    expect(sourcePoint).not.toBeNull()
    await page.touchscreen.tap(sourcePoint!.x, sourcePoint!.y)
    await expect(source).toHaveAttribute('data-sigil-selected', '1')
    await expect(handle).toBeVisible()
    const viewport = page.locator('.sigil-canvas-viewport')
    const view = (await viewport.boundingBox())!
    const y = view.y + view.height / 2
    const left = { x: view.x + 22, y }
    const right = { x: view.x + view.width - 22, y }
    const scroll = () =>
      viewport.evaluate((el) => ({ x: el.scrollLeft, end: el.scrollWidth - el.clientWidth }))
    const scrollOverFrames = () =>
      viewport.evaluate(async (el) => {
        const start = el.scrollLeft
        for (let count = 0; count < 12; count++)
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
        return el.scrollLeft - start
      })
    expect((await scroll()).end).toBeGreaterThan(600)
    expect(await visibleCanvasPoint(frame, 'touch-destination')).toBeNull()

    const session = await page.context().newCDPSession(page)
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      position?: { x: number; y: number },
    ) => session.send('Input.dispatchTouchEvent', { type, touchPoints: position ? [position] : [] })
    try {
      await touch('touchStart', await point(handle))
      await touch('touchMove', { x: view.x + view.width - 44, y })
      const slow = await scrollOverFrames()
      expect(slow).toBeGreaterThan(0)
      await touch('touchMove', { x: view.x + view.width / 2, y })
      expect(await scrollOverFrames()).toBe(0)
      await touch('touchMove', right)
      expect(await scrollOverFrames()).toBeGreaterThan(slow * 2)
      await expect.poll(async () => (await scroll()).x).toBeGreaterThan(120)
      await touch('touchMove', left)
      await expect.poll(async () => (await scroll()).x).toBeLessThan(2)

      await touch('touchMove', right)
      await expect
        .poll(async () => {
          const { end, x } = await scroll()
          return end - x
        })
        .toBeLessThan(2)
      const drop = await visibleCanvasPoint(frame, 'touch-destination')
      expect(drop).not.toBeNull()
      await touch('touchMove', drop!)
      await expect(ghost.locator('span')).toHaveText('Inside Afternoon studio')
      await touch('touchEnd')
      await expect(destination.locator(`:scope > ${component('touch-source')}`)).toBeVisible()
      await expect(source).toHaveAttribute('data-sigil-selected', '1')
      await expect(ghost).toHaveCount(0)
      const width = await frame.evaluate(
        (element: HTMLIFrameElement) => element.contentWindow!.innerWidth,
      )
      expect(width).toBe(960)
    } finally {
      await session.detach()
    }
  })
})
