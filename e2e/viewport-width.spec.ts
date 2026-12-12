import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilApp } from '@cluion/sigil-app'
import { pathToFileURL } from 'node:url'
import { prepareDemo } from './demo-fixture'

// The comparison frames disable scripts, including Playwright's DOM snapshots.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const studioDocument: SigilDoc = {
  version: 1,
  root: {
    id: 'agenda',
    type: 'section',
    children: [
      {
        id: 'heading',
        type: 'text',
        tagName: 'h1',
        content: '工作坊場次',
        style: { 'font-size': '32px' },
        responsiveStyles: { tablet: { 'font-size': '24px' }, mobile: { 'font-size': '16px' } },
      },
      {
        id: 'row',
        type: 'section',
        style: { display: 'flex', 'justify-content': 'flex-end' },
        children: [
          {
            id: 'details',
            type: 'section',
            tagName: 'details',
            children: [
              { id: 'summary', type: 'text', tagName: 'summary', content: '查看場次' },
              { id: 'time', type: 'text', content: '下午兩點' },
            ],
          },
        ],
      },
    ],
  },
}

const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const trigger = (page: Page) => page.locator('.sigil-viewport-width-trigger')
const dialog = (page: Page) => page.getByRole('dialog', { name: /^(畫布寬度|Canvas width)$/ })
const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })

async function openStudio(page: Page, document = studioDocument) {
  const errors = await prepareDemo(page)
  await page.addInitScript((doc) => {
    if (!localStorage.getItem('sigil-demo-activity-v1'))
      localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
    localStorage.setItem('sigil-theme', 'dark')
  }, document)
  await page.goto('/activity/')
  await expect(canvas(page).getByRole('heading', { name: '工作坊場次' })).toBeVisible()
  return errors
}

async function openWidth(page: Page) {
  const more = button(page, '更多工具')
  if (!(await trigger(page).isVisible()) && (await more.isVisible())) await more.click()
  await trigger(page).click()
  const field = dialog(page).getByRole('spinbutton', { name: /^(寬度（px）|Width \(px\))$/ })
  await expect(field).toBeFocused()
  return field
}

async function applyWidth(page: Page, width: number) {
  const field = await openWidth(page)
  await field.fill(String(width))
  await field.press('Enter')
  await expect(dialog(page)).toBeHidden()
  await expectViewport(page, width)
}

for (const touch of [false, true]) {
  test.describe(touch ? 'Studio 320 px 對齊參考線' : 'SDK 桌面對齊參考線', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 760 : 900 },
      hasTouch: touch,
    })

    test('設定裝置欄格，與畫布一起縮放並保留編輯操作', async ({ page }, info) => {
      const errors = touch ? await openStudio(page) : await prepareDemo(page)
      if (!touch) await page.goto('/fixtures/viewport-sdk.html?sections&workspace-session=guides')
      const text = (zh: string, en: string) => (touch ? zh : en)
      const use = (target: Locator) => (touch ? target.tap() : target.press('Enter'))
      const canvasFrame = page.locator('.sigil-canvas-iframe')
      const overlay = page.locator('.sigil-canvas-alignment-grid')
      const title = text('設定對齊參考線', 'Configure alignment guides')
      const command = button(page, text('搜尋指令', 'Search commands'))
      const guides = page.getByRole('dialog', { name: title, exact: true })
      const apply = guides.getByRole('button', { name: text('顯示參考線', 'Show guides') })
      const fields = (zh: string, en: string) =>
        guides.getByRole('spinbutton', { name: text(zh, en), exact: true })
      const columns = fields('欄數', 'Columns')
      const margin = fields('左右留白（px）', 'Side margins (px)')
      const gap = fields('欄距（px）', 'Column gap (px)')
      const center = guides.getByRole('checkbox', { name: text('顯示中線', 'Show center line') })
      const zoom = page.getByRole('combobox', { name: text('編輯倍率', 'Editing zoom') })
      async function run(name: string) {
        await use(command)
        const palette = page.getByRole('dialog', { name: text('指令面板', 'Command palette') })
        await palette.getByRole('combobox').fill(name)
        await use(palette.getByRole('option', { name, exact: true }))
      }
      async function openGuides() {
        await run(title)
        await expect(columns).toBeFocused()
      }
      const toggle = text('切換對齊參考線', 'Toggle alignment guides')
      const snapshot = () =>
        page.evaluate(() => {
          const editor = (window as unknown as { __sigil?: SigilEditor }).__sigil
          return editor
            ? { doc: editor.toJSON(), html: editor.toHTML() }
            : localStorage.getItem('sigil-demo-activity-v1')
        })
      await applyWidth(page, 375)
      const before = await snapshot()
      await expect(overlay).toBeHidden()
      await openGuides()
      await expect(columns).toHaveValue('4')
      await expect(guides).toContainText(text('手機 · 375 px', 'Mobile · 375 px'))
      await gap.fill('512')
      await expect(apply).toBeDisabled()
      await expect(guides.getByRole('status')).toContainText(
        text('此寬度放不下這些欄格', 'The columns do not fit at this width'),
      )
      await columns.fill('6')
      await margin.fill('18')
      await gap.fill('8')
      await expect(guides.getByRole('status')).toContainText('49.8 px')
      await expect(apply).toBeEnabled()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('alignment-guides-settings-320.png') })
      await use(apply)
      await expect(command).toBeFocused()
      await expect(overlay.locator(':scope > span')).toHaveCount(6)
      await expect(overlay).toHaveAttribute('data-center', '')
      await expect(overlay).toHaveCSS('pointer-events', 'none')
      await expect(overlay).toHaveCSS('padding-left', '18px')
      await expect(overlay).toHaveCSS('column-gap', '8px')
      await zoom.selectOption('1.5')
      await expect(overlay).toHaveCSS('padding-left', '27px')
      await expect(overlay).toHaveCSS('column-gap', '12px')
      const alignment = await canvasFrame.evaluate((frame: HTMLIFrameElement) => {
        const grid = frame.parentElement!.querySelector('.sigil-canvas-alignment-grid')!
        const part = grid.firstElementChild!.getBoundingClientRect()
        const painted = grid.getBoundingClientRect()
        const bounds = frame.getBoundingClientRect()
        return {
          width: painted.width,
          fromFrame: painted.left - bounds.left,
          fromMargin: part.left - painted.left,
        }
      })
      expect(alignment.width).toBeCloseTo(375 * 1.5, 0)
      expect(alignment.fromFrame).toBeCloseTo(1.5, 0)
      expect(alignment.fromMargin).toBeCloseTo(27, 0)
      if (touch) {
        const viewport = page.locator('.sigil-canvas-viewport')
        const scrolled = await viewport.evaluate((area) => {
          area.scrollLeft = 65
          const frame = area.querySelector('.sigil-canvas-iframe')!.getBoundingClientRect()
          const grid = area.querySelector('.sigil-canvas-alignment-grid')!.getBoundingClientRect()
          return { left: area.scrollLeft, fromFrame: grid.left - frame.left }
        })
        expect(scrolled.left).toBeGreaterThan(0)
        expect(scrolled.fromFrame).toBeCloseTo(1.5, 0)
        await viewport.evaluate((area) => (area.scrollLeft = 0))
      }
      await zoom.selectOption('1')
      await use(button(page, text('預覽', 'Preview')))
      await expect(overlay).toBeHidden()
      await use(button(page, text('編輯', 'Back to editing')))
      await expect(overlay).toBeVisible()
      await applyWidth(page, 600)
      await expect(overlay.locator(':scope > span')).toHaveCount(8)
      await applyWidth(page, 375)
      await expect(overlay.locator(':scope > span')).toHaveCount(6)
      await openGuides()
      await center.uncheck()
      await use(guides.getByRole('button', { name: text('取消', 'Cancel'), exact: true }))
      await expect(overlay).toHaveAttribute('data-center', '')

      await openGuides()
      await center.uncheck()
      await use(apply)
      await expect(overlay).not.toHaveAttribute('data-center', '')
      const heading = canvas(page).getByRole('heading', {
        name: text('工作坊場次', 'Workshop agenda'),
        exact: true,
      })
      const hit = (await heading.boundingBox())!
      if (touch) await page.touchscreen.tap(hit.x + 12, hit.y + hit.height / 2)
      else await page.mouse.click(hit.x + 12, hit.y + hit.height / 2)
      await expect(heading).toHaveAttribute('data-sigil-selected', '1')
      await openGuides()
      const hide = guides.getByRole('button', {
        name: text('隱藏參考線', 'Hide guides'),
        exact: true,
      })
      await use(hide)
      await expect(overlay).toBeHidden()
      await page.reload()
      await expectViewport(page, 375)
      await expect(overlay).toBeHidden()
      await run(toggle)
      await expect(guides).toBeHidden()
      await expect(overlay).toBeVisible()
      await expect(overlay.locator(':scope > span')).toHaveCount(6)
      await expect(overlay).toHaveCSS('column-gap', '8px')
      await expect(overlay).not.toHaveAttribute('data-center', '')
      await run(toggle)
      await expect(overlay).toBeHidden()
      await run(toggle)
      await expect(overlay).toBeVisible()

      const edit = button(page, text('編輯', 'Back to editing'))
      await use(button(page, text('預覽', 'Preview')))
      await page.reload()
      await expect(edit).toBeVisible()
      await expect(overlay).toBeHidden()
      await use(edit)
      await expect(overlay).toBeVisible()
      await expect(overlay.locator(':scope > span')).toHaveCount(6)
      if (touch) {
        const copy = '參考線副本'
        await page.evaluate(
          ({ copy, doc }) => {
            localStorage.setItem('sigil-demo-activity-page-v1:' + copy, JSON.stringify(doc))
          },
          { copy, doc: studioDocument },
        )
        await page.goto('/activity/?draft=' + encodeURIComponent(copy))
        await expect(heading).toBeVisible()
        await applyWidth(page, 375)
        await expect(overlay).toBeHidden()
        await run(toggle)
        await expect(overlay.locator(':scope > span')).toHaveCount(4)
        await page.goto('/activity/')
        await expectViewport(page, 375)
        await expect(overlay).toBeVisible()
        await expect(overlay.locator(':scope > span')).toHaveCount(6)
      }
      if (touch) await expect(button(page, '存檔')).toBeDisabled()
      expect(await snapshot()).toEqual(before)
      expect(errors).toEqual([])
    })
  })
}

test('SDK reopens its scoped workspace in the same tab and ignores a different document', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&workspace-session=agenda-test')
  await applyWidth(page, 485)
  const heading = canvas(page).getByRole('heading', { name: 'Workshop agenda' })
  const zoom = page.getByRole('combobox', { name: 'Editing zoom' })
  await zoom.selectOption('1.5')
  await page.getByRole('treeitem', { name: 'Workshop agenda', exact: true }).press('Enter')
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')

  await page.reload()
  await expectViewport(page, 485)
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await expect(zoom).toHaveValue('1.5')

  await page.addInitScript(() => {
    const key = 'sigil:workspace-session:agenda-test'
    const saved = JSON.parse(sessionStorage.getItem(key) ?? '{}')
    sessionStorage.setItem(
      key,
      JSON.stringify({
        ...saved,
        alignmentGuides: {
          enabled: true,
          layouts: {
            tablet: { columns: 1000, margin: 20, gap: 16, center: true },
            mobile: { columns: 5, margin: 12, gap: 8, center: false },
          },
        },
      }),
    )
  })
  await page.reload()
  const guides = page.locator('.sigil-canvas-alignment-grid')
  await expectViewport(page, 485)
  await expect(zoom).toHaveValue('1.5')
  await expect(guides.locator(':scope > span')).toHaveCount(8)
  await applyWidth(page, 375)
  await expect(guides.locator(':scope > span')).toHaveCount(5)
  await expect(guides).not.toHaveAttribute('data-center', '')

  await page.addInitScript(() => {
    const key = 'sigil:workspace-session:agenda-test'
    const saved = JSON.parse(sessionStorage.getItem(key) ?? '{}')
    sessionStorage.setItem(key, JSON.stringify({ ...saved, rootId: 'different-document' }))
  })
  await page.reload()
  await expect(heading).toBeVisible()
  await expect(heading).not.toHaveAttribute('data-sigil-selected')
  await expect(trigger(page)).not.toHaveText('375 px')
  await expect(zoom).toHaveValue('1')
  await expect(guides).toBeHidden()
  expect(errors).toEqual([])
})

async function expectViewport(page: Page, width: number) {
  await expect
    .poll(() =>
      canvas(page)
        .locator('html')
        .evaluate((el, px) => {
          const win = el.ownerDocument.defaultView!
          return [win.innerWidth, win.matchMedia('(width: ' + px + 'px)').matches]
        }, width),
    )
    .toEqual([width, true])
}

