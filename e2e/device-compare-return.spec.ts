import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { ComponentNode, HistoryEngine, SigilDoc } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'
import { readTablePaste } from '../packages/ui/src/data-table-dialog-paste'

// Comparison frames are scriptless. Read them through the host and keep Playwright's snapshotter out.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const button = (root: Page | Locator, name: string) =>
  root.getByRole('button', { name, exact: true })
const compare = (page: Page) => page.getByRole('dialog', { name: /^(比較裝置|Compare devices)$/ })
const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const resume = (page: Page) =>
  page.getByRole('button', { name: /^(返回裝置比較|Return to device comparison)$/ })
const frame = (dialog: Locator, index: number) => dialog.locator('iframe').nth(index)
const devices = (dialog: Locator) =>
  dialog.getByRole('combobox', { name: /個預覽裝置$| preview device$/ })

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 裝置顯示捷徑' : '桌面裝置顯示捷徑', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 790 }, hasTouch: touch })

    test('從比較欄依序處理樣式隱藏來源並回到原寬度', async ({ page }, info) => {
      await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.insert('agenda', {
          id: 'booking-layout',
          name: 'Booking schedule',
          type: 'section',
          responsiveStyles: { tablet: { display: 'none' } },
          children: [
            {
              id: 'booking-details',
              name: 'Booking details',
              type: 'section',
              responsiveStyles: { tablet: { visibility: 'hidden' } },
              children: [
                {
                  id: 'booking-content',
                  name: 'Booking content',
                  type: 'section',
                  responsiveStyles: { tablet: { 'content-visibility': 'hidden' } },
                  children: [
                    {
                      id: 'booking-location',
                      type: 'text',
                      tagName: 'h2',
                      content: 'Booking location',
                    },
                  ],
                },
              ],
            },
          ],
        })
        engine.select('booking-location')
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(button(page, 'Preview'))
      await use(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await use(dialog.getByRole('button', { name: /^Second preview size/ }))
      const width = page.getByRole('dialog', { name: 'Second preview size', exact: true })
      await width.getByRole('spinbutton', { name: /^(寬度（px）|Width \(px\))$/ }).fill('420')
      await width.getByRole('spinbutton', { name: /^(寬度（px）|Width \(px\))$/ }).press('Enter')
      await expect(width).toBeHidden()
      await use(button(dialog, 'Locate selection'))

      const editor = page.locator('iframe.sigil-canvas-iframe')
      const changes = [
        { property: 'display', source: 'Booking schedule', value: 'block' },
        { property: 'content-visibility', source: 'Booking content', value: 'visible' },
        { property: 'visibility', source: 'Booking details', value: 'visible' },
      ]
      for (const { property, source, value } of changes) {
        const action = button(dialog, `Edit ${property} for ${source} on Mobile`)
        await expect(
          dialog
            .getByRole('status')
            .filter({ hasText: `${source} is hidden by its ${property} style.` }),
        ).toBeVisible()
        if (property === 'display')
          await capture(page, info, touch ? 'visibility-style-320' : 'visibility-style-desktop')
        await use(action)
        await expect(dialog).toBeHidden()
        const field = page.locator(`select[data-style-property="${property}"]`)
        await expect(field).toBeFocused()
        await expect(field).toHaveAttribute('data-style-source', 'tablet')
        await expect
          .poll(() => editor.evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth))
          .toBe(420)
        await field.selectOption(value)
        await expect(field).toHaveAttribute('data-style-source', 'mobile')
        await use(resume(page))
        await expect(frame(dialog, 1)).toHaveAttribute('title', /Mobile · 420 px/)
        await expect(action).toBeHidden()
      }
      await expect(
        frame(dialog, 1).contentFrame().getByRole('heading', { name: 'Booking location' }),
      ).toBeVisible()
      await expect(dialog.getByRole('button', { name: /^Edit .* on Mobile$/ })).toHaveCount(0)
    })

    test('從比較欄找到隱藏內容的容器並開啟該裝置的顯示設定', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.insert('agenda', {
          id: 'booking-panel',
          name: 'Booking panel',
          type: 'section',
          hiddenOn: ['tablet', 'mobile'],
          children: [
            { id: 'booking-heading', type: 'text', tagName: 'h2', content: 'Booking details' },
          ],
        })
        engine.select('booking-heading')
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(button(page, 'Preview'))
      await use(button(page, 'Compare devices'))
      const dialog = compare(page)
      await expect(button(dialog, 'Swap previews')).toBeEnabled()
      await use(dialog.getByRole('button', { name: /^Second preview size/ }))
      const width = page.getByRole('dialog', { name: 'Second preview size', exact: true })
      await width.getByRole('spinbutton', { name: /^(寬度（px）|Width \(px\))$/ }).fill('420')
      await width.getByRole('spinbutton', { name: /^(寬度（px）|Width \(px\))$/ }).press('Enter')
      await expect(width).toBeHidden()
      const locate = button(dialog, 'Locate selection')
      if (touch) {
        await use(button(dialog, 'Jump to section'))
        const chapters = page.getByRole('dialog', { name: 'Jump to section', exact: true })
        await chapters.getByRole('searchbox').fill('Booking details')
        await use(chapters.getByRole('button', { name: /^H2 Booking details/ }))
      } else await use(locate)
      await expect(
        dialog.getByRole('status').filter({ hasText: 'Booking panel is hidden on Mobile.' }),
      ).toBeVisible()
      const editVisibility = button(dialog, 'Edit Mobile visibility for Booking panel')
      await expect(editVisibility).toBeInViewport()
      await capture(page, info, touch ? 'edit-visibility-320' : 'edit-visibility-desktop')
      const setLocked = (locked: boolean) =>
        page.evaluate((locked) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          engine.update('booking-panel', { locked })
        }, locked)
      await setLocked(true)
      await use(editVisibility)
      await expect(dialog).toBeVisible()
      await expect(editVisibility).toBeHidden()
      await setLocked(false)
      await use(locate)
      const state = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          const panel = engine.getTree().children!.find((node) => node.id === 'booking-panel')
          return { history: engine.getHistory(), hiddenOn: panel?.hiddenOn }
        })
      const before = await state()
      await use(editVisibility)
      await expect(dialog).toBeHidden()
      const visibility = page.getByRole('group', { name: 'Device visibility', exact: true })
      const mobile = visibility.getByRole('checkbox', { name: 'Mobile', exact: true })
      await expect(mobile).toBeFocused()
      await expect(mobile).not.toBeChecked()
      await expect(visibility.getByRole('checkbox', { name: 'Tablet' })).not.toBeChecked()
      expect(await state()).toEqual(before)
      const editorCanvas = page.locator('iframe.sigil-canvas-iframe')
      await expect
        .poll(() => editorCanvas.evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth))
        .toBe(420)
      if (touch) await mobile.tap()
      else await mobile.press('Space')
      await expect(mobile).toBeChecked()
      const after = await state()
      expect(after.hiddenOn).toEqual(['tablet'])
      expect(after.history.entries).toHaveLength(before.history.entries.length + 1)
      await use(resume(page))
      await expect(
        frame(dialog, 1).contentFrame().getByRole('heading', { name: 'Booking details' }),
      ).toBeVisible()
      await expect(frame(dialog, 1)).toHaveAttribute('title', /Mobile · 420 px/)
      await expect(editVisibility).toBeHidden()
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })
  })
}

test('Studio 從樣式隱藏來源聚焦手機可見性並回到比較', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 790 })
  await prepareDemo(page)
  await page.goto('/')
  const doc: SigilDoc = {
    version: 1,
    root: {
      id: 'schedule',
      type: 'section',
      children: [
        {
          id: 'schedule-panel',
          type: 'section',
          name: '報名區',
          responsiveStyles: { mobile: { visibility: 'hidden' } },
          children: [{ id: 'schedule-heading', type: 'text', tagName: 'h1', content: '報名資訊' }],
        },
      ],
    },
  }
  await page.evaluate((doc) => localStorage.setItem('sigil-demo', JSON.stringify(doc)), doc)
  await button(page, '讀 localStorage').click()
  await page.getByRole('treeitem', { name: '報名資訊', exact: true }).press('Enter')
  await button(page, '預覽').press('Enter')
  await button(page, '比較裝置').press('Enter')
  const dialog = compare(page)
  await button(dialog, '定位選取元件').press('Enter')
  const action = button(dialog, '編輯「報名區」的手機 visibility')
  await expect(action).toBeVisible()
  await action.press('Enter')
  await expect(dialog).toBeHidden()
  const field = page.getByRole('combobox', { name: '可見性', exact: true })
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('hidden')
  await field.selectOption('visible')
  await resume(page).press('Enter')
  await expect(
    frame(dialog, 1).contentFrame().getByRole('heading', { name: '報名資訊' }),
  ).toBeVisible()
  await expect(action).toBeHidden()
})

async function reading(view: Locator, selector: string) {
  return view.evaluate((el: HTMLIFrameElement, selector) => {
    const node = el.contentDocument!.querySelector<HTMLElement>(selector)!
    const outer = el.getBoundingClientRect(),
      region = el.closest<HTMLElement>('[role="region"]')!
    const clip = region.getBoundingClientRect(),
      scale = outer.width / el.offsetWidth
    let point: { x: number; y: number } | undefined
    for (const box of node.getClientRects()) {
      const x1 = Math.max(clip.left, outer.left + box.left * scale, 0)
      const x2 = Math.min(clip.right, outer.left + box.right * scale, innerWidth)
      const y1 = Math.max(clip.top, outer.top + box.top * scale, 0)
      const y2 = Math.min(clip.bottom, outer.top + box.bottom * scale, innerHeight)
      if (x2 <= x1 || y2 <= y1) continue
      const x = (x1 + x2) / 2,
        y = (y1 + y2) / 2
      // Links in a read-only pane ignore pointer events. Only require a DOM hit while picking.
      const hit =
        !el.contentDocument!.documentElement.hasAttribute('data-sigil-compare-picking') ||
        node.contains(
          el.contentDocument!.elementFromPoint((x - outer.left) / scale, (y - outer.top) / scale),
        )
      if (hit && region.contains(el.ownerDocument.elementFromPoint(x, y))) {
        point = { x, y }
        break
      }
    }
    return {
      point,
      text: node.textContent,
      padding: el.contentWindow!.getComputedStyle(node).paddingTop,
      top: node.getBoundingClientRect().top,
      y: el.contentWindow!.scrollY,
      maxY: el.contentDocument!.scrollingElement!.scrollHeight - el.clientHeight,
      x: region.scrollLeft,
      nested: node.scrollTop,
      width: el.contentWindow!.innerWidth,
      scale,
    }
  }, selector)
}

async function pick(page: Page, pane: Locator, selector: string, touch = false) {
  await expect.poll(async () => !!(await reading(pane, selector)).point).toBe(true)
  const point = (await reading(pane, selector)).point!
  if (touch) await page.touchscreen.tap(point.x, point.y)
  else await page.mouse.click(point.x, point.y)
  await expect(compare(page)).toHaveCount(0)
}

