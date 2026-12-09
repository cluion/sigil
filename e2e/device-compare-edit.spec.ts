import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { ComponentNode, HistoryEngine, SigilDoc } from '@cluion/sigil-core'
import { findNode } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'
import { readTablePaste } from '../packages/ui/src/data-table-dialog-paste'

// Inspect the two scriptless frames from their host; Playwright's DOM snapshotter injects scripts.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const button = (page: Page | Locator, name: string) =>
  page.getByRole('button', { name, exact: true })
const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const compare = (page: Page) => page.getByRole('dialog', { name: /^(比較裝置|Compare devices)$/ })
const pane = (dialog: Locator, index: number) => dialog.locator('iframe').nth(index)

async function inspectPoint(frame: Locator, selector: string) {
  return frame.evaluate((el: HTMLIFrameElement, s) => {
    const node = el.contentDocument!.querySelector(s)!
    const outer = el.getBoundingClientRect()
    const view = el.closest('.sigil-device-compare-viewport')!
    const clip = view.getBoundingClientRect()
    const scale = outer.width / el.offsetWidth
    // A wrapped inline component has several separate text boxes.
    let hit: { x: number; y: number } | undefined
    for (const rect of node.getClientRects()) {
      const left = Math.max(outer.left + rect.left * scale, clip.left, 0)
      const right = Math.min(outer.left + rect.right * scale, clip.right, window.innerWidth)
      const top = Math.max(outer.top + rect.top * scale, clip.top, 0)
      const bottom = Math.min(outer.top + rect.bottom * scale, clip.bottom, window.innerHeight)
      if (right <= left || bottom <= top) continue
      const x = (left + right) / 2,
        y = (top + bottom) / 2
      const inner = el.contentDocument!.elementFromPoint(
        (x - outer.x) / scale,
        (y - outer.y) / scale,
      )
      const inert = el.contentWindow!.getComputedStyle(node).pointerEvents === 'none'
      if (
        (node.contains(inner) || inert) &&
        view.contains(el.ownerDocument.elementFromPoint(x, y))
      ) {
        hit = { x, y }
        break
      }
    }
    return {
      x: hit?.x ?? 0,
      y: hit?.y ?? 0,
      visible: !!hit,
      id: node.getAttribute('data-sigil-id'),
      text: node.textContent,
      innerWidth: el.contentWindow!.innerWidth,
      position: el.contentWindow!.scrollY,
    }
  }, selector)
}

async function point(frame: Locator, selector: string) {
  await expect.poll(async () => (await inspectPoint(frame, selector)).visible).toBe(true)
  return inspectPoint(frame, selector)
}

function candidate(frame: Locator) {
  return frame.evaluate((el: HTMLIFrameElement) =>
    el
      .contentDocument!.querySelector('[data-sigil-preview-candidate]')
      ?.getAttribute('data-sigil-id'),
  )
}