async function center(target: Locator) {
  const box = (await target.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function fittedPoint(page: Page, selector: string) {
  return page.locator('.sigil-canvas-iframe').evaluate(async (element, selector) => {
    const frame = element as HTMLIFrameElement
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
    )
    const bounds = frame.getBoundingClientRect()
    const item = frame.contentDocument!.querySelector(selector)!.getBoundingClientRect()
    return {
      x:
        bounds.left +
        ((item.left + item.width / 2 + frame.clientLeft) * bounds.width) / frame.offsetWidth,
      y:
        bounds.top +
        ((item.top + item.height / 2 + frame.clientTop) * bounds.height) / frame.offsetHeight,
    }
  }, selector)
}

test.describe('320 px canvas pinch zoom', () => {
  test.use({ viewport: { width: 320, height: 800 }, hasTouch: true })
  for (const surface of ['Studio', 'SDK'] as const) {
    test(`${surface} pinches around the touch midpoint and remembers the custom zoom`, async ({
      page,
      browserName,
    }, info) => {
      const studio = surface === 'Studio'
      const children: NonNullable<SigilDoc['root']['children']> = [
        { id: 'selected', type: 'text', tagName: 'h2', content: '工作坊場次' },
        { id: 'above-point', type: 'section', style: { 'min-height': '700px' } },
        {
          id: 'pinch-point',
          type: 'section',
          style: {
            width: '32px',
            'min-height': '32px',
            'margin-left': '130px',
            'background-color': '#4c44cc',
          },
        },
        { id: 'below-point', type: 'section', style: { 'min-height': '900px' } },
      ]
      const errors = studio
        ? await openStudio(page, { ...studioDocument, root: { ...studioDocument.root, children } })
        : await prepareDemo(page)
      if (!studio) {
        await page.goto('/fixtures/viewport-sdk.html?sections&workspace-session=pinch')
        await page.waitForFunction(() => !!(window as unknown as { __sigil?: SigilEditor }).__sigil)
        await page.evaluate((children) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children })
        }, children)
      }
      await applyWidth(page, 375)
      const heading = canvas(page).getByRole('heading', { name: '工作坊場次' })
      const hit = await center(heading)
      await page.touchscreen.tap(hit.x, hit.y)
      await expect(heading).toHaveAttribute('data-sigil-selected', '1')
      const documentSnapshot = () =>
        page.evaluate(() => {
          const editor = (window as unknown as { __sigil?: SigilEditor }).__sigil
          return editor?.toJSON() ?? localStorage.getItem('sigil-demo-activity-v1')
        })
      const initial = await documentSnapshot()
      const viewport = page.locator('.sigil-canvas-viewport')
      const overlay = viewport.locator('.sigil-canvas-overlay')
      const pointSelector = '[data-sigil-id="pinch-point"]'
      const currentZoom = page.getByRole('combobox', {
        name: studio ? '編輯倍率' : 'Editing zoom',
        exact: true,
      })
      await expect(currentZoom).toHaveValue('1')
      await viewport.evaluate((el, selector) => {
        const frame = el.querySelector('iframe')!
        const point = frame.contentDocument!.querySelector(selector)!
        frame.contentWindow!.scrollBy(0, point.getBoundingClientRect().top - frame.clientHeight / 2)
        el.scrollLeft = 20
      }, pointSelector)
      const session =
        browserName === 'chromium' ? await page.context().newCDPSession(page) : undefined
      const send = async (
        phase: 'start' | 'move' | 'end' | 'cancel',
        points: { x: number; y: number; id: number }[] = [],
      ) => {
        if (session) {
          const type = {
            start: 'touchStart',
            move: 'touchMove',
            end: 'touchEnd',
            cancel: 'touchCancel',
          } as const
          await session.send('Input.dispatchTouchEvent', { type: type[phase], touchPoints: points })
        } else {
          await overlay.evaluate(
            (el, { phase, points }) => {
              const event = new Event('touch' + phase, { bubbles: true, cancelable: true })
              const touches = points.map(({ x, y, id }) => ({
                target: el,
                clientX: x,
                clientY: y,
                identifier: id,
              }))
              Object.defineProperty(event, 'touches', { value: touches })
              el.dispatchEvent(event)
            },
            { phase, points },
          )
        }
      }
      function points(center: { x: number; y: number }, radius: number) {
        return [
          { x: center.x - radius, y: center.y, id: 1 },
          { x: center.x + radius, y: center.y, id: 2 },
        ]
      }
      const initialPoint = await fittedPoint(page, pointSelector)
      const moved = { x: initialPoint.x + 9, y: initialPoint.y + 11 }
      try {
        await send('start', points(initialPoint, 25))
        await send('move', points(moved, 40))
        await send('end')
        await expect(viewport).toHaveAttribute('data-viewport-scale', '1.6')
        await expect(currentZoom).toHaveValue('1.6')
        await expect(currentZoom.locator('option:checked')).toHaveText('160%')
        await expect
          .poll(async () => {
            const after = await fittedPoint(page, pointSelector)
            return Math.hypot(after.x - moved.x, after.y - moved.y)
          })
          .toBeLessThan(4)
        await expectViewport(page, 375)
        const width = await openWidth(page)
        await expect(
          dialog(page).getByRole('combobox', { name: studio ? '編輯倍率' : 'Editing zoom' }),
        ).toHaveValue('1.6')
        await width.press('Escape')
        if (info.project.name === 'chromium' && studio)
          await page.screenshot({
            path: info.outputPath('canvas-pinch-160.png'),
            animations: 'disabled',
          })

        await send('start', points(moved, 35))
        await send('cancel')
        await expect(currentZoom).toHaveValue('1.6')
        await send('start', points(moved, 35))
        await send('move', points(moved, 16))
        await send('end')
        await expect(viewport).toHaveAttribute('data-viewport-fitted', '')
        await expect(currentZoom).toHaveValue('fit')
        expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1)
        await expect(heading).toHaveAttribute('data-sigil-selected', '1')
        expect(await documentSnapshot()).toEqual(initial)
        if (studio) await expect(button(page, '存檔')).toBeDisabled()

        const fitted = await fittedPoint(page, pointSelector)
        const fittedScale = Number(await viewport.getAttribute('data-viewport-scale'))
        await send('start', points(fitted, 24))
        await send('move', points(fitted, (24 * 1.6) / fittedScale))
        await send('end')
        await expect(currentZoom).toHaveValue('1.6')
      } finally {
        await session?.detach()
      }
      await page.reload()
      await expect(currentZoom).toHaveValue('1.6')
      await expectViewport(page, 375)
      await overlay.press('=')
      await expect(currentZoom).toHaveValue('2')
      await overlay.press('-')
      await expect(currentZoom).toHaveValue('1.5')
      expect(errors).toEqual([])
    })
  }
})

for (const surface of ['Studio', 'SDK'] as const) {
  test(`${surface} wheel zoom holds the point under the pointer across zoom levels`, async ({
    page,
  }) => {
    const studio = surface === 'Studio'
    await page.setViewportSize({ width: studio ? 1360 : 440, height: 820 })
    const errors = await prepareDemo(page)
    await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
    await page.waitForFunction(() => !!(window as unknown as { __sigil?: SigilEditor }).__sigil)
    const snapshot = () =>
      page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor | SigilApp }).__sigil
        return { document: engine.toJSON(), selection: engine.getSelection() }
      })
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor | SigilApp }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          { id: 'selected', type: 'text', tagName: 'h2', content: 'Workshop details' },
          { id: 'above-point', type: 'section', style: { 'min-height': '1150px' } },
          {
            id: 'wheel-point',
            type: 'section',
            style: {
              width: '32px',
              'min-height': '32px',
              'margin-left': '430px',
              'background-color': '#4C44CC',
            },
          },
          { id: 'below-point', type: 'section', style: { 'min-height': '1600px' } },
        ],
      })
      engine.select('selected')
    })
    const initial = await snapshot()
    await applyWidth(page, 1024)
    const workspace = page.locator('.sigil-canvas-viewport')
    const selector = '[data-sigil-id="wheel-point"]'
    const marker = canvas(page).locator(selector)
    const scrollY = () => marker.evaluate((el) => el.ownerDocument.defaultView!.scrollY)
    await workspace.evaluate((el) => {
      const frame = el.querySelector('iframe')!
      const point = frame.contentDocument!.querySelector('[data-sigil-id="wheel-point"]')!
      const box = point.getBoundingClientRect()
      frame.contentWindow!.scrollBy(0, box.top - frame.clientHeight * 0.55)
      el.scrollLeft = box.left - el.clientWidth * 0.4
    })

    async function wheelAt(point: { x: number; y: number }, delta: number) {
      await page.mouse.move(point.x, point.y)
      await page.keyboard.down('Alt')
      try {
        await page.mouse.wheel(0, delta)
      } finally {
        await page.keyboard.up('Alt')
      }
    }
    async function expectSamePoint(point: { x: number; y: number }) {
      const after = await fittedPoint(page, selector)
      expect(Math.abs(after.x - point.x)).toBeLessThan(3)
      expect(Math.abs(after.y - point.y)).toBeLessThan(3)
    }

    const point = await fittedPoint(page, selector)
    await wheelAt(point, -120)
    await expect(workspace).toHaveAttribute('data-viewport-scale', '1.25')
    await expectSamePoint(point)
    await wheelAt(point, -120)
    await expect(workspace).toHaveAttribute('data-viewport-scale', '1.5')
    await expectSamePoint(point)
    await wheelAt(point, 120)
    await expect(workspace).toHaveAttribute('data-viewport-scale', '1.25')
    await expectSamePoint(point)

    const y = await scrollY()
    await page.mouse.wheel(0, 80)
    await expect.poll(scrollY).toBeGreaterThan(y)
    await expect(workspace).toHaveAttribute('data-viewport-scale', '1.25')
    const shifted = await fittedPoint(page, selector)
    await wheelAt(shifted, 120)
    await expect(workspace).not.toHaveAttribute('data-viewport-scale')
    await expectSamePoint(shifted)
    await wheelAt(shifted, 120)
    await expect(workspace).toHaveAttribute('data-viewport-fitted', '')
    const fitted = await fittedPoint(page, selector)
    await wheelAt(fitted, -120)
    await expect(workspace).not.toHaveAttribute('data-viewport-fitted')
    await expect(workspace).not.toHaveAttribute('data-viewport-scale')
    await expectSamePoint(fitted)
    await expectViewport(page, 1024)
    expect(await snapshot()).toEqual(initial)
    expect(errors).toEqual([])
  })

  test(`${surface} keyboard zoom preserves CSS width, selection and inline typing`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1160, height: 820 })
    const studio = surface === 'Studio'
    const errors = studio ? await openStudio(page) : await prepareDemo(page)
    if (!studio) await page.goto('/fixtures/viewport-sdk.html?sections')
    await applyWidth(page, 1280)
    const viewport = page.locator('.sigil-canvas-viewport')
    const overlay = page.locator('.sigil-canvas-overlay')
    const zoom = page.getByRole('combobox', { name: studio ? '編輯倍率' : 'Editing zoom' })
    const heading = canvas(page).locator('[data-sigil-id="heading"]')
    await expect(viewport).toHaveAttribute('aria-keyshortcuts', /^= - 0 .*\bShift\+F10$/)
    await viewport.press('Equal')
    await expect(zoom).toHaveValue('1.25')
    await expect(viewport).toBeFocused()
    await page.keyboard.press('Shift+Equal')
    await expect(zoom).toHaveValue('1.5')
    await page.keyboard.press('Equal')
    await page.keyboard.press('Equal')
    await expect(zoom).toHaveValue('2')
    await expectViewport(page, 1280)
    await page.keyboard.press('0')
    await expect(zoom).toHaveValue('1')
    await page.keyboard.press('Minus')
    await expect(zoom).toHaveValue('fit')
    await expect(viewport).toHaveAttribute('data-viewport-fitted', '')
    await page.keyboard.press('Equal')
    await expect(zoom).toHaveValue('1')
    await expectViewport(page, 1280)

    const box = (await heading.boundingBox())!
    await page.mouse.click(box.x + 45, box.y + box.height / 2)
    await expect(heading).toHaveAttribute('data-sigil-selected', '1')
    await expect(overlay).toBeFocused()
    await page.keyboard.press('Equal')
    await expect(zoom).toHaveValue('1.25')
    await expect(overlay).toBeFocused()
    await expect(heading).toHaveAttribute('data-sigil-selected', '1')
    if (studio) {
      await expect(button(page, '復原')).toBeDisabled()
      await expect(button(page, '存檔')).toBeDisabled()
    }
    const scaled = (await heading.boundingBox())!
    const original = await heading.textContent()
    await page.mouse.dblclick(scaled.x + 45, scaled.y + scaled.height / 2)
    await expect(heading).toHaveAttribute('contenteditable', 'true')
    await heading.fill('')
    await page.keyboard.press('Equal')
    await page.keyboard.press('Minus')
    await page.keyboard.press('0')
    await expect(heading).toHaveText('=-0')
    await expect(zoom).toHaveValue('1.25')
    await heading.press('Escape')
    await expect(heading).toHaveText(original ?? '')

    await button(page, studio ? '預覽' : 'Preview').press('Enter')
    await expect(zoom).toBeHidden()
    await expect(viewport).not.toHaveAttribute('aria-keyshortcuts')
    await viewport.press('Equal')
    await expect(viewport).not.toHaveAttribute('data-viewport-scale')
    expect(errors).toEqual([])
  })
}

test('鍵盤與滑鼠可平移編輯畫布，並保留選取與草稿', async ({ page }) => {
  await page.setViewportSize({ width: 1160, height: 760 })
  const draft = structuredClone(studioDocument)
  draft.root.children!.push(
    {
      id: 'workshop-content',
      type: 'text',
      tagName: 'h2',
      content: '活動內容',
      style: { 'min-height': '1600px' },
    },
    { id: 'end', type: 'text', tagName: 'p', content: '活動頁尾' },
  )
  const errors = await openStudio(page, draft)
  await applyWidth(page, 1280)
  const frame = canvas(page)
  const viewport = page.getByRole('region', { name: '編輯畫布', exact: true })
  const overlay = page.locator('.sigil-canvas-overlay')
  const heading = frame.getByRole('heading', { name: '工作坊場次' })
  const content = frame.getByRole('heading', { name: '活動內容' })
  const position = () =>
    frame.locator('html').evaluate((el) => ({
      y: el.ownerDocument.defaultView!.scrollY,
      end: el.scrollHeight - el.clientHeight,
    }))
  const scrollX = () => viewport.evaluate((el) => el.scrollLeft)

  await expect(viewport).toHaveAttribute('tabindex', '0')
  await viewport.focus()
  await page.keyboard.press('End')
  await expect
    .poll(async () => {
      const { y, end } = await position()
      return Math.abs(y - end)
    })
    .toBeLessThan(2)
  await page.keyboard.press('Home')
  await expect.poll(async () => (await position()).y).toBe(0)
  await page.keyboard.press('PageDown')
  await expect.poll(async () => (await position()).y).toBeGreaterThan(200)
  await page.keyboard.press('PageUp')
  await expect.poll(async () => (await position()).y).toBe(0)
  await page.keyboard.press('ArrowRight')
  await expect.poll(scrollX).toBeGreaterThan(15)
  await page.keyboard.press('ArrowLeft')
  await expect.poll(scrollX).toBe(0)

  const title = (await heading.boundingBox())!
  await page.mouse.click(title.x + 80, title.y + title.height / 2)
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await expect(overlay).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect.poll(async () => (await position()).y).toBeGreaterThan(15)
  await page.keyboard.press('Home')
  const area = (await content.boundingBox())!
  const start = { x: area.x + 160, y: area.y + 90 }
  await page.mouse.move(start.x, start.y)
  await page.keyboard.down('Space')
  await expect(overlay).toHaveCSS('cursor', 'grab')
  await page.mouse.down()
  await expect(overlay).toHaveCSS('cursor', 'grabbing')
  await page.mouse.move(start.x - 70, start.y - 75, { steps: 4 })
  await page.keyboard.up('Space')
  await page.mouse.up()
  await expect.poll(scrollX).toBeGreaterThan(55)
  await expect.poll(async () => (await position()).y).toBeGreaterThan(60)

  const point = await center(viewport)
  await page.mouse.move(point.x, point.y)
  await page.mouse.down({ button: 'middle' })
  await page.mouse.move(point.x - 60, point.y - 70, { steps: 4 })
  await page.mouse.up({ button: 'middle' })
  await expect.poll(scrollX).toBeGreaterThan(115)
  await expect.poll(async () => (await position()).y).toBeGreaterThan(130)

  await page.mouse.move(point.x, point.y)
  await page.keyboard.down('Space')
  await page.mouse.down()
  await page.mouse.move(point.x - 20, point.y - 20)
  const scrolled = await position()
  await page.keyboard.press('Escape')
  await page.mouse.move(point.x - 80, point.y - 80)
  await page.mouse.up()
  await page.keyboard.up('Space')
  expect(await position()).toEqual(scrolled)
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await page.mouse.click(point.x, point.y)
  await expect(content).toHaveAttribute('data-sigil-selected', '1')
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  await expectViewport(page, 1280)
  expect(errors).toEqual([])
})