async function capture(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('device-compare-return-' + name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

async function headingReport(
  page: Page,
  action: Locator,
  input: 'keyboard' | 'touch',
  info: TestInfo,
  sample: string = input,
) {
  const downloading = page.waitForEvent('download')
  if (input === 'keyboard') await action.press('Enter')
  else await action.tap()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('sigil-heading-comparison.tsv')
  const path = info.outputPath('heading-comparison-' + sample + '.tsv')
  await download.saveAs(path)
  const contents = await readFile(path, 'utf8')
  expect(contents.charCodeAt(0)).toBe(0xfeff)
  const report = readTablePaste(contents)
  expect(report.ok).toBe(true)
  if (!report.ok) throw new Error('Could not read exported headings')
  if (info.project.name === 'chromium')
    await info.attach('heading-comparison-' + sample, {
      contentType: 'text/tab-separated-values',
      body: contents,
    })
  return report
}

test('跳至多個章節後可返回兩欄的閱讀位置及收合狀態', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 860 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        { id: 'read-title', type: 'text', tagName: 'h1', content: 'Workshop guide' },
        { id: 'read-intro', type: 'section', style: { 'min-height': '420px' } },
        {
          id: 'read-schedule',
          type: 'section',
          style: { height: '180px', overflow: 'auto' },
          children: [
            { id: 'read-start', type: 'text', tagName: 'h2', content: 'Getting started' },
            { id: 'read-space', type: 'section', style: { 'min-height': '350px' } },
            {
              id: 'read-details',
              type: 'section',
              tagName: 'details',
              children: [
                { id: 'read-summary', type: 'text', tagName: 'summary', content: 'Registration' },
                { id: 'read-booking', type: 'text', tagName: 'h2', content: 'Workshop booking' },
              ],
            },
            { id: 'read-later', type: 'text', tagName: 'h2', content: 'Afternoon collection' },
            { id: 'read-policy', type: 'section', tagName: 'details' },
            { id: 'read-list-tail', type: 'section', style: { 'min-height': '300px' } },
          ],
        },
        { id: 'read-page-tail', type: 'section', style: { 'min-height': '1000px' } },
      ],
    })
  })
  await button(page, 'Preview').press('Enter')
  await button(page, 'Compare devices').press('Enter')
  const dialog = compare(page)
  const swap = button(dialog, 'Swap previews')
  await expect(swap).toBeEnabled()
  const leftRegion = dialog.getByRole('region', { name: /First preview device · Desktop/ })
  const rightRegion = dialog.getByRole('region', { name: /Second preview device · Mobile/ })
  await leftRegion.press('ArrowDown')
  await leftRegion.press('ArrowDown')
  await rightRegion.press('ArrowDown')
  await rightRegion.press('ArrowDown')
  await rightRegion.press('ArrowDown')
  function locations() {
    return Promise.all(
      [0, 1].map((index) =>
        frame(dialog, index).evaluate((el: HTMLIFrameElement) => {
          const doc = el.contentDocument!
          return {
            top: doc.scrollingElement!.scrollTop,
            nested: doc.querySelector('[data-sigil-id="read-schedule"]')!.scrollTop,
            open: doc.querySelector<HTMLDetailsElement>('[data-sigil-id="read-details"]')!.open,
            width: el.contentWindow!.innerWidth,
          }
        }),
      ),
    )
  }
  // Fitted panes convert between native scroll offsets and CSS pixels at different scales.
  await expect
    .poll(async () => {
      const [left, right] = await locations()
      return Math.max(Math.abs(left!.top - 80), Math.abs(right!.top - 120))
    })
    .toBeLessThanOrEqual(2)
  const before = await locations()
  expect(before.map(({ nested, open }) => [nested, open])).toEqual([
    [0, false],
    [0, false],
  ])
  const openChapters = button(dialog, 'Jump to section')
  const finder = page.getByRole('dialog', { name: 'Jump to section' })
  async function jumpToBooking() {
    await openChapters.press('Enter')
    await finder.getByRole('button', { name: /^H2 Workshop booking/ }).press('Enter')
  }
  await jumpToBooking()
  const located = dialog.getByRole('group', { name: 'Located heading' })
  await expect(located).toContainText('Workshop booking')
  await expect
    .poll(async () => (await locations()).every(({ nested, open }) => nested > 100 && open))
    .toBe(true)
  await button(located, 'Next matching heading').press('Enter')
  await expect(located).toContainText('Afternoon collection')
  await swap.press('Enter')
  await capture(page, info, 'chapter-read-back-desktop')
  await button(located, 'Back to reading position').press('Enter')
  await expect(located).toBeHidden()
  const swapped = [before[1]!, before[0]!]
  async function verifyReturnedPositions() {
    await expect
      .poll(async () =>
        Math.max(
          ...(await locations()).map(({ top }, index) => Math.abs(top - swapped[index]!.top)),
        ),
      )
      .toBeLessThanOrEqual(2)
    expect((await locations()).map(({ nested, open, width }) => [nested, open, width])).toEqual(
      swapped.map(({ nested, open, width }) => [nested, open, width]),
    )
  }
  await verifyReturnedPositions()
  await expect(dialog.getByRole('region', { name: /First preview device · Mobile/ })).toBeFocused()
  await expect(button(dialog, 'Sync scrolling')).toHaveAttribute('aria-pressed', 'false')
  await expect(dialog.locator('.sigil-compare-announcement')).toContainText(
    'Returned to the reading position before the jump.',
  )
  await jumpToBooking()
  await button(dialog, 'Focus first preview').press('Enter')
  await button(located, 'Back to reading position').press('Enter')
  const both = button(dialog, 'Show both previews')
  await expect(both).toBeVisible()
  await button(dialog, 'Actual size').press('Enter')
  await button(dialog, 'Fit to panel').press('Enter')
  await both.press('Enter')
  await verifyReturnedPositions()

  await jumpToBooking()
  await button(located, 'Edit Mobile styles').press('Enter')
  await expect(canvas(page).locator('[data-sigil-selected="1"]')).toHaveText('Workshop booking')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('read-booking', { content: 'Updated workshop booking' })
    engine.update('read-policy', { attributes: { open: '' } })
    engine.insert(
      'read-schedule',
      {
        id: 'read-inserted-disclosure',
        type: 'section',
        tagName: 'details',
        attributes: { open: '' },
        children: [
          { id: 'read-inserted-summary', type: 'text', tagName: 'summary', content: 'New details' },
        ],
      },
      2,
    )
  })
  await resume(page).press('Enter')
  await expect(located).toContainText('Updated workshop booking')
  await expect(button(located, 'Back to reading position')).toBeEnabled()
  await button(dialog, 'Close').press('Enter')
  await resume(page).press('Enter')
  await expect(located).toContainText('Updated workshop booking')
  await capture(page, info, 'chapter-reading-after-edit')
  await button(located, 'Back to reading position').press('Enter')
  await verifyReturnedPositions()
  for (const index of [0, 1]) {
    expect(
      await frame(dialog, index).evaluate((el: HTMLIFrameElement) =>
        Array.from(
          el.contentDocument!.querySelectorAll<HTMLDetailsElement>(
            '[data-sigil-id="read-inserted-disclosure"], [data-sigil-id="read-policy"]',
          ),
          (detail) => detail.open,
        ),
      ),
    ).toEqual([true, true])
  }
  expect(errors).toEqual([])
})

test('拖曳與鍵盤可調整比較欄位，換位和返回時保留實際寬度', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 860 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  await button(page, '預覽').click()
  await button(page, '比較裝置').click()
  const dialog = compare(page)
  const splitter = dialog.getByRole('separator', { name: '調整比較欄位寬度' })
  const first = frame(dialog, 0)
  const second = frame(dialog, 1)
  const widths = () =>
    Promise.all(
      [first, second].map((view) =>
        view.evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth),
      ),
    )
  const ratio = async () => Number(await splitter.getAttribute('aria-valuenow'))
  await expect(splitter).toBeVisible()
  const original = await ratio()
  const initialWidths = await widths()
  expect(original).toBeGreaterThan(65)
  await dialog.getByRole('region').last().press('ArrowDown')
  await dialog.getByRole('region').last().press('ArrowDown')
  await expect.poll(async () => (await reading(second, 'h1')).y).toBeGreaterThan(55)
  const y = (await reading(second, 'h1')).y

  const divider = (await splitter.boundingBox())!
  const x = divider.x + divider.width / 2
  const centerY = divider.y + divider.height / 2
  await page.mouse.move(x, centerY)
  await page.mouse.down()
  await page.mouse.move(x - 320, centerY, { steps: 8 })
  await expect.poll(ratio).toBeLessThan(original - 15)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect.poll(ratio).toBe(original)

  await page.mouse.move(x, centerY)
  await page.mouse.down()
  await page.mouse.move(x - 320, centerY, { steps: 8 })
  await page.mouse.up()
  const resized = await ratio()
  expect(resized).toBeLessThan(original - 15)
  const panels = await dialog
    .locator('.sigil-compare-pane')
    .evaluateAll((panes) => panes.map((pane) => pane.getBoundingClientRect().width))
  const [firstPanel, secondPanel] = panels
  expect(Math.round((firstPanel! / (firstPanel! + secondPanel!)) * 100)).toBe(resized)
  expect(await widths()).toEqual(initialWidths)
  expect(Math.abs((await reading(second, 'h1')).y - y)).toBeLessThan(5)
  await capture(page, info, 'resized-panels')

  await splitter.press('ArrowRight')
  expect(await ratio()).toBeGreaterThan(resized)
  await splitter.press('Home')
  expect(await ratio()).toBe(Number(await splitter.getAttribute('aria-valuemin')))
  await splitter.press('End')
  expect(await ratio()).toBe(Number(await splitter.getAttribute('aria-valuemax')))
  await splitter.press('Enter')
  expect(await ratio()).toBe(original)
  await splitter.press('Shift+ArrowLeft')
  const adjusted = await ratio()
  expect(adjusted).toBeLessThan(original - 5)

  await button(dialog, '只顯示第一欄預覽').click()
  await expect(splitter).toBeHidden()
  await button(dialog, '恢復雙欄比較').click()
  await expect.poll(ratio).toBe(adjusted)
  await page.setViewportSize({ width: 640, height: 860 })
  await expect(splitter).toBeHidden()
  await page.setViewportSize({ width: 1440, height: 860 })
  await expect(splitter).toBeVisible()
  await expect.poll(ratio).toBe(adjusted)

  await button(dialog, '選取元件來編輯').click()
  await expect(splitter).toBeHidden()
  await pick(page, first, 'h1')
  await resume(page).click()
  await expect(splitter).toBeVisible()
  await expect.poll(ratio).toBe(adjusted)
  expect(await widths()).toEqual(initialWidths)
  await button(dialog, '交換位置').click()
  await expect.poll(ratio).toBe(100 - adjusted)
  await expect.poll(widths).toEqual([...initialWidths].reverse())
  await splitter.dblclick()
  await expect.poll(ratio).toBe(100 - original)
  expect(errors).toEqual([])
})

test('Studio 返回原來的手機與平板比較，直接看見未存檔的文字和手機內距', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const saved = () => page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))
  const original = await saved()
  await expect(resume(page)).toHaveCount(0)
  await button(page, '預覽').click()
  await button(page, '比較裝置').click()
  const dialog = compare(page),
    first = frame(dialog, 0),
    second = frame(dialog, 1)
  await devices(dialog).last().selectOption('tablet')
  await devices(dialog).first().selectOption('mobile')
  await button(dialog, '原尺寸').click()
  await dialog.getByRole('region').last().press('ArrowDown')
  await dialog.getByRole('region').last().press('ArrowDown')
  await expect.poll(async () => (await reading(second, 'h1')).y).toBeGreaterThan(55)
  const oldOther = await reading(second, 'h1')
  await button(dialog, '選取元件來編輯').click()
  // The pick instructions resize both panes; the untouched pane should keep its reading position.
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  )
  const pickingOther = await reading(second, 'h1')
  expect(Math.abs(pickingOther.y - oldOther.y)).toBeLessThan(4)
  await pick(page, first, 'h1')
  await expect(button(page, '復原')).toBeDisabled()
  const inspector = page.locator('.sigil-inspector')
  const padding = inspector.locator('input[data-style-property="padding"]')
  await padding.fill('23px')
  await padding.press('Enter')
  await inspector.getByRole('tab', { name: '內容', exact: true }).click()
  const title = '週日版畫課・預約名額'
  await inspector.getByRole('textbox', { name: '內容', exact: true }).fill(title)
  await expect(canvas(page).locator('h1')).toHaveText(title)
  const back = resume(page)
  await back.click()
  await expect(devices(dialog).first()).toHaveValue('mobile')
  await expect(devices(dialog).last()).toHaveValue('tablet')
  await expect(button(dialog, '原尺寸')).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.getByRole('region').first()).toBeFocused()
  await expect
    .poll(() => reading(first, 'h1'))
    .toMatchObject({ text: title, padding: '23px', width: 375 })
  await expect
    .poll(() => reading(second, 'h1'))
    .toMatchObject({ text: title, padding: oldOther.padding, width: 768 })
  const resumedOther = await reading(second, 'h1')
  expect(Math.abs(resumedOther.y - oldOther.y)).toBeLessThan(4)
  await info.attach('returned-studio', {
    contentType: 'application/json',
    body: JSON.stringify({
      mobile: await reading(first, 'h1'),
      tablet: resumedOther,
      previousTabletScroll: oldOther.y,
      pickingTabletScroll: pickingOther.y,
    }),
  })
  expect(await saved()).toBe(original)
  await capture(page, info, 'studio')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(back).toBeFocused()
  await expect(canvas(page).locator('h1')).toHaveAttribute('data-sigil-selected', '1')
  await expect(button(page, '存檔')).toBeEnabled()
  await expect(button(page, '復原')).toBeEnabled()
  await button(page, '復原').click()
  await expect(canvas(page).locator('h1')).toHaveText('秋日設計工作坊')
  await expect(canvas(page).locator('h1')).toHaveCSS('padding-top', '23px')
  expect(await saved()).toBe(original)
  expect(errors).toEqual([])
})

