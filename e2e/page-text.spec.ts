import { expect, test, type Locator, type Page } from '@playwright/test'
import type { ComponentNode, HistoryEngine, SigilDoc } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { openCompactTextSearchOptions, prepareDemo } from './demo-fixture'
import { workshopRegistration } from './mixed-content'

const workshop: SigilDoc = {
  version: 1,
  root: {
    id: 'workshop',
    type: 'section',
    name: '工作坊',
    style: { padding: '20px' },
    children: [
      { id: 'headline', type: 'text', name: '公告標題', tagName: 'h1', content: '場次公告' },
      {
        id: 'schedule',
        type: 'text',
        name: '時段說明',
        tagName: 'p',
        content: '上午場次、下午場次',
      },
      {
        id: 'register',
        type: 'button',
        name: '報名連結',
        tagName: 'a',
        content: '場次報名',
        attributes: { href: '#reservation', title: '場次連結' },
      },
      {
        id: 'reservation',
        type: 'text',
        name: '預約須知',
        tagName: 'p',
        locked: true,
        content: '場次須預約',
        attributes: { id: 'reservation' },
        style: { 'margin-top': '110vh' },
      },
    ],
  },
}

async function openWorkshop(page: Page, doc: SigilDoc) {
  await page.addInitScript((initial) => {
    const key = 'sigil-demo-activity-v1'
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(initial))
  }, doc)
  await page.goto('/activity/')
}

async function readCanvasSearchHighlight(owner: Locator) {
  return owner.evaluate((el) => {
    const highlight = el.ownerDocument.defaultView?.CSS.highlights?.get('sigil-page-text-match')
    const range = highlight?.values().next().value
    if (!range || !el.contains(range.startContainer)) return null
    return { text: range.toString(), start: range.startOffset }
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px replacement layout' : 'Keyboard replacement layout', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 740 }, hasTouch: touch })

    test('tracks proofreading progress for exact matches and advances to unchecked text', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const live = page.frameLocator('.sigil-canvas-iframe')
      await expect(live.locator('[data-sigil-id]').first()).toBeVisible()
      const opened = await page.evaluate(() => {
        const sdk = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        sdk.engine.update(sdk.engine.getTree().id, {
          children: [
            {
              id: 'repeat',
              name: 'Repeated terms',
              type: 'text',
              content: 'Booking starts now. Booking closes at five.',
            },
            { id: 'middle', name: 'Desk notice', type: 'text', content: 'Booking at the desk' },
            {
              id: 'locked',
              name: 'Locked notice',
              type: 'text',
              locked: true,
              content: 'Booking with staff',
            },
          ],
        })
        return sdk.runCommand('find-replace')
      })
      expect(opened).toBe(true)
      const snapshot = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          return { doc: engine.toJSON(), steps: engine.getHistory().entries.length }
        })
      const original = await snapshot()
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (scope: Page | Locator, name: string) =>
        scope.getByRole('button', { name, exact: true })
      const finder = page.getByRole('dialog', { name: 'Find and replace', exact: true })
      const results = finder.getByRole('listbox').getByRole('option')
      const query = finder.getByRole('searchbox')
      const replacement = finder.getByRole('textbox', { name: 'Replace with' })
      const resume = button(finder, 'Continue proofreading')
      const bar = page.locator('.sigil-page-text-visit')
      const place = bar.getByRole('status')
      const advance = button(bar, 'Mark reviewed and advance')
      const mark = button(bar, 'Mark reviewed')
      const unmark = button(bar, 'Unmark reviewed')
      const back = button(bar, 'Return to text search')
      await query.fill('Booking')
      await replacement.fill('Registration')
      await expect(results).toHaveCount(4)
      await use(button(finder, 'Show on canvas'))
      await expect(place).toHaveText('1 / 4')
      await use(advance)
      await expect(place).toHaveText('2 / 4 · Reviewed 1 of 4')
      if (!touch) await expect(advance).toBeFocused()
      if (touch) {
        await expect(page.locator('.sigil-sdk-settings')).toBeHidden()
        expect((await page.locator('.sigil-canvas-iframe').boundingBox())!.height).toBeGreaterThan(
          260,
        )
      }
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('proofreading-on-canvas.png'),
          animations: 'disabled',
        })
      }
      await use(back)
      await expect(page.locator('.sigil-sdk-settings')).toBeVisible()
      await expect(results.nth(0)).toContainText('Reviewed')
      await expect(results.nth(1)).not.toContainText('Reviewed')
      await expect(query).toHaveValue('Booking')
      await expect(replacement).toHaveValue('Registration')
      await use(resume)
      await expect(place).toHaveText('2 / 4 · Reviewed 1 of 4')
      await use(advance)
      await expect(place).toHaveText('3 / 4 · Reviewed 2 of 4')
      await use(advance)
      await expect(live.locator('[data-sigil-id="locked"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await use(mark)
      await expect(place).toHaveText('4 / 4 · Reviewed 4 of 4')
      await expect(unmark).toBeVisible()
      await use(back)
      await expect(resume).toBeHidden()
      await use(button(finder, 'Replace all'))
      await expect(button(finder, 'Confirm 3 replacements')).toBeEnabled()
      await use(button(finder, 'Back'))
      expect(await snapshot()).toEqual(original)

      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('middle', { content: 'Booking at the updated desk' })
      })
      await expect(results.nth(2)).not.toContainText('Reviewed')
      await expect(results.nth(3)).toContainText('Reviewed')
      await use(resume)
      await expect(place).toHaveText('3 / 4 · Reviewed 3 of 4')
      await use(mark)
      await expect(unmark).toBeVisible()
      await use(unmark)
      await expect(place).toHaveText('3 / 4 · Reviewed 3 of 4')
      expect(errors).toEqual([])
    })

    test('previews reviewed replacements in the page layout and rechecks a stale draft', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const live = page.frameLocator('.sigil-canvas-iframe')
      await expect(live.locator('[data-sigil-id]').first()).toBeVisible()
      const opened = await page.evaluate(() => {
        const sdk = (window as unknown as { __sigil: SigilEditor }).__sigil
        const { engine } = sdk
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'title',
              type: 'text',
              tagName: 'h2',
              name: 'Workshop title',
              content: 'Book',
              style: { width: '174px', 'font-size': '20px', 'line-height': '24px' },
            },
            {
              id: 'copy',
              type: 'text',
              tagName: 'p',
              name: 'Keep notice',
              content: 'Book in person',
            },
            {
              id: 'register',
              type: 'text',
              tagName: 'a',
              name: 'Registration link',
              content: 'Book',
              attributes: { href: '#details' },
              style: { display: 'inline-block' },
            },
            {
              id: 'locked',
              type: 'text',
              tagName: 'p',
              content: 'Book at the desk',
              attributes: { id: 'details' },
              locked: true,
              style: { 'margin-top': '420px' },
            },
          ],
        })
        return sdk.runCommand('find-replace')
      })
      expect(opened).toBe(true)
      const snapshot = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          return { doc: engine.toJSON(), steps: engine.getHistory().entries.length }
        })
      const original = await snapshot()
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const dialog = page.getByRole('dialog', { name: 'Find and replace', exact: true })
      const button = (host: Locator, name: string) =>
        host.getByRole('button', { name, exact: true })
      const replacement = 'Reserve a place in the weekend printmaking workshop'
      await dialog.getByRole('searchbox', { name: 'Find text' }).fill('Book')
      await dialog.getByRole('textbox', { name: 'Replace with' }).fill(replacement)
      await use(button(dialog, 'Replace all'))
      const replacementRows = dialog.getByRole('list', { name: 'Replacement preview' })
      const keep = replacementRows.getByRole('checkbox', { name: /Keep notice/ })
      await (touch ? keep.tap() : keep.press('Space'))
      await expect(keep).not.toBeChecked()
      await use(button(replacementRows, 'Edit text for change 3 · Registration link'))
      const custom = page.getByRole('dialog', { name: 'Edit text for change 3', exact: true })
      await custom
        .getByRole('textbox', { name: 'Replacement for this match' })
        .fill('Reserve online')
      await use(button(custom, 'Apply text'))
      await use(button(dialog, 'Filter preview'))
      const filter = dialog.getByRole('combobox', { name: 'Show changes', exact: true })
      await filter.selectOption({ label: 'Included' })
      const previewButton = button(dialog, 'Preview replacement layout')
      const canvasWidth = await page
        .locator('iframe.sigil-canvas-iframe')
        .evaluate((el) => el.clientWidth)
      await use(previewButton)
      const preview = page.getByRole('dialog', { name: 'Replacement layout', exact: true })
      const panes = preview.locator('.sigil-page-change-preview-panes iframe')
      const readFrame = (index: number) =>
        panes.nth(index).evaluate((frame: HTMLIFrameElement) => {
          const view = frame.contentDocument
          const node = (id: string) => view?.querySelector('[data-sigil-id="' + id + '"]')
          return {
            width: frame.contentWindow?.innerWidth,
            title: node('title')?.textContent,
            titleHeight: node('title')?.getBoundingClientRect().height,
            copy: node('copy')?.textContent,
            link: node('register')?.textContent,
            locked: node('locked')?.textContent,
            focused: view
              ?.querySelector('[data-sigil-batch-preview-current]')
              ?.getAttribute('data-sigil-id'),
          }
        })
      const device = preview.locator('.sigil-page-change-preview-devices')
      await expect.poll(async () => (await readFrame(0)).width).toBe(canvasWidth)
      await use(button(device, 'Mobile'))
      await expect
        .poll(() => readFrame(0))
        .toMatchObject({
          width: 375,
          title: 'Book',
          titleHeight: 24,
          focused: 'title',
        })
      await expect
        .poll(() => readFrame(1))
        .toMatchObject({
          width: 375,
          title: replacement,
          copy: 'Book in person',
          link: 'Reserve online',
          locked: 'Book at the desk',
        })
      expect((await readFrame(1)).titleHeight).toBeGreaterThan((await readFrame(0)).titleHeight!)
      if (touch) {
        const versions = preview.getByRole('group', { name: 'Preview version', exact: true })
        await use(button(versions, 'Before'))
        await expect(button(versions, 'Before')).toHaveAttribute('aria-pressed', 'true')
        await use(button(versions, 'After'))
        await expect(button(versions, 'After')).toHaveAttribute('aria-pressed', 'true')
        if (info.project.name === 'chromium')
          await page.screenshot({
            path: info.outputPath('replacement-layout-320.png'),
            animations: 'disabled',
          })
      }
      const next = button(preview, 'Next changed layer')
      await use(next)
      await expect.poll(async () => (await readFrame(1)).focused).toBe('register')
      await use(button(preview, 'Back to replacement list'))
      await expect(previewButton).toBeFocused()
      await expect(filter).toHaveValue('included')
      await expect(replacementRows).toContainText('Reserve online')
      expect(await snapshot()).toEqual(original)

      await use(previewButton)
      await expect.poll(async () => (await readFrame(1)).focused).toBe('register')
      await expect(button(device, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('copy', { content: 'Check availability in person' })
      })
      const apply = button(preview, 'Confirm 2 replacements')
      await expect(apply).toBeDisabled()
      await expect(
        preview.getByRole('status').filter({ hasText: 'The page changed.' }),
      ).toBeVisible()
      await use(button(preview, 'Back to replacement list'))
      await expect(filter).toHaveValue('included')
      await expect(replacementRows).toContainText('Reserve online')
      const beforeApply = await snapshot()
      await use(previewButton)
      await expect.poll(async () => (await readFrame(1)).copy).toBe('Check availability in person')
      await use(apply)
      await expect(preview).toBeHidden()
      await expect(dialog.getByRole('listbox', { name: 'Search results' })).toBeFocused()
      await expect(live.locator('[data-sigil-id="title"]')).toHaveText(replacement)
      await expect(live.getByRole('link', { name: 'Reserve online' })).toHaveAttribute(
        'href',
        '#details',
      )
      await expect(live.locator('[data-sigil-id="locked"]')).toHaveText('Book at the desk')
      expect((await snapshot()).steps).toBe(beforeApply.steps + 1)
      await use(button(dialog, 'Cancel'))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil.engine.undo(),
      )
      expect((await snapshot()).doc).toEqual(beforeApply.doc)
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })
  })
}