async function capture(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('device-compare-edit-' + name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

async function downloadLayoutReport(
  page: Page,
  report: Locator,
  check:
    'overflow' | 'clipping' | 'touch' | 'overlap' | 'crop' | 'wrap' | 'font-size' | 'line-height',
  activate: (control: Locator) => Promise<void>,
  info: TestInfo,
  suffix = '',
) {
  const pending = page.waitForEvent('download')
  await activate(button(report, 'Download layout check report'))
  const download = await pending
  expect(download.suggestedFilename()).toBe('sigil-layout-' + check + '.tsv')
  const path = info.outputPath('layout-' + check + suffix + '.tsv')
  await download.saveAs(path)
  const contents = await readFile(path, 'utf8')
  expect(contents.charCodeAt(0)).toBe(0xfeff)
  const table = readTablePaste(contents)
  expect(table.ok).toBe(true)
  if (!table.ok) throw new Error('Could not read exported layout report')
  if (info.project.name === 'chromium')
    await info.attach('layout-' + check + suffix, {
      contentType: 'text/tab-separated-values',
      path,
    })
  return table.rows.map((row) =>
    Object.fromEntries(table.headers.map((column, index) => [column, row[index] ?? ''])),
  )
}

async function setPreviewWidth(
  page: Page,
  side: 'First' | 'Second',
  width: number,
  activate: (control: Locator) => Promise<void>,
) {
  const label = side + ' preview size'
  await activate(compare(page).getByRole('button', { name: new RegExp('^' + label) }))
  const widthDialog = page.getByRole('dialog', { name: label, exact: true })
  const field = widthDialog.getByRole('spinbutton', { name: 'Width (px)' })
  await field.fill(String(width))
  await field.press('Enter')
  await expect(widthDialog).toBeHidden()
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 元件搜尋' : '鍵盤元件搜尋', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 740 : 860 },
      hasTouch: touch,
    })

    test('從定位結果直接編輯指定寬度，返回後接續同一元件', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'workshop-card',
              type: 'text',
              tagName: 'h2',
              name: 'Review card A',
              content: 'Workshop card',
              style: { 'font-size': '28px' },
              responsiveStyles: { mobile: { 'font-size': '20px' } },
            },
            {
              id: 'desktop-card',
              type: 'text',
              name: 'Review card E',
              content: 'Desktop card',
              responsiveStyles: { mobile: { display: 'none' } },
            },
            { id: 'removed-card', type: 'text', name: 'Review card B', content: 'Removed card' },
            { id: 'locked-card', type: 'text', name: 'Review card C', content: 'Locked card' },
            { id: 'hidden-card', type: 'text', name: 'Review card D', content: 'Hidden card' },
          ],
        })
      })
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'Second', 412, activate)
      const pick = button(dialog, 'Select component to edit')
      const find = button(dialog, 'Find a component')
      const viewControls = button(dialog, 'Preview controls')
      await expect(find).toBeHidden()
      await expect(viewControls).toBeHidden()
      await activate(pick)
      if (touch) {
        const checks = button(dialog, 'Check layout')
        const fit = button(dialog, 'Fit to panel')
        const actual = button(dialog, 'Actual size')
        await expect(viewControls).toHaveAttribute('aria-expanded', 'false')
        await expect(fit).toBeHidden()
        const topRow = await Promise.all(
          [checks, pick, find, viewControls].map(async (control) => {
            await expect(control).toBeInViewport({ ratio: 1 })
            return (await control.boundingBox())!
          }),
        )
        expect(topRow.every((bounds) => bounds.y === topRow[0]!.y && bounds.height >= 44)).toBe(
          true,
        )
        await activate(viewControls)
        await expect(viewControls).toHaveAttribute('aria-expanded', 'true')
        await viewControls.press('Tab')
        await expect(fit).toBeFocused()
        await activate(actual)
        await expect(actual).toHaveAttribute('aria-pressed', 'true')
        await actual.press('Escape')
        await expect(viewControls).toBeFocused()
        await expect(pick).toHaveAttribute('aria-pressed', 'true')
        await expect(actual).toBeHidden()
        await activate(viewControls)
        await expect(actual).toHaveAttribute('aria-pressed', 'true')
        await activate(fit)
        await activate(viewControls)
      } else {
        await expect(viewControls).toBeHidden()
        await expect(button(dialog, 'Fit to panel')).toBeVisible()
      }
      const finder = page.getByRole('dialog', { name: 'Find a component to edit' })
      const query = finder.getByRole('combobox')
      const results = dialog.getByRole('group', { name: 'Located search result' })
      const editDesktop = button(results, 'Edit styles · Desktop · 1024 px')
      const editMobile = button(results, 'Edit styles · Mobile · 412 px')
      async function locate(search: string, candidate: string) {
        await activate(find)
        await query.fill(search)
        const match = finder.getByRole('option', { name: candidate, exact: true })
        await expect(match).toBeVisible()
        await activate(button(finder, 'Locate in preview'))
        await activate(touch ? match : query)
        await expect(results).toBeVisible()
      }
      await locate('Desktop card', 'Review card E · Desktop · 1024 px')
      await expect(editDesktop).toBeVisible()
      await expect(editMobile).toHaveCount(0)
      await locate('1024px Review card', 'Review card A · Desktop · 1024 px')
      const progress = results.getByRole('status')
      const previous = button(results, 'Previous component result')
      const next = button(results, 'Next component result')
      await expect(progress).toHaveText('1 / 5')
      await expect(editDesktop).toBeVisible()
      await expect(editMobile).toBeVisible()
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('edit-from-comparison.png'),
          animations: 'disabled',
        })
      await activate(editMobile)
      await expect(dialog).toBeHidden()
      const selected = canvas(page).locator('[data-sigil-id="workshop-card"]')
      const width = () =>
        page
          .locator('.sigil-canvas-iframe')
          .evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth)
      await expect(selected).toHaveAttribute('data-sigil-selected', '1')
      await expect.poll(width).toBe(412)
      await expect(page.locator('[data-style-device="mobile"]')).toBeVisible()
      const font = page.locator('[data-style-property="font-size"]:visible')
      await expect(font).toHaveValue('20px')
      await font.fill('24px')
      await font.press('Enter')
      await expect(selected).toHaveCSS('font-size', '24px')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.batch(() => {
          engine.remove('removed-card')
          engine.update('locked-card', { locked: true })
          engine.update('hidden-card', { hiddenOn: ['desktop'] })
        })
      })
      await activate(button(page, 'Return to device comparison'))
      await expect(pick).toHaveAttribute('aria-pressed', 'true')
      await expect(editMobile).toBeFocused()
      await expect.poll(() => candidate(pane(dialog, 1))).toBe('workshop-card')
      await expect(progress).toHaveText('1 / 2')
      await expect(previous).toBeDisabled()
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('resumed-comparison-search.png'),
          animations: 'disabled',
        })
      }
      await activate(next)
      await expect(progress).toHaveText('2 / 2')
      await expect(pane(dialog, 0)).toBeVisible()
      await expect.poll(() => candidate(pane(dialog, 0))).toBe('desktop-card')
      await expect(next).toBeDisabled()
      await expect(editMobile).toHaveCount(0)
      await activate(previous)
      await expect(progress).toHaveText('1 / 2')
      await expect.poll(() => candidate(pane(dialog, 0))).toBe('workshop-card')
      await activate(button(dialog, 'Close'))
      await activate(button(page, 'Return to device comparison'))
      await expect(progress).toHaveText('1 / 2')
      await expect.poll(() => candidate(pane(dialog, 0))).toBe('workshop-card')
      const frameFontSize = (side: number) =>
        pane(dialog, side).evaluate((frame: HTMLIFrameElement) => {
          const heading = frame.contentDocument!.querySelector('[data-sigil-id="workshop-card"]')!
          return frame.contentWindow!.getComputedStyle(heading).fontSize
        })
      expect(await frameFontSize(0)).toBe('28px')
      expect(await frameFontSize(1)).toBe('24px')
      await activate(find)
      await expect(query).toHaveValue('1024px Review card')
      await activate(button(finder, 'Close'))
      await activate(editDesktop)
      await expect(dialog).toBeHidden()
      await expect(selected).toHaveAttribute('data-sigil-selected', '1')
      await expect.poll(width).toBe(1024)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.remove('workshop-card')
      })
      await activate(button(page, 'Return to device comparison'))
      await expect.poll(() => candidate(pane(dialog, 0))).toBe('desktop-card')
      await expect(previous).toHaveCount(0)
      await expect(next).toHaveCount(0)
      expect(errors).toEqual([])
    })

    test('元件搜尋可篩選只在單欄顯示的結果，並從編輯回到原搜尋', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'shared',
              type: 'button',
              name: 'Register shared',
              content: 'Shared registration',
            },
            {
              id: 'desktop-entry',
              type: 'button',
              name: 'Register desktop',
              content: 'Desktop registration',
              responsiveStyles: { mobile: { display: 'none' } },
            },
            {
              id: 'mobile-section',
              type: 'section',
              name: 'Session details',
              tagName: 'details',
              hiddenOn: ['desktop'],
              children: [
                {
                  id: 'session-summary',
                  type: 'text',
                  tagName: 'summary',
                  content: 'Session details',
                },
                {
                  id: 'mobile-entry',
                  type: 'button',
                  name: 'Register mobile',
                  content: 'Mobile registration',
                },
              ],
            },
            { id: 'locked-registration', type: 'button', name: 'Register locked', locked: true },
            {
              id: 'width-tip',
              type: 'text',
              content: 'Preview width tip',
              className: 'preview-width-tip',
              responsiveStyles: { mobile: { display: 'none' } },
            },
          ],
        })
        const source =
          document.querySelector<HTMLIFrameElement>('.sigil-canvas-iframe')!.contentDocument!
        const responsiveRule = source.createElement('style')
        responsiveRule.textContent =
          '@media (max-width: 480px) { .preview-width-tip { display: block !important; visibility: hidden; } }'
        source.head.append(responsiveRule)
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      const pick = button(dialog, 'Select component to edit')
      const searchButton = button(dialog, 'Find a component')
      const finder = page.getByRole('dialog', { name: 'Find a component to edit' })
      const search = finder.getByRole('combobox')
      const filter = finder.getByRole('checkbox', { name: 'Only components shown in one preview' })
      const results = finder.getByRole('option')
      const shared = finder.getByRole('option', { name: /^Register shared/ })
      const desktop = finder.getByRole('option', { name: /^Register desktop/ })
      const mobile = finder.getByRole('option', { name: /^Register mobile/ })
      const located = dialog.getByRole('group', { name: 'Located search result' })
      const visibilityReason = located.locator('.sigil-compare-component-visibility')
      async function openFinder() {
        if ((await pick.getAttribute('aria-pressed')) !== 'true') await activate(pick)
        await activate(searchButton)
        await expect(search).toBeFocused()
      }
      async function closeFinder() {
        if (touch) await activate(button(finder, 'Close'))
        else await search.press('Escape')
        await expect(searchButton).toBeFocused()
      }
      await openFinder()
      await search.fill('Register')
      await expect(results).toHaveCount(4)
      if (touch) {
        const label = finder.locator('label', { hasText: 'Only components shown in one preview' })
        expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        await label.tap()
      } else await filter.press('Space')
      await expect(filter).toBeChecked()
      if (!touch) await expect(filter).toBeFocused()
      await expect(search).toHaveValue('Register')
      await expect(results).toHaveCount(2)
      await expect(desktop).toBeVisible()
      await expect(mobile).toBeVisible()
      await expect(shared).toHaveCount(0)
      await capture(
        page,
        info,
        touch ? 'single-preview-filter-320' : 'single-preview-filter-desktop',
      )
      await search.fill('375px Register shared')
      await expect(finder.getByRole('status')).toHaveText(
        'No matching components shown in only one preview',
      )
      await search.fill('Preview width tip')
      await expect(results).toHaveCount(1)
      await activate(button(finder, 'Locate in preview'))
      await activate(touch ? results : search)
      await expect(visibilityReason).toHaveText(
        'Mobile · 375 px: This component is not shown here.',
      )
      await expect(visibilityReason.getByRole('button')).toHaveCount(0)
      await openFinder()
      await search.fill('Register')
      await closeFinder()

      await activate(pick)
      await activate(button(dialog, 'Focus second preview'))
      await openFinder()
      await expect(filter).toHaveCount(0)
      await expect(shared).toHaveCount(1)
      await expect(mobile).toHaveCount(1)
      await closeFinder()
      await activate(pick)
      await activate(button(dialog, 'Show both previews'))
      await openFinder()
      await expect(filter).toBeChecked()
      await search.fill('375px Register')
      await expect(results).toHaveCount(1)
      await expect(mobile).toHaveAccessibleName('Register mobile · Mobile · 375 px')
      await activate(touch ? mobile : search)
      await expect(dialog).toBeHidden()
      await expect(canvas(page).locator('[data-sigil-id="mobile-entry"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )

      await activate(button(page, 'Return to device comparison'))
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await openFinder()
      await expect(filter).toBeChecked()
      await expect(search).toHaveValue('375px Register')
      await expect(results).toHaveCount(1)
      await activate(button(finder, 'Locate in preview'))
      await activate(touch ? mobile : search)
      await expect.poll(() => candidate(pane(dialog, 1))).toBe('mobile-entry')
      const editSource = button(located, 'Edit Desktop visibility for Session details')
      await expect(editSource).toHaveAccessibleDescription(
        'Desktop · 1024 px: Session details is hidden on Desktop.',
      )
      await capture(page, info, touch ? 'visibility-source-320' : 'visibility-source-desktop')
      await activate(editSource)
      const desktopVisible = page
        .getByRole('group', { name: 'Device visibility', exact: true })
        .getByRole('checkbox', { name: 'Desktop', exact: true })
      await expect(desktopVisible).toBeFocused()
      await expect(desktopVisible).not.toBeChecked()
      if (touch) await desktopVisible.tap()
      else await desktopVisible.press('Space')
      await expect(desktopVisible).toBeChecked()
      await activate(button(page, 'Return to device comparison'))
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await expect
        .poll(() =>
          pane(dialog, 0).evaluate((frame: HTMLIFrameElement) => {
            const details = frame.contentDocument!.querySelector<HTMLDetailsElement>(
              '[data-sigil-id="mobile-section"]',
            )
            return (
              !!details?.open &&
              !!details.querySelector('[data-sigil-id="mobile-entry"]')?.getBoundingClientRect()
                .height
            )
          }),
        )
        .toBe(true)
      await openFinder()
      await expect(filter).toBeChecked()
      await expect(search).toHaveValue('375px Register')
      await expect(results).toHaveCount(0)
      await search.fill('Register')
      await expect(results).toHaveCount(1)
      await activate(button(finder, 'Locate in preview'))
      await activate(touch ? desktop : search)
      const editDisplay = button(located, 'Edit display for Register desktop on Mobile')
      await expect(editDisplay).toHaveAccessibleDescription(
        'Mobile · 375 px: Register desktop is hidden by its display style.',
      )
      await activate(editDisplay)
      const display = page.getByLabel('Display', { exact: true })
      await expect(display).toBeFocused()
      await expect(display).toHaveValue('none')
      await display.selectOption('block')
      await activate(button(page, 'Return to device comparison'))
      await expect
        .poll(() =>
          pane(dialog, 1).evaluate((frame: HTMLIFrameElement) => {
            const entry = frame.contentDocument!.querySelector('[data-sigil-id="desktop-entry"]')
            return !!entry?.getBoundingClientRect().height
          }),
        )
        .toBe(true)
      expect(errors).toEqual([])
    })

    test('搜尋到正確裝置的同名按鈕，定位收合區塊後再編輯', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            { id: 'search-title', type: 'text', tagName: 'h1', content: 'Class registration' },
            {
              id: 'morning-timetable',
              type: 'section',
              name: 'Morning timetable',
              children: [
                {
                  id: 'morning-book',
                  type: 'button',
                  name: 'Register',
                  content: 'Morning registration',
                },
                {
                  id: 'locked-book',
                  type: 'button',
                  locked: true,
                  name: 'Locked register',
                  content: 'Locked',
                },
                {
                  id: 'css-hidden-book',
                  type: 'button',
                  name: 'Invisible register',
                  content: 'Invisible',
                  style: { display: 'none' },
                },
              ],
            },
            { id: 'book-spacer', type: 'section', style: { 'min-height': '1320px' } },
            {
              id: 'evening-timetable',
              type: 'section',
              tagName: 'details',
              name: 'Evening timetable',
              children: [
                {
                  id: 'evening-summary',
                  type: 'text',
                  tagName: 'summary',
                  content: 'Evening registration',
                },
                {
                  id: 'evening-book',
                  type: 'button',
                  name: 'Register',
                  hiddenOn: ['desktop'],
                  content: 'Reserve an evening place',
                },
              ],
            },
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      const swap = button(dialog, 'Swap previews')
      await expect(swap).toBeEnabled()
      if (touch) await activate(button(dialog, 'Focus second preview'))
      const selectComponent = button(dialog, 'Select component to edit')
      const finderButton = button(dialog, 'Find a component')
      const desktop = pane(dialog, 0)
      const mobile = pane(dialog, 1)
      const position = (preview: Locator) =>
        preview.evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.scrollY)
      async function beginReading(side: 'First' | 'Second', preview: Locator, steps: number) {
        const region = dialog.getByRole('region', { name: new RegExp('^' + side + ' preview') })
        for (let step = 0; step < steps; step++) await region.press('ArrowDown')
        await expect.poll(() => position(preview)).toBeGreaterThan(steps * 35)
        return position(preview)
      }
      async function expectReadingPosition(preview: Locator, origin: number) {
        await expect
          .poll(async () => Math.abs((await position(preview)) - origin))
          .toBeLessThanOrEqual(2)
      }
      const eveningIsOpen = () =>
        mobile.evaluate((frame: HTMLIFrameElement) =>
          frame
            .contentDocument!.querySelector('[data-sigil-id="evening-timetable"]')!
            .hasAttribute('open'),
        )
      const desktopOrigin = touch ? undefined : await beginReading('First', desktop, 5)
      const mobileOrigin = await beginReading('Second', mobile, 3)
      await activate(selectComponent)
      const finder = page.getByRole('dialog', { name: 'Find a component to edit' })
      const input = finder.getByRole('combobox')
      await activate(finderButton)
      await expect(input).toBeFocused()
      await input.fill('Register')
      const results = finder.getByRole('option')
      await expect(results).toHaveCount(touch ? 2 : 3)
      await expect(
        finder.getByRole('option', { name: /Locked register|Invisible register/ }),
      ).toHaveCount(0)
      const evening = finder
        .getByRole('option', { name: 'Register · Mobile · 375 px', exact: true })
        .filter({ hasText: 'Evening timetable' })
      await expect(evening).toBeVisible()
      await expect(evening).toHaveAttribute('aria-description', /Evening timetable/)
      if (!touch) {
        await input.press('Escape')
        await expect(finder).toBeHidden()
        await expect(finderButton).toBeFocused()
        await expect(selectComponent).toHaveAttribute('aria-pressed', 'true')
        await activate(finderButton)
      }
      const locate = button(finder, 'Locate in preview')
      await activate(locate)
      if (!touch) {
        await input.press('ArrowDown')
        await input.press('ArrowDown')
        await expect(evening).toHaveAttribute('aria-selected', 'true')
      }
      await activate(touch ? evening : input)
      await expect.poll(() => candidate(mobile)).toBe('evening-book')
      await expect.poll(eveningIsOpen).toBe(true)
      const navigation = dialog.getByRole('group', { name: 'Located search result' })
      const total = touch ? 2 : 3
      const count = navigation.getByRole('status')
      const previous = button(navigation, 'Previous component result')
      const next = button(navigation, 'Next component result')
      const back = button(navigation, 'Back to reading position')
      await expect(count).toHaveText(`${total} / ${total}`)
      await expect(next).toBeDisabled()
      if (touch) expect((await previous.boundingBox())!.y).toBe((await back.boundingBox())!.y)
      await activate(previous)
      await expect.poll(() => candidate(mobile)).toBe('morning-book')
      await expect(count).toHaveText(`${total - 1} / ${total}`)
      if (!touch) {
        await activate(previous)
        await expect.poll(() => candidate(desktop)).toBe('morning-book')
        await expect.poll(() => candidate(mobile)).toBeUndefined()
        await expect(previous).toBeDisabled()
        await activate(next)
        await expect.poll(() => candidate(mobile)).toBe('morning-book')
      }
      await activate(next)
      await expect.poll(() => candidate(mobile)).toBe('evening-book')
      await capture(page, info, touch ? 'browse-results-320' : 'browse-results-desktop')
      await activate(back)
      await expect(navigation).toBeHidden()
      await expect(selectComponent).toHaveAttribute('aria-pressed', 'false')
      await expectReadingPosition(mobile, mobileOrigin)
      if (desktopOrigin !== undefined) await expectReadingPosition(desktop, desktopOrigin)
      await expect.poll(eveningIsOpen).toBe(false)
      await activate(selectComponent)
      await activate(finderButton)
      await expect(input).toHaveValue('Register')

      await input.fill('mobile evening timetable register')
      await expect(results).toHaveCount(1)
      await expect(evening).toBeVisible()
      if (touch) expect((await evening.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await capture(page, info, touch ? 'find-component-320' : 'find-component-desktop')
      const edit = button(finder, 'Edit')
      await expect(edit).toHaveAttribute('aria-pressed', 'true')
      await activate(locate)
      await expect(locate).toHaveAttribute('aria-pressed', 'true')
      expect((await edit.boundingBox())!.y).toBe((await locate.boundingBox())!.y)
      await capture(page, info, touch ? 'locate-action-320' : 'locate-action-desktop')
      await activate(touch ? evening : input)
      await expect(finder).toBeHidden()
      await expect(dialog).toBeVisible()
      await expect.poll(() => candidate(mobile)).toBe('evening-book')
      const preview = dialog.getByRole('region').last()
      await expect(preview).toBeFocused()
      const located = await point(mobile, '[data-sigil-id="evening-book"]')
      const badge = (await dialog.locator('.sigil-compare-candidate-label').boundingBox())!
      expect(located.y < badge.y || located.y > badge.y + badge.height).toBe(true)
      await capture(page, info, touch ? 'locate-component-320' : 'locate-component-desktop')
      if (touch) await page.touchscreen.tap(located.x, located.y)
      else await preview.press('Enter')
      await expect(dialog).toBeHidden()
      const selected = canvas(page).locator('[data-sigil-id="evening-book"]')
      await expect(selected).toHaveAttribute('data-sigil-selected', '1')
      await expect(canvas(page).locator('[data-sigil-id="evening-timetable"]')).toHaveAttribute(
        'open',
        '',
      )
      expect(
        await page
          .locator('.sigil-canvas-iframe')
          .evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth),
      ).toBe(375)
      const returnButton = button(page, 'Return to device comparison')
      await expect(returnButton).toBeVisible()
      await activate(returnButton)
      await expect(dialog).toBeVisible()
      await expect
        .poll(
          async () =>
            (await inspectPoint(pane(dialog, 1), '[data-sigil-id="evening-book"]')).visible,
        )
        .toBe(true)
      await activate(button(dialog, 'Back to reading position'))
      await expect.poll(eveningIsOpen).toBe(false)
      await expectReadingPosition(mobile, mobileOrigin)

      async function searchAgain() {
        await activate(selectComponent)
        await activate(finderButton)
        await expect(input).toBeFocused()
      }
      if (touch) await activate(button(dialog, 'Show both previews'))
      await setPreviewWidth(page, 'First', 320, activate)
      await setPreviewWidth(page, 'Second', 420, activate)
      await searchAgain()
      await expect(input).toHaveValue('mobile evening timetable register')
      const at420 = finder.getByRole('option', { name: 'Register · Mobile · 420 px', exact: true })
      const at320 = finder.getByRole('option', { name: 'Register · Mobile · 320 px', exact: true })
      await expect(at320).toBeVisible()
      await expect(at420).toBeVisible()
      await expect(results).toHaveCount(2)
      await input.fill('20 px evening timetable register')
      await expect(finder.getByRole('status')).toHaveText('No matching components')
      const exactQuery = '４２０ ｐｘ evening timetable register'
      await input.fill(exactQuery)
      await expect(results).toHaveCount(1)
      await expect(at420).toBeVisible()
      await activate(touch ? at420 : input)
      await expect(dialog).toBeHidden()
      await expect(selected).toHaveAttribute('data-sigil-selected', '1')
      expect(
        await page
          .locator('.sigil-canvas-iframe')
          .evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth),
      ).toBe(420)
      await activate(returnButton)
      await expect(dialog).toBeVisible()
      await searchAgain()
      await expect(input).toHaveValue(exactQuery)
      await expect(results).toHaveCount(1)
      await expect(at420).toBeVisible()
      await capture(page, info, touch ? 'find-exact-width-320' : 'find-exact-width-desktop')
      expect(errors).toEqual([])
    })

    test('從報告比較兩個斷點，篩選量測差異與單欄問題並恢復原本寬度', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'edge-shared',
              type: 'section',
              name: 'Registration banner',
              style: { width: '520px', height: '40px', background: '#dbeafe' },
            },
            {
              id: 'edge-equal',
              type: 'section',
              name: 'Fixed overflow',
              style: { width: '500px', height: '40px' },
              responsiveStyles: { tablet: { width: '501px' }, mobile: { width: '500px' } },
            },
            {
              id: 'edge-mobile',
              type: 'section',
              name: 'Mobile signup',
              style: { width: '100%', height: '40px', background: '#fef3c7' },
              responsiveStyles: { mobile: { width: '510px' } },
            },
            {
              id: 'edge-tablet',
              type: 'section',
              name: 'Tablet timetable',
              style: { width: '100%', height: '40px', background: '#dcfce7' },
              responsiveStyles: { tablet: { width: '800px' } },
              hiddenOn: ['mobile'],
            },
          ],
        })
      })

      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'First', 1120, activate)
      const check = button(dialog, 'Check layout')
      await activate(check)
      const report = page.getByRole('dialog', { name: 'Layout checks' })
      const widths = report.getByRole('combobox', { name: 'Compare breakpoint' })
      const issueScope = report.getByRole('combobox', { name: 'Issue scope' })
      const short = report.getByRole('region', { name: 'Mobile · 480 px' })
      const tall = report.getByRole('region', { name: 'Tablet · 481 px' })
      const search = report.getByRole('searchbox', { name: 'Search issues' })
      const openWidth = (side: number) =>
        pane(dialog, side).evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth)
      const expectWidths = (first: number, second: number) =>
        expect.poll(() => Promise.all([openWidth(0), openWidth(1)])).toEqual([first, second])
      await expectWidths(1120, 375)
      await expect(widths).toHaveValue('')
      await widths.focus()
      await widths.selectOption({ label: 'Mobile to tablet · 480 / 481 px' })
      await expect(widths).toBeFocused()
      await expectWidths(480, 481)
      await expect(button(short, 'Edit Registration banner')).toBeVisible()
      await expect(button(tall, 'Edit Registration banner')).toBeVisible()
      await expect(button(report, 'Edit Fixed overflow')).toHaveCount(2)
      const mobile = button(short, 'Edit Mobile signup')
      await expect(mobile).toBeVisible()
      const locateBanner = button(short, 'Locate Registration banner in preview')
      await activate(locateBanner)
      const locatedBanner = dialog.getByRole('group', { name: 'Located layout issue' })
      await activate(button(locatedBanner, 'Compare other preview'))
      await expect(locatedBanner).toContainText(/Mobile · 480 px · \d+ px overflow/)
      await expect(locatedBanner).toContainText(/Tablet · 481 px · \d+ px overflow/)
      await expect(
        pane(dialog, 1).contentFrame().locator('[data-sigil-layout-issue-target]'),
      ).toHaveAttribute('data-sigil-id', 'edge-shared')
      await activate(button(locatedBanner, 'Back to check results'))
      await expect(locateBanner).toBeFocused()

      await issueScope.selectOption({ label: 'Different measurements' })
      await expect(report.getByRole('listitem')).toHaveCount(2)
      await expect(short.getByText('Here 48 px · Other 47 px (-1 px)')).toBeVisible()
      await expect(tall.getByText('Here 47 px · Other 48 px (+1 px)')).toBeVisible()
      await expect(button(report, 'Edit Fixed overflow')).toHaveCount(0)
      await expect(mobile).toHaveCount(0)
      await expect(button(tall, 'Edit Tablet timetable')).toHaveCount(0)
      expect(await report.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await capture(
        page,
        info,
        touch ? 'breakpoint-difference-320' : 'breakpoint-difference-desktop',
      )
      await search.fill('480px registration')
      await expect(report.getByRole('listitem')).toHaveCount(1)
      const differences = await downloadLayoutReport(
        page,
        report,
        'overflow',
        activate,
        info,
        '-differences',
      )
      expect(differences.filter((row) => row['Record type'] === 'Issue')).toMatchObject([
        {
          'Component ID': 'edge-shared',
          'Viewport width (px)': '480',
          'Overflow (px)': '48',
          Scope: 'Only issues with different measurements · Search “480px registration”',
          Finding: 'Box exceeds the viewport · Here 48 px · Other 47 px (-1 px)',
        },
      ])
      await activate(button(short, 'Edit Registration banner'))
      const settings = page.locator('.sigil-sdk-settings')
      const maximum = settings.getByLabel('Maximum width', { exact: true })
      await expect(maximum).toBeFocused()
      await maximum.fill('515px')
      await maximum.press('Enter')
      await activate(button(page, 'Return to overflow check'))
      await expect(issueScope).toHaveValue('different')
      await expect(search).toHaveValue('480px registration')
      await expect(short.getByText('Here 43 px · Other 47 px (+4 px)')).toBeVisible()
      await expect(button(tall, 'Edit Registration banner')).toHaveCount(0)
      const bannerRecheck = short.getByRole('group', { name: 'Recheck result' })
      await expect(bannerRecheck).toBeFocused()
      await expect(bannerRecheck).toContainText('Other preview recheck · Tablet · 481 px')
      await expect(bannerRecheck.getByText('47 px overflow', { exact: true })).toBeVisible()
      const afterMobile = await downloadLayoutReport(
        page,
        report,
        'overflow',
        activate,
        info,
        '-other-preview',
      )
      expect(
        afterMobile.find((row) => row['Record type'] === 'Other preview recheck'),
      ).toMatchObject({
        'Component ID': 'edge-shared',
        'Viewport width (px)': '481',
        'Overflow (px)': '47',
        'Before edit (px)': '',
        Finding: '47 px overflow',
      })
      const editOther = button(bannerRecheck, 'Edit in other preview')
      if (touch) expect((await editOther.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await capture(page, info, touch ? 'other-recheck-320' : 'other-recheck-desktop')
      await activate(editOther)
      await expect(maximum).toBeFocused()
      expect(
        await page
          .locator('.sigil-canvas-iframe')
          .evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth),
      ).toBe(481)
      await maximum.fill('515px')
      await maximum.press('Enter')
      await activate(button(page, 'Return to overflow check'))
      const tabletRecheck = tall.getByRole('group', { name: 'Recheck result' })
      await expect(tabletRecheck).toBeFocused()
      await expect(tabletRecheck).toContainText('Component overflow 47 px → 42 px')
      await expect(tabletRecheck).toContainText('Other preview recheck · Mobile · 480 px')
      await expect(tabletRecheck.getByText('43 px overflow', { exact: true })).toBeVisible()
      await expect(issueScope).toHaveValue('different')
      await expect(search).toHaveValue('480px registration')
      await activate(button(report, 'Clear issue search'))

      const wholePreviewOverflow = await pane(dialog, 0).evaluate((frame: HTMLIFrameElement) => {
        const viewport = frame.contentDocument!.scrollingElement!
        return viewport.scrollWidth - viewport.clientWidth
      })
      expect(wholePreviewOverflow).toBeGreaterThan(0)
      await issueScope.selectOption('unique')
      await expect(issueScope).toHaveValue('unique')
      await expect(button(report, 'Edit Registration banner')).toHaveCount(0)
      await expect(
        short.getByText(wholePreviewOverflow + ' px overflow', { exact: true }),
      ).toBeVisible()
      await expect(short.getByText('Unique to this preview: 1')).toBeVisible()
      await expect(mobile).toBeVisible()
      await expect(button(tall, 'Edit Tablet timetable')).toBeVisible()
      expect(await report.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await capture(page, info, touch ? 'breakpoint-check-320' : 'breakpoint-check-desktop')

      const locateMobile = button(short, 'Locate Mobile signup in preview')
      await activate(locateMobile)
      const location = dialog.getByRole('group', { name: 'Located layout issue' })
      const previous = button(location, 'Previous layout issue')
      const next = button(location, 'Next layout issue')
      await expect(location.getByRole('status', { name: 'Issue 1 of 2' })).toHaveText('1 / 2')
      await expect(previous).toBeDisabled()
      await activate(next)
      await expect(location).toContainText('Tablet timetable · Tablet · 481 px')
      await expect(location.getByRole('status', { name: 'Issue 2 of 2' })).toHaveText('2 / 2')
      await expect(next).toBeDisabled()
      await expect(
        pane(dialog, 1).contentFrame().locator('[data-sigil-layout-issue-target]'),
      ).toHaveAttribute('data-sigil-id', 'edge-tablet')
      await expect(
        pane(dialog, 0).contentFrame().locator('[data-sigil-layout-issue-target]'),
      ).toHaveCount(0)
      await activate(button(location, 'Compare other preview'))
      await expect(location).toContainText(
        'Mobile · 480 px · This component cannot be located here',
      )
      await expect(
        pane(dialog, 1).contentFrame().locator('[data-sigil-layout-issue-target]'),
      ).toHaveAttribute('data-sigil-id', 'edge-tablet')
      expect(await location.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await capture(page, info, touch ? 'layout-issue-step-320' : 'layout-issue-step-desktop')
      await activate(previous)
      await expect(location).toContainText('Mobile signup · Mobile · 480 px')
      await activate(button(location, 'Back to check results'))
      await expect(locateMobile).toBeFocused()

      await search.fill('480px signup')
      await expect(mobile).toBeVisible()
      await expect(button(tall, 'Edit Tablet timetable')).toHaveCount(0)
      await expect(report.getByText('1 matching issue.')).toBeVisible()
      await activate(locateMobile)
      await expect(previous).toBeHidden()
      await expect(next).toBeHidden()
      await activate(button(location, 'Edit layout issue'))
      await expect(maximum).toBeFocused()
      expect(
        await page
          .locator('.sigil-canvas-iframe')
          .evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth),
      ).toBe(480)
      await maximum.fill('100%')
      await maximum.press('Enter')
      await activate(button(page, 'Return to overflow check'))

      await expect(widths).toHaveValue('mobile')
      await expect(issueScope).toHaveValue('unique')
      await expect(search).toHaveValue('480px signup')
      const recheck = short.getByRole('group', { name: 'Recheck result' })
      await expect(recheck).toBeFocused()
      await expect(recheck).toContainText('Mobile signup')
      await expect(recheck).toContainText('No longer listed as an overflow source')
      await expect(recheck).toContainText('This issue is not listed here')
      await expect(button(recheck, 'Edit in other preview')).toHaveCount(0)
      await expect(short.getByText('These issues also appear in the other preview.')).toBeVisible()
      await expect(mobile).toHaveCount(0)
      await expect(report.getByText('No issues match your search.')).toBeVisible()
      const rows = await downloadLayoutReport(page, report, 'overflow', activate, info)
      expect(rows.find((row) => row['Record type'] === 'Recheck result')).toMatchObject({
        'Viewport width (px)': '480',
        'Component ID': 'edge-mobile',
        'Component name': 'Mobile signup',
        Finding: 'No longer listed as an overflow source',
        'Overflow (px)': '',
      })
      expect(rows.find((row) => row['Record type'] === 'Other preview recheck')).toMatchObject({
        'Viewport width (px)': '481',
        'Component ID': 'edge-mobile',
        Finding: 'This issue is not listed here',
        'Overflow (px)': '',
      })
      expect(rows.find((row) => row['Record type'] === 'Preview summary')).toMatchObject({
        'Viewport width (px)': '480',
        'Overflow (px)': String(wholePreviewOverflow),
        'Before edit (px)': String(wholePreviewOverflow),
        Scope: 'Only issues in one preview · Search “480px signup”',
      })
      expect(
        Number(rows.find((row) => row['Record type'] === 'Recheck result')?.['Before edit (px)']),
      ).toBeGreaterThan(0)

      await activate(button(report, 'Clear issue search'))
      await expect(search).toBeFocused()
      await expect(search).toHaveValue('')
      await widths.selectOption({ label: 'Tablet to desktop · 768 / 769 px' })
      await expectWidths(768, 769)
      const tablet = report.getByRole('region', { name: 'Tablet · 768 px' })
      const desktop = report.getByRole('region', { name: 'Desktop · 769 px' })
      await expect(button(tablet, 'Edit Tablet timetable')).toBeVisible()
      await expect(desktop.getByText('Fits the viewport')).toBeVisible()
      await expect(report.getByRole('group', { name: 'Recheck result' })).toHaveCount(0)

      await widths.selectOption({ label: 'Restore original widths' })
      await expectWidths(1120, 375)
      await expect(widths).toHaveValue('')
      await expect(report.getByRole('region', { name: 'Desktop · 1120 px' })).toBeVisible()
      await expect(report.getByRole('region', { name: 'Mobile · 375 px' })).toBeVisible()
      await activate(button(report, 'Close'))
      await expect(dialog.getByLabel('Second preview device').locator('option:checked')).toHaveText(
        'Mobile · 375 px',
      )
      await activate(button(dialog, 'Focus first preview'))
      await activate(check)
      await expect(widths).toBeHidden()
      await expect(issueScope).toBeHidden()
      await expect(report.getByRole('region', { name: 'Desktop · 1120 px' })).toBeVisible()
      expect(errors).toEqual([])
    })

    test('版面報告可用完整寬高區分同寬預覽並匯出高度', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'height-banner',
              type: 'section',
              name: 'Workshop banner',
              style: { width: '130vh', height: '32px' },
            },
            {
              id: 'height-copy',
              type: 'text',
              name: 'Packing notes',
              tagName: 'p',
              content: 'AAAAAA BBBBBB CCCCCC DDDDDD',
              style: { width: '34vh', 'font-family': 'monospace', 'font-size': '16px' },
            },
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const comparison = compare(page)
      await expect(button(comparison, 'Swap previews')).toBeEnabled()
      for (const [side, height] of [
        ['First', '350'],
        ['Second', '650'],
      ] as const) {
        const label = side + ' preview size'
        await activate(comparison.getByRole('button', { name: new RegExp('^' + label) }))
        const size = page.getByRole('dialog', { name: label, exact: true })
        await size.getByRole('spinbutton', { name: 'Width (px)' }).fill('375')
        await size.getByRole('spinbutton', { name: 'Height (px)' }).fill(height)
        await activate(button(size, 'Apply'))
        await expect(size).toBeHidden()
      }
      await activate(button(comparison, 'Check layout'))
      const report = page.getByRole('dialog', { name: 'Layout checks', exact: true })
      const short = report.getByRole('region', { name: 'Mobile · 375 × 350 px' })
      const tall = report.getByRole('region', { name: 'Mobile · 375 × 650 px' })
      const search = report.getByRole('searchbox', { name: 'Search issues' })
      await search.fill('375 px workshop')
      await expect(short.getByRole('listitem')).toHaveCount(1)
      await expect(tall.getByRole('listitem')).toHaveCount(1)
      await search.fill('375x350 workshop')
      await expect(short.getByRole('listitem')).toHaveCount(1)
      await expect(tall.getByRole('listitem')).toHaveCount(0)
      await search.fill('375 × 650 px workshop')
      await expect(short.getByRole('listitem')).toHaveCount(0)
      await expect(tall.getByRole('listitem')).toHaveCount(1)
      const overflow = await downloadLayoutReport(page, report, 'overflow', activate, info)
      expect(
        overflow
          .filter((row) => row['Record type'] === 'Preview summary')
          .map((row) => row['Viewport height (px)']),
      ).toEqual(['350', '650'])
      const issues = overflow.filter((row) => row['Record type'] === 'Issue')
      expect(issues).toHaveLength(1)
      expect(issues[0]).toMatchObject({
        'Component ID': 'height-banner',
        'Viewport width (px)': '375',
        'Viewport height (px)': '650',
      })

      await activate(button(report, 'Wrapping differences'))
      const textSearch = report.getByRole('searchbox', { name: 'Search text components' })
      const results = report.getByRole('table', { name: 'Wrapping differences' })
      await textSearch.fill('375 × 400 packing')
      await expect(results).toBeHidden()
      await textSearch.fill('375 × 650 px packing')
      await expect(
        results.getByRole('columnheader', { name: 'Mobile · 375 × 350 px' }),
      ).toContainText('375 × 350 px')
      await expect(
        results.getByRole('columnheader', { name: 'Mobile · 375 × 650 px' }),
      ).toContainText('375 × 650 px')
      await expect(button(results, 'Compare typography for Packing notes')).toBeVisible()
      const wrapping = await downloadLayoutReport(page, report, 'wrap', activate, info)
      expect(wrapping).toHaveLength(1)
      expect(wrapping[0]).toMatchObject({
        'First viewport height (px)': '350',
        'Second viewport height (px)': '650',
      })
      if (touch && info.project.name === 'chromium') {
        const path = info.outputPath('compare-report-viewport-sizes.png')
        await page.screenshot({ path, animations: 'disabled' })
        await info.attach('compare-report-viewport-sizes', { path, contentType: 'image/png' })
      }

      await activate(button(report, 'Horizontal overflow'))
      await search.fill('375 × 650 px workshop')
      await activate(button(tall, 'Edit Workshop banner'))
      const maximum = page
        .locator('.sigil-sdk-settings')
        .getByLabel('Maximum width', { exact: true })
      await expect(maximum).toBeFocused()
      await maximum.fill('100%')
      await maximum.press('Enter')
      await activate(button(page, 'Return to overflow check'))
      await expect(tall.getByRole('group', { name: 'Recheck result' })).toBeVisible()

      await activate(button(report, 'Size pairs'))
      const pairs = page.getByRole('dialog', { name: 'Comparison size pairs', exact: true })
      await pairs.getByRole('spinbutton', { name: 'Second height (px)' }).fill('700')
      await activate(button(pairs, 'Apply sizes'))
      await expect(report.getByRole('region', { name: 'Mobile · 375 × 700 px' })).toBeVisible()
      await expect(report.getByRole('group', { name: 'Recheck result' })).toHaveCount(0)
      expect(errors).toEqual([])
    })

    test('下載版面檢查報告，保留斷點、篩選和分批顯示的所有結果', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'report-shared',
              type: 'section',
              name: 'Shared banner',
              style: { width: '700px', height: '32px' },
            },
            ...Array.from({ length: 16 }, (_, index) => ({
              id: 'report-mobile-' + index,
              type: 'section',
              name: index ? 'Mobile card ' + index : '=Review "A"',
              style: { width: '100%', height: '24px' },
              responsiveStyles: { mobile: { width: '540px' } },
            })),
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await activate(button(dialog, 'Check layout'))
      const report = page.getByRole('dialog', { name: 'Layout checks' })
      const widths = report.getByRole('combobox', { name: 'Compare breakpoint' })
      await widths.selectOption('mobile')
      const filter = report.getByRole('combobox', { name: 'Issue scope' })
      await filter.selectOption('unique')
      const mobile = report.getByRole('region', { name: 'Mobile · 480 px' })
      await expect(mobile.getByRole('listitem')).toHaveCount(12)
      await expect(button(mobile, 'Show 4 more components')).toBeVisible()
      const action = button(report, 'Download layout check report')
      if (touch) expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      const rows = await downloadLayoutReport(page, report, 'overflow', activate, info)
      const summaries = rows.filter((row) => row['Record type'] === 'Preview summary')
      const issues = rows.filter((row) => row['Record type'] === 'Issue')
      expect(summaries).toHaveLength(2)
      expect(summaries[0]).toMatchObject({
        Check: 'Horizontal overflow',
        Scope: 'Only issues in one preview',
        Device: 'Mobile',
        'Viewport width (px)': '480',
        'Issues in preview': '17',
        'Included issues': '16',
      })
      expect(summaries[1]).toMatchObject({
        Device: 'Tablet',
        'Viewport width (px)': '481',
        'Issues in preview': '1',
        'Included issues': '0',
      })
      expect(issues).toHaveLength(16)
      expect(issues[0]).toMatchObject({
        'Component ID': 'report-mobile-0',
        'Component name': '\'=Review "A"',
        'Viewport width (px)': '480',
      })
      expect(issues.map((row) => row['Component ID'])).toContain('report-mobile-15')
      expect(rows.some((row) => row['Component ID'] === 'report-shared')).toBe(false)
      await expect(report.getByRole('status')).toHaveText('TSV download started.')
      await expect(filter).toHaveValue('unique')
      await expect(widths).toHaveValue('mobile')
      await capture(page, info, touch ? 'layout-download-320' : 'layout-download-desktop')

      const search = report.getByRole('searchbox', { name: 'Search issues' })
      if (touch) expect((await search.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      const hiddenCard = button(mobile, 'Edit Mobile card 15')
      await expect(hiddenCard).toHaveCount(0)
      await search.fill('80 px mobile-15')
      await expect(report.getByText('No issues match your search.')).toBeVisible()
      const query = '４８０ｐｘ BOX mobile-15'
      await search.fill(query)
      await expect(mobile.getByRole('listitem')).toHaveCount(1)
      await expect(hiddenCard).toBeVisible()
      await search.press('ArrowDown')
      await expect(hiddenCard).toBeFocused()
      await capture(page, info, touch ? 'layout-search-320' : 'layout-search-desktop')
      const filtered = await downloadLayoutReport(
        page,
        report,
        'overflow',
        activate,
        info,
        '-search',
      )
      expect(filtered.filter((row) => row['Record type'] === 'Issue')).toMatchObject([
        {
          'Component ID': 'report-mobile-15',
          Scope: 'Only issues in one preview · Search “' + query + '”',
        },
      ])
      const locate = button(mobile, 'Locate Mobile card 15 in preview')
      await activate(locate)
      const issue = dialog.getByRole('group', { name: 'Located layout issue' })
      await activate(button(issue, 'Back to check results'))
      await expect(search).toHaveValue(query)
      await expect(locate).toBeFocused()
      await search.press('Escape')
      await expect(report).toBeVisible()
      await expect(search).toHaveValue('')
      await expect(mobile.getByRole('listitem')).toHaveCount(12)
      await expect(filter).toHaveValue('unique')
      const locateLastVisible = button(mobile, 'Locate Mobile card 11 in preview')
      const locateBeyondPage = button(mobile, 'Locate Mobile card 12 in preview')
      await expect(locateLastVisible).toBeVisible()
      await expect(locateBeyondPage).toHaveCount(0)
      await activate(locateLastVisible)
      await expect(issue.getByRole('status', { name: 'Issue 12 of 16' })).toHaveText('12 / 16')
      await activate(button(issue, 'Next layout issue'))
      await expect(issue).toContainText('Mobile card 12 · Mobile · 480 px')
      await expect(issue.getByRole('status', { name: 'Issue 13 of 16' })).toHaveText('13 / 16')
      await activate(button(issue, 'Back to check results'))
      await expect(locateBeyondPage).toBeFocused()
      await expect(mobile.getByRole('listitem')).toHaveCount(16)

      const earlierResult = button(mobile, 'Locate Mobile card 1 in preview')
      await activate(earlierResult)
      await activate(button(issue, 'Back to check results'))
      await expect(earlierResult).toBeFocused()
      await expect(mobile.getByRole('listitem')).toHaveCount(16)

      await search.fill('mobile-1')
      await activate(button(report, 'Clear issue search'))
      await expect(mobile.getByRole('listitem')).toHaveCount(12)
      await activate(button(mobile, 'Show 4 more components'))
      await activate(button(mobile, 'Edit Mobile card 1'))
      const maximum = page
        .locator('.sigil-sdk-settings')
        .getByLabel('Maximum width', { exact: true })
      await expect(maximum).toBeFocused()
      await maximum.fill('100%')
      await maximum.press('Enter')
      await activate(button(page, 'Return to overflow check'))
      await expect(mobile.getByRole('group', { name: 'Recheck result' })).toBeFocused()
      await expect(mobile.getByRole('listitem')).toHaveCount(15)
      await expect(hiddenCard).toBeVisible()
      expect(errors).toEqual([])
    })

    test('找出頁面橫向溢出的元件並從對應寬度修正', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'overflow-card',
              type: 'section',
              name: 'Wide agenda card',
              style: {
                'box-sizing': 'border-box',
                width: '520px',
                height: '40px',
                background: '#e0e7ff',
              },
            },
            {
              id: 'overflow-copy',
              type: 'text',
              tagName: 'p',
              name: 'Unbroken registration code',
              content: 'M'.repeat(60),
              style: { 'white-space': 'nowrap', 'font-family': 'monospace', 'font-size': '12px' },
            },
            {
              id: 'scrolling-strip',
              type: 'section',
              name: 'Photo strip',
              style: { width: '180px', 'overflow-x': 'auto' },
              children: [
                {
                  id: 'strip-content',
                  type: 'section',
                  name: 'Inside scroll strip',
                  style: { width: '950px', height: '40px' },
                },
              ],
            },
            {
              id: 'clipped-strip',
              type: 'section',
              style: { width: '170px', 'overflow-x': 'hidden' },
              children: [
                {
                  id: 'clipped-content',
                  type: 'section',
                  name: 'Clipped content',
                  style: { width: '820px', height: '20px' },
                },
              ],
            },
            {
              id: 'unopened-overflow',
              type: 'section',
              tagName: 'details',
              children: [
                { id: 'closed-title', type: 'text', tagName: 'summary', content: 'Details' },
                {
                  id: 'closed-wide-card',
                  type: 'section',
                  name: 'Inside closed section',
                  style: { width: '790px', height: '10px' },
                },
              ],
            },
            {
              id: 'overflow-spacer',
              type: 'section',
              style: { height: '1100px' },
            },
            {
              id: 'locked-wide',
              type: 'section',
              name: 'Locked wide divider',
              locked: true,
              style: { width: '360px', height: '2px', background: '#64748b' },
            },
          ],
        })
      })

      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'First', 320, activate)
      await setPreviewWidth(page, 'Second', 600, activate)
      const check = button(dialog, 'Check layout')
      const report = page.getByRole('dialog', { name: 'Layout checks' })
      const narrow = report.getByRole('region', { name: 'Mobile · 320 px' })
      const wide = report.getByRole('region', { name: 'Tablet · 600 px' })
      const close = button(report, 'Close')
      const recheck = narrow.getByRole('group', { name: 'Recheck result' })
      const returnToCheck = button(page, 'Return to overflow check')
      const currentSpill = () =>
        pane(dialog, 0).evaluate((frame: HTMLIFrameElement) => {
          const root = frame.contentDocument!.scrollingElement!
          return root.scrollWidth - root.clientWidth
        })
      await activate(check)
      await expect(close).toBeFocused()
      const spill = await currentSpill()
      expect(spill).toBeGreaterThanOrEqual(200)
      await expect(narrow.getByText(spill + ' px overflow', { exact: true })).toBeVisible()
      await expect(wide.getByText('Fits the viewport', { exact: true })).toBeVisible()
      await expect(narrow.getByRole('listitem')).toHaveCount(3)
      const edit = button(narrow, 'Edit Wide agenda card')
      await expect(edit).toBeVisible()
      await expect(edit).toHaveAttribute('aria-description', /^Box exceeds the viewport/)
      const editText = button(narrow, 'Edit Unbroken registration code')
      await expect(editText).toHaveAttribute('aria-description', /^Text cannot wrap/)
      await expect(
        button(narrow, 'Try wrapping for Unbroken registration code · Mobile · 320 px'),
      ).toBeVisible()
      await expect(
        narrow.getByRole('button', { name: /^Try wrapping for Wide agenda card/ }),
      ).toHaveCount(0)
      await expect(narrow.getByText('Locked wide divider', { exact: true })).toBeVisible()
      await expect(button(narrow, 'Edit Locked wide divider')).toHaveCount(0)
      const locateLocked = button(narrow, 'Locate Locked wide divider in preview')
      await expect(
        report.getByText(/Inside scroll strip|Clipped content|Inside closed section/),
      ).toHaveCount(0)
      expect(await report.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await capture(page, info, touch ? 'overflow-check-320' : 'overflow-check-desktop')
      if (touch) await activate(close)
      else await close.press('Escape')
      await expect(report).toBeHidden()
      await expect(check).toBeFocused()
      await activate(check)
      const scrollY = () =>
        pane(dialog, 0).evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.scrollY)
      const originalTop = await scrollY()
      const editorState = () =>
        page.evaluate(() => {
          const { engine } = (
            window as unknown as { __sigil: SigilEditor & { engine: HistoryEngine } }
          ).__sigil
          return {
            document: engine.toJSON(),
            history: engine.getHistory(),
            selection: engine.getSelection(),
          }
        })
      const originalState = await editorState()
      const preview = dialog.locator('.sigil-compare-pane').first().getByRole('region')
      const issue = dialog.getByRole('group', { name: 'Located layout issue' })
      const backToResults = button(issue, 'Back to check results')
      const markerId = (index: number) =>
        pane(dialog, index).evaluate(
          (frame: HTMLIFrameElement) =>
            frame
              .contentDocument!.querySelector('[data-sigil-layout-issue-target]')
              ?.getAttribute('data-sigil-id') ?? null,
        )
      const visibleOutline = (index: number) =>
        pane(dialog, index).evaluate((frame) => {
          const stage = frame.parentElement!
          const outline = Array.from(stage.children).find(
            (el) => (el as HTMLElement).style.borderStyle === 'dashed',
          )
          if (!outline) return false
          const view = stage.getBoundingClientRect()
          const mark = outline.getBoundingClientRect()
          return Math.min(view.bottom, mark.bottom) - Math.max(view.top, mark.top) >= 4
        })
      await activate(locateLocked)
      await expect(report).toBeHidden()
      await expect(issue).toContainText('Locked wide divider · Mobile · 320 px')
      await expect(button(issue, 'Edit layout issue')).toBeHidden()
      await expect(preview).toBeFocused()
      await expect.poll(() => markerId(0)).toBe('locked-wide')
      expect(await markerId(1)).toBeNull()
      expect(await scrollY()).toBeGreaterThan(originalTop + 400)
      const compareOther = button(issue, 'Compare other preview')
      const backToIssue = button(issue, 'Back to issue preview')
      const secondPreview = dialog.locator('.sigil-compare-pane').nth(1).getByRole('region')
      await activate(compareOther)
      await expect(issue).toContainText('Tablet · 600 px · Not flagged by this check')
      await expect(secondPreview).toBeFocused()
      await expect.poll(() => markerId(0)).toBe('locked-wide')
      await expect.poll(() => markerId(1)).toBe('locked-wide')
      await expect.poll(() => visibleOutline(0)).toBe(true)
      await expect.poll(() => visibleOutline(1)).toBe(true)
      await capture(page, info, touch ? 'compare-layout-issue-320' : 'compare-layout-issue-desktop')
      await activate(backToIssue)
      await expect(preview).toBeFocused()
      await expect.poll(() => markerId(0)).toBe('locked-wide')
      await expect.poll(() => markerId(1)).toBeNull()
      await capture(page, info, touch ? 'locate-overflow-320' : 'locate-overflow-desktop')
      await activate(compareOther)
      await activate(backToResults)
      await expect(locateLocked).toBeFocused()
      await activate(close)
      await expect(backToResults).toBeFocused()
      await activate(button(issue, 'Back to reading position'))
      await expect(issue).toBeHidden()
      await expect.poll(scrollY).toBe(originalTop)
      expect(await markerId(0)).toBeNull()
      expect(await markerId(1)).toBeNull()
      expect(await editorState()).toEqual(originalState)

      await activate(check)
      await activate(edit)
      await expect(dialog).toBeHidden()
      await expect(canvas(page).locator('[data-sigil-id="overflow-card"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      expect(
        await page
          .locator('.sigil-canvas-iframe')
          .evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth),
      ).toBe(320)
      const settings = page.locator('.sigil-sdk-settings')
      await expect(settings.getByRole('heading', { name: /Styles.*Mobile/ })).toBeVisible()
      await expect(settings.getByLabel('Width', { exact: true })).toHaveAttribute(
        'placeholder',
        /520px/,
      )
      await expect(settings.getByLabel('Height', { exact: true })).toHaveAttribute(
        'placeholder',
        /40px/,
      )
      const maximum = settings.getByLabel('Maximum width', { exact: true })
      const card = canvas(page).locator('[data-sigil-id="overflow-card"]')
      await expect(maximum).toBeFocused()
      await maximum.fill('calc(100% - 8px')
      await maximum.press('Enter')
      await expect(maximum).toHaveAttribute('aria-invalid', 'true')
      await expect(card).toHaveCSS('width', '520px')
      await maximum.press('Escape')
      await expect(maximum).toHaveValue('')
      await maximum.fill('100%')
      await maximum.press('Enter')
      await expect(card).toHaveCSS('max-width', '100%')
      await expect
        .poll(() => card.evaluate((el) => el.getBoundingClientRect().width))
        .toBeLessThan(321)
      await capture(page, info, touch ? 'overflow-size-field-320' : 'overflow-size-field-desktop')
      const authored = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const element = engine.getTree().children!.find((node) => node.id === 'overflow-card')!
        return { width: element.style?.width, limits: element.responsiveStyles }
      })
      expect(authored).toEqual({ width: '520px', limits: { mobile: { 'max-width': '100%' } } })
      await activate(returnToCheck)
      await expect(recheck).toBeFocused()
      await expect(recheck).toContainText('Wide agenda card')
      await expect(recheck).toContainText('No longer listed as an overflow source')
      const reduced = await currentSpill()
      expect(reduced).toBeLessThan(spill)
      await expect(recheck).toContainText(`Preview overflow ${spill} px → ${reduced} px`)
      await expect(edit).toHaveCount(0)
      await expect(editText).toBeVisible()
      await expect(narrow.getByRole('listitem')).toHaveCount(2)
      await expect(wide.getByText('Fits the viewport', { exact: true })).toBeVisible()
      await recheck.evaluate((el) => el.scrollIntoView({ block: 'start' }))
      await expect
        .poll(() =>
          close.evaluate((el) => {
            const bounds = el.getBoundingClientRect()
            const hit = el.ownerDocument.elementFromPoint(
              bounds.x + bounds.width / 2,
              bounds.y + bounds.height / 2,
            )
            return el.contains(hit)
          }),
        )
        .toBe(true)
      await capture(page, info, touch ? 'overflow-recheck-320' : 'overflow-recheck-desktop')

      const nextText = button(recheck, 'Edit next: Unbroken registration code')
      const search = report.getByRole('searchbox', { name: 'Search issues' })
      await search.fill('Locked wide divider')
      await expect(nextText).toHaveCount(0)
      await search.fill('320px')
      await expect(nextText).toBeVisible()
      await activate(nextText)
      const whitespace = settings.getByLabel('Whitespace and wrapping', { exact: true })
      const copy = canvas(page).locator('[data-sigil-id="overflow-copy"]')
      await expect(whitespace).toBeFocused()
      await expect(copy).toHaveCSS('white-space', 'nowrap')
      await whitespace.selectOption('normal')
      await expect(copy).toHaveCSS('white-space', 'normal')
      await activate(returnToCheck)
      await expect(recheck).toBeFocused()
      await expect(search).toHaveValue('320px')
      await expect(recheck).toContainText('Unbroken registration code')
      await expect(recheck).toContainText('Still listed as an overflow source')
      await expect(recheck.getByRole('button', { name: /^Edit next:/ })).toHaveCount(0)
      await expect(recheck).toContainText(/Component overflow \d+ px → \d+ px/)
      await expect(
        button(narrow.getByRole('listitem').first(), 'Edit Unbroken registration code'),
      ).toBeVisible()
      await expect(editText).toHaveAttribute('aria-description', /^Text extends past the viewport/)
      await capture(page, info, touch ? 'overflow-text-reason-320' : 'overflow-text-reason-desktop')
      await activate(editText)
      const wrap = settings.getByLabel('Long-word wrapping', { exact: true })
      await expect(wrap).toBeFocused()
      await wrap.selectOption('anywhere')
      await expect(copy).toHaveCSS('overflow-wrap', 'anywhere')
      const textStyle = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const text = engine.getTree().children!.find((node) => node.id === 'overflow-copy')!
        return { base: text.style?.['white-space'], mobile: text.responsiveStyles?.mobile }
      })
      expect(textStyle).toEqual({
        base: 'nowrap',
        mobile: { 'white-space': 'normal', 'overflow-wrap': 'anywhere' },
      })
      await activate(returnToCheck)
      await expect(recheck).toContainText('No longer listed as an overflow source')
      await expect(editText).toHaveCount(0)
      await expect(recheck.getByRole('button', { name: /^Edit next:/ })).toHaveCount(0)
      await expect(narrow.getByRole('listitem')).toHaveCount(1)
      await activate(close)
      await expect(check).toBeFocused()
      await activate(button(dialog, 'Close'))
      await activate(button(page, 'Return to device comparison'))
      await expect(dialog).toBeVisible()
      await expect(report).toBeHidden()
      expect(errors).toEqual([])
    })

    test('找出文字裁切，從對應裝置修正高度後重新檢查', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const content = 'Bring your booking email and a pencil. '.repeat(3).trim()
        const style = { font: '13px/20px monospace', margin: '0' }
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'cut-announcement',
              type: 'text',
              tagName: 'p',
              name: 'Announcement',
              content,
              style: { ...style, height: '40px', 'overflow-y': 'hidden' },
            },
            {
              id: 'cut-note',
              type: 'text',
              tagName: 'p',
              name: 'Short note',
              content,
              style: { ...style, 'overflow-y': 'clip' },
              responsiveStyles: { mobile: { 'max-height': '24px' } },
            },
            {
              id: 'cut-scroll-wrapper',
              type: 'section',
              name: 'Scroll container wrapper',
              style: { height: '30px', 'overflow-y': 'hidden' },
              children: [
                {
                  id: 'cut-scroll-note',
                  type: 'text',
                  tagName: 'p',
                  name: 'Scrollable note',
                  content,
                  style: { ...style, height: '24px', 'overflow-y': 'auto' },
                },
              ],
            },
            {
              id: 'cut-clamped-note',
              type: 'text',
              tagName: 'p',
              name: 'Intentional excerpt',
              content,
              style: {
                ...style,
                display: '-webkit-box',
                '-webkit-box-orient': 'vertical',
                '-webkit-line-clamp': '1',
                overflow: 'hidden',
              },
            },
            {
              id: 'cut-closed-details',
              type: 'section',
              tagName: 'details',
              children: [
                { id: 'cut-details-title', type: 'text', tagName: 'summary', content: 'More' },
                {
                  id: 'cut-closed-note',
                  type: 'text',
                  name: 'Note inside closed details',
                  tagName: 'p',
                  content,
                  style: { ...style, height: '20px', overflow: 'hidden' },
                },
              ],
            },
          ],
        })
      })

      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'First', 320, activate)
      await setPreviewWidth(page, 'Second', 600, activate)
      const check = button(dialog, 'Check layout')
      await activate(check)
      const report = page.getByRole('dialog', { name: 'Layout checks' })
      const narrow = report.getByRole('region', { name: 'Mobile · 320 px' })
      const wide = report.getByRole('region', { name: 'Tablet · 600 px' })
      const horizontal = button(report, 'Horizontal overflow')
      const clipping = button(report, 'Clipped text')
      await expect(horizontal).toHaveAttribute('aria-pressed', 'true')
      await expect(narrow.getByText('Fits the viewport')).toBeVisible()
      await activate(clipping)
      await expect(clipping).toHaveAttribute('aria-pressed', 'true')
      await expect(wide.getByText('No clipped text')).toBeVisible()
      const announcement = button(narrow, 'Edit Announcement')
      const note = button(narrow, 'Edit Short note')
      await expect(narrow.getByRole('listitem')).toHaveCount(2)
      await expect(announcement).toHaveAttribute(
        'aria-description',
        /^Text is cut off by the container/,
      )
      await expect(note).toHaveAttribute('aria-description', /^Text exceeds the maximum height/)
      expect(await report.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await capture(page, info, touch ? 'clipping-check-320' : 'clipping-check-desktop')
      const exportRows = await downloadLayoutReport(page, report, 'clipping', activate, info)
      const exported = exportRows.find((row) => row['Component ID'] === 'cut-note')
      expect(exported).toMatchObject({
        'Record type': 'Issue',
        'Viewport width (px)': '320',
        Finding: 'Text exceeds the maximum height',
      })
      expect(Number(exported?.['Clipped amount (px)'])).toBeGreaterThan(0)
      const locateNote = button(narrow, 'Locate Short note in preview')
      await activate(locateNote)
      await expect(report).toBeHidden()
      const issue = dialog.getByRole('group', { name: 'Located layout issue' })
      await expect(issue).toContainText('Short note · Mobile · 320 px')
      await activate(button(issue, 'Back to check results'))
      await expect(clipping).toHaveAttribute('aria-pressed', 'true')
      await expect(locateNote).toBeFocused()
      await activate(button(report, 'Close'))
      await expect(button(issue, 'Back to check results')).toBeFocused()
      await activate(check)
      await expect(clipping).toHaveAttribute('aria-pressed', 'true')

      const settings = page.locator('.sigil-sdk-settings')
      const returnToCheck = button(page, 'Return to clipping check')
      const recheck = narrow.getByRole('group', { name: 'Recheck result' })
      await activate(announcement)
      const height = settings.getByLabel('Height', { exact: true })
      await expect(height).toBeFocused()
      await height.fill('auto')
      await height.press('Enter')
      await activate(returnToCheck)
      await expect(clipping).toHaveAttribute('aria-pressed', 'true')
      await expect(recheck).toBeFocused()
      await expect(recheck).toContainText('Announcement')
      await expect(recheck).toContainText('No longer listed as clipped text')
      await expect(announcement).toHaveCount(0)

      await activate(button(recheck, 'Edit next: Short note'))
      const maximum = settings.getByLabel('Maximum height', { exact: true })
      await expect(maximum).toBeFocused()
      await maximum.fill('none')
      await maximum.press('Enter')
      await activate(returnToCheck)
      await expect(recheck).toBeFocused()
      await expect(recheck).toContainText('Short note')
      await expect(recheck).toContainText(/Largest cut \d+ px → 0 px/)
      await expect(narrow.getByText('No clipped text')).toBeVisible()
      await capture(page, info, touch ? 'clipping-recheck-320' : 'clipping-recheck-desktop')
      expect(errors).toEqual([])
    })

    test('找出未撐寬整頁的文字裁切，修正左右裁切後繼續檢查高度', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const content = 'Registration confirmation for all'
        const style = { font: '13px/20px monospace', margin: '0', 'white-space': 'nowrap' }
        const clipped = { ...style, 'overflow-x': 'hidden' }
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'max-width-cut',
              type: 'text',
              tagName: 'p',
              name: 'Reservation reminder',
              content,
              style: clipped,
              responsiveStyles: { mobile: { 'max-width': '140px' } },
            },
            {
              id: 'both-axes-cut',
              type: 'text',
              tagName: 'p',
              name: 'Schedule details',
              content: `${content}\nSecond line of details`,
              style: { ...style, 'white-space': 'pre', overflow: 'hidden' },
              responsiveStyles: { mobile: { width: '108px', height: '22px' } },
            },
            {
              id: 'rtl-cut',
              type: 'text',
              tagName: 'p',
              name: 'RTL booking details',
              content: 'معلومات الحجز وتأكيد الحضور',
              attributes: { dir: 'rtl' },
              style: clipped,
              responsiveStyles: { mobile: { width: '50px' } },
            },
            {
              id: 'intentional-ellipsis',
              type: 'text',
              tagName: 'p',
              name: 'Short label with ellipsis',
              content,
              style: { ...clipped, width: '100px', 'text-overflow': 'ellipsis' },
            },
            {
              id: 'horizontal-scroller',
              type: 'text',
              tagName: 'p',
              name: 'Scrollable text',
              content,
              style: { ...style, width: '100px', 'overflow-x': 'auto' },
            },
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'First', 320, activate)
      await setPreviewWidth(page, 'Second', 600, activate)
      await activate(button(dialog, 'Check layout'))
      const report = page.getByRole('dialog', { name: 'Layout checks' })
      const mobile = report.getByRole('region', { name: 'Mobile · 320 px' })
      const tablet = report.getByRole('region', { name: 'Tablet · 600 px' })
      await expect(mobile.getByText('Fits the viewport')).toBeVisible()
      const clipping = button(report, 'Clipped text')
      await activate(clipping)
      await expect(tablet.getByText('No clipped text')).toBeVisible()
      await expect(mobile.getByRole('listitem')).toHaveCount(3)
      const cap = button(mobile, 'Edit Reservation reminder')
      const both = button(mobile, 'Edit Schedule details')
      const rtl = button(mobile, 'Edit RTL booking details')
      await expect(cap).toHaveAttribute('aria-description', /^Text exceeds the maximum width/)
      await expect(both).toHaveAttribute(
        'aria-description',
        /Horizontal cut \d+ px · Vertical cut \d+ px/,
      )
      await expect(rtl).toHaveAttribute('aria-description', /^Text is clipped horizontally/)
      expect(await report.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await capture(page, info, touch ? 'width-clipping-320' : 'width-clipping-desktop')
      const exportRows = await downloadLayoutReport(
        page,
        report,
        'clipping',
        activate,
        info,
        '-width',
      )
      expect(
        exportRows
          .filter((row) => row['Record type'] === 'Issue')
          .map((row) => row['Component ID'])
          .sort(),
      ).toEqual(['both-axes-cut', 'max-width-cut', 'rtl-cut'])
      expect(exportRows.find((row) => row['Component ID'] === 'both-axes-cut')?.Finding).toMatch(
        /Horizontal cut \d+ px · Vertical cut \d+ px/,
      )
      const returnToCheck = button(page, 'Return to clipping check')
      const settings = page.locator('.sigil-sdk-settings')
      const recheck = mobile.getByRole('group', { name: 'Recheck result' })
      async function repair(fieldLabel: string, value: string) {
        const field = settings.getByLabel(fieldLabel, { exact: true })
        await expect(field).toBeFocused()
        await field.fill(value)
        await field.press('Enter')
        await activate(returnToCheck)
        await expect(recheck).toBeFocused()
        await expect(clipping).toHaveAttribute('aria-pressed', 'true')
      }
      await activate(button(mobile, 'Locate Reservation reminder in preview'))
      const issue = dialog.getByRole('group', { name: 'Located layout issue' })
      await expect(issue).toContainText('Reservation reminder · Mobile · 320 px')
      await activate(button(issue, 'Edit layout issue'))
      await repair('Maximum width', '100%')
      await expect(cap).toHaveCount(0)
      await expect(recheck).toContainText('No longer listed as clipped text')

      await activate(both)
      await repair('Width', '100%')
      await expect(both).toHaveAttribute('aria-description', /^Text is cut off by the container/)
      await expect(recheck).toContainText('Still listed as clipped text')
      await activate(both)
      await repair('Height', 'auto')
      await expect(both).toHaveCount(0)

      await activate(rtl)
      await repair('Width', '100%')
      await expect(mobile.getByText('No clipped text')).toBeVisible()
      const saved = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const ids = ['max-width-cut', 'both-axes-cut', 'rtl-cut']
        return engine
          .getTree()
          .children!.filter((node) => ids.includes(node.id))
          .map((node) => node.responsiveStyles)
      })
      expect(saved).toEqual([
        { mobile: { 'max-width': '100%' } },
        { mobile: { width: '100%', height: 'auto' } },
        { mobile: { width: '100%' } },
      ])
      expect(errors).toEqual([])
    })

    test('檢查觸控尺寸，從預覽修正按鈕與獨立連結後重測', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const buttonSize = { 'box-sizing': 'border-box', padding: '0', border: '0' }
        const small = { ...buttonSize, width: '16px', height: '16px' }
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'touch-menu',
              type: 'button',
              name: 'Menu action',
              content: 'Go',
              style: { ...buttonSize, width: '44px', height: '44px' },
              responsiveStyles: { mobile: { width: '30px', height: '22px' } },
            },
            {
              id: 'touch-shortcut',
              type: 'text',
              tagName: 'a',
              name: 'Details shortcut',
              content: 'Info',
              attributes: { href: '#workshop-details' },
              hiddenOn: ['tablet', 'desktop'],
            },
            {
              id: 'touch-copy',
              type: 'section',
              tagName: 'p',
              children: [
                { id: 'touch-copy-before', type: 'text', tagName: 'span', content: 'See the ' },
                {
                  id: 'touch-copy-link',
                  type: 'text',
                  tagName: 'a',
                  name: 'Link inside text',
                  content: 'workshop details',
                  attributes: { href: '#workshop-details' },
                },
                { id: 'touch-copy-after', type: 'text', tagName: 'span', content: ' for dates.' },
              ],
            },
            {
              id: 'touch-exact',
              type: 'button',
              name: 'Exactly 44 pixels',
              content: 'OK',
              style: { ...buttonSize, width: '44px', height: '44px' },
            },
            {
              id: 'touch-disabled',
              type: 'button',
              name: 'Disabled control',
              content: '—',
              style: small,
              attributes: { disabled: '' },
            },
            {
              id: 'touch-aria-disabled',
              type: 'button',
              name: 'ARIA disabled control',
              content: '—',
              style: small,
              attributes: { 'aria-disabled': 'true' },
            },
            {
              id: 'touch-details',
              type: 'section',
              tagName: 'details',
              children: [
                {
                  id: 'touch-details-summary',
                  type: 'text',
                  tagName: 'summary',
                  content: 'Details',
                },
                {
                  id: 'touch-hidden-action',
                  type: 'button',
                  name: 'Action inside closed details',
                  content: '+',
                  style: small,
                },
              ],
            },
            {
              id: 'touch-destination',
              type: 'text',
              tagName: 'h2',
              content: 'Workshop details',
              attributes: { id: 'workshop-details' },
            },
          ],
        })
      })

      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'First', 320, activate)
      await setPreviewWidth(page, 'Second', 600, activate)
      await activate(button(dialog, 'Check layout'))
      const report = page.getByRole('dialog', { name: 'Layout checks' })
      const narrow = report.getByRole('region', { name: 'Mobile · 320 px' })
      const wide = report.getByRole('region', { name: 'Tablet · 600 px' })
      const targets = button(report, 'Touch targets')
      await activate(targets)
      await expect(targets).toHaveAttribute('aria-pressed', 'true')
      await expect(report.getByText(/Suggested size.*44 × 44 px/)).toBeVisible()
      await expect(narrow.getByText('2 undersized · 3 checked')).toBeVisible()
      await expect(wide.getByText('Checked 2 · all meet the suggested size')).toBeVisible()
      await expect(narrow.getByRole('listitem')).toHaveCount(2)
      const menu = button(narrow, 'Edit Menu action')
      const shortcut = button(narrow, 'Edit Details shortcut')
      const locateMenu = button(narrow, 'Locate Menu action in preview')
      await expect(menu).toHaveText('Edit')
      await expect(locateMenu).toHaveText('Locate')
      const editBox = (await menu.boundingBox())!
      const locateBox = (await locateMenu.boundingBox())!
      expect(editBox.height).toBeGreaterThanOrEqual(44)
      expect(editBox.width).toBeGreaterThanOrEqual(44)
      expect(locateBox.x - editBox.x - editBox.width).toBeGreaterThanOrEqual(8)
      await expect(menu).toHaveAttribute(
        'aria-description',
        'Increase the minimum height · 30 × 22 px',
      )
      await expect(shortcut).toHaveAttribute('aria-description', /^Change display before sizing/)
      expect(await report.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await capture(page, info, touch ? 'touch-check-320' : 'touch-check-desktop')
      const touchRows = await downloadLayoutReport(page, report, 'touch', activate, info)
      expect(touchRows.find((row) => row['Component ID'] === 'touch-menu')).toMatchObject({
        'Record type': 'Issue',
        Check: 'Touch targets',
        'Viewport width (px)': '320',
        'Target width (px)': '30',
        'Target height (px)': '22',
        'Size shortfall (px)': '22',
      })

      const settings = page.locator('.sigil-sdk-settings')
      const goBack = button(page, 'Return to touch target check')
      const recheck = narrow.getByRole('group', { name: 'Recheck result' })
      const next = button(recheck, 'Edit next: Details shortcut')
      const minimumHeight = settings.getByLabel('Minimum height', { exact: true })
      await activate(menu)
      await expect(minimumHeight).toBeFocused()
      await minimumHeight.fill('44px')
      await minimumHeight.press('Enter')
      await activate(goBack)
      await expect(targets).toHaveAttribute('aria-pressed', 'true')
      await expect(recheck).toBeFocused()
      await expect(recheck).toContainText('Size shortfall 22 px → 14 px')
      await expect(next).toHaveCount(0)
      await expect(menu).toHaveAttribute(
        'aria-description',
        'Increase the minimum width · 30 × 44 px',
      )
      await activate(menu)
      const minimumWidth = settings.getByLabel('Minimum width', { exact: true })
      await expect(minimumWidth).toBeFocused()
      await minimumWidth.fill('44px')
      await minimumWidth.press('Enter')
      await activate(goBack)
      await expect(recheck).toContainText('No longer flagged at this width')
      await expect(menu).toHaveCount(0)
      if (!touch) {
        await recheck.press('Tab')
        await expect(next).toBeFocused()
      }
      const search = report.getByRole('searchbox', { name: 'Search issues' })
      await search.fill('Menu action')
      await expect(next).toHaveCount(0)
      await search.fill('320px Details')
      await expect(next).toBeVisible()
      await capture(page, info, touch ? 'touch-next-edit-320' : 'touch-next-edit-desktop')
      await activate(next)
      const display = settings.getByLabel('Display', { exact: true })
      await expect(display).toBeFocused()
      await display.selectOption('block')
      await activate(goBack)
      await expect(search).toHaveValue('320px Details')
      await expect(shortcut).toHaveAttribute('aria-description', /^Increase the minimum height/)
      await activate(shortcut)
      await expect(minimumHeight).toBeFocused()
      await minimumHeight.fill('44px')
      await minimumHeight.press('Enter')
      await activate(goBack)
      await expect(narrow.getByText('Checked 3 · all meet the suggested size')).toBeVisible()
      await expect(recheck).toContainText('Details shortcut')
      await expect(next).toHaveCount(0)
      await expect(recheck).toContainText(/Largest shortfall \d+(?:\.\d+)? px → 0 px/)
      const authored = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const children = engine.getTree().children!
        const menu = children.find((node) => node.id === 'touch-menu')!
        const shortcut = children.find((node) => node.id === 'touch-shortcut')!
        return {
          menuBase: [menu.style?.width, menu.style?.height, menu.style?.['min-height']],
          menuMobile: menu.responsiveStyles?.mobile,
          shortcutMobile: shortcut.responsiveStyles?.mobile,
          shortcutHref: shortcut.attributes?.href,
        }
      })
      expect(authored).toEqual({
        menuBase: ['44px', '44px', undefined],
        menuMobile: { width: '30px', height: '22px', 'min-height': '44px', 'min-width': '44px' },
        shortcutMobile: { display: 'block', 'min-height': '44px' },
        shortcutHref: '#workshop-details',
      })
      await capture(page, info, touch ? 'touch-recheck-320' : 'touch-recheck-desktop')
      expect(errors).toEqual([])
    })

    test('recheck continues with a matching issue in the other preview width', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const style = {
          'box-sizing': 'border-box',
          display: 'block',
          width: '96px',
          height: '24px',
          margin: '0',
          padding: '0',
        }
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'mobile-workshop',
              type: 'button',
              name: 'Workshop check-in',
              content: 'Check in',
              style,
              hiddenOn: ['tablet', 'desktop'],
            },
            {
              id: 'locked-workshop',
              type: 'button',
              name: 'Workshop locked',
              content: 'Locked',
              locked: true,
              style,
              hiddenOn: ['tablet', 'desktop'],
            },
            {
              id: 'notice-dismiss',
              type: 'button',
              name: 'Dismiss notice',
              content: 'Dismiss',
              style: { ...style, height: '18px' },
              hiddenOn: ['mobile', 'desktop'],
            },
            {
              id: 'tablet-workshop',
              type: 'button',
              name: 'Workshop schedule',
              content: 'Schedule',
              style,
              hiddenOn: ['mobile', 'desktop'],
            },
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const comparison = compare(page)
      await expect(button(comparison, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'First', 320, activate)
      await setPreviewWidth(page, 'Second', 600, activate)
      await activate(button(comparison, 'Check layout'))
      const report = page.getByRole('dialog', { name: 'Layout checks' })
      const mobile = report.getByRole('region', { name: 'Mobile · 320 px' })
      const tablet = report.getByRole('region', { name: 'Tablet · 600 px' })
      await activate(button(report, 'Touch targets'))
      const search = report.getByRole('searchbox', { name: 'Search issues' })
      const issueScope = report.getByRole('combobox', { name: 'Issue scope' })
      await issueScope.selectOption({ label: 'Unique to one preview' })
      await search.fill('Workshop')
      const minimumHeight = page
        .locator('.sigil-sdk-settings')
        .getByLabel('Minimum height', { exact: true })
      const goBack = button(page, 'Return to touch target check')
      async function fixHeight() {
        await expect(minimumHeight).toBeFocused()
        await minimumHeight.fill('44px')
        await minimumHeight.press('Enter')
        await activate(goBack)
      }
      await activate(button(mobile, 'Edit Workshop check-in'))
      await fixHeight()

      const mobileResult = mobile.getByRole('group', { name: 'Recheck result' })
      const next = button(mobileResult, 'Edit next in Tablet · 600 px: Workshop schedule')
      await expect(mobileResult).toContainText('No longer flagged at this width')
      await expect(mobile.getByText('Workshop locked')).toBeVisible()
      await expect(button(mobile, 'Edit Workshop locked')).toHaveCount(0)
      await expect(next).toBeVisible()
      await search.fill('320px Workshop')
      await expect(next).toHaveCount(0)
      await search.fill('Workshop')
      await expect(next).toBeVisible()
      expect(await report.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await capture(page, info, touch ? 'layout-next-other-320' : 'layout-next-other-desktop')
      await activate(next)
      await expect(canvas(page).locator('[data-sigil-selected="1"]')).toHaveAttribute(
        'data-sigil-id',
        'tablet-workshop',
      )
      await expect
        .poll(() =>
          page
            .locator('.sigil-canvas-iframe')
            .evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth),
        )
        .toBe(600)
      await fixHeight()
      const tabletResult = tablet.getByRole('group', { name: 'Recheck result' })
      await expect(tabletResult).toBeFocused()
      await expect(tabletResult).toContainText('Workshop schedule')
      await expect(tabletResult).toContainText('No longer flagged at this width')
      await expect(search).toHaveValue('Workshop')
      await expect(issueScope).toHaveValue('unique')
      await expect(tablet.getByRole('listitem')).toHaveCount(0)
      await expect(tabletResult.getByRole('button', { name: /^Edit next/ })).toHaveCount(0)
      expect(errors).toEqual([])
    })

    test('從格線重疊檢查進入正確的手機定位工具，修正後回原欄重測', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'overlap-grid',
              type: 'section',
              style: {
                display: 'grid',
                width: '200px',
                'grid-template-columns': '100px 100px',
                'grid-template-rows': '50px 50px',
                gap: '0',
              },
              children: [
                {
                  id: 'pinned-card',
                  type: 'text',
                  tagName: 'div',
                  name: 'Pinned card',
                  content: 'Fixed',
                  style: {
                    'grid-area': '1 / 1 / 2 / 2',
                    width: '100px',
                    height: '50px',
                    margin: '0',
                  },
                },
                {
                  id: 'mobile-lead',
                  type: 'text',
                  tagName: 'div',
                  name: 'Mobile lead',
                  content: 'Moving',
                  style: {
                    'grid-area': '1 / 2 / 2 / 3',
                    width: '100px',
                    height: '50px',
                    margin: '0',
                  },
                  responsiveStyles: { mobile: { 'grid-column': '1 / 2' } },
                },
                {
                  id: 'concealed-card',
                  type: 'text',
                  tagName: 'div',
                  name: 'Concealed card',
                  style: { 'grid-area': '1 / 1 / 2 / 2', visibility: 'hidden' },
                },
                {
                  id: 'second-pinned-card',
                  type: 'text',
                  tagName: 'div',
                  name: 'Second pinned card',
                  content: 'Fixed second row',
                  locked: true,
                  style: {
                    'grid-area': '2 / 1 / 3 / 2',
                    width: '100px',
                    height: '50px',
                    margin: '0',
                  },
                },
                {
                  id: 'second-mobile-lead',
                  type: 'text',
                  tagName: 'div',
                  name: 'Second mobile lead',
                  content: 'Moving second row',
                  style: {
                    'grid-area': '2 / 2 / 3 / 3',
                    width: '100px',
                    height: '50px',
                    margin: '0',
                  },
                  responsiveStyles: { mobile: { 'grid-column': '1 / 2' } },
                },
              ],
            },
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'Second', 320, activate)
      await activate(button(dialog, 'Check layout'))
      const report = page.getByRole('dialog', { name: 'Layout checks' })
      const mobile = report.getByRole('region', { name: 'Mobile · 320 px' })
      const desktop = report.getByRole('region', { name: 'Desktop · 1024 px' })
      const overlaps = button(report, 'Grid overlaps')
      await activate(overlaps)
      await expect(desktop.getByText('Checked 4 items · no overlaps')).toBeVisible()
      await expect(mobile.getByText('4 overlapping items · 4 checked')).toBeVisible()
      const lead = button(mobile, 'Edit Mobile lead')
      await expect(lead).toHaveAttribute('aria-description', 'Overlaps Pinned card · 100 × 50 px')
      await expect(mobile.getByRole('listitem')).toHaveCount(4)
      expect(await report.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      const rows = await downloadLayoutReport(page, report, 'overlap', activate, info)
      expect(rows.find((row) => row['Component ID'] === 'mobile-lead')).toMatchObject({
        'Record type': 'Issue',
        Check: 'Grid overlaps',
        'Viewport width (px)': '320',
        'Overlap width (px)': '100',
        'Overlap height (px)': '50',
        'Shorter overlap edge (px)': '50',
        Finding: 'Overlaps Pinned card',
      })
      await activate(button(mobile, 'Locate Mobile lead in preview'))
      const located = dialog.getByRole('group', { name: 'Located layout issue' })
      await expect(located).toContainText('Overlaps Pinned card')
      await activate(button(located, 'Edit layout issue'))
      const placement = page.getByRole('form', { name: 'Adjust column span', exact: true })
      const start = placement.getByRole('combobox', { name: 'Start column', exact: true })
      await expect(placement).toBeVisible()
      await expect
        .poll(() =>
          page
            .locator('.sigil-canvas-iframe')
            .evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth),
        )
        .toBe(320)
      await start.selectOption({ label: 'Column 2' })
      await activate(button(placement, 'Apply span'))
      await activate(button(page, 'Return to grid overlap check'))
      await expect(overlaps).toHaveAttribute('aria-pressed', 'true')
      const recheck = mobile.getByRole('group', { name: 'Recheck result' })
      await expect(recheck).toContainText('No longer listed as overlapping')
      await expect(lead).toBeHidden()
      await activate(button(recheck, 'Edit next: Second mobile lead'))
      await expect(placement).toBeVisible()
      await start.selectOption({ label: 'Column 2' })
      await activate(button(placement, 'Apply span'))
      await activate(button(page, 'Return to grid overlap check'))
      await expect(recheck).toContainText('Second mobile lead')
      await expect(mobile.getByText('Checked 4 items · no overlaps')).toBeVisible()
      expect(errors).toEqual([])
    })

    test('grid overlap recheck verifies the edited pair while another remains', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const item = (
          id: string,
          name: string,
          style: Record<string, string>,
          locked = false,
        ): SigilDoc['root'] => ({
          id,
          name,
          type: 'text',
          tagName: 'div',
          locked,
          style: { 'grid-area': '1 / 1 / 2 / 2', margin: '0', ...style },
        })
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'recheck-grid',
              type: 'section',
              style: {
                display: 'grid',
                width: '200px',
                'grid-template-columns': '100px 100px',
                'grid-template-rows': '50px',
                gap: '0',
              },
              children: [
                item('moving-card', 'Moving card', { width: '80px', height: '48px' }),
                item('check-in-badge', 'Check-in badge', { width: '20px', height: '18px' }, true),
                item(
                  'wide-strip',
                  'Wide strip',
                  {
                    'grid-area': '1 / 1 / 2 / 3',
                    'align-self': 'end',
                    width: '200px',
                    height: '40px',
                  },
                  true,
                ),
              ],
            },
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'Second', 320, activate)
      await activate(button(dialog, 'Check layout'))
      const report = page.getByRole('dialog', { name: 'Layout checks' })
      const mobile = report.getByRole('region', { name: 'Mobile · 320 px' })
      const desktop = report.getByRole('region', { name: 'Desktop · 1024 px' })
      const search = report.getByRole('searchbox', { name: 'Search issues' })
      await activate(button(report, 'Grid overlaps'))
      await search.fill('320px Moving card')
      const badge = mobile.locator('li').filter({
        has: button(page, 'Locate Check-in badge in preview'),
      })
      await activate(badge.locator('summary'))
      await activate(button(badge.locator('details'), 'Locate Moving card in preview'))
      const located = dialog.getByRole('group', { name: 'Located layout issue' })
      await expect(located).toContainText('Overlap area: 20 × 18 px')
      await activate(button(located, 'Edit layout issue'))
      const placement = page.getByRole('form', { name: 'Adjust column span', exact: true })
      await expect(placement).toBeVisible()
      await placement.getByRole('combobox', { name: 'Start column', exact: true }).selectOption({
        label: 'Column 2',
      })
      await activate(button(placement, 'Apply span'))
      const returnToCheck = button(page, 'Return to grid overlap check')
      await activate(returnToCheck)

      const recheck = mobile.getByRole('group', { name: 'Recheck result' })
      await expect(recheck).toBeFocused()
      await expect(recheck).toContainText('Partner: Check-in badge')
      await expect(recheck).toContainText('This pair no longer overlaps')
      await expect(recheck).toContainText('Overlap area: 20 × 18 px → No overlap listed')
      await expect(recheck).toContainText('Other overlaps: 1')
      await expect(button(mobile, 'Edit Moving card')).toHaveAttribute(
        'aria-description',
        /^Overlaps Wide strip/,
      )
      await expect(recheck).toContainText('Other preview recheck · Desktop · 1024 px')
      await expect(recheck).toContainText('Overlap area: 20 × 18 px')
      await expect(button(recheck, 'Edit next overlap: Wide strip')).toBeVisible()
      expect(await report.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      )
      await capture(page, info, touch ? 'overlap-pair-recheck-320' : 'overlap-pair-recheck-desktop')
      const rows = await downloadLayoutReport(page, report, 'overlap', activate, info)
      expect(rows.find((row) => row['Record type'] === 'Recheck result')).toMatchObject({
        'Component ID': 'moving-card',
        'Shorter overlap edge (px)': '0',
        'Before edit (px)': '18',
        'Overlapping items': '1',
        Finding:
          'Partner: Check-in badge · This pair no longer overlaps · Overlap area: 20 × 18 px → No overlap listed',
      })
      expect(rows.find((row) => row['Record type'] === 'Other preview recheck')).toMatchObject({
        'Overlap width (px)': '20',
        'Overlap height (px)': '18',
      })

      await activate(button(recheck, 'Edit in other preview'))
      await expect(placement).toBeVisible()
      await expect
        .poll(() =>
          page
            .locator('.sigil-canvas-iframe')
            .evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth),
        )
        .toBe(1024)
      await activate(returnToCheck)
      const desktopRecheck = desktop.getByRole('group', { name: 'Recheck result' })
      await expect(desktopRecheck).toContainText('Partner: Check-in badge')
      await expect(desktopRecheck).toContainText('This pair still overlaps')
      await expect(desktopRecheck).toContainText('Overlap area: 20 × 18 px → 20 × 18 px')
      await expect(search).toHaveValue('320px Moving card')
      expect(errors).toEqual([])
    })

    test('grid overlap report expands and locates each overlapping item', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'hero-grid',
              type: 'section',
              style: {
                display: 'grid',
                width: '200px',
                'grid-template-columns': '100px 100px',
                'grid-template-rows': '60px 60px',
                gap: '0',
              },
              children: [
                {
                  id: 'hero-cover',
                  type: 'text',
                  tagName: 'div',
                  name: 'Hero cover',
                  style: {
                    'grid-area': '1 / 1 / 2 / 2',
                    width: '100px',
                    height: '60px',
                    margin: '0',
                  },
                },
                {
                  id: 'title-card',
                  type: 'text',
                  tagName: 'div',
                  name: 'Title card',
                  style: {
                    'grid-area': '1 / 2 / 2 / 3',
                    width: '65px',
                    height: '45px',
                    margin: '0',
                  },
                  responsiveStyles: { mobile: { 'grid-column': '1 / 2' } },
                },
                {
                  id: 'caption-badge',
                  type: 'text',
                  tagName: 'div',
                  name: 'Caption badge',
                  locked: true,
                  style: {
                    'grid-area': '2 / 2 / 3 / 3',
                    'justify-self': 'end',
                    width: '32px',
                    height: '20px',
                    margin: '0',
                  },
                  responsiveStyles: { mobile: { 'grid-area': '1 / 1 / 2 / 2' } },
                },
              ],
            },
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'Second', 320, activate)
      await activate(button(dialog, 'Check layout'))
      const report = page.getByRole('dialog', { name: 'Layout checks' })
      const mobile = report.getByRole('region', { name: 'Mobile · 320 px' })
      const desktop = report.getByRole('region', { name: 'Desktop · 1024 px' })
      await activate(button(report, 'Grid overlaps'))
      await expect(desktop.getByText('Checked 3 items · no overlaps')).toBeVisible()
      await expect(mobile.getByText('3 overlapping items · 3 checked')).toBeVisible()
      const cover = mobile.locator('li').filter({ has: button(page, 'Edit Hero cover') })
      const partners = cover.locator('details')
      await expect(partners).toHaveJSProperty('open', false)
      await expect(partners.locator('summary')).toHaveText('Overlapping items (2)')
      await activate(partners.locator('summary'))
      await expect(partners.getByText('65 × 45 px', { exact: true })).toBeVisible()
      await expect(partners.getByText('32 × 20 px', { exact: true })).toBeVisible()
      await expect(partners.locator('dt')).toHaveText([/Title card/, /Caption badge/])

      const search = report.getByRole('searchbox', { name: 'Search issues' })
      await search.fill('320px Hero cover Title card Caption badge')
      await expect(mobile.getByRole('listitem')).toHaveCount(1)
      await expect(partners).toHaveJSProperty('open', true)
      const locateCaption = button(partners, 'Locate Caption badge in preview')
      await locateCaption.scrollIntoViewIfNeeded()
      await expect(locateCaption).toBeInViewport()
      expect(await report.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      )
      await capture(page, info, touch ? 'overlap-partners-320' : 'overlap-partners-desktop')
      const rows = await downloadLayoutReport(page, report, 'overlap', activate, info)
      expect(rows.find((row) => row['Component ID'] === 'hero-cover')).toMatchObject({
        Finding: 'Overlaps Title card',
        'Overlapping items': '2',
        'Overlap width (px)': '65',
        'Overlap height (px)': '45',
      })

      await activate(locateCaption)
      const located = dialog.getByRole('group', { name: 'Located layout issue' })
      await expect(located).toContainText('Caption badge')
      await expect(located).toContainText('Overlap area: 32 × 20 px')
      await expect(button(located, 'Edit layout issue')).toBeHidden()
      const mobileFrame = pane(dialog, 1).contentFrame()
      await expect(mobileFrame.locator('[data-sigil-layout-issue-target]')).toHaveAttribute(
        'data-sigil-id',
        'caption-badge',
      )
      await expect(mobileFrame.locator('[data-sigil-layout-overlap-partner]')).toHaveAttribute(
        'data-sigil-id',
        'hero-cover',
      )
      const marker = dialog.locator('[data-sigil-layout-overlap-region]:visible')
      await expect(marker).toHaveCount(1)
      const matchesIntersection = () =>
        marker.evaluate((element) => {
          const frame = element.parentElement!.querySelector('iframe')!
          const first = frame
            .contentDocument!.querySelector('[data-sigil-layout-issue-target]')!
            .getBoundingClientRect()
          const second = frame
            .contentDocument!.querySelector('[data-sigil-layout-overlap-partner]')!
            .getBoundingClientRect()
          const outer = frame.getBoundingClientRect()
          const scale = outer.width / frame.clientWidth
          const expected = [
            outer.left + Math.max(first.left, second.left) * scale,
            outer.top + Math.max(first.top, second.top) * scale,
            (Math.min(first.right, second.right) - Math.max(first.left, second.left)) * scale,
            (Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top)) * scale,
          ]
          const rect = element.getBoundingClientRect()
          return [rect.left, rect.top, rect.width, rect.height].every(
            (reading, index) => Math.abs(reading - expected[index]!) < 0.5,
          )
        })
      await expect.poll(matchesIntersection).toBe(true)
      await activate(button(dialog, 'Actual size'))
      await expect(marker).toHaveCSS('width', '32px')
      await expect.poll(matchesIntersection).toBe(true)
      await capture(page, info, touch ? 'overlap-region-320' : 'overlap-region-desktop')
      await activate(button(located, 'Back to check results'))
      await expect(search).toHaveValue('320px Hero cover Title card Caption badge')
      await expect(mobile.getByRole('listitem')).toHaveCount(1)
      await expect(locateCaption).toBeFocused()
      expect(errors).toEqual([])
    })

    test('overlap comparisons show added, missing and resized partners', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const card = (
          id: string,
          name: string,
          style: Record<string, string>,
          mobile?: Record<string, string>,
        ): SigilDoc['root'] => ({
          id,
          name,
          type: 'text',
          tagName: 'div',
          style: { 'grid-area': '1 / 1 / 2 / 2', margin: '0', ...style },
          responsiveStyles: mobile ? { mobile } : undefined,
        })
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'poster-grid',
              type: 'section',
              style: {
                display: 'grid',
                width: '200px',
                'grid-template-columns': '100px 100px',
                'grid-template-rows': '1800px',
                gap: '0',
              },
              children: [
                card('poster-cover', 'Poster cover', { width: '100px', height: '1800px' }),
                card('poster-heading', 'Poster heading', { width: '64px', height: '44px' }),
                card(
                  'size-stamp',
                  'Size stamp',
                  {
                    width: '25px',
                    height: '20px',
                    'align-self': 'end',
                    'justify-self': 'end',
                  },
                  { width: '31px' },
                ),
                card(
                  'old-ribbon',
                  'Old ribbon',
                  {
                    width: '30px',
                    height: '18px',
                    'align-self': 'end',
                  },
                  { 'grid-column': '2 / 3' },
                ),
                card(
                  'new-label',
                  'New label',
                  {
                    width: '34px',
                    height: '18px',
                    'align-self': 'end',
                    'grid-column': '2 / 3',
                  },
                  { 'grid-column': '1 / 2' },
                ),
              ],
            },
          ],
        })
      })

      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const comparison = compare(page)
      await expect(button(comparison, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'Second', 320, activate)
      await activate(button(comparison, 'Check layout'))
      const report = page.getByRole('dialog', { name: 'Layout checks' })
      const mobile = report.getByRole('region', { name: 'Mobile · 320 px' })
      const desktop = report.getByRole('region', { name: 'Desktop · 1024 px' })
      await activate(button(report, 'Grid overlaps'))
      const scope = report.getByRole('combobox', { name: 'Issue scope' })
      await scope.selectOption({ label: 'Different measurements' })
      await expect(mobile.getByRole('listitem')).toHaveCount(2)
      await expect(desktop.getByRole('listitem')).toHaveCount(2)
      const cover = mobile.locator('li').filter({ has: button(page, 'Edit Poster cover') })
      const differences = cover.locator('details')
      await expect(differences.locator('summary')).toHaveText('Overlap differences')
      await activate(differences.locator('summary'))
      await expect(differences.locator('dt')).toHaveCount(3)
      await expect(differences.getByText('Poster heading', { exact: true })).toHaveCount(0)
      const difference = (name: string) =>
        differences.locator('dl > div').filter({ has: page.locator('dt', { hasText: name }) })
      await expect(difference('Size stamp')).toContainText('Here: 31 × 20 px')
      await expect(difference('Size stamp')).toContainText('Other: 25 × 20 px')
      await expect(difference('Old ribbon')).toContainText('Here: No overlap listed')
      await expect(difference('Old ribbon')).toContainText('Other: 30 × 18 px')
      await expect(difference('New label')).toContainText('Here: 34 × 18 px')
      await expect(difference('New label')).toContainText('Other: No overlap listed')
      await differences.locator('summary').scrollIntoViewIfNeeded()
      await capture(page, info, touch ? 'overlap-differences-320' : 'overlap-differences-desktop')
      expect(await report.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      )

      const search = report.getByRole('searchbox', { name: 'Search issues' })
      await search.fill('320px Old ribbon')
      await expect(mobile.getByRole('listitem')).toHaveCount(1)
      await expect(differences).toHaveJSProperty('open', true)
      const rows = await downloadLayoutReport(page, report, 'overlap', activate, info)
      expect(rows.find((row) => row['Component ID'] === 'poster-cover')).toMatchObject({
        Finding: 'Overlaps Poster heading · Overlap partners or dimensions differ',
        'Viewport width (px)': '320',
        'Overlapping items': '3',
      })
      await activate(button(differences, 'Locate Old ribbon in Desktop · 1024 px'))
      const located = comparison.getByRole('group', { name: 'Located layout issue' })
      await expect(located).toContainText('Old ribbon')
      await expect(located).toContainText('Desktop · 1024 px')
      await activate(button(located, 'Back to check results'))
      await expect(search).toHaveValue('320px Old ribbon')
      await expect(scope).toHaveValue('different')
      await expect(button(differences, 'Locate Old ribbon in Desktop · 1024 px')).toBeFocused()

      await search.fill('320px Size stamp')
      const stamp = mobile.locator('li').filter({ has: button(page, 'Edit Size stamp') })
      const stampPartners = stamp.locator('details')
      await activate(stampPartners.locator('summary'))
      await activate(button(stampPartners, 'Locate Poster cover in preview'))
      await expect(located).toContainText('Overlaps Size stamp')
      await expect(located).toContainText('Overlap area: 31 × 20 px')
      const marker = comparison.locator('[data-sigil-layout-overlap-region]:visible')
      await expect(marker).toHaveCount(1)
      const mobileScroll = () =>
        pane(comparison, 1).evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.scrollY)
      await expect.poll(mobileScroll).toBeGreaterThan(1000)
      await expect(
        pane(comparison, 1).contentFrame().locator('[data-sigil-layout-overlap-partner]'),
      ).toHaveAttribute('data-sigil-id', 'size-stamp')
      await activate(button(located, 'Compare other preview'))
      await expect(marker).toHaveCount(2)
      await expect(located).toContainText('Desktop · 1024 px · Overlap area: 25 × 20 px')
      await activate(button(located, 'Back to reading position'))
      await expect(marker).toHaveCount(0)
      await expect.poll(mobileScroll).toBe(0)
      expect(errors).toEqual([])
    })

    test('量測兩個手機寬度的實際元件外框與可見狀態', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&compare-heading-visibility')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'size-sample',
              type: 'button',
              name: 'Workshop register',
              content: 'Reserve a place',
              style: {
                'box-sizing': 'border-box',
                width: '50vw',
                height: 'calc(10vw + 8px)',
                'font-size': '5vw',
                'line-height': '1.5',
                'letter-spacing': '0.2vw',
              },
            },
            {
              id: 'wide-sample',
              type: 'section',
              name: 'Extra information',
              className: 'long-trip',
              style: { width: '180px', height: '48px' },
            },
            {
              id: 'size-details',
              type: 'section',
              tagName: 'details',
              children: [
                {
                  id: 'size-summary',
                  type: 'text',
                  tagName: 'summary',
                  content: 'Details',
                },
                {
                  id: 'disclosure-sample',
                  type: 'button',
                  name: 'Contact the host',
                  content: 'Contact',
                  style: { 'box-sizing': 'border-box', width: '120px', height: '44px' },
                },
              ],
            },
            {
              id: 'boxless-sample',
              type: 'section',
              name: 'Contact group',
              style: { display: 'contents' },
              children: [{ id: 'boxless-text', type: 'text', content: 'Office hours' }],
            },
          ],
        })
      })
      const authored = await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON(),
      )
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'First', 320, activate)
      await setPreviewWidth(page, 'Second', 420, activate)
      await activate(button(dialog, 'Select component to edit'))

      const finder = page.getByRole('dialog', { name: 'Find a component to edit' })
      const input = finder.getByRole('combobox')
      const measure = button(dialog, 'Compare component size')
      const sizes = page.getByRole('dialog', { name: 'Compare component size' })
      const close = button(sizes, 'Close')
      const typography = button(sizes, 'Typography')
      const first = sizes.getByRole('row', { name: /^First preview/ })
      const second = sizes.getByRole('row', { name: /^Second preview/ })
      const difference = sizes.getByRole('row', { name: /^Difference/ })
      async function locate(id: string) {
        await activate(button(dialog, 'Find a component'))
        await input.fill('420px ' + id)
        const result = finder.getByRole('option')
        await expect(result).toHaveCount(1)
        await activate(button(finder, 'Locate in preview'))
        await activate(touch ? result : input)
        await expect(finder).toBeHidden()
        await expect(measure).toBeEnabled()
      }
      async function verifySizes() {
        await expect(first.getByRole('cell')).toHaveText(['160 px', '40 px'])
        await expect(second.getByRole('cell')).toHaveText(['210 px', '50 px'])
        await expect(difference.getByRole('cell')).toHaveText(['+50 px', '+10 px'])
      }

      await locate('size-sample')
      await activate(measure)
      await expect(close).toBeFocused()
      await expect(sizes.getByText('Workshop register', { exact: true })).toBeVisible()
      await expect(first).toContainText('320 px')
      await expect(second).toContainText('420 px')
      await verifySizes()
      await activate(sizes.getByText('Try dimensions', { exact: true }))
      const styleDevice = sizes.getByRole('combobox', { name: 'Style device' })
      await expect(styleDevice.getByRole('option')).toHaveText(['Mobile · 320 / 420 px'])
      await sizes.getByRole('textbox', { name: 'CSS value' }).fill('200px')
      await activate(button(sizes, 'Preview dimensions'))
      await expect(first.getByRole('cell')).toHaveText(['200 px', '40 px'])
      await expect(second.getByRole('cell')).toHaveText(['200 px', '50 px'])
      await activate(button(sizes, 'Discard trial'))
      await verifySizes()
      const hasHorizontalOverflow = await sizes.evaluate((el) => el.scrollWidth > el.clientWidth)
      expect(hasHorizontalOverflow).toBe(false)
      await capture(page, info, touch ? 'measure-component-320' : 'measure-component-desktop')
      await activate(typography)
      const sampleSpacing = (index: number) =>
        pane(dialog, index).evaluate((frame: HTMLIFrameElement) => {
          const doc = frame.contentDocument!
          return Number.parseFloat(
            doc.defaultView!.getComputedStyle(doc.querySelector('[data-sigil-id="size-sample"]')!)
              .letterSpacing,
          )
        })
      const [firstSpacing, secondSpacing] = await Promise.all([sampleSpacing(0), sampleSpacing(1)])
      expect(firstSpacing).toBeCloseTo(0.64, 1)
      expect(secondSpacing).toBeCloseTo(0.84, 1)
      const firstSpacingLabel = `${firstSpacing.toFixed(2)} px`
      const secondSpacingLabel = `${secondSpacing.toFixed(2)} px`
      await expect(first.getByRole('cell')).toHaveText(['16 px', '24 px', firstSpacingLabel])
      await expect(second.getByRole('cell')).toHaveText(['21 px', '31.5 px', secondSpacingLabel])
      await expect(difference.getByRole('cell')).toHaveText(['+5 px', '+7.5 px', '+0.2 px'])
      expect(await sizes.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false)
      await capture(page, info, touch ? 'measure-typography-320' : 'measure-typography-desktop')
      if (touch) await activate(close)
      else await close.press('Escape')
      await expect(sizes).toBeHidden()
      await expect(dialog).toBeVisible()
      await expect(measure).toBeFocused()

      const viewControls = button(dialog, 'Preview controls')
      if (touch) await activate(viewControls)
      await activate(button(dialog, 'Actual size'))
      if (touch) await activate(viewControls)
      await activate(measure)
      await verifySizes()
      await activate(close)
      if (touch) await activate(viewControls)
      await activate(button(dialog, 'Fit to panel'))
      if (touch) await activate(viewControls)
      await locate('wide-sample')
      await activate(measure)
      await expect(first.getByRole('cell')).toHaveText('Hidden at this width')
      await expect(first.getByRole('button')).toHaveCount(0)
      await expect(second.getByRole('cell')).toHaveText(['180 px', '48 px'])
      await expect(difference).toHaveCount(0)
      await capture(page, info, touch ? 'measure-hidden-320' : 'measure-hidden-desktop')
      await activate(close)

      await locate('disclosure-sample')
      await activate(measure)
      await expect(first.getByRole('cell')).toHaveText('In a collapsed section')
      await expect(second.getByRole('cell')).toHaveText(['120 px', '44 px'])
      await expect(difference).toHaveCount(0)
      await activate(close)
      expect(
        await pane(dialog, 0).evaluate((frame: HTMLIFrameElement) =>
          frame
            .contentDocument!.querySelector('[data-sigil-id="size-details"]')!
            .hasAttribute('open'),
        ),
      ).toBe(false)

      await locate('boxless-sample')
      await activate(measure)
      await expect(first.getByRole('cell')).toHaveText('Component has no box')
      await expect(second.getByRole('cell')).toHaveText('Component has no box')
      await expect(sizes.locator('[data-edit-bounds]')).toHaveCount(0)
      await expect(difference).toHaveCount(0)
      await activate(close)
      await activate(button(dialog, 'Back to reading position'))
      await activate(button(dialog, 'Focus second preview'))
      await activate(button(dialog, 'Select component to edit'))
      await locate('size-sample')
      await activate(measure)
      await expect(first).toHaveCount(0)
      await expect(second.getByRole('cell')).toHaveText(['210 px', '50 px'])
      await expect(difference).toHaveCount(0)
      expect(
        await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON()),
      ).toEqual(authored)

      await activate(close)
      await activate(button(dialog, 'Select component to edit'))
      await activate(button(dialog, 'Show both previews'))
      await activate(button(dialog, 'Select component to edit'))
      await locate('size-sample')
      await activate(measure)
      await activate(typography)
      await activate(button(sizes, 'Edit font size · Second preview'))
      await expect(dialog).toBeHidden()
      const editor = page.locator('.sigil-sdk-settings')
      const fontSize = editor.getByLabel('Font size', { exact: true })
      await expect(fontSize).toBeFocused()
      const liveTitle = canvas(page).locator('[data-sigil-id="size-sample"]')
      await expect(liveTitle).toHaveCSS('font-size', '21px')
      await fontSize.fill('6vw')
      await fontSize.press('Enter')
      await expect
        .poll(() => liveTitle.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize)))
        .toBeCloseTo(25.2, 3)
      await activate(button(page, 'Return to device comparison'))
      await expect(sizes).toBeVisible()
      await expect(typography).toHaveAttribute('aria-pressed', 'true')
      await expect(first).toContainText('320 px')
      await expect(second).toContainText('420 px')
      await expect(first.getByRole('cell')).toHaveText(['19.2 px', '28.8 px', firstSpacingLabel])
      await expect(second.getByRole('cell')).toHaveText(['25.2 px', '37.8 px', secondSpacingLabel])
      await expect(difference.getByRole('cell')).toHaveText(['+6 px', '+9 px', '+0.2 px'])
      await activate(button(sizes, 'Edit letter spacing · Second preview · ' + secondSpacingLabel))
      await expect(dialog).toBeHidden()
      const letterSpacing = editor.getByLabel('Letter spacing', { exact: true })
      await expect(letterSpacing).toBeFocused()
      await expect
        .poll(() =>
          liveTitle.evaluate((el) => Number.parseFloat(getComputedStyle(el).letterSpacing)),
        )
        .toBeCloseTo(secondSpacing, 3)
      await letterSpacing.fill('-0.75px')
      await letterSpacing.press('Enter')
      await expect(liveTitle).toHaveCSS('letter-spacing', '-0.75px')
      await activate(button(page, 'Return to device comparison'))
      await expect(sizes).toBeVisible()
      await expect(typography).toHaveAttribute('aria-pressed', 'true')
      await expect(first.getByRole('cell')).toHaveText(['19.2 px', '28.8 px', '-0.75 px'])
      await expect(second.getByRole('cell')).toHaveText(['25.2 px', '37.8 px', '-0.75 px'])
      await expect(difference.getByRole('cell')).toHaveText(['+6 px', '+9 px', '0 px'])
      expect(errors).toEqual([])
    })

    test('整頁換行差異可搜尋、下載並從排版編輯返回重測', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const textStyles = {
          width: '210px',
          'font-family': 'monospace',
          'font-size': '16px',
          'line-height': '24px',
        }
        const mobile = { mobile: { width: '160px' } }
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'wrap-card',
              type: 'text',
              tagName: 'h2',
              name: 'Visit agenda',
              content: 'Travel Museum Lunch',
              attributes: { id: 'visit-agenda' },
              style: textStyles,
              responsiveStyles: mobile,
            },
            {
              id: 'wrap-description',
              type: 'text',
              tagName: 'p',
              name: 'Trip notes',
              content: 'AAAAAA BBBBBB CCCCCC DDDDDD EEEEEE FFFFFF GGGGGG HHHHHH IIIIII',
              style: textStyles,
              responsiveStyles: mobile,
            },
            { id: 'stable-button', type: 'button', name: 'Register', content: 'Register' },
            {
              id: 'desktop-only-copy',
              type: 'text',
              tagName: 'p',
              name: 'Desktop-only instructions',
              content: 'Desktop only',
              hiddenOn: ['mobile'],
            },
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      const checkLayout = button(dialog, 'Check layout')
      await expect(checkLayout).toBeEnabled()
      await activate(checkLayout)
      const report = page.getByRole('dialog', { name: 'Layout checks', exact: true })
      const wraps = button(report, 'Wrapping differences')
      await activate(wraps)
      const results = report.getByRole('table', { name: 'Wrapping differences' })
      const search = report.getByRole('searchbox', { name: 'Search text components' })
      await expect(report.getByText('2 of 3 components wrap differently.')).toBeVisible()
      await expect(results.getByRole('row').nth(1)).toContainText('Trip notes')
      await expect(results.getByRole('row').nth(2)).toContainText('Visit agenda')
      await expect(results.getByText('Register')).toHaveCount(0)
      await capture(page, info, touch ? 'text-wrapping-report-320' : 'text-wrapping-report-desktop')
      await search.fill('museum 375px')
      await expect(results.getByRole('row')).toHaveCount(3)
      const compareNotes = button(results, 'Compare typography for Trip notes')
      await expect(compareNotes).toHaveAttribute('aria-description', 'Travel Museum Lunch')
      await search.fill('museum visit-agenda 375px')
      await expect(results.getByRole('row')).toHaveCount(2)
      const tsv = await downloadLayoutReport(page, report, 'wrap', activate, info)
      expect(tsv).toEqual([
        {
          'Component ID': 'wrap-card',
          Component: 'Visit agenda',
          'Desktop · 1024 px': '1',
          'Mobile · 375 px': '2',
          'Line count difference': '1',
          Text: 'Travel Museum Lunch',
          'Component path': '#visit-agenda',
          'First viewport height (px)': expect.stringMatching(/^[1-9]\d*$/),
          'Second viewport height (px)': expect.stringMatching(/^[1-9]\d*$/),
        },
      ])
      const breakpoint = report.getByRole('combobox', { name: 'Compare breakpoint' })
      await breakpoint.selectOption('mobile')
      await expect(report.getByText('No matching wrapping differences.')).toBeVisible()
      await breakpoint.selectOption('')
      await expect(results.getByRole('columnheader', { name: 'Mobile · 375 px' })).toBeVisible()
      const compareText = button(results, 'Compare typography for Visit agenda')
      if (!touch) {
        await search.press('ArrowDown')
        await expect(compareText).toBeFocused()
      }
      await activate(compareText)
      const measures = page.getByRole('dialog', { name: 'Compare component size' })
      await expect(button(measures, 'Typography')).toHaveAttribute('aria-pressed', 'true')
      await expect(
        measures.getByRole('region', { name: 'Line layout' }).getByText('2 lines'),
      ).toBeVisible()
      await activate(button(measures, 'Close'))
      await expect(compareText).toBeFocused()
      await activate(compareText)
      await activate(button(measures, 'Edit wrapping · Second preview'))
      const whitespace = page
        .locator('.sigil-sdk-settings')
        .getByLabel('Whitespace and wrapping', { exact: true })
      await expect(whitespace).toBeFocused()
      await whitespace.selectOption('nowrap')
      await activate(button(page, 'Return to device comparison'))
      await expect(
        measures.getByRole('region', { name: 'Line layout' }).getByText('1 line'),
      ).toHaveCount(2)
      await activate(button(measures, 'Close'))
      await expect(wraps).toHaveAttribute('aria-pressed', 'true')
      await expect(search).toHaveValue('museum visit-agenda 375px')
      await expect(search).toBeFocused()
      await expect(report.getByText('No matching wrapping differences.')).toBeVisible()
      await search.fill('')
      await expect(report.getByText('1 of 3 components wrap differently.')).toBeVisible()
      await expect(results.getByRole('row').nth(1)).toContainText('Trip notes')
      expect(errors).toEqual([])
    })

    test('整頁字級與行高差異可匯出並從行高編輯返回重測', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'type-schedule',
              type: 'text',
              tagName: 'p',
              name: 'Schedule',
              content: 'Schedule',
              style: { 'font-size': '16px', 'line-height': '1.5' },
              responsiveStyles: { mobile: { 'font-size': '24px' } },
            },
            {
              id: 'type-venue',
              type: 'text',
              tagName: 'p',
              name: 'Venue',
              content: 'Venue',
              style: { 'font-size': '16px', 'line-height': 'normal' },
              responsiveStyles: { mobile: { 'font-size': '18px', 'line-height': '20px' } },
            },
            {
              id: 'type-address',
              type: 'text',
              tagName: 'p',
              name: 'Address',
              content: 'Address',
              style: { 'font-size': '16px', 'line-height': '24px' },
            },
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const checkLayout = button(compare(page), 'Check layout')
      await expect(checkLayout).toBeEnabled()
      await activate(checkLayout)
      const report = page.getByRole('dialog', { name: 'Layout checks', exact: true })
      await activate(button(report, 'Wrapping differences'))
      await expect(
        report.getByText('All 3 measured components have the same line count.'),
      ).toBeVisible()
      const metric = report.getByRole('combobox', { name: 'Text measurement' })
      const search = report.getByRole('searchbox', { name: 'Search text components' })
      await metric.selectOption('fontSize')
      const fonts = report.getByRole('table', { name: 'Font size differences', exact: true })
      await expect(fonts.getByRole('row').nth(1).getByRole('cell')).toHaveText([
        'Schedule',
        '16 px',
        '24 px',
      ])
      await expect(fonts.getByRole('row').nth(2).getByRole('cell')).toHaveText([
        'Venue',
        '16 px',
        '18 px',
      ])
      await search.fill('schedule 375px')
      const fontTsv = await downloadLayoutReport(page, report, 'font-size', activate, info)
      expect(fontTsv).toEqual([
        {
          'Component ID': 'type-schedule',
          Component: 'Schedule',
          'Desktop · 1024 px · Font size differences (px)': '16',
          'Mobile · 375 px · Font size differences (px)': '24',
          'Font size difference (px)': '8',
          Text: 'Schedule',
          'Component path': '',
          'First viewport height (px)': expect.stringMatching(/^[1-9]\d*$/),
          'Second viewport height (px)': expect.stringMatching(/^[1-9]\d*$/),
        },
      ])
      await metric.selectOption('lineHeight')
      await expect(search).toHaveValue('schedule 375px')
      await expect(report.getByText('1 of 2 measured components differ.')).toBeVisible()
      const heights = report.getByRole('table', { name: 'Line height differences', exact: true })
      await expect(heights.getByRole('row').nth(1).getByRole('cell')).toHaveText([
        'Schedule',
        '24 px',
        '36 px',
      ])
      await capture(
        page,
        info,
        touch ? 'line-height-differences-320' : 'line-height-differences-desktop',
      )
      const lineTsv = await downloadLayoutReport(page, report, 'line-height', activate, info)
      expect(lineTsv[0]).toMatchObject({ 'Line height difference (px)': '12' })
      await activate(button(heights, 'Compare typography for Schedule'))
      const measures = page.getByRole('dialog', { name: 'Compare component size' })
      await activate(button(measures, 'Edit line height · Second preview'))
      const lineHeight = page
        .locator('.sigil-sdk-settings')
        .getByLabel('Line height', { exact: true })
      await expect(lineHeight).toBeFocused()
      await lineHeight.fill('24px')
      await lineHeight.press('Enter')
      await activate(button(page, 'Return to device comparison'))
      await activate(button(measures, 'Close'))
      await expect(metric).toHaveValue('lineHeight')
      await expect(search).toHaveValue('schedule 375px')
      await expect(search).toBeFocused()
      await expect(report.getByText('All 2 measured components have the same value.')).toBeVisible()
      await metric.selectOption('fontSize')
      await expect(fonts.getByRole('cell', { name: '24 px', exact: true })).toBeVisible()
      expect(errors).toEqual([])
    })

    test('可在文字差異明細跨批次逐筆查看並接續編輯', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const samples = Array.from({ length: 13 }, (_, index) => ({
          id: `difference-${index + 1}`,
          type: 'text',
          tagName: 'p',
          name: `Review ${index + 1}`,
          content: `Sample ${index + 1}`,
          attributes: { id: `review-${index + 1}` },
          style: { 'font-size': '16px' },
          responsiveStyles: { mobile: { 'font-size': `${32 - index}px` } },
        }))
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'excluded-difference',
              type: 'text',
              tagName: 'p',
              name: 'Other result',
              content: 'Other',
              style: { 'font-size': '16px' },
              responsiveStyles: { mobile: { 'font-size': '40px' } },
            },
            ...samples,
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const checkLayout = button(compare(page), 'Check layout')
      await expect(checkLayout).toBeEnabled()
      await activate(checkLayout)
      const report = page.getByRole('dialog', { name: 'Layout checks', exact: true })
      await activate(button(report, 'Wrapping differences'))
      await report.getByRole('combobox', { name: 'Text measurement' }).selectOption('fontSize')
      const search = report.getByRole('searchbox', { name: 'Search text components' })
      await search.fill('review 375px')
      const results = report.getByRole('table', { name: 'Font size differences' })
      const row12 = button(results, 'Compare typography for Review 12')
      const row13 = button(results, 'Compare typography for Review 13')
      await expect(row13).toHaveCount(0)
      await activate(row12)
      const measures = page.getByRole('dialog', { name: 'Compare component size' })
      const navigation = measures.getByRole('group', { name: 'Text difference results' })
      const next = button(navigation, 'Next')
      const previous = button(navigation, 'Previous')
      await expect(navigation.getByText('12 of 13')).toBeVisible()
      await expect(measures.locator('.sigil-compare-size-name')).toContainText('#review-12')
      const trial = measures.getByRole('combobox', { name: 'Try wrapping · First preview' })
      await trial.selectOption('balance')
      await expect(next).toBeDisabled()
      await expect(previous).toBeDisabled()
      await expect(button(measures, 'Locate in previews')).toBeDisabled()
      await activate(button(measures, 'Discard trial'))
      await expect(next).toBeEnabled()
      await activate(next)
      await expect(navigation.getByText('13 of 13')).toBeVisible()
      await expect(next).toBeDisabled()
      await expect(measures.locator('.sigil-compare-size-name')).toBeFocused()
      await expect(measures.locator('.sigil-compare-size-name')).toContainText('Review 13')
      await capture(
        page,
        info,
        touch ? 'text-difference-navigation-320' : 'text-difference-navigation-desktop',
      )
      await activate(previous)
      await expect(previous).toBeFocused()
      await expect(navigation.getByText('12 of 13')).toBeVisible()
      await activate(next)
      await activate(button(measures, 'Close'))
      await expect(row13).toBeFocused()
      await expect(row13).toBeInViewport()
      await expect(search).toHaveValue('review 375px')

      await activate(row12)
      await activate(button(measures, 'Edit font size · Second preview'))
      const fontSize = page.locator('.sigil-sdk-settings').getByLabel('Font size', { exact: true })
      await expect(fontSize).toBeFocused()
      await fontSize.fill('21.5px')
      await fontSize.press('Enter')
      await activate(button(page, 'Return to device comparison'))
      await expect(navigation.getByText('12 of 13')).toBeVisible()
      await expect(measures.getByRole('cell', { name: '21.5 px', exact: true })).toBeVisible()
      await activate(button(measures, 'Close'))
      await expect(row12).toBeFocused()
      await expect(row13).toBeVisible()
      await activate(row13)
      await expect(navigation.getByText('13 of 13')).toBeVisible()
      await activate(button(measures, 'Close'))
      await expect(row13).toBeFocused()
      expect(errors).toEqual([])
    })

    test('可從文字差異定位兩欄並返回原明細與閱讀位置', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const original = await page.evaluate(() => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        const { engine } = editor
        engine.update(engine.getTree().id, {
          children: [
            { id: 'before-difference', type: 'section', style: { 'min-height': '1500px' } },
            {
              id: 'preview-difference',
              type: 'text',
              tagName: 'p',
              name: 'Ticket instructions',
              content: 'Ticket instructions',
              attributes: { id: 'ticket-instructions' },
              style: { 'font-size': '16px', 'line-height': '24px' },
              responsiveStyles: { mobile: { 'line-height': '34px' } },
            },
            { id: 'after-difference', type: 'section', style: { 'min-height': '1500px' } },
          ],
        })
        return editor.toJSON()
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      const layout = button(dialog, 'Check layout')
      await expect(layout).toBeEnabled()
      const frames = [pane(dialog, 0), pane(dialog, 1)]
      const first = dialog.getByRole('region', { name: /^First preview device/ })
      const second = dialog.getByRole('region', { name: /^Second preview device/ })
      const selector = '#ticket-instructions'
      const readPositions = () =>
        Promise.all(
          frames.map((frame) =>
            frame.evaluate((element: HTMLIFrameElement) => element.contentWindow!.scrollY),
          ),
        )
      const scrollError = async (expected: readonly number[]) =>
        Math.max(
          ...(await readPositions()).map((offset, index) => Math.abs(offset - expected[index]!)),
        )
      const marker = (frame: Locator) =>
        frame.contentFrame().locator('[data-sigil-layout-issue-target]')
      for (const [index, frame] of frames.entries())
        await frame.evaluate(
          (element: HTMLIFrameElement, offset) => {
            element.contentWindow!.scrollTo(0, offset)
          },
          120 + index * 100,
        )
      await expect.poll(() => scrollError([120, 220])).toBeLessThan(1)
      const beforeJump = await readPositions()
      await activate(layout)
      const report = page.getByRole('dialog', { name: 'Layout checks', exact: true })
      await activate(button(report, 'Wrapping differences'))
      const metric = report.getByRole('combobox', { name: 'Text measurement' })
      await metric.selectOption('lineHeight')
      const search = report.getByRole('searchbox', { name: 'Search text components' })
      await search.fill('ticket 375px')
      await activate(button(report, 'Compare typography for Ticket instructions'))
      const detail = page.getByRole('dialog', { name: 'Compare component size' })
      const locate = button(detail, 'Locate in previews')
      await activate(locate)
      await expect(detail).toBeHidden()
      await expect(report).toBeHidden()
      const location = dialog.getByRole('group', { name: 'Located text difference' })
      await expect(location).toContainText('Ticket instructions · #ticket-instructions')
      await expect(first).toBeFocused()
      for (const frame of frames)
        await expect(marker(frame)).toHaveAttribute('id', 'ticket-instructions')
      await point(frames[0]!, selector)
      const other = button(location, 'Go to other preview')
      await activate(other)
      await expect(second).toBeFocused()
      await expect(location).toContainText('Viewing Mobile · 375 px')
      await point(frames[1]!, selector)
      await capture(
        page,
        info,
        touch ? 'text-difference-location-320' : 'text-difference-location-desktop',
      )

      const backToChecks = button(location, 'Back to text difference')
      await activate(backToChecks)
      await expect(detail.locator('.sigil-compare-size-name')).toContainText('Ticket instructions')
      await expect(detail.getByRole('cell', { name: '34 px', exact: true })).toBeVisible()
      await activate(button(detail, 'Close'))
      await expect(metric).toHaveValue('lineHeight')
      await expect(search).toHaveValue('ticket 375px')
      await activate(button(report, 'Close'))
      await expect(backToChecks).toBeFocused()
      await activate(button(location, 'Back to reading position'))
      await expect(location).toBeHidden()
      await expect.poll(() => scrollError(beforeJump)).toBeLessThan(1)
      for (const frame of frames) await expect(marker(frame)).toHaveCount(0)
      expect(
        await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON()),
      ).toEqual(original)
      expect(errors).toEqual([])
    })

    test('字級和行高可在比較中試調，跨裝置套用可一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const baseline = await page.evaluate(() => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        const { engine } = editor
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'trial-typography',
              type: 'text',
              tagName: 'p',
              name: 'Ticket details',
              content: 'Travel Museum Lunch',
              style: { 'font-size': '16px', 'line-height': '24px', width: '210px' },
              responsiveStyles: {
                mobile: { 'font-size': '24px', 'line-height': '34px', width: '160px' },
              },
            },
          ],
        })
        return editor.toJSON()
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const document = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const compareDialog = compare(page)
      const checkLayout = button(compareDialog, 'Check layout')
      await expect(checkLayout).toBeEnabled()
      await activate(checkLayout)
      const report = page.getByRole('dialog', { name: 'Layout checks', exact: true })
      await activate(button(report, 'Wrapping differences'))
      const metric = report.getByRole('combobox', { name: 'Text measurement' })
      await metric.selectOption('fontSize')
      const search = report.getByRole('searchbox', { name: 'Search text components' })
      await search.fill('ticket 375px')
      const openTicket = button(report, 'Compare typography for Ticket details')
      await activate(openTicket)
      const detail = page.getByRole('dialog', { name: 'Compare component size' })
      const values = detail.getByRole('table', { name: 'Typography' })
      const first = values.getByRole('row', { name: /First preview/ })
      const second = values.getByRole('row', { name: /Second preview/ })
      const font = detail.getByRole('spinbutton', { name: /Try font size.*Second preview/ })
      const mobileLines = detail
        .getByRole('region', { name: 'Line layout' })
        .getByRole('group', { name: /^Second preview/ })
      const useDesktop = button(detail, 'Use 16 px from First preview in Second preview')
      const useMobile = button(detail, 'Use 24 px from Second preview in First preview')
      await capture(page, info, touch ? 'typography-match-320' : 'typography-match-desktop')
      await activate(useDesktop)
      await expect(second.getByRole('cell')).toHaveText(['16 px', '34 px', 'Normal'])
      await expect(first.getByRole('cell')).toHaveText(['16 px', '24 px', 'Normal'])
      await expect(useDesktop).toBeDisabled()
      await expect(font).toBeFocused()
      expect(await document()).toEqual(baseline)
      await activate(button(detail, 'Discard trial'))
      await activate(useMobile)
      await expect(first.getByRole('cell')).toHaveText(['24 px', '24 px', 'Normal'])
      await expect(second.getByRole('cell')).toHaveText(['24 px', '34 px', 'Normal'])
      await activate(button(detail, 'Discard trial'))
      await expect(font).toHaveValue('24')
      await expect(mobileLines.getByText('2 lines', { exact: true })).toBeVisible()
      await font.fill('14.5')
      await font.press('Enter')
      await expect(second.getByRole('cell')).toHaveText(['14.5 px', '34 px', 'Normal'])
      await expect(mobileLines.getByText('1 line', { exact: true })).toBeVisible()
      await expect(font).toBeFocused()
      const original = button(detail, 'Original')
      const trial = button(detail, 'Trial')
      const apply = button(detail, 'Apply typography')
      await expect(button(detail, 'Locate in previews')).toBeDisabled()
      await expect(
        detail.getByRole('combobox', { name: 'Try wrapping · First preview' }),
      ).toBeDisabled()
      expect(await document()).toEqual(baseline)
      await activate(original)
      await expect(second.getByRole('cell')).toHaveText(['24 px', '34 px', 'Normal'])
      await expect(apply).toBeDisabled()
      await expect(useDesktop).toBeDisabled()
      await activate(trial)
      await expect(second.getByRole('cell')).toHaveText(['14.5 px', '34 px', 'Normal'])
      await activate(button(detail, 'Discard trial'))
      await expect(second.getByRole('cell')).toHaveText(['24 px', '34 px', 'Normal'])
      await activate(button(detail, 'Close'))

      await metric.selectOption('lineHeight')
      await activate(openTicket)
      const desktopHeight = detail.getByRole('spinbutton', {
        name: /Try line height.*First preview/,
      })
      const mobileHeight = detail.getByRole('spinbutton', {
        name: /Try line height.*Second preview/,
      })
      await activate(button(detail, 'Use 34 px from Second preview in First preview'))
      await expect(first.getByRole('cell')).toHaveText(['16 px', '34 px', 'Normal'])
      await expect(second.getByRole('cell')).toHaveText(['24 px', '34 px', 'Normal'])
      await desktopHeight.fill('28')
      await desktopHeight.press('Enter')
      await activate(button(detail, 'Use 28 px from First preview in Second preview'))
      await expect(mobileHeight).toHaveValue('28')
      await expect(first.getByRole('cell')).toHaveText(['16 px', '28 px', 'Normal'])
      await expect(second.getByRole('cell')).toHaveText(['24 px', '28 px', 'Normal'])
      expect(await document()).toEqual(baseline)
      await capture(page, info, touch ? 'typography-trial-320' : 'typography-trial-desktop')
      await activate(apply)
      await expect(detail).toBeHidden()
      const review = report.getByRole('group', { name: 'Line height recheck result' })
      await expect(review).toBeFocused()
      await expect(review.getByText('Line height applied. Results updated.')).toBeVisible()
      const desktopReview = review.getByRole('group', { name: 'Desktop · 1024 px', exact: true })
      const mobileReview = review.getByRole('group', { name: 'Mobile · 375 px', exact: true })
      await expect(desktopReview.getByText('24 px → 28 px', { exact: true })).toBeVisible()
      await expect(mobileReview.getByText('34 px → 28 px', { exact: true })).toBeVisible()
      await expect(review.getByText('Difference across previews: 10 px → 0 px')).toBeVisible()
      await expect(report.getByText('All 1 measured components have the same value.')).toBeVisible()
      await expect(metric).toHaveValue('lineHeight')
      await expect(search).toHaveValue('ticket 375px')
      await capture(page, info, touch ? 'typography-recheck-320' : 'typography-recheck-desktop')
      const tsv = await downloadLayoutReport(
        page,
        report,
        'line-height',
        activate,
        info,
        '-recheck',
      )
      expect(tsv).toEqual([
        expect.objectContaining({
          'Component ID': 'trial-typography',
          'Desktop · 1024 px · Line height differences (px)': '28',
          'Mobile · 375 px · Line height differences (px)': '28',
          'Line height difference (px)': '0',
          'Record type': 'Recheck',
          'First preview before (px)': '24',
          'Second preview before (px)': '34',
          'Previous difference (px)': '10',
        }),
      ])
      await activate(button(review, 'Compare typography for Ticket details'))
      await expect(first.getByRole('cell')).toHaveText(['16 px', '28 px', 'Normal'])
      await activate(button(detail, 'Close'))
      await metric.selectOption('fontSize')
      await expect(review).toBeHidden()
      await metric.selectOption('lineHeight')
      await expect(review).toBeVisible()
      const breakpoint = report.getByRole('combobox', { name: 'Compare breakpoint' })
      await breakpoint.selectOption('mobile')
      await expect(review).toBeHidden()
      expect(await document()).not.toEqual(baseline)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        ;(engine as HistoryEngine).undo()
      })
      expect(await document()).toEqual(baseline)
      expect(errors).toEqual([])
    })

    test('同裝置的兩種寬度共用字級試調欄位', async ({ page }) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'fluid-typography',
              type: 'text',
              tagName: 'p',
              name: 'Fluid headline',
              content: 'Fluid headline',
              style: { 'font-size': '16px' },
              responsiveStyles: { mobile: { 'font-size': '6vw' } },
            },
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'First', 320, activate)
      await setPreviewWidth(page, 'Second', 420, activate)
      await activate(button(dialog, 'Check layout'))
      const report = page.getByRole('dialog', { name: 'Layout checks', exact: true })
      await activate(button(report, 'Wrapping differences'))
      await report.getByRole('combobox', { name: 'Text measurement' }).selectOption('fontSize')
      await activate(button(report, 'Compare typography for Fluid headline'))
      const detail = page.getByRole('dialog', { name: 'Compare component size' })
      const input = detail.getByRole('spinbutton', { name: /Try font size/ })
      await expect(input).toHaveCount(1)
      await expect(detail.getByRole('button', { name: /^Use .+ px from/ })).toHaveCount(0)
      await expect(input).toHaveValue('19.2')
      await expect(
        detail.getByText('These previews share the same device style.').first(),
      ).toBeVisible()
      await input.fill('22')
      await input.press('Enter')
      await expect(detail.getByRole('cell', { name: '22 px', exact: true })).toHaveCount(2)
      await activate(button(detail, 'Apply typography'))
      const review = report.getByRole('group', { name: 'Font size recheck result' })
      await expect(review.getByText('Font size applied. Results updated.')).toBeVisible()
      await expect(review.getByText('19.2 px → 22 px', { exact: true })).toBeVisible()
      await expect(review.getByText('25.2 px → 22 px', { exact: true })).toBeVisible()
      await expect(review.getByText('Difference across previews: 6 px → 0 px')).toBeVisible()
      await expect(report.getByText('All 1 measured components have the same value.')).toBeVisible()
      const styles = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const node = engine.getTree().children?.[0]
        return [node?.style?.['font-size'], node?.responsiveStyles?.mobile?.['font-size']]
      })
      expect(styles).toEqual(['16px', '22px'])
      expect(errors).toEqual([])
    })

    test('換行報告套用試排後保留搜尋並顯示重測', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'packing-copy',
              type: 'text',
              tagName: 'h2',
              name: 'Packing notes',
              content: 'AAAAAA BBBBBB CCCCCC DDDDDD',
              style: {
                width: '210px',
                'font-family': 'monospace',
                'font-size': '16px',
                'line-height': '24px',
              },
              responsiveStyles: { mobile: { width: '105px', 'text-wrap-style': 'auto' } },
            },
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await activate(button(dialog, 'Check layout'))
      const report = page.getByRole('dialog', { name: 'Layout checks', exact: true })
      await activate(button(report, 'Wrapping differences'))
      const search = report.getByRole('searchbox', { name: 'Search text components' })
      await search.fill('1024px packing')
      const results = report.getByRole('table', { name: 'Wrapping differences' })
      await activate(button(results, 'Compare typography for Packing notes'))
      const measures = page.getByRole('dialog', { name: 'Compare component size' })
      const trial = measures.getByRole('combobox', { name: 'Try wrapping · First preview' })
      const layout = measures.getByRole('region', { name: 'Line layout' })
      const wide = layout.getByRole('group', { name: 'First preview · Desktop · 1024 px' })
      const narrow = layout.getByRole('group', { name: 'Second preview · Mobile · 375 px' })
      async function lastLineWidth(card: Locator) {
        const caption = await card.getByRole('listitem').last().getAttribute('aria-label')
        return Number(caption?.match(/(\d+)%$/)?.[1])
      }
      const previousDesktopWidth = await lastLineWidth(wide)
      const mobileWidth = await lastLineWidth(narrow)
      await trial.selectOption('balance')
      await expect.poll(() => lastLineWidth(wide)).toBeGreaterThan(previousDesktopWidth)
      const desktopWidth = await lastLineWidth(wide)
      const desktopChange = `Last line width ${previousDesktopWidth}% → ${desktopWidth}%`
      await activate(button(measures, 'Apply wrapping'))
      await expect(measures).toBeHidden()
      await expect(search).toHaveValue('1024px packing')
      const review = report.getByRole('group', { name: 'Wrapping recheck result' })
      await expect(review).toBeFocused()
      await expect(review).toContainText('Packing notes')
      const desktop = review.getByRole('group', { name: 'Desktop · 1024 px' })
      await expect(desktop).toContainText('2 lines')
      await expect(desktop).toContainText(desktopChange)
      const mobile = review.getByRole('group', { name: 'Mobile · 375 px' })
      await expect(mobile).toContainText('4 lines')
      await expect(mobile).toContainText(`Last line width ${mobileWidth}%`)
      await capture(
        page,
        info,
        touch ? 'text-wrapping-recheck-320' : 'text-wrapping-recheck-desktop',
      )
      const tsv = await downloadLayoutReport(page, report, 'wrap', activate, info, '-recheck')
      expect(tsv[0]).toMatchObject({
        'Component ID': 'packing-copy',
        'Record type': 'Recheck',
        'Desktop · 1024 px': '2',
        'Mobile · 375 px': '4',
        'First preview previous last line (%)': String(previousDesktopWidth),
        'First preview last line (%)': String(desktopWidth),
      })
      await activate(button(review, 'Compare typography for Packing notes'))
      await expect(trial).toHaveValue('balance')
      await trial.selectOption('auto')
      await activate(button(measures, 'Discard trial'))
      await expect(trial).toHaveValue('balance')
      await activate(button(measures, 'Close'))
      await expect(review).toContainText(desktopChange)
      expect(errors).toEqual([])
    })

    test('比較兩欄的固定寬高，旋轉及編輯返回後保留視窗尺寸', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const original = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'height-probe',
              type: 'section',
              name: 'Workshop card',
              content: 'Workshop card',
              style: { height: '40vh', 'background-color': '#cbd5e1' },
            },
            {
              id: 'tall-body',
              type: 'section',
              style: { height: '120vh' },
              content: 'End of the workshop page',
            },
          ],
        })
        return engine.toJSON()
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const comparison = compare(page)
      await expect(button(comparison, 'Swap previews')).toBeEnabled()
      async function openSize(side: 'First' | 'Second') {
        await activate(
          comparison.getByRole('button', { name: new RegExp(`^${side} preview size`) }),
        )
        return page.getByRole('dialog', { name: `${side} preview size`, exact: true })
      }
      async function setSize(side: 'First' | 'Second', width: number, height: number) {
        const form = await openSize(side)
        await form.getByRole('spinbutton', { name: 'Width (px)' }).fill(String(width))
        await form.getByRole('spinbutton', { name: 'Height (px)' }).fill(String(height))
        await activate(button(form, 'Apply'))
        await expect(form).toBeHidden()
      }
      function readViewport(frame: Locator) {
        return frame.evaluate((el: HTMLIFrameElement) => {
          const doc = el.contentDocument!
          const win = el.contentWindow!
          const card = doc.querySelector('[data-sigil-id="height-probe"]')!
          return {
            width: win.innerWidth,
            height: win.innerHeight,
            landscape: win.matchMedia('(orientation: landscape)').matches,
            cardHeight: Number.parseFloat(win.getComputedStyle(card).height),
          }
        })
      }
      const read = (index: 0 | 1) => readViewport(pane(comparison, index))
      await setSize('First', 375, 900)
      await setSize('Second', 375, 280)
      const tall = { width: 375, height: 900, landscape: false, cardHeight: 360 }
      await expect.poll(() => read(0)).toEqual(tall)
      await expect
        .poll(() => read(1))
        .toEqual({
          width: 375,
          height: 280,
          landscape: true,
          cardHeight: 112,
        })
      await expect(button(comparison, 'Second preview size (375 × 280 px)')).toBeFocused()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('compare-viewport-height-320.png') })

      const form = await openSize('Second')
      const height = form.getByRole('spinbutton', { name: 'Height (px)' })
      await height.fill('0')
      await activate(button(form, 'Apply'))
      await expect(height).toHaveAttribute('aria-invalid', 'true')
      await height.fill('280')
      await activate(button(form, 'Swap width and height'))
      await expect(form.getByRole('spinbutton', { name: 'Width (px)' })).toHaveValue('280')
      await expect(height).toHaveValue('375')
      await activate(button(form, 'Apply'))
      const rotated = { width: 280, height: 375, landscape: false, cardHeight: 150 }
      await expect.poll(() => read(1)).toEqual(rotated)

      const first = pane(comparison, 0)
      await activate(button(comparison, 'Actual size'))
      const firstRegion = comparison.getByRole('region', {
        name: 'First preview device · Mobile · 375 × 900 px',
      })
      await firstRegion.press('End')
      await expect
        .poll(() =>
          first.evaluate((el: HTMLIFrameElement) => {
            const scroller = el.contentDocument!.scrollingElement!
            const visible = el.closest('[role="region"]')!.getBoundingClientRect()
            return {
              pageEnd:
                Math.abs(scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop) < 2,
              deviceEnd: Math.abs(el.getBoundingClientRect().bottom - visible.bottom) < 2,
            }
          }),
        )
        .toEqual({ pageEnd: true, deviceEnd: true })
      await firstRegion.press('Home')
      await expect
        .poll(() => first.evaluate((el: HTMLIFrameElement) => el.contentWindow!.scrollY))
        .toBe(0)
      await activate(button(comparison, 'Fit to panel'))
      await activate(button(comparison, 'Swap previews'))
      await expect.poll(() => read(0)).toEqual(rotated)
      await expect.poll(() => read(1)).toEqual(tall)

      await activate(button(comparison, 'Select component to edit'))
      await activate(button(comparison, 'Find a component'))
      const finder = page.getByRole('dialog', { name: 'Find a component to edit' })
      const query = finder.getByRole('combobox')
      await query.fill('280px height-probe')
      const result = finder.getByRole('option')
      await expect(result).toHaveCount(1)
      await activate(touch ? result : query)
      await expect(comparison).toBeHidden()
      const editorFrame = page.locator('iframe.sigil-canvas-iframe')
      await expect.poll(() => readViewport(editorFrame)).toEqual(rotated)
      const canvasSize = (height?: number) =>
        button(
          page,
          height === undefined ? 'Canvas width (280 px)' : `Canvas width (280 × ${height} px)`,
        )
      const settings = page.getByRole('dialog', { name: 'Canvas width', exact: true })
      const editorHeight = settings.getByRole('spinbutton', { name: 'Height (px)' })
      await activate(canvasSize(375))
      await expect(editorHeight).toHaveValue('375')
      await editorHeight.fill('760')
      await activate(button(settings, 'Apply'))
      await expect
        .poll(() => readViewport(editorFrame))
        .toEqual({
          width: 280,
          height: 760,
          landscape: false,
          cardHeight: 304,
        })
      const editCanvas = page.locator('.sigil-canvas-viewport')
      await editCanvas.press('End')
      await expect
        .poll(() =>
          editorFrame.evaluate((el: HTMLIFrameElement) => {
            const viewport = el.parentElement!
            const doc = el.contentDocument!.scrollingElement!
            const overlay = viewport.querySelector('.sigil-canvas-overlay')!.getBoundingClientRect()
            return {
              canvasEnd: viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop <= 2,
              pageEnd: doc.scrollHeight - doc.clientHeight - doc.scrollTop <= 2,
              canvasInteractive: overlay.bottom >= viewport.getBoundingClientRect().bottom - 2,
            }
          }),
        )
        .toEqual({ canvasEnd: true, pageEnd: true, canvasInteractive: true })
      await activate(canvasSize(760))
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('compare-height-editor-320.png') })
      await editorHeight.fill('')
      await activate(button(settings, 'Apply'))
      await expect(canvasSize()).toBeFocused()
      await activate(button(page, 'Return to device comparison'))
      await expect.poll(() => read(0)).toEqual(rotated)
      await expect.poll(() => read(1)).toEqual(tall)

      const restored = await openSize('Second')
      await restored.getByRole('spinbutton', { name: 'Height (px)' }).fill('')
      await activate(button(restored, 'Apply'))
      await expect(button(comparison, 'Second preview size (375 px)')).toBeFocused()
      await expect.poll(async () => (await read(1)).height).not.toBe(900)
      expect(
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          return engine.toJSON()
        }),
      ).toEqual(original)
      expect(errors).toEqual([])
    })

    test('比較元件外觀可編輯、試用與復原，並保留原寬度及焦點', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'appearance-card',
              type: 'section',
              name: 'Registration card',
              content: 'Register for the workshop',
              style: {
                'background-color': '#ffffff',
                color: '#172554',
                'border-radius': '6px',
                opacity: '1',
              },
              responsiveStyles: {
                mobile: {
                  'background-color': '#cbd5e1',
                  color: '#1e3a8a',
                  'border-radius': '24px',
                  opacity: '0.8',
                },
              },
            },
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'Second', 412, activate)
      const sizes = page.getByRole('dialog', { name: 'Compare component size', exact: true })
      const openAppearance = async () => {
        await activate(button(dialog, 'Select component to edit'))
        await activate(button(dialog, 'Find a component'))
        const finder = page.getByRole('dialog', { name: 'Find a component to edit' })
        const query = finder.getByRole('combobox')
        await query.fill('412px appearance-card')
        const item = finder.getByRole('option')
        await expect(item).toHaveCount(1)
        await activate(button(finder, 'Locate in preview'))
        await activate(touch ? item : query)
        await activate(button(dialog, 'Compare component size'))
        await activate(button(sizes, 'Appearance'))
      }
      await openAppearance()
      const appearance = sizes.getByRole('table', { name: 'Appearance', exact: true })
      const ink = appearance.getByRole('row', { name: /^Text color/ })
      const mobileInk = ink.getByRole('button', { name: /Second preview · Mobile · 412 px/ })
      await expect(
        appearance.getByRole('columnheader', { name: 'Second preview · Mobile · 412 px' }),
      ).toBeVisible()
      await expect(
        appearance.getByRole('row', { name: /^Background color/ }).getByRole('cell'),
      ).toHaveText(['#ffffff', '#cbd5e1'])
      await expect(
        appearance.getByRole('row', { name: /^Corner radius/ }).getByRole('cell'),
      ).toHaveText(['6px', '24px'])
      await expect(appearance.getByRole('row', { name: /^Opacity/ }).getByRole('cell')).toHaveText([
        '100%',
        '80%',
      ])
      await expect(ink.getByRole('rowheader')).toContainText('Different')
      await expect(mobileInk).toHaveText('#1e3a8a')
      expect(
        await sizes.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
      ).toBe(true)
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('compare-appearance-320.png') })
      }
      await activate(mobileInk)
      await expect(dialog).toBeHidden()
      const field = page
        .locator('.sigil-color-field[data-color-property="color"]')
        .getByRole('textbox', { name: 'Text color', exact: true })
      await expect(field).toBeFocused()
      await expect(field).toHaveValue('#1e3a8a')
      await field.fill('#172554')
      await field.press('Enter')
      await activate(button(page, 'Return to device comparison'))
      await expect(appearance).toBeVisible()
      await expect(mobileInk).toBeFocused()
      await expect(mobileInk).toHaveText('#172554')
      await expect(ink.getByRole('rowheader')).toHaveText('Text color')
      await expect(ink.getByRole('cell')).toHaveText(['#172554', '#172554'])
      expect(
        await pane(dialog, 1).evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth),
      ).toBe(412)

      const comparedMobileValue = (property: string, value: string) =>
        button(appearance, `Edit ${property} · Second preview · Mobile · 412 px · ${value}`)
      const editableCard = canvas(page).locator('[data-sigil-id="appearance-card"]')
      const returnToAppearance = button(page, 'Return to device comparison')
      await activate(comparedMobileValue('Corner radius', '24px'))
      const radius = page.getByRole('group', { name: 'Adjust corner radius', exact: true })
      const corners = radius.getByRole('textbox', { name: 'Corner radius', exact: true })
      await expect(corners).toBeFocused()
      await expect(corners).toHaveValue('24px')
      await corners.fill('30px 12px')
      await expect(editableCard).toHaveCSS('border-radius', '30px 12px')
      await activate(button(radius, 'Apply radius'))
      await activate(returnToAppearance)
      await expect(comparedMobileValue('Corner radius', '30px 12px')).toBeFocused()
      await expect(
        appearance.getByRole('row', { name: /^Corner radius/ }).getByRole('cell'),
      ).toHaveText(['6px', '30px 12px'])

      const opacity = page.getByRole('group', { name: 'Adjust opacity', exact: true })
      const amount = opacity.getByRole('spinbutton', { name: 'Opacity (%)', exact: true })
      await activate(comparedMobileValue('Opacity', '80%'))
      await expect(amount).toBeFocused()
      await expect(amount).toHaveValue('80')
      await amount.fill('36.5')
      await expect(editableCard).toHaveCSS('opacity', '0.365')
      await activate(returnToAppearance)
      await expect(opacity).toBeHidden()
      await expect(editableCard).toHaveCSS('opacity', '0.8')
      await expect(comparedMobileValue('Opacity', '80%')).toBeFocused()

      await activate(comparedMobileValue('Opacity', '80%'))
      await amount.fill('65.5')
      await expect(editableCard).toHaveCSS('opacity', '0.655')
      expect(
        await editableCard.evaluate((element) => element.ownerDocument.defaultView?.innerWidth),
      ).toBe(412)
      if (touch) {
        await expect(page.locator('.sigil-sdk-settings')).toBeHidden()
        await expect(editableCard).toBeInViewport()
        await expect
          .poll(() =>
            page
              .locator('.sigil-canvas-iframe')
              .evaluate((element) => element.getBoundingClientRect().width),
          )
          .toBeLessThanOrEqual(320)
      }
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('compare-opacity-tool-320.png') })
      }
      await activate(button(opacity, 'Apply opacity'))
      if (touch) await expect(page.getByRole('combobox', { name: 'Editing zoom' })).toHaveValue('1')
      await activate(returnToAppearance)
      await expect(comparedMobileValue('Opacity', '65.5%')).toBeFocused()
      await expect(appearance.getByRole('row', { name: /^Opacity/ }).getByRole('cell')).toHaveText([
        '100%',
        '65.5%',
      ])
      expect(
        await pane(dialog, 1).evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth),
      ).toBe(412)
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('compare-appearance-edit-320.png') })
      }

      const saved = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          const card = engine.getTree().children?.find(({ id }) => id === 'appearance-card')
          return { style: card?.style, mobile: card?.responsiveStyles?.mobile }
        })
      const authored = await saved()
      const backgrounds = appearance.getByRole('row', { name: /^Background color/ })
      const trial = sizes.getByRole('group', { name: 'Appearance preview' })
      const useSecond = button(sizes, 'Try second preview’s appearance in the first preview')
      const useFirst = button(sizes, 'Try first preview’s appearance in the second preview')
      const apply = button(sizes, 'Apply appearance')
      await activate(useSecond)
      await expect(button(trial, 'Trial')).toBeFocused()
      await expect(backgrounds.getByRole('cell')).toHaveText(['#cbd5e1', '#cbd5e1'])
      await expect.poll(saved).toEqual(authored)
      await activate(button(trial, 'Original'))
      await expect(backgrounds.getByRole('cell')).toHaveText(['#ffffff', '#cbd5e1'])
      await expect(apply).toBeDisabled()
      await activate(button(sizes, 'Discard trial'))
      await expect(useSecond).toBeFocused()
      await expect.poll(saved).toEqual(authored)

      await activate(useFirst)
      await expect(backgrounds.getByRole('cell')).toHaveText(['#ffffff', '#ffffff'])
      await activate(button(sizes, 'Close'))
      await expect(sizes).toBeHidden()
      await openAppearance()
      await expect(backgrounds.getByRole('cell')).toHaveText(['#ffffff', '#cbd5e1'])
      await expect.poll(saved).toEqual(authored)

      await activate(useFirst)
      await expect(
        appearance.getByRole('row', { name: /^Corner radius/ }).getByRole('cell'),
      ).toHaveText(['6px', '6px'])
      await expect(appearance.getByRole('row', { name: /^Opacity/ }).getByRole('cell')).toHaveText([
        '100%',
        '100%',
      ])
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('compare-appearance-trial-320.png') })
      }
      await activate(apply)
      await expect(sizes).toBeHidden()
      await expect(dialog).toBeVisible()
      await expect.poll(saved).toEqual({
        style: authored.style,
        mobile: {
          'background-color': 'rgb(255, 255, 255)',
          color: '#172554',
          'border-radius': '6px',
          opacity: '1',
        },
      })
      await activate(button(dialog, 'Close'))
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        ;(engine as HistoryEngine).undo()
      })
      await expect.poll(saved).toEqual(authored)
      expect(errors).toEqual([])
    })

    test('換行試排可核對原排版、捨棄及套用原裝置樣式', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'balanced-title',
              type: 'text',
              tagName: 'h2',
              name: 'Balanced heading',
              content: 'AAAAAA BBBBBB CCCCCC DDDDDD',
              style: {
                width: '210px',
                'font-family': 'monospace',
                'font-size': '16px',
                'line-height': '24px',
                'text-wrap': 'wrap',
              },
              responsiveStyles: { mobile: { 'line-height': '26px' } },
            },
          ],
        })
      })
      const doc = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
      const original = await doc()
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await activate(button(dialog, 'Select component to edit'))
      await activate(button(dialog, 'Find a component'))
      const finder = page.getByRole('dialog', { name: 'Find a component to edit' })
      const query = finder.getByRole('combobox')
      await query.fill('375px balanced-title')
      const result = finder.getByRole('option')
      await expect(result).toHaveCount(1)
      await activate(button(finder, 'Locate in preview'))
      await activate(touch ? result : query)
      await activate(button(dialog, 'Compare component size'))
      const sizes = page.getByRole('dialog', { name: 'Compare component size' })
      await activate(button(sizes, 'Typography'))
      const layout = sizes.getByRole('region', { name: 'Line layout' })
      const desktop = layout.getByRole('group', { name: 'First preview · Desktop · 1024 px' })
      const mobile = layout.getByRole('group', { name: 'Second preview · Mobile · 375 px' })
      const tryWrapping = mobile.getByRole('combobox', { name: 'Try wrapping · Second preview' })
      const originalLine = await mobile.getByRole('listitem').first().textContent()
      const readMode = (index: number) =>
        pane(dialog, index).evaluate((el: HTMLIFrameElement) =>
          el
            .contentWindow!.getComputedStyle(el.contentDocument!.querySelector('h2')!)
            .getPropertyValue('text-wrap-style'),
        )
      await tryWrapping.selectOption('balance')
      await expect(tryWrapping).toBeFocused()
      await expect.poll(() => readMode(1)).toBe('balance')
      await expect.poll(() => readMode(0)).toBe('auto')
      await expect(mobile.getByRole('listitem').first()).not.toHaveText(originalLine!)
      await expect(desktop.getByRole('listitem').first()).toHaveText(originalLine!)
      expect(await doc()).toEqual(original)
      const versions = sizes.getByRole('group', { name: 'Wrapping preview' })
      if (touch) {
        const [selectBox, barBox] = await Promise.all([
          tryWrapping.boundingBox(),
          versions.boundingBox(),
        ])
        expect(selectBox!.y + selectBox!.height).toBeLessThan(barBox!.y)
      }
      await capture(page, info, touch ? 'wrap-trial-320' : 'wrap-trial-desktop')
      await activate(button(versions, 'Original'))
      await expect(tryWrapping).toBeDisabled()
      await expect(button(sizes, 'Apply wrapping')).toBeDisabled()
      await expect(mobile.getByRole('listitem').first()).toHaveText(originalLine!)
      await activate(button(versions, 'Trial'))
      await expect(tryWrapping).toHaveValue('balance')
      await activate(button(sizes, 'Discard trial'))
      await expect.poll(() => readMode(1)).toBe('auto')
      expect(await doc()).toEqual(original)
      await tryWrapping.selectOption('balance')
      await activate(button(sizes, 'Apply wrapping'))
      await expect(sizes.getByRole('status')).toContainText('Wrapping applied.')
      const node = findNode((await doc()).root, 'balanced-title')!
      expect(node.style?.['text-wrap']).toBe('wrap')
      expect(node.style?.['text-wrap-style']).toBeUndefined()
      expect(node.responsiveStyles?.mobile).toEqual({
        'line-height': '26px',
        'text-wrap-style': 'balance',
      })
      await activate(button(sizes, 'Close'))
      await activate(button(dialog, 'Close'))
      await activate(button(page, 'Back to editing'))
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(doc).toEqual(original)
      expect(errors).toEqual([])
    })

    test('比較兩欄換行分布並從原寬度調整換行', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'wrap-sample',
              type: 'text',
              tagName: 'h2',
              name: 'Registration heading',
              content: 'AAAAAA BBBBBB CCCCCC DDDDDD EEEEEE',
              style: {
                width: '50vw',
                'font-family': 'monospace',
                'font-size': '16px',
                'line-height': '24px',
              },
              responsiveStyles: { mobile: { 'white-space': 'nowrap' } },
            },
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'First', 320, activate)
      await setPreviewWidth(page, 'Second', 420, activate)
      await activate(button(dialog, 'Select component to edit'))
      await activate(button(dialog, 'Find a component'))
      const finder = page.getByRole('dialog', { name: 'Find a component to edit' })
      const search = finder.getByRole('combobox')
      await search.fill('420px wrap-sample')
      const result = finder.getByRole('option')
      await expect(result).toHaveCount(1)
      await activate(button(finder, 'Locate in preview'))
      await activate(touch ? result : search)
      await activate(button(dialog, 'Compare component size'))
      const sizes = page.getByRole('dialog', { name: 'Compare component size' })
      const typography = button(sizes, 'Typography')
      await activate(typography)
      const layout = sizes.getByRole('region', { name: 'Line layout' })
      const first = layout.getByRole('group', { name: 'First preview · Mobile · 320 px' })
      const second = layout.getByRole('group', { name: 'Second preview · Mobile · 420 px' })
      await expect(first.getByText('1 line', { exact: true })).toBeVisible()
      await expect(second.getByText('1 line', { exact: true })).toBeVisible()
      await expect(first.getByRole('listitem')).toHaveAccessibleName(/Line 1 · 2\d\d%/)
      await activate(button(second, 'Edit wrapping · Second preview'))
      const settings = page.locator('.sigil-sdk-settings')
      const wrapping = settings.getByRole('combobox', {
        name: 'Whitespace and wrapping',
        exact: true,
      })
      await expect(wrapping).toBeFocused()
      await expect
        .poll(() =>
          page
            .locator('.sigil-canvas-iframe')
            .evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth),
        )
        .toBe(420)
      await wrapping.selectOption('normal')
      await activate(button(page, 'Return to device comparison'))
      await expect(typography).toHaveAttribute('aria-pressed', 'true')
      await expect(first.getByText('3 lines', { exact: true })).toBeVisible()
      await expect(second.getByText('2 lines', { exact: true })).toBeVisible()
      await expect(first.getByRole('listitem')).toHaveCount(3)
      await expect(second.getByRole('listitem')).toHaveCount(2)
      await expect(first.getByRole('listitem').last()).toHaveAccessibleName(/Line 3 · 3[0-9]%/)
      expect(await sizes.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false)
      const [firstBox, secondBox] = await Promise.all([first.boundingBox(), second.boundingBox()])
      expect(firstBox!.y).toBeCloseTo(secondBox!.y, 0)
      await capture(page, info, touch ? 'line-layout-320' : 'line-layout-desktop')
      await second
        .getByRole('combobox', { name: 'Try wrapping · Second preview' })
        .selectOption('balance')
      const sharedWrap = first.getByRole('combobox', { name: 'Try wrapping · First preview' })
      await expect(sharedWrap).toHaveValue('balance')
      await activate(button(sizes, 'Discard trial'))
      await expect(sharedWrap).toHaveValue('auto')
      expect(errors).toEqual([])
    })

    test('外框寬高可直接編輯各欄的設定並聚焦更新後的量測', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'registration-card',
              type: 'section',
              name: 'Registration card',
              style: { width: '240px', height: '96px', 'box-sizing': 'border-box' },
              responsiveStyles: { mobile: { width: '70vw', height: '72px' } },
              children: [{ id: 'card-copy', type: 'text', content: 'Workshop details' }],
            },
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'First', 960, activate)
      await setPreviewWidth(page, 'Second', 320, activate)
      await activate(button(dialog, 'Select component to edit'))
      await activate(button(dialog, 'Find a component'))
      const finder = page.getByRole('dialog', { name: 'Find a component to edit' })
      const query = finder.getByRole('combobox')
      await query.fill('320px registration-card')
      const result = finder.getByRole('option')
      await expect(result).toHaveCount(1)
      await activate(button(finder, 'Locate in preview'))
      await activate(touch ? result : query)
      await activate(button(dialog, 'Compare component size'))

      const sizes = page.getByRole('dialog', { name: 'Compare component size' })
      const table = sizes.getByRole('table', { name: 'Outer bounds' })
      const mobileWidth = (value: number) =>
        button(table, `Edit width · Second preview · Mobile · 320 px · ${value} px`)
      const desktopHeight = (value: number) =>
        button(table, `Edit height · First preview · Desktop · 960 px · ${value} px`)
      const difference = table.getByRole('row').filter({
        has: page.getByRole('rowheader', { name: /^Difference/ }),
      })
      await expect(difference.getByRole('cell')).toHaveText(['-16 px', '-24 px'])
      if (touch) {
        const bounds = (await mobileWidth(224).boundingBox())!
        expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
        expect(await sizes.evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth)).toBe(
          true,
        )
      }
      const settings = page.locator('.sigil-sdk-settings')
      const edited = canvas(page).locator('[data-sigil-id=registration-card]')
      const editDimension = async (
        measurement: Locator,
        property: 'width' | 'height',
        authored: string,
        updated: string,
        viewport: number,
      ) => {
        await activate(measurement)
        await expect(sizes).toBeHidden()
        const field = settings.locator(`[data-style-property="${property}"]`)
        await expect(field).toBeFocused()
        await expect(field).toHaveValue(authored)
        await expect
          .poll(() =>
            page
              .locator('.sigil-canvas-iframe')
              .evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth),
          )
          .toBe(viewport)
        await field.fill(updated)
        await field.press('Enter')
        await expect(edited).toHaveCSS(property, updated)
        await activate(button(page, 'Return to device comparison'))
      }
      await editDimension(mobileWidth(224), 'width', '70vw', '180px', 320)
      await expect(mobileWidth(180)).toBeFocused()
      await expect(difference.getByRole('cell')).toHaveText(['-60 px', '-24 px'])
      await editDimension(desktopHeight(96), 'height', '96px', '110px', 960)
      await expect(desktopHeight(110)).toBeFocused()
      await expect(difference.getByRole('cell')).toHaveText(['-60 px', '-38 px'])
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('editable-outer-bounds-320.png') })
      expect(errors).toEqual([])
    })

    test('同時試調兩種裝置的寬高，核對原尺寸並整批套用及復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const baseline = await page.evaluate(() => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        editor.engine.update(editor.engine.getTree().id, {
          children: [
            {
              id: 'size-trial-column',
              type: 'section',
              style: { width: '300px', padding: '0px', 'box-sizing': 'border-box' },
              children: [
                {
                  id: 'size-trial-card',
                  type: 'section',
                  name: 'Ticket card',
                  style: {
                    width: '240px',
                    height: '100px',
                    'max-width': '100%',
                    'box-sizing': 'border-box',
                  },
                  responsiveStyles: { mobile: { width: '80%', height: '80px' } },
                  children: [{ id: 'card-copy', type: 'text', content: 'Weekend workshop' }],
                },
              ],
            },
          ],
        })
        return editor.toJSON()
      })
      const document = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'Second', 320, activate)
      await activate(button(dialog, 'Select component to edit'))
      await activate(button(dialog, 'Find a component'))
      const finder = page.getByRole('dialog', { name: 'Find a component to edit' })
      const query = finder.getByRole('combobox')
      await query.fill('320px size-trial-card')
      const result = finder.getByRole('option')
      await expect(result).toHaveCount(1)
      await activate(button(finder, 'Locate in preview'))
      await activate(touch ? result : query)
      const measure = button(dialog, 'Compare component size')
      await activate(measure)
      const sizes = page.getByRole('dialog', { name: 'Compare component size' })
      await activate(sizes.getByText('Try dimensions', { exact: true }))
      const device = sizes.getByRole('combobox', { name: 'Style device' })
      const dimension = sizes.getByRole('combobox', { name: 'Dimension' })
      const css = sizes.getByRole('textbox', { name: 'CSS value' })
      const preview = button(sizes, 'Preview dimensions')
      const apply = button(sizes, 'Apply dimensions')
      const table = sizes.getByRole('table', { name: 'Outer bounds' })
      const first = table.getByRole('row', { name: /^First preview/ }).getByRole('cell')
      const second = table.getByRole('row', { name: /^Second preview/ }).getByRole('cell')
      await expect(first).toHaveText(['240 px', '100 px'])
      await expect(second).toHaveText(['240 px', '80 px'])
      await device.selectOption('mobile')
      await css.fill('not-a-size')
      await activate(preview)
      await expect(css).toHaveAttribute('aria-invalid', 'true')
      await expect(sizes.getByRole('status')).toHaveText('Enter a valid CSS size.')
      await expect(apply).toBeHidden()
      const stage = async (scope: string, property: string, value: string) => {
        await device.selectOption(scope)
        await dimension.selectOption(property)
        await css.fill(value)
        await activate(preview)
        await expect(css).toBeFocused()
      }
      await stage('mobile', 'width', '500px')
      await expect(second).toHaveText(['300 px', '80 px'])
      await stage('mobile', 'height', '96px')
      await stage('desktop', 'width', '300px')
      await expect(first).toHaveText(['300 px', '100 px'])
      await expect(second).toHaveText(['300 px', '96 px'])
      expect(await document()).toEqual(baseline)
      await activate(button(sizes, 'Original'))
      await expect(apply).toBeDisabled()
      await expect(first).toHaveText(['240 px', '100 px'])
      await expect(second).toHaveText(['240 px', '80 px'])
      await activate(button(sizes, 'Trial'))
      await expect(second).toHaveText(['300 px', '96 px'])
      if (touch) await expect(button(sizes, 'Close')).toBeInViewport({ ratio: 1 })
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('dimensions-trial-320.png') })
      }
      await activate(button(sizes, 'Discard trial'))
      await expect(first).toHaveText(['240 px', '100 px'])
      await expect(second).toHaveText(['240 px', '80 px'])
      await stage('mobile', 'width', '60%')
      await stage('mobile', 'height', '96px')
      await stage('desktop', 'width', '300px')
      await activate(apply)
      await expect(sizes).toBeHidden()
      await expect(measure).toBeFocused()
      await expect(
        dialog.getByText('Size changes applied. Undo restores the previous dimensions.'),
      ).toHaveCount(1)
      expect((await document()).root.children?.[0]?.children?.[0]).toMatchObject({
        style: { width: '300px', height: '100px', 'max-width': '100%' },
        responsiveStyles: { mobile: { width: '60%', height: '96px' } },
      })
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.undo()
      })
      expect(await document()).toEqual(baseline)
      expect(errors).toEqual([])
    })

    test('間距對照帶到原欄寬的指定設定並返回重測', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'spacing-card',
              type: 'section',
              name: 'Spacing card',
              style: {
                display: 'grid',
                'grid-template-columns': '1fr',
                padding: '16px 12px 20px 24px',
                margin: '0 0 -4px',
                gap: '16px 20px',
              },
              responsiveStyles: {
                mobile: { 'padding-left': '2.5vw', 'row-gap': '6px', 'column-gap': '10%' },
              },
              children: [{ id: 'spacing-copy', type: 'text', content: 'Workshop details' }],
            },
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'First', 960, activate)
      await setPreviewWidth(page, 'Second', 320, activate)
      await activate(button(dialog, 'Select component to edit'))
      await activate(button(dialog, 'Find a component'))
      const finder = page.getByRole('dialog', { name: 'Find a component to edit' })
      const input = finder.getByRole('combobox')
      await input.fill('320px spacing-card')
      const result = finder.getByRole('option')
      await expect(result).toHaveCount(1)
      await activate(button(finder, 'Locate in preview'))
      await activate(touch ? result : input)
      await expect(finder).toBeHidden()
      await activate(button(dialog, 'Compare component size'))

      const sizes = page.getByRole('dialog', { name: 'Compare component size' })
      const spacing = button(sizes, 'Spacing')
      await activate(spacing)
      const table = sizes.getByRole('table', { name: 'Spacing' })
      const cells = (property: string) =>
        table
          .getByRole('row')
          .filter({ has: page.getByRole('rowheader', { name: property, exact: true }) })
          .getByRole('cell')
      await expect(table.getByRole('columnheader', { name: /^First preview/ })).toContainText(
        '960 px',
      )
      await expect(table.getByRole('columnheader', { name: /^Second preview/ })).toContainText(
        '320 px',
      )
      await expect(cells('Top padding')).toHaveText(['16 px', '16 px', '0 px'])
      await expect(cells('Left padding')).toHaveText(['24 px', '8 px', '-16 px'])
      await expect(cells('Bottom margin')).toHaveText(['-4 px', '-4 px', '0 px'])
      await expect(cells('Row gap')).toHaveText(['16 px', '6 px', '-10 px'])
      await expect(cells('Column gap')).toHaveText(['20 px', '10%', '—'])
      expect(await sizes.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false)
      await capture(page, info, touch ? 'measure-spacing-320' : 'measure-spacing-desktop')
      if (touch) {
        await sizes.evaluate((el) => el.scrollTo(0, el.scrollHeight))
        await expect(button(sizes, 'Close')).toBeInViewport({ ratio: 1 })
      } else {
        await button(table, 'Edit Column gap · Second preview · 10%').press('Tab')
        await expect(button(sizes, 'Close')).toBeFocused()
      }

      const settings = page.locator('.sigil-sdk-settings')
      async function correct(label: string, field: Locator, property: string, value: string) {
        await activate(button(table, label))
        await expect(dialog).toBeHidden()
        await expect(field).toBeFocused()
        await expect
          .poll(() =>
            page
              .locator('.sigil-canvas-iframe')
              .evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth),
          )
          .toBe(320)
        await field.fill(value)
        await field.press('Enter')
        await expect(canvas(page).locator('[data-sigil-id="spacing-card"]')).toHaveCSS(
          property,
          value,
        )
        await activate(button(page, 'Return to device comparison'))
        await expect(spacing).toHaveAttribute('aria-pressed', 'true')
        await expect(sizes.getByText('Spacing card', { exact: true })).toBeVisible()
      }

      await correct(
        'Edit Left padding · Second preview · 8 px',
        settings.getByRole('textbox', { name: 'Left Padding', exact: true }),
        'padding-left',
        '12px',
      )
      await expect(cells('Left padding')).toHaveText(['24 px', '12 px', '-12 px'])
      await correct(
        'Edit Row gap · Second preview · 6 px',
        settings.locator('[data-style-property="row-gap"]'),
        'row-gap',
        '10px',
      )
      await expect(cells('Row gap')).toHaveText(['16 px', '10 px', '-6 px'])
      await expect(cells('Column gap')).toHaveText(['20 px', '10%', '—'])
      expect(errors).toEqual([])
    })

    test('同名元件按實際內文、欄位與文件順序辨識', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'registration-desk',
              type: 'section',
              name: 'Registration desk',
              style: { display: 'contents' },
              children: [
                { id: 'walk-up', type: 'button', name: 'Register', content: 'Walk-up tickets' },
                ...[1, 2].map((index) => ({
                  id: 'online-' + index,
                  type: 'button',
                  name: 'Register',
                  content: 'Join ',
                  children: [
                    {
                      id: 'online-caption-' + index,
                      type: 'text',
                      tagName: 'strong',
                      content: 'the waitlist',
                    },
                    {
                      id: 'desktop-note-' + index,
                      type: 'text',
                      tagName: 'span',
                      content: ' (desk access)',
                      hiddenOn: ['mobile' as const],
                    },
                  ],
                })),
              ],
            },
          ],
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await setPreviewWidth(page, 'First', 420, activate)
      await setPreviewWidth(page, 'Second', 420, activate)

      await activate(button(dialog, 'Select component to edit'))
      await activate(button(dialog, 'Find a component'))
      const finder = page.getByRole('dialog', { name: 'Find a component to edit' })
      const input = finder.getByRole('combobox')
      await expect(input).toBeFocused()
      const results = finder.getByRole('option')
      await input.fill('register desk access')
      await expect(results).toHaveCount(0)
      await input.fill('register 420px')
      const registrations = finder.getByRole('option', { name: /^Register ·/ })
      await expect(registrations).toHaveCount(6)
      await expect(registrations.filter({ hasText: 'Walk-up tickets' })).toHaveCount(2)
      await expect(registrations.filter({ hasText: 'Join the waitlist' })).toHaveCount(4)
      await input.fill('first preview 420px register join the waitlist')
      await expect(results).toHaveCount(2)
      await expect(results.first()).toHaveAccessibleName(
        'Register · Mobile · 420 px · First preview',
      )
      await input.fill('second preview 420px register join the waitlist')
      await expect(results).toHaveCount(2)
      const duplicate = results.filter({ hasText: 'Occurrence 2 in page order' })
      await expect(duplicate).toHaveAccessibleName('Register · Mobile · 420 px · Second preview')
      await expect(duplicate).toHaveAttribute(
        'aria-description',
        'Join the waitlist · Page › Registration desk · Occurrence 2 in page order',
      )
      if (!touch) {
        await input.press('ArrowDown')
        await expect(duplicate).toHaveAttribute('aria-selected', 'true')
      }
      await capture(page, info, touch ? 'find-location-320' : 'find-location-desktop')
      await activate(touch ? duplicate : input)
      await expect(dialog).toBeHidden()
      await expect(canvas(page).locator('[data-sigil-id="online-2"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await activate(button(page, 'Return to device comparison'))
      await activate(button(dialog, 'Select component to edit'))
      const second = dialog.getByRole('region').nth(1)
      await expect(second).toBeFocused()

      await activate(button(dialog, 'Find a component'))
      await input.fill('second preview registration-desk')
      await expect(results).toHaveCount(1)
      await activate(button(finder, 'Locate in preview'))
      await activate(touch ? results.first() : input)
      await expect(finder).toBeHidden()
      await expect(dialog).toBeVisible()
      await expect(second).toBeFocused()
      const first = pane(dialog, 0)
      const mobile = pane(dialog, 1)
      await expect.poll(() => candidate(first)).toBeUndefined()
      await expect.poll(() => candidate(mobile)).toBe('walk-up')
      const location = await point(mobile, '[data-sigil-id="walk-up"]')
      if (touch) await page.touchscreen.tap(location.x, location.y)
      else await second.press('Enter')
      await expect(dialog).toBeHidden()
      await expect(canvas(page).locator('[data-sigil-id="registration-desk"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      expect(errors).toEqual([])
    })
  })
}

