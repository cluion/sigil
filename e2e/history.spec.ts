import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { HistoryEngine } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

// The history views use scriptless preview frames that cannot run Playwright's DOM snapshots.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

for (const touch of [false, true]) {
  test.describe(touch ? '320 px SDK 觸控' : 'Studio 鍵盤', () => {
    test.use({
      viewport: { width: touch ? 320 : 1380, height: touch ? 690 : 850 },
      hasTouch: touch,
    })

    test('所選元件的歷程跨改名與批次修改，預覽及比較聚焦同一元件', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections' : '/')
      const snapshot = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        const step = () => engine.getHistory().currentId
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'history-stage',
              type: 'section',
              name: 'Registration desk',
              children: [
                {
                  id: 'morning-slot',
                  type: 'section',
                  name: 'Morning slot',
                  children: [
                    { id: 'match', name: 'Morning signup', type: 'text', content: 'Doors at ten' },
                    {
                      id: 'other',
                      name: 'Morning signup',
                      type: 'text',
                      content: 'Doors at eight',
                    },
                  ],
                },
                { id: 'afternoon-slot', type: 'section', name: 'Afternoon slot', children: [] },
              ],
            },
          ],
        })
        const inserted = step()
        engine.update('other', { content: 'An unrelated signup' })
        engine.insert(
          'morning-slot',
          { id: 'note', type: 'text', content: 'Outside the history scope' },
          0,
        )
        engine.update('match', { name: 'Afternoon signup' })
        const renamed = step()
        engine.batch(() => {
          engine.update('match', { content: 'Adjusted for rain' })
          engine.update('other', { content: 'A separate change' })
        })
        const batch = step()
        engine.move('match', 'afternoon-slot', 0)
        const moved = step()
        engine.update('other', { name: 'Public signup' })
        engine.remove('afternoon-slot')
        const removed = step()
        engine.undo()
        engine.select('match')
        return {
          inserted,
          renamed,
          batch,
          moved,
          removed,
          doc: engine.toJSON(),
          history: engine.getHistory(),
        }
      })
      const label = (zh: string, en: string) => (touch ? en : zh)
      const use = (control: Locator, key = 'Enter') => (touch ? control.tap() : control.press(key))
      const historyName = label('編輯歷程', 'Edit history')
      await use(page.getByRole('button', { name: historyName, exact: true }))
      const history = page.getByRole('dialog', { name: historyName, exact: true })
      const scope = history.getByRole('checkbox', {
        name: label(
          '只看所選元件 · Afternoon signup',
          'Selected component only · Afternoon signup',
        ),
      })
      const rows = history.getByRole('listbox').getByRole('option')
      const row = (id: number) => history.locator(`[data-history-id="${id}"]`)
      const search = history.getByRole('searchbox', { name: label('搜尋歷程', 'Search history') })
      const historyButton = (name: string) => history.getByRole('button', { name, exact: true })
      await expect(scope).not.toBeChecked()
      await use(scope, 'Space')
      await expect(scope).toBeChecked()
      await expect(rows).toHaveCount(5)
      expect(
        await rows.evaluateAll((entries) =>
          entries.map((entry) => Number((entry as HTMLElement).dataset.historyId)),
        ),
      ).toEqual([
        snapshot.inserted,
        snapshot.renamed,
        snapshot.batch,
        snapshot.moved,
        snapshot.removed,
      ])
      await expect(row(snapshot.moved)).toHaveAttribute('aria-selected', 'true')
      await expect(row(snapshot.renamed)).toContainText('Morning signup → Afternoon signup')
      await expect(
        historyButton(label('還原整頁至這一步', 'Restore entire page to this step')),
      ).toBeEnabled()
      const more = history.getByText(label('其他步驟操作', 'More step actions'), { exact: true })
      const download = historyButton(label('下載步驟 JSON', 'Download JSON'))
      await expect(download).toBeHidden()
      await use(more)
      await expect(download).toBeVisible()
      await use(more)
      await expect(download).toBeHidden()

      await search.fill('A separate change')
      await expect(rows).toHaveCount(0)
      await expect(
        history.getByRole('status').filter({
          hasText: label('沒有相符的元件變更', 'No matching changes to this component'),
        }),
      ).toBeVisible()
      await search.fill('Adjusted for rain')
      await expect(row(snapshot.batch)).toContainText('Adjusted for rain')
      await expect(row(snapshot.removed)).toContainText('Adjusted for rain')
      await expect(rows).toHaveCount(2)
      if (touch) await row(snapshot.batch).tap()
      else await search.press('ArrowDown')
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('component-history-320.png'),
          animations: 'disabled',
        })
      const compare = historyButton(label('與上一步比較', 'Compare with previous step'))
      await use(compare)
      const comparison = page.getByRole('dialog', {
        name: label('比較歷程步驟', 'Compare history steps'),
      })
      const changes = comparison.getByRole('list').getByRole('button')
      await expect(changes).toHaveCount(1)
      await expect(changes).toContainText('Afternoon signup')
      await use(changes)
      await expect(comparison.locator('dd')).toHaveText(['Doors at ten', 'Adjusted for rain'])
      await use(
        comparison.getByRole('button', { name: label('返回歷程', 'Back to history'), exact: true }),
      )
      await expect(compare).toBeFocused()
      await expect(scope).toBeChecked()
      const preview = historyButton(label('預覽這一步', 'Preview this step'))
      await use(preview)
      const frame = history.locator('iframe')
      const located = () =>
        frame.evaluate((iframe: HTMLIFrameElement) =>
          iframe.contentDocument
            ?.querySelector('[data-sigil-preview-current]')
            ?.getAttribute('data-sigil-id'),
        )
      await expect.poll(located).toBe('match')
      await use(historyButton(label('返回歷程', 'Back to history')))
      await expect(search).toHaveValue('Adjusted for rain')
      await search.fill('')
      if (touch) await row(snapshot.removed).tap()
      else {
        await search.press('ArrowDown')
        await history.getByRole('listbox').press('End')
      }
      await use(preview)
      await expect(frame).toHaveAttribute('sandbox', 'allow-same-origin')
      await expect.poll(located).toBe('history-stage')
      const restoreFields = label('還原元件欄位', 'Restore component fields')
      const launch = historyButton(restoreFields)
      await use(launch)
      const unavailable = page.getByRole('dialog', { name: restoreFields, exact: true })
      await expect(unavailable.getByRole('status')).toHaveText(
        label('來源步驟未包含這個元件。', 'This component is absent from the source step.'),
      )
      await expect(unavailable.getByRole('checkbox')).toHaveCount(0)
      await use(unavailable.getByRole('button', { name: label('返回歷程', 'Back to history') }))
      await expect(launch).toBeFocused()
      await use(historyButton(label('返回歷程', 'Back to history')))
      await use(scope, 'Space')
      await expect(rows).toHaveCount(snapshot.history.entries.length)
      await use(historyButton(label('關閉', 'Close')))
      const current = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        return {
          doc: engine.toJSON(),
          history: engine.getHistory(),
          selection: engine.getSelection(),
        }
      })
      expect(current).toEqual({ doc: snapshot.doc, history: snapshot.history, selection: 'match' })
      expect(errors).toEqual([])
    })
  })
}

test('deleting a component and replaying history preserve unrelated layer focus and canvas state', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'container',
          type: 'section',
          children: [{ id: 'to-delete', type: 'text', content: 'Remove this draft' }],
        },
        {
          id: 'keep-open',
          type: 'section',
          tagName: 'details',
          children: [
            { id: 'summary', type: 'text', tagName: 'summary', content: 'Saved position' },
          ],
        },
      ],
    })
    engine.select('to-delete')
  })
  const run = (command: string) =>
    page.evaluate(
      (command) => (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(command),
      command,
    )
  const layer = (id: string) => page.locator(`[role=treeitem][data-layer-id="${id}"]`)
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const disclosure = canvas.locator('details[data-sigil-id="keep-open"]')
  const deleted = canvas.locator('[data-sigil-id="to-delete"]')
  const focused = layer('keep-open')
  await disclosure.evaluate((element: HTMLDetailsElement) => (element.open = true))
  await focused.focus()
  await expect(layer('container')).toHaveAttribute('aria-expanded', 'true')
  const originalLayer = await focused.elementHandle()
  const originalDisclosure = await disclosure.elementHandle()
  for (const [command, present] of [
    ['delete', false],
    ['undo', true],
    ['redo', false],
  ] as const) {
    expect(await run(command)).toBe(true)
    await expect(deleted).toHaveCount(present ? 1 : 0)
    await expect(layer('to-delete')).toHaveCount(present ? 1 : 0)
    if (present) {
      await expect(layer('container')).toHaveAttribute('aria-expanded', 'true')
      await expect(deleted).toHaveAttribute('data-sigil-selected', '1')
    } else {
      await expect(layer('container')).not.toHaveAttribute('aria-expanded')
    }
    await expect(focused).toBeFocused()
    await expect(disclosure).toHaveJSProperty('open', true)
    expect(await originalLayer!.evaluate((element) => element.isConnected)).toBe(true)
    expect(await originalDisclosure!.evaluate((element) => element.isConnected)).toBe(true)
  }
  await originalLayer?.dispose()
  await originalDisclosure?.dispose()
  expect(errors).toEqual([])
})