test('keeps only exact text selections when the host changes a reviewed occurrence', async ({
  page,
}) => {
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  await expect(frame.getByRole('heading', { name: 'Morning session' })).toBeVisible()
  const opened = await page.evaluate(() => {
    const sdk = (window as unknown as { __sigil: SigilEditor }).__sigil
    const root = sdk.engine.getTree().id
    sdk.engine.insert(root, {
      id: 'studio-entry',
      type: 'text',
      tagName: 'p',
      content: 'Book a studio place',
    })
    sdk.engine.insert(root, {
      id: 'museum-entry',
      type: 'text',
      tagName: 'p',
      content: 'Book a museum place',
    })
    return sdk.runCommand('find-replace')
  })
  expect(opened).toBe(true)
  const dialog = page.getByRole('dialog', { name: 'Find and replace' })
  await dialog.getByRole('searchbox', { name: 'Find text' }).fill('Book')
  await dialog.getByRole('textbox', { name: 'Replace with' }).fill('Request')
  await dialog.getByRole('button', { name: 'Select matches' }).press('Enter')
  const list = dialog.getByRole('listbox')
  await list.press('Space')
  await list.press('ArrowDown')
  await list.press('Space')
  await dialog.getByRole('button', { name: 'Replace selected', exact: true }).press('Enter')
  await expect(
    dialog.getByRole('button', { name: 'Confirm selected replacements (2)' }),
  ).toBeVisible()
  await dialog.getByRole('button', { name: /^Edit text for change 2 / }).press('Enter')
  const staleEditor = page.getByRole('dialog', { name: 'Edit text for change 2', exact: true })
  await staleEditor.getByRole('textbox', { name: 'Replacement for this match' }).fill('Reserve')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('museum-entry', { content: 'Book a gallery place' })
  })
  await expect(staleEditor).toBeHidden()
  await expect(dialog.getByRole('status')).toContainText('Cleared changed selections (1)')
  await expect(list.getByRole('option', { name: /studio/ })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(list.getByRole('option', { name: /gallery/ })).toHaveAttribute(
    'aria-selected',
    'false',
  )
  await expect(
    dialog.getByRole('button', { name: 'Confirm selected replacements (2)' }),
  ).toBeHidden()
  await dialog.getByRole('button', { name: 'Replace selected', exact: true }).press('Enter')
  await dialog.getByRole('button', { name: /^Edit text for change 1 / }).press('Enter')
  const studioEditor = page.getByRole('dialog', { name: 'Edit text for change 1', exact: true })
  await studioEditor.getByRole('textbox', { name: 'Replacement for this match' }).fill('Secure')
  await studioEditor.getByRole('button', { name: 'Apply text' }).press('Enter')
  await dialog.getByRole('button', { name: 'Confirm selected replacements (1)' }).press('Enter')
  await expect(frame.locator('[data-sigil-id=studio-entry]')).toHaveText('Secure a studio place')
  await expect(frame.locator('[data-sigil-id=museum-entry]')).toHaveText('Book a gallery place')
})

test('returns to a reviewed selection with its exact remaining changes and canvas width', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const iframe = page.locator('iframe.sigil-canvas-iframe')
  const frame = iframe.contentFrame()
  const canvasWidth = () => iframe.evaluate((el) => el.clientWidth)
  await page.getByRole('button', { name: /^Canvas width/ }).press('Enter')
  const width = page.getByRole('dialog', { name: 'Canvas width', exact: true })
  await width.getByRole('spinbutton', { name: 'Width (px)' }).fill('820')
  await width.getByRole('button', { name: 'Apply', exact: true }).press('Enter')
  await expect.poll(canvasWidth).toBe(820)
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const root = engine.getTree().id
    engine.insert(root, { id: 'studio-copy', type: 'text', content: 'Book a studio place' })
    engine.insert(root, {
      id: 'mobile-copy',
      type: 'text',
      content: 'Book a mobile seat',
      hiddenOn: ['desktop', 'tablet'],
    })
  })
  await page.getByRole('button', { name: 'Find and replace', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Find and replace', exact: true })
  await dialog.getByRole('combobox', { name: 'Search device' }).selectOption('all')
  await dialog.getByRole('searchbox', { name: 'Find text' }).fill('Book')
  await dialog.getByRole('textbox', { name: 'Replace with' }).fill('Request')
  await dialog.getByRole('button', { name: 'Select matches', exact: true }).press('Enter')
  const list = dialog.getByRole('listbox')
  await list.press('Space')
  await list.press('ArrowDown')
  await list.press('Space')
  await dialog.getByRole('button', { name: 'Replace selected', exact: true }).press('Enter')
  await dialog.getByRole('button', { name: /^Edit text for change 1 / }).press('Enter')
  const editor = page.getByRole('dialog', { name: 'Edit text for change 1', exact: true })
  await editor.getByRole('textbox', { name: 'Replacement for this match' }).fill('Reserve')
  await editor.getByRole('button', { name: 'Apply text' }).press('Enter')
  await dialog.getByRole('button', { name: /^Canvas: change 2 / }).press('Enter')
  await expect(dialog).toBeHidden()
  await expect(frame.locator('[data-sigil-id="mobile-copy"]')).toHaveAttribute(
    'data-sigil-selected',
    '1',
  )
  await expect.poll(canvasWidth).not.toBe(820)
  const mobile = frame.locator('[data-sigil-id="mobile-copy"]')
  const editMatch = page.getByRole('button', { name: 'Edit match', exact: true })
  await editMatch.press('Enter')
  await expect
    .poll(() => readCanvasRange(mobile))
    .toEqual({ text: 'Book', start: 0, focused: true })
  await page.keyboard.insertText('Reserve')
  await page.getByRole('button', { name: 'Done editing', exact: true }).press('Enter')
  await expect(mobile).toHaveText('Reserve a mobile seat')

  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.insert(engine.getTree().id, {
      id: 'new-copy',
      type: 'text',
      content: 'Book a new place',
    })
  })
  const canvasReview = page.getByRole('group', { name: 'Review text on canvas' })
  await expect(canvasReview.getByRole('status')).toHaveText('Original match changed')
  await expect(editMatch).toBeHidden()
  await canvasReview.getByRole('button', { name: 'Previous search match' }).press('Enter')
  await expect(canvasReview.getByRole('status')).toHaveText('1 / 2')
  await expect(canvasReview.getByRole('button', { name: 'Next search match' })).toBeDisabled()
  const studio = frame.locator('[data-sigil-id="studio-copy"]')
  await expect.poll(() => readCanvasSearchHighlight(studio)).toEqual({ text: 'Book', start: 0 })
  await editMatch.press('Enter')
  await expect
    .poll(() => readCanvasRange(studio))
    .toEqual({ text: 'Book', start: 0, focused: true })
  await expect(canvasReview).toBeHidden()
  const returnToPreview = page.getByRole('button', {
    name: 'Return to replacement preview',
    exact: true,
  })
  await expect(returnToPreview).toHaveAttribute('aria-keyshortcuts', 'F2')
  await page.keyboard.press('F2')
  await expect.poll(canvasWidth).toBe(820)
  await expect(dialog.getByRole('status')).toContainText(
    'Skipped changed or unavailable matches (1)',
  )
  const review = dialog.getByRole('list', { name: 'Replacement preview' })
  await expect(review.getByRole('listitem')).toHaveCount(1)
  await expect(review.getByRole('button', { name: /^Canvas: change 1 / })).toBeFocused()
  await expect(review.locator('ins')).toHaveText('Reserve')
  await dialog.getByRole('button', { name: 'Confirm selected replacements (1)' }).press('Enter')
  await expect(frame.locator('[data-sigil-id="studio-copy"]')).toHaveText('Reserve a studio place')
  await expect(frame.locator('[data-sigil-id="new-copy"]')).toHaveText('Book a new place')
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  await expect(mobile).toHaveText('Reserve a mobile seat')
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px device review' : 'desktop device review', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 840 }, hasTouch: touch })

    test('limits proofreading and replacement to mobile-only text from the search form', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'morning-mobile',
              type: 'text',
              tagName: 'p',
              content: 'Book a morning seat',
              hiddenOn: ['desktop', 'tablet'],
            },
            { id: 'any-device', type: 'text', tagName: 'p', content: 'Book any session' },
            {
              id: 'evening-mobile',
              type: 'text',
              tagName: 'p',
              content: 'Book an evening seat',
              hiddenOn: ['desktop', 'tablet'],
            },
            {
              id: 'wide-layout',
              type: 'text',
              tagName: 'p',
              content: 'Book with a group',
              hiddenOn: ['mobile'],
            },
          ],
        })
      })
      await activate(button('Desktop'))
      await activate(button('Find and replace'))
      const finder = page.getByRole('dialog', { name: 'Find and replace', exact: true })
      const device = finder.getByRole('combobox', { name: 'Search device', exact: true })
      const query = finder.getByRole('searchbox', { name: 'Find text', exact: true })
      const replacement = finder.getByRole('textbox', { name: 'Replace with', exact: true })
      const results = finder.getByRole('listbox').getByRole('option')
      await query.fill('Book')
      await replacement.fill('Reserve')
      await openCompactTextSearchOptions(finder)
      await device.selectOption('mobile')
      await expect(results).toHaveCount(3)
      await device.selectOption('shared')
      await expect(results).toHaveCount(1)
      await expect(results.first()).toContainText('Book any session')
      await device.selectOption({ label: 'Mobile only' })
      await expect(results).toHaveCount(2)
      await expect(results.last()).toContainText('Book an evening seat')
      if (touch && info.project.name === 'chromium') {
        expect(await finder.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
        await page.screenshot({ path: info.outputPath('mobile-only-page-search-320.png') })
      }

      const frame = page.frameLocator('.sigil-canvas-iframe')
      const node = (id: string) => frame.locator(`[data-sigil-id="${id}"]`)
      await activate(button('Edit on canvas'))
      await expect(node('morning-mobile')).toHaveAttribute('contenteditable', 'true')
      await expect(button('Mobile')).toHaveAttribute('aria-pressed', 'true')
      await activate(button('Next match'))
      await expect(node('evening-mobile')).toHaveAttribute('contenteditable', 'true')
      await activate(button('Back to results'))
      await expect(device).toHaveValue('mobile-only')
      await expect(query).toHaveValue('Book')
      await expect(replacement).toHaveValue('Reserve')
      await expect(button('Desktop')).toHaveAttribute('aria-pressed', 'true')

      await activate(button('Replace all'))
      await expect(finder.getByRole('status')).toContainText('Mobile only')
      await expect(
        finder.getByRole('list', { name: 'Replacement preview' }).getByRole('listitem'),
      ).toHaveCount(2)
      await activate(button('Confirm 2 replacements'))
      await expect(node('morning-mobile')).toHaveText('Reserve a morning seat')
      await expect(node('evening-mobile')).toHaveText('Reserve an evening seat')
      await expect(node('any-device')).toHaveText('Book any session')
      await expect(node('wide-layout')).toHaveText('Book with a group')
      expect(errors).toEqual([])
    })

    test('reviews mobile-only replacements across pages and restores the selected preview device', async ({
      page,
    }) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const canvas = page.locator('iframe.sigil-canvas-iframe')
      const frame = canvas.contentFrame()
      const canvasWidth = () => canvas.evaluate((element) => element.clientWidth)
      const width = page.getByRole('dialog', { name: 'Canvas width', exact: true })
      await activate(page.getByRole('button', { name: /^Canvas width/ }))
      await width.getByRole('spinbutton', { name: 'Width (px)' }).fill('820')
      await activate(width.getByRole('button', { name: 'Apply', exact: true }))
      await expect.poll(canvasWidth).toBe(820)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const mobile = (index: number): ComponentNode => ({
          id: `review-mobile-${index}`,
          type: 'text',
          name: `Mobile copy ${index}`,
          content: `Campaign mobile copy ${index}`,
          hiddenOn: ['desktop', 'tablet'],
        })
        engine.update(engine.getTree().id, {
          children: [
            { id: 'review-shared', type: 'text', name: 'Shared copy', content: 'Campaign shared' },
            {
              id: 'review-tablet',
              type: 'text',
              content: 'Campaign tablet',
              hiddenOn: ['desktop', 'mobile'],
            },
            {
              id: 'review-desktop',
              type: 'text',
              content: 'Campaign desktop',
              hiddenOn: ['tablet', 'mobile'],
            },
            ...Array.from({ length: 32 }, (_, index) => mobile(index + 1)),
            { ...mobile(33), locked: true },
          ],
        })
      })
      await activate(button('Find and replace'))
      const dialog = page.getByRole('dialog', { name: 'Find and replace', exact: true })
      const control = (name: string) => dialog.getByRole('button', { name, exact: true })
      const status = dialog.locator('.sigil-page-text-status')
      await openCompactTextSearchOptions(dialog)
      await dialog.getByRole('combobox', { name: 'Search device' }).selectOption('all')
      await dialog.getByRole('searchbox', { name: 'Find text' }).fill('Campaign')
      await dialog.getByRole('textbox', { name: 'Replace with' }).fill('Workshop')
      await activate(control('Replace all'))
      await activate(control('Filter preview'))
      const device = dialog.getByRole('combobox', { name: 'Visible on', exact: true })
      const review = dialog.getByRole('list', { name: 'Replacement preview' })
      const rows = review.getByRole('listitem')
      await device.selectOption('shared')
      await expect(rows).toHaveCount(1)
      await expect(review.getByRole('checkbox')).toHaveAccessibleDescription(
        /Shared across devices/,
      )
      await device.selectOption('mobile')
      await expect(status).toContainText('Showing 33 of 35 changes')
      const sharedVisit = review.getByRole('button', { name: /^Canvas: change 1 · Shared copy$/ })
      await activate(sharedVisit)
      await expect(dialog).toBeHidden()
      await expect.poll(canvasWidth).toBeLessThanOrEqual(480)
      await expect(frame.locator('[data-sigil-id="review-shared"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await activate(button('Return to replacement preview'))
      await expect.poll(canvasWidth).toBe(820)
      await expect(device).toHaveValue('mobile')
      await expect(sharedVisit).toBeFocused()
      await expect(control('Confirm 35 replacements')).toBeEnabled()

      await device.selectOption('mobile-only')
      await expect(status).toContainText('Showing 32 of 35 changes')
      await expect(rows).toHaveCount(30)
      await activate(control('Next changes'))
      await expect(rows).toHaveCount(2)
      await activate(control('Select only matching changes'))
      await expect(control('Confirm 32 replacements')).toBeEnabled()
      await activate(control('Clear preview filters'))
      await expect(device).toHaveValue('all')
      await expect(
        review.getByRole('checkbox', { name: /^Apply change 1 · Shared copy$/ }),
      ).not.toBeChecked()
      await activate(control('Confirm 32 replacements'))
      await expect(status).toContainText('Replaced (32)')
      const content = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        return engine.getTree().children!.map((node) => node.content)
      })
      expect(content).toEqual([
        'Campaign shared',
        'Campaign tablet',
        'Campaign desktop',
        ...Array.from({ length: 32 }, (_, index) => `Workshop mobile copy ${index + 1}`),
        'Campaign mobile copy 33',
      ])
      expect(errors).toEqual([])
    })
  })
}