test('放大裝置比較保留實際視窗、閱讀位置與返回編輯前的倍率', async ({ page }) => {
  await page.setViewportSize({ width: 1040, height: 720 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?named-link=1')
  await button(page, 'Preview').press('Enter')
  await button(page, 'Compare devices').press('Enter')
  const dialog = compare(page)
  const first = frame(dialog, 0)
  const second = frame(dialog, 1)
  await expect.poll(() => reading(first, '#fees')).toMatchObject({ width: 1024 })
  await expect.poll(() => reading(second, 'h1')).toMatchObject({ width: 375 })
  const zoom = dialog.getByRole('combobox', { name: 'Zoom percentage' })
  await zoom.selectOption('1.5')
  const view = dialog.getByRole('region').first()
  await view.press('ArrowRight')
  await view.press('ArrowDown')
  await expect.poll(async () => (await reading(first, '#fees')).x).toBeGreaterThan(15)
  await expect.poll(async () => (await reading(first, '#fees')).y).toBeGreaterThan(15)
  const before = await reading(first, '#fees')
  expect(before.scale).toBe(1.5)
  await zoom.selectOption('2')
  await expect(button(dialog, 'Fit to panel')).toHaveAttribute('aria-pressed', 'false')
  await expect(button(dialog, 'Actual size')).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(() => reading(first, '#fees')).toMatchObject({ width: 1024, scale: 2 })
  const enlarged = await reading(first, '#fees')
  expect(Math.abs(enlarged.x / 2 - before.x / 1.5)).toBeLessThan(2)
  expect(Math.abs(enlarged.y - before.y)).toBeLessThan(2)

  await button(dialog, 'Select component to edit').press('Enter')
  await pick(page, second, 'h1')
  await resume(page).press('Enter')
  await expect(zoom).toHaveValue('2')
  await expect.poll(() => reading(second, 'h1')).toMatchObject({ width: 375, scale: 2 })
  const returned = await reading(first, '#fees')
  expect(Math.abs(returned.x - enlarged.x)).toBeLessThan(2)
  expect(Math.abs(returned.y - enlarged.y)).toBeLessThan(2)

  await zoom.selectOption('0.5')
  await expect.poll(() => reading(second, 'h1')).toMatchObject({ width: 375, scale: 0.5 })
  await button(dialog, 'Fit to panel').press('Enter')
  await expect(zoom).toHaveValue('')
  expect(errors).toEqual([])
})

test('英文 SDK 保留兩欄的瀏覽位置和原尺寸橫移，按 Esc 回到編輯', async ({ page }, info) => {
  await page.setViewportSize({ width: 1040, height: 720 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?named-link=1')
  await button(page, 'Preview').press('Enter')
  await button(page, 'Compare devices').press('Enter')
  const dialog = compare(page),
    first = frame(dialog, 0),
    second = frame(dialog, 1)
  await devices(dialog).last().selectOption('tablet')
  await devices(dialog).first().selectOption('tablet')
  await button(dialog, 'Actual size').press('Enter')
  const left = dialog.getByRole('region').first(),
    right = dialog.getByRole('region').last()
  await left.press('ArrowRight')
  await left.press('ArrowDown')
  await expect.poll(async () => (await reading(first, '#fees')).x).toBeGreaterThan(15)
  await expect.poll(async () => (await reading(first, '#fees')).y).toBeGreaterThan(15)
  await button(dialog, 'Select component to edit').press('Enter')
  await right.press('End')
  await expect.poll(async () => (await reading(second, '#fees')).y).toBeGreaterThan(100)
  const other = await reading(first, '#fees')
  const beforeTarget = await reading(second, '#fees')
  await pick(page, second, '#fees')
  const field = page.locator('.sigil-sdk-settings input[data-style-property="padding"]')
  await field.fill('17px')
  await field.press('Enter')
  const margin = page.locator('.sigil-sdk-settings input[data-style-property="margin"]')
  await margin.fill('1600px 0 0')
  await margin.press('Enter')
  await expect(canvas(page).locator('#fees')).toHaveCSS('margin-top', '1600px')
  await resume(page).press('Enter')
  await expect(right).toBeFocused()
  await expect(button(dialog, 'Actual size')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => reading(second, '#fees')).toMatchObject({ padding: '17px', width: 1024 })
  await expect.poll(async () => !!(await reading(second, '#fees')).point).toBe(true)
  const afterTarget = await reading(second, '#fees')
  expect(afterTarget.y + afterTarget.top - beforeTarget.y - beforeTarget.top).toBeGreaterThan(300)
  const unseen = await reading(first, '#fees')
  expect(unseen.width).toBe(768)
  expect(Math.abs(unseen.x - other.x)).toBeLessThan(4)
  expect(Math.abs(unseen.y - other.y)).toBeLessThan(4)
  await info.attach('returned-sdk', {
    contentType: 'application/json',
    body: JSON.stringify({
      beforeOther: { x: other.x, y: other.y },
      afterOther: { x: unseen.x, y: unseen.y },
      edited: afterTarget,
      previousDocumentTop: beforeTarget.y + beforeTarget.top,
    }),
  })
  await capture(page, info, 'sdk')
  const focus = button(dialog, 'Focus first preview')
  await focus.press('Enter')
  const both = button(dialog, 'Show both previews')
  await expect(both).toBeFocused()
  await expect(second).toBeHidden()
  await expect.poll(() => reading(first, '#fees')).toMatchObject({ x: 0, width: 768 })
  await both.press('Enter')
  await expect(focus).toBeFocused()
  await expect(second).toBeVisible()
  await expect
    .poll(async () => Math.abs((await reading(first, '#fees')).x - unseen.x))
    .toBeLessThan(1)
  await expect
    .poll(async () => Math.abs((await reading(second, '#fees')).y - afterTarget.y))
    .toBeLessThan(1)
  const swap = button(dialog, 'Swap previews')
  const title = dialog.getByRole('heading', { name: 'Compare devices' })
  const titleBox = (await title.boundingBox())!
  const closeBox = (await button(dialog, 'Close').boundingBox())!
  const swapBox = (await swap.boundingBox())!
  expect(titleBox.height).toBeLessThan(32)
  expect(closeBox.y + closeBox.height).toBeLessThanOrEqual(swapBox.y)
  await first.evaluate((el: HTMLIFrameElement) => {
    el.contentDocument!.documentElement.dataset.compareTest = 'first'
  })
  const swapReading = async (view: Locator) => {
    const { x, y, width } = await reading(view, '#fees')
    return { x, y, width }
  }
  const oldPositions = [await swapReading(first), await swapReading(second)]
  await swap.press('Enter')
  await expect(swap).toBeFocused()
  for (const [view, previous] of [
    [first, oldPositions[1]!],
    [second, oldPositions[0]!],
  ] as const) {
    await expect
      .poll(async () => {
        const { x, y, width } = await swapReading(view)
        return Math.max(
          Math.abs(x - previous.x),
          Math.abs(y - previous.y),
          Math.abs(width - previous.width),
        )
      })
      .toBeLessThan(1)
  }
  expect(
    await first.evaluate(
      (el: HTMLIFrameElement) => el.contentDocument!.documentElement.dataset.compareTest,
    ),
  ).toBe('first')
  await expect(dialog.locator('.sigil-compare-announcement')).toHaveText(
    'Previews swapped. First preview device · Desktop · 1024 px. Second preview device · Tablet · 768 px.',
  )
  await page.keyboard.press('Tab')
  await expect(button(dialog, 'Jump to section')).toBeFocused()
  await info.attach('swapped-sdk', {
    contentType: 'application/json',
    body: JSON.stringify({
      before: oldPositions,
      after: [await swapReading(first), await swapReading(second)],
    }),
  })
  await capture(page, info, 'swapped-sdk')
  await page.keyboard.press('Escape')
  await expect(resume(page)).toBeFocused()
  await expect(canvas(page).locator('#fees')).toHaveAttribute('data-sigil-selected', '1')
  await button(page, 'Preview').press('Enter')
  await button(page, 'Compare devices').press('Enter')
  await expect(devices(dialog).first()).toHaveValue('desktop')
  await expect(devices(dialog).last()).toHaveValue('mobile')
  await expect(button(dialog, 'Fit to panel')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Compare devices')).toBeFocused()
  await expect(button(page, 'Back to editing')).toBeVisible()
  expect(errors).toEqual([])
})

test.describe('320 px 手機', () => {
  test.use({ viewport: { width: 320, height: 812 }, hasTouch: true })

  test('從單欄編輯後回到手機，顯示雙欄時還原另一欄的收合與捲動', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    const doc: SigilDoc = {
      version: 1,
      root: {
        id: 'workshop',
        type: 'section',
        children: [
          { id: 'title', type: 'text', tagName: 'h1', content: '工作室場次' },
          {
            id: 'schedule',
            type: 'section',
            tagName: 'details',
            children: [
              { id: 'summary', type: 'text', tagName: 'summary', content: '完整場次' },
              { id: 'schedule-heading', type: 'text', tagName: 'h2', content: '版畫報名場次' },
              {
                id: 'sessions',
                type: 'section',
                style: { height: '160px', overflow: 'auto' },
                children: Array.from({ length: 10 }, (_, index) => ({
                  id: 'session-' + index,
                  type: 'text',
                  tagName: 'p',
                  content: '版畫場次 ' + (index + 1),
                  style: { height: '48px', margin: '0' },
                })),
              },
            ],
          },
        ],
      },
    }
    await page.addInitScript(
      (data) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(data)),
      doc,
    )
    await page.goto('/activity/')
    await button(page, '預覽').tap()
    await button(page, '比較裝置').tap()
    const dialog = compare(page)
    const desktop = frame(dialog, 0)
    const mobile = frame(dialog, 1)
    const schedule = '[data-sigil-id="schedule"]'
    const sessions = '[data-sigil-id="sessions"]'
    const target = '[data-sigil-id="session-0"]'
    const isExpanded = (pane: Locator) =>
      pane.evaluate(
        (el: HTMLIFrameElement, selector) =>
          el.contentDocument?.querySelector(selector)?.hasAttribute('open'),
        schedule,
      )
    await button(dialog, '跳至章節').tap()
    await page
      .getByRole('dialog', { name: '跳至章節' })
      .getByRole('button', { name: /^H2 版畫報名場次/ })
      .tap()
    await expect.poll(() => isExpanded(desktop)).toBe(true)
    await expect.poll(() => isExpanded(mobile)).toBe(true)
    const point = (await reading(desktop, sessions)).point!
    await page.mouse.move(point.x, point.y)
    await page.mouse.wheel(0, 140)
    await expect.poll(async () => (await reading(desktop, sessions)).nested).toBeGreaterThan(100)
    const previous = (await reading(desktop, sessions)).nested
    await button(dialog, '只顯示第二欄預覽').tap()
    await expect(desktop).toBeHidden()
    await button(dialog, '選取元件來編輯').tap()
    await pick(page, mobile, target, true)
    const selected = canvas(page).locator(target)
    await expect(selected).toHaveAttribute('data-sigil-selected', '1')
    const inspector = page.locator('.sigil-inspector')
    await inspector.getByRole('tab', { name: '內容', exact: true }).tap()
    await inspector.getByRole('textbox', { name: '內容', exact: true }).fill('上午版畫加開場')
    await expect(selected).toHaveText('上午版畫加開場')
    const back = resume(page)
    await back.tap()
    await expect(desktop).toBeHidden()
    await expect(dialog.getByRole('region')).toBeFocused()
    await expect.poll(() => isExpanded(mobile)).toBe(true)
    await expect
      .poll(() => reading(mobile, target))
      .toMatchObject({ text: '上午版畫加開場', width: 375 })
    await capture(page, info, 'compact-resumed-focus')

    await button(dialog, '關閉').tap()
    await expect(back).toBeFocused()
    await back.tap()
    await expect(desktop).toBeHidden()
    await button(dialog, '恢復雙欄比較').tap()
    await expect(desktop).toBeVisible()
    await expect.poll(() => isExpanded(desktop)).toBe(true)
    await expect.poll(async () => (await reading(desktop, sessions)).nested).toBe(previous)
    await expect.poll(() => isExpanded(mobile)).toBe(true)
    expect(errors).toEqual([])
  })

  test('挑選後可在設定抽屜直接返回，上下比較保留獨立的內層捲動', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    const doc: SigilDoc = {
      version: 1,
      root: {
        id: 'workshop',
        type: 'section',
        children: [
          { id: 'title', type: 'text', tagName: 'h1', content: '工作室場次' },
          {
            id: 'times',
            type: 'section',
            style: { height: '160px', overflow: 'auto' },
            children: Array.from({ length: 10 }, (_, i) => ({
              id: 'time-' + i,
              type: 'text',
              tagName: 'p',
              content: '第 ' + (i + 1) + ' 場版畫課',
              style: { height: '60px', margin: '0' },
            })),
          },
          { id: 'more', type: 'text', content: '材料與注意事項', style: { height: '120vh' } },
        ],
      },
    }
    await page.addInitScript(
      (data) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(data)),
      doc,
    )
    await page.goto('/activity/')
    await button(page, '預覽').tap()
    await button(page, '比較裝置').tap()
    const dialog = compare(page),
      top = frame(dialog, 0),
      bottom = frame(dialog, 1)
    await devices(dialog).first().selectOption('tablet')
    await button(dialog, '原尺寸').tap()
    const times = '[data-sigil-id="times"]'
    const scroll = async (v: Locator, delta: number) => {
      const hit = (await reading(v, times)).point!
      await page.mouse.move(hit.x, hit.y)
      await page.mouse.wheel(0, delta)
      await expect.poll(async () => (await reading(v, times)).nested).toBeGreaterThan(delta - 10)
    }
    await scroll(top, 120)
    await scroll(bottom, 240)
    await button(dialog, '選取元件來編輯').tap()
    const selected = '[data-sigil-id="time-5"]'
    const previous = [(await reading(top, times)).nested, (await reading(bottom, times)).nested]
    await pick(page, bottom, selected, true)
    await expect(canvas(page).locator('[data-sigil-selected="1"]')).toHaveText('第 6 場版畫課')
    const drawer = page.locator('[data-compact-panel="settings"]')
    await expect(drawer).toBeVisible()
    const back = resume(page)
    await expect(back).toBeInViewport({ ratio: 1 })
    const box = (await back.boundingBox())!
    expect(Math.min(box.height, box.width)).toBeGreaterThanOrEqual(44)
    await capture(page, info, 'compact-action')
    await back.tap()
    await expect(dialog.getByRole('region').last()).toBeFocused()
    await expect.poll(async () => (await reading(top, times)).nested).toBe(previous[0])
    await expect.poll(async () => (await reading(bottom, times)).nested).toBe(previous[1])
    await expect.poll(async () => !!(await reading(bottom, selected)).point).toBe(true)
    expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBe(320)
    await info.attach('returned-compact', {
      contentType: 'application/json',
      body: JSON.stringify({
        returnButton: box,
        nestedBefore: previous,
        nestedAfter: [(await reading(top, times)).nested, (await reading(bottom, times)).nested],
      }),
    })
    await capture(page, info, 'compact-comparison')
    const swap = button(dialog, '交換位置')
    await expect(swap).toBeInViewport({ ratio: 1 })
    await swap.tap()
    await expect.poll(() => reading(top, times)).toMatchObject({ width: 375, nested: previous[1] })
    await expect
      .poll(() => reading(bottom, times))
      .toMatchObject({ width: 768, nested: previous[0] })
    await capture(page, info, 'swapped-compact')
    await button(dialog, '關閉').tap()
    await expect(back).toBeFocused()
    await expect(drawer).toBeVisible()
    await back.tap()
    await expect(dialog.getByRole('region').first()).toBeFocused()
    await expect.poll(() => reading(top, times)).toMatchObject({ width: 375 })
    await expect.poll(() => reading(bottom, times)).toMatchObject({ width: 768 })
    const beforeFocus = await reading(top, times)
    const beforeHeight = (await bottom.boundingBox())!.height
    const focus = button(dialog, '只顯示第二欄預覽')
    await expect(focus).toBeInViewport({ ratio: 1 })
    await focus.tap()
    await expect(top).toBeHidden()
    await expect(dialog.getByRole('region')).toHaveCount(1)
    const both = button(dialog, '恢復雙欄比較')
    await expect(both).toBeInViewport({ ratio: 1 })
    expect((await bottom.boundingBox())!.height).toBeGreaterThan(beforeHeight + 150)
    const beforeScroll = await reading(bottom, times)
    const hit = beforeScroll.point!
    await page.mouse.move(hit.x, hit.y)
    await page.mouse.wheel(0, 90)
    await expect
      .poll(async () => (await reading(bottom, times)).nested)
      .toBeGreaterThan(beforeScroll.nested + 60)
    const focusedReading = await reading(bottom, times)
    await capture(page, info, 'single-compact')
    const showMobile = button(dialog, '切到手機 · 375 px')
    await expect(showMobile).toBeInViewport({ ratio: 1 })
    expect((await showMobile.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await showMobile.tap()
    await expect(bottom).toBeHidden()
    await expect(dialog.getByRole('region')).toHaveCount(1)
    await expect
      .poll(() => reading(top, times))
      .toMatchObject({ width: 375, nested: beforeFocus.nested })
    const showTablet = button(dialog, '切到平板 · 768 px')
    await expect(showTablet).toBeFocused()
    await capture(page, info, 'single-switch-compact')
    await showTablet.tap()
    await expect(top).toBeHidden()
    await expect
      .poll(() => reading(bottom, times))
      .toMatchObject({ width: 768, nested: focusedReading.nested })
    await both.tap()
    await expect(top).toBeVisible()
    await expect
      .poll(() => reading(top, times))
      .toMatchObject({ width: 375, nested: beforeFocus.nested })
    await expect
      .poll(() => reading(bottom, times))
      .toMatchObject({ width: 768, nested: focusedReading.nested })
    expect(errors).toEqual([])
  })
})

test('重複返回沿用剛看的裝置；宿主開啟另一份同 ID 文件會清除返回入口', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 860 })
  const errors = await prepareDemo(page)
  await page.goto('/')
  const namedPage = (title: string): SigilDoc => ({
    version: 1,
    root: {
      id: 'schedule',
      type: 'section',
      children: [{ id: 'heading', type: 'text', tagName: 'h1', content: title }],
    },
  })
  const load = async (title: string) => {
    await page.evaluate(
      (doc) => localStorage.setItem('sigil-demo', JSON.stringify(doc)),
      namedPage(title),
    )
    await button(page, '讀 localStorage').click()
    await expect(canvas(page).getByRole('heading', { name: title })).toBeVisible()
  }
  await load('冬季課程')
  await button(page, '預覽').click()
  await button(page, '比較裝置').click()
  const dialog = compare(page)
  await button(dialog, '跳至章節').click()
  await page
    .getByRole('dialog', { name: '跳至章節' })
    .getByRole('button', { name: /^H1 冬季課程/ })
    .click()
  await expect(button(dialog, '返回閱讀位置')).toBeVisible()
  await button(dialog, '選取元件來編輯').click()
  await pick(page, frame(dialog, 1), 'h1')
  await resume(page).click()
  await devices(dialog).first().selectOption('tablet')
  await button(dialog, '原尺寸').click()
  await button(dialog, '關閉').click()
  await resume(page).press('Enter')
  await expect(devices(dialog).first()).toHaveValue('tablet')
  await expect(button(dialog, '原尺寸')).toHaveAttribute('aria-pressed', 'true')
  await button(dialog, '選取元件來編輯').click()
  await pick(page, frame(dialog, 0), 'h1')
  await expect(button(page, '平板')).toHaveAttribute('aria-pressed', 'true')
  await expect(resume(page)).toBeVisible()
  await load('春季課程')
  await expect(resume(page)).toHaveCount(0)
  await button(page, '預覽').click()
  await button(page, '比較裝置').click()
  await expect(devices(dialog).first()).toHaveValue('desktop')
  await expect(button(dialog, '符合面板')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(dialog, '返回閱讀位置')).toBeHidden()
  await expect.poll(() => reading(frame(dialog, 1), 'h1')).toMatchObject({ text: '春季課程' })
  expect(errors).toEqual([])
})