test('Studio 即時拖曳預覽寬度，Escape 還原裝置預設，放開保留尺寸', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page)
  const handle = page.getByRole('slider', { name: '調整預覽寬度', exact: true })
  const heading = canvas(page).getByRole('heading', { name: '工作坊場次' })
  await expect(handle).toHaveCount(0)
  await button(page, '預覽').press('Enter')
  await handle.hover()
  const desktop = Number(await handle.getAttribute('aria-valuenow'))
  expect(desktop).toBeGreaterThan(768)
  const edge = await center(handle)
  await page.mouse.move(edge.x, edge.y)
  await page.mouse.down()
  await page.mouse.move(edge.x - 64, edge.y, { steps: 5 })
  await page.mouse.up()
  await expectViewport(page, desktop - 128)

  await button(page, '平板').press('Enter')
  await expect(handle).toHaveAttribute('aria-valuenow', '768')

  async function dragToMobile() {
    await handle.hover()
    const start = await center(handle)
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(start.x - 144, start.y, { steps: 8 })
    await expectViewport(page, 480)
    await expect(heading).toHaveCSS('font-size', '16px')
    await expect(handle).toHaveAttribute('aria-valuetext', '480 px')
  }

  await dragToMobile()
  if (info.project.name === 'chromium')
    await info.attach('studio-preview-viewport-drag', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expectViewport(page, 768)
  await expect(heading).toHaveCSS('font-size', '24px')
  await expect(button(page, '編輯')).toBeVisible()
  const field = await openWidth(page)
  await expect(dialog(page).getByRole('button', { name: '使用裝置預設寬度' })).toBeHidden()
  await field.press('Escape')

  await dragToMobile()
  await page.mouse.up()
  await expectViewport(page, 480)
  await expect(handle).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expectViewport(page, 481)
  await expect(heading).toHaveCSS('font-size', '24px')
  await button(page, '編輯').press('Enter')
  await expectViewport(page, 481)
  await expect(handle).toHaveCount(0)
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('SDK 預覽寬度可用鍵盤微調，並在窄工作區保留數值設定入口', async ({ page }) => {
  await page.setViewportSize({ width: 1320, height: 840 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html')
  await button(page, 'Preview').press('Enter')
  await applyWidth(page, 600)
  const handle = page.getByRole('slider', { name: 'Resize preview width', exact: true })
  await expect(handle).toHaveAttribute('aria-valuenow', '600')
  await handle.press('Shift+ArrowLeft')
  await expectViewport(page, 590)
  await button(page, 'Pick a component to edit').press('Enter')
  await expect(handle).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(handle).toHaveAttribute('aria-valuenow', '590')
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(handle).toHaveCount(0)
  const field = await openWidth(page)
  await expect(field).toHaveValue('590')
  await field.press('Escape')
  expect(errors).toEqual([])
})

test('SDK 以鍵盤切換符合工作區，宿主改變大小後仍保留指定寬度及橫向位置', async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 820 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections=1')
  await button(page, 'Preview').press('Enter')
  await applyWidth(page, 1280)
  const fit = button(page, 'Fit to workspace')
  const viewport = page.locator('.sigil-canvas-viewport')
  await viewport.evaluate((el) => (el.scrollLeft = 280))
  await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBe(280)
  await fit.press('Enter')
  await expect(fit).toHaveAttribute('aria-pressed', 'true')
  await expect(fit).toBeFocused()
  await expect(viewport).toHaveAttribute('data-viewport-fitted', '')
  await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBe(0)
  await expectViewport(page, 1280)
  await page.setViewportSize({ width: 740, height: 820 })
  await expect
    .poll(async () => {
      const frame = (await page.locator('.sigil-canvas-iframe').boundingBox())!
      const workspace = (await viewport.boundingBox())!
      return Math.abs(frame.width - workspace.width)
    })
    .toBeLessThan(2)
  await expectViewport(page, 1280)
  await fit.press('Space')
  await expect(fit).toHaveAttribute('aria-pressed', 'false')
  await expect(viewport).not.toHaveAttribute('data-viewport-fitted')
  await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBe(280)
  await expectViewport(page, 1280)
  expect(errors).toEqual([])
})

test('SDK preview at 200% keeps the mobile CSS width and reveals a linked control on the right', async ({
  page,
}) => {
  await page.setViewportSize({ width: 420, height: 820 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'faq-link',
          type: 'text',
          tagName: 'a',
          content: 'Go to FAQs',
          attributes: { href: '#faq' },
        },
        { id: 'spacer', type: 'section', style: { 'min-height': '900px' } },
        {
          id: 'end-row',
          type: 'section',
          style: { display: 'flex', 'justify-content': 'flex-end' },
          children: [
            {
              id: 'faq',
              type: 'section',
              tagName: 'details',
              attributes: { id: 'faq' },
              style: { width: '120px' },
              children: [
                { id: 'summary', type: 'text', tagName: 'summary', content: 'Read FAQs' },
                { id: 'notes', type: 'text', tagName: 'p', content: 'Entry details' },
              ],
            },
          ],
        },
        { id: 'later', type: 'section', style: { 'min-height': '400px' } },
      ],
    })
  })
  await button(page, 'Mobile').press('Enter')
  await button(page, 'Preview').press('Enter')
  await openWidth(page)
  const zoom = dialog(page).getByRole('combobox', { name: 'Preview zoom' })
  await expect(zoom).toHaveValue('1')
  await zoom.selectOption({ label: '200%' })
  await button(page, 'Apply').press('Enter')
  const workspace = page.locator('.sigil-canvas-viewport')
  const iframe = page.locator('.sigil-canvas-iframe')
  await expect(workspace).toHaveAttribute('data-viewport-scale', '2')
  await expectViewport(page, 375)
  await expect.poll(async () => (await iframe.boundingBox())!.width).toBe(754)
  const frame = canvas(page)
  const summary = frame.locator('summary')
  await frame.getByRole('link', { name: 'Go to FAQs' }).press('Enter')
  await expect.poll(() => workspace.evaluate((el) => el.scrollLeft)).toBeGreaterThan(60)
  await expect(summary).toBeInViewport()
  const point = await center(summary)
  expect(point.x).toBeLessThan(420)
  await page.mouse.click(point.x, point.y)
  await expect(frame.getByText('Entry details')).toBeVisible()

  await openWidth(page)
  await expect(zoom).toHaveValue('2')
  await expect(button(page, 'Use device preset')).toBeHidden()
  await page.keyboard.press('Escape')
  await button(page, 'Pick a component to edit').press('Enter')
  const pickedPoint = await center(summary)
  await page.mouse.click(pickedPoint.x, pickedPoint.y)
  await expect(summary).toHaveAttribute('data-sigil-selected', '1')
  await expect(workspace).not.toHaveAttribute('data-viewport-scale')
  await expectViewport(page, 375)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(420)
  expect(errors).toEqual([])
})

test('窄版 Studio 可設定、取消及還原編輯與預覽的自訂倍率', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const errors = await openStudio(page)
  await applyWidth(page, 390)
  const editZoom = page.getByRole('combobox', { name: '編輯倍率' })
  await expect(editZoom).toHaveValue('1')
  await expect(editZoom).toBeInViewport({ ratio: 1 })
  const hitArea = (await editZoom.boundingBox())!
  expect(Math.min(hitArea.width, hitArea.height)).toBeGreaterThanOrEqual(44)
  await button(page, '預覽').press('Enter')
  await expect(editZoom).toBeHidden()
  await openWidth(page)
  const zoom = dialog(page).getByRole('combobox', { name: '預覽倍率' })
  const percentage = dialog(page).getByRole('spinbutton', { name: '倍率（%）' })
  const workspace = page.locator('.sigil-canvas-viewport')
  await zoom.selectOption({ label: '自訂倍率' })
  await expect(percentage).toBeFocused()
  await percentage.fill('137')
  await page.keyboard.press('Escape')
  await expect(workspace).not.toHaveAttribute('data-viewport-scale')
  await openWidth(page)
  await expect(zoom).toHaveValue('1')
  await zoom.selectOption({ label: '自訂倍率' })
  await percentage.fill('201')
  await percentage.press('Enter')
  await expect(percentage).toBeFocused()
  await expect(percentage).toHaveAccessibleDescription('請輸入 100% 到 200% 之間的整數。')
  await expect(workspace).not.toHaveAttribute('data-viewport-scale')
  await percentage.fill('137')
  await expect(percentage).toHaveAttribute('aria-invalid', 'false')
  const applyZoom = button(dialog(page), '套用')
  await expect(applyZoom).toBeInViewport({ ratio: 1 })
  if (info.project.name === 'chromium') {
    await percentage.scrollIntoViewIfNeeded()
    await page.screenshot({
      path: info.outputPath('custom-canvas-zoom-320.png'),
      animations: 'disabled',
    })
  }
  await applyZoom.click()
  await expect(workspace).toHaveAttribute('data-viewport-scale', '1.37')
  await expectViewport(page, 390)
  const reset = button(page, '還原預覽倍率')
  await expect(reset).toBeInViewport({ ratio: 1 })
  await expect(reset).toHaveText('137%')
  await reset.press('Enter')
  await expect(workspace).not.toHaveAttribute('data-viewport-scale')
  await expectViewport(page, 390)
  await button(page, '編輯').press('Enter')
  await openWidth(page)
  const editDraft = dialog(page).getByRole('combobox', { name: '編輯倍率' })
  await editDraft.selectOption({ label: '自訂倍率' })
  await percentage.fill('163')
  await percentage.press('Enter')
  await expect(workspace).toHaveAttribute('data-viewport-scale', '1.63')
  await expect(editZoom).toHaveValue('1.63')
  await openWidth(page)
  await expect(editDraft.locator('option:checked')).toHaveText('163%')
  await page.keyboard.press('Escape')
  await editZoom.selectOption('fit')
  await expect(workspace).toHaveAttribute('data-viewport-fitted', '')
  await openWidth(page)
  await expect(dialog(page).getByRole('combobox', { name: '編輯倍率' })).toHaveValue('fit')
  await page.keyboard.press('Escape')
  await trigger(page).focus()
  await page.keyboard.press('Tab')
  await expect(editZoom).toBeFocused()
  await page.setViewportSize({ width: 1240, height: 840 })
  await expect(page.locator('.sigil-desktop-canvas-tools').locator(editZoom)).toBeFocused()
  await editZoom.selectOption({ label: '100%' })
  await expect(workspace).not.toHaveAttribute('data-viewport-scale')
  await expectViewport(page, 390)
  expect(errors).toEqual([])
})

test('SDK applies an exact zoom with viewport dimensions and preserves independent editing zoom', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1360, height: 860 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&workspace-session=exact-zoom')
  const viewport = page.locator('.sigil-canvas-viewport')
  const settings = dialog(page)
  const percent = settings.getByRole('spinbutton', { name: 'Zoom (%)' })
  const setZoom = async (mode: 'Editing zoom' | 'Preview zoom', value: string) => {
    await settings.getByRole('combobox', { name: mode }).selectOption('custom')
    await expect(percent).toBeFocused()
    await percent.fill(value)
  }
  const width = await openWidth(page)
  await width.fill('460')
  await setZoom('Editing zoom', '139')
  await percent.press('Enter')
  await expect(settings).toBeHidden()
  await expectViewport(page, 460)
  await expect(viewport).toHaveAttribute('data-viewport-scale', '1.39')
  await expect(trigger(page)).toBeFocused()
  const canvasZoom = page.getByRole('combobox', { name: 'Editing zoom', exact: true })
  await expect(canvasZoom.locator('option:checked')).toHaveText('139%')

  await button(page, 'Preview').press('Enter')
  await expect(viewport).not.toHaveAttribute('data-viewport-scale')
  await openWidth(page)
  const height = settings.getByRole('spinbutton', { name: 'Height (px)' })
  await setZoom('Preview zoom', '127.5')
  await height.fill('480')
  await width.fill('420')
  await button(settings, '480 px · Mobile').press('Enter')
  await expect(percent).toBeFocused()
  await expect(percent).toHaveAccessibleDescription('Enter a whole percentage from 100% to 200%.')
  await expectViewport(page, 460)
  await expect(viewport).not.toHaveAttribute('data-viewport-scale')
  await percent.fill('171')
  await percent.press('Enter')
  await expect(settings).toBeHidden()
  await expectViewport(page, 420)
  await expect(viewport).toHaveAttribute('data-viewport-scale', '1.71')
  const frame = page.locator('.sigil-canvas-iframe')
  await expect
    .poll(() => frame.evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerHeight))
    .toBe(480)
  await openWidth(page)
  await expect(
    settings.getByRole('combobox', { name: 'Preview zoom' }).locator('option:checked'),
  ).toHaveText('171%')
  await page.keyboard.press('Escape')

  await button(page, 'Back to editing').press('Enter')
  await expect(canvasZoom).toHaveValue('1.39')
  await expect(viewport).toHaveAttribute('data-viewport-scale', '1.39')
  expect(errors).toEqual([])
})