test('圖片裁切報告可載入延遲圖片、按比例篩選、定位並回原欄重測', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 880 })
  const errors = await prepareDemo(page)
  let releaseEager!: () => void
  const eagerImage = new Promise<void>((resolve) => {
    releaseEager = resolve
  })
  let releaseImage!: () => void
  const delayedImage = new Promise<void>((resolve) => {
    releaseImage = resolve
  })
  await page.route('**/long-page-crop-test.svg', async (route) => {
    await delayedImage
    await route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#536da0"/></svg>',
    })
  })
  await page.route('**/eager-crop-test.svg', async (route) => {
    await eagerImage
    await route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#536da0"/></svg>',
    })
  })
  await page.goto('/fixtures/viewport-sdk.html?image-width&mobile-image')
  const cover = canvas(page).locator('[data-sigil-id="cover-photo"]')
  await expect(cover).toHaveJSProperty('naturalWidth', 1200)
  const source = (await cover.getAttribute('src'))!
  await page.evaluate((src) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'banner-photo',
          type: 'image',
          name: 'Workshop banner',
          attributes: { src },
          style: { display: 'block', width: '200px', height: '100px', 'object-fit': 'cover' },
          responsiveStyles: { mobile: { height: '200px' } },
        },
        {
          id: 'program-photo',
          type: 'image',
          name: 'Program photo',
          attributes: { src: '/eager-crop-test.svg' },
          style: { display: 'block', width: '120px', height: '200px', 'object-fit': 'cover' },
          responsiveStyles: { mobile: { 'object-fit': 'contain' } },
        },
        {
          id: 'phone-art',
          type: 'image',
          name: 'Phone art',
          attributes: { src },
          style: { display: 'block', width: '120px', height: '240px', 'object-fit': 'contain' },
          responsiveStyles: { mobile: { 'object-fit': 'cover' } },
        },
        { id: 'gap', type: 'section', style: { height: '6000px' } },
        {
          id: 'late-photo',
          type: 'image',
          name: 'Exhibition art',
          attributes: { src: '/long-page-crop-test.svg', loading: 'lazy' },
          style: { display: 'block', width: '100px', height: '200px', 'object-fit': 'cover' },
        },
        {
          id: 'hidden-photo',
          type: 'image',
          name: 'Hidden photo',
          hidden: true,
          attributes: { src },
          style: { display: 'block', width: '100px', height: '200px', 'object-fit': 'cover' },
        },
      ],
    })
  }, source)
  const activate = (control: Locator) => control.press('Enter')
  await activate(button(page, 'Preview'))
  await activate(button(page, 'Compare devices'))
  const dialog = compare(page)
  await expect(button(dialog, 'Swap previews')).toBeEnabled()
  await activate(button(dialog, 'Check layout'))
  const report = page.getByRole('dialog', { name: 'Layout checks', exact: true })
  const desktop = report.getByRole('region', { name: 'Desktop · 1024 px' })
  const mobile = report.getByRole('region', { name: 'Mobile · 375 px' })
  const search = report.getByRole('searchbox', { name: 'Search issues' })
  const scope = report.getByRole('combobox', { name: 'Issue scope' })
  try {
    await activate(button(report, 'Image crops'))
    await expect(report.getByText('Loading preview images…')).toBeVisible()
    releaseEager()
    await expect(desktop).toContainText('Unmeasured images: 1')
    await expect(mobile).toContainText('Cropped: 2 · Measured: 3')
    await expect(desktop.locator('li').first()).toContainText('Program photo')
    await expect(mobile.locator('li').first()).toContainText('66.7% cropped')
    await expect(report.getByText('Hidden photo')).toHaveCount(0)
    await activate(button(report, 'Load remaining images and recheck'))
    await expect(report.getByText('Loading preview images…')).toBeVisible()
  } finally {
    releaseEager()
    releaseImage()
  }
  await expect(desktop).toContainText('Cropped: 3 · Measured: 4')
  await expect(desktop.locator('li').first()).toContainText('Exhibition art')
  await expect(mobile).toContainText('Cropped: 3 · Measured: 4')
  await capture(page, info, 'image-crop-report')

  await scope.selectOption('unique')
  await expect(desktop.locator('li')).toHaveCount(1)
  await expect(desktop.locator('li')).toContainText('Program photo')
  await expect(mobile.locator('li')).toHaveCount(1)
  await expect(mobile.locator('li')).toContainText('Phone art')
  await scope.selectOption('different')
  await expect(desktop.locator('li')).toHaveCount(1)
  await expect(desktop.locator('li')).toContainText(
    'Here 25% · Other 33.3% (+8.3 percentage points)',
  )
  await expect(mobile.locator('li')).toContainText(
    'Here 33.3% · Other 25% (-8.3 percentage points)',
  )
  const tsv = await downloadLayoutReport(page, report, 'crop', activate, info)
  expect(tsv.filter((row) => row['Record type'] === 'Issue').map((row) => row['Crop (%)'])).toEqual(
    ['25', '33.3'],
  )

  await search.fill('375px Workshop banner')
  const tryFocus = button(mobile, 'Try focus for Workshop banner · Mobile · 375 px')
  await activate(tryFocus)
  const trial = page.getByRole('dialog', { name: 'Compare image sources', exact: true })
  const horizontal = trial.getByRole('slider', { name: 'Horizontal focus', exact: true })
  await expect(horizontal).toBeFocused()
  await horizontal.press('Home')
  await activate(button(trial, 'Discard adjustments'))
  await expect(tryFocus).toBeFocused()
  await expect(mobile.getByRole('group', { name: 'Recheck result' })).toHaveCount(0)
  await activate(tryFocus)
  await expect(horizontal).toHaveValue('50')
  await horizontal.press('End')
  await activate(button(trial, 'Apply focus'))
  await expect(trial).toBeHidden()
  await expect(search).toHaveValue('375px Workshop banner')
  await expect(scope).toHaveValue('different')
  const focusReview = mobile.getByRole('group', { name: 'Recheck result' })
  await expect(focusReview).toBeFocused()
  await expect(focusReview).toContainText('Focus adjustments applied')
  await expect(focusReview).toContainText('50% / 50% → 100% / 50%')
  await expect(focusReview).toContainText('Crop stays at 33.3%')
  await capture(page, info, 'image-crop-trial-recheck')
  const trialTsv = await downloadLayoutReport(page, report, 'crop', activate, info, '-focus-trial')
  expect(trialTsv.find((row) => row['Record type'] === 'Recheck result')?.Finding).toContain(
    '50% / 50% → 100% / 50%',
  )

  await scope.selectOption('all')
  await search.fill('375px Phone art')
  await activate(button(report, 'Locate Phone art in preview'))
  await expect(report).toBeHidden()
  await expect(dialog.getByRole('group', { name: 'Located layout issue' })).toContainText(
    'Phone art',
  )
  await activate(button(dialog, 'Adjust framing'))
  const framing = page.getByRole('group', { name: 'Image framing', exact: true })
  await expect(framing).toBeFocused()
  await expect(button(page, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
  await framing.getByRole('combobox', { name: 'Image fit' }).selectOption('contain')
  await activate(button(page, 'Return to image crop check'))
  await expect(search).toHaveValue('375px Phone art')
  const review = mobile.getByRole('group', { name: 'Recheck result' })
  await expect(review).toContainText('The full image is now visible')
  await expect(review).toContainText('Image crop 66.7% → 0%')
  await expect(review).toContainText('100% of original visible')
  await expect(mobile.locator('li')).toHaveCount(0)
  await capture(page, info, 'image-crop-recheck')
  expect(errors).toEqual([])
})