test('單欄與交換位置保留手機章節的展開狀態、提示和編輯入口', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 860 })
  const errors = await prepareDemo(page)
  const doc: SigilDoc = {
    version: 1,
    root: {
      id: 'schedule',
      type: 'section',
      children: [
        {
          id: 'title',
          type: 'text',
          tagName: 'h1',
          children: [
            {
              id: 'desktop-title',
              type: 'text',
              tagName: 'span',
              content: '週末工作坊',
              hiddenOn: ['mobile'],
            },
            {
              id: 'mobile-title',
              type: 'text',
              tagName: 'span',
              content: '工作坊行程',
              hiddenOn: ['desktop', 'tablet'],
            },
          ],
        },
        {
          id: 'arrival',
          type: 'section',
          tagName: 'details',
          children: [
            { id: 'summary', type: 'text', tagName: 'summary', content: '交通資訊' },
            {
              id: 'directions',
              type: 'text',
              tagName: 'h2',
              content: '手機報到路線',
              hiddenOn: ['desktop', 'tablet'],
            },
          ],
        },
        {
          id: 'wrap-check',
          type: 'text',
          tagName: 'h2',
          content: 'Workshop registration and travel notes',
          style: { 'font-family': 'monospace', 'font-size': '24px', 'line-height': '32px' },
        },
      ],
    },
  }
  await page.addInitScript(
    (data) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(data)),
    doc,
  )
  await page.goto('/activity/')
  await button(page, '預覽').click()
  await button(page, '比較裝置').click()
  const dialog = compare(page)
  const sync = button(dialog, '同步捲動')
  await sync.click()
  await button(dialog, '跳至章節').click()
  const chapters = page.getByRole('dialog', { name: '跳至章節' })
  const query = chapters.getByRole('searchbox')
  const filter = button(chapters, '只看單欄可見的標題')
  await expect(filter).toHaveAttribute('aria-pressed', 'false')
  await expect(chapters.getByRole('listitem')).toHaveCount(3)
  await button(chapters, '只看行數差異').press('Space')
  await expect(chapters.getByRole('listitem')).toHaveCount(1)
  const wrap = chapters.getByRole('button', { name: /Workshop registration and travel notes/ })
  await expect(wrap).toContainText('桌面 · 1024 px · 1 行')
  await expect(wrap).toContainText('手機 · 375 px · 2 行')
  await capture(page, info, 'compare-heading-wrap-desktop')
  const textDifferences = button(chapters, '只看文字差異')
  await textDifferences.press('Space')
  await expect(chapters.getByRole('listitem')).toHaveCount(1)
  const variants = chapters.getByRole('listitem').locator('.sigil-preview-section-variant')
  await expect(variants.nth(0)).toHaveText(/桌面.*週末工作坊/)
  await expect(variants.nth(1)).toHaveText(/手機.*工作坊行程/)
  await query.fill('手機 週末')
  await expect(chapters.getByRole('listitem')).toHaveCount(0)
  await query.fill('1024px 週末')
  await expect(chapters.getByRole('listitem')).toHaveCount(1)
  await capture(page, info, 'compare-heading-wording-desktop')
  await query.fill('工作坊')
  await query.press('Tab')
  await expect(filter).toBeFocused()
  await filter.press('Space')
  await expect(filter).toHaveAttribute('aria-pressed', 'true')
  await expect(chapters.getByRole('status')).toHaveText('找不到只在一欄顯示的標題。')
  await query.fill('路線')
  await expect(chapters.getByRole('button', { name: /手機報到路線.*手機/ })).toBeVisible()
  await capture(page, info, 'compare-visibility-desktop')
  await query.press('Enter')
  const open = (index: number) =>
    frame(dialog, index).evaluate(
      (el: HTMLIFrameElement) => el.contentDocument!.querySelector('details')!.open,
    )
  await expect.poll(() => open(0)).toBe(false)
  await expect.poll(() => open(1)).toBe(true)
  const missing = dialog.getByText('「手機報到路線」在桌面隱藏。', { exact: true })
  const hidingPane = missing.locator('xpath=../..')
  await expect(hidingPane.getByRole('combobox')).toHaveValue('desktop')
  const focus = button(dialog, '只顯示第一欄預覽')
  await focus.press('Enter')
  const both = button(dialog, '恢復雙欄比較')
  await expect(both).toBeFocused()
  await expect(sync).toBeHidden()
  await expect(button(dialog, '交換位置')).toBeHidden()
  await expect(button(dialog, '編輯手機樣式')).toBeHidden()
  await both.press('Shift+Tab')
  const showMobile = button(dialog, '切到手機 · 375 px')
  await expect(showMobile).toBeFocused()
  await showMobile.press('Enter')
  await expect(frame(dialog, 0)).toBeHidden()
  await expect.poll(() => open(1)).toBe(true)
  const showDesktop = button(dialog, '切到桌面 · 1024 px')
  await expect(showDesktop).toBeFocused()
  await capture(page, info, 'single-switch-desktop')
  await showDesktop.press('Space')
  await expect(frame(dialog, 1)).toBeHidden()
  await expect.poll(() => open(0)).toBe(false)
  await expect(showMobile).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(both).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(dialog, '編輯「手機報到路線」的桌面顯示')).toBeFocused()
  await page.keyboard.press('Tab')
  const preview = dialog.getByRole('region')
  await expect(preview).toBeFocused()
  await button(dialog, '跳至章節').press('Enter')
  await expect(filter).toBeHidden()
  await expect(query).toHaveValue('路線')
  await query.fill('工作坊')
  await expect(chapters.getByRole('listitem')).toHaveCount(1)
  const report = await headingReport(
    page,
    button(chapters, '下載比較結果'),
    'keyboard',
    info,
    'single',
  )
  expect(report.headers).toHaveLength(6)
  expect(report.headers[3]).toBe('第一欄 · 桌面 · 1024 px · 可見性')
  expect(report.rows).toEqual([['H1', '', '週末工作坊', '可見', '週末工作坊', '1']])
  await query.press('Escape')
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(focus).toBeFocused()
  await expect(sync).toBeEnabled()
  await expect(sync).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => open(1)).toBe(true)
  await button(dialog, '交換位置').click()
  await expect(sync).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => open(0)).toBe(true)
  await expect.poll(() => open(1)).toBe(false)
  await expect(hidingPane.getByRole('combobox')).toHaveAttribute('aria-label', '第二個預覽裝置')
  await button(dialog, '跳至章節').press('Enter')
  await expect(query).toHaveValue('工作坊')
  await expect(filter).toHaveAttribute('aria-pressed', 'true')
  await expect(chapters.getByRole('listitem')).toHaveCount(0)
  await query.press('Escape')
  await button(dialog, '編輯手機樣式').click()
  await expect(dialog).toHaveCount(0)
  await expect(canvas(page).locator('[data-sigil-selected="1"]')).toHaveText('手機報到路線')
  expect(errors).toEqual([])
})