test('SDK editing zoom retains CSS width and supports text editing and drag placement', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1240, height: 840 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const initial = await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        { id: 'edit-title', type: 'text', tagName: 'h2', content: 'Workshop headline' },
        { id: 'move-note', type: 'text', tagName: 'p', content: 'Move this note' },
        {
          id: 'destination',
          type: 'section',
          style: { 'min-height': '100px' },
          children: [{ id: 'destination-title', type: 'text', content: 'Evening session' }],
        },
      ],
    })
    return engine.toJSON()
  })
  await applyWidth(page, 375)
  const editZoom = page
    .locator('.sigil-canvas-chrome')
    .getByRole('combobox', { name: 'Editing zoom' })
  await editZoom.selectOption({ label: '200%' })
  const workspace = page.locator('.sigil-canvas-viewport')
  await expect(workspace).toHaveAttribute('data-viewport-scale', '2')
  await expectViewport(page, 375)
  await openWidth(page)
  await expect(dialog(page).getByRole('combobox', { name: 'Editing zoom' })).toHaveValue('2')
  await page.keyboard.press('Escape')
  expect(
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
    ),
  ).toEqual(initial)

  const frame = canvas(page)
  const title = frame.locator('[data-sigil-id="edit-title"]')
  const titlePoint = await center(title)
  await page.mouse.dblclick(titlePoint.x, titlePoint.y)
  await expect(title).toHaveAttribute('contenteditable', 'true')
  await title.fill('Updated workshop headline')
  await title.press('Enter')
  await expect(title).toHaveText('Updated workshop headline')
  await expect(title).not.toHaveAttribute('contenteditable', 'true')

  const note = frame.locator('[data-sigil-id="move-note"]')
  const destination = frame.locator('[data-sigil-id="destination"]')
  const from = await center(note)
  const to = await center(destination)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 10 })
  await page.mouse.up()
  await expect(destination.locator(':scope > [data-sigil-id="move-note"]')).toHaveText(
    'Move this note',
  )
  await button(page, 'Preview').press('Enter')
  await expect(editZoom).toBeHidden()
  await expect(workspace).not.toHaveAttribute('data-viewport-scale')
  await button(page, 'Back to editing').press('Enter')
  await expect(editZoom).toHaveValue('2')
  await expect(workspace).toHaveAttribute('data-viewport-scale', '2')
  await expectViewport(page, 375)
  expect(errors).toEqual([])
})

test('SDK editing fit keeps the wide CSS viewport and can edit a component at the right edge', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const initial = await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'featured-row',
          type: 'section',
          style: {
            display: 'flex',
            'justify-content': 'flex-end',
            'align-items': 'flex-start',
            'min-height': '170px',
          },
          children: [
            {
              id: 'featured-title',
              type: 'text',
              tagName: 'h2',
              content: 'Featured session',
              style: { width: '260px' },
            },
          ],
        },
        { id: 'featured-note', type: 'text', tagName: 'p', content: 'Move this note' },
        { id: 'body-spacer', type: 'section', style: { 'min-height': '3300px' } },
      ],
    })
    return engine.toJSON()
  })
  await applyWidth(page, 1024)
  const workspace = page.locator('.sigil-canvas-viewport')
  const iframe = page.locator('.sigil-canvas-iframe')
  const zoom = page.locator('.sigil-canvas-chrome').getByRole('combobox', { name: 'Editing zoom' })
  const scrollLeft = () => workspace.evaluate((el) => el.scrollLeft)
  const fittedWidthError = () =>
    iframe.evaluate((el) =>
      Math.abs(el.getBoundingClientRect().width - el.parentElement!.clientWidth),
    )
  await workspace.evaluate((el) => (el.scrollLeft = 420))
  await expect.poll(scrollLeft).toBe(420)
  await zoom.selectOption('fit')
  await expect(workspace).toHaveAttribute('data-viewport-fitted', '')
  await expect.poll(fittedWidthError).toBeLessThan(1)
  await expect.poll(scrollLeft).toBe(0)
  await expectViewport(page, 1024)
  expect(
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
    ),
  ).toEqual(initial)
  await zoom.selectOption('1')
  await expect(workspace).not.toHaveAttribute('data-viewport-scale')
  await expect.poll(scrollLeft).toBe(420)

  await zoom.selectOption('fit')
  await button(page, 'Preview').press('Enter')
  await expect(workspace).not.toHaveAttribute('data-viewport-fitted')
  await button(page, 'Back to editing').press('Enter')
  await expect(zoom).toHaveValue('fit')
  await page.setViewportSize({ width: 420, height: 740 })
  await expect(workspace).toHaveAttribute('data-viewport-fitted', '')
  await expect.poll(fittedWidthError).toBeLessThan(1)
  const scale = Number(await workspace.getAttribute('data-viewport-scale'))
  expect(scale).toBeGreaterThan(0)
  expect(scale).toBeLessThan(1)
  const frame = canvas(page)
  const title = frame.locator('[data-sigil-id="featured-title"]')
  const readY = () => title.evaluate((el) => el.ownerDocument.defaultView!.scrollY)
  await workspace.press('Home')
  await expect.poll(readY).toBe(0)
  await workspace.press('ArrowDown')
  await expect.poll(async () => Math.abs((await readY()) * scale - 40)).toBeLessThan(1)
  await workspace.press('Home')
  await expect.poll(readY).toBe(0)

  const point = await fittedPoint(page, '[data-sigil-id="featured-title"]')
  expect(point.x).toBeGreaterThan(320)
  expect(point.x).toBeLessThan(420)
  await page.mouse.dblclick(point.x, point.y)
  await expect(title).toHaveAttribute('data-sigil-selected', '1')
  await expect(title).toHaveAttribute('contenteditable', 'true')
  await title.fill('Updated featured session')
  await title.press('Enter')
  await expect(title).toHaveText('Updated featured session')
  await expect(title).not.toHaveAttribute('contenteditable', 'true')

  const row = frame.locator('[data-sigil-id="featured-row"]')
  const note = frame.locator('[data-sigil-id="featured-note"]')
  const from = await center(note)
  const to = await center(row)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 10 })
  await page.mouse.up()
  await expect(row.locator(':scope > [data-sigil-id="featured-note"]')).toHaveText('Move this note')
  await expectViewport(page, 1024)
  expect(errors).toEqual([])
})

for (const surface of ['Studio', 'SDK'] as const) {
  test(`${surface} zoom to selection reveals a small component at 200% and fits a wide section`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 390, height: 790 })
    const studio = surface === 'Studio'
    const errors = await prepareDemo(page)
    await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
    await page.waitForFunction(() => !!(window as unknown as { __sigil?: SigilEditor }).__sigil)
    const initial = await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor | SigilApp }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          { id: 'intro', type: 'section', style: { 'min-height': '950px' } },
          {
            id: 'featured-row',
            type: 'section',
            style: { display: 'flex', 'justify-content': 'flex-end', 'min-height': '150px' },
            children: [
              {
                id: 'featured-details',
                type: 'section',
                tagName: 'details',
                style: { width: '222px' },
                children: [
                  { id: 'heading', type: 'text', tagName: 'summary', content: 'Featured' },
                  {
                    id: 'featured-button',
                    type: 'text',
                    tagName: 'button',
                    content: 'Register',
                    style: { width: '108px' },
                  },
                ],
              },
            ],
          },
          { id: 'after', type: 'section', style: { 'min-height': '500px' } },
        ],
      })
      engine.select(null)
      return engine.toJSON()
    })
    await applyWidth(page, 1024)
    const workspace = page.locator('.sigil-canvas-viewport')
    const searchName = studio ? '搜尋指令' : 'Search commands'
    const searchButton = button(page, searchName)
    const palette = page.getByRole('dialog', { name: studio ? '指令面板' : 'Command palette' })
    const search = palette.getByRole('combobox', { name: searchName })
    const label = studio ? '縮放至選取元件' : 'Zoom to selection'
    const result = palette.getByRole('option', { name: label, exact: true })
    const actions = page.getByRole('toolbar', { name: studio ? '元件操作' : 'Component actions' })
    const layersToggle = button(page, '圖層／設定')

    async function findCommand() {
      await searchButton.press('Enter')
      await search.fill(label)
    }
    const select = (id: string) =>
      page.evaluate((id) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor | SigilApp }).__sigil
        engine.select(id)
      }, id)

    await findCommand()
    await expect(result).toHaveCount(0)
    await search.press('Escape')

    const frame = canvas(page)
    const details = frame.locator('[data-sigil-id="featured-details"]')
    const target = frame.getByRole('button', { name: 'Register' })
    await select('featured-button')
    await expect(details).not.toHaveAttribute('open')
    if (studio) {
      await layersToggle.press('Enter')
      await expect(layersToggle).toHaveAttribute('aria-expanded', 'true')
    }
    await findCommand()
    await expect(result).toBeVisible()
    await search.press('Enter')
    await expect(workspace).toHaveAttribute('data-viewport-scale', '2')
    await expect(details).toHaveAttribute('open', '')
    await expect(target).toBeInViewport({ ratio: 0.98 })
    await expect(target).toHaveAttribute('data-sigil-selected', '1')
    await expect(actions).toBeFocused()
    if (studio) await expect(layersToggle).toHaveAttribute('aria-expanded', 'false')

    await select('featured-details')
    await findCommand()
    await expect(result).toBeVisible()
    const room = await workspace.evaluate((element) => ({
      width: element.clientWidth,
      height: element.clientHeight,
    }))
    const size = await details.evaluate((element) => {
      const { width, height } = element.getBoundingClientRect()
      return { width, height }
    })
    const fits150 = size.width * 1.5 + 24 <= room.width && size.height * 1.5 + 24 <= room.height
    await info.attach('selection-zoom-capacity', {
      body: JSON.stringify({ room, size, fits150 }),
      contentType: 'application/json',
    })
    await search.press('Enter')
    await expect(workspace).toHaveAttribute('data-viewport-scale', fits150 ? '1.5' : '1.25')
    await expect(details).toBeInViewport({ ratio: 0.98 })

    await select('featured-row')
    await findCommand()
    await expect(result).toBeVisible()
    await search.press('Enter')
    await expect(workspace).toHaveAttribute('data-viewport-fitted', '')
    await expect(frame.locator('[data-sigil-id="featured-row"]')).toBeInViewport({ ratio: 0.98 })
    await expectViewport(page, 1024)
    expect(
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor | SigilApp }).__sigil
        return engine.toJSON()
      }),
    ).toEqual(initial)
    expect(errors).toEqual([])
  })

  test(`${surface} returns from selection zoom with the edit and nested scroll position preserved`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 790 })
    const studio = surface === 'Studio'
    const errors = await prepareDemo(page)
    await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections')
    await page.waitForFunction(() => !!(window as unknown as { __sigil?: SigilEditor }).__sigil)
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor | SigilApp }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          { id: 'intro', type: 'section', style: { 'min-height': '940px' } },
          {
            id: 'reading-panel',
            type: 'section',
            style: {
              width: '210px',
              'margin-inline-start': 'auto',
              height: '120px',
              'overflow-y': 'auto',
            },
            children: [
              {
                id: 'default-details',
                type: 'section',
                tagName: 'details',
                attributes: { name: 'workshop-details', open: '' },
                children: [
                  { id: 'default-summary', type: 'text', tagName: 'summary', content: 'Overview' },
                  { id: 'overview', type: 'text', tagName: 'p', content: 'Read first' },
                ],
              },
              { id: 'panel-spacer', type: 'section', style: { 'min-height': '270px' } },
              {
                id: 'zoom-details',
                type: 'section',
                tagName: 'details',
                attributes: { name: 'workshop-details' },
                children: [
                  { id: 'zoom-summary', type: 'text', tagName: 'summary', content: 'Registration' },
                  {
                    id: 'zoom-text',
                    type: 'text',
                    tagName: 'p',
                    content: 'Register',
                    style: { width: '108px' },
                  },
                ],
              },
            ],
          },
          { id: 'after', type: 'section', style: { 'min-height': '620px' } },
        ],
      })
      engine.select('zoom-text')
    })

    await applyWidth(page, 1024)
    const workspace = page.locator('.sigil-canvas-viewport')
    const zoom = page.getByRole('combobox', { name: studio ? '編輯倍率' : 'Editing zoom' })
    await zoom.selectOption('1.25')
    const frame = canvas(page)
    const panel = frame.locator('[data-sigil-id="reading-panel"]')
    const overview = frame.locator('[data-sigil-id="default-details"]')
    const details = frame.locator('[data-sigil-id="zoom-details"]')
    const target = frame.locator('[data-sigil-id="zoom-text"]')
    const readPosition = () =>
      panel.evaluate((element) => ({
        x: element.ownerDocument.defaultView!.frameElement!.parentElement!.scrollLeft,
        y: element.ownerDocument.defaultView!.scrollY,
        panel: element.scrollTop,
      }))
    await workspace.evaluate((element) => (element.scrollLeft = 260))
    await panel.evaluate((element) => {
      element.ownerDocument.defaultView!.scrollTo({ top: 188, behavior: 'instant' })
      element.scrollTop = 41
    })
    const origin = await readPosition()
    expect(origin.x).toBeCloseTo(260, 0)
    expect(origin.y).toBeCloseTo(188, 0)
    expect(origin.panel).toBeCloseTo(41, 0)

    const searchName = studio ? '搜尋指令' : 'Search commands'
    const palette = page.getByRole('dialog', { name: studio ? '指令面板' : 'Command palette' })
    const search = palette.getByRole('combobox', { name: searchName })
    const go = studio ? '縮放至選取元件' : 'Zoom to selection'
    const back = studio ? '返回縮放前位置' : 'Return to pre-zoom position'
    async function findAction(label: string) {
      await button(page, searchName).press('Enter')
      await search.fill(label)
      return palette.getByRole('option', { name: label, exact: true })
    }
    async function runAction(label: string) {
      await expect(await findAction(label)).toBeVisible()
      await search.press('Enter')
    }

    await runAction(go)
    await expect(zoom).toHaveValue('2')
    await expect(details).toHaveAttribute('open', '')
    await expect(overview).not.toHaveAttribute('open')
    await expect.poll(async () => (await readPosition()).panel).toBeGreaterThan(200)
    await expect(target).toBeInViewport({ ratio: 0.98 })
    await runAction(go)

    const point = await center(target)
    await page.mouse.dblclick(point.x, point.y)
    await expect(target).toHaveAttribute('contenteditable', 'true')
    await target.fill('Register now')
    await target.press('Enter')

    await runAction(back)
    await expect(zoom).toHaveValue('1.25')
    await expect
      .poll(async () => {
        const restored = await readPosition()
        return Math.max(Math.abs(restored.x - origin.x), Math.abs(restored.y - origin.y))
      })
      .toBeLessThan(1)
    await expect
      .poll(async () => Math.abs((await readPosition()).panel - origin.panel))
      .toBeLessThan(0.5)
    await expect(details).not.toHaveAttribute('open')
    await expect(overview).toHaveAttribute('open', '')
    await expect(target).toHaveText('Register now')
    await expect(target).toHaveAttribute('data-sigil-selected', '1')
    await expect(page.locator('.sigil-canvas-overlay')).toBeFocused()
    await expect(await findAction(back)).toHaveCount(0)
    await search.press('Escape')

    await runAction(go)
    await applyWidth(page, 1100)
    await expect(await findAction(back)).toHaveCount(0)
    expect(errors).toEqual([])
  })
}