test.describe('320 px 圖片裁切報告', () => {
  test.use({ viewport: { width: 320, height: 760 }, hasTouch: true })

  test('可從報告點按試調並返回焦點重測結果', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?image-width&mobile-image')
    await expect(canvas(page).locator('[data-sigil-id="cover-photo"]')).toHaveJSProperty(
      'naturalWidth',
      1200,
    )
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('cover-photo', {
        style: { height: '96px', 'object-fit': 'cover', 'object-position': '50% 50%' },
        responsiveStyles: { mobile: { height: '256px' } },
      })
    })
    await button(page, 'Preview').tap()
    await button(page, 'Compare devices').tap()
    const dialog = compare(page)
    await button(dialog, 'Check layout').tap()
    const report = page.getByRole('dialog', { name: 'Layout checks', exact: true })
    await button(report, 'Image crops').tap()
    const mobile = report.getByRole('region', { name: 'Mobile · 375 px' })
    const tryFocus = button(mobile, 'Try focus for Workshop cover · Mobile · 375 px')
    await expect(tryFocus).toBeVisible()
    expect((await tryFocus.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await tryFocus.tap()
    const trial = page.getByRole('dialog', { name: 'Compare image sources', exact: true })
    const second = trial.getByRole('group', { name: 'Second preview', exact: true })
    const surface = second.locator('[data-crop-pan="x"]')
    await surface.scrollIntoViewIfNeeded()
    await surface.tap({ position: { x: 3, y: (await surface.boundingBox())!.height / 2 } })
    await button(trial, 'Apply focus').tap()
    const result = mobile.getByRole('group', { name: 'Recheck result' })
    await expect(result).toBeFocused()
    await expect(result).toContainText('50% / 50% → 0% / 50%')
    await expect(button(report, 'Close')).toBeInViewport()
    await capture(page, info, 'image-crop-trial-320')
    expect(errors).toEqual([])
  })
})

