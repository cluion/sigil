import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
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
  await dialog.getByRole('combobox').last().selectOption('tablet')
  await dialog.getByRole('combobox').first().selectOption('mobile')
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
  await expect(dialog.getByRole('combobox').first()).toHaveValue('mobile')
  await expect(dialog.getByRole('combobox').last()).toHaveValue('tablet')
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

test('英文 SDK 保留兩欄的瀏覽位置和原尺寸橫移，按 Esc 回到編輯', async ({ page }, info) => {
  await page.setViewportSize({ width: 1040, height: 720 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?named-link=1')
  await button(page, 'Preview').press('Enter')
  await button(page, 'Compare devices').press('Enter')
  const dialog = compare(page),
    first = frame(dialog, 0),
    second = frame(dialog, 1)
  await dialog.getByRole('combobox').last().selectOption('tablet')
  await dialog.getByRole('combobox').first().selectOption('tablet')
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
  await expect(dialog.getByRole('combobox').first()).toHaveValue('desktop')
  await expect(dialog.getByRole('combobox').last()).toHaveValue('mobile')
  await expect(button(dialog, 'Fit to panel')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Compare devices')).toBeFocused()
  await expect(button(page, 'Back to editing')).toBeVisible()
  expect(errors).toEqual([])
})

test.describe('320 px 手機', () => {
  test.use({ viewport: { width: 320, height: 812 }, hasTouch: true })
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
    await dialog.getByRole('combobox').first().selectOption('tablet')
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
  await dialog.getByRole('combobox').first().selectOption('tablet')
  await button(dialog, '原尺寸').click()
  await button(dialog, '關閉').click()
  await resume(page).press('Enter')
  await expect(dialog.getByRole('combobox').first()).toHaveValue('tablet')
  await expect(button(dialog, '原尺寸')).toHaveAttribute('aria-pressed', 'true')
  await button(dialog, '選取元件來編輯').click()
  await pick(page, frame(dialog, 0), 'h1')
  await expect(button(page, '平板')).toHaveAttribute('aria-pressed', 'true')
  await expect(resume(page)).toBeVisible()
  await load('春季課程')
  await expect(resume(page)).toHaveCount(0)
  await button(page, '預覽').click()
  await button(page, '比較裝置').click()
  await expect(dialog.getByRole('combobox').first()).toHaveValue('desktop')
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
  const missing = dialog.getByText('目前的裝置無法顯示此章節。', { exact: true })
  await expect(missing.locator('..').getByRole('combobox')).toHaveValue('desktop')
  const focus = button(dialog, '只顯示第一欄預覽')
  await focus.press('Enter')
  const both = button(dialog, '恢復雙欄比較')
  await expect(both).toBeFocused()
  await expect(sync).toBeHidden()
  await expect(button(dialog, '交換位置')).toBeHidden()
  await expect(button(dialog, '編輯手機樣式')).toBeHidden()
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
  await expect(missing.locator('..').getByRole('combobox')).toHaveAttribute(
    'aria-label',
    '第二個預覽裝置',
  )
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
    const label = pane === 0 ? 'First preview width' : 'Second preview width'
    await dialog.getByRole('button', { name: new RegExp('^' + label) }).tap()
    const widthDialog = page.getByRole('dialog', { name: label, exact: true })
    const width = widthDialog.getByRole('spinbutton')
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
          ? (index === 0 ? 'First' : 'Second') + ' preview width'
          : (index === 0 ? '第一欄' : '第二欄') + '預覽寬度'
        await use(comparison.getByRole('button', { name: new RegExp('^' + label) }))
        const modal = page.getByRole('dialog', { name: label, exact: true })
        const input = modal.getByRole('spinbutton')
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
      await expect(pairs.getByRole('listitem')).toHaveCount(2)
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
  })
}