test.describe('320 px 元件縮放入口', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

  test('窄版 Studio 可從更多元件操作縮放並返回原位', async ({ page }) => {
    const draft = structuredClone(studioDocument)
    const heading = draft.root.children![0]!
    heading.style = { ...heading.style, width: '112px' }
    const errors = await openStudio(page, draft)
    await applyWidth(page, 375)
    const workspace = page.locator('.sigil-canvas-viewport')
    await workspace.evaluate((element) => (element.scrollLeft = 28))
    const title = canvas(page).getByRole('heading', { name: '工作坊場次' })
    const point = await center(title)
    await page.touchscreen.tap(point.x, point.y)
    await expect(title).toHaveAttribute('data-sigil-selected', '1')
    const origin = await workspace.evaluate((element) => element.scrollLeft)

    const bar = page.getByRole('toolbar', { name: '元件操作', exact: true })
    const more = bar.getByRole('button', { name: '更多元件操作', exact: true })
    const search = bar.getByRole('searchbox', { name: '搜尋元件操作', exact: true })
    const zoom = bar.getByRole('button', { name: '縮放至選取元件', exact: true })
    const returnPosition = bar.getByRole('button', { name: '返回縮放前位置', exact: true })

    await expect(zoom).toBeHidden()
    await more.tap()
    await search.fill('縮放至')
    await expect(zoom).toBeInViewport({ ratio: 1 })
    const hitArea = (await zoom.boundingBox())!
    expect(Math.min(hitArea.width, hitArea.height)).toBeGreaterThanOrEqual(44)
    await zoom.tap()
    await expect(search).toBeHidden()
    await expect(workspace).toHaveAttribute('data-viewport-scale', '2')
    await expect(title).toBeInViewport({ ratio: 0.98 })
    await expect(bar).toBeFocused()

    await more.press('Enter')
    await expect(search).toBeFocused()
    await search.fill('返回縮放')
    await search.press('ArrowDown')
    await expect(returnPosition).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(workspace).not.toHaveAttribute('data-viewport-scale')
    await expect.poll(() => workspace.evaluate((element) => element.scrollLeft)).toBe(origin)
    await expect(page.locator('.sigil-canvas-overlay')).toBeFocused()
    await expect(title).toHaveAttribute('data-sigil-selected', '1')
    await more.tap()
    await search.fill('返回縮放')
    await expect(returnPosition).toBeHidden()
    await expect(bar.getByText('沒有符合的元件操作。')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
})

test('SDK canvas context menu can zoom and return to the previous view', async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'zoom-note',
          type: 'text',
          tagName: 'p',
          content: 'Workshop note',
          style: { width: '136px' },
        },
      ],
    })
  })
  await applyWidth(page, 375)
  const note = canvas(page).getByText('Workshop note', { exact: true })
  const workspace = page.locator('.sigil-canvas-viewport')
  const menu = page.getByRole('menu', { name: 'Node actions', exact: true })
  const zoom = menu.getByRole('menuitem', { name: 'Zoom to selection', exact: true })
  const returnPosition = menu.getByRole('menuitem', {
    name: 'Return to pre-zoom position',
    exact: true,
  })

  async function rightClickNote() {
    const point = await center(note)
    await page.mouse.click(point.x, point.y, { button: 'right' })
    await expect(menu).toBeVisible()
  }
  await rightClickNote()
  await expect(returnPosition).toHaveCount(0)
  await zoom.press('Enter')
  await expect(menu).toBeHidden()
  await expect(workspace).toHaveAttribute('data-viewport-scale', '2')
  await expect(note).toHaveAttribute('data-sigil-selected', '1')
  await rightClickNote()
  await expect(returnPosition).toBeVisible()
  await returnPosition.click()
  await expect(menu).toBeHidden()
  await expect(workspace).not.toHaveAttribute('data-viewport-scale')
  await expect(page.locator('.sigil-canvas-overlay')).toBeFocused()
  await expectViewport(page, 375)
  expect(errors).toEqual([])
})

const scrollingDocument: SigilDoc = {
  version: 1,
  root: {
    id: 'agenda',
    type: 'section',
    children: [
      { id: 'heading', type: 'text', tagName: 'h1', content: '工作坊場次' },
      {
        id: 'introduction',
        type: 'section',
        style: { height: '340px' },
        responsiveStyles: { mobile: { height: '1400px' } },
        children: [{ id: 'welcome', type: 'text', content: '工坊介紹' }],
      },
      {
        id: 'schedule',
        type: 'section',
        style: { height: '220px', overflow: 'auto' },
        children: [
          {
            id: 'early',
            type: 'text',
            tagName: 'p',
            content: '上午場',
            style: { height: '380px' },
            responsiveStyles: { mobile: { height: '1000px' } },
          },
          {
            id: 'featured',
            type: 'text',
            tagName: 'h2',
            content: '下午場 · 套色印刷',
            style: { width: '240px' },
          },
          { id: 'late', type: 'text', tagName: 'p', style: { height: '290px' }, content: '晚間場' },
        ],
      },
      {
        id: 'travel',
        type: 'section',
        style: { height: '1100px' },
        children: [{ id: 'address', type: 'text', content: '交通資訊' }],
      },
    ],
  },
}

async function positionSchedule(page: Page, featured: Locator, alignForReading = false) {
  await canvas(page)
    .locator('head')
    .evaluate((head) => {
      const sheet = head.ownerDocument.createElement('style')
      sheet.textContent = 'html, [data-sigil-id="schedule"] { overflow-anchor: none; }'
      head.append(sheet)
    })
  await featured.evaluate((element, reading) => {
    const view = element.ownerDocument.defaultView!
    const port = element.parentElement!
    const top = reading ? element.ownerDocument.documentElement.clientHeight * 0.35 - 88 : 120
    view.scrollTo(0, view.scrollY + port.getBoundingClientRect().top - top)
    port.scrollTop += element.getBoundingClientRect().top - port.getBoundingClientRect().top - 72
  }, alignForReading)
}

async function useWidthShortcut(page: Page, width: 480 | 481 | 768 | 769, touch = false) {
  await openWidth(page)
  const device = width <= 480 ? '手機' : width <= 768 ? '平板' : '桌面'
  const shortcut = dialog(page).getByRole('button', {
    name: width + ' px · ' + device,
    exact: true,
  })
  if (touch) await shortcut.tap()
  else await shortcut.press('Enter')
  await expect(dialog(page)).toBeHidden()
  await expectViewport(page, width)
}

test('長頁有捲動時仍以指定寬度套用原生 CSS 斷點', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page, scrollingDocument)
  const frame = canvas(page)
  const html = frame.locator('html')
  await frame.locator('head').evaluate((head) => {
    const rules = head.ownerDocument.createElement('style')
    rules.textContent = [
      'html { --test-width-layer: desktop; }',
      '@media (max-width: 768px) { html { --test-width-layer: tablet; } }',
      '@media (max-width: 480px) { html { --test-width-layer: mobile; } }',
    ].join('\n')
    head.append(rules)
  })
  const sizes = [
    [481, 'tablet'],
    [480, 'mobile'],
    [768, 'tablet'],
    [769, 'desktop'],
  ] as const
  const readings = []
  for (const mode of ['edit', 'preview'] as const) {
    if (mode === 'preview') await button(page, '預覽').click()
    for (const [width, device] of sizes) {
      await useWidthShortcut(page, width)
      const actual = await html.evaluate((root, px) => {
        const win = root.ownerDocument.defaultView!
        return {
          width: win.innerWidth,
          mediaMatches: win.matchMedia('(width: ' + px + 'px)').matches,
          layer: win.getComputedStyle(root).getPropertyValue('--test-width-layer').trim(),
          scrollable: root.scrollHeight > root.clientHeight,
        }
      }, width)
      expect(actual).toEqual({ width, mediaMatches: true, layer: device, scrollable: true })
      readings.push({ mode, ...actual })
    }
    const box = (await page.locator('.sigil-canvas-iframe').boundingBox())!
    await html.evaluate((root) => root.ownerDocument.defaultView!.scrollTo(0, 0))
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 4)
    await page.mouse.wheel(0, 260)
    await expect
      .poll(() => html.evaluate((root) => root.ownerDocument.defaultView!.scrollY))
      .toBeGreaterThan(0)
  }
  await info.attach('long-page-breakpoints', {
    contentType: 'application/json',
    body: JSON.stringify(readings),
  })
  expect(errors).toEqual([])
})

test('選取區段中的標題後切換斷點，保留畫布與內層捲動中的相對位置', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page, scrollingDocument)
  const frame = canvas(page)
  const featured = frame.getByRole('heading', { name: '下午場 · 套色印刷', exact: true })
  await useWidthShortcut(page, 481)
  const position = () =>
    featured.evaluate((element) => {
      const rect = element.getBoundingClientRect()
      const port = element.parentElement!.getBoundingClientRect()
      return {
        top: Math.round(rect.top),
        local: Math.round(rect.top - port.top),
        view: element.ownerDocument.defaultView!.scrollY,
        nested: element.parentElement!.scrollTop,
      }
    })
  await positionSchedule(page, featured)
  const { x, y } = await center(featured)
  await page.mouse.click(x, y)
  await expect(featured).toHaveAttribute('data-sigil-selected', '1')
  await expect(featured).toBeInViewport({ ratio: 1 })
  const before = await position()
  await useWidthShortcut(page, 480)
  await expect(featured).toBeInViewport({ ratio: 1 })
  await expect(featured).toHaveAttribute('data-sigil-selected', '1')
  const after = await position()
  expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(3)
  expect(Math.abs(after.local - before.local)).toBeLessThanOrEqual(3)
  expect(after.view - before.view).toBeGreaterThan(1000)
  expect(after.nested - before.nested).toBeGreaterThan(550)
  await expect(trigger(page)).toBeFocused()
  if (info.project.name === 'chromium')
    await info.attach('viewport-selection-position', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await button(page, '平板').press('Enter')
  await expect(trigger(page)).toHaveText('768 px')
  await expect(featured).toBeInViewport({ ratio: 1 })
  await expect
    .poll(async () => Math.abs((await position()).top - before.top))
    .toBeLessThanOrEqual(3)
  expect(errors).toEqual([])
})

test('device preview continues at nearby content when the entire reading section is hidden', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1360, height: 760 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        { id: 'before', type: 'section', style: { 'min-height': '360px' } },
        {
          id: 'desktop-notes',
          type: 'section',
          hiddenOn: ['mobile'],
          style: { 'min-height': '2000px' },
          children: [
            { id: 'desktop-heading', type: 'text', tagName: 'h2', content: 'Extended agenda' },
          ],
        },
        {
          id: 'related-agenda',
          type: 'section',
          children: [
            { id: 'next-heading', type: 'text', tagName: 'h2', content: 'Workshop schedule' },
          ],
        },
        { id: 'later', type: 'section', style: { 'min-height': '2100px' } },
      ],
    })
    engine.select('desktop-heading')
  })
  await button(page, 'Preview').press('Enter')
  const frame = canvas(page)
  const extended = frame.getByRole('heading', { name: 'Extended agenda' })
  const nearby = frame.getByRole('heading', { name: 'Workshop schedule' })
  const scrollY = () =>
    frame.locator('html').evaluate((element) => element.ownerDocument.defaultView!.scrollY)
  await frame.locator('html').evaluate((element) => {
    element.ownerDocument.defaultView!.scrollTo({ top: 1320, behavior: 'instant' })
  })
  await expect.poll(scrollY).toBe(1320)
  await button(page, 'Mobile').press('Enter')
  await expect(extended).toBeHidden()
  await expect(nearby).toBeInViewport({ ratio: 1 })
  await expect.poll(scrollY).toBeLessThan(500)
  const selection = await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getSelection(),
  )
  expect(selection).toBe('desktop-heading')
  expect(errors).toEqual([])
})

test('device preview keeps the page progress when a whitespace gap has no component to anchor', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1360, height: 760 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        { id: 'first', type: 'text', tagName: 'h1', content: 'Agenda' },
        {
          id: 'last',
          type: 'text',
          tagName: 'h2',
          content: 'Closing notes',
          style: { 'margin-top': '3600px' },
          responsiveStyles: { mobile: { 'margin-top': '2700px' } },
        },
      ],
    })
  })
  await button(page, 'Preview').press('Enter')
  const root = canvas(page).locator('html')
  await root.evaluate((element) => {
    const doc = element.ownerDocument
    const scrolling = doc.scrollingElement!
    const distance = scrolling.scrollHeight - scrolling.clientHeight
    doc.defaultView!.scrollTo({ top: distance * 0.6, behavior: 'instant' })
  })
  const progress = () =>
    root.evaluate((element) => {
      const scroll = element.ownerDocument.scrollingElement!
      return Math.round((100 * scroll.scrollTop) / (scroll.scrollHeight - scroll.clientHeight))
    })
  await expect.poll(progress).toBe(60)
  await button(page, 'Mobile').press('Enter')
  await expect.poll(progress).toBe(60)
  expect(errors).toEqual([])
})

for (const nested of [false, true]) {
  test(`device preview keeps the text being read in a long ${nested ? 'scrollable' : 'page'} paragraph`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1360, height: 760 })
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const original = await page.evaluate((nested) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      const content = Array.from(
        { length: 140 },
        (_, i) =>
          'Keep the page open and read down to the workshop note ' +
          String(i).padStart(3, '0') +
          ' before choosing the next session.',
      ).join('\n')
      const paragraph = {
        id: 'long-reading',
        type: 'text',
        tagName: 'p',
        content,
        style: {
          margin: '0',
          'font-family': 'monospace',
          'font-size': '16px',
          'line-height': '28px',
          'white-space': 'pre-wrap',
        },
      }
      engine.update(engine.getTree().id, {
        children: nested
          ? [
              {
                id: 'reading-port',
                type: 'section',
                style: { height: '450px', overflow: 'auto' },
                children: [paragraph],
              },
            ]
          : [paragraph],
      })
      return engine.getTree()
    }, nested)
    await button(page, 'Preview').press('Enter')
    const paragraph = canvas(page).locator('[data-sigil-id=long-reading]')
    const readingLine = (scroll = false) =>
      paragraph.evaluate(
        (element, { nested, scroll }) => {
          const doc = element.ownerDocument
          const view = doc.defaultView!
          const text = element.firstChild as Text
          const start = text.data.indexOf('note 080') + 5
          const range = doc.createRange()
          range.setStart(text, start)
          range.setEnd(text, start + 1)
          const scrollport = nested ? element.parentElement! : doc.scrollingElement!
          if (scroll) {
            scrollport.scrollTop +=
              range.getBoundingClientRect().top - Math.round(view.innerHeight * 0.35)
          }
          const box = range.getBoundingClientRect()
          return {
            top: box.top,
            bottom: box.bottom,
            limit: nested ? scrollport.getBoundingClientRect().bottom : view.innerHeight,
            scroll: scrollport.scrollTop,
          }
        },
        { nested, scroll },
      )
    const before = await readingLine(true)
    expect(before.scroll).toBeGreaterThan(1500)
    expect(before.top).toBeGreaterThan(0)
    await button(page, 'Mobile').press('Enter')
    await expectViewport(page, 375)
    await expect.poll(async () => Math.abs((await readingLine()).top - before.top)).toBeLessThan(60)
    const mobile = await readingLine()
    expect(mobile.bottom).toBeLessThan(mobile.limit)
    expect(mobile.scroll - before.scroll).toBeGreaterThan(1500)
    await button(page, 'Tablet').press('Enter')
    await expectViewport(page, 768)
    await expect.poll(async () => Math.abs((await readingLine()).top - mobile.top)).toBeLessThan(60)
    const tablet = await readingLine()
    await applyWidth(page, 420)
    await expect.poll(async () => Math.abs((await readingLine()).top - tablet.top)).toBeLessThan(60)
    expect(
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree(),
      ),
    ).toEqual(original)
    expect(errors).toEqual([])
  })
}