test('Studio 從外框高度及外觀編輯手機設定並返回重測', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.addInitScript(
    (draft) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(draft)),
    {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [
          {
            id: 'schedule-card',
            type: 'section',
            name: '時刻表卡片',
            style: {
              width: '200px',
              height: '100px',
              'box-sizing': 'border-box',
              'background-color': '#ffffff',
            },
            responsiveStyles: {
              mobile: { width: '160px', height: '72px', 'background-color': '#e2e8f0' },
            },
            children: [{ id: 'schedule-note', type: 'text', content: '活動時刻表' }],
          },
        ],
      },
    },
  )
  await page.goto('/activity/')
  await button(page, '預覽').press('Enter')
  await button(page, '比較裝置').press('Enter')
  const dialog = compare(page)
  await expect(button(dialog, '交換位置')).toBeEnabled()
  await button(dialog, '第二欄預覽尺寸').press('Enter')
  const previewSize = page.getByRole('dialog', { name: '第二欄預覽尺寸', exact: true })
  await previewSize.getByRole('spinbutton', { name: '高度（px）' }).fill('470')
  await button(previewSize, '套用').press('Enter')
  await button(dialog, '選取元件來編輯').press('Enter')
  await button(dialog, '搜尋元件').press('Enter')
  const finder = page.getByRole('dialog', { name: '搜尋要編輯的元件' })
  const query = finder.getByRole('combobox')
  await query.fill('375px schedule-card')
  await expect(finder.getByRole('option')).toHaveCount(1)
  await button(finder, '在預覽定位').press('Enter')
  await query.press('Enter')
  await button(dialog, '比較元件尺寸').press('Enter')
  const sizes = page.getByRole('dialog', { name: '比較元件尺寸' })
  const height = (value: number) => button(sizes, `編輯高度 · 第二欄 · 手機 · 375 px · ${value} px`)
  await height(72).press('Enter')
  const panel = page.locator('.sigil-inspector')
  const field = panel.locator('[data-style-property="height"]')
  await expect(field).toBeFocused()
  expect(
    await page
      .locator('iframe.sigil-canvas-iframe')
      .evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerHeight),
  ).toBe(470)
  await expect(panel.locator('[data-style-device]')).toHaveAttribute('data-style-device', 'mobile')
  await expect(field).toHaveValue('72px')
  await field.fill('88px')
  await field.press('Enter')
  await expect(canvas(page).locator('[data-sigil-id=schedule-card]')).toHaveCSS('height', '88px')
  await button(page, '返回裝置比較').press('Enter')
  await expect(height(88)).toBeFocused()
  const first = sizes.getByRole('row').filter({
    has: page.getByRole('rowheader', { name: /^第一欄/ }),
  })
  await expect(first.getByRole('cell')).toHaveText(['200 px', '100 px'])
  await button(sizes, '外觀').press('Enter')
  const background = (value: string) =>
    button(sizes, `編輯背景顏色 · 第二欄 · 手機 · 375 px · ${value}`)
  await background('#e2e8f0').press('Enter')
  const color = panel
    .locator('.sigil-color-field[data-color-property="background-color"]')
    .getByRole('textbox', { name: '背景顏色', exact: true })
  await expect(color).toBeFocused()
  await expect(color).toHaveValue('#e2e8f0')
  await color.fill('#cbd5e1')
  await color.press('Enter')
  await button(page, '返回裝置比較').press('Enter')
  const appearance = sizes.getByRole('table', { name: '外觀', exact: true })
  await expect(appearance).toBeVisible()
  await expect(background('#cbd5e1')).toBeFocused()
  await expect(appearance.getByRole('row', { name: /^背景顏色/ }).getByRole('cell')).toHaveText([
    '#ffffff',
    '#cbd5e1',
  ])
  const mobileOpacity = (value: string) =>
    button(appearance, `編輯不透明度 · 第二欄 · 手機 · 375 px · ${value}`)
  await mobileOpacity('100%').press('Enter')
  const opacity = page.getByRole('group', { name: '調整不透明度', exact: true })
  const amount = opacity.getByRole('spinbutton')
  await expect(amount).toBeFocused()
  await amount.fill('55')
  await button(opacity, '套用不透明度').press('Enter')
  await button(page, '返回裝置比較').press('Enter')
  await expect(mobileOpacity('55%')).toBeFocused()
  await button(sizes, '在第二欄試用第一欄外觀').press('Enter')
  await expect(appearance.getByRole('row', { name: /^背景顏色/ }).getByRole('cell')).toHaveText([
    '#ffffff',
    '#ffffff',
  ])
  await button(sizes, '原樣').press('Enter')
  await expect(appearance.getByRole('row', { name: /^背景顏色/ }).getByRole('cell')).toHaveText([
    '#ffffff',
    '#cbd5e1',
  ])
  await button(sizes, '捨棄試排').press('Enter')
  await expect(button(sizes, '在第二欄試用第一欄外觀')).toBeFocused()
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? 'Studio 320 px 觸控' : 'SDK 鍵盤', () => {
    test.use({
      viewport: { width: touch ? 320 : 1360, height: touch ? 700 : 860 },
      hasTouch: touch,
    })

    test('從文字溢出報告試排換行，取消或套用後在原寬度重測', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const label = (en: string, zh: string) => (touch ? zh : en)
      const name = label('Registration code', '報名須知')
      const children: ComponentNode[] = [
        touch
          ? {
              id: 'word-wrap-trial',
              type: 'text',
              tagName: 'p',
              name,
              content: 'Show this confirmation and your workshop ticket when you arrive.',
              style: { 'font-family': 'monospace', 'font-size': '16px' },
              responsiveStyles: { mobile: { 'white-space': 'nowrap', color: '#325349' } },
            }
          : {
              id: 'trial-copy-wrapper',
              type: 'text',
              tagName: 'p',
              style: { 'font-family': 'monospace', 'font-size': '16px' },
              children: [
                {
                  id: 'word-wrap-trial',
                  type: 'text',
                  tagName: 'strong',
                  name,
                  content: 'X'.repeat(80),
                },
              ],
            },
      ]
      if (touch) {
        await page.addInitScript(
          (draft) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(draft)),
          { version: 1, root: { id: 'trial-page', type: 'section', children } },
        )
      }
      await page.goto(touch ? '/activity/' : '/fixtures/viewport-sdk.html?sections')
      if (!touch) {
        await page.evaluate((children) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children })
        }, children)
      }
      const read = () =>
        page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree(),
        )
      const before = touch ? undefined : await read()
      await activate(button(page, label('Preview', '預覽')))
      await activate(button(page, label('Compare devices', '比較裝置')))
      const dialog = compare(page)
      if (touch) {
        const widthName = '第二欄預覽尺寸'
        await activate(dialog.getByRole('button', { name: new RegExp('^' + widthName) }))
        const width = page
          .getByRole('dialog', { name: widthName, exact: true })
          .getByRole('spinbutton', { name: '寬度（px）' })
        await width.fill('412')
        await width.press('Enter')
      } else await setPreviewWidth(page, 'Second', 412, activate)
      await activate(button(dialog, label('Check layout', '檢查版面')))
      const report = page.getByRole('dialog', {
        name: label('Layout checks', '版面檢查'),
        exact: true,
      })
      const mobileName = label('Mobile · 412 px', '手機 · 412 px')
      const mobile = report.getByRole('region', { name: mobileName, exact: true })
      const search = report.getByRole('searchbox', { name: label('Search issues', '搜尋問題') })
      await search.fill('412px')
      const tryWrap = button(
        mobile,
        label(`Try wrapping for ${name} · ${mobileName}`, `試排「${name}」的換行 · ${mobileName}`),
      )
      const form = page.getByRole('group', {
        name: label('Adjust text wrapping', '調整文字換行'),
        exact: true,
      })
      const returnToCheck = button(page, label('Return to overflow check', '返回溢出檢查'))
      const status = form.getByRole('status').filter({
        hasText: touch
          ? /頁面橫向溢出|頁面符合預覽寬度/
          : /Page overflow|Page fits the preview width/,
      })
      const beforeMessage = touch ? /頁面橫向溢出 \d+ px/ : /Page overflow \d+ px/
      const fixedMessage = label('Page fits the preview width', '頁面符合預覽寬度')
      const change = button(form, label('Wrap long words', '一般換行'))
      const property = touch ? 'white-space' : 'overflow-wrap'
      const value = touch ? 'normal' : 'anywhere'
      const target = canvas(page).locator('[data-sigil-id="word-wrap-trial"]')
      const fitted = page.locator('.sigil-canvas-viewport[data-viewport-fitted]')
      const inlineValue = () =>
        target.evaluate(
          (node: HTMLElement, property) => node.style.getPropertyValue(property),
          property,
        )
      async function openTrial() {
        await activate(tryWrap)
        await expect(report).toBeHidden()
        await expect(page.locator('.sigil-canvas-iframe')).toHaveCSS('width', '412px')
        await expect(form.getByRole('combobox')).toHaveValue(property)
        await expect(status).toContainText(beforeMessage)
        if (touch) await expect(fitted).toHaveCount(1)
      }
      await openTrial()
      await activate(change)
      await expect(target).toHaveCSS(property, value)
      await expect(status).toContainText(fixedMessage)
      if (before) expect(await read()).toEqual(before)
      else expect(await inlineValue()).toBe('nowrap')
      await activate(button(form, label('View original', '查看原換行')))
      await expect(status).toContainText(beforeMessage)
      await activate(button(form, label('Back to preview', '回到試排')))
      await expect(status).toContainText(fixedMessage)
      await expect(status).toBeInViewport({ ratio: 0.95 })
      await expect(target).toBeInViewport({ ratio: 0.95 })
      await expect(returnToCheck).toBeInViewport({ ratio: 0.95 })
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('overflow-wrap-trial-320.png'),
          animations: 'disabled',
        })
      await activate(returnToCheck)
      await expect(form).toBeHidden()
      await expect(tryWrap).toBeVisible()
      await expect(fitted).toHaveCount(0)
      if (before) expect(await read()).toEqual(before)
      else expect(await inlineValue()).toBe('nowrap')

      await openTrial()
      await activate(change)
      await activate(button(form, label('Apply text wrapping', '套用文字換行')))
      await expect(form).toBeHidden()
      await expect(returnToCheck).toBeFocused()
      if (before) {
        const saved = findNode(await read(), 'word-wrap-trial')
        expect(saved?.style).toEqual(findNode(before, 'word-wrap-trial')?.style)
        expect(saved?.responsiveStyles?.mobile).toMatchObject({ [property]: value })
      } else expect(await inlineValue()).toBe(value)
      await activate(returnToCheck)
      const recheck = mobile.getByRole('group', { name: label('Recheck result', '重新檢查結果') })
      await expect(recheck).toBeFocused()
      await expect(recheck).toContainText(
        label('No longer listed as an overflow source', '已不在溢出清單中'),
      )
      await expect(search).toHaveValue('412px')
      await expect(tryWrap).toHaveCount(0)
      await expect(
        mobile.getByText(label('Fits the viewport', '符合預覽寬度'), { exact: true }),
      ).toBeVisible()
      expect(errors).toEqual([])
    })
  })
}