test('裝置樣式編輯後回到原搜尋的標題，繼續查閱同一批結果', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 860 })
  const errors = await prepareDemo(page)
  const draft: SigilDoc = {
    version: 1,
    root: {
      id: 'workshop-review',
      type: 'section',
      children: [
        { id: 'title', type: 'text', tagName: 'h1', content: '工作坊總覽' },
        ...Array.from({ length: 28 }, (_, i): ComponentNode => {
          const number = String(i + 1).padStart(2, '0')
          const heading: ComponentNode = {
            id: 'scene-' + number,
            type: 'text',
            tagName: 'h2',
            content: '課程場次 ' + number,
            hiddenOn: ['desktop', 'tablet'],
          }
          return i === 1
            ? { id: 'notes-review', type: 'section', name: '=1+2', children: [heading] }
            : heading
        }),
        {
          id: 'notes',
          type: 'text',
          tagName: 'h2',
          content: '校對補充',
          hiddenOn: ['desktop', 'tablet'],
        },
        { id: 'overview', type: 'text', tagName: 'h2', content: '課程場次總表' },
      ],
    },
  }
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    draft,
  )
  await page.goto('/activity/')
  const preview = button(page, '預覽')
  const compareDevices = button(page, '比較裝置')
  await preview.press('Enter')
  await compareDevices.press('Enter')
  const comparison = compare(page)
  const openChapters = button(comparison, '跳至章節')
  const chapters = page.getByRole('dialog', { name: '跳至章節' })
  const query = chapters.getByRole('searchbox')
  const filter = button(chapters, '只看單欄可見的標題')
  const heading = (number: string) =>
    chapters.getByRole('button', { name: new RegExp('^H2 課程場次 ' + number) })
  const ready = button(comparison, '交換位置')
  await expect(ready).toBeEnabled()
  await openChapters.press('Enter')
  await query.fill('課程場次')
  await filter.press('Space')
  await expect(chapters.getByRole('listitem')).toHaveCount(24)
  const reportAction = button(chapters, '下載比較結果')
  const report = await headingReport(page, reportAction, 'keyboard', info)
  await expect(reportAction).toBeFocused()
  expect(report.headers).toEqual([
    '標題層級',
    '所在區段',
    '標題',
    '第一欄 · 桌面 · 1024 px · 可見性',
    '第一欄 · 桌面 · 1024 px · 文字',
    '第一欄 · 桌面 · 1024 px · 行數',
    '第二欄 · 手機 · 375 px · 可見性',
    '第二欄 · 手機 · 375 px · 文字',
    '第二欄 · 手機 · 375 px · 行數',
  ])
  expect(report.rows).toHaveLength(28)
  expect(report.rows[1]).toEqual([
    'H2',
    "'=1+2",
    '課程場次 02',
    '隱藏',
    '',
    '',
    '可見',
    '課程場次 02',
    '1',
  ])
  expect(report.rows.at(-1)?.[2]).toBe('課程場次 28')
  await capture(page, info, 'compare-report-keyboard')
  await button(chapters, '顯示更多標題').press('Enter')
  await heading('26').press('Enter')
  await button(comparison, '編輯手機樣式').press('Enter')
  const edited = canvas(page).locator('[data-sigil-id="scene-26"]')
  await expect(edited).toHaveAttribute('data-sigil-selected', '1')
  const padding = page.locator('.sigil-inspector input[data-style-property="padding"]')
  await padding.fill('19px')
  await padding.press('Enter')
  await expect(edited).toHaveCSS('padding-top', '19px')

  await resume(page).press('Enter')
  await expect(ready).toBeEnabled()
  await expect
    .poll(() => reading(frame(comparison, 1), '[data-sigil-id="scene-26"]'))
    .toMatchObject({ padding: '19px', width: 375 })
  await openChapters.press('Enter')
  await expect(query).toHaveValue('課程場次')
  await expect(filter).toHaveAttribute('aria-pressed', 'true')
  await expect(heading('26')).toHaveAttribute('aria-current', 'location')
  await expect(heading('26')).toBeInViewport({ ratio: 1 })
  await expect(heading('01')).toHaveCount(0)
  await expect(chapters.getByRole('listitem')).toHaveCount(4)
  await query.press('ArrowDown')
  await expect(heading('26')).toBeFocused()
  await capture(page, info, 'resumed-heading-results')
  await query.press('Escape')
  const located = comparison.getByRole('group', { name: '已定位的標題' })
  const next = button(located, '下一個符合的標題')
  const previous = button(located, '上一個符合的標題')
  await next.press('Enter')
  await expect(located).toContainText('課程場次 27')
  await expect(next).toBeFocused()
  await expect
    .poll(async () => !!(await reading(frame(comparison, 1), '[data-sigil-id="scene-27"]')).point)
    .toBe(true)
  await capture(page, info, 'step-heading-keyboard')
  await page.keyboard.press('Enter')
  await expect(located).toContainText('課程場次 28')
  await expect(next).toBeDisabled()
  await expect(located.locator('p')).toBeFocused()
  await expect(previous).toBeEnabled()
  await previous.press('Enter')
  await expect(located).toContainText('課程場次 27')

  await button(comparison, '關閉').press('Enter')
  await resume(page).press('Enter')
  await expect(ready).toBeEnabled()
  await openChapters.press('Enter')
  await expect(heading('27')).toHaveAttribute('aria-current', 'location')
  await expect(query).toHaveValue('課程場次')
  await query.press('Escape')
  await button(comparison, '關閉').press('Enter')
  await preview.press('Enter')
  await compareDevices.press('Enter')
  await expect(ready).toBeEnabled()
  await openChapters.press('Enter')
  await expect(query).toHaveValue('')
  await expect(filter).toHaveAttribute('aria-pressed', 'false')
  expect(errors).toEqual([])
})