test('320 px 觸控預覽切換寬度會接著閱讀原來的長頁內容', async ({ browser }, info) => {
  const session = await browser.newContext({
    viewport: { width: 320, height: 740 },
    hasTouch: true,
  })
  const page = await session.newPage()
  try {
    const errors = await openStudio(page, scrollingDocument)
    const featured = canvas(page).getByRole('heading', { name: '下午場 · 套色印刷', exact: true })
    await useWidthShortcut(page, 481, true)
    await button(page, '預覽').tap()
    await positionSchedule(page, featured, true)
    const before = await featured.evaluate((element) => element.getBoundingClientRect().top)
    await expect(featured).toBeInViewport({ ratio: 1 })
    await useWidthShortcut(page, 480, true)
    await expect(featured).toBeInViewport({ ratio: 1 })
    expect(
      await featured.evaluate(
        (element, top) => Math.abs(element.getBoundingClientRect().top - top),
        before,
      ),
    ).toBeLessThanOrEqual(3)
    await expect(featured).not.toHaveAttribute('data-sigil-selected')
    if (info.project.name === 'chromium')
      await info.attach('viewport-reading-position', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    expect(errors).toEqual([])
  } finally {
    await session.close()
  }
})

async function addPanelReflowExample(page: Page, breakpoint: number) {
  await canvas(page)
    .locator('head')
    .evaluate((head, width) => {
      const styles = head.ownerDocument.createElement('style')
      styles.textContent = `
        [data-sigil-id="featured"] { width: 100% !important; }
        @media (min-width: ${width}px) {
          [data-sigil-id="introduction"] { height: 1400px !important; }
          [data-sigil-id="early"] { height: 1000px !important; }
        }
      `
      head.append(styles)
    }, breakpoint)
  const heading = canvas(page).locator('[data-sigil-id="featured"]')
  await positionSchedule(page, heading, true)
  await expect(heading).toBeInViewport({ ratio: 1 })
  return heading
}

function panelReadingPosition(heading: Locator) {
  return heading.evaluate((element) => {
    const port = element.parentElement!
    const top = element.getBoundingClientRect().top
    return {
      top,
      outerScroll: element.ownerDocument.defaultView!.scrollY,
      innerTop: top - port.getBoundingClientRect().top,
      innerScroll: port.scrollTop,
    }
  })
}

async function expectSamePanelReadingPosition(
  heading: Locator,
  before: Awaited<ReturnType<typeof panelReadingPosition>>,
) {
  await expect
    .poll(async () => {
      const after = await panelReadingPosition(heading)
      return Math.max(Math.abs(after.top - before.top), Math.abs(after.innerTop - before.innerTop))
    })
    .toBeLessThanOrEqual(3)
}

for (const studio of [true, false]) {
  test(`${studio ? 'Studio' : 'SDK'} 切到預覽後保留內外捲動區的閱讀位置`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 1440, height: 840 })
    const frame = canvas(page)
    let errors: string[]
    if (studio) errors = await openStudio(page, scrollingDocument)
    else {
      errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks')
      await expect(frame.getByRole('heading', { name: 'Workshop agenda' })).toBeVisible()
      await page.evaluate((children) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children })
      }, scrollingDocument.root.children!)
    }

    const first = frame.locator('[data-sigil-id="heading"]')
    const selected = await center(first)
    await page.mouse.click(selected.x, selected.y)
    await expect(first).toHaveAttribute('data-sigil-selected', '1')
    const heading = await addPanelReflowExample(page, 1250)
    await expect(first).not.toBeInViewport()
    await expect(heading).not.toHaveAttribute('data-sigil-selected')
    const before = await panelReadingPosition(heading)
    const intro = frame.locator('[data-sigil-id="introduction"]')
    await expect(intro).toHaveCSS('height', '340px')

    await button(page, studio ? '預覽' : 'Preview').press('Enter')
    await expect(intro).toHaveCSS('height', '1400px')
    await expectSamePanelReadingPosition(heading, before)
    await expect(first).not.toBeInViewport()
    await expect(first).toHaveAttribute('data-sigil-selected', '1')
    const after = await panelReadingPosition(heading)
    expect(after.outerScroll - before.outerScroll).toBeGreaterThan(1000)
    expect(after.innerScroll - before.innerScroll).toBeGreaterThan(550)
    if (info.project.name === 'chromium')
      await info.attach(studio ? 'studio-mode-reading-position' : 'sdk-mode-reading-position', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    expect(errors).toEqual([])
  })
}

test('Studio 切換專注畫布時保留所選標題在內外捲動區的位置', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page, scrollingDocument)
  const heading = await addPanelReflowExample(page, 1000)
  const { x, y } = await center(heading)
  await page.mouse.click(x, y)
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  const before = await panelReadingPosition(heading)

  await button(page, '專注畫布').press('Enter')
  await expect(canvas(page).locator('[data-sigil-id="introduction"]')).toHaveCSS('height', '1400px')
  await expectSamePanelReadingPosition(heading, before)
  const after = await panelReadingPosition(heading)
  expect(after.outerScroll - before.outerScroll).toBeGreaterThan(1000)
  expect(after.innerScroll - before.innerScroll).toBeGreaterThan(550)
  await info.attach('panel-reading-position', {
    contentType: 'application/json',
    body: JSON.stringify({ before, after }),
  })
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await expect(button(page, '顯示編輯面板')).toBeFocused()
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('focused-reading-position.png') })

  await button(page, '顯示編輯面板').press('Enter')
  await expect(canvas(page).locator('[data-sigil-id="introduction"]')).toHaveCSS('height', '340px')
  await expectSamePanelReadingPosition(heading, before)
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await expect(button(page, '存檔')).toBeDisabled()

  const structure = button(page, '頁面結構')
  await structure.press('Enter')
  await expect(canvas(page).locator('[data-sigil-id="introduction"]')).toHaveCSS('height', '1400px')
  await expectSamePanelReadingPosition(heading, before)
  await structure.press('Enter')
  await expect(canvas(page).locator('[data-sigil-id="introduction"]')).toHaveCSS('height', '340px')
  await expectSamePanelReadingPosition(heading, before)
  expect(errors).toEqual([])
})

test('SDK 拖曳設定面板時保留未選取的閱讀位置，取消拖曳後也保留', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 840 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks')
  await expect(canvas(page).getByRole('heading', { name: 'Workshop agenda' })).toBeVisible()
  await page.evaluate((children) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    children?.slice(1).forEach((node) => engine.insert(engine.getTree().id, node))
  }, scrollingDocument.root.children)
  const heading = await addPanelReflowExample(page, 800)
  const before = await panelReadingPosition(heading)
  const intro = canvas(page).locator('[data-sigil-id="introduction"]')
  await expect(intro).toHaveCSS('height', '1400px')
  const divider = page.getByRole('separator', { name: 'Resize component settings', exact: true })
  const { x, y } = await center(divider)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 170, y, { steps: 9 })
  await expect(intro).toHaveCSS('height', '340px')
  await expectSamePanelReadingPosition(heading, before)
  const after = await panelReadingPosition(heading)
  expect(before.outerScroll - after.outerScroll).toBeGreaterThan(1000)
  expect(before.innerScroll - after.innerScroll).toBeGreaterThan(550)
  await info.attach('panel-reading-position', {
    contentType: 'application/json',
    body: JSON.stringify({ before, after }),
  })
  await expect(heading).not.toHaveAttribute('data-sigil-selected')
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('sdk-divider-reading-position.png') })

  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(intro).toHaveCSS('height', '1400px')
  await expectSamePanelReadingPosition(heading, before)
  await expect(divider).toBeFocused()

  await divider.press('End')
  await expect(intro).toHaveCSS('height', '340px')
  await expectSamePanelReadingPosition(heading, before)
  await button(page, 'Focus canvas').press('Enter')
  await expect(intro).toHaveCSS('height', '1400px')
  await expectSamePanelReadingPosition(heading, before)
  await button(page, 'Show editing panels').press('Enter')
  await expect(intro).toHaveCSS('height', '340px')
  await expectSamePanelReadingPosition(heading, before)
  expect(errors).toEqual([])
})

test('流體字級可試看中間值，套用後隨手機畫布及離線頁面寬度變化', async ({
  page,
  browser,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const [heading, ...sections] = studioDocument.root.children!
  const errors = await openStudio(page, {
    ...studioDocument,
    root: {
      ...studioDocument.root,
      children: [{ ...heading!, content: '工作坊場次與本週末所有入場報到提醒' }, ...sections],
    },
  })
  await applyWidth(page, 375)
  const title = canvas(page).getByRole('heading', { name: '工作坊場次' })
  const pos = await center(title)
  await page.mouse.click(pos.x, pos.y)
  await expect(title).toHaveAttribute('data-sigil-selected', '1')
  await button(page, '調整文字排版').press('Enter')
  const fluid = button(page, '流體字級')
  const form = page.getByRole('dialog', { name: '流體字級', exact: true })
  const narrow = form.getByRole('spinbutton', { name: '窄版寬度 (px)', exact: true })
  const wide = form.getByRole('spinbutton', { name: '寬版寬度 (px)', exact: true })
  const small = form.getByRole('spinbutton', { name: '窄版字級 (px)', exact: true })
  const large = form.getByRole('spinbutton', { name: '寬版字級 (px)', exact: true })
  const preview = form.getByRole('slider', { name: '預覽寬度', exact: true })
  const size = form.getByLabel('預覽字級', { exact: true })
  const apply = form.getByRole('button', { name: '套用字級', exact: true })
  const openLayout = button(form, '預覽頁面版面')
  const layout = page.getByRole('dialog', { name: '流體字級版面', exact: true })
  const reading = layout.frameLocator('iframe').getByRole('heading', { name: '工作坊場次' })
  async function configure() {
    await narrow.fill('320')
    await wide.fill('480')
    await small.fill('20')
    await large.fill('36')
  }

  await fluid.press('Enter')
  await expect(narrow).toBeFocused()
  await wide.fill('300')
  await expect(wide).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()
  await configure()
  await preview.fill('400')
  await expect(size).toHaveText('28 px')
  await openLayout.press('Enter')
  await expect(reading).toHaveCSS('font-size', '28px')
  await expect(layout.locator('iframe')).toHaveCSS('width', '400px')
  await expect(layout.frameLocator('iframe').getByText('查看場次')).toBeVisible()
  await button(layout, '套用前').press('Enter')
  await expect(reading).toHaveCSS('font-size', '16px')
  await button(layout, '套用後').press('Enter')
  await expect(reading).toHaveCSS('font-size', '28px')
  await button(layout, '同時對照').press('Enter')
  const previewHeading = (phase: string) =>
    layout.frameLocator(`iframe[title="${phase}"]`).getByRole('heading', { name: '工作坊場次' })
  for (const [phase, fontSize] of [
    ['套用前', '16px'],
    ['套用後', '28px'],
  ] as const)
    await expect(previewHeading(phase)).toHaveCSS('font-size', fontSize)
  const lines = (phase: string) =>
    previewHeading(phase).evaluate((element) => {
      const range = element.ownerDocument.createRange()
      range.selectNodeContents(element)
      return new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top))).size
    })
  expect(await lines('套用前')).toBe(1)
  expect(await lines('套用後')).toBeGreaterThan(1)
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('fluid-font-layout-comparison.png') })
  await button(layout, '套用後').press('Enter')
  await layout.locator('.sigil-viewport-width-trigger').press('Enter')
  const widthDialog = page.getByRole('dialog', { name: '預覽寬度', exact: true })
  await widthDialog.getByRole('spinbutton', { name: '寬度（px）' }).fill('481')
  await button(widthDialog, '套用').press('Enter')
  await expect(layout.locator('iframe')).toHaveCSS('width', '481px')
  await expect(reading).toHaveCSS('font-size', '24px')
  await expect(layout.getByText('此寬度不在手機樣式的範圍。')).toBeVisible()
  await expect(title).toHaveCSS('font-size', '16px')
  await expect(button(page, '存檔')).toBeDisabled()
  await button(layout, '返回流體字級').press('Enter')
  await expect(openLayout).toBeFocused()
  await expect(preview).toHaveValue('400')
  await openLayout.press('Enter')
  await expect(layout.locator('iframe')).toHaveCSS('width', '481px')
  await button(layout, '返回流體字級').press('Escape')
  await expect(layout).toBeHidden()
  await expect(openLayout).toBeFocused()
  await preview.press('Escape')
  await expect(form).toBeHidden()
  await expect(fluid).toBeFocused()

  await fluid.press('Enter')
  await configure()
  await preview.fill('400')
  await expect(apply).toHaveCSS('color', 'rgb(15, 23, 42)')
  if (info.project.name === 'chromium')
    await info.attach('fluid-font-preview', {
      contentType: 'image/png',
      body: await page.screenshot(),
    })
  await openLayout.press('Enter')
  await expect(reading).toHaveCSS('font-size', '28px')
  await button(layout, '套用字級').press('Enter')
  await expect(form).toBeHidden()
  await expect(title).toHaveCSS('font-size', '25.5px')
  await expect(fluid).toBeFocused()
  await fluid.press('Enter')
  await expect(narrow).toHaveValue('320')
  await expect(wide).toHaveValue('480')
  await expect(small).toHaveValue('20')
  await expect(large).toHaveValue('36')
  await narrow.press('Escape')
  await button(page, '復原').press('Enter')
  await expect(title).toHaveCSS('font-size', '16px')
  await expect(button(page, '復原')).toBeDisabled()
  await button(page, '重做').press('Enter')
  for (const [width, expected] of [
    [300, '20px'],
    [400, '28px'],
    [480, '36px'],
    [481, '24px'],
  ] as const) {
    await applyWidth(page, width)
    await expect(title).toHaveCSS('font-size', expected)
  }

  await button(page, '匯出').press('Enter')
  const download = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html' }).press('Enter')
  const file = info.outputPath('fluid-font.html')
  await (await download).saveAs(file)
  const reader = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 400, height: 740 },
  })
  try {
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const heading = exported.getByRole('heading', { name: '工作坊場次' })
    await expect(heading).toHaveCSS('font-size', '28px')
    await exported.setViewportSize({ width: 481, height: 740 })
    await expect(heading).toHaveCSS('font-size', '24px')
  } finally {
    await reader.close()
  }
  expect(errors).toEqual([])
})