test('Studio 可從文字溢出跳到長字換行，修正後手機符合預覽寬度', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.addInitScript(
    (draft) => {
      localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(draft))
    },
    {
      version: 1,
      root: {
        id: 'overflow-page',
        type: 'section',
        children: [
          {
            id: 'overflow-instructions',
            type: 'text',
            tagName: 'p',
            style: { 'font-size': '12px', 'font-family': 'monospace' },
            children: [
              {
                id: 'overflow-identifier',
                type: 'text',
                tagName: 'strong',
                name: '報名代碼',
                content: 'X'.repeat(80),
              },
            ],
          },
        ],
      },
    },
  )
  await page.goto('/activity/')
  await button(page, '預覽').press('Enter')
  await button(page, '比較裝置').press('Enter')
  const dialog = compare(page)
  const check = button(dialog, '檢查版面')
  const report = page.getByRole('dialog', { name: '版面檢查' })
  const mobile = report.getByRole('region', { name: '手機 · 375 px' })
  await check.press('Enter')
  const edit = button(mobile, '編輯 報名代碼')
  await expect(edit).toHaveAttribute('aria-description', /^文字行超出預覽/)
  await edit.press('Enter')
  const panel = page.locator('.sigil-inspector')
  const wrap = panel.getByLabel('長字換行', { exact: true })
  await expect(wrap).toBeFocused()
  await expect(panel.locator('[data-style-device]')).toHaveAttribute('data-style-device', 'mobile')
  await wrap.selectOption('anywhere')
  await expect(canvas(page).locator('[data-sigil-id="overflow-identifier"]')).toHaveCSS(
    'overflow-wrap',
    'anywhere',
  )
  await capture(page, info, 'overflow-studio-wrap')
  await button(page, '返回溢出檢查').press('Enter')
  const recheck = mobile.getByRole('group', { name: '重新檢查結果' })
  await expect(recheck).toBeFocused()
  await expect(recheck).toContainText('報名代碼')
  await expect(recheck).toContainText('已不在溢出清單中')
  await expect(mobile.getByText('符合預覽寬度', { exact: true })).toBeVisible()
  await expect(edit).toHaveCount(0)
  expect(errors).toEqual([])
})

