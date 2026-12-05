import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { findNode } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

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

async function setPreviewWidth(
  page: Page,
  side: 'First' | 'Second',
  width: number,
  activate: (control: Locator) => Promise<void>,
) {
  const label = side + ' preview width'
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
      const check = button(dialog, 'Check horizontal overflow')
      const report = page.getByRole('dialog', { name: 'Check horizontal overflow' })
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
      await expect(narrow.getByText('Locked wide divider', { exact: true })).toBeVisible()
      await expect(button(narrow, 'Edit Locked wide divider')).toHaveCount(0)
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
      await capture(page, info, touch ? 'overflow-recheck-320' : 'overflow-recheck-desktop')

      await activate(editText)
      const whitespace = settings.getByLabel('Whitespace and wrapping', { exact: true })
      const copy = canvas(page).locator('[data-sigil-id="overflow-copy"]')
      await expect(whitespace).toBeFocused()
      await expect(copy).toHaveCSS('white-space', 'nowrap')
      await whitespace.selectOption('normal')
      await expect(copy).toHaveCSS('white-space', 'normal')
      await activate(returnToCheck)
      await expect(recheck).toBeFocused()
      await expect(recheck).toContainText('Unbroken registration code')
      await expect(recheck).toContainText('Still listed as an overflow source')
      await expect(recheck).toContainText(/Component overflow \d+ px → \d+ px/)
      await expect(narrow.getByRole('listitem').first().getByRole('button')).toHaveAccessibleName(
        'Edit Unbroken registration code',
      )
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
      await expect(narrow.getByRole('listitem')).toHaveCount(1)
      await activate(close)
      await expect(check).toBeFocused()
      await activate(button(dialog, 'Close'))
      await activate(button(page, 'Return to device comparison'))
      await expect(dialog).toBeVisible()
      await expect(report).toBeHidden()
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
              style: { 'box-sizing': 'border-box', width: '50vw', height: 'calc(10vw + 8px)' },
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
      const hasHorizontalOverflow = await sizes.evaluate((el) => el.scrollWidth > el.clientWidth)
      expect(hasHorizontalOverflow).toBe(false)
      await capture(page, info, touch ? 'measure-component-320' : 'measure-component-desktop')
      if (touch) await activate(close)
      else await close.press('Escape')
      await expect(sizes).toBeHidden()
      await expect(dialog).toBeVisible()
      await expect(measure).toBeFocused()

      await activate(button(dialog, 'Actual size'))
      await activate(measure)
      await verifySizes()
      await activate(close)
      await activate(button(dialog, 'Fit to panel'))
      await locate('wide-sample')
      await activate(measure)
      await expect(first.getByRole('cell')).toHaveText('Hidden at this width')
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
  const check = button(dialog, '檢查橫向溢出')
  const report = page.getByRole('dialog', { name: '檢查橫向溢出' })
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
  await expect
    .poll(() => mobile.evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.scrollX))
    .toBeLessThan(-80)
  await button(dialog, 'Check horizontal overflow').press('Enter')
  const report = page.getByRole('dialog', { name: 'Check horizontal overflow' })
  const mobileReport = report.getByRole('region', { name: 'Mobile · 375 px' })
  await expect(button(mobileReport, 'Edit Wide timetable')).toBeVisible()
  await expect(mobileReport.getByRole('listitem')).toHaveCount(1)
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
  const width = page.getByRole('dialog', { name: 'Canvas width' }).getByRole('spinbutton')
  await width.fill('600')
  await width.press('Enter')
  const trigger = button(page, 'Compare devices')
  await trigger.press('Enter')
  const dialog = compare(page)
  const pick = button(dialog, 'Select component to edit')
  await pick.press('Enter')
  const views = dialog.getByRole('region')
  const selectors = dialog.getByRole('combobox')
  await expect(views.first()).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(selectors.last()).toBeFocused()
  const mobileHeading = await point(pane(dialog, 1), 'h1')
  await page.mouse.move(mobileHeading.x, mobileHeading.y)
  await expect.poll(() => candidate(pane(dialog, 1))).toBe('heading')
  await expect(selectors.last()).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(dialog, 'Second preview width')).toBeFocused()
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
        page.getByRole('dialog', { name: side + ' preview width', exact: true })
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
        const name = side + ' preview width' + (width ? ' (' + width + ' px)' : '')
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
      if (!touch) await expect(button(comparison, 'First preview width (481 px)')).toBeFocused()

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
      await expect(swap).toBeDisabled()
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