test('自訂寬度反映真實媒體查詢與裝置斷點，保留選取且不產生文件變更', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page)
  const title = canvas(page).getByRole('heading')
  const pos = await center(title)
  await page.mouse.click(pos.x, pos.y)
  await expect(title).toHaveAttribute('data-sigil-selected', '1')
  for (const [width, device, size] of [
    [1, '手機', '16px'],
    [390, '手機', '16px'],
    [480, '手機', '16px'],
    [481, '平板', '24px'],
    [600, '平板', '24px'],
    [768, '平板', '24px'],
    [7680, '桌面', '32px'],
    [769, '桌面', '32px'],
  ] as const) {
    if (width === 480 || width === 481 || width === 768 || width === 769) {
      await useWidthShortcut(page, width)
      await expect(trigger(page)).toBeFocused()
    } else await applyWidth(page, width)
    await expect(button(page, device)).toHaveAttribute('aria-pressed', 'true')
    await expect(title).toHaveCSS('font-size', size)
    await expect(title).toHaveAttribute('data-sigil-selected', '1')
  }
  await button(page, '預覽').click()
  await expectViewport(page, 769)
  await openWidth(page)
  const recent = dialog(page).getByRole('region', { name: '最近使用的寬度', exact: true })
  const custom = recent.getByRole('button', { name: '600 px · 平板', exact: true })
  await expect(recent.getByRole('button')).toHaveCount(4)
  if (info.project.name === 'chromium')
    await info.attach('studio-quick-widths', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await custom.press('Enter')
  await expectViewport(page, 600)
  await expect(title).toHaveCSS('font-size', '24px')
  if (info.project.name === 'chromium')
    await info.attach('studio-600px-preview', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await button(page, '編輯').click()
  await expectViewport(page, 600)
  await expect(title).toHaveAttribute('data-sigil-selected', '1')
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  expect(errors).toEqual([])
})

test('取消無效寬度會還原焦點，同裝置預設與重設按鈕都能結束自訂寬度', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page)
  const tablet = button(page, '平板')
  await tablet.click()
  const normal = await canvas(page)
    .locator('html')
    .evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
  await applyWidth(page, 600)
  const field = await openWidth(page)
  await expect(field).toHaveValue('600')
  for (const invalid of ['0', '481.5', '7681']) {
    await field.fill(invalid)
    await field.press('Enter')
    await expect(dialog(page)).toBeVisible()
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(dialog(page).getByRole('alert')).toContainText('7680')
    await expectViewport(page, 600)
  }
  await field.press('Escape')
  await expect(dialog(page)).toBeHidden()
  await expect(trigger(page)).toBeFocused()
  await tablet.click()
  await expectViewport(page, normal)
  await applyWidth(page, 600)
  await openWidth(page)
  await dialog(page).getByRole('button', { name: '使用裝置預設寬度' }).click()
  await expectViewport(page, normal)
  await expect(trigger(page)).toBeFocused()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('481px 編輯會寫入平板樣式，存檔重開後手機繼承、桌面維持原值', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page)
  const title = canvas(page).getByRole('heading')
  const pos = await center(title)
  await page.mouse.click(pos.x, pos.y)
  await applyWidth(page, 481)
  const inspector = page.locator('.sigil-inspector')
  await inspector.getByRole('tab', { name: '樣式', exact: true }).click()
  await expect(inspector.locator('[data-style-device]')).toHaveAttribute(
    'data-style-device',
    'tablet',
  )
  const padding = inspector.locator('input[data-style-property="padding"]')
  await padding.fill('19px')
  await padding.press('Enter')
  await expect(title).toHaveCSS('padding-top', '19px')
  await button(page, '存檔').click()
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await expect(button(page, '存檔')).toBeDisabled()
  const doc = await page.evaluate((): SigilDoc =>
    JSON.parse(localStorage.getItem('sigil-demo-activity-v1')!),
  )
  const saved = doc.root.children!.find((node) => node.id === 'heading')!
  expect(saved.style?.padding).toBeUndefined()
  expect(saved.responsiveStyles?.tablet?.padding).toBe('19px')
  expect(saved.responsiveStyles?.mobile?.padding).toBeUndefined()
  await page.reload()
  await expectViewport(page, 481)
  await expect(title).toHaveCSS('padding-top', '19px')
  await applyWidth(page, 480)
  await expect(title).toHaveCSS('padding-top', '19px')
  await applyWidth(page, 769)
  await expect(title).toHaveCSS('padding-top', '0px')
  expect(errors).toEqual([])
})

test('Studio 的平板預設以 768 px 排版，在窄版可捲到畫布右端', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openStudio(page)
  await button(page, '手機').press('Enter')
  await expectViewport(page, 375)
  await button(page, '平板').press('Enter')
  await expectViewport(page, 768)
  const width = await openWidth(page)
  await expect(width).toHaveValue('768')
  await width.press('Escape')

  await page.setViewportSize({ width: 320, height: 812 })
  await expect(page.locator('.sigil-app')).toHaveAttribute('data-layout', 'compact')
  await expectViewport(page, 768)
  const viewport = page.getByRole('region', { name: '編輯畫布', exact: true })
  await viewport.focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  const origin = await center(viewport)
  await page.mouse.move(origin.x, origin.y)
  await page.mouse.wheel(600, 0)
  await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBeGreaterThan(400)
  await button(page, '預覽').press('Enter')
  await expectViewport(page, 768)
  await canvas(page).getByText('查看場次', { exact: true }).click()
  await expect(canvas(page).locator('details')).toHaveJSProperty('open', true)
  if (info.project.name === 'chromium')
    await info.attach('studio-320px-tablet-preset', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })

  await button(page, '更多工具').press('Enter')
  await button(page, '手機').press('Enter')
  const fitted = await page.locator('.sigil-canvas-viewport').evaluate((el) => el.clientWidth - 2)
  expect(fitted).toBeLessThan(375)
  await expectViewport(page, fitted)
  await expect(viewport).toHaveCount(0)
  await applyWidth(page, 375)
  await expect(viewport).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(errors).toEqual([])
})