test.describe('窄版章節可見性比較', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true })
  async function setWidth(page: Page, dialog: Locator, pane: 0 | 1, size: number) {
    const label = pane === 0 ? 'First preview size' : 'Second preview size'
    await dialog.getByRole('button', { name: new RegExp('^' + label) }).tap()
    const widthDialog = page.getByRole('dialog', { name: label, exact: true })
    const width = widthDialog.getByRole('spinbutton', { name: /^(寬度（px）|Width \(px\))$/ })
    await width.fill(String(size))
    await width.press('Enter')
    await expect(widthDialog).toBeHidden()
    await expect
      .poll(() =>
        frame(dialog, pane).evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth),
      )
      .toBe(size)
  }

  test('篩選同一裝置的兩個自訂寬度，並在寬度相同時顯示空狀態', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&compare-heading-visibility')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          { id: 'main-title', type: 'text', tagName: 'h1', content: 'Morning workshop' },
          {
            id: 'short-trip',
            type: 'text',
            tagName: 'h2',
            className: 'short-trip',
            content: 'Metro routes',
          },
          {
            id: 'long-trip',
            type: 'text',
            tagName: 'h2',
            className: 'long-trip',
            content: 'Bus routes',
          },
        ],
      })
    })
    await expect(canvas(page).getByRole('heading', { name: 'Morning workshop' })).toBeVisible()
    await button(page, 'Preview').tap()
    await button(page, 'Compare devices').tap()
    const dialog = compare(page)
    const openChapters = button(dialog, 'Jump to section')
    const chapters = page.getByRole('dialog', { name: 'Jump to section' })
    const query = chapters.getByRole('searchbox')
    const filter = button(chapters, 'Visible in one preview only')
    await expect(button(dialog, 'Swap previews')).toBeEnabled()
    await setWidth(page, dialog, 0, 320)
    await setWidth(page, dialog, 1, 420)
    await openChapters.tap()
    await expect(chapters.getByRole('listitem')).toHaveCount(3)
    await expect(filter).toBeInViewport({ ratio: 1 })
    const size = (await filter.boundingBox())!
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44)
    await filter.tap()
    await expect(filter).toHaveAttribute('aria-pressed', 'true')
    await expect(chapters.getByRole('listitem')).toHaveCount(2)
    await expect(
      chapters.getByRole('button', { name: /Metro routes.*Mobile.*320 px/ }),
    ).toBeVisible()
    await expect(chapters.getByRole('button', { name: /Bus routes.*Mobile.*420 px/ })).toBeVisible()
    await expect(chapters.getByRole('button', { name: /Morning workshop/ })).toHaveCount(0)
    await capture(page, info, 'compare-visibility-320')
    const metro = chapters.getByRole('button', { name: /^H2 Metro routes/ })
    const bus = chapters.getByRole('button', { name: /^H2 Bus routes/ })
    await metro.tap()
    const location = dialog.getByRole('group', { name: 'Located heading' })
    const previous = button(location, 'Previous matching heading')
    const next = button(location, 'Next matching heading')
    await expect(previous).toBeDisabled()
    for (const action of [previous, next]) {
      await expect(action).toBeInViewport({ ratio: 1 })
      const rect = (await action.boundingBox())!
      expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44)
    }
    await next.tap()
    await expect(location).toContainText('Bus routes')
    await expect(next).toBeDisabled()
    await expect
      .poll(async () => !!(await reading(frame(dialog, 1), '[data-sigil-id="long-trip"]')).point)
      .toBe(true)
    await capture(page, info, 'step-heading-320')
    await previous.tap()
    await expect(location).toContainText('Metro routes')
    await openChapters.tap()
    await query.fill('420 Bus')
    await expect(chapters.getByRole('listitem')).toHaveCount(1)
    await bus.tap()
    await expect(location).toContainText('Bus routes')
    await expect(previous).toBeHidden()
    await expect(next).toBeHidden()
    const back = button(location, 'Back to reading position')
    await expect(back).toBeInViewport({ ratio: 1 })
    const backSize = (await back.boundingBox())!
    expect(Math.min(backSize.width, backSize.height)).toBeGreaterThanOrEqual(44)
    await capture(page, info, 'chapter-read-back-320')
    await back.tap()
    await expect(location).toBeHidden()
    await openChapters.tap()
    await expect(query).toHaveValue('420 Bus')
    await expect(filter).toHaveAttribute('aria-pressed', 'true')
    await bus.tap()
    await dialog.getByRole('button', { name: /Edit Mobile.*420 px styles/ }).tap()
    await expect(canvas(page).locator('[data-sigil-selected="1"]')).toHaveText('Bus routes')
    await resume(page).tap()
    await expect(button(dialog, 'Swap previews')).toBeEnabled()
    await expect(back).toBeEnabled()
    await capture(page, info, 'chapter-reading-after-edit-320')
    await openChapters.tap()
    await expect(query).toHaveValue('420 Bus')
    await expect(filter).toHaveAttribute('aria-pressed', 'true')
    await expect(chapters.getByRole('button', { name: /^H2 Bus routes/ })).toHaveAttribute(
      'aria-current',
      'location',
    )
    await capture(page, info, 'resumed-heading-results-320')
    await query.fill('')
    await button(chapters, 'Close').tap()
    await back.tap()
    await expect(location).toBeHidden()

    await setWidth(page, dialog, 1, 320)
    await openChapters.tap()
    await expect(filter).toHaveAttribute('aria-pressed', 'true')
    await expect(chapters.getByRole('status')).toHaveText(
      'No matching headings are visible in just one preview.',
    )
    await filter.tap()
    await expect(chapters.getByRole('listitem')).toHaveCount(2)
    await expect(chapters.getByRole('button', { name: /Morning workshop/ })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('比較同一標題在不同實際寬度的文字，可按篩選逐項查閱並返回', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&compare-heading-visibility')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      function route(id: string, time: string): ComponentNode {
        return {
          id,
          type: 'text',
          tagName: 'h2',
          children: [
            {
              id: id + '-metro',
              type: 'text',
              tagName: 'span',
              className: 'short-trip',
              content: time + ' metro route',
            },
            {
              id: id + '-bus',
              type: 'text',
              tagName: 'span',
              className: 'long-trip',
              content: time + ' bus route',
            },
          ],
        }
      }
      engine.update(engine.getTree().id, {
        children: [
          { id: 'title', type: 'text', tagName: 'h1', content: 'Workshop routes' },
          route('morning', 'Morning'),
          {
            id: 'narrow',
            type: 'text',
            tagName: 'h2',
            className: 'short-trip',
            content: 'Small screen notice',
          },
          {
            id: 'travel-details',
            type: 'section',
            tagName: 'details',
            children: [
              {
                id: 'travel-summary',
                type: 'text',
                tagName: 'summary',
                content: 'Evening transport',
              },
              route('evening', 'Evening'),
            ],
          },
        ],
      })
    })
    await button(page, 'Preview').tap()
    await button(page, 'Compare devices').tap()
    const dialog = compare(page)
    const swap = button(dialog, 'Swap previews')
    const openChapters = button(dialog, 'Jump to section')
    await expect(swap).toBeEnabled()
    await setWidth(page, dialog, 0, 320)
    await setWidth(page, dialog, 1, 420)
    await openChapters.tap()
    const finder = page.getByRole('dialog', { name: 'Jump to section' })
    const query = finder.getByRole('searchbox')
    const visibility = button(finder, 'Visible in one preview only')
    const difference = button(finder, 'Different heading text')
    await expect(difference).toBeInViewport({ ratio: 1 })
    const hit = (await difference.boundingBox())!
    expect(Math.min(hit.width, hit.height)).toBeGreaterThanOrEqual(44)
    await visibility.tap()
    await expect(finder.getByRole('listitem')).toHaveCount(1)
    await expect(finder.getByRole('button', { name: /Small screen notice/ })).toBeVisible()
    await difference.tap()
    await expect(difference).toHaveAttribute('aria-pressed', 'true')
    await expect(visibility).toHaveAttribute('aria-pressed', 'false')
    await expect(finder.getByRole('listitem')).toHaveCount(2)
    await query.fill('420 metro')
    await expect(finder.getByRole('listitem')).toHaveCount(0)
    await query.fill('20 px bus')
    await expect(finder.getByRole('listitem')).toHaveCount(0)
    await query.fill('４２０ｐｘ evening bus')
    const item = finder.getByRole('listitem')
    await expect(item).toHaveCount(1)
    const sides = item.locator('.sigil-preview-section-variant')
    await expect(sides.nth(0)).toHaveText(/320 px.*Evening metro route/)
    await expect(sides.nth(1)).toHaveText(/420 px.*Evening bus route/)
    await capture(page, info, 'compare-heading-wording-320')
    await item.getByRole('button').tap()
    await expect(
      dialog.getByRole('region', { name: /Second preview device.*420 px/ }),
    ).toBeFocused()
    const chapter = dialog.getByRole('group', { name: 'Located heading' })
    await expect(chapter).toContainText('Evening bus route')
    await capture(page, info, 'heading-search-focused-420')
    await openChapters.tap()
    await query.fill('420 px route')
    await finder.getByRole('button', { name: /Morning metro route.*Morning bus route/ }).tap()
    await expect(
      dialog.getByRole('region', { name: /Second preview device.*420 px/ }),
    ).toBeFocused()
    await button(chapter, 'Next matching heading').tap()
    await expect(chapter).toContainText('Evening bus route')
    const openDetails = (index: number) =>
      frame(dialog, index).evaluate(
        (el: HTMLIFrameElement) => el.contentDocument!.querySelector('details')!.open,
      )
    await expect.poll(() => Promise.all([openDetails(0), openDetails(1)])).toEqual([true, true])
    await dialog.getByRole('button', { name: /Edit Mobile.*420 px styles/ }).tap()
    await expect(canvas(page).locator('[data-sigil-id="evening"]')).toHaveAttribute(
      'data-sigil-selected',
      '1',
    )
    await resume(page).tap()
    await expect(swap).toBeEnabled()
    await expect(chapter).toContainText('Evening bus route')
    await openChapters.tap()
    await expect(query).toHaveValue('420 px route')
    await expect(difference).toHaveAttribute('aria-pressed', 'true')
    await expect(finder.locator('[aria-current="location"]')).toContainText('Evening bus route')
    await button(finder, 'Close').tap()
    await setWidth(page, dialog, 1, 320)
    await openChapters.tap()
    await expect(finder.getByRole('status')).toHaveText('No matching headings have different text.')
    await difference.tap()
    await query.fill('320px workshop')
    await expect(finder.getByRole('listitem')).toHaveCount(1)
    await expect(finder.getByRole('button', { name: /Workshop routes/ })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('找出相同標題文字的換行差異，依各欄實際寬度顯示行數', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      const style = { 'font-family': 'monospace', 'font-size': '24px', 'line-height': '32px' }
      engine.update(engine.getTree().id, {
        children: [
          { id: 'overall', type: 'text', tagName: 'h1', content: 'Agenda' },
          {
            id: 'print',
            type: 'text',
            tagName: 'h2',
            style,
            children: [
              { id: 'print-name', type: 'text', tagName: 'span', content: 'Printmaking ' },
              { id: 'print-action', type: 'text', tagName: 'em', content: 'registration' },
            ],
          },
          {
            id: 'equipment',
            type: 'text',
            tagName: 'h2',
            style,
            children: [
              { id: 'tools-a', type: 'text', tagName: 'span', content: 'Tools' },
              { id: 'tools-break', type: 'text', tagName: 'br' },
              { id: 'tools-b', type: 'text', tagName: 'span', content: 'Materials' },
            ],
          },
          {
            id: 'watercolor',
            type: 'text',
            tagName: 'h2',
            content: 'Watercolor demonstration',
            style,
          },
          {
            id: 'details-wrap',
            type: 'section',
            tagName: 'details',
            children: [
              { id: 'details-label', type: 'text', tagName: 'summary', content: 'Weekend' },
              {
                id: 'booking',
                type: 'text',
                tagName: 'h2',
                content: 'Weekend class reservation',
                style,
              },
            ],
          },
        ],
      })
    })
    await button(page, 'Preview').tap()
    await button(page, 'Compare devices').tap()
    const dialog = compare(page)
    const swap = button(dialog, 'Swap previews')
    const openChapters = button(dialog, 'Jump to section')
    await expect(swap).toBeEnabled()
    await setWidth(page, dialog, 0, 320)
    await setWidth(page, dialog, 1, 420)
    await openChapters.tap()
    const finder = page.getByRole('dialog', { name: 'Jump to section' })
    const query = finder.getByRole('searchbox')
    const wrap = button(finder, 'Different line counts')
    await expect(wrap).toBeInViewport({ ratio: 1 })
    const size = (await wrap.boundingBox())!
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44)
    await wrap.tap()
    await expect(wrap).toHaveAttribute('aria-pressed', 'true')
    await expect(finder.getByRole('listitem')).toHaveCount(2)
    const print = finder.getByRole('button', { name: /Printmaking registration/ })
    await expect(print).toContainText('320 px · 2 lines')
    await expect(print).toContainText('420 px · 1 line')
    await expect(
      finder.getByRole('button', { name: /Tools Materials|Weekend class reservation/ }),
    ).toHaveCount(0)
    const reportAction = button(finder, 'Download comparison')
    await expect(reportAction).toBeInViewport({ ratio: 1 })
    expect((await reportAction.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    const report = await headingReport(page, reportAction, 'touch', info)
    expect(report.headers[5]).toBe('First preview · Mobile · 320 px · Lines')
    expect(report.headers[8]).toBe('Second preview · Mobile · 420 px · Lines')
    expect(report.rows).toEqual([
      [
        'H2',
        '',
        'Printmaking registration',
        'Visible',
        'Printmaking registration',
        '2',
        'Visible',
        'Printmaking registration',
        '1',
      ],
      [
        'H2',
        '',
        'Watercolor demonstration',
        'Visible',
        'Watercolor demonstration',
        '2',
        'Visible',
        'Watercolor demonstration',
        '1',
      ],
    ])
    await capture(page, info, 'compare-heading-wrap-320')
    await print.tap()
    const heading = dialog.getByRole('group', { name: 'Located heading' })
    await button(heading, 'Next matching heading').tap()
    await expect(heading).toContainText('Watercolor demonstration')
    await button(dialog, 'Actual size').tap()
    await openChapters.tap()
    await expect(print).toContainText('320 px · 2 lines')
    await expect(print).toContainText('420 px · 1 line')
    await expect(finder.getByRole('listitem')).toHaveCount(2)
    await button(finder, 'Close').tap()
    await dialog.getByRole('button', { name: /Edit Mobile.*420 px styles/ }).tap()
    await expect(canvas(page).locator('[data-sigil-id="watercolor"]')).toHaveAttribute(
      'data-sigil-selected',
      '1',
    )
    await resume(page).tap()
    await expect(swap).toBeEnabled()
    await openChapters.tap()
    await expect(wrap).toHaveAttribute('aria-pressed', 'true')
    await expect(finder.locator('[aria-current="location"]')).toContainText(
      'Watercolor demonstration',
    )
    await wrap.tap()
    await query.fill('Weekend class')
    await finder.getByRole('button', { name: /Weekend class reservation/ }).tap()
    await openChapters.tap()
    await wrap.tap()
    await expect(finder.getByRole('button', { name: /Weekend class reservation/ })).toContainText(
      '320 px · 2 lines',
    )
    await query.fill('')
    await button(finder, 'Close').tap()
    await setWidth(page, dialog, 1, 320)
    await openChapters.tap()
    await expect(finder.getByRole('status')).toHaveText(
      'No matching headings have different line counts.',
    )
    await expect(reportAction).toBeDisabled()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 比較尺寸組合' : '桌面比較尺寸組合', () => {
    test.use({
      viewport: touch ? { width: 320, height: 640 } : { width: 1440, height: 860 },
      hasTouch: touch,
    })

    test('分享尺寸文字可保留欄位順序與自動高度，套用前可核對', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const label = (en: string, zh: string) => (touch ? en : zh)
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: {
            async writeText(value: string) {
              if (document.documentElement.hasAttribute('data-clipboard-denied'))
                throw Error('denied')
              document.documentElement.setAttribute('data-copied-size', value)
            },
          },
        })
      })
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections&theme=dark' : '/activity/')
      await use(button(page, label('Preview', '預覽')))
      await use(button(page, label('Compare devices', '比較裝置')))
      const comparison = compare(page)
      await expect(comparison.locator('iframe')).toHaveCount(2)
      const sizes = () =>
        comparison.locator('iframe').evaluateAll((elements) =>
          elements.map((element) => {
            const win = (element as HTMLIFrameElement).contentWindow!
            return [win.innerWidth, win.innerHeight]
          }),
        )
      const before = await sizes()
      const modal = page.getByRole('dialog', {
        name: label('Comparison size pairs', '比較尺寸組合'),
        exact: true,
      })
      const open = button(comparison, label('Size pairs', '尺寸組合'))
      const disclosure = modal
        .locator('summary')
        .filter({ hasText: label('Size text', '尺寸文字') })
      const text = modal.getByRole('textbox', { name: label('Sizes as text', '尺寸文字') })
      const fill = button(modal, label('Fill size fields', '填入欄位'))
      const copy = button(modal, label('Copy text', '複製文字'))
      const apply = button(modal, label('Apply sizes', '套用尺寸'))
      const firstWidth = modal.getByRole('spinbutton', {
        name: label('First width (px)', '第一欄寬度 (px)'),
      })
      const firstHeight = modal.getByRole('spinbutton', {
        name: label('First height (px)', '第一欄高度 (px)'),
      })
      const secondHeight = modal.getByRole('spinbutton', {
        name: label('Second height (px)', '第二欄高度 (px)'),
      })

      await use(open)
      await use(disclosure)
      await expect(text).toHaveValue(`${before[0]![0]} px / ${before[1]![0]} px`)
      await text.fill('768 / 412x0')
      await use(fill)
      await expect(text).toHaveAttribute('aria-invalid', 'true')
      await expect(text).toBeFocused()
      await expect(firstWidth).toHaveValue(String(before[0]![0]))
      await text.fill('７６８px ／ 412x915')
      await use(fill)
      await expect(text).toBeHidden()
      await expect(firstWidth).toHaveValue('768')
      await expect(firstHeight).toHaveValue('')
      await expect(secondHeight).toHaveValue('915')
      await expect(apply).toBeFocused()
      expect(await sizes()).toEqual(before)
      await use(apply)
      await expect.poll(async () => (await sizes()).map(([width]) => width)).toEqual([768, 412])
      await expect.poll(async () => (await sizes())[1]?.[1]).toBe(915)

      const shared = '768 px / 412 × 915 px'
      await use(open)
      await use(disclosure)
      await expect(text).toHaveValue(shared)
      await use(copy)
      await expect(page.locator('html')).toHaveAttribute('data-copied-size', shared)
      await expect(
        modal.getByText(label('Copied both preview sizes.', '已複製兩欄尺寸。')),
      ).toBeVisible()
      if (touch && info.project.name === 'chromium') {
        expect(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        await page.screenshot({
          path: info.outputPath('share-size-pair-320.png'),
          animations: 'disabled',
        })
      }
      await page.evaluate(() => document.documentElement.setAttribute('data-clipboard-denied', ''))
      await use(copy)
      await expect(text).toBeFocused()
      await expect
        .poll(() =>
          text.evaluate((input: HTMLInputElement) => [input.selectionStart, input.selectionEnd]),
        )
        .toEqual([0, shared.length])
      await expect(
        modal.getByText(label('Copy the selected sizes manually.', '請手動複製已選取的尺寸文字。')),
      ).toBeVisible()
      expect(errors).toEqual([])
    })

    test('儲存相同寬度的不同高度，編輯後可從預設重開', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const label = (en: string, zh: string) => (touch ? en : zh)
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections' : '/activity/')
      const comparison = compare(page)
      const pairButton = button(comparison, label('Size pairs', '尺寸組合'))
      const pairs = page.getByRole('dialog', {
        name: label('Comparison size pairs', '比較尺寸組合'),
        exact: true,
      })
      const edit = page.getByRole('dialog', {
        name: label('Edit saved sizes', '修改已儲存的尺寸'),
        exact: true,
      })
      const saved = pairs.getByRole('list', { name: label('Saved size pairs', '已儲存的尺寸組合') })
      const opening = pairs.getByRole('combobox', {
        name: label('Start comparisons with', '下次開啟時使用'),
      })
      const saveCurrent = button(pairs, label('Save current pair', '儲存目前尺寸'))
      const closePairs = button(pairs, label('Close', '關閉'))
      const apply = button(pairs, label('Apply sizes', '套用尺寸'))
      const firstWidth = pairs.getByRole('spinbutton', {
        name: label('First width (px)', '第一欄寬度 (px)'),
      })
      const secondWidth = pairs.getByRole('spinbutton', {
        name: label('Second width (px)', '第二欄寬度 (px)'),
      })
      const firstHeight = pairs.getByRole('spinbutton', {
        name: label('First height (px)', '第一欄高度 (px)'),
      })
      const secondHeight = pairs.getByRole('spinbutton', {
        name: label('Second height (px)', '第二欄高度 (px)'),
      })
      const named = 'Phone QA'
      const portrait = '375 × 667 px / 375 × 812 px'
      const landscape = '375 × 667 px / 375 × 280 px'
      const revised = '375 × 667 px / 375 × 844 px'
      const authored = async (rightHeight: number) =>
        expect
          .poll(() =>
            comparison.locator('iframe').evaluateAll((elements) =>
              elements.map((element) => {
                const win = (element as HTMLIFrameElement).contentWindow!
                return [win.innerWidth, win.innerHeight]
              }),
            ),
          )
          .toEqual([
            [375, 667],
            [375, rightHeight],
          ])
      async function openComparison() {
        await use(button(page, label('Preview', '預覽')))
        await use(button(page, label('Compare devices', '比較裝置')))
        await expect(pairButton).toBeEnabled()
      }

      await openComparison()
      await use(pairButton)
      await use(saveCurrent)
      await firstWidth.fill('375')
      await secondWidth.fill('375')
      await use(button(pairs, label('Height', '高度')))
      await firstHeight.fill('667')
      await secondHeight.fill('812')
      await use(apply)
      await authored(812)
      await use(button(comparison, label('Focus first preview', '只顯示第一欄預覽')))
      const switchSize = button(comparison, label('Show 375 × 812 px', '切到375 × 812 px'))
      await expect(switchSize).toBeInViewport({ ratio: 1 })
      await use(switchSize)
      await expect(frame(comparison, 0)).toBeHidden()
      await expect(frame(comparison, 1)).toBeVisible()
      await expect(button(comparison, label('Show 375 × 667 px', '切到375 × 667 px'))).toBeFocused()
      if (touch) await capture(page, info, 'single-switch-size-320')
      await use(button(comparison, label('Show both previews', '恢復雙欄比較')))
      await authored(812)
      await use(pairButton)
      await use(saveCurrent)
      await use(button(saved, label(`Rename ${portrait}`, `命名 ${portrait}`)))
      await pairs.getByRole('textbox', { name: label('Pair name', '組合名稱') }).fill(named)
      await use(button(pairs, label('Save name', '儲存名稱')))
      await opening.selectOption(portrait)
      await use(closePairs)

      await use(pairButton)
      await secondHeight.fill('280')
      await use(apply)
      await authored(280)
      await use(pairButton)
      await use(saveCurrent)
      await expect(saved.getByRole('listitem')).toHaveCount(3)
      await expect(button(saved, label(`Apply ${landscape}`, `套用 ${landscape}`))).toHaveAttribute(
        'aria-current',
        'true',
      )
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('saved-viewport-sizes-320.png') })
      const search = pairs.getByRole('searchbox', {
        name: label('Search size pairs', '搜尋尺寸組合'),
      })
      await search.fill('375x812')
      await expect(saved.getByRole('listitem')).toHaveCount(1)
      await use(
        button(
          saved,
          label(`Edit sizes for ${named} · ${portrait}`, `修改 ${named} · ${portrait} 的尺寸`),
        ),
      )
      const editedHeight = edit.getByRole('spinbutton', {
        name: label('Second height (px)', '第二欄高度 (px)'),
      })
      await expect(editedHeight).toHaveValue('812')
      await editedHeight.fill('844')
      await use(button(edit, label('Save sizes', '儲存尺寸')))
      await expect(opening).toHaveValue(revised)
      await use(closePairs)
      await authored(280)

      await page.reload()
      await openComparison()
      await authored(844)
      await use(pairButton)
      await expect(
        button(saved, label(`Apply ${named} · ${revised}`, `套用 ${named} · ${revised}`)),
      ).toBeVisible()
      await expect(opening).toHaveValue(revised)
      await use(button(saved, label('Apply 1024 px / 375 px', '套用 1024 px / 375 px')))
      await use(pairButton)
      await expect(firstWidth).toHaveValue('1024')
      await expect(secondWidth).toHaveValue('375')
      await use(button(pairs, label('Height', '高度')))
      await expect(firstHeight).toHaveValue('')
      await expect(secondHeight).toHaveValue('')
      expect(errors).toEqual([])
    })

    test('儲存實際比較尺寸，重開可套用並移除', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const route = touch ? '/fixtures/viewport-sdk.html?sections' : '/activity/'
      await page.goto(route)
      const comparison = compare(page)
      const pairButton = button(comparison, touch ? 'Size pairs' : '尺寸組合')
      const pairs = page.getByRole('dialog', {
        name: touch ? 'Comparison size pairs' : '比較尺寸組合',
        exact: true,
      })
      const save = button(pairs, touch ? 'Save current pair' : '儲存目前尺寸')
      const apply = (left: number, right: number) =>
        button(pairs, (touch ? 'Apply ' : '套用 ') + left + ' px / ' + right + ' px')
      const remove = (left: number, right: number) =>
        button(pairs, (touch ? 'Remove ' : '移除 ') + left + ' px / ' + right + ' px')
      async function openCompare() {
        await use(button(page, touch ? 'Preview' : '預覽'))
        await use(button(page, touch ? 'Compare devices' : '比較裝置'))
        await expect(pairButton).toBeEnabled()
      }
      async function widths(left: number, right: number) {
        await expect
          .poll(() =>
            Promise.all(
              ([0, 1] as const).map((side) =>
                frame(comparison, side).evaluate(
                  (el: HTMLIFrameElement) => el.contentWindow!.innerWidth,
                ),
              ),
            ),
          )
          .toEqual([left, right])
      }
      async function setWidth(index: 0 | 1, size: number) {
        const label = touch
          ? (index === 0 ? 'First' : 'Second') + ' preview size'
          : (index === 0 ? '第一欄' : '第二欄') + '預覽尺寸'
        await use(comparison.getByRole('button', { name: new RegExp('^' + label) }))
        const modal = page.getByRole('dialog', { name: label, exact: true })
        const input = modal.getByRole('spinbutton', { name: /^(寬度（px）|Width \(px\))$/ })
        await input.fill(String(size))
        await input.press('Enter')
        await expect(modal).toBeHidden()
      }

      await openCompare()
      const [left, right] = touch ? [481, 600] : [1280, 412]
      await setWidth(0, left)
      await setWidth(1, right)
      await widths(left, right)
      await use(pairButton)
      await expect(save).toBeFocused()
      await use(save)
      await expect(apply(left, right)).toHaveAttribute('aria-current', 'true')
      await expect(pairs.getByRole('status')).toHaveText(
        touch ? 'Size pair saved.' : '已儲存尺寸組合。',
      )
      await capture(page, info, touch ? 'size-pairs-320' : 'size-pairs-desktop')
      await use(button(pairs, touch ? 'Close' : '關閉'))
      await expect(pairButton).toBeFocused()
      await use(button(comparison, touch ? 'Swap previews' : '交換位置'))
      await widths(right, left)
      await use(pairButton)
      await use(save)
      const saved = pairs.getByRole('list', {
        name: touch ? 'Saved size pairs' : '已儲存的尺寸組合',
      })
      await expect(saved.getByRole('listitem')).toHaveCount(2)
      await use(button(pairs, touch ? 'Close' : '關閉'))

      await page.reload()
      await openCompare()
      await widths(1024, 375)
      const sync = button(comparison, touch ? 'Sync scrolling' : '同步捲動')
      await use(sync)
      await use(pairButton)
      await expect(apply(left, right)).toBeVisible()
      await expect(apply(right, left)).toBeVisible()
      const target = apply(left, right)
      if (touch) {
        await expect(target).toBeInViewport({ ratio: 1 })
        expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
      await use(target)
      await expect(pairs).toBeHidden()
      await widths(left, right)
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      await expect(pairButton).toBeFocused()
      await use(pairButton)
      await use(remove(right, left))
      await expect(apply(right, left)).toHaveCount(0)
      await expect(apply(left, right)).toBeFocused()
      await apply(left, right).press('Escape')
      await expect(pairButton).toBeFocused()
      await expect(comparison).toBeVisible()
      await page.reload()
      await openCompare()
      await use(pairButton)
      await expect(apply(left, right)).toBeVisible()
      await expect(apply(right, left)).toHaveCount(0)
      if (touch) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
      expect(errors).toEqual([])
    })

    test('命名比較尺寸組合後，可搜尋名稱或數值並保持兩欄順序', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections' : '/activity/')
      const comparison = compare(page)
      const pairButton = button(comparison, touch ? 'Size pairs' : '尺寸組合')
      const pairs = page.getByRole('dialog', {
        name: touch ? 'Comparison size pairs' : '比較尺寸組合',
        exact: true,
      })
      const save = button(pairs, touch ? 'Save current pair' : '儲存目前尺寸')
      const close = button(pairs, touch ? 'Close' : '關閉')
      const swap = button(comparison, touch ? 'Swap previews' : '交換位置')
      const query = pairs.getByRole('searchbox', {
        name: touch ? 'Search size pairs' : '搜尋尺寸組合',
      })
      const name = pairs.getByRole('textbox', { name: touch ? 'Pair name' : '組合名稱' })
      const saveName = button(pairs, touch ? 'Save name' : '儲存名稱')
      const base = '1024 px / 375 px'
      const reversed = '375 px / 1024 px'
      const label = 'Launch QA'
      const named = `${label} · ${reversed}`
      const apply = (description: string) =>
        button(pairs, (touch ? 'Apply ' : '套用 ') + description)
      const rename = (description: string) =>
        button(pairs, (touch ? 'Rename ' : '命名 ') + description)

      async function openComparison() {
        await use(button(page, touch ? 'Preview' : '預覽'))
        await use(button(page, touch ? 'Compare devices' : '比較裝置'))
        await expect(pairButton).toBeEnabled()
      }

      await openComparison()
      await use(pairButton)
      await use(save)
      await use(close)
      await use(swap)
      await expect(pairButton).toBeEnabled()
      await use(pairButton)
      await use(save)
      await use(rename(reversed))
      await expect(name).toBeFocused()
      await name.fill(label)
      await use(saveName)
      await expect(rename(named)).toBeFocused()
      await expect(apply(named)).toHaveAttribute('aria-current', 'true')
      await use(rename(named))
      await name.fill('Draft label')
      await name.press('Escape')
      await expect(rename(named)).toBeFocused()
      await expect(apply(named)).toBeVisible()
      await close.press('Escape')
      await expect(pairButton).toBeFocused()

      await page.reload()
      await openComparison()
      const sync = button(comparison, touch ? 'Sync scrolling' : '同步捲動')
      await use(sync)
      await use(pairButton)
      await query.fill('1024x375')
      await expect(apply(base)).toBeVisible()
      await expect(apply(named)).toBeHidden()
      await query.fill('nothing here')
      await expect(pairs.getByRole('status')).toHaveText(
        touch ? 'No matching size pairs.' : '找不到符合的尺寸組合。',
      )
      await query.fill('ＬＡＵＮＣＨ  ｑａ')
      await expect(apply(base)).toBeHidden()
      await expect(apply(named)).toBeVisible()
      expect(await pairs.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      if (touch && info.project.name === 'chromium') {
        await query.fill(label)
        await page.screenshot({
          path: info.outputPath('named-size-pairs-320.png'),
          animations: 'disabled',
        })
      }
      await query.press('ArrowDown')
      await expect(apply(named)).toBeFocused()
      if (touch) await apply(named).tap()
      else await query.press('Enter')
      await expect(pairs).toBeHidden()
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      await expect
        .poll(() =>
          comparison
            .locator('iframe')
            .evaluateAll((frames) =>
              frames.map((el) => (el as HTMLIFrameElement).contentWindow!.innerWidth),
            ),
        )
        .toEqual([375, 1024])
      await expect(pairButton).toBeFocused()

      await use(pairButton)
      await use(rename(named))
      await name.fill('')
      await use(saveName)
      await expect(apply(reversed)).toBeVisible()
      await expect(apply(reversed)).toHaveAttribute('aria-current', 'true')
      expect(errors).toEqual([])
    })

    test('直接套用斷點兩側的尺寸，修改已儲存的組合時先填入草稿', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections' : '/activity/')
      const comparison = compare(page)
      const pairButton = button(comparison, touch ? 'Size pairs' : '尺寸組合')
      const pairs = page.getByRole('dialog', {
        name: touch ? 'Comparison size pairs' : '比較尺寸組合',
        exact: true,
      })
      const edit = page.getByRole('dialog', {
        name: touch ? 'Edit saved sizes' : '修改已儲存的尺寸',
        exact: true,
      })
      const label = touch ? 'Breakpoint edges' : '斷點兩側'
      const edges = (scope: Locator) => scope.getByRole('group', { name: label, exact: true })
      const mobile = touch ? 'Mobile and tablet' : '手機與平板'
      const tablet = touch ? 'Tablet and desktop' : '平板與桌面'
      const apply = (scope: Locator, name: string, sizes: string) =>
        button(edges(scope), `${touch ? 'Apply' : '套用'} ${name} · ${sizes}`)
      const sync = button(comparison, touch ? 'Sync scrolling' : '同步捲動')
      async function sizes(left: number, right: number) {
        await expect
          .poll(() =>
            comparison
              .locator('iframe')
              .evaluateAll((frames) =>
                frames.map((el) => (el as HTMLIFrameElement).contentWindow!.innerWidth),
              ),
          )
          .toEqual([left, right])
      }

      await use(button(page, touch ? 'Preview' : '預覽'))
      await use(button(page, touch ? 'Compare devices' : '比較裝置'))
      await sizes(1024, 375)
      await use(sync)
      await use(pairButton)
      await use(button(pairs, touch ? 'Save current pair' : '儲存目前尺寸'))
      const toggle = button(pairs, label)
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await use(toggle)
      const mobileOption = apply(pairs, mobile, '480 px / 481 px')
      const tabletOption = apply(pairs, tablet, '768 px / 769 px')
      await mobileOption.press('Escape')
      await expect(toggle).toBeFocused()
      await expect(edges(pairs)).toBeHidden()
      await use(toggle)
      if (touch) {
        for (const option of [mobileOption, tabletOption]) {
          await expect(option).toBeInViewport({ ratio: 1 })
          expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        }
        expect(await pairs.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      }
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath(`compare-breakpoint-edges-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })
      await use(mobileOption)
      await sizes(480, 481)
      await expect(frame(comparison, 0)).toHaveAttribute(
        'title',
        touch ? /Mobile · 480 px/ : /手機 · 480 px/,
      )
      await expect(frame(comparison, 1)).toHaveAttribute(
        'title',
        touch ? /Tablet · 481 px/ : /平板 · 481 px/,
      )
      await expect(pairButton).toBeFocused()
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      await use(pairButton)
      await use(toggle)
      await expect(mobileOption).toHaveAttribute('aria-current', 'true')
      await use(tabletOption)
      await sizes(768, 769)
      await expect(frame(comparison, 0)).toHaveAttribute(
        'title',
        touch ? /Tablet · 768 px/ : /平板 · 768 px/,
      )
      await expect(frame(comparison, 1)).toHaveAttribute(
        'title',
        touch ? /Desktop · 769 px/ : /桌面 · 769 px/,
      )

      await use(pairButton)
      const editSizes = button(
        pairs,
        touch ? 'Edit sizes for 1024 px / 375 px' : '修改 1024 px / 375 px 的尺寸',
      )
      await use(editSizes)
      await use(button(edit, label))
      await use(button(edges(edit), `${touch ? 'Fill in' : '填入'} ${mobile} · 480 px / 481 px`))
      await expect(
        edit.getByRole('spinbutton', {
          name: touch ? 'First width (px)' : '第一欄寬度 (px)',
          exact: true,
        }),
      ).toHaveValue('480')
      await expect(
        edit.getByRole('spinbutton', {
          name: touch ? 'Second width (px)' : '第二欄寬度 (px)',
          exact: true,
        }),
      ).toHaveValue('481')
      await expect(button(edit, touch ? 'Save sizes' : '儲存尺寸')).toBeFocused()
      await use(button(edit, touch ? 'Cancel' : '取消'))
      await expect(editSizes).toBeFocused()
      await use(button(pairs, touch ? 'Close' : '關閉'))
      await sizes(768, 769)
      expect(errors).toEqual([])
    })

    test('從最近使用的比較尺寸返回未儲存的兩欄並保留同步捲動', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections' : '/activity/')
      const comparison = compare(page)
      const launch = button(page, touch ? 'Compare devices' : '比較裝置')
      const pairButton = button(comparison, touch ? 'Size pairs' : '尺寸組合')
      const pairs = page.getByRole('dialog', {
        name: touch ? 'Comparison size pairs' : '比較尺寸組合',
        exact: true,
      })
      const recent = pairs.getByRole('region', {
        name: touch ? 'Recently used size pairs' : '最近使用的比較尺寸',
      })
      const sync = button(comparison, touch ? 'Sync scrolling' : '同步捲動')
      const save = button(pairs, touch ? 'Save current pair' : '儲存目前尺寸')
      const apply = (scope: Locator, left: number, right: number) =>
        button(scope, `${touch ? 'Apply' : '套用'} ${left} px / ${right} px`)
      async function sizes(left: number, right: number) {
        await expect
          .poll(() =>
            comparison
              .locator('iframe')
              .evaluateAll((frames) =>
                frames.map((el) => (el as HTMLIFrameElement).contentWindow!.innerWidth),
              ),
          )
          .toEqual([left, right])
      }
      async function setWidths(left: number, right: number) {
        await pairs
          .getByRole('spinbutton', {
            name: touch ? 'First width (px)' : '第一欄寬度 (px)',
            exact: true,
          })
          .fill(String(left))
        await pairs
          .getByRole('spinbutton', {
            name: touch ? 'Second width (px)' : '第二欄寬度 (px)',
            exact: true,
          })
          .fill(String(right))
        await use(button(pairs, touch ? 'Apply sizes' : '套用尺寸'))
        await sizes(left, right)
        await use(pairButton)
      }

      await use(button(page, touch ? 'Preview' : '預覽'))
      await use(launch)
      await sizes(1024, 375)
      await use(sync)
      await use(pairButton)
      await use(save)
      await setWidths(480, 481)
      await setWidths(390, 768)
      await expect(recent.getByRole('button')).toHaveCount(1)
      const query = pairs.getByRole('searchbox')
      await query.fill('480x481')
      const previous = apply(recent, 480, 481)
      await expect(previous).toBeVisible()
      if (touch) {
        await expect(previous).toBeInViewport({ ratio: 1 })
        expect((await previous.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(`recent-compare-sizes-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })
      }
      if (touch) await previous.tap()
      else {
        await query.press('ArrowDown')
        await expect(previous).toBeFocused()
        await query.press('Enter')
      }
      await sizes(480, 481)
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      await expect(pairButton).toBeFocused()
      await use(pairButton)
      await use(save)
      await use(apply(recent, 390, 768))
      await use(button(comparison, touch ? 'Swap previews' : '交換位置'))
      await sizes(768, 390)
      await use(button(comparison, touch ? 'Close' : '關閉'))
      await use(launch)
      await sizes(1024, 375)
      await expect(pairButton).toBeEnabled()
      await use(pairButton)
      await expect(recent.getByRole('button')).toHaveCount(2)
      await expect(recent.getByRole('button').first()).toHaveAccessibleName(/768 px \/ 390 px/)
      await expect(apply(recent, 390, 768)).toBeVisible()
      await expect(apply(recent, 480, 481)).toBeHidden()

      await page.reload()
      await use(button(page, touch ? 'Preview' : '預覽'))
      await use(launch)
      await expect(pairButton).toBeEnabled()
      await use(pairButton)
      await expect(pairs).toBeVisible()
      await expect(recent).toBeHidden()
      await expect(apply(pairs, 480, 481)).toBeVisible()
      expect(errors).toEqual([])
    })

    test('直接修改已儲存的比較尺寸，保留名稱和開啟預設', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections' : '/activity/')
      const comparison = compare(page)
      const pairButton = button(comparison, touch ? 'Size pairs' : '尺寸組合')
      const pairs = page.getByRole('dialog', {
        name: touch ? 'Comparison size pairs' : '比較尺寸組合',
        exact: true,
      })
      const edit = page.getByRole('dialog', {
        name: touch ? 'Edit saved sizes' : '修改已儲存的尺寸',
        exact: true,
      })
      const base = '1024 px / 375 px'
      const updated = '1024 px / 390 px'
      const label = 'Market launch'
      const named = `${label} · ${base}`
      const save = button(pairs, touch ? 'Save current pair' : '儲存目前尺寸')
      const close = button(pairs, touch ? 'Close' : '關閉')
      const opening = pairs.getByRole('combobox', {
        name: touch ? 'Start comparisons with' : '下次開啟時使用',
      })
      const editSizes = (description: string) =>
        button(pairs, touch ? `Edit sizes for ${description}` : `修改 ${description} 的尺寸`)
      async function openComparison() {
        await use(button(page, touch ? 'Preview' : '預覽'))
        await use(button(page, touch ? 'Compare devices' : '比較裝置'))
        await expect(pairButton).toBeEnabled()
      }
      async function expectWidths(left: number, right: number) {
        await expect
          .poll(() =>
            comparison
              .locator('iframe')
              .evaluateAll((frames) =>
                frames.map((el) => (el as HTMLIFrameElement).contentWindow!.innerWidth),
              ),
          )
          .toEqual([left, right])
      }

      await openComparison()
      await use(pairButton)
      await use(save)
      await use(button(pairs, (touch ? 'Rename ' : '命名 ') + base))
      await pairs.getByRole('textbox', { name: touch ? 'Pair name' : '組合名稱' }).fill(label)
      await use(button(pairs, touch ? 'Save name' : '儲存名稱'))
      await opening.selectOption(base)
      await use(close)
      await use(button(comparison, touch ? 'Swap previews' : '交換位置'))
      await expectWidths(375, 1024)
      await use(pairButton)
      await use(save)

      const draft = pairs.getByRole('spinbutton', {
        name: touch ? 'First width (px)' : '第一欄寬度 (px)',
      })
      await draft.fill('480')
      await use(editSizes(named))
      const first = edit.getByRole('spinbutton', {
        name: touch ? 'First width (px)' : '第一欄寬度 (px)',
        exact: true,
      })
      const second = edit.getByRole('spinbutton', {
        name: touch ? 'Second width (px)' : '第二欄寬度 (px)',
        exact: true,
      })
      const saveSizes = button(edit, touch ? 'Save sizes' : '儲存尺寸')
      await expect(first).toBeFocused()
      if (touch) {
        await expect(saveSizes).toBeInViewport({ ratio: 1 })
        expect((await saveSizes.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        expect(await edit.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      }
      await first.fill('0')
      await use(saveSizes)
      await expect(first).toHaveAttribute('aria-invalid', 'true')
      await first.press('Escape')
      await expect(draft).toHaveValue('480')
      await expect(editSizes(named)).toBeFocused()

      await use(editSizes(named))
      await first.fill('375')
      await second.fill('1024')
      await use(saveSizes)
      await expect(edit.getByRole('alert')).toHaveText(
        touch ? 'A pair with these sizes already exists.' : '已有相同的尺寸組合。',
      )
      await first.fill('1024')
      await second.fill('390')
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(`edit-saved-size-pair-${touch ? '320' : 'desktop'}.png`),
          animations: 'disabled',
        })
      }
      await use(saveSizes)
      await expect(opening).toHaveValue(updated)
      await expect(editSizes(`${label} · ${updated}`)).toBeFocused()
      await expect(editSizes(named)).toHaveCount(0)
      await use(close)
      await expectWidths(375, 1024)

      await page.reload()
      await openComparison()
      await expectWidths(1024, 390)
      await use(pairButton)
      await pairs.getByRole('searchbox').fill('390px')
      await expect(
        button(pairs, (touch ? 'Apply ' : '套用 ') + `${label} · ${updated}`),
      ).toBeVisible()
      expect(errors).toEqual([])
    })

    test('新比較使用預設尺寸組合，返回編輯後沿用檢查中的寬度', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections' : '/activity/')
      const comparison = compare(page)
      const pairButton = button(comparison, touch ? 'Size pairs' : '尺寸組合')
      const pairs = page.getByRole('dialog', {
        name: touch ? 'Comparison size pairs' : '比較尺寸組合',
        exact: true,
      })
      const closePairs = button(pairs, touch ? 'Close' : '關閉')
      const closeComparison = button(comparison, touch ? 'Close' : '關閉')
      const launch = button(page, touch ? 'Compare devices' : '比較裝置')
      const opening = pairs.getByRole('combobox', {
        name: touch ? 'Start comparisons with' : '下次開啟時使用',
      })
      const preferred = '420 px / 650 px'

      async function openComparison() {
        await use(button(page, touch ? 'Preview' : '預覽'))
        await use(launch)
        await expect(pairButton).toBeEnabled()
      }
      async function widths(first: number, second: number) {
        await expect
          .poll(() =>
            comparison
              .locator('iframe')
              .evaluateAll((elements) =>
                elements.map((el) => (el as HTMLIFrameElement).contentWindow!.innerWidth),
              ),
          )
          .toEqual([first, second])
      }
      async function setWidth(index: 0 | 1, width: number) {
        const label = touch
          ? (index === 0 ? 'First' : 'Second') + ' preview size'
          : (index === 0 ? '第一欄' : '第二欄') + '預覽尺寸'
        await use(comparison.getByRole('button', { name: new RegExp('^' + label) }))
        const field = page
          .getByRole('dialog', { name: label, exact: true })
          .getByRole('spinbutton', { name: /^(寬度（px）|Width \(px\))$/ })
        await field.fill(String(width))
        await field.press('Enter')
      }

      await openComparison()
      await setWidth(0, 420)
      await setWidth(1, 650)
      await widths(420, 650)
      await use(pairButton)
      await use(button(pairs, touch ? 'Save current pair' : '儲存目前尺寸'))
      await use(closePairs)
      await use(button(comparison, touch ? 'Swap previews' : '交換位置'))
      await widths(650, 420)
      await use(pairButton)
      await expect(opening).toHaveValue('')
      await opening.focus()
      await opening.selectOption(preferred)
      await expect(pairs.getByRole('status')).toContainText(
        touch ? 'Starting sizes updated' : '已更新下次開啟比較時的尺寸',
      )
      await expect(opening).toBeFocused()
      await opening.selectOption('')
      await expect(opening).toHaveValue('')
      await opening.selectOption(preferred)
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('default-size-pair-320.png'),
          animations: 'disabled',
        })
      await use(closePairs)
      await widths(650, 420)
      await use(closeComparison)
      await use(launch)
      await widths(420, 650)
      await expect(pairButton).toBeEnabled()

      await setWidth(0, 600)
      await widths(600, 650)
      await use(button(comparison, touch ? 'Select component to edit' : '選取元件來編輯'))
      await pick(page, frame(comparison, 0), 'h1', touch)
      await use(resume(page))
      await widths(600, 650)

      await page.reload()
      await openComparison()
      await widths(420, 650)
      await use(pairButton)
      await expect(opening).toHaveValue(preferred)
      await use(button(pairs, (touch ? 'Remove ' : '移除 ') + preferred))
      await expect(opening).toBeHidden()
      await use(closePairs)
      await widths(420, 650)
      await use(closeComparison)
      await use(launch)
      await widths(1024, 375)
      expect(errors).toEqual([])
    })
  })
}