test('RTL 頁面捲向左側後仍可找出造成溢出的元件', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.updatePageMetadata?.(engine.toJSON().meta, { language: 'ar', direction: 'rtl' })
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'rtl-overflow',
          type: 'section',
          name: 'Wide timetable',
          style: { width: '520px', height: '30px' },
        },
        {
          id: 'rtl-offscreen',
          type: 'section',
          name: 'Offscreen note',
          style: {
            position: 'absolute',
            right: '510px',
            top: '44px',
            width: '90px',
            height: '28px',
          },
        },
      ],
    })
  })
  await button(page, 'Preview').press('Enter')
  await button(page, 'Compare devices').press('Enter')
  const dialog = compare(page)
  await expect(button(dialog, 'Swap previews')).toBeEnabled()
  const mobile = pane(dialog, 1)
  const leading = await mobile.evaluate((frame: HTMLIFrameElement) => {
    frame.contentWindow!.scrollTo(-100, 0)
    return frame.contentWindow!.getComputedStyle(frame.contentDocument!.documentElement).direction
  })
  expect(leading).toBe('rtl')
  const scrollX = () => mobile.evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.scrollX)
  await expect.poll(scrollX).toBeLessThan(-80)
  const originalLeft = await scrollX()
  await button(dialog, 'Check layout').press('Enter')
  const report = page.getByRole('dialog', { name: 'Layout checks' })
  const mobileReport = report.getByRole('region', { name: 'Mobile · 375 px' })
  await expect(button(mobileReport, 'Edit Wide timetable')).toBeVisible()
  await expect(mobileReport.getByRole('listitem')).toHaveCount(2)
  await button(mobileReport, 'Locate Offscreen note in preview').press('Enter')
  const issue = dialog.getByRole('group', { name: 'Located layout issue' })
  await expect(issue).toContainText('Offscreen note · Mobile · 375 px')
  await expect.poll(scrollX).toBeLessThan(originalLeft)
  const visible = await mobile.evaluate((frame: HTMLIFrameElement) => {
    const marked = frame.contentDocument!.querySelector('[data-sigil-layout-issue-target]')
    const rect = marked?.getBoundingClientRect()
    return rect && rect.right > 0 && rect.left < frame.contentWindow!.innerWidth
  })
  expect(visible).toBe(true)
  await button(issue, 'Back to reading position').press('Enter')
  await expect.poll(async () => Math.abs((await scrollX()) - originalLeft)).toBeLessThan(1)
  expect(errors).toEqual([])
})