test('SDK 顯示宿主調整後的實際寬度，保留寬度設定中的輸入', async ({ page }) => {
  await page.setViewportSize({ width: 1320, height: 840 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html')
  await expect(canvas(page).getByRole('heading', { name: 'Workshop agenda' })).toBeVisible()
  const readWidth = () =>
    canvas(page)
      .locator('html')
      .evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
  const initial = await readWidth()
  await expect(trigger(page)).toHaveAccessibleName(`Canvas width (${initial} px)`)

  const panels = page.locator('.sigil-sdk-panels')
  await page.locator('main').evaluate((el) => (el.style.width = '540px'))
  await expect(panels).toHaveAttribute('data-compact', '')
  const controls = page.getByRole('group', { name: 'Canvas controls', exact: true })
  const viewport = page.locator('.sigil-canvas-viewport')
  const controlBox = (await controls.boundingBox())!
  expect(controlBox.y + controlBox.height).toBeLessThanOrEqual((await viewport.boundingBox())!.y)
  await expect.poll(readWidth).toBeLessThan(initial)
  const narrow = await readWidth()
  await expect(trigger(page)).toHaveText(`${narrow} px`)
  const field = await openWidth(page)
  await expect(field).toHaveValue(String(narrow))
  await field.fill('481')
  await page.locator('main').evaluate((el) => (el.style.width = '780px'))
  await expect(panels).not.toHaveAttribute('data-compact')
  await expect.poll(readWidth).not.toBe(narrow)
  await expect(field).toHaveValue('481')
  await field.press('Escape')
  await expect(trigger(page)).toBeFocused()
  await expect(trigger(page)).toHaveAccessibleName(`Canvas width (${await readWidth()} px)`)
  expect(errors).toEqual([])
})

test.describe('320px 常用尺寸', () => {
  test.use({
    viewport: { width: 320, height: 640 },
    hasTouch: true,
  })

  test('固定常用尺寸後可重開套用，取消固定時維持目前畫布', async ({ page, context }, info) => {
    const errors = await openStudio(page)
    const initial = (await trigger(page).textContent())!
    const panel = dialog(page)
    const pinned = panel.getByRole('region', { name: '常用寬度', exact: true })
    const field = await openWidth(page)
    for (const width of [390, 600]) {
      await field.fill(String(width))
      const pin = panel.getByRole('button', { name: `固定 ${width} px`, exact: true })
      const bounds = (await pin.boundingBox())!
      expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
      await pin.tap()
      await expect(panel.getByRole('status')).toHaveText(`已固定 ${width} px。`)
    }
    await expect(pinned.getByRole('button')).toHaveCount(2)
    if (info.project.name === 'chromium')
      await info.attach('studio-320px-pinned-widths', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await panel.getByRole('button', { name: '取消', exact: true }).tap()
    await expect(trigger(page)).toHaveText(initial)
    await expect(button(page, '存檔')).toBeDisabled()

    await page.reload()
    await openWidth(page)
    await pinned.getByRole('button', { name: '600 px · 平板', exact: true }).tap()
    await expectViewport(page, 600)
    const editing = await openWidth(page)
    await expect(
      pinned.getByRole('button', { name: '600 px · 平板', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(panel.getByRole('region', { name: '最近使用的寬度' })).toHaveCount(0)
    await editing.fill('390')
    await panel.getByRole('button', { name: '取消固定 390 px', exact: true }).tap()
    await expect(pinned.getByRole('button')).toHaveCount(1)
    await panel.getByRole('button', { name: '取消', exact: true }).tap()
    await expectViewport(page, 600)
    await expect(button(page, '存檔')).toBeDisabled()

    const sdk = await context.newPage()
    const sdkErrors = await prepareDemo(sdk)
    await sdk.goto('/fixtures/viewport-sdk.html')
    await openWidth(sdk)
    const sdkPins = dialog(sdk).getByRole('region', { name: 'Pinned widths', exact: true })
    await expect(sdkPins.getByRole('button')).toHaveCount(1)
    await sdkPins.getByRole('button', { name: '600 px · Tablet', exact: true }).press('Enter')
    await expectViewport(sdk, 600)
    await button(sdk, 'Preview').tap()
    await button(sdk, 'Compare devices').tap()
    const comparison = sdk.getByRole('dialog', { name: 'Compare devices', exact: true })
    await comparison.getByRole('button', { name: 'Second preview size', exact: true }).tap()
    const second = sdk.getByRole('dialog', { name: 'Second preview size', exact: true })
    await second.getByRole('button', { name: '600 px · Tablet', exact: true }).tap()
    await expect(
      comparison.getByRole('button', { name: 'Second preview size (600 px)' }),
    ).toBeVisible()
    await expect
      .poll(() =>
        comparison
          .locator('iframe')
          .evaluateAll((frames) =>
            frames.map((frame) => (frame as HTMLIFrameElement).contentWindow!.innerWidth),
          ),
      )
      .toEqual([1024, 600])
    await comparison.getByRole('button', { name: 'Close', exact: true }).tap()
    await expectViewport(sdk, 600)
    expect(await sdk.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
    expect(sdkErrors).toEqual([])
  })

  test('常用寬度可命名、移除，並在比較欄依名稱套用', async ({ page, context }, info) => {
    await page.addInitScript(() => {
      if (localStorage.getItem('width-name-test-ready')) return
      for (const width of [390, 600])
        localStorage.setItem(`sigil:viewport-pin:"default":${width}`, '1')
      localStorage.setItem('width-name-test-ready', '1')
    })
    const errors = await openStudio(page)
    const initial = (await trigger(page).textContent())!
    const field = await openWidth(page)
    await field.fill('540')
    const manageButton = dialog(page).getByRole('button', { name: '管理常用寬度', exact: true })
    await manageButton.tap()
    const manager = page.getByRole('dialog', { name: '管理常用寬度', exact: true })
    const select = manager.getByRole('combobox', { name: '選擇常用寬度' })
    const name = manager.getByRole('textbox', { name: '寬度名稱', exact: true })
    const status = manager.getByRole('status')
    await expect(select).toHaveValue('390')
    await expect(name).toBeFocused()
    await name.fill('小螢幕驗收')
    await name.press('Enter')
    await expect(status).toContainText('已更新 390 px 的名稱')
    await select.selectOption('600')
    await name.fill('平板審稿')
    await manager.getByRole('button', { name: '儲存名稱', exact: true }).tap()
    await expect(status).toContainText('已更新 600 px 的名稱')
    expect(await manager.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('viewport-width-names-320.png'),
        animations: 'disabled',
      })
    await name.fill('尚未儲存的名稱')
    await name.press('Escape')
    await expect(manageButton).toBeFocused()
    await expect(field).toHaveValue('540')
    await expect(
      dialog(page).getByRole('button', { name: '平板審稿 · 600 px · 平板' }),
    ).toBeVisible()
    await field.press('Escape')
    await expect(trigger(page)).toHaveText(initial)
    await expect(button(page, '存檔')).toBeDisabled()

    await button(page, '預覽').tap()
    await button(page, '比較裝置').tap()
    const studioComparison = page.getByRole('dialog', { name: '比較裝置', exact: true })
    await studioComparison.getByRole('button', { name: '第一欄預覽尺寸', exact: true }).tap()
    await page
      .getByRole('dialog', { name: '第一欄預覽尺寸' })
      .getByRole('button', { name: '小螢幕驗收 · 390 px · 手機' })
      .tap()
    await studioComparison.getByRole('button', { name: '第一欄預覽尺寸 (390 px)' }).press('Escape')
    await button(page, '編輯').tap()

    const sdk = await context.newPage()
    const sdkErrors = await prepareDemo(sdk)
    await sdk.goto('/fixtures/viewport-sdk.html')
    await openWidth(sdk)
    await dialog(sdk).getByRole('button', { name: '小螢幕驗收 · 390 px · Mobile' }).press('Enter')
    await expectViewport(sdk, 390)
    await button(sdk, 'Preview').tap()
    await button(sdk, 'Compare devices').tap()
    const compare = sdk.getByRole('dialog', { name: 'Compare devices', exact: true })
    await compare.getByRole('button', { name: 'Second preview size', exact: true }).tap()
    const second = sdk.getByRole('dialog', { name: 'Second preview size', exact: true })
    await second.getByRole('button', { name: '平板審稿 · 600 px · Tablet' }).tap()
    await expect(
      compare.getByRole('button', { name: 'Second preview size (600 px)' }),
    ).toBeVisible()
    await compare.getByRole('button', { name: 'Close', exact: true }).tap()
    await expectViewport(sdk, 390)

    await page.reload()
    await openWidth(page)
    await manageButton.tap()
    await select.selectOption('390')
    await expect(name).toHaveValue('小螢幕驗收')
    await manager.getByRole('button', { name: '取消固定 390 px', exact: true }).tap()
    await expect(select).toHaveValue('600')
    await expect(select).toBeFocused()
    await expect(status).toContainText('已取消固定 390 px')
    await expect(name).toHaveValue('平板審稿')
    await name.fill('')
    await name.press('Enter')
    await manager.getByRole('button', { name: '返回寬度設定' }).tap()
    const pinned = dialog(page).getByRole('region', { name: '常用寬度', exact: true })
    await expect(pinned.getByRole('button')).toHaveCount(1)
    await expect(pinned.getByRole('button', { name: '600 px · 平板' })).toBeVisible()
    await field.press('Escape')
    await expect(button(page, '存檔')).toBeDisabled()
    expect([...errors, ...sdkErrors]).toEqual([])
  })
})

test.describe('320px 工作區', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true })

  test('SDK 獨立工具列保留所有按鈕，橫向捲到底仍可點到首段標題', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections=1')
    const toolbar = page.getByRole('group', { name: 'Canvas controls', exact: true })
    const viewport = page.locator('.sigil-canvas-viewport')
    const title = canvas(page).getByRole('heading', { name: 'Workshop agenda', level: 1 })
    const tablet = toolbar.getByRole('button', { name: 'Tablet', exact: true })
    const mode = toolbar.locator('.sigil-canvas-mode-btn')
    const zoom = toolbar.getByRole('combobox', { name: 'Editing zoom' })

    async function expectDocked(editing: boolean) {
      await expect(toolbar).toBeInViewport({ ratio: 1 })
      const bar = (await toolbar.boundingBox())!
      const view = (await viewport.boundingBox())!
      expect(bar.y + bar.height).toBeLessThanOrEqual(view.y)
      expect(bar.height).toBeLessThanOrEqual(54)
      const controls = toolbar.getByRole('button')
      await expect(controls).toHaveCount(5)
      if (!editing) await expect(zoom).toBeHidden()
      for (const control of [...(await controls.all()), ...(editing ? [zoom] : [])]) {
        await expect(control).toBeInViewport({ ratio: 1 })
        const box = (await control.boundingBox())!
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
        expect(box.x).toBeGreaterThanOrEqual(bar.x)
        expect(box.x + box.width).toBeLessThanOrEqual(bar.x + bar.width)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    }
    async function capture(name: string) {
      if (info.project.name === 'chromium')
        await info.attach(name, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
    }

    await expect(mode).toHaveAccessibleName('Preview')
    await expectDocked(true)
    await applyWidth(page, 1440)
    await expectDocked(true)
    await tablet.tap()
    await expect(tablet).toHaveAttribute('aria-pressed', 'true')
    await expectViewport(page, 768)
    await capture('sdk-320px-docked-edit')
    const originalPosition = await mode.boundingBox()
    const origin = await center(viewport)
    await page.mouse.move(origin.x, origin.y)
    await page.mouse.wheel(1400, 0)
    await expect.poll(() => viewport.evaluate((el) => el.scrollLeft + el.clientWidth)).toBe(770)
    expect(await mode.boundingBox()).toEqual(originalPosition)

    const view = (await viewport.boundingBox())!
    const heading = (await title.boundingBox())!
    const point = {
      x: Math.min(view.x + view.width, heading.x + heading.width) - 6,
      y: heading.y + heading.height / 2,
    }
    const hitsCanvas = await viewport.evaluate((el, { x, y }) => {
      const overlay = el.querySelector('.sigil-canvas-overlay')
      return overlay?.contains(el.ownerDocument.elementFromPoint(x, y))
    }, point)
    expect(hitsCanvas).toBe(true)
    await page.touchscreen.tap(point.x, point.y)
    await expect(title).toHaveAttribute('data-sigil-selected', '1')
    await capture('sdk-320px-docked-edge')
    await mode.tap()
    await expect(mode).toHaveAccessibleName('Back to editing')
    await expectDocked(false)
    const fit = page.locator('.sigil-sdk-footer').getByRole('button', { name: 'Fit to workspace' })
    await expect(fit).toBeInViewport({ ratio: 1 })
    await expectViewport(page, 768)
    await viewport.evaluate((el) => (el.scrollLeft = 0))
    await capture('sdk-320px-docked-preview')
    await mode.tap()
    await expect(mode).toHaveAccessibleName('Preview')
    await expect(mode).toBeFocused()
    await expect(title).toHaveAttribute('data-sigil-selected', '1')
    await expectViewport(page, 768)
    expect(errors).toEqual([])
  })

  test('Studio 在窄版直接顯示並調整畫布寬度', async ({ page }, info) => {
    const errors = await openStudio(page)
    const width = trigger(page)
    const editorWidth = page.locator('.sigil-status').locator('.sigil-viewport-width-trigger')
    const more = button(page, '更多工具')
    await expect(more).toHaveAttribute('aria-expanded', 'false')
    const initial = await canvas(page)
      .locator('html')
      .evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
    await expect(width).toHaveText(`${initial} px`)
    await expect(width).toHaveAccessibleName(`畫布寬度 (${initial} px)`)
    await expect(width).toBeInViewport({ ratio: 1 })
    const hitArea = (await width.boundingBox())!
    expect(Math.min(hitArea.width, hitArea.height)).toBeGreaterThanOrEqual(44)
    await expect(editorWidth).toBeVisible()
    const multiSelect = page.locator('.sigil-status .sigil-canvas-select-toggle')
    await multiSelect.focus()
    await page.keyboard.press('Tab')
    await expect(width).toBeFocused()
    await width.tap()
    const field = dialog(page).getByRole('spinbutton')
    await expect(field).toHaveValue(String(initial))
    await dialog(page).getByRole('button', { name: '481 px · 平板', exact: true }).tap()
    await expect(width).toHaveText('481 px')
    await expectViewport(page, 481)
    await expect(width).toBeFocused()
    if (info.project.name === 'chromium')
      await info.attach('studio-320px-edit-width-readout', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await button(page, '預覽').tap()
    await expect(width).toHaveText('481 px')
    await expect(page.locator('.sigil-primary-tools').locator(width)).toBeVisible()
    await expect(more).toHaveAttribute('aria-expanded', 'false')
    await button(page, '編輯').tap()
    await expect(editorWidth).toHaveText('481 px')
    await applyWidth(page, 7680)
    await expect(editorWidth).toBeInViewport({ ratio: 1 })
    expect((await page.locator('.sigil-topbar').boundingBox())!.height).toBeLessThanOrEqual(64)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('SDK 在窄版保留 375 與 768 px 的裝置預設', async ({ page }) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html')
    await button(page, 'Mobile').tap()
    await expectViewport(page, 375)
    await button(page, 'Tablet').tap()
    await expectViewport(page, 768)
    await button(page, 'Preview').tap()
    await expectViewport(page, 768)
    const width = await openWidth(page)
    await expect(width).toHaveValue('768')
    await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).tap()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('寬畫布只在工作區內捲動，捲到右端後仍能選取與預覽原生互動', async ({ page }, info) => {
    const errors = await openStudio(page)
    await applyWidth(page, 1280)
    const more = button(page, '更多工具')
    if ((await more.getAttribute('aria-expanded')) === 'true') await more.tap()
    const summary = canvas(page).locator('summary')
    expect((await center(summary)).x).toBeGreaterThan(1000)
    const viewport = page.getByRole('region', { name: '編輯畫布', exact: true })
    await viewport.focus()
    await expect(viewport).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
    const origin = await center(viewport)
    await page.mouse.move(origin.x, origin.y)
    await page.mouse.wheel(1800, 0)
    await expect.poll(async () => (await center(summary)).x).toBeLessThan(320)
    const visible = await center(summary)
    await page.touchscreen.tap(visible.x, visible.y)
    await expect(summary).toHaveAttribute('data-sigil-selected', '1')
    await button(page, '預覽').tap()
    await expectViewport(page, 1280)
    await summary.tap()
    await expect(canvas(page).locator('details')).toHaveJSProperty('open', true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await button(page, '編輯').tap()
    await expect(summary).toHaveAttribute('data-sigil-selected', '1')
    const field = await openWidth(page)
    await expect(field).toHaveValue('1280')
    await expect(dialog(page)).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium')
      await info.attach('studio-320px-width-dialog', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    expect(errors).toEqual([])
  })

  test('窄版 Studio 從符合工作區預覽跳轉、展開內容並選取原尺寸元件', async ({ page }, info) => {
    const [heading, row] = studioDocument.root.children!
    const errors = await openStudio(page, {
      ...studioDocument,
      root: {
        ...studioDocument.root,
        children: [
          heading!,
          {
            id: 'jump',
            type: 'text',
            tagName: 'a',
            attributes: { href: '#schedule' },
            content: '跳到場次',
          },
          { id: 'introduction', type: 'section', style: { 'min-height': '2800px' } },
          { ...row!, attributes: { id: 'schedule' } },
          { id: 'after-schedule', type: 'section', style: { 'min-height': '1800px' } },
        ],
      },
    })
    // Firefox touch emulation sends the next outer mouse events back into a tapped iframe link.
    const touch = info.project.name !== 'firefox'
    const activate = (control: Locator) => (touch ? control.tap() : control.click())
    const hit = ({ x, y }: { x: number; y: number }) =>
      touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y)
    await applyWidth(page, 1280)
    await activate(button(page, '預覽'))
    const fit = button(page, '符合工作區')
    await activate(fit)
    await expect(fit).toHaveAttribute('aria-pressed', 'true')
    await expectViewport(page, 1280)
    const summary = canvas(page).locator('summary')
    await expect(summary).not.toBeInViewport()
    await activate(canvas(page).getByRole('link', { name: '跳到場次', exact: true }))
    await expect(summary).toBeInViewport()
    const visible = await center(summary)
    expect(visible.x).toBeGreaterThan(0)
    expect(visible.x).toBeLessThan(320)
    await hit(visible)
    await expect(canvas(page).locator('details')).toHaveJSProperty('open', true)
    if (info.project.name === 'chromium')
      await info.attach('studio-fit-to-workspace', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await activate(button(page, '選取元件來編輯'))
    await expect(button(page, '取消選取元件')).toHaveAttribute('aria-pressed', 'true')
    await hit(await fittedPoint(page, 'summary'))
    await expect(summary).toHaveAttribute('data-sigil-selected', '1')
    await expect(page.locator('.sigil-canvas-viewport')).not.toHaveAttribute('data-viewport-fitted')
    await expectViewport(page, 1280)
    await expect(button(page, '存檔')).toBeDisabled()
    expect(errors).toEqual([])
  })

  test('窄版 Studio 可在符合工作區的預覽選取右側元件，再以原尺寸編輯', async ({ page }) => {
    const errors = await openStudio(page)
    await applyWidth(page, 1280)
    await button(page, '預覽').tap()
    await button(page, '符合工作區').tap()
    await expect(page.locator('.sigil-canvas-viewport')).toHaveAttribute('data-viewport-fitted', '')
    const topbar = page.locator('.sigil-topbar')
    const topbarHeight = (await topbar.boundingBox())!.height
    await button(page, '選取元件來編輯').tap()
    await expect(button(page, '取消選取元件')).toHaveAttribute('aria-pressed', 'true')
    expect((await topbar.boundingBox())!.height).toBe(topbarHeight)
    const pickPoint = await fittedPoint(page, 'summary')
    await page.touchscreen.tap(pickPoint.x, pickPoint.y)
    const summary = canvas(page).locator('summary')
    await expect(summary).toHaveAttribute('data-sigil-selected', '1')
    await expect(page.locator('.sigil-canvas-viewport')).not.toHaveAttribute('data-viewport-fitted')
    await expectViewport(page, 1280)
    await expect(button(page, '存檔')).toBeDisabled()
    expect(errors).toEqual([])
  })

  test('SDK 的英文斷點捷徑和最近寬度可在窄版直接觸控套用', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html')
    await openWidth(page)
    const edges = dialog(page).getByRole('region', { name: 'Breakpoint edges', exact: true })
    await edges.getByRole('button', { name: '481 px · Tablet', exact: true }).tap()
    await expectViewport(page, 481)
    await expect(canvas(page).getByRole('heading', { name: 'Workshop agenda' })).toHaveCSS(
      'font-size',
      '24px',
    )
    await expect(page.locator('button[data-device="tablet"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await applyWidth(page, 1280)
    await expect(canvas(page).getByRole('heading')).toHaveCSS('font-size', '32px')
    await expect(trigger(page)).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await openWidth(page)
    const recent = dialog(page).getByRole('region', { name: 'Recently used widths', exact: true })
    const wide = recent.getByRole('button', { name: '1280 px · Desktop', exact: true })
    await expect(wide).toHaveAttribute('aria-pressed', 'true')
    await expect(dialog(page)).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium')
      await info.attach('sdk-320px-quick-widths', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await edges.getByRole('button', { name: '480 px · Mobile', exact: true }).tap()
    await expectViewport(page, 480)
    await openWidth(page)
    await wide.tap()
    await expectViewport(page, 1280)
    await openWidth(page)
    await dialog(page).getByRole('button', { name: 'Use device preset' }).tap()
    await expect(dialog(page)).toBeHidden()
    await expect(trigger(page)).toBeFocused()
    expect(
      await canvas(page)
        .locator('html')
        .evaluate((el) => el.ownerDocument.defaultView!.innerWidth),
    ).toBeLessThanOrEqual(320)
    expect(errors).toEqual([])
  })
})