test('plain text undo and redo keep canvas elements and other disclosures open', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const heading = canvas.locator('[data-sigil-id="heading"]')
  await expect(heading).toHaveText('Workshop agenda')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.insert('agenda', {
      id: 'history-disclosure',
      type: 'section',
      tagName: 'details',
      children: [{ id: 'history-summary', type: 'text', tagName: 'summary', content: 'Read more' }],
    })
    engine.select('heading')
  })
  const disclosure = canvas.locator('details[data-sigil-id="history-disclosure"]')
  await disclosure.evaluate((element: HTMLDetailsElement) => (element.open = true))
  const originalHeading = await heading.elementHandle()
  const originalDisclosure = await disclosure.elementHandle()
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('heading', {
      content: 'Latest agenda',
    }),
  )
  await expect(heading).toHaveText('Latest agenda')
  for (const [command, content] of [
    ['undo', 'Workshop agenda'],
    ['redo', 'Latest agenda'],
  ] as const) {
    expect(
      await page.evaluate(
        (id) => (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(id),
        command,
      ),
    ).toBe(true)
    await expect(heading).toHaveText(content)
    await expect(heading).toHaveAttribute('data-sigil-selected', '1')
    await expect(disclosure).toHaveJSProperty('open', true)
    expect(await originalHeading!.evaluate((element) => element.isConnected)).toBe(true)
    expect(await originalDisclosure!.evaluate((element) => element.isConnected)).toBe(true)
  }
  await originalHeading?.dispose()
  await originalDisclosure?.dispose()
  await page.evaluate(() => {
    const sdk = (window as unknown as { __sigil: SigilEditor }).__sigil
    sdk.engine.update('heading', { content: 'Combined change', attributes: { title: 'Tooltip' } })
    return sdk.runCommand('undo')
  })
  await expect(heading).toHaveText('Latest agenda')
  await expect(heading).not.toHaveAttribute('title', 'Tooltip')
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 歷程比較' : '桌面鍵盤歷程比較', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 810 }, hasTouch: touch })

    test('從元件歷程直接還原欄位，可預覽、處理上層鎖定並一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const source = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.insert(engine.getTree().id, {
          id: 'restore-room',
          type: 'section',
          name: 'Registration details',
          children: [{ id: 'restore-note', type: 'text', content: 'Older note' }],
        })
        engine.update('heading', {
          name: 'Invitations title',
          content: 'Original invitation',
          responsiveStyles: { mobile: { 'font-size': '19px' } },
        })
        const id = engine.getHistory().currentId
        engine.update('heading', {
          name: 'Current title',
          content: 'Published schedule',
          responsiveStyles: { mobile: { 'font-size': '29px', color: '#284f67' } },
        })
        engine.move('heading', 'restore-room', 0)
        engine.update('restore-note', { content: 'Keep the updated note' })
        engine.select('heading')
        return id
      })
      const use = (control: Locator, key = 'Enter') => (touch ? control.tap() : control.press(key))
      const button = (parent: Locator, name: string) =>
        parent.getByRole('button', { name, exact: true })
      await use(button(page.locator('body'), 'Mobile'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const liveHeading = canvas.locator('[data-sigil-id="restore-room"] [data-sigil-id="heading"]')
      await expect(liveHeading).toHaveCSS('font-size', '29px')
      await use(button(page.locator('body'), 'Edit history'))
      const history = page.getByRole('dialog', { name: 'Edit history', exact: true })
      const scope = history.getByRole('checkbox', {
        name: 'Selected component only · Current title',
      })
      const search = history.getByRole('searchbox', { name: 'Search history', exact: true })
      await use(scope, 'Space')
      await search.fill('Original invitation')
      const row = history.locator(`[data-history-id="${source}"]`)
      if (touch) await row.tap()
      else await search.press('ArrowDown')
      await expect(row).toHaveAttribute('aria-selected', 'true')
      if (touch) await use(button(history, 'Preview this step'))
      const launch = button(history, 'Restore component fields')
      await use(launch)
      const review = page.getByRole('dialog', { name: 'Restore component fields', exact: true })
      const refresh = button(review, 'Refresh')
      const preview = button(review, 'Preview restore result')
      const back = button(review, 'Back to field changes')
      const apply = button(review, 'Restore selected fields (2)')
      const content = review.getByRole('checkbox', { name: 'Restore “Content”', exact: true })
      const font = review.getByRole('checkbox', {
        name: 'Restore “Mobile style · font-size”',
        exact: true,
      })
      const current = review.getByRole('region', { name: 'Current draft', exact: true })
      const versions = review.getByRole('group', { name: 'Preview version', exact: true })
      const result = review.getByRole('region', {
        name: 'After restoring selected fields',
        exact: true,
      })
      async function checkFields() {
        await use(content, 'Space')
        await use(font, 'Space')
      }
      await expect(
        review.getByRole('heading', { name: 'Current title', exact: true }),
      ).toBeFocused()
      await expect(review.getByRole('checkbox')).toHaveCount(4)
      await expect(review.getByRole('list')).toHaveCount(0)
      await expect(review.getByText('Keep the updated note', { exact: true })).toHaveCount(0)
      await checkFields()
      await use(preview)
      const mobile = button(review, 'Mobile')
      const desktop = button(review, 'Desktop')
      const version = (pane: Locator) =>
        pane.locator('iframe').evaluate((frame: HTMLIFrameElement) => {
          const heading = frame.contentDocument?.querySelector(
            '[data-sigil-id="restore-room"] [data-sigil-id="heading"]',
          )
          return (
            heading && {
              text: heading.textContent,
              size: frame.contentWindow?.getComputedStyle(heading).fontSize,
              color: frame.contentWindow?.getComputedStyle(heading).color,
            }
          )
        })
      const visiblyLocated = (pane: Locator) =>
        pane.locator('iframe').evaluate((frame: HTMLIFrameElement) => {
          const target = frame.contentDocument?.querySelector('[data-sigil-preview-current]')
          const bounds = target?.getBoundingClientRect()
          return (
            target?.getAttribute('data-sigil-id') === 'heading' &&
            !!bounds &&
            bounds.top >= -1 &&
            bounds.bottom <= frame.clientHeight + 1
          )
        })
      await expect(mobile).toHaveAttribute('aria-pressed', 'true')
      if (touch) await use(button(versions, 'Current draft'))
      await expect
        .poll(() => version(current))
        .toEqual({ text: 'Published schedule', size: '29px', color: 'rgb(40, 79, 103)' })
      await expect.poll(() => visiblyLocated(current)).toBe(true)
      if (touch) await use(button(versions, 'After restoring selected fields'))
      const expected = { text: 'Original invitation', size: '19px', color: 'rgb(40, 79, 103)' }
      await expect.poll(() => version(result)).toEqual(expected)
      await expect.poll(() => visiblyLocated(result)).toBe(true)
      await expect(liveHeading).toHaveText('Published schedule')
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('scoped-restore-320.png'),
          animations: 'disabled',
        })
      }
      await use(desktop)
      await use(back)
      await expect(preview).toBeFocused()
      await expect(content).toBeChecked()
      await expect(font).toBeChecked()
      await use(preview)
      await expect(desktop).toHaveAttribute('aria-pressed', 'true')

      const updateRoom = (locked: boolean) =>
        page.evaluate((locked) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          engine.update('restore-room', { locked })
          return engine.getHistory().currentId
        }, locked)
      await updateRoom(true)
      await expect(refresh).toBeFocused()
      await expect(review.getByRole('status')).toHaveText(
        'The current draft changed. Refresh and review the fields before restoring.',
      )
      await expect(apply).toBeDisabled()
      await expect(result).toBeHidden()
      await use(refresh)
      await expect(review.getByRole('status')).toHaveText(
        'The component or its containing layer is locked in the current draft.',
      )
      await expect(review.getByRole('checkbox')).toHaveCount(0)
      const beforeApply = await updateRoom(false)
      await use(refresh)
      await expect(content).not.toBeChecked()
      await expect(font).not.toBeChecked()
      await checkFields()
      await use(preview)
      await use(mobile)
      await expect.poll(() => version(result)).toEqual(expected)
      await expect(apply).toBeInViewport({ ratio: 0.99 })
      await use(apply)
      await expect(review.getByRole('status')).toContainText('2 fields restored')
      await expect(liveHeading).toHaveText('Original invitation')
      await expect(liveHeading).toHaveCSS('font-size', '19px')
      await expect(liveHeading).toHaveCSS('color', 'rgb(40, 79, 103)')
      const liveNote = canvas.locator('[data-sigil-id="restore-note"]')
      await expect(liveNote).toHaveText('Keep the updated note')
      const previous = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        return engine.getHistory().entries.at(-2)?.id
      })
      expect(previous).toBe(beforeApply)
      await use(button(review, 'Back to history'))
      await expect(launch).toBeFocused()
      if (touch) await use(button(history, 'Back to history'))
      await expect(scope).toBeChecked()
      await expect(search).toHaveValue('Original invitation')
      await expect(row).toHaveAttribute('aria-selected', 'true')
      await use(button(history, 'Close'))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      )
      await expect(liveHeading).toHaveText('Published schedule')
      await expect(liveHeading).toHaveCSS('font-size', '29px')
      await expect(liveNote).toHaveText('Keep the updated note')
      expect(errors).toEqual([])
    })

    test('從舊步驟還原標題與手機字級，保留後續編輯並一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const references = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.update('heading', {
          name: 'Workshop title',
          responsiveStyles: { mobile: { 'font-size': '19px' } },
        })
        engine.update('heading', { content: 'Workshop invitation' })
        const source = engine.checkpointHistory()
        engine.update('heading', {
          name: 'Current event title',
          content: 'Published schedule',
          responsiveStyles: { mobile: { 'font-size': '29px', color: '#284f67' } },
        })
        engine.insert(engine.getTree().id, {
          id: 'late-note',
          type: 'text',
          tagName: 'p',
          content: 'Late registration is available',
        })
        return { source, current: engine.getHistory().currentId }
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const check = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      const button = (scope: Locator, name: string) =>
        scope.getByRole('button', { name, exact: true })
      await use(page.getByRole('button', { name: 'Mobile', exact: true }))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const heading = canvas.locator('[data-sigil-id="heading"]')
      await expect(heading).toHaveCSS('font-size', '29px')
      await use(page.getByRole('button', { name: 'Edit history', exact: true }))
      const history = page.getByRole('dialog', { name: 'Edit history', exact: true })
      const search = history.getByRole('searchbox', { name: 'Search history', exact: true })
      const launch = button(history, 'Restore individual fields')
      await expect(launch).toBeHidden()
      await search.fill('Workshop invitation')
      const option = history.locator('[data-history-id="' + references.source + '"]')
      if (touch) await option.tap()
      else await search.press('ArrowDown')
      await expect(option).toHaveAttribute('aria-selected', 'true')
      if (touch) {
        await use(button(history, 'Preview this step'))
        await expect(history.locator('.sigil-history-preview-stage iframe')).toBeVisible()
      }
      await use(launch)
      const review = page.getByRole('dialog', { name: 'Restore fields from history', exact: true })
      await expect(review.getByText(/^Source step · .*Workshop invitation/)).toBeVisible()
      const filter = review.getByRole('combobox', { name: 'Change type', exact: true })
      await expect(filter).toHaveValue('restorable')
      await expect(review.getByRole('listitem')).toHaveCount(1)
      await filter.selectOption('all')
      await expect(button(review, 'Late registration is available · Added')).toBeVisible()
      await filter.selectOption('restorable')
      await use(button(review, 'Current event title · Edited'))
      const choose = (label: string) =>
        review.getByRole('checkbox', { name: 'Restore “' + label + '”', exact: true })
      const apply = review.getByRole('button', { name: /^Restore selected fields/ })
      await expect(apply).toBeDisabled()
      await check(choose('Content'))
      await check(choose('Mobile style · font-size'))
      await expect(choose('Layer name')).not.toBeChecked()
      await expect(choose('Mobile style · color')).not.toBeChecked()
      await expect(apply).toHaveText('Restore selected fields (2)')
      if (touch) {
        const bounds = (await apply.boundingBox())!
        const closeBounds = (await button(review, 'Back to history').boundingBox())!
        expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
        expect(bounds.y).toBe(closeBounds.y)
        await expect(apply).toBeInViewport({ ratio: 0.99 })
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'restore-history-fields-320' : 'restore-history-fields-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await expect(heading).toHaveText('Published schedule')
      await use(apply)
      await expect(review.getByRole('status')).toContainText('2 fields restored')
      await expect(heading).toHaveText('Workshop invitation')
      await expect(heading).toHaveCSS('font-size', '19px')
      await expect(heading).toHaveCSS('color', 'rgb(40, 79, 103)')
      await expect(canvas.locator('[data-sigil-id="late-note"]')).toHaveText(
        'Late registration is available',
      )
      const resulting = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        const history = engine.getHistory()
        return { current: history.currentId, previous: history.entries.at(-2)?.id }
      })
      expect(resulting.previous).toBe(references.current)
      expect(resulting.current).not.toBe(references.source)
      await use(button(review, 'Back to history'))
      await expect(launch).toBeFocused()
      if (touch) await use(button(history, 'Back to history'))
      await expect(search).toHaveValue('Workshop invitation')
      await expect(option).toHaveAttribute('aria-selected', 'true')
      await use(button(history, 'Close'))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      )
      await expect(heading).toHaveText('Published schedule')
      await expect(heading).toHaveCSS('font-size', '29px')
      await expect(canvas.locator('p', { hasText: 'Late registration is available' })).toHaveCount(
        1,
      )
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
    })

    test('跨搜尋比較兩個任選步驟，保留基準到選取的方向', async ({ page }, info) => {
      await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const snapshot = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.update('heading', { name: 'Agenda title' })
        for (let index = 1; index <= 60; index++) {
          const content =
            index === 4
              ? 'Early reservation'
              : index === 54
                ? 'Later reservation'
                : 'Draft ' + index
          engine.batch(() => engine.update('heading', { content }))
          if (index === 30)
            engine.insert('agenda', {
              id: 'follow-up-note',
              name: 'Follow-up note',
              type: 'text',
              content: 'Arrive early',
            })
        }
        return { document: engine.toJSON(), history: engine.getHistory() }
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(page.getByRole('button', { name: 'Edit history', exact: true }))
      const history = page.getByRole('dialog', { name: 'Edit history', exact: true })
      const list = history.getByRole('listbox')
      const search = history.getByRole('searchbox', { name: 'Search history' })
      const pin = history.getByRole('button', { name: 'Set as comparison reference' })
      const compare = history.getByRole('button', { name: 'Compare with reference step' })
      async function choose(phrase: string) {
        await search.fill(phrase)
        const row = list.getByRole('option', { name: new RegExp(phrase) })
        await expect(list.getByRole('option')).toHaveCount(1)
        if (touch) await row.tap()
        else await search.press('ArrowDown')
        await expect(row).toHaveAttribute('aria-selected', 'true')
        return row
      }
      const baseline = await choose('Later reservation')
      await use(pin)
      await expect(baseline).toHaveText(/Comparison reference/)
      await expect(compare).toBeDisabled()
      await expect(search).toBeFocused()
      const target = await choose('Early reservation')
      await expect(compare).toHaveAccessibleDescription(/Later reservation/)
      await use(compare)
      const review = page.getByRole('dialog', { name: 'Compare history steps' })
      await expect(review.getByText(/^Reference step · .*Later reservation/)).toBeVisible()
      await expect(review.getByText(/^Selected step · .*Early reservation/)).toBeVisible()
      await expect(review.getByRole('button', { name: 'Follow-up note · Removed' })).toBeVisible()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'history-reference-320' : 'history-reference-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await use(review.getByRole('button', { name: 'Agenda title · Edited', exact: true }))
      await expect(review.locator('dd')).toHaveText(['Later reservation', 'Early reservation'])
      await expect(review.getByRole('checkbox', { name: 'Restore “Content”' })).toHaveCount(0)
      await use(review.getByRole('button', { name: 'Preview before and after', exact: true }))
      const mobile = review.getByRole('button', { name: 'Mobile', exact: true })
      await use(mobile)
      const navigation = review.getByRole('group', { name: 'Browse matching changes' })
      await use(navigation.getByRole('button', { name: 'Next change' }))
      await expect(navigation.getByRole('heading')).toHaveText('Follow-up note')
      await expect(mobile).toHaveAttribute('aria-pressed', 'true')
      const reference = review.getByRole('region', { name: 'Reference step', exact: true })
      if (touch) await use(review.getByRole('button', { name: 'Reference step', exact: true }))
      await expect(
        reference.frameLocator('iframe').locator('[data-sigil-preview-focus="outlined"]'),
      ).toHaveText('Arrive early')
      await use(review.getByRole('button', { name: 'Back to history', exact: true }))
      await expect(compare).toBeFocused()
      await expect(search).toHaveValue('Early reservation')
      await expect(target).toHaveAttribute('aria-selected', 'true')
      await use(history.getByRole('button', { name: 'Clear reference', exact: true }))
      await expect(
        history.getByRole('button', { name: 'Compare with previous step' }),
      ).toBeFocused()
      await use(history.getByRole('button', { name: 'Close', exact: true }))
      expect(
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          return { document: engine.toJSON(), history: engine.getHistory() }
        }),
      ).toEqual(snapshot)
    })

    test('重新開啟歷程可用同一基準比對目前草稿，分支變更後清除失效基準', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.addInitScript(() => {
        const started = Date.now()
        Date.now = () => started
      })
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const baseline = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.update('heading', { name: 'Agenda title' })
        engine.update('heading', { content: 'Approved programme' })
        return engine.getHistory().currentId
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const trigger = page.getByRole('button', { name: 'Edit history', exact: true })
      const history = page.getByRole('dialog', { name: 'Edit history', exact: true })
      const historyButton = (name: string) => history.getByRole('button', { name, exact: true })
      const search = history.getByRole('searchbox', { name: 'Search history' })
      const compareDraft = historyButton('Compare with current draft')
      await use(trigger)
      await use(historyButton('Set as comparison reference'))
      await expect(compareDraft).toBeDisabled()
      await use(historyButton('Close'))
      const edited = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.update('heading', { content: 'Programme with evening session' })
        return { document: engine.toJSON(), history: engine.getHistory() }
      })
      expect(edited.history.currentId).not.toBe(baseline)
      await use(trigger)
      await expect(compareDraft).toHaveAccessibleDescription(/Approved programme/)
      await search.fill('no matching history entries')
      await expect(history.getByRole('listbox')).toBeHidden()
      await use(compareDraft)
      const review = page.getByRole('dialog', { name: 'Compare history steps', exact: true })
      await expect(review.getByText(/^Reference step · .*Approved programme/)).toBeVisible()
      await expect(
        review.getByText(/^Current draft · .*Programme with evening session/),
      ).toBeVisible()
      await use(review.getByRole('button', { name: 'Agenda title · Edited', exact: true }))
      await expect(review.locator('dd')).toHaveText([
        'Approved programme',
        'Programme with evening session',
      ])
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(
            touch ? 'current-draft-comparison-320.png' : 'current-draft-comparison-desktop.png',
          ),
          animations: 'disabled',
        })
      }
      await use(review.getByRole('button', { name: 'Back to history', exact: true }))
      await expect(compareDraft).toBeFocused()
      await expect(search).toHaveValue('no matching history entries')
      await use(historyButton('Close'))
      expect(
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          return { document: engine.toJSON(), history: engine.getHistory() }
        }),
      ).toEqual(edited)

      await use(trigger)
      await use(compareDraft)
      await use(review.getByRole('button', { name: 'Agenda title · Edited', exact: true }))
      const content = review.getByRole('checkbox', { name: 'Restore “Content”', exact: true })
      if (touch) await content.tap()
      else await content.press('Space')
      const apply = review.getByRole('button', { name: 'Restore selected fields (1)', exact: true })
      await expect(apply).toBeEnabled()
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.goToHistory(engine.getHistory().entries[0]!.id)
        engine.update('heading', { content: 'Outline on a new branch' })
      })
      await expect(review.getByRole('status')).toHaveText(/The source step changed or left history/)
      await expect(apply).toBeDisabled()
      await use(review.getByRole('button', { name: 'Back to history', exact: true }))
      await expect(
        history.getByText('The reference step changed or left history. Choose a new reference.'),
      ).toBeVisible()
      await expect(compareDraft).toBeHidden()
      await expect(historyButton('Compare with previous step')).toBeEnabled()
      expect(errors).toEqual([])
    })

    test('比對目前草稿時可預覽並還原指定欄位，保留其他修改', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.update('heading', { name: 'Agenda title', content: 'Approved programme' })
      })
      const use = (control: Locator, key = 'Enter') => (touch ? control.tap() : control.press(key))
      const button = (parent: Page | Locator, name: string) =>
        parent.getByRole('button', { name, exact: true })
      const trigger = button(page, 'Edit history')
      const history = page.getByRole('dialog', { name: 'Edit history', exact: true })
      await use(trigger)
      await use(button(history, 'Set as comparison reference'))
      await use(button(history, 'Close'))
      const edited = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.update('heading', { content: 'Updated programme', style: { 'font-size': '29px' } })
        engine.insert('agenda', { id: 'late-note', type: 'text', content: 'Doors open at nine' })
        return { document: engine.toJSON(), history: engine.getHistory() }
      })
      await use(trigger)
      const historySearch = history.getByRole('searchbox', { name: 'Search history' })
      await historySearch.fill('no matching history entries')
      const compare = button(history, 'Compare with current draft')
      await use(compare)
      const review = page.getByRole('dialog', { name: 'Compare history steps', exact: true })
      const filter = review.getByRole('combobox', { name: 'Change type' })
      await expect(filter).toHaveValue('all')
      await expect(review.getByRole('button', { name: /Doors open at nine.*Added/ })).toBeVisible()
      await filter.selectOption('restorable')
      await expect(review.getByRole('button', { name: /Doors open at nine.*Added/ })).toHaveCount(0)
      await use(button(review, 'Agenda title · Edited'))
      const content = review.getByRole('checkbox', { name: 'Restore “Content”', exact: true })
      await use(content, 'Space')
      await expect(content).toBeChecked()
      await use(button(review, 'Preview restore result'))
      const heading = (name: string) =>
        review
          .getByRole('region', { name, exact: true })
          .frameLocator('iframe')
          .locator('[data-sigil-id="heading"]')
      const versions = review.getByRole('group', { name: 'Preview version', exact: true })
      if (touch) await use(button(versions, 'Current draft'))
      await expect(heading('Current draft')).toHaveText('Updated programme')
      if (touch) await use(button(versions, 'After restoring selected fields'))
      await expect(heading('After restoring selected fields')).toHaveText('Approved programme')
      await expect(heading('After restoring selected fields')).toHaveCSS('font-size', '29px')
      await expect(button(review, 'Edit this layer’s selections')).toBeHidden()
      await use(button(review, 'Back to field changes'))
      await expect(content).toBeChecked()
      const preview = button(review, 'Preview restore result')
      await expect(preview).toBeFocused()
      await use(preview)
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('restore-preview.png'),
          animations: 'disabled',
        })
      async function snapshot() {
        return page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          return { document: engine.toJSON(), history: engine.getHistory() }
        })
      }
      expect(await snapshot()).toEqual(edited)
      await use(button(review, 'Restore selected fields (1)'))
      await expect(review.getByRole('status')).toHaveText('1 field restored. You can undo this.')
      await expect(content).toHaveCount(0)
      await use(button(review, 'Back to history'))
      await expect(compare).toBeFocused()
      await expect(historySearch).toHaveValue('no matching history entries')
      await use(button(history, 'Close'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const liveHeading = canvas.locator('[data-sigil-id="heading"]')
      await expect(liveHeading).toHaveText('Approved programme')
      await expect(liveHeading).toHaveCSS('font-size', '29px')
      await expect(canvas.locator('[data-sigil-id="late-note"]')).toHaveText('Doors open at nine')
      expect((await snapshot()).history.entries).toHaveLength(edited.history.entries.length + 1)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.undo()
      })
      expect((await snapshot()).document).toEqual(edited.document)
      expect(errors).toEqual([])
    })

    test('摺疊歷程比對的相同文字，預覽並只還原一處改動', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
      const middle =
        'The desk checks every reservation and issues a <badge> before the event.\n\n'.repeat(8)
      const before = `活動日期：週六。\n${middle}Meet at noon.`
      const after = `活動日期：週日。\n${middle}Meet at dusk.`
      const editHeading = (content: string) =>
        page.evaluate((content) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          engine.update('heading', { name: 'Meeting notice', content })
          engine.checkpointHistory()
        }, content)
      const use = (control: Locator, key = 'Enter') => (touch ? control.tap() : control.press(key))
      const button = (parent: Page | Locator, name: string) =>
        parent.getByRole('button', { name, exact: true })
      const trigger = button(page, 'Edit history')
      const history = page.getByRole('dialog', { name: 'Edit history', exact: true })
      await editHeading(before)
      await use(trigger)
      await use(button(history, 'Set as comparison reference'))
      await use(button(history, 'Close'))
      await editHeading(after)
      await use(trigger)
      await use(button(history, 'Compare with current draft'))

      const review = page.getByRole('dialog', { name: 'Compare history steps', exact: true })
      await use(button(review, 'Meeting notice · Edited'))
      const values = review.locator('dd.sigil-page-change-text')
      await expect(values.first().locator('del')).toHaveText(['週六', 'noon'])
      await expect(values.last().locator('ins')).toHaveText(['週日', 'dusk'])
      await expect(review.locator('badge')).toHaveCount(0)
      const expand = button(review, 'Show full text')
      await expect(expand).toHaveAttribute('aria-expanded', 'false')
      if (touch) expect((await expand.boundingBox())!.height).toBeGreaterThanOrEqual(44 - 0.001)
      await expect(values.first().locator('.sigil-page-change-text-fold')).toHaveCount(1)
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('text-differences.png'),
          animations: 'disabled',
        })
      }
      const content = review.getByRole('checkbox', { name: 'Restore “Content”', exact: true })
      await use(content, 'Space')
      await use(expand)
      const fold = button(review, 'Fold unchanged text')
      await expect(fold).toHaveAttribute('aria-expanded', 'true')
      if (!touch) await expect(fold).toBeFocused()
      expect(await values.allTextContents()).toEqual([before, after])
      await expect(content).toBeChecked()
      await use(fold)
      await expect(expand).toHaveAttribute('aria-expanded', 'false')
      await expect(values.last().locator('.sigil-page-change-text-fold')).toHaveCount(1)
      await expect(content).toBeChecked()

      const choices = review.locator('.sigil-page-change-text-parts')
      await use(choices.locator('summary'))
      const date = choices.getByRole('checkbox', { name: 'Change 1, 週日 → 週六', exact: true })
      const time = choices.getByRole('checkbox', { name: 'Change 2, dusk → noon', exact: true })
      await expect(date).toBeChecked()
      await expect(time).toBeChecked()
      await use(date, 'Space')
      await expect(content).toHaveJSProperty('indeterminate', true)
      await expect(time).toBeChecked()
      await expect(choices.locator('summary')).toHaveText('1 of 2 text changes selected')
      const expected = after.replace('dusk', 'noon')
      await use(button(review, 'Preview restore result'))
      const version = 'After restoring selected fields'
      if (touch) await use(button(review, version))
      await expect(
        review
          .getByRole('region', { name: version, exact: true })
          .frameLocator('iframe')
          .locator('[data-sigil-id="heading"]'),
      ).toHaveText(expected)
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
      await expect(live).toHaveText(after)
      await use(button(review, 'Back to field changes'))
      await expect(time).toBeChecked()
      await expect(date).not.toBeChecked()
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('partial-text-restore.png'),
          animations: 'disabled',
        })
      }
      await use(button(review, 'Restore selected fields (1)'))
      await expect(live).toHaveText(expected)
      await use(button(review, 'Back to history'))
      await use(button(history, 'Close'))
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.undo()
      })
      await expect(live).toHaveText(after)
      expect(errors).toEqual([])
    })

    test('保留多個歷程快照，分支捨棄舊步驟後仍可還原欄位', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
      const writeStep = (content: string) =>
        page.evaluate((content) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          engine.update('heading', { name: 'Agenda title' })
          engine.update('heading', { content })
          return engine.getHistory().currentId
        }, content)
      const snapshot = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          return { document: engine.toJSON(), history: engine.getHistory() }
        })
      const use = (control: Locator, key = 'Enter') => (touch ? control.tap() : control.press(key))
      const button = (parent: Page | Locator, name: string) =>
        parent.getByRole('button', { name, exact: true })
      const trigger = button(page, 'Edit history')
      const history = page.getByRole('dialog', { name: 'Edit history', exact: true })
      const kept = history.locator('.sigil-history-checkpoints')
      const first = await writeStep('Morning programme')
      await use(trigger)
      await use(button(history, 'Keep snapshot'))
      await expect(kept.getByRole('listitem')).toHaveCount(1)
      await expect(
        kept.getByRole('button', { name: /^Compare snapshot.*Morning programme/ }),
      ).toBeFocused()
      await use(button(history, 'Close'))
      const second = await writeStep('Evening programme')
      await use(trigger)
      await use(button(history, 'Keep snapshot'))
      await expect(kept.getByRole('listitem')).toHaveCount(2)
      await use(button(history, 'Close'))

      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.goToHistory(engine.getHistory().entries[0]!.id)
        engine.update('heading', {
          name: 'Agenda title',
          content: 'Programme on the new branch',
          style: { 'font-size': '29px' },
        })
      })
      const branched = await snapshot()
      expect(branched.history.entries.some(({ id }) => id === first || id === second)).toBe(false)
      await use(trigger)
      await history.getByRole('searchbox', { name: 'Search history' }).fill('nonexistent')
      await use(history.getByText('Kept snapshots · 2', { exact: true }))
      await expect(button(history, 'Keep snapshot')).toBeHidden()
      const morning = kept.getByRole('listitem').filter({ hasText: 'Morning programme' })
      const compare = morning.getByRole('button', { name: /^Compare snapshot/ })
      await expect(compare).toBeVisible()
      await expect(
        kept.getByRole('button', { name: /^Compare snapshot.*Evening programme/ }),
      ).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium') {
        expect(await history.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        await page.screenshot({ path: info.outputPath('kept-history-snapshots.png') })
      }
      await use(compare)
      const review = page.getByRole('dialog', { name: 'Compare history steps' })
      await expect(review.getByText(/^Kept snapshot · .*Morning programme/)).toBeVisible()
      await use(button(review, 'Agenda title · Edited'))
      await use(review.getByRole('checkbox', { name: 'Restore “Content”' }), 'Space')
      await use(button(review, 'Preview restore result'))
      const after = review
        .getByRole('region', { name: 'After restoring selected fields' })
        .frameLocator('iframe')
        .locator('[data-sigil-id="heading"]')
      await expect(after).toHaveText('Morning programme')
      await expect(after).toHaveCSS('font-size', '29px')
      expect(await snapshot()).toEqual(branched)
      await use(button(review, 'Restore selected fields (1)'))
      await expect(review.getByRole('status')).toHaveText('1 field restored. You can undo this.')
      await use(button(review, 'Back to history'))
      await expect(compare).toBeFocused()
      await use(morning.getByRole('button', { name: /^Remove snapshot/ }))
      await expect(kept.getByRole('listitem')).toHaveCount(1)
      await expect(kept.getByRole('listitem')).toContainText('Evening programme')
      await use(button(history, 'Close'))
      const heading = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
      await expect(heading).toHaveText('Morning programme')
      await expect(heading).toHaveCSS('font-size', '29px')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil.engine.undo(),
      )
      expect((await snapshot()).document).toEqual(branched.document)
      expect(errors).toEqual([])
    })

    test('比較搜尋結果與完整歷程中的上一步，畫布和歷程位置保持原樣', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&responsive-source')
      const snapshot = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.update('heading', { name: 'Agenda title' })
        for (const content of ['Morning agenda', 'Afternoon agenda', 'Current agenda']) {
          engine.update('heading', { content })
          engine.checkpointHistory()
        }
        return { document: engine.toJSON(), history: engine.getHistory() }
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const trigger = page.getByRole('button', { name: 'Edit history', exact: true })
      await use(trigger)
      const history = page.getByRole('dialog', { name: 'Edit history', exact: true })
      const search = history.getByRole('searchbox', { name: 'Search history' })
      const compare = history.getByRole('button', { name: 'Compare with previous step' })
      const steps = history.getByRole('listbox')
      await steps.getByRole('option', { name: /Opened document/ }).click()
      await expect(compare).toBeDisabled()
      await search.fill('Afternoon agenda')
      await expect(steps.getByRole('option')).toHaveCount(1)
      const row = steps.getByRole('option', { name: /Afternoon agenda/ })
      if (touch) await row.tap()
      else await search.press('ArrowDown')
      await use(compare)

      const review = page.getByRole('dialog', { name: 'Compare history steps' })
      await expect(review.getByRole('list').getByRole('button')).toHaveCount(1)
      await use(review.getByRole('button', { name: 'Agenda title · Edited', exact: true }))
      await expect(review.getByText('Previous step', { exact: true })).toBeVisible()
      await expect(review.getByText('Selected step', { exact: true })).toBeVisible()
      await expect(review.locator('dd.sigil-page-change-text')).toHaveText([
        'Morning agenda',
        'Afternoon agenda',
      ])
      await expect(review.getByText('Current agenda', { exact: true })).toHaveCount(0)
      await expect(review.getByRole('checkbox')).toHaveCount(0)
      await expect(review.getByRole('button', { name: 'Locate on canvas' })).toHaveCount(0)
      await expect(review.getByRole('button', { name: /Restore/ })).toHaveCount(0)

      const preview = review.getByRole('button', { name: 'Preview before and after' })
      await use(preview)
      await use(review.getByRole('button', { name: 'Mobile', exact: true }))
      for (const [label, heading] of [
        ['Previous step', 'Morning agenda'],
        ['Selected step', 'Afternoon agenda'],
      ]) {
        const version = review.getByRole('region', { name: label, exact: true })
        if (touch) await use(review.getByRole('button', { name: label, exact: true }))
        const title = version.frameLocator('iframe').getByRole('heading', { name: heading })
        await expect(title).toBeVisible()
        await expect(title).toHaveCSS('font-size', '16px')
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'history-comparison-320' : 'history-comparison-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      if (touch) {
        await use(review.getByRole('button', { name: 'Back to history', exact: true }))
      } else {
        await page.keyboard.press('Escape')
        await expect(preview).toBeFocused()
        await page.keyboard.press('Escape')
        await expect(review.getByRole('button', { name: 'Agenda title · Edited' })).toBeFocused()
        await page.keyboard.press('Escape')
      }
      await expect(review).toBeHidden()
      await expect(compare).toBeFocused()
      await expect(search).toHaveValue('Afternoon agenda')
      await expect(row).toHaveAttribute('aria-selected', 'true')
      await use(history.getByRole('button', { name: 'Close', exact: true }))
      await expect(trigger).toBeFocused()
      const current = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        return { document: engine.toJSON(), history: engine.getHistory() }
      })
      expect(current).toEqual(snapshot)
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })
  })
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  const touch = viewport.width === 375
  test.describe(`${viewport.width}px 編輯歷程`, () => {
    test.use({ viewport, hasTouch: touch })
    test('選步驟後才套用，跨步跳轉可重做，從較早版本編輯會建立新分支', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const heading = canvas.locator('[data-sigil-id="activity-title"]')
      const original = await heading.innerText()
      const first = '冬季版畫工作坊'
      const replacement = '冬季版畫工作坊加開場'
      const link = canvas.getByRole('link', { name: '查看活動資訊', exact: true })
      const command = (name: string) => page.getByRole('button', { name, exact: true })
      const history = command('編輯歷程')
      const more = command('更多工具')
      const dialog = page.getByRole('dialog', { name: '編輯歷程', exact: true })
      const list = dialog.getByRole('listbox')
      const steps = dialog.getByRole('listbox').getByRole('option')
      const current = dialog.locator('[role="option"][aria-current="step"]')
      const opened = dialog.getByRole('listbox').getByRole('option', { name: /開啟文件/ })
      const apply = dialog.getByRole('button', { name: '回到這一步', exact: true })
      const action = page.getByRole('toolbar', { name: '元件操作', exact: true })
      const activate = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      async function openHistory() {
        if (touch && !(await history.isVisible())) await more.tap()
        await activate(history)
        await expect(list).toBeFocused()
      }
      async function expectClosed() {
        await expect(dialog).toBeHidden()
        await expect(touch ? more : history).toBeFocused()
      }
      async function enterCanvas() {
        if (touch && (await history.isVisible())) await more.tap()
      }
      async function select(node: Locator) {
        await enterCanvas()
        await node.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        const box = (await node.boundingBox())!
        const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
        if (touch) await page.touchscreen.tap(point.x, point.y)
        else await page.mouse.click(point.x, point.y)
        await expect(node).toHaveAttribute('data-sigil-selected', '1')
      }
      async function rewriteTitle(text: string) {
        await select(heading)
        await activate(action.getByRole('button', { name: '編輯文字', exact: true }))
        await page.keyboard.insertText(text)
        await activate(command('完成編輯'))
        await expect(heading).toHaveText(text)
      }
      await openHistory()
      await expect(steps).toHaveCount(1)
      await expect(opened).toHaveAttribute('aria-current', 'step')
      await expect(apply).toBeDisabled()
      await page.keyboard.press('Escape')
      await expectClosed()

      await rewriteTitle(first)
      await select(link)
      const originalId = await link.getAttribute('data-sigil-id')
      const duplicate = action.getByRole('button', { name: '複製元件', exact: true })
      if (touch && !(await duplicate.isVisible()))
        await action.getByRole('button', { name: '更多元件操作', exact: true }).tap()
      await activate(duplicate)
      await expect(link).toHaveCount(2)
      const selectedLink = canvas.locator('a[href="#event-info"][data-sigil-selected="1"]')
      const duplicateId = await selectedLink.getAttribute('data-sigil-id')
      expect(duplicateId).toBeTruthy()
      expect(duplicateId).not.toBe(originalId)
      await openHistory()
      await expect(steps).toHaveCount(3)
      await expect(
        dialog.getByRole('listbox').getByRole('option', { name: new RegExp(first) }),
      ).toHaveCount(1)
      const lastId = await current.getAttribute('data-history-id')
      expect(lastId).toBeTruthy()
      await expect(current).toHaveAttribute('aria-selected', 'true')
      if (touch) await opened.tap()
      else await list.press('Home')
      await expect(opened).toHaveAttribute('aria-selected', 'true')
      await expect(current).toHaveAttribute('data-history-id', lastId!)
      await expect(apply).toBeEnabled()
      await expect(heading).toHaveText(first)
      await expect(link).toHaveCount(2)
      const stepLabels = await steps.allTextContents()
      const geometry = await dialog.evaluate((el) => {
        const box = el.getBoundingClientRect()
        return { width: box.width, height: box.height, left: box.left, right: box.right }
      })
      expect(geometry.left).toBeGreaterThanOrEqual(0)
      expect(geometry.right).toBeLessThanOrEqual(viewport.width)
      if (touch) {
        const targets = await dialog.locator('button:visible, [role="option"]').evaluateAll((els) =>
          els.map((el) => {
            const { width, height } = el.getBoundingClientRect()
            return Math.min(width, height)
          }),
        )
        expect(Math.min(...targets)).toBeGreaterThanOrEqual(44)
      }
      if (info.project.name === 'chromium') {
        // Chromium's native tap highlight fades independently of CSS animations.
        if (touch) await page.waitForTimeout(350)
        await page.screenshot({
          path: info.outputPath(`history-${viewport.width}.png`),
          animations: 'disabled',
        })
      }
      await page.keyboard.press('Escape')
      await expectClosed()
      await expect(heading).toHaveText(first)
      await expect(link).toHaveCount(2)

      await openHistory()
      await expect(current).toHaveAttribute('aria-selected', 'true')
      if (touch) await opened.tap()
      else await opened.click()
      await activate(apply)
      await expectClosed()
      await expect(heading).toHaveText(original)
      await expect(link).toHaveCount(1)
      if (touch && !(await history.isVisible())) await more.tap()
      await expect(command('復原')).toBeDisabled()
      await activate(command('重做'))
      await expect(heading).toHaveText(first)
      await expect(link).toHaveCount(1)
      await expect(selectedLink).toHaveCount(0)
      await activate(command('重做'))
      await expect(link).toHaveCount(2)
      await expect(selectedLink).toHaveAttribute('data-sigil-id', duplicateId!)
      const restoredSelectionId = await selectedLink.getAttribute('data-sigil-id')
      await activate(command('復原'))
      await expect(link).toHaveCount(1)
      await expect(selectedLink).toHaveCount(0)

      await rewriteTitle(replacement)
      await openHistory()
      await expect(steps).toHaveCount(3)
      await expect(dialog.locator(`[data-history-id="${lastId}"]`)).toHaveCount(0)
      await expect(current).toContainText(replacement)
      await expect(current).toHaveAttribute('aria-selected', 'true')
      await page.keyboard.press('Escape')
      await expectClosed()
      if (touch && !(await history.isVisible())) await more.tap()
      await expect(command('重做')).toBeDisabled()
      await activate(command('復原'))
      await expect(heading).toHaveText(first)
      await activate(command('重做'))
      await expect(heading).toHaveText(replacement)
      await expect(link).toHaveCount(1)
      expect(errors).toEqual([])
      await info.attach('history-workflow', {
        contentType: 'application/json',
        body: JSON.stringify({
          viewport,
          touch,
          stepLabels,
          duplicateId,
          restoredSelectionId,
          geometry,
          original,
          first,
          replacement,
        }),
      })
    })
  })
}