test('在手機欄挑選標題、修改手機內距並存檔，在桌面欄挑選行動按鈕', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const desktopTitle = canvas(page).locator('h1')
  const originalPadding = await desktopTitle.evaluate((el) => getComputedStyle(el).paddingTop)
  await button(page, '預覽').click()
  await button(page, '比較裝置').click()
  const dialog = compare(page)
  const desktop = pane(dialog, 0),
    mobile = pane(dialog, 1)
  const browse = await point(desktop, 'a')
  await page.mouse.click(browse.x, browse.y)
  await expect(dialog).toBeVisible()
  expect((await inspectPoint(desktop, 'a')).position).toBe(0)
  await button(dialog, '選取元件來編輯').click()
  const target = await point(mobile, 'h1')
  expect(target).toMatchObject({ id: 'activity-title', innerWidth: 375 })
  await page.mouse.move(target.x, target.y)
  await expect.poll(() => candidate(mobile)).toBe('activity-title')
  await expect.poll(() => candidate(desktop)).toBeUndefined()
  await expect(dialog.locator('.sigil-compare-candidate-label:visible')).toHaveCount(1)
  await capture(page, info, 'mobile-title')
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect(button(page, '手機')).toHaveAttribute('aria-pressed', 'true')
  await expect(desktopTitle).toHaveAttribute('data-sigil-selected', '1')
  const inspector = page.locator('.sigil-inspector')
  const styles = inspector.getByRole('tab', { name: '樣式', exact: true })
  await expect(styles).toBeFocused()
  await expect(inspector.locator('[data-style-device]')).toHaveAttribute(
    'data-style-device',
    'mobile',
  )
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  const padding = inspector.locator('input[data-style-property="padding"]')
  await padding.fill('13px')
  await padding.press('Enter')
  await expect(desktopTitle).toHaveCSS('padding-top', '13px')
  await button(page, '存檔').click()
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await expect(button(page, '存檔')).toBeDisabled()
  const draft = await page.evaluate((): SigilDoc =>
    JSON.parse(localStorage.getItem('sigil-demo-activity-v1')!),
  )
  const title = findNode(draft.root, 'activity-title')!
  expect(title.responsiveStyles?.mobile?.padding).toBe('13px')
  expect(title.style?.padding).toBeUndefined()
  expect(title.responsiveStyles?.tablet?.padding).toBeUndefined()
  await button(page, '預覽').click()
  await button(page, '比較裝置').click()
  await button(dialog, '選取元件來編輯').click()
  const cta = await point(desktop, 'a')
  expect(cta.text).toBe('查看活動資訊')
  await page.mouse.click(cta.x, cta.y)
  await expect(dialog).toHaveCount(0)
  await expect(button(page, '桌面')).toHaveAttribute('aria-pressed', 'true')
  await expect(canvas(page).getByRole('link', { name: '查看活動資訊' })).toHaveAttribute(
    'data-sigil-selected',
    '1',
  )
  await expect(styles).toBeFocused()
  await expect(desktopTitle).toHaveCSS('padding-top', originalPadding)
  await expect(button(page, '存檔')).toBeDisabled()
  expect(errors).toEqual([])
})

test('英文 SDK 可取消挑選保留原先 600 px，再用鍵盤編輯交換位置後的平板欄', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1320, height: 840 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections=1')
  const heading = canvas(page).getByRole('heading', { name: 'Workshop agenda' })
  const search = page.getByRole('searchbox', { name: 'Search layers' })
  await search.fill('Workshop agenda')
  await search.press('Enter')
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await button(page, 'Preview').press('Enter')
  await page.locator('.sigil-viewport-width-trigger').press('Enter')
  const width = page
    .getByRole('dialog', { name: 'Canvas width' })
    .getByRole('spinbutton', { name: 'Width (px)' })
  await width.fill('600')
  await width.press('Enter')
  const trigger = button(page, 'Compare devices')
  await trigger.press('Enter')
  const dialog = compare(page)
  const pick = button(dialog, 'Select component to edit')
  await pick.press('Enter')
  const views = dialog.getByRole('region')
  const selectors = dialog.getByRole('combobox', { name: / preview device$/ })
  await expect(views.first()).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(selectors.last()).toBeFocused()
  const mobileHeading = await point(pane(dialog, 1), 'h1')
  await page.mouse.move(mobileHeading.x, mobileHeading.y)
  await expect.poll(() => candidate(pane(dialog, 1))).toBe('heading')
  await expect(selectors.last()).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(dialog, 'Second preview size')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(views.last()).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => candidate(pane(dialog, 1))).toBe('agenda')
  await expect.poll(() => candidate(pane(dialog, 0))).toBeUndefined()
  await page.keyboard.press('Escape')
  await expect(pick).toHaveAttribute('aria-pressed', 'false')
  await expect(pick).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
  const activeWidth = () =>
    page
      .locator('.sigil-canvas-iframe')
      .evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth)
  expect(await activeWidth()).toBe(600)
  await trigger.press('Enter')
  const first = dialog.getByRole('combobox', { name: 'First preview device' })
  const second = dialog.getByRole('combobox', { name: 'Second preview device' })
  await second.selectOption('tablet')
  await first.selectOption('tablet')
  await expect(second).toHaveValue('desktop')
  await pick.press('Enter')
  await expect(dialog.getByRole('region').first()).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => candidate(pane(dialog, 0))).toBe('agenda')
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => candidate(pane(dialog, 0))).toBe('heading')
  await capture(page, info, 'english-keyboard')
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await expect.poll(activeWidth).toBe(768)
  const settings = page.locator('.sigil-sdk-settings')
  await expect(settings.getByRole('heading', { name: /Styles.*Tablet/ })).toBeFocused()
  await expect(heading).toHaveCSS('font-size', '24px')
  const padding = settings.locator('input[data-style-property="padding"]')
  await padding.fill('17px')
  await padding.press('Enter')
  await expect(heading).toHaveCSS('padding-top', '17px')
  await page.locator('button[data-device="desktop"]').press('Enter')
  await expect(heading).toHaveCSS('padding-top', '0px')
  await page.locator('button[data-device="tablet"]').press('Enter')
  await expect(heading).toHaveCSS('padding-top', '17px')
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  const layout = touch ? '320 px' : 'desktop'
  test.describe(layout + ' custom comparison widths', () => {
    test.use({
      viewport: touch ? { width: 320, height: 812 } : { width: 1320, height: 840 },
      hasTouch: touch,
    })

    test('apply custom and saved widths inside a filtered layout report', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections=1')
      await expect(canvas(page).getByRole('heading', { name: 'Workshop agenda' })).toBeVisible()
      const original = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'registration-banner',
              type: 'section',
              name: 'Registration banner',
              style: { width: '580px', height: '32px' },
            },
          ],
        })
        return engine.toJSON()
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Preview'))
      await activate(button(page, 'Compare devices'))
      const comparison = compare(page)
      await expect(button(comparison, 'Swap previews')).toBeEnabled()
      await activate(button(comparison, 'Check layout'))
      const report = page.getByRole('dialog', { name: 'Layout checks', exact: true })
      const sizes = button(report, 'Size pairs')
      const breakpoint = report.getByRole('combobox', { name: 'Compare breakpoint' })
      const scope = report.getByRole('combobox', { name: 'Issue scope' })
      const query = report.getByRole('searchbox', { name: 'Search issues' })
      const pairs = page.getByRole('dialog', { name: 'Comparison size pairs', exact: true })
      const first = pairs.getByRole('spinbutton', { name: 'First width (px)', exact: true })
      const second = pairs.getByRole('spinbutton', { name: 'Second width (px)', exact: true })
      const apply = button(pairs, 'Apply sizes')

      await breakpoint.selectOption('mobile')
      await scope.selectOption('unique')
      await query.fill('Registration')
      await activate(sizes)
      await expect(first).toBeFocused()
      await expect(first).toHaveValue('480')
      await expect(second).toHaveValue('481')
      await activate(apply)
      await expect(sizes).toBeFocused()
      await expect(breakpoint).toHaveValue('mobile')
      await expect(breakpoint.locator('option[value=""]')).toHaveText('Restore original widths')

      await activate(sizes)
      await first.fill('500')
      await second.fill('7681')
      await activate(apply)
      await expect(second).toBeFocused()
      await expect(second).toHaveAttribute('aria-invalid', 'true')
      await expect(pairs.getByRole('alert')).toHaveText('Enter a whole number from 1 to 7680.')
      if (touch) {
        expect((await apply.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        expect((await first.boundingBox())!.y).toBeCloseTo((await second.boundingBox())!.y, 0)
        expect(await pairs.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
        await capture(page, info, 'layout-width-pairs-320')
        await button(pairs, 'Close').tap()
      } else await second.press('Escape')
      await expect(sizes).toBeFocused()
      await expect(sizes).toHaveAccessibleDescription('First preview 480 px, second preview 481 px')

      await activate(sizes)
      await first.fill('500')
      await second.fill('620')
      if (touch) await apply.tap()
      else await second.press('Enter')
      await expect(sizes).toBeFocused()
      await expect(sizes).toHaveAccessibleDescription('First preview 500 px, second preview 620 px')
      await expect(query).toHaveValue('Registration')
      await expect(scope).toHaveValue('unique')
      await expect(breakpoint).toHaveValue('')
      const narrow = report.getByRole('region', { name: 'Tablet · 500 px' })
      const wide = report.getByRole('region', { name: 'Tablet · 620 px' })
      await expect(narrow.getByRole('listitem')).toContainText('Registration banner')
      await expect(wide.getByText('Fits the viewport', { exact: true })).toBeVisible()
      await capture(page, info, 'layout-custom-widths-' + layout)
      const rows = await downloadLayoutReport(page, report, 'overflow', activate, info, '-custom')
      expect(rows.filter((row) => row['Record type'] === 'Issue')).toMatchObject([
        { 'Component ID': 'registration-banner', 'Viewport width (px)': '500' },
      ])

      await activate(sizes)
      await activate(button(pairs, 'Save current pair'))
      await activate(button(pairs, 'Close'))
      await breakpoint.selectOption('tablet')
      await expect(sizes).toHaveAccessibleDescription('First preview 768 px, second preview 769 px')
      await activate(sizes)
      await activate(button(pairs, 'Apply 500 px / 620 px'))
      await expect(sizes).toHaveAccessibleDescription('First preview 500 px, second preview 620 px')
      await expect(narrow.getByRole('listitem')).toContainText('Registration banner')
      await expect(scope).toHaveValue('unique')
      await expect(query).toHaveValue('Registration')
      await activate(button(report, 'Close'))
      const actual = await Promise.all(
        [0, 1].map((index) =>
          pane(comparison, index).evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth),
        ),
      )
      expect(actual).toEqual([500, 620])
      expect(
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
        ),
      ).toEqual(original)
      expect(errors).toEqual([])
    })

    test('use two tablet widths and return to the exact pane after editing', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections=1')
      const heading = canvas(page).getByRole('heading', { name: 'Workshop agenda' })
      await expect(heading).toBeVisible()
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const comparison = compare(page)
      const first = comparison.getByRole('combobox', { name: 'First preview device' })
      const second = comparison.getByRole('combobox', { name: 'Second preview device' })
      const widths = (side: 'First' | 'Second') =>
        page.getByRole('dialog', { name: side + ' preview size', exact: true })
      const mainWidth = () =>
        page
          .locator('.sigil-canvas-iframe')
          .evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth)
      async function previewWidth(index: number, width: number) {
        await expect
          .poll(() =>
            pane(comparison, index).evaluate(
              (frame: HTMLIFrameElement, size) => ({
                width: frame.contentWindow!.innerWidth,
                matches: frame.contentWindow!.matchMedia('(width: ' + size + 'px)').matches,
              }),
              width,
            ),
          )
          .toEqual({ width, matches: true })
      }
      function openWidth(side: 'First' | 'Second', width?: number) {
        const name = side + ' preview size' + (width ? ' (' + width + ' px)' : '')
        return activate(button(comparison, name))
      }

      await activate(button(page, 'Preview'))
      await activate(page.getByRole('button', { name: /^Canvas width \(\d+ px\)$/ }))
      const main = page.getByRole('dialog', { name: 'Canvas width', exact: true })
      await activate(button(main, '481 px · Tablet'))
      await activate(button(page, 'Compare devices'))
      await openWidth('First')
      const firstWidth = widths('First')
      const input = firstWidth.getByRole('spinbutton', { name: 'Width (px)' })
      await input.fill('0')
      await input.press('Enter')
      await expect(firstWidth.getByRole('alert')).toContainText('7680')
      if (touch) await button(firstWidth, 'Cancel').tap()
      else await input.press('Escape')
      await expect(firstWidth).toBeHidden()
      await expect(comparison).toBeVisible()
      await previewWidth(0, 1024)
      await openWidth('First')
      await expect(button(firstWidth, 'Use canvas width 481 px')).toBeVisible()
      await capture(page, info, 'custom-width-dialog-' + layout)
      await activate(button(firstWidth, 'Use canvas width 481 px'))
      await previewWidth(0, 481)
      await previewWidth(1, 375)
      if (!touch) await expect(button(comparison, 'First preview size (481 px)')).toBeFocused()

      await openWidth('Second')
      const secondWidth = widths('Second')
      await secondWidth.getByRole('spinbutton', { name: 'Width (px)' }).fill('600')
      await activate(button(secondWidth, 'Apply'))
      await previewWidth(0, 481)
      await previewWidth(1, 600)
      await expect(first).toHaveValue('tablet')
      await expect(second).toHaveValue('tablet')
      expect(await mainWidth()).toBe(481)
      await capture(page, info, 'two-tablet-widths-' + layout)

      const swap = button(comparison, 'Swap previews')
      await activate(swap)
      await previewWidth(0, 600)
      await previewWidth(1, 481)
      expect(await mainWidth()).toBe(481)
      await activate(button(comparison, 'Select component to edit'))
      const viewControls = button(comparison, 'Preview controls')
      if (touch) await activate(viewControls)
      await expect(swap).toBeDisabled()
      if (touch) await activate(viewControls)
      const hit = await point(pane(comparison, 0), 'h1')
      if (touch) await page.touchscreen.tap(hit.x, hit.y)
      else await page.mouse.click(hit.x, hit.y)
      await expect(comparison).toHaveCount(0)
      await expect.poll(mainWidth).toBe(600)
      await expect(heading).toHaveAttribute('data-sigil-selected', '1')
      const settings = page.locator('.sigil-sdk-settings')
      await expect(settings.getByRole('heading', { name: /Styles.*Tablet/ })).toBeVisible()
      const padding = settings.locator('input[data-style-property="padding"]')
      await padding.fill('19px')
      await padding.press('Enter')
      await expect(heading).toHaveCSS('padding-top', '19px')
      await activate(button(page, 'Return to device comparison'))
      await previewWidth(0, 600)
      await previewWidth(1, 481)
      await activate(swap)
      await previewWidth(0, 481)
      await previewWidth(1, 600)
      for (const index of [0, 1]) {
        expect(
          await pane(comparison, index).evaluate(
            (frame: HTMLIFrameElement) =>
              frame.contentWindow!.getComputedStyle(frame.contentDocument!.querySelector('h1')!)
                .paddingTop,
          ),
        ).toBe('19px')
      }
      await openWidth('Second', 600)
      await activate(button(secondWidth, 'Use device preset'))
      await previewWidth(0, 481)
      await previewWidth(1, 768)

      await openWidth('First', 481)
      await input.fill('1')
      await activate(button(firstWidth, 'Apply'))
      await openWidth('Second')
      await secondWidth.getByRole('spinbutton', { name: 'Width (px)' }).fill('7680')
      await activate(button(secondWidth, 'Apply'))
      await previewWidth(0, 1)
      await previewWidth(1, 7680)
      await openWidth('First', 1)
      await activate(button(firstWidth, 'Use device preset'))
      await previewWidth(0, 375)
      await previewWidth(1, 7680)
      expect(errors).toEqual([])
    })
  })
}

test.describe('320 px 手機', () => {
  test.use({ viewport: { width: 320, height: 812 }, hasTouch: true })
  test('原尺寸可捲到手機欄頁尾，一次點選直接開啟元件的手機樣式', async ({
    page,
    context,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/activity/')
    await button(page, '預覽').tap()
    await button(page, '比較裝置').tap()
    const dialog = compare(page)
    const mobile = pane(dialog, 1)
    await button(dialog, '原尺寸').tap()
    await button(dialog, '選取元件來編輯').tap()
    const stage = dialog.locator('.sigil-compare-viewport').nth(1)
    const win = (await stage.boundingBox())!
    const x = win.x + win.width * 0.5,
      y = win.y + win.height * 0.82
    const selector = 'h3:last-of-type + [data-sigil-id]'
    expect((await inspectPoint(mobile, selector)).visible).toBe(false)
    if (info.project.name === 'chromium') {
      const session = await context.newCDPSession(page)
      try {
        for (
          let swipe = 0;
          swipe < 12 && !(await inspectPoint(mobile, selector)).visible;
          swipe++
        ) {
          await session.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [{ x, y }],
          })
          for (let step = 1; step <= 6; step++)
            await session.send('Input.dispatchTouchEvent', {
              type: 'touchMove',
              touchPoints: [{ x, y: y - win.height * 0.1 * step }],
            })
          await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        }
      } finally {
        await session.detach()
      }
    } else {
      await page.mouse.move(x, y)
      for (let i = 0; i < 4 && !(await inspectPoint(mobile, selector)).visible; i++) {
        await page.mouse.wheel(0, 1200)
        await mobile.evaluate(
          () =>
            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        )
      }
    }
    // The final swipe can leave the target moving under the recorded touch coordinate.
    let lastPoint: Awaited<ReturnType<typeof inspectPoint>> | undefined
    await expect
      .poll(async () => {
        const current = await inspectPoint(mobile, selector)
        const settled =
          current.visible &&
          lastPoint !== undefined &&
          current.position === lastPoint.position &&
          current.x === lastPoint.x &&
          current.y === lastPoint.y
        lastPoint = current
        return settled
      })
      .toBe(true)
    await capture(page, info, 'touch')
    const target = await point(mobile, selector)
    expect(target.position).toBeGreaterThan(200)
    expect(target.text).toBe('可以，老師會從構圖開始示範，再陪你完成印製。')
    await expect(dialog).toBeVisible()
    await page.touchscreen.tap(target.x, target.y)
    await expect(dialog).toHaveCount(0)
    const drawer = page.locator('[data-compact-panel="settings"]')
    await expect(drawer).toBeVisible()
    await expect(drawer.getByRole('tab', { name: '樣式', exact: true })).toBeFocused()
    const selected = canvas(page).locator('[data-sigil-selected="1"]')
    await expect(selected).toHaveText(target.text!)
    await expect(drawer.locator('[data-style-device]')).toHaveAttribute(
      'data-style-device',
      'mobile',
    )
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await capture(page, info, 'touch-inspector')
    expect(errors).toEqual([])
  })
})

test('手機欄捲動內層場次後，Enter 編輯游標下方的新場次', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const sheet: SigilDoc = {
    version: 1,
    root: {
      id: 'workshop',
      type: 'section',
      children: [
        { id: 'heading', type: 'text', tagName: 'h1', content: '版畫教室場次' },
        {
          id: 'sessions',
          type: 'section',
          style: { height: '180px', overflow: 'auto' },
          children: Array.from({ length: 12 }, (_, i) => ({
            id: 'session-' + i,
            type: 'text',
            tagName: 'p',
            content: '第 ' + (i + 1) + ' 場版畫課',
            style: { height: '72px', margin: '0' },
          })),
        },
        { id: 'footer', type: 'text', content: '工作室地址', style: { 'min-height': '120vh' } },
      ],
    },
  }
  await page.addInitScript(
    (draft) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(draft)),
    sheet,
  )
  await page.goto('/activity/')
  await button(page, '預覽').click()
  await button(page, '比較裝置').click()
  const dialog = compare(page)
  await button(dialog, '選取元件來編輯').click()
  const mobile = pane(dialog, 1)
  const target = await point(mobile, '[data-sigil-id="session-0"]')
  await page.mouse.move(target.x, target.y)
  await expect.poll(() => candidate(mobile)).toBe('session-0')
  const scale = await mobile.evaluate(
    (el: HTMLIFrameElement) => el.getBoundingClientRect().width / el.offsetWidth,
  )
  await page.mouse.wheel(0, 216 * scale)
  await expect
    .poll(() =>
      mobile.evaluate(
        (el: HTMLIFrameElement) =>
          el.contentDocument!.querySelector('[data-sigil-id="sessions"]')!.scrollTop,
      ),
    )
    .toBeGreaterThan(180)
  await expect.poll(() => candidate(mobile)).toBe('session-3')
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect(canvas(page).locator('[data-sigil-selected="1"]')).toHaveText('第 4 場版畫課')
  await expect(page.locator('.sigil-inspector [data-style-device]')).toHaveAttribute(
    'data-style-device',
    'mobile',
  )
  expect(errors).toEqual([])
})