test('resumes canvas proofreading in the same container and preserves its replacement draft', async ({
  page,
}) => {
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  await expect(frame.getByRole('heading', { name: 'Morning session' })).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const root = engine.getTree().id
    engine.insert(root, {
      id: 'other-workshop',
      type: 'text',
      content: 'Book the afternoon workshop',
    })
    engine.insert(root, {
      id: 'morning-workshop',
      type: 'section',
      name: 'Morning workshop',
      children: [
        {
          id: 'morning-heading',
          type: 'text',
          tagName: 'h2',
          content: 'Book the morning workshop',
        },
        { id: 'intro', type: 'text', content: 'Book a studio place' },
        { id: 'tickets', type: 'text', content: 'Book tickets' },
      ],
    })
    engine.select('intro')
  })
  const trigger = page.getByRole('button', { name: 'Find and replace', exact: true })
  await trigger.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Find and replace' })
  const scope = dialog.getByRole('combobox', { name: 'Search scope' })
  const type = dialog.getByRole('combobox', { name: 'Text type' })
  const lockStatus = dialog.getByRole('combobox', { name: 'Lock status' })
  const results = dialog.getByRole('listbox')
  const draft = dialog.getByRole('textbox', { name: 'Replace with' })
  await dialog.getByRole('searchbox').fill('Book')
  await draft.fill('Reserve')
  await expect(results.getByRole('option')).toHaveCount(4)
  await scope.selectOption({ label: 'Morning workshop' })
  await expect(results.getByRole('option')).toHaveCount(3)
  await type.selectOption({ label: 'Other text' })
  await lockStatus.selectOption('unlocked')
  await expect(results.getByRole('option')).toHaveCount(2)
  await results.press('F2')
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('button', { name: 'Back to results' })).toBeVisible()
  await page.keyboard.insertText('Request')
  await page.keyboard.press('F2')
  await expect(scope).toHaveValue('morning-workshop')
  await expect(type).toHaveValue('other')
  await expect(lockStatus).toHaveValue('unlocked')
  await expect(draft).toHaveValue('Reserve')
  await expect(results).toBeFocused()
  await expect(results.getByRole('option')).toHaveCount(1)
  await expect(results.getByRole('option', { selected: true })).toContainText('Book tickets')
  await expect(frame.locator('[data-sigil-id=intro]')).toHaveText('Request a studio place')
  await dialog.getByRole('button', { name: 'Replace one' }).press('Enter')
  await expect(frame.locator('[data-sigil-id=tickets]')).toHaveText('Reserve tickets')
  await expect(frame.locator('[data-sigil-id=morning-heading]')).toHaveText(
    'Book the morning workshop',
  )
  await expect(frame.locator('[data-sigil-id=other-workshop]')).toHaveText(
    'Book the afternoon workshop',
  )
})

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  const touch = viewport.width === 375
  test.describe(`${viewport.width}px 尋找與取代`, () => {
    test.use({ viewport, hasTouch: touch })

    test('依鎖定狀態核對指定類型文字，返回後可取代未鎖定的結果', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: 700 })
      const errors = await prepareDemo(page)
      await openWorkshop(page, {
        version: 1,
        root: {
          id: 'registration-copy',
          type: 'section',
          children: [
            { id: 'studio-signup', type: 'text', tagName: 'button', content: '手作場次' },
            {
              id: 'protected-cards',
              type: 'section',
              locked: true,
              children: [
                { id: 'locked-signup', type: 'text', tagName: 'button', content: '貴賓場次' },
              ],
            },
            { id: 'tour-signup', type: 'text', tagName: 'button', content: '導覽場次' },
            { id: 'public-copy', type: 'text', tagName: 'p', content: '場次說明' },
          ],
        },
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const node = (id: string) =>
        page.frameLocator('iframe[title="編輯畫布"]').locator(`[data-sigil-id="${id}"]`)
      if (touch) await use(button('更多工具'))
      await use(button('尋找與取代'))
      const finder = page.getByRole('dialog', { name: '尋找與取代', exact: true })
      const results = finder.getByRole('listbox').getByRole('option')
      const lock = finder.getByRole('combobox', { name: '鎖定狀態' })
      const kind = finder.getByRole('combobox', { name: '文字類型' })
      const replace = finder.getByRole('button', { name: '全部取代', exact: true })
      await finder.getByRole('searchbox').fill('場次')
      await finder.getByRole('textbox', { name: '取代為' }).fill('梯次')
      await openCompactTextSearchOptions(finder)
      await kind.selectOption('button')
      await expect(results).toHaveCount(3)
      await lock.selectOption('locked')
      await expect(results).toHaveCount(1)
      await expect(results.first()).toContainText('貴賓場次')
      await expect(replace).toBeDisabled()
      if (touch) expect((await lock.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await use(button('跳到畫布'))
      await expect(node('locked-signup')).toHaveAttribute('data-sigil-selected', '1')
      await use(button('返回文字搜尋'))
      await expect(lock).toHaveValue('locked')
      await expect(kind).toHaveValue('button')
      await expect(finder.getByRole('textbox', { name: '取代為' })).toHaveValue('梯次')

      await lock.selectOption('unlocked')
      await expect(results).toHaveCount(2)
      expect(await finder.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      if (info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('page-text-lock-filter.png') })
      await use(replace)
      const review = finder.getByRole('list', { name: '取代預覽' })
      await expect(review.getByRole('listitem')).toHaveCount(2)
      await use(button('確認取代 2 處'))
      await expect(node('studio-signup')).toHaveText('手作梯次')
      await expect(node('tour-signup')).toHaveText('導覽梯次')
      await expect(node('locked-signup')).toHaveText('貴賓場次')
      await expect(node('public-copy')).toHaveText('場次說明')
      expect(errors).toEqual([])
    })

    test('瀏覽標示重點、返回搜尋後只取代符合篩選的文字', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: 640 })
      const errors = await prepareDemo(page)
      await openWorkshop(page, {
        version: 1,
        root: {
          id: 'highlight-page',
          type: 'section',
          children: [
            { id: 'ordinary', type: 'text', tagName: 'p', content: '一般場次' },
            {
              id: 'first-mark',
              type: 'text',
              tagName: 'mark',
              content: '追加場次',
            },
            {
              id: 'signup-link',
              type: 'text',
              tagName: 'a',
              attributes: { href: '/signup' },
              children: [
                {
                  id: 'signup-mark',
                  type: 'text',
                  tagName: 'mark',
                  children: [
                    { id: 'signup-label', type: 'text', tagName: 'strong', content: '候補場次' },
                  ],
                },
              ],
            },
            {
              id: 'mobile-mark',
              type: 'text',
              tagName: 'mark',
              content: '手機場次',
              locked: true,
              hiddenOn: ['desktop', 'tablet'],
            },
          ],
        },
      })
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => canvas.locator(`[data-sigil-id="${id}"]`)
      if (touch) await use(button('更多工具'))
      await use(button('尋找與取代'))
      const finder = page.getByRole('dialog', { name: '尋找與取代', exact: true })
      const filter = finder.getByRole('checkbox', { name: '只看標示重點' })
      const list = finder.getByRole('listbox')
      const query = finder.getByRole('searchbox', { name: '尋找文字' })
      const replace = finder.getByRole('button', { name: '全部取代', exact: true })
      const kind = finder.getByRole('combobox', { name: '文字類型' })
      await openCompactTextSearchOptions(finder)
      if (touch) {
        const toggle = finder.getByText('只看標示重點', { exact: true })
        expect((await toggle.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
        await toggle.tap()
      } else await filter.press('Space')
      await expect(filter).toBeChecked()
      await expect(query).toHaveValue('')
      await expect(replace).toBeHidden()
      await finder.getByRole('combobox', { name: '搜尋裝置' }).selectOption('all')
      await expect(list.locator('mark')).toHaveText(['追加場次', '候補場次', '手機場次'])
      await expect(finder.getByRole('status')).toContainText('找到 3 處重點')
      await expect(list.getByRole('option').last()).toContainText('手機')
      await kind.selectOption('link')
      await expect(list.locator('mark')).toHaveText(['候補場次'])
      await use(button('跳到畫布'))
      await expect(finder).toBeHidden()
      await use(button('返回文字搜尋'))
      await expect(filter).toBeChecked()
      await expect(kind).toHaveValue('link')
      await expect(list.getByRole('option', { selected: true }).locator('mark')).toHaveText(
        '候補場次',
      )
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'highlighted-text-320' : 'highlighted-text-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(button('在畫布編輯'))
      await expect(finder).toBeHidden()
      await expect(node('signup-label')).toHaveAttribute('contenteditable', 'true')
      await page.keyboard.insertText('改期場次')
      await use(button('返回搜尋結果'))
      await expect(filter).toBeChecked()
      await expect(kind).toHaveValue('link')
      await expect(list.locator('mark')).toHaveText(['改期場次'])
      await kind.selectOption('all')
      await query.fill('場次')
      await finder.getByRole('textbox', { name: '取代為' }).fill('課程')
      await use(replace)
      await expect(finder.getByRole('status')).toContainText('只看標示重點')
      await use(button('確認取代 2 處'))
      await expect(node('first-mark')).toHaveText('追加課程')
      await expect(node('signup-mark')).toHaveText('改期課程')
      await expect(node('signup-link')).toHaveAttribute('href', '/signup')
      await expect(node('ordinary')).toHaveText('一般場次')
      await expect(list.locator('mark')).toHaveText(['場次'])
      expect(errors).toEqual([])
    })

    test('依文字類型接續校稿與批次取代，保留連結目的地', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: 640 })
      const errors = await prepareDemo(page)
      await openWorkshop(page, {
        version: 1,
        root: {
          id: 'type-filter-page',
          type: 'section',
          children: [
            { id: 'filter-heading', type: 'text', tagName: 'h1', content: '場次公告' },
            {
              id: 'first-link',
              type: 'text',
              tagName: 'a',
              content: '場次報名',
              attributes: { href: '/signup' },
            },
            { id: 'filter-body', type: 'text', tagName: 'p', content: '場次說明' },
            { id: 'filter-button', type: 'button', content: '場次按鈕' },
            {
              id: 'second-link',
              type: 'text',
              tagName: 'a',
              content: '場次候補',
              attributes: { href: '/waitlist' },
            },
            {
              id: 'third-link',
              type: 'text',
              tagName: 'a',
              attributes: { href: '/guide' },
              children: [
                { id: 'third-label', type: 'text', tagName: 'strong', content: '場次須知' },
              ],
            },
          ],
        },
      })
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => canvas.locator(`[data-sigil-id="${id}"]`)
      const finder = page.getByRole('dialog', { name: '尋找與取代', exact: true })
      const type = finder.getByRole('combobox', { name: '文字類型', exact: true })
      const matches = finder.getByRole('listbox').getByRole('option')
      if (touch) await use(button('更多工具'))
      await use(button('尋找與取代'))
      await finder.getByRole('searchbox').fill('場次')
      await finder.getByRole('textbox', { name: '取代為' }).fill('課程')
      await expect(matches).toHaveCount(6)
      await openCompactTextSearchOptions(finder)
      for (const [category, label] of [
        ['heading', '場次公告'],
        ['button', '場次按鈕'],
        ['other', '場次說明'],
      ] as const) {
        await type.selectOption(category)
        await expect(matches).toHaveCount(1)
        await expect(matches.first()).toContainText(label)
      }
      await type.selectOption('link')
      await expect(matches).toHaveCount(3)
      await expect(matches.nth(2)).toContainText('場次須知')
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'text-kind-320' : 'text-kind-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(button('在畫布編輯'))
      await expect(finder).toBeHidden()
      await expect(node('first-link')).toHaveAttribute('data-sigil-selected', '1')
      await page.keyboard.insertText('工作坊')
      if (touch) await use(button('下一處'))
      else await page.keyboard.press('Shift+F2')
      await expect(node('second-link')).toHaveAttribute('data-sigil-selected', '1')
      await expect(node('first-link')).toHaveText('工作坊報名')
      await use(button('返回搜尋結果'))
      await expect(type).toHaveValue('link')
      await expect(matches).toHaveCount(2)
      await use(button('全部取代'))
      await expect(finder.getByRole('status')).toContainText('文字類型 · 連結')
      await use(button('確認取代 2 處'))
      await expect(node('second-link')).toHaveText('課程候補')
      await expect(node('third-label')).toHaveText('課程須知')
      await expect(node('third-link')).toHaveAttribute('href', '/guide')
      await expect(node('filter-button')).toHaveText('場次按鈕')
      await expect(node('filter-body')).toHaveText('場次說明')
      await finder.press('Escape')
      if (touch) await use(button('更多工具'))
      await use(button('復原'))
      await expect(node('second-link')).toHaveText('場次候補')
      await expect(node('third-label')).toHaveText('場次須知')
      await expect(node('first-link')).toHaveText('工作坊報名')
      expect(errors).toEqual([])
    })

    test('元件批次勾選涵蓋未展開的命中，清除時保留其他元件', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: 812 })
      const errors = await prepareDemo(page)
      const lines = Array.from({ length: 34 }, (_, i) => `梯次 ${i + 1} 的場次`)
      await openWorkshop(page, {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            { id: 'notice', type: 'text', name: '梯次公告', content: lines.join('\n') },
            { id: 'note', type: 'text', name: '備註', content: '其他場次' },
            {
              id: 'locked',
              type: 'text',
              name: '鎖定內容',
              content: '原場次、原場次',
              locked: true,
            },
          ],
        },
      })
      const trigger = page.getByRole('button', { name: '尋找與取代', exact: true })
      const more = page.getByRole('button', { name: '更多工具', exact: true })
      const act = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      if (touch && !(await trigger.isVisible())) await more.tap()
      await act(trigger)
      const dialog = page.getByRole('dialog', { name: '尋找與取代', exact: true })
      const button = (name: string) => dialog.getByRole('button', { name, exact: true })
      const list = dialog.getByRole('listbox', { name: '搜尋結果' })
      const group = dialog.locator('.sigil-page-text-pick-group')
      const status = dialog.getByRole('status')
      const row = (at: number) => list.locator(`[aria-posinset="${at}"]`)
      const select = button('勾選此元件')
      const clear = button('清除此元件勾選')
      const preview = button('取代所選')
      await dialog.getByRole('searchbox', { name: '尋找文字' }).fill('場次')
      await dialog.getByRole('textbox', { name: '取代為' }).fill('加開班')
      await act(button('勾選多處'))
      await expect(group).toContainText('梯次公告')
      await act(select)
      await expect(status).toContainText('已勾選 34 處')
      await expect(group).toContainText('此元件已勾選 34 / 34 處')
      await expect(list.getByRole('option', { selected: true })).toHaveCount(30)
      await act(button('下一批結果'))
      await expect(row(34)).toHaveAttribute('aria-selected', 'true')
      await expect(row(36)).toHaveAttribute('aria-disabled', 'true')
      const toggle = async (at: number) => {
        if (touch) await row(at).tap()
        else {
          await list.press('End')
          for (let i = 37; i > at; i--) await list.press('ArrowUp')
          await list.press('Space')
        }
      }
      await toggle(35)
      await expect(group).toContainText('備註')
      await expect(status).toContainText('已勾選 35 處')
      await toggle(34)
      await act(clear)
      await expect(group).toContainText('此元件已勾選 0 / 34 處')
      await expect(row(35)).toHaveAttribute('aria-selected', 'true')
      await expect(status).toContainText('已勾選 1 處')
      await act(select)
      await toggle(34)
      await expect(group).toContainText('此元件已勾選 33 / 34 處')
      if (info.project.name === 'chromium' && touch) {
        await info.attach('page-text-pick-component-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await act(preview)
      const confirm = button('確認取代所選 34 處')
      await expect(confirm).toBeVisible()
      await act(button('下一批修改'))
      await expect(dialog.getByRole('list', { name: '取代預覽' })).toContainText('備註')
      await act(button('返回'))
      await expect(row(34)).toHaveAttribute('aria-selected', 'false')
      await expect(row(35)).toHaveAttribute('aria-selected', 'true')
      await act(preview)
      await act(confirm)
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const notice = frame.locator('[data-sigil-id=notice]')
      const note = frame.locator('[data-sigil-id=note]')
      await expect(notice).toHaveJSProperty(
        'textContent',
        lines.map((line, i) => (i === 33 ? line : line.replace('場次', '加開班'))).join('\n'),
      )
      await expect(note).toHaveText('其他加開班')
      await expect(frame.locator('[data-sigil-id=locked]')).toHaveText('原場次、原場次')
      await act(button('取消'))
      const undo = page.getByRole('button', { name: '復原', exact: true })
      if (touch && !(await undo.isVisible())) await more.tap()
      await act(undo)
      await expect(notice).toHaveJSProperty('textContent', lines.join('\n'))
      await expect(note).toHaveText('其他場次')
      expect(errors).toEqual([])
    })

    test('以章節核對並勾選同名元件，保留其他章節和鎖定文字', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: 812 })
      const errors = await prepareDemo(page)
      const agenda = Array.from({ length: 31 }, (_, index) => `梯次 ${index + 1} 場次`).join('\n')
      await openWorkshop(page, {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          name: '手作課程',
          children: [
            { id: 'morning-title', type: 'text', tagName: 'h2', content: '工作坊' },
            { id: 'morning-agenda', type: 'text', name: '報名', content: agenda },
            { id: 'morning-note', type: 'text', name: '報名', content: '額外場次' },
            { id: 'locked', type: 'text', name: '公告', content: '鎖定場次', locked: true },
            { id: 'sub-title', type: 'text', tagName: 'h3', content: '候補名單' },
            { id: 'waiting', type: 'text', name: '報名', content: '候補場次' },
            { id: 'evening-title', type: 'text', tagName: 'h2', content: '工作坊' },
            { id: 'evening-agenda', type: 'text', name: '報名', content: '晚間場次' },
          ],
        },
      })
      const act = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const trigger = page.getByRole('button', { name: '尋找與取代', exact: true })
      const more = page.getByRole('button', { name: '更多工具', exact: true })
      if (touch && !(await trigger.isVisible())) await more.tap()
      await act(trigger)
      const dialog = page.getByRole('dialog', { name: '尋找與取代', exact: true })
      const button = (name: string) => dialog.getByRole('button', { name, exact: true })
      const list = dialog.getByRole('listbox', { name: '搜尋結果' })
      const row = (number: number) =>
        list.getByRole('option').and(list.locator(`[aria-posinset="${number}"]`))
      const group = dialog.locator('.sigil-page-text-pick-group')
      const scope = group.getByRole('combobox', { name: '批次勾選範圍' })
      const jump = dialog.getByRole('combobox', { name: '跳到章節', exact: true })
      const morning = '工作坊 · 手作課程 · 圖層位置 1'
      const evening = '工作坊 · 手作課程 · 圖層位置 7 · 1 處'
      await dialog.getByRole('searchbox').fill('場次')
      await dialog.getByRole('textbox', { name: '取代為' }).fill('加開班')
      await expect(row(1)).toContainText('手作課程 › 工作坊 · 圖層位置 2')
      await expect(jump).toHaveCSS('background-image', /linear-gradient/)
      await expect(jump.locator('option')).toHaveText([
        '跳到章節',
        morning + ' · 33 處',
        '候補名單 · 手作課程 › 工作坊 · 1 處',
        evening,
      ])
      await jump.selectOption({ label: evening })
      await expect(list).toBeFocused()
      await expect(row(35)).toHaveAttribute('aria-selected', 'true')
      await act(button('查看原文'))
      await expect(dialog.locator('.sigil-page-text-source-panel')).toContainText('晚間場次')
      await jump.selectOption({ label: morning + ' · 33 處' })
      await expect(dialog.getByRole('region', { name: '命中元件的原文' })).toBeFocused()
      await expect(dialog.locator('.sigil-page-text-source-panel')).toContainText('圖層位置 2')
      await act(button('返回搜尋結果'))

      await act(button('勾選多處'))
      await scope.selectOption('chapter')
      await expect(group).toContainText('手作課程 · 圖層位置 1')
      await expect(group).toContainText('此章節已勾選 0 / 32 處')
      await act(button('勾選此章節'))
      await expect(group).toContainText('此章節已勾選 32 / 32 處')
      await expect(list.getByRole('option', { selected: true })).toHaveCount(30)
      const device = dialog.getByRole('combobox', { name: '搜尋裝置', exact: true })
      await expect(device).toBeHidden()
      await act(button('搜尋選項'))
      await expect(device).toBeVisible()
      await expect(group).toContainText('此章節已勾選 32 / 32 處')
      await act(button('搜尋選項'))
      await expect(device).toBeHidden()
      if (touch) {
        const control = button('清除此章節勾選')
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
        if (info.project.name === 'chromium')
          await info.attach('text-section-pick-320', {
            body: await page.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          })
      }
      await act(button('下一批結果'))
      await expect(row(32)).toHaveAttribute('aria-selected', 'true')
      await expect(row(33)).toHaveAttribute('aria-disabled', 'true')
      await expect(row(34)).toHaveAttribute('aria-selected', 'false')
      await expect(row(34)).toContainText('工作坊 › 候補名單')
      await expect(row(35)).toHaveAttribute('aria-selected', 'false')
      if (touch) {
        await row(35).tap()
        await row(32).tap()
      } else {
        await list.press('End')
        await list.press('Space')
        await list.press('Home')
      }
      await act(button('清除此章節勾選'))
      await expect(dialog.getByRole('status')).toContainText('已勾選 1 處')
      await act(button('勾選此章節'))
      await act(button('取代所選'))
      const first = dialog.getByRole('checkbox', { name: '套用第 1 處 · 報名', exact: true })
      await expect(first).toHaveAccessibleDescription('手作課程 › 工作坊 · 圖層位置 2')
      await expect(jump.locator('option')).toHaveText(['跳到章節', morning + ' · 32 處', evening])
      await act(button('篩選預覽'))
      const filterReview = dialog.getByRole('searchbox', { name: '搜尋預覽', exact: true })
      await filterReview.fill('晚間')
      await expect(jump).toBeHidden()
      await filterReview.fill('')
      await act(button('篩選預覽'))
      if (touch) {
        expect((await jump.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        if (info.project.name === 'chromium')
          await page.screenshot({ path: info.outputPath('text-section-jump-320.png') })
      }
      await jump.selectOption({ label: evening })
      const editEvening = page.getByRole('button', {
        name: '修改文案：第 33 處 · 報名',
        exact: true,
      })
      await expect(editEvening).toBeFocused()
      await act(editEvening)
      const editor = page.getByRole('dialog', { name: '修改第 33 處文案', exact: true })
      await editor.getByRole('textbox', { name: '這一處的取代文字' }).fill('夜場')
      await act(editor.getByRole('button', { name: '套用文案', exact: true }))
      await jump.selectOption({ label: morning + ' · 32 處' })
      await expect(button('修改文案：第 1 處 · 報名')).toBeFocused()
      await jump.selectOption({ label: evening })
      await expect(editEvening).toBeFocused()
      await expect(dialog.getByRole('listitem').filter({ has: editEvening })).toContainText(
        '晚間夜場',
      )
      await expect(
        dialog.getByRole('checkbox', { name: '套用第 33 處 · 報名' }),
      ).toHaveAccessibleDescription('手作課程 › 工作坊 · 圖層位置 8')
      await act(button('確認取代所選 33 處'))
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => frame.locator(`[data-sigil-id="${id}"]`)
      await expect(node('morning-agenda')).toHaveJSProperty(
        'textContent',
        agenda.replaceAll('場次', '加開班'),
      )
      await expect(node('morning-note')).toHaveText('額外加開班')
      await expect(node('evening-agenda')).toHaveText('晚間夜場')
      await expect(node('locked')).toHaveText('鎖定場次')
      await expect(node('waiting')).toHaveText('候補場次')
      await act(button('取消'))
      const undo = page.getByRole('button', { name: '復原', exact: true })
      if (touch && !(await undo.isVisible())) await more.tap()
      await act(undo)
      await expect(node('morning-agenda')).toHaveJSProperty('textContent', agenda)
      await expect(node('evening-agenda')).toHaveText('晚間場次')
      expect(errors).toEqual([])
    })

    test('整詞比對在畫布校稿與批次套用時保留英文複合詞及中文詞組', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: 812 })
      const errors = await prepareDemo(page)
      await openWorkshop(page, {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            { id: 'opening', type: 'text', content: 'Book notebook booking BOOK bookcase' },
            { id: 'tea', type: 'text', content: '奶茶，茶。茶水；茶。' },
            { id: 'closing', type: 'text', content: 'Another Book' },
          ],
        },
      })
      const trigger = page.getByRole('button', { name: '尋找與取代', exact: true })
      const act = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      async function open() {
        if (touch && !(await trigger.isVisible()))
          await page.getByRole('button', { name: '更多工具', exact: true }).tap()
        await act(trigger)
      }
      await open()
      const dialog = page.getByRole('dialog', { name: '尋找與取代', exact: true })
      const query = dialog.getByRole('searchbox', { name: '尋找文字' })
      const results = dialog.getByRole('listbox', { name: '搜尋結果' })
      const matches = results.getByRole('option')
      const wholeWords = dialog.getByRole('checkbox', { name: '整詞比對', exact: true })
      const matchCase = dialog.getByRole('checkbox', { name: '區分大小寫', exact: true })
      const replacement = dialog.getByRole('textbox', { name: '取代為' })
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const opening = frame.locator('[data-sigil-id=opening]')
      const closing = frame.locator('[data-sigil-id=closing]')
      await query.fill('Book')
      await expect(matches).toHaveCount(6)
      await openCompactTextSearchOptions(dialog)
      await wholeWords.check()
      await expect(matches).toHaveCount(3)
      await matchCase.check()
      await expect(matches).toHaveCount(2)
      await replacement.fill('Plan')
      if (info.project.name === 'chromium' && touch) {
        await info.attach('whole-words-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await act(dialog.getByRole('button', { name: '在畫布編輯', exact: true }))
      await expect.poll(() => readCanvasRange(opening)).toMatchObject({ text: 'Book', start: 0 })
      await page.keyboard.insertText('Reserve')
      if (touch) await act(page.getByRole('button', { name: '下一處', exact: true }))
      else await page.keyboard.press('Shift+F2')
      await expect.poll(() => readCanvasRange(closing)).toMatchObject({ text: 'Book', start: 8 })
      await act(page.getByRole('button', { name: '返回搜尋結果', exact: true }))
      await expect(wholeWords).toBeChecked()
      await expect(matchCase).toBeChecked()
      await expect(replacement).toHaveValue('Plan')
      await expect(matches).toHaveCount(1)
      await expect(opening).toHaveText('Reserve notebook booking BOOK bookcase')

      await act(dialog.getByRole('button', { name: '取消', exact: true }))
      await open()
      await expect(query).toHaveValue('Book')
      await openCompactTextSearchOptions(dialog)
      await expect(wholeWords).toBeChecked()
      await query.fill('茶')
      await expect(matches).toHaveCount(2)
      await replacement.fill('咖啡')
      await act(dialog.getByRole('button', { name: '全部取代', exact: true }))
      await act(dialog.getByRole('button', { name: '確認取代 2 處', exact: true }))
      await expect(frame.locator('[data-sigil-id=tea]')).toHaveText('奶茶，咖啡。茶水；咖啡。')
      await expect(matches).toHaveCount(0)
      expect(errors).toEqual([])
    })
    test('全半形比對在畫布與批次取代時沿用原文字位置', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: 812 })
      const errors = await prepareDemo(page)
      await openWorkshop(page, {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            { id: 'width-title', type: 'text', name: '報名代碼', content: '😀 Ａ０３ Ａ０３' },
            { id: 'width-lower', type: 'text', name: '晚場代碼', content: '晚場 ａ０３ A03 XA03' },
            {
              id: 'width-locked',
              type: 'text',
              name: '已確認',
              content: '鎖定 Ａ０３',
              locked: true,
            },
          ],
        },
      })
      const trigger = page.getByRole('button', { name: '尋找與取代', exact: true })
      const act = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      async function open() {
        if (touch && !(await trigger.isVisible()))
          await page.getByRole('button', { name: '更多工具', exact: true }).tap()
        await act(trigger)
      }
      await open()
      const dialog = page.getByRole('dialog', { name: '尋找與取代', exact: true })
      const button = (name: string) => dialog.getByRole('button', { name, exact: true })
      const query = dialog.getByRole('searchbox', { name: '尋找文字' })
      const matches = dialog.getByRole('listbox', { name: '搜尋結果' }).getByRole('option')
      const width = dialog.getByRole('checkbox', { name: '忽略全半形差異', exact: true })
      const whole = dialog.getByRole('checkbox', { name: '整詞比對', exact: true })
      const replacement = dialog.getByRole('textbox', { name: '取代為' })
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const title = frame.locator('[data-sigil-id=width-title]')
      await query.fill('A03')
      await openCompactTextSearchOptions(dialog)
      await whole.check()
      await expect(matches).toHaveCount(1)
      await width.check()
      await expect(matches).toHaveCount(5)
      await replacement.fill('B07')
      await act(button('在畫布編輯'))
      await expect.poll(() => readCanvasRange(title)).toMatchObject({ text: 'Ａ０３', start: 3 })
      await page.keyboard.insertText('加場')
      if (touch) await act(page.getByRole('button', { name: '下一處', exact: true }))
      else await page.keyboard.press('Shift+F2')
      await expect.poll(() => readCanvasRange(title)).toMatchObject({ text: 'Ａ０３', start: 6 })
      await act(page.getByRole('button', { name: '返回搜尋結果', exact: true }))
      await expect(width).toBeChecked()
      await expect(whole).toBeChecked()
      await expect(replacement).toHaveValue('B07')
      await expect(matches).toHaveCount(4)
      await act(button('全部取代'))
      await expect(dialog.getByRole('status').filter({ hasText: '忽略全半形差異' })).toBeVisible()
      await act(dialog.getByRole('button', { name: /^看畫布/ }).first())
      await act(page.getByRole('button', { name: '返回取代預覽', exact: true }))
      await expect(dialog.getByRole('status').filter({ hasText: '忽略全半形差異' })).toBeVisible()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('fullwidth-text-review-320.png') })
      await act(button('確認取代 3 處'))
      await expect(title).toHaveText('😀 加場 B07')
      await expect(frame.locator('[data-sigil-id=width-lower]')).toHaveText('晚場 B07 B07 XA03')
      await expect(frame.locator('[data-sigil-id=width-locked]')).toHaveText('鎖定 Ａ０３')

      await act(button('取消'))
      await open()
      await openCompactTextSearchOptions(dialog)
      await expect(width).toBeChecked()
      await expect(query).toHaveValue('A03')
      expect(errors).toEqual([])
    })

    test('原文可跨元件核對命中，取代只修改標示的位置', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: 812 })
      const errors = await prepareDemo(page)
      const lines = Array.from({ length: 34 }, (_, i) => `校對 ${i + 1}：場次開放登記。`)
      await openWorkshop(page, {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            { id: 'notice', type: 'text', name: '報名說明', content: lines.join('\n') },
            {
              id: 'locked-notice',
              type: 'text',
              name: '已確認公告',
              content: '確定場次已寄出通知。',
              locked: true,
            },
            {
              id: 'follow-up',
              type: 'text',
              name: '候補說明',
              content: '候補場次將另外公告。',
            },
          ],
        },
      })
      const trigger = page.getByRole('button', { name: '尋找與取代', exact: true })
      const act = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      if (touch && !(await trigger.isVisible()))
        await page.getByRole('button', { name: '更多工具', exact: true }).tap()
      await act(trigger)
      const dialog = page.getByRole('dialog', { name: '尋找與取代', exact: true })
      const button = (name: string) => dialog.getByRole('button', { name, exact: true })
      await dialog.getByRole('searchbox', { name: '尋找文字' }).fill('場次')
      const results = dialog.getByRole('listbox', { name: '搜尋結果' })
      if (touch) await results.getByRole('option').nth(29).tap()
      else {
        await results.press('End')
        for (let i = 0; i < 6; i++) await results.press('ArrowUp')
      }
      await expect(results.getByRole('option', { selected: true })).toContainText('30 / 34')
      await act(button('查看原文'))
      const source = dialog.getByRole('region', { name: '命中元件的原文' })
      const mark = source.locator('mark')
      const endsIn = (prefix: RegExp) =>
        expect.poll(() => mark.evaluate((el) => el.previousSibling?.textContent)).toMatch(prefix)
      await expect(source).toBeFocused()
      await expect(mark).toHaveText('場次')
      await expect(mark).toBeInViewport({ ratio: 1 })
      await expect(dialog.getByText('第 30 / 36 處命中', { exact: true })).toBeVisible()
      await endsIn(/校對 30：$/)
      await act(button('下一處命中'))
      await endsIn(/校對 31：$/)
      await act(button('上一處命中'))
      await endsIn(/校對 30：$/)
      await act(button('下一處命中'))
      await expect(dialog.getByText('此元件第 31 / 34 處')).toBeVisible()
      await expect(mark).toBeInViewport({ ratio: 1 })
      const body = page.frameLocator('iframe[title="編輯畫布"]').locator('[data-sigil-id=notice]')
      await expect(body).toHaveJSProperty('textContent', lines.join('\n'))
      if (info.project.name === 'chromium' && touch) {
        await info.attach('page-text-source-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await dialog.getByRole('textbox', { name: '取代為' }).fill('加場')
      await act(button('取代一處'))
      lines[30] = '校對 31：加場開放登記。'
      await expect(body).toHaveJSProperty('textContent', lines.join('\n'))
      await endsIn(/校對 32：$/)
      await source.press('Escape')
      await expect(results).toBeFocused()
      await expect(results.getByRole('option', { selected: true })).toContainText('31 / 33')

      await act(button('查看原文'))
      const next = button('下一處命中')
      const previous = button('上一處命中')
      await act(next)
      await act(next)
      await endsIn(/校對 34：$/)
      await act(next)
      await expect(source).toHaveText('確定場次已寄出通知。')
      const original = dialog.locator('.sigil-page-text-source-panel')
      await expect(original.getByText('已鎖定', { exact: true })).toBeVisible()
      await expect(dialog.getByText('第 34 / 35 處命中', { exact: true })).toBeVisible()
      await expect(button('取代一處')).toBeDisabled()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('page-text-cross-component-320.png'),
          animations: 'disabled',
        })
      await act(next)
      await expect(source).toHaveText('候補場次將另外公告。')
      await expect(original.getByText('已鎖定', { exact: true })).toBeHidden()
      await expect(dialog.getByText('第 35 / 35 處命中', { exact: true })).toBeVisible()
      await expect(next).toBeDisabled()
      if (!touch) await expect(source).toBeFocused()
      await act(previous)
      await expect(source).toHaveText('確定場次已寄出通知。')
      await act(previous)
      await endsIn(/校對 34：$/)
      await expect(mark).toBeInViewport({ ratio: 1 })
      await source.press('Escape')
      await expect(results.getByRole('option', { selected: true })).toContainText('33 / 33')
      expect(errors).toEqual([])
    })
    test('依每一處原文保留大小寫，預覽與實際取代一致', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: 812 })
      const errors = await prepareDemo(page)
      const draft = structuredClone(workshop)
      draft.root.children![1]!.content = 'BOOK / Book / book / BoOk'
      draft.root.children![2]!.content = 'BOOK'
      draft.root.children![3]!.content = 'BOOK by appointment'
      await openWorkshop(page, draft)
      const act = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const more = button('更多工具')
      const trigger = button('尋找與取代')
      if (touch && !(await trigger.isVisible())) await more.tap()
      await act(trigger)

      const dialog = page.getByRole('dialog', { name: '尋找與取代', exact: true })
      const preserve = dialog.getByRole('checkbox', { name: '保留大小寫' })
      await openCompactTextSearchOptions(dialog)
      await expect(preserve).not.toBeChecked()
      await dialog.getByRole('searchbox', { name: '尋找文字' }).fill('book')
      await dialog.getByRole('textbox', { name: '取代為' }).fill('straße')
      if (touch) await preserve.locator('..').tap()
      else await preserve.press('Space')
      await act(button('跳到畫布'))
      await act(button('返回文字搜尋'))
      await expect(preserve).toBeChecked()

      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const line = canvas.locator('[data-sigil-id="schedule"]')
      const link = canvas.locator('[data-sigil-id="register"]')
      await act(button('取代一處'))
      await expect(line).toHaveText('STRASSE / Book / book / BoOk')
      await act(button('全部取代'))
      const review = dialog.getByRole('list', { name: '取代預覽' })
      await expect(review.locator('ins')).toHaveText(['Straße', 'straße', 'straße', 'STRASSE'])
      await expect(line).toHaveText('STRASSE / Book / book / BoOk')
      const mixed = review.getByRole('checkbox', { name: '套用第 3 處 · 時段說明' })
      if (touch) await mixed.locator('..').tap()
      else await mixed.press('Space')
      await expect(review.locator('ins')).toHaveText(['Straße', 'straße', 'STRASSE'])
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('preserve-case-preview.png'),
          animations: 'disabled',
        })
      await act(button('確認取代 3 處'))
      await expect(line).toHaveText('STRASSE / Straße / straße / BoOk')
      await expect(link).toHaveText('STRASSE')
      await expect(link).toHaveAttribute('href', '#reservation')
      await expect(canvas.locator('[data-sigil-id="reservation"]')).toHaveText(
        'BOOK by appointment',
      )

      await dialog.press('Escape')
      if (touch) await more.tap()
      await act(button('復原'))
      await expect(line).toHaveText('STRASSE / Book / book / BoOk')
      await expect(link).toHaveText('BOOK')
      expect(errors).toEqual([])
    })

    test('手動修改同段原文後保留其他取代設定', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await openWorkshop(page, {
        version: 1,
        root: {
          id: 'agenda',
          type: 'section',
          children: [
            {
              id: 'sessions',
              type: 'text',
              tagName: 'p',
              name: '活動時段',
              content: '上午場次，下午場次，晚間場次',
            },
          ],
        },
      })
      const act = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const trigger = button('尋找與取代')
      if (touch && !(await trigger.isVisible())) await button('更多工具').tap()
      await act(trigger)
      const dialog = page.getByRole('dialog', { name: '尋找與取代' })
      const review = dialog.getByRole('list', { name: '取代預覽' })
      await dialog.getByRole('searchbox', { name: '尋找文字' }).fill('場次')
      await dialog.getByRole('textbox', { name: '取代為' }).fill('梯次')
      await act(button('全部取代'))

      const draftEditor = (position: number) =>
        page.getByRole('dialog', { name: `修改第 ${position} 處文案` })
      const custom = (position: number) =>
        review.getByRole('button', { name: new RegExp(`^修改文案：第 ${position} 處`) })
      async function setCustom(position: number, value: string) {
        await act(custom(position))
        await draftEditor(position).getByRole('textbox').fill(value)
        await act(button('套用文案'))
      }
      await setCustom(1, '早鳥')
      await setCustom(3, '夜間加場')
      const firstChoice = review.getByRole('checkbox', { name: '套用第 1 處 · 活動時段' })
      if (touch) await firstChoice.locator('..').tap()
      else await firstChoice.press('Space')
      await expect(firstChoice).not.toBeChecked()

      const visit = (position: number) =>
        review.getByRole('button', { name: new RegExp(`^看畫布：第 ${position} 處`) })
      await act(visit(2))
      const text = page
        .frameLocator('iframe[title="編輯畫布"]')
        .locator('[data-sigil-id="sessions"]')
      await act(button('編輯此處'))
      await expect
        .poll(() => readCanvasRange(text))
        .toEqual({ text: '場次', start: 7, focused: true })
      await page.keyboard.insertText('親子體驗課')
      if (touch) {
        await act(button('完成編輯'))
        await expect(text).toHaveText('上午場次，下午親子體驗課，晚間場次')
        const canvasReview = page.getByRole('group', { name: '在畫布核對文字' })
        await expect(canvasReview.getByRole('status')).toHaveText('原命中已變更')
        await act(button('下一處命中'))
        await expect
          .poll(() => readCanvasSearchHighlight(text))
          .toEqual({ text: '場次', start: 15 })
        await act(button('返回取代預覽'))
      } else await page.keyboard.press('F2')

      await expect(review.getByRole('listitem')).toHaveCount(2)
      await expect(dialog.getByRole('status')).toContainText('已略過 1 處變更或失效的原文')
      await expect(firstChoice).not.toBeChecked()
      await expect(review.getByRole('checkbox', { name: '套用第 2 處 · 活動時段' })).toBeChecked()
      await expect(visit(2)).toBeFocused()
      await expect(review.locator('ins')).toHaveText('夜間加場')
      await act(custom(1))
      await expect(draftEditor(1).getByRole('textbox')).toHaveValue('早鳥')
      await draftEditor(1).press('Escape')
      if (info.project.name === 'chromium' && touch)
        await page.screenshot({
          path: info.outputPath('same-paragraph-review.png'),
          animations: 'disabled',
        })
      await act(button('確認取代 1 處'))
      await expect(text).toHaveText('上午場次，下午親子體驗課，晚間夜間加場')
      expect(errors).toEqual([])
    })

    test('取代預覽可跨批自訂各處文案並一次套用不同修改', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: 812 })
      const errors = await prepareDemo(page)
      const notes = Array.from({ length: 32 }, (_, i) => `場次 ${i + 1}`)
      const draft = structuredClone(workshop)
      draft.root.children!.push({
        id: 'supplement',
        name: '補充資訊',
        type: 'text',
        content: notes.join('、'),
      })
      await openWorkshop(page, draft)
      const act = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const more = button('更多工具')
      const trigger = button('尋找與取代')
      if (touch && !(await trigger.isVisible())) await more.tap()
      await act(trigger)

      const dialog = page.getByRole('dialog', { name: '尋找與取代', exact: true })
      const review = dialog.getByRole('list', { name: '取代預覽' })
      await dialog.getByRole('searchbox', { name: '尋找文字' }).fill('場次')
      await dialog.getByRole('textbox', { name: '取代為' }).fill('活動')
      await act(button('全部取代'))

      const edit = (at: number) =>
        review.getByRole('button', { name: new RegExp(`^修改文案：第 ${at} 處`) })
      const editor = (at: number) =>
        page.getByRole('dialog', { name: `修改第 ${at} 處文案`, exact: true })
      const value = (at: number) => editor(at).getByRole('textbox', { name: '這一處的取代文字' })
      async function setText(at: number, text: string) {
        await act(edit(at))
        await value(at).fill(text)
        await act(button('套用文案'))
        await expect(editor(at)).toBeHidden()
        await expect(edit(at)).toBeFocused()
      }
      await setText(3, '夜間加場')
      const sameComponent = review.getByRole('listitem').filter({ hasText: '時段說明' })
      const firstAfter = sameComponent
        .first()
        .locator('.sigil-page-text-after .sigil-page-text-context')
      await expect(firstAfter).toHaveText('上午活動、下午夜間加場')
      await act(edit(3))
      await expect(value(3)).toHaveValue('夜間加場')
      await value(3).fill('未套用草稿')
      await value(3).press('Escape')
      await expect(editor(3)).toBeHidden()
      await expect(firstAfter).toHaveText('上午活動、下午夜間加場')

      await setText(2, '場次')
      await expect(review.getByRole('checkbox', { name: '套用第 2 處 · 時段說明' })).toBeDisabled()
      await expect(button('確認取代 35 處')).toBeEnabled()
      await act(button('篩選預覽'))
      const filter = dialog.getByRole('combobox', { name: '顯示項目' })
      await filter.selectOption('skipped')
      await expect(review.getByRole('listitem')).toHaveCount(1)
      await expect(dialog.getByRole('checkbox', { name: /^勾選符合的/ })).toHaveCount(0)
      await act(button('清除預覽篩選'))
      await act(button('篩選預覽'))
      await act(edit(2))
      await act(button('使用共用文字'))
      await expect(firstAfter).toHaveText('上午活動、下午夜間加場')
      await expect(button('確認取代 36 處')).toBeEnabled()
      await act(button('下一批修改'))
      await setText(31, '')
      await expect(button('確認套用 36 處')).toBeEnabled()
      const omitted = review.getByRole('checkbox', { name: '套用第 32 處 · 補充資訊' })
      const toggleOmitted = () => (touch ? omitted.locator('..').tap() : omitted.press('Space'))
      await toggleOmitted()
      await act(button('篩選預覽'))
      const reviewQuery = dialog.getByRole('searchbox', { name: '搜尋預覽' })
      await filter.selectOption('custom')
      await expect(review.getByRole('listitem')).toHaveCount(2)
      await reviewQuery.fill('夜間加場')
      await expect(review.getByRole('listitem')).toHaveCount(1)
      await expect(edit(3)).toBeVisible()
      await reviewQuery.press('Escape')
      await expect(reviewQuery).toHaveValue('')
      await expect(review.getByRole('listitem')).toHaveCount(2)
      const firstVisit = review.getByRole('button', { name: /^看畫布：第 3 處/ })
      const visit = review.getByRole('button', { name: /^看畫布：第 31 處/ })
      await act(firstVisit)
      const canvasReview = page.getByRole('group', { name: '在畫布核對文字' })
      await expect(canvasReview.getByRole('status')).toHaveText('1 / 2')
      const nextMatch = canvasReview.getByRole('button', { name: '下一處命中' })
      await act(nextMatch)
      await expect(canvasReview.getByRole('status')).toHaveText('2 / 2')
      await expect(nextMatch).toBeDisabled()
      await act(button('返回取代預覽'))
      await expect(visit).toBeFocused()
      await expect(filter).toHaveValue('custom')
      await reviewQuery.fill('補充資訊')
      await act(visit)
      await expect(dialog).toBeHidden()
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const supplement = canvas.locator('[data-sigil-id="supplement"]')
      await expect(supplement).toHaveAttribute('data-sigil-selected', '1')
      await expect
        .poll(() => readCanvasSearchHighlight(supplement))
        .toEqual({
          text: '場次',
          start: notes.join('、').indexOf('場次 27'),
        })
      await act(button('返回取代預覽'))
      await expect.poll(() => readCanvasSearchHighlight(supplement)).toBeNull()
      await expect(visit).toBeFocused()
      await expect(filter).toHaveValue('custom')
      await expect(reviewQuery).toHaveValue('補充資訊')
      await expect(review.getByRole('listitem')).toHaveCount(1)
      await expect(button('確認套用 35 處')).toBeEnabled()
      await filter.selectOption('skipped')
      await expect(omitted).not.toBeChecked()
      await toggleOmitted()
      await expect(button('確認套用 36 處')).toBeEnabled()
      await expect(dialog.getByText('找不到符合的項目，可調整或清除預覽篩選。')).toBeVisible()
      if (!touch) await expect(reviewQuery).toBeFocused()
      await act(button('清除預覽篩選'))
      await expect(filter).toHaveValue('all')
      await expect(reviewQuery).toHaveValue('')
      await expect(review.getByRole('listitem')).toHaveCount(30)
      await expect(sameComponent.last().getByText('自訂取代後')).toBeVisible()
      await expect(firstAfter).toHaveText('上午活動、下午夜間加場')
      await filter.selectOption('custom')
      await reviewQuery.fill('夜間加場')
      await expect(review.getByRole('listitem')).toHaveCount(1)
      await expect(button('確認套用 36 處')).toBeEnabled()

      const line = canvas.locator('[data-sigil-id="schedule"]')
      await expect(line).toHaveText('上午場次、下午場次')
      await expect(supplement).toHaveText(notes.join('、'))
      if (info.project.name === 'chromium') {
        await sameComponent.last().scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('custom-replacement-preview.png'),
          animations: 'disabled',
        })
      }
      await act(button('確認套用 36 處'))
      await expect(dialog.getByRole('status')).toContainText('已套用 36 處修改')
      await expect(line).toHaveText('上午活動、下午夜間加場')
      await expect(supplement).toHaveText(
        notes.map((note, index) => note.replace('場次', index === 26 ? '' : '活動')).join('、'),
      )
      await expect(canvas.locator('[data-sigil-id="register"]')).toHaveAttribute(
        'href',
        '#reservation',
      )
      await expect(canvas.locator('[data-sigil-id="reservation"]')).toHaveText('場次須預約')
      await dialog.press('Escape')
      if (touch) await more.tap()
      await act(button('復原'))
      await expect(line).toHaveText('上午場次、下午場次')
      await expect(supplement).toHaveText(notes.join('、'))
      expect(errors).toEqual([])
    })

    test('在取代預覽跨批略過例外，同段預覽即時更新且可一次復原', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: 812 })
      const errors = await prepareDemo(page)
      const notes = Array.from({ length: 32 }, (_, i) => `場次 ${i + 1}`)
      const draft = structuredClone(workshop)
      draft.root.children!.push({
        id: 'supplement',
        name: '補充資訊',
        type: 'text',
        content: notes.join('、'),
      })
      await openWorkshop(page, draft)
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const schedule = canvas.locator('[data-sigil-id="schedule"]')
      const supplement = canvas.locator('[data-sigil-id="supplement"]')
      await expect(schedule).toHaveText('上午場次、下午場次')
      const act = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const trigger = button('尋找與取代')
      const more = button('更多工具')
      if (touch && !(await trigger.isVisible())) await more.tap()
      await act(trigger)
      const dialog = page.getByRole('dialog', { name: '尋找與取代', exact: true })
      const review = dialog.getByRole('list', { name: '取代預覽' })
      await dialog.getByRole('searchbox', { name: '尋找文字' }).fill('場次')
      await dialog.getByRole('textbox', { name: '取代為' }).fill('候補名額')
      await act(button('全部取代'))
      await expect(button('確認取代 36 處')).toBeEnabled()
      const skip = review.getByRole('checkbox', { name: '套用第 3 處 · 時段說明' })
      const skipLabel = skip.locator('..')
      if (touch) {
        expect((await skipLabel.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        await skipLabel.tap()
      } else {
        await skip.press('Space')
        await expect(skip).toBeFocused()
      }
      await expect(skip).not.toBeChecked()
      await expect(button('確認取代 35 處')).toBeEnabled()
      const timetable = review.getByRole('listitem').filter({ hasText: '時段說明' })
      await expect(
        timetable.first().locator('.sigil-page-text-after .sigil-page-text-context'),
      ).toHaveText('上午候補名額、下午場次')
      await expect(timetable.last().getByText('保留原文', { exact: true })).toBeVisible()
      await expect(schedule).toHaveText('上午場次、下午場次')
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('replacement-exceptions.png'),
          animations: 'disabled',
        })
      }
      await act(button('下一批修改'))
      const later = review.getByRole('checkbox', { name: '套用第 31 處 · 補充資訊' })
      if (touch) await later.locator('..').tap()
      else await later.press('Space')
      await expect(button('確認取代 34 處')).toBeEnabled()
      await act(button('上一批修改'))
      await expect(skip).not.toBeChecked()
      await act(button('下一批修改'))
      await expect(later).not.toBeChecked()

      await act(button('篩選預覽'))
      const filter = dialog.getByRole('combobox', { name: '顯示項目' })
      const previewSearch = dialog.getByRole('searchbox', { name: '搜尋預覽' })
      await previewSearch.fill('補充資訊')
      const bulk = dialog.getByRole('checkbox', { name: '勾選符合的 32 處' })
      const toggleBulk = () => (touch ? bulk.locator('..').tap() : bulk.press('Space'))
      await expect(review.getByRole('listitem')).toHaveCount(30)
      await expect(bulk).toHaveJSProperty('indeterminate', true)
      if (touch) expect((await bulk.locator('..').boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await toggleBulk()
      await expect(bulk).toBeChecked()
      await expect(button('確認取代 35 處')).toBeEnabled()
      await act(button('下一批修改'))
      await expect(review.getByRole('listitem')).toHaveCount(2)
      await expect(review.getByRole('checkbox', { name: '套用第 36 處 · 補充資訊' })).toBeChecked()
      await toggleBulk()
      await expect(bulk).not.toBeChecked()
      await expect(
        review.getByRole('checkbox', { name: '套用第 36 處 · 補充資訊' }),
      ).not.toBeChecked()
      await expect(button('確認取代 3 處')).toBeEnabled()
      await filter.selectOption('skipped')
      await toggleBulk()
      await expect(review).toBeHidden()
      await expect(filter).toBeFocused()
      await expect(button('確認取代 35 處')).toBeEnabled()
      await filter.selectOption('included')
      if (touch) {
        await expect(dialog.getByRole('searchbox', { name: '尋找文字' })).toBeHidden()
        await expect(dialog.getByText('「場次」取代為「候補名額」')).toBeVisible()
        await expect(review.getByRole('listitem').first().locator('ins')).toBeInViewport({
          ratio: 1,
        })
        await expect(button('確認取代 35 處')).toBeInViewport({ ratio: 1 })
      }
      if (info.project.name === 'chromium') {
        await bulk.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('replacement-bulk.png'),
          animations: 'disabled',
        })
      }
      await toggleBulk()
      await expect(review).toBeHidden()
      await expect(filter).toBeFocused()
      await expect(schedule).toHaveText('上午場次、下午場次')
      await act(button('確認取代 3 處'))
      await expect(schedule).toHaveText('上午候補名額、下午場次')
      await expect(supplement).toHaveText(notes.join('、'))
      await expect(canvas.locator('[data-sigil-id="reservation"]')).toHaveText('場次須預約')
      await dialog.press('Escape')
      if (touch) await more.tap()
      await act(button('復原'))
      await expect(schedule).toHaveText('上午場次、下午場次')
      await expect(supplement).toHaveText(notes.join('、'))
      expect(errors).toEqual([])
    })

    test('選同一段第二處、預覽再全部取代，復原後能定位鎖定文字', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await openWorkshop(page, workshop)
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => canvas.locator(`[data-sigil-id="${id}"]`)
      const title = node('headline'),
        schedule = node('schedule'),
        link = node('register'),
        locked = node('reservation')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const trigger = button('尋找與取代'),
        more = button('更多工具')
      const dialog = page.getByRole('dialog', { name: '尋找與取代', exact: true })
      const query = dialog.getByRole('searchbox', { name: '尋找文字', exact: true })
      const replacement = dialog.getByRole('textbox', { name: '取代為', exact: true })
      const results = dialog.getByRole('listbox', { name: '搜尋結果', exact: true })
      const single = dialog.getByRole('button', { name: '取代一處', exact: true })
      const all = dialog.getByRole('button', { name: '全部取代', exact: true })
      const confirm = dialog.getByRole('button', { name: '確認取代 3 處', exact: true })
      const lockedMatch = results.getByRole('option', { name: /預約須知/ })
      const act = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      async function open() {
        if (touch && !(await trigger.isVisible())) await more.tap()
        await act(trigger)
        await expect(query).toBeFocused()
        await query.fill('場次')
      }
      async function expectClosed() {
        await expect(dialog).toBeHidden()
        await expect(touch ? more : trigger).toBeFocused()
      }
      async function expectText(heading: string, timetable: string, signup: string) {
        await expect(title).toHaveText(heading)
        await expect(schedule).toHaveText(timetable)
        await expect(link).toHaveText(signup)
        await expect(link).toHaveAttribute('href', '#reservation')
        await expect(link).toHaveAttribute('title', '場次連結')
        await expect(locked).toHaveText('場次須預約')
      }
      await open()
      await expect(results.getByRole('option')).toHaveCount(5)
      await expect(lockedMatch).toContainText('已鎖定')
      await replacement.fill('席次')
      const repeated = results.getByRole('option', { name: /時段說明/ })
      await expect(repeated).toHaveCount(2)
      if (touch) await repeated.nth(1).tap()
      else {
        await repeated.first().click()
        await results.press('ArrowDown')
      }
      await expect(repeated.nth(1)).toHaveAttribute('aria-selected', 'true')
      await expectText('場次公告', '上午場次、下午場次', '場次報名')
      const geometry = await dialog.evaluate((el) => el.getBoundingClientRect().toJSON())
      expect(geometry.left).toBeGreaterThanOrEqual(0)
      expect(geometry.right).toBeLessThanOrEqual(viewport.width)
      const controls = await dialog
        .locator(':is(button, [role="option"], input[type="text"], input[type="search"]):visible')
        .evaluateAll((items) =>
          items.map((el) => {
            const { width, height } = el.getBoundingClientRect()
            return Math.min(width, height)
          }),
        )
      const minTarget = Math.min(...controls)
      if (touch) expect(minTarget).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium') {
        // Chromium's touch highlight fades after the row is selected.
        if (touch) await page.waitForTimeout(350)
        await page.screenshot({
          path: info.outputPath(`page-text-${viewport.width}.png`),
          animations: 'disabled',
        })
      }
      await act(single)
      await expect(dialog).toBeVisible()
      await expectText('場次公告', '上午場次、下午席次', '場次報名')
      await expect(results.getByRole('option')).toHaveCount(4)
      await replacement.fill('席位')
      await act(all)
      await expect(confirm).toBeInViewport()
      const preview = dialog.getByRole('list', { name: '取代預覽' })
      await expect(preview.getByRole('listitem')).toHaveCount(3)
      const timetableChange = preview.getByRole('listitem').filter({ hasText: '時段說明' })
      await expect(timetableChange.locator('del')).toHaveText('場次')
      await expect(timetableChange.locator('ins')).toHaveText('席位')
      await expect(
        timetableChange.locator('.sigil-page-text-after .sigil-page-text-context'),
      ).toHaveText('上午席位、下午席次')
      await expect(preview.getByText('預約須知')).toHaveCount(0)
      if (info.project.name === 'chromium') {
        await info.attach(`replacement-preview-${viewport.width}`, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await expectText('場次公告', '上午場次、下午席次', '場次報名')
      await page.keyboard.press('Escape')
      await expectClosed()
      await expectText('場次公告', '上午場次、下午席次', '場次報名')

      await open()
      await replacement.fill('席位')
      await act(all)
      await act(confirm)
      await expectText('席位公告', '上午席位、下午席次', '席位報名')
      await expect(results.getByRole('option')).toHaveCount(1)
      await expect(lockedMatch).toContainText('已鎖定')
      await expect(single).toBeDisabled()
      await expect(all).toBeDisabled()
      await page.keyboard.press('Escape')
      await expectClosed()
      if (touch) await more.tap()
      await act(button('復原'))
      await expectText('場次公告', '上午場次、下午席次', '場次報名')
      await act(button('復原'))
      await expectText('場次公告', '上午場次、下午場次', '場次報名')
      await expect(button('復原')).toBeDisabled()
      await act(button('重做'))
      await expectText('場次公告', '上午場次、下午席次', '場次報名')
      await act(button('重做'))
      await expectText('席位公告', '上午席位、下午席次', '席位報名')
      await open()
      if (touch) await lockedMatch.tap()
      else await lockedMatch.click()
      await expect(locked).not.toBeInViewport()
      await expect(dialog.getByRole('button', { name: '在畫布編輯', exact: true })).toBeDisabled()
      await act(dialog.getByRole('button', { name: '跳到畫布', exact: true }))
      await expect(dialog).toBeHidden()
      await expect(locked).toHaveAttribute('data-sigil-selected', '1')
      await expect(locked).toBeInViewport()
      expect(errors).toEqual([])
      await info.attach('page-text-workflow', {
        contentType: 'application/json',
        body: JSON.stringify({
          viewport,
          geometry,
          minTarget,
          initialResults: 5,
          singleResult: '上午場次、下午席次',
          editableResultsInBatch: 3,
          finalHeading: await title.textContent(),
          finalSchedule: await schedule.textContent(),
          finalLink: await link.textContent(),
          preservedTitle: await link.getAttribute('title'),
          preservedHref: await link.getAttribute('href'),
          lockedSelection: await locked.getAttribute('data-sigil-id'),
          lockedContent: await locked.textContent(),
        }),
      })
    })
  })
}