test('工程示例切換英文後可從 Edit history 查閱文件起點', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/')
  await page.getByRole('button', { name: '中/EN', exact: true }).click()
  const history = page.getByRole('button', { name: 'Edit history', exact: true })
  await history.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Edit history', exact: true })
  const initial = dialog.getByRole('listbox').getByRole('option', { name: /Opened document/ })
  await expect(initial).toHaveAttribute('aria-current', 'step')
  await expect(initial).toHaveAttribute('aria-selected', 'true')
  await expect(dialog.getByText('開啟文件', { exact: true })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(history).toBeFocused()
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 歷程搜尋' : '桌面鍵盤歷程搜尋', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 810 }, hasTouch: touch })

    test('依動作類型篩選長歷程，保留搜尋並逐步預覽樣式', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const steps = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.update('heading', { name: 'Agenda heading' })
        engine.update('heading', {
          style: { 'border-radius': '12px' },
          responsiveStyles: { mobile: { 'font-size': '18px', 'letter-spacing': '2px' } },
        })
        const firstStyle = engine.getHistory().currentId
        for (let index = 1; index <= 48; index++) {
          const content = 'Draft headline ' + String(index).padStart(2, '0')
          engine.batch(() => engine.update('heading', { content }))
        }
        engine.update('heading', {
          style: { 'border-radius': '24px' },
          responsiveStyles: { mobile: { 'font-size': '21px' } },
        })
        const secondStyle = engine.getHistory().currentId
        engine.insert('agenda', { id: 'history-note', type: 'text', content: 'Workshop note' })
        engine.update('history-note', { style: { 'border-radius': '6px' } })
        const sheets = engine.toJSON().stylesheets
        engine.updateStylesheets?.(sheets, [
          ...(sheets ?? []),
          { id: 'layout-ledger', rules: '.ledger-note { display: block; }' },
        ])
        engine.select('heading')
        return {
          firstStyle,
          secondStyle,
          sheetStep: engine.getHistory().currentId,
          live: engine.toJSON(),
          history: engine.getHistory(),
        }
      })
      const use = (control: Locator, key = 'Enter') => (touch ? control.tap() : control.press(key))
      await use(page.getByRole('button', { name: 'Edit history', exact: true }))
      const dialog = page.getByRole('dialog', { name: 'Edit history', exact: true })
      const button = (name: string) => dialog.getByRole('button', { name, exact: true })
      const action = dialog.getByRole('combobox', { name: 'Action type', exact: true })
      const search = dialog.getByRole('searchbox', { name: 'Search history', exact: true })
      const scope = dialog.getByRole('checkbox', {
        name: 'Selected component only · Agenda heading',
      })
      const matches = dialog.getByRole('listbox').getByRole('option')
      const row = (id: number) => dialog.locator(`[data-history-id="${id}"]`)
      await expect(action.locator('option[value=text]')).toHaveText('Edited text · 48')
      await expect(action.locator('option[value=style]')).toHaveText('Changed styles · 4')
      await action.selectOption('style')
      await expect(row(steps.firstStyle)).toContainText(
        'Base styles · border-radius · Unset → 12px',
      )
      await expect(row(steps.firstStyle)).toContainText('more style change')
      await search.fill('mobile letter-spacing 2px')
      await expect(matches).toHaveCount(1)
      await expect(row(steps.firstStyle)).toContainText(
        'Mobile · letter-spacing · No override → 2px',
      )
      await expect(
        row(steps.firstStyle).locator('mark').filter({ hasText: 'letter-spacing' }),
      ).toBeVisible()
      await search.fill('layout-ledger')
      await expect(matches).toHaveCount(1)
      await expect(row(steps.sheetStep)).toContainText('Added stylesheet “layout-ledger”')
      await use(button('Clear search'))
      await action.selectOption('text')
      await expect(matches).toHaveCount(40)
      await expect(matches.first()).toHaveAttribute('aria-setsize', '48')
      await expect(matches.first()).toHaveAttribute('aria-posinset', '9')
      await use(button('Earlier steps'))
      await expect(matches.first()).toContainText('Draft headline 01')

      await search.fill('draft headline 01')
      await expect(action.locator('option[value=text]')).toHaveText('Edited text · 1')
      await action.selectOption('style')
      await expect(action.locator('option:checked')).toHaveText('Changed styles · 0')
      await expect(dialog.getByRole('status')).toContainText('No steps match this action type')
      await expect(matches).toHaveCount(0)
      await expect(button('Preview this step')).toBeHidden()
      await use(button('Clear filters'))
      await expect(action).toBeFocused()
      await expect(search).toHaveValue('draft headline 01')
      await expect(matches).toHaveCount(1)
      await use(button('Clear search'))
      await use(scope, 'Space')
      await expect(action.locator('option[value=style]')).toHaveText('Changed styles · 2')
      await action.selectOption('style')
      await expect(matches).toHaveCount(2)
      await expect(row(steps.secondStyle)).toHaveAttribute('aria-selected', 'true')
      await expect(row(steps.secondStyle)).toContainText(
        'Base styles · border-radius · 12px → 24px',
      )
      await expect(row(steps.secondStyle)).toContainText('Mobile · font-size · 18px → 21px')
      expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      if (touch) expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('history-action-filter.png'),
          animations: 'disabled',
        })
      }
      if (touch) await row(steps.firstStyle).tap()
      else {
        await search.press('ArrowDown')
        await dialog.getByRole('listbox').press('Home')
      }
      const inspect = button('Preview this step')
      await use(inspect)
      const heading = dialog.frameLocator('iframe').locator('[data-sigil-id="heading"]')
      if (touch) {
        await dialog.getByRole('combobox', { name: 'Preview device' }).selectOption('mobile')
        await expect(heading).toHaveCSS('font-size', '18px')
      }
      await expect(heading).toHaveCSS('border-top-left-radius', '12px')
      await expect(dialog.getByText('Result 1 of 2', { exact: true })).toBeVisible()
      await use(button('Preview next step'))
      await expect(heading).toHaveCSS('border-top-left-radius', '24px')
      if (touch) await expect(heading).toHaveCSS('font-size', '21px')
      await expect(button('Preview next step')).toBeDisabled()
      await use(button('Back to history'))
      await expect(inspect).toBeFocused()
      await expect(action).toHaveValue('style')
      await expect(scope).toBeChecked()
      await expect(row(steps.secondStyle)).toHaveAttribute('aria-selected', 'true')
      await use(button('Clear filters'))
      await expect(scope).not.toBeChecked()
      await expect(action).toHaveValue('')
      await use(button('Close'))
      expect(
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          return { live: engine.toJSON(), history: engine.getHistory() }
        }),
      ).toEqual({ live: steps.live, history: steps.history })
      expect(errors).toEqual([])
    })

    test('跨頁搜尋較早的文字，確認後才回到該步驟', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', { name: 'Agenda heading' })
        for (let i = 1; i <= 70; i++) {
          const content =
            i === 7
              ? 'Early registration for morning'
              : i === 12
                ? 'Early registration for evening'
                : 'Draft heading ' + i
          engine.batch(() => engine.update('heading', { content }))
        }
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const heading = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 })
      const trigger = page.getByRole('button', { name: 'Edit history', exact: true })
      await use(trigger)
      const dialog = page.getByRole('dialog', { name: 'Edit history', exact: true })
      const list = dialog.getByRole('listbox')
      const options = list.getByRole('option')
      const search = dialog.getByRole('searchbox', { name: 'Search history', exact: true })
      const restore = dialog.getByRole('button', { name: 'Restore this step', exact: true })
      const earlier = list.getByRole('option', { name: /Early registration for evening/ })
      await expect(list).toBeFocused()
      await expect(options).toHaveCount(40)
      await expect(earlier).toHaveCount(0)
      await search.fill('no matching text')
      await expect(dialog.getByRole('status')).toContainText('No matching steps')
      await expect(list).toBeHidden()
      await expect(restore).toBeHidden()
      await search.fill('edited text agenda heading early registration')
      await expect(dialog.getByRole('status')).toHaveText('2 matching steps')
      await expect(options).toHaveCount(2)
      await expect(earlier).toHaveAttribute('aria-posinset', '2')
      await expect(earlier.locator('mark').filter({ hasText: 'registration' })).toBeVisible()
      if (touch) await earlier.tap()
      else {
        await search.press('ArrowDown')
        await expect(list).toBeFocused()
        await list.press('ArrowDown')
      }
      await expect(earlier).toHaveAttribute('aria-selected', 'true')
      await expect(heading).toHaveText('Draft heading 70')
      if (touch) {
        await search.fill('early registration')
        await expect(earlier).toHaveAttribute('aria-selected', 'true')
        await expect(search).toHaveCSS('min-height', '44px')
        const clear = dialog.getByRole('button', { name: 'Clear search', exact: true })
        await expect(clear).toHaveCSS('min-height', '44px')
        expect((await search.boundingBox())!.width).toBeGreaterThanOrEqual(200)
        await expect(restore).toBeInViewport({ ratio: 1 })
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'history-search-320' : 'history-search-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await use(restore)
      await expect(dialog).toBeHidden()
      await expect(trigger).toBeFocused()
      await expect(heading).toHaveText('Early registration for evening')
      expect(errors).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 歷程預覽' : '桌面歷程預覽', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 810 }, hasTouch: touch })

    test('可在歷程預覽切換相符步驟，保留裝置與目前草稿', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const live = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.update('heading', { content: 'Trial copy alpha' })
        engine.insert('agenda', { id: 'event-note', type: 'text', content: 'Event note' })
        engine.update('heading', { content: 'Trial copy beta' })
        engine.checkpointHistory()
        engine.update('heading', { content: 'Current workshop agenda' })
        return { doc: engine.toJSON(), history: engine.getHistory() }
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(page.getByRole('button', { name: 'Edit history', exact: true }))
      const dialog = page.getByRole('dialog', { name: 'Edit history', exact: true })
      const search = dialog.getByRole('searchbox', { name: 'Search history' })
      await search.fill('Trial copy')
      const matches = dialog.getByRole('listbox').getByRole('option')
      await expect(matches).toHaveCount(2)
      const earlier = dialog.getByRole('listbox').getByRole('option', { name: /Trial copy alpha/ })
      const later = dialog.getByRole('listbox').getByRole('option', { name: /Trial copy beta/ })
      if (touch) await earlier.tap()
      else await search.press('ArrowDown')
      const openPreview = dialog.getByRole('button', { name: 'Preview this step', exact: true })
      await use(openPreview)
      const preview = dialog.frameLocator('iframe[title="Page layout preview"]')
      const marker = preview.locator('[data-sigil-preview-current]')
      const previousStep = dialog.getByRole('button', {
        name: 'Preview previous step',
        exact: true,
      })
      const nextStep = dialog.getByRole('button', { name: 'Preview next step', exact: true })
      const devices = dialog.getByRole('combobox', { name: 'Preview device' })
      await devices.selectOption('mobile')
      await expect(marker).toHaveText('Trial copy alpha')
      await expect(dialog.getByText('Result 1 of 2', { exact: true })).toBeVisible()
      await expect(previousStep).toBeDisabled()
      await expect(nextStep).toBeInViewport({ ratio: 1 })
      await use(nextStep)
      await expect(marker).toHaveText('Trial copy beta')
      await expect(marker).toHaveCSS('font-size', '16px')
      await expect(devices).toHaveValue('mobile')
      await expect(dialog.getByText('Result 2 of 2', { exact: true })).toBeVisible()
      await expect(nextStep).toBeDisabled()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('history-preview-steps-320.png'),
          animations: 'disabled',
        })
      await use(previousStep)
      await expect(marker).toHaveText('Trial copy alpha')
      await use(nextStep)
      await expect(marker).toHaveText('Trial copy beta')
      await expect(
        page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 }),
      ).toHaveText('Current workshop agenda')
      if (touch) await dialog.getByRole('button', { name: 'Back to history', exact: true }).tap()
      else await page.keyboard.press('Escape')
      await expect(search).toHaveValue('Trial copy')
      await expect(later).toHaveAttribute('aria-selected', 'true')
      await expect(openPreview).toBeFocused()
      expect(
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          return { doc: engine.toJSON(), history: engine.getHistory() }
        }),
      ).toEqual(live)
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('在歷程預覽定位同一步的變更元件和已移除元件的原容器', async ({ page }) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const state = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          return { doc: engine.toJSON(), history: engine.getHistory() }
        })
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.insert('agenda', {
          id: 'history-spacer',
          type: 'section',
          style: { 'min-height': '1500px' },
        })
        engine.insert('agenda', {
          id: 'closing-details',
          name: 'Closing details',
          type: 'section',
          tagName: 'details',
          children: [
            { id: 'closing-summary', type: 'text', tagName: 'summary', content: 'Closing notes' },
            {
              id: 'closing-note',
              type: 'text',
              tagName: 'p',
              content: 'Workshop closes at 6',
              hiddenOn: ['mobile'],
            },
          ],
        })
        engine.insert('agenda', {
          id: 'arrival-section',
          name: 'Arrival details',
          type: 'section',
          style: { 'min-height': '48px' },
          children: [{ id: 'old-arrival', type: 'text', content: 'Old arrival instructions' }],
        })
        engine.batch(() => {
          engine.update('heading', { content: 'Earlier workshop agenda' })
          engine.update('closing-note', { content: 'Workshop closes at 7' })
          engine.remove('old-arrival')
        })
        engine.update('heading', { content: 'Current workshop agenda' })
      })
      const live = await state()
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(page.getByRole('button', { name: 'Edit history', exact: true }))
      const dialog = page.getByRole('dialog', { name: 'Edit history', exact: true })
      const row = dialog.getByRole('listbox').getByRole('option', { name: /Multiple changes/ })
      await (touch ? row.tap() : row.click())
      await use(dialog.getByRole('button', { name: 'Preview this step' }))
      const preview = dialog.frameLocator('iframe[title="Page layout preview"]')
      const marker = preview.locator('[data-sigil-preview-current]')
      await expect(marker).toHaveText('Earlier workshop agenda')
      await expect(marker).toBeInViewport()

      const jump = dialog.getByRole('button', { name: 'Jump to changed component' })
      const search = dialog.getByRole('searchbox', { name: 'Search changed components' })
      async function find(query: string, result: RegExp) {
        await use(jump)
        await expect(search).toBeFocused()
        await search.fill(query)
        const match = dialog.getByRole('search').getByRole('button', { name: result })
        await expect(match).toBeVisible()
        if (touch) await match.tap()
        else await search.press('Enter')
        await expect(search).toBeHidden()
        await expect(jump).toBeFocused()
      }
      await find('closing-note', /Closing details.*Workshop closes at 7/)
      await expect(preview.locator('details')).toHaveJSProperty('open', true)
      await expect(marker).toHaveText('Workshop closes at 7')
      await expect(marker).toBeInViewport()
      await expect
        .poll(() => marker.evaluate((el) => el.ownerDocument.scrollingElement?.scrollTop))
        .toBeGreaterThan(300)

      const devices = dialog.getByRole('combobox', { name: 'Preview device' })
      const hidden = dialog.getByText(
        'This location is unavailable in the preview for this device.',
      )
      await devices.selectOption('mobile')
      await expect(marker).toHaveCount(0)
      await expect(hidden).toBeVisible()
      await devices.selectOption('tablet')
      await expect(marker).toHaveText('Workshop closes at 7')
      await expect(marker).toBeInViewport()
      await expect(hidden).toBeHidden()

      await find('old arrival', /Arrival details.*Old arrival instructions.*removed/)
      await expect(marker).toHaveAttribute('data-sigil-id', 'arrival-section')
      await expect(marker).toBeInViewport()
      await expect(preview.getByText('Old arrival instructions')).toHaveCount(0)
      if (touch) await dialog.getByRole('button', { name: 'Back to history' }).tap()
      else await page.keyboard.press('Escape')
      await expect(row).toHaveAttribute('aria-selected', 'true')
      expect(await state()).toEqual(live)
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('先看歷史版面和裝置樣式，再還原該步驟', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&responsive-source')
      const snapshots = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.updatePageMetadata!(engine.toJSON().meta, { language: 'ja' })
        engine.insert('agenda', { id: 'archive-note', type: 'text', content: 'Archived note' })
        engine.update('heading', { content: 'Earlier agenda' })
        const earlier = engine.toJSON()
        engine.remove('archive-note')
        engine.update('heading', { content: 'Current agenda' })
        engine.updatePageMetadata!(engine.toJSON().meta, { language: 'en' })
        return { earlier, current: engine.toJSON(), history: engine.getHistory() }
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const heading = canvas.getByRole('heading', { level: 1 })
      const trigger = page.getByRole('button', { name: 'Edit history', exact: true })
      await use(trigger)
      const dialog = page.getByRole('dialog', { name: 'Edit history', exact: true })
      const search = dialog.getByRole('searchbox', { name: 'Search history' })
      const row = dialog.getByRole('listbox').getByRole('option', { name: /Earlier agenda/ })
      const openPreview = dialog.getByRole('button', { name: 'Preview this step' })
      await search.fill('Earlier agenda')
      if (touch) await row.tap()
      else await search.press('ArrowDown')
      await expect(row).toHaveAttribute('aria-selected', 'true')
      await use(dialog.getByRole('button', { name: 'Name this step', exact: true }))
      const marker = dialog.getByRole('textbox', { name: 'Step name', exact: true })
      await expect(marker).toBeFocused()
      await marker.fill('Before spring redesign')
      await use(dialog.getByRole('button', { name: 'Save name', exact: true }))
      await expect(row).toContainText('Before spring redesign')
      await search.fill('Before spring redesign')
      await expect(dialog.getByRole('listbox').getByRole('option')).toHaveCount(1)
      await expect(row).toHaveAttribute('aria-selected', 'true')
      const download = dialog.getByRole('button', { name: 'Download JSON', exact: true })
      async function expectDownload() {
        const pending = page.waitForEvent('download')
        await use(download)
        const result = await pending
        expect(result.suggestedFilename()).toMatch(
          /^sigil-history-\d+-Before spring redesign\.json$/,
        )
        const saved = JSON.parse(await readFile(await result.path(), 'utf-8'))
        expect(saved).toEqual(snapshots.earlier)
        expect(
          await page.evaluate(() => {
            const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> })
              .__sigil
            return { doc: engine.toJSON(), history: engine.getHistory() }
          }),
        ).toEqual({ doc: snapshots.current, history: snapshots.history })
        await expect(dialog).toBeVisible()
      }
      await expectDownload()
      await use(openPreview)
      const frame = dialog.locator('iframe[title="Page layout preview"]')
      const preview = frame.contentFrame()
      const previewHeading = preview.getByRole('heading', { name: 'Earlier agenda' })
      await expect(frame).toHaveAttribute('sandbox', 'allow-same-origin')
      await expect(previewHeading).toBeVisible()
      await expect(preview.getByText('Archived note')).toBeVisible()
      await expect(preview.locator('html')).toHaveAttribute('lang', 'ja')
      await expect(heading).toHaveText('Current agenda')
      await expect(canvas.getByText('Archived note')).toHaveCount(0)
      const devices = dialog.getByRole('combobox', { name: 'Preview device' })
      await devices.selectOption('mobile')
      await expect(previewHeading).toHaveCSS('font-size', '16px')
      await expect(previewHeading).toHaveCSS('letter-spacing', '2px')
      const cover = preview.getByRole('img', { name: 'Workshop artwork', exact: true })
      await expect
        .poll(() =>
          cover.evaluate(
            (image: HTMLImageElement) =>
              image.complete &&
              image.naturalWidth > 0 &&
              new URL(image.currentSrc).pathname.endsWith('/placeholder.svg'),
          ),
        )
        .toBe(true)
      await expect(heading).toHaveCSS('font-size', '32px')
      await expectDownload()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'history-preview-320' : 'history-preview-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })

      if (touch) await dialog.getByRole('button', { name: 'Back to history' }).tap()
      else await page.keyboard.press('Escape')
      await expect(frame).toHaveCount(0)
      await expect(search).toHaveValue('Before spring redesign')
      await expect(row).toHaveAttribute('aria-selected', 'true')
      await expect(openPreview).toBeFocused()
      await use(openPreview)
      await expect(previewHeading).toBeVisible()
      await use(dialog.getByRole('button', { name: 'Restore this step' }))
      await expect(dialog).toBeHidden()
      await expect(heading).toHaveText('Earlier agenda')
      await expect(canvas.getByText('Archived note')).toBeVisible()
      await expect(canvas.locator('html')).toHaveAttribute('lang', 'ja')
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })
  })
}