test('工程示例可用英文尋找文字，取消後回到工具', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/')
  await page.getByRole('button', { name: '中/EN', exact: true }).click()
  const trigger = page.getByRole('button', { name: 'Find and replace', exact: true })
  await trigger.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Find and replace', exact: true })
  const query = dialog.getByRole('searchbox', { name: 'Find text', exact: true })
  await expect(query).toBeFocused()
  const matches = dialog.getByRole('listbox', { name: 'Search results' }).getByRole('option')
  const native = page.frameLocator('iframe[title="Canvas"]').getByText('點我編輯', { exact: true })
  for (const skipped of ['安全連結', '提示框']) {
    await query.fill('點我編輯')
    await expect(matches).toHaveCount(1)
    await expect(matches).toContainText('點我編輯')
    await query.fill(skipped)
    await expect(matches).toHaveCount(0)
  }
  await expect(dialog.getByRole('button', { name: 'Replace all', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  await expect(trigger).toBeFocused()
  await expect(native).toHaveCount(1)
  expect(errors).toEqual([])
})

async function readCanvasRange(owner: Locator) {
  return owner.evaluate((el) => {
    const doc = el.ownerDocument
    const selection = doc.getSelection()
    if (!selection || selection.rangeCount !== 1) return null
    const range = selection.getRangeAt(0)
    if (!el.contains(range.commonAncestorContainer)) return null
    const prefix = doc.createRange()
    prefix.selectNodeContents(el)
    prefix.setEnd(range.startContainer, range.startOffset)
    return {
      text: selection.toString(),
      start: prefix.toString().length,
      focused:
        el.contains(doc.activeElement) &&
        (doc.activeElement as HTMLElement | null)?.isContentEditable,
    }
  })
}

for (const width of [1440, 375]) {
  const touch = width === 375
  test.describe(`${width}px 搜尋結果直接編輯`, () => {
    test.use({ viewport: { width, height: touch ? 812 : 900 }, hasTouch: touch })
    test('選取遠端段落第二處命中，輸入、取消、復原與存檔保留子連結', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const document = workshopRegistration()
      const instructions = document.root.children!.find((node) => node.id === 'instructions')!
      const original = '🖼️ 上午場次已額滿，下午場次請先閱讀'
      const revised = '🖼️ 上午場次已額滿，下午加開班請先閱讀'
      instructions.content = original
      instructions.style = { ...instructions.style, 'margin-top': '120vh' }
      await openWorkshop(page, document)
      const paragraph = page
        .frameLocator('iframe[title="編輯畫布"]')
        .locator('[data-sigil-id="instructions"]')
      const link = paragraph.locator('[data-sigil-id="terms-link"]')
      const strong = paragraph.locator('strong')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const dialog = page.getByRole('dialog', { name: '尋找與取代', exact: true })
      const results = dialog.getByRole('listbox')
      const query = dialog.getByRole('searchbox')
      const action = dialog.getByRole('button', { name: '在畫布編輯', exact: true })
      const act = (control: Locator) => (touch ? control.tap() : control.press('Enter'))

      async function editOccurrence(record: boolean) {
        if (touch && !(await button('尋找與取代').isVisible())) await button('更多工具').tap()
        await act(button('尋找與取代'))
        await query.fill('場次')
        const hits = results.getByRole('option')
        await expect(hits).toHaveCount(2)
        if (touch) await hits.nth(1).tap()
        else {
          await query.press('ArrowDown')
          await results.press('End')
        }
        await expect(hits.nth(1)).toHaveAttribute('aria-selected', 'true')
        await expect(action).toBeEnabled()
        if (touch) {
          const box = (await action.boundingBox())!
          expect(box.height).toBeGreaterThanOrEqual(44)
          expect(box.x + box.width).toBeLessThanOrEqual(width)
        }
        if (record && info.project.name === 'chromium') {
          await info.attach('find-match-' + width, {
            contentType: 'image/png',
            body: await page.screenshot({ animations: 'disabled' }),
          })
        }
        await act(action)
        await expect(dialog).toBeHidden()
        await expect(paragraph).toBeInViewport()
        await expect
          .poll(() => readCanvasRange(paragraph))
          .toEqual({
            text: '場次',
            start: original.lastIndexOf('場次'),
            focused: true,
          })
        await paragraph.evaluate(
          (el) =>
            new Promise<void>((done) => {
              const win = el.ownerDocument.defaultView!
              win.requestAnimationFrame(() => win.requestAnimationFrame(() => done()))
            }),
        )
        const geometry = await paragraph.evaluate((el) => {
          const doc = el.ownerDocument
          const frame = doc.defaultView!.frameElement as HTMLIFrameElement
          const frameBox = frame.getBoundingClientRect()
          const viewport = frame.closest('.sigil-canvas-viewport')!.getBoundingClientRect()
          const firstLine = doc.getSelection()!.getRangeAt(0).getClientRects()[0]!
          return {
            top: firstLine.top + frameBox.top + frame.clientTop,
            bottom: firstLine.bottom + frameBox.top + frame.clientTop,
            visibleTop: Math.max(viewport.top, frameBox.top + frame.clientTop, 0),
            visibleBottom: Math.min(
              viewport.bottom,
              frameBox.bottom,
              frame.ownerDocument.defaultView!.innerHeight,
            ),
          }
        })
        expect(geometry.top, JSON.stringify(geometry)).toBeGreaterThanOrEqual(
          geometry.visibleTop - 1,
        )
        expect(geometry.bottom, JSON.stringify(geometry)).toBeLessThanOrEqual(
          geometry.visibleBottom + 1,
        )
        if (record && info.project.name === 'chromium') {
          await info.attach('selected-match-' + width, {
            contentType: 'image/png',
            body: await page.screenshot({ animations: 'disabled' }),
          })
        }
      }
      await expect(paragraph).not.toBeInViewport()
      const savedLink = await link.elementHandle()
      const savedStrong = await strong.elementHandle()
      await editOccurrence(true)
      await page.keyboard.insertText('候補')
      await expect(paragraph).toContainText('🖼️ 上午場次已額滿，下午候補請先閱讀')
      await act(button('取消編輯'))
      await expect(paragraph).toHaveText(original + '參加須知（週五截止）')
      await expect(button('存檔')).toBeDisabled()

      await editOccurrence(false)
      await page.keyboard.insertText('加開班')
      await act(button('完成編輯'))
      await expect(paragraph).toHaveText(revised + '參加須知（週五截止）')
      expect(await savedLink!.evaluate((el) => el.isConnected)).toBe(true)
      expect(await savedStrong!.evaluate((el) => el.isConnected)).toBe(true)
      if (touch) await button('更多工具').tap()
      await act(button('復原'))
      await expect(paragraph).toHaveText(original + '參加須知（週五截止）')
      await expect(button('復原')).toBeDisabled()
      await act(button('重做'))
      await expect(paragraph).toHaveText(revised + '參加須知（週五截止）')
      await act(button('存檔'))
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      await expect(paragraph).toHaveText(revised + '參加須知（週五截止）')
      await expect(link).toHaveAttribute('href', '#terms')
      await expect(strong).toHaveText('（週五截止）')
      expect(errors).toEqual([])
      await info.attach('edited-occurrence', {
        contentType: 'application/json',
        body: JSON.stringify({
          viewport: width,
          original,
          selectedStart: original.lastIndexOf('場次'),
          saved: await paragraph.textContent(),
          href: await link.getAttribute('href'),
        }),
      })
    })
  })
}

test('英文嵌入版可以只用鍵盤編輯搜尋命中的按鈕文字', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const find = page.getByRole('button', { name: 'Find and replace', exact: true })
  await find.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Find and replace' })
  const query = dialog.getByRole('searchbox')
  await query.fill('place')
  await query.press('ArrowDown')
  const list = dialog.getByRole('listbox')
  await list.press('End')
  await expect(list.getByRole('option')).toHaveCount(2)
  await expect(list.getByRole('option').last()).toHaveAttribute('aria-selected', 'true')
  const edit = dialog.getByRole('button', { name: 'Edit on canvas', exact: true })
  await expect(edit).toHaveAttribute('aria-keyshortcuts', 'F2')
  await expect(list).toBeFocused()
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const first = frame.locator('[data-sigil-id="reserve-0"]')
  const last = frame.locator('[data-sigil-id="reserve-1"]')
  await list.press('Enter')
  await expect.poll(() => readCanvasSearchHighlight(last)).toEqual({ text: 'place', start: 10 })
  await expect(page.getByRole('button', { name: 'Previous search match' })).toBeFocused()
  await page.keyboard.press('F2')
  await expect.poll(() => readCanvasSearchHighlight(last)).toBeNull()
  await expect
    .poll(() => readCanvasRange(last))
    .toEqual({ text: 'place', start: 10, focused: true })
  if (info.project.name === 'chromium')
    await info.attach('selected-match-sdk', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await page.keyboard.insertText('seat')
  await page.keyboard.press('Tab')
  const done = page.getByRole('button', { name: 'Done editing', exact: true })
  await expect(done).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(first).toHaveText('Reserve a place')
  await expect(last).toHaveText('Reserve a seat')
  expect(errors).toEqual([])
})

test('長段落多行內容會捲動內層視窗到指定命中', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  const start = '請先報到。'
  const middle = '工作坊開放大家依序入場參加體驗，請依場次安排入座。'.repeat(30)
  const ending = '下午梯次也請先報到。'
  await openWorkshop(page, {
    version: 1,
    root: {
      id: 'notice',
      type: 'section',
      children: [
        { id: 'heading', type: 'text', tagName: 'h1', content: '工作坊參加須知' },
        {
          id: 'scrollport',
          type: 'section',
          name: '活動須知',
          style: { height: '144px', width: '240px', overflow: 'auto', 'line-height': '24px' },
          children: [
            { id: 'long-paragraph', type: 'text', tagName: 'p', content: start + middle + ending },
          ],
        },
      ],
    },
  })
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const target = frame.locator('[data-sigil-id="long-paragraph"]')
  const port = frame.locator('[data-sigil-id="scrollport"]')
  expect(await port.evaluate((el) => el.scrollHeight)).toBeGreaterThan(500)
  await page.getByRole('button', { name: '尋找與取代', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '尋找與取代' })
  await dialog.getByRole('searchbox').fill('報到')
  const second = dialog.getByRole('listbox').getByRole('option').nth(1)
  await second.click()
  await dialog.getByRole('button', { name: '跳到畫布', exact: true }).click()
  const lastStart = (start + middle + ending).lastIndexOf('報到')
  await expect
    .poll(() => readCanvasSearchHighlight(target))
    .toEqual({ text: '報到', start: lastStart })
  await expect(target).not.toHaveAttribute('contenteditable', 'true')
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()

  async function readBounds(readHighlight: boolean) {
    return port.evaluate((el, readHighlight) => {
      const doc = el.ownerDocument
      const highlight = doc.defaultView?.CSS.highlights?.get('sigil-page-text-match')
      const range = readHighlight
        ? (highlight?.values().next().value as Range | undefined)
        : doc.getSelection()?.getRangeAt(0)
      if (!range) return null
      const rect = el.getBoundingClientRect()
      const bounds = range.getBoundingClientRect()
      return {
        scrollTop: el.scrollTop,
        portTop: rect.top,
        portBottom: rect.bottom,
        rangeTop: bounds.top,
        rangeBottom: bounds.bottom,
        frameHeight: doc.documentElement.clientHeight,
      }
    }, readHighlight)
  }
  function expectVisibleRange(readHighlight: boolean) {
    return expect
      .poll(async () => {
        const bounds = await readBounds(readHighlight)
        if (!bounds) return false
        const { scrollTop, portTop, portBottom, rangeTop, rangeBottom, frameHeight } = bounds
        return (
          scrollTop > 0 &&
          rangeTop >= Math.max(portTop, 0) - 1 &&
          rangeBottom <= Math.min(portBottom, frameHeight) + 1
        )
      })
      .toBe(true)
  }
  await expectVisibleRange(true)
  if (info.project.name === 'chromium') {
    await page.screenshot({
      path: info.outputPath('canvas-search-highlight.png'),
      animations: 'disabled',
    })
  }
  const editMatch = page.getByRole('button', { name: '編輯此處', exact: true })
  await editMatch.click()
  await expect.poll(() => readCanvasSearchHighlight(target)).toBeNull()
  await expect
    .poll(() => readCanvasRange(target))
    .toEqual({
      text: '報到',
      start: lastStart,
      focused: true,
    })
  await expectVisibleRange(false)
  await info.attach('selected-line-geometry', {
    contentType: 'application/json',
    body: JSON.stringify(await readBounds(false)),
  })
  await page.keyboard.insertText('暫存')
  await page.keyboard.press('Escape')
  await expect(editMatch).toBeFocused()
  await expect
    .poll(() => readCanvasSearchHighlight(target))
    .toEqual({ text: '報到', start: lastStart })
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await editMatch.click()
  await expect
    .poll(() => readCanvasRange(target))
    .toEqual({ text: '報到', start: lastStart, focused: true })
  await page.keyboard.insertText('登記')
  await page.keyboard.press('F2')
  await expect(dialog.getByRole('searchbox')).toHaveValue('報到')
  const results = dialog.getByRole('listbox').getByRole('option')
  await expect(results).toHaveCount(1)
  await expect(results.first()).toHaveAttribute('aria-selected', 'true')
  expect(await target.textContent()).toBe(start + middle + ending.replace('報到', '登記'))
  expect(errors).toEqual([])
})
