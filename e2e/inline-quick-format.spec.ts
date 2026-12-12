import { expect, test, type Locator } from '@playwright/test'
import { prepareDemo } from './demo-fixture'
import { button, openListStudio, selectText, startEditing } from './inline-list-fixture'

async function selectionText(element: Locator) {
  return element.evaluate((el) => el.ownerDocument.getSelection()?.toString())
}

async function expectAnchored(bar: Locator, frame: Locator) {
  await expect(bar).toBeInViewport({ ratio: 0.99 })
  const rect = await frame.evaluate((frame: HTMLIFrameElement) => {
    const box = frame.getBoundingClientRect()
    const selected = frame.contentDocument!.getSelection()!.getRangeAt(0).getBoundingClientRect()
    const scale = box.width / frame.offsetWidth
    return {
      top: box.top + selected.top * scale,
      bottom: box.top + selected.bottom * scale,
      left: box.left + selected.left * scale,
      right: box.left + selected.right * scale,
    }
  })
  const box = (await bar.boundingBox())!
  const gap = Math.max(rect.top - box.y - box.height, box.y - rect.bottom)
  expect(gap).toBeGreaterThanOrEqual(5)
  expect(gap).toBeLessThan(16)
  expect(box.x + box.width).toBeGreaterThan(rect.left)
  expect(box.x).toBeLessThan(rect.right)
}

for (const touch of [false, true]) {
  test.describe(touch ? '320px touch quick formats' : 'Studio quick formats', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 568 : 900 },
      hasTouch: touch,
    })
    test('fine tunes both edges by grapheme and links only the adjusted words', async ({
      page,
    }, info) => {
      const { rows, errors } = await openListStudio(page, ['甲說明乙', '其他場次'])
      const row = rows.first()
      const use = (control: Locator) => (touch ? control.tap() : control.click())
      const bar = page.getByRole('toolbar', { name: '反白快捷格式' })
      const emoji = '👩🏽‍🎨'
      const accent = 'e\u0301'
      await startEditing(page, row, touch)
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.insertText('甲' + emoji + '畫' + accent + '乙')
      await selectText(page, 2, 3)
      await expect.poll(() => selectionText(row)).toBe('畫')
      await use(button(page, '更多格式'))
      const earlier = button(page, '開頭多選一字')
      const later = button(page, '結尾多選一字')
      const shrink = button(page, '開頭少選一字')
      await expect(shrink).toHaveAttribute('aria-disabled', 'true')
      await use(earlier)
      await expect.poll(() => selectionText(row)).toBe(emoji + '畫')
      await use(later)
      await expect.poll(() => selectionText(row)).toBe(emoji + '畫' + accent)
      await expectAnchored(bar, page.locator('iframe[title="編輯畫布"]'))
      if (info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('adjust-edges.png'), animations: 'disabled' })
      await use(shrink)
      await expect.poll(() => selectionText(row)).toBe('畫' + accent)
      await use(button(page, '結尾少選一字'))
      await expect.poll(() => selectionText(row)).toBe('畫')
      await use(later)
      await use(button(page, '常用格式'))
      await use(button(page, '快捷格式 · 加入連結'))
      const link = page.getByRole('dialog', { name: '加入連結' })
      await link
        .getByRole('textbox', { name: '連結網址', exact: true })
        .fill('https://example.org/art')
      await use(link.getByRole('button', { name: '套用', exact: true }))
      await expect(row.locator('a')).toHaveText('畫' + accent)
      await expect(row).toHaveText('甲' + emoji + '畫' + accent + '乙')
      expect(errors).toEqual([])
    })
    test('formats a selection in place, keeps the draft on link cancel and clears only its marks', async ({
      page,
    }, info) => {
      const { rows, errors } = await openListStudio(page, [
        '請先核對時間',
        '現場領取工具',
        '展示作品',
      ])
      const row = rows.first()
      const frame = page.locator('iframe[title="編輯畫布"]')
      const bar = page.getByRole('toolbar', { name: '反白快捷格式', exact: true })
      const quick = (name: string) =>
        bar.getByRole('button', { name: '快捷格式 · ' + name, exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.click())
      await startEditing(page, row, touch)
      await selectText(page, 2, 4)
      await expectAnchored(bar, frame)
      if (touch) {
        const minimum = await bar
          .getByRole('button')
          .evaluateAll((buttons) =>
            Math.min(...buttons.map((button) => Math.min(button.clientWidth, button.clientHeight))),
          )
        expect(minimum).toBeGreaterThanOrEqual(44)
        expect((await bar.boundingBox())!.height).toBeLessThanOrEqual(54)
        await expect(button(page, '文字格式')).toHaveAttribute('aria-expanded', 'false')
      }
      await use(quick('加入連結'))
      const link = page.getByRole('dialog', { name: '加入連結' })
      await expect(link).toBeVisible()
      await expect(bar).toBeHidden()
      await use(link.getByRole('button', { name: '取消', exact: true }))
      await expect.poll(() => selectionText(row)).toBe('核對')
      await use(quick('粗體'))
      await expect(row.locator('strong')).toHaveText('核對')
      await expect(quick('粗體')).toHaveAttribute('aria-pressed', 'true')
      await use(quick('標示重點'))
      await expect(row.locator('mark')).toHaveText('核對')
      await expect(quick('標示重點')).toHaveAttribute('aria-pressed', 'true')
      await expect.poll(() => selectionText(row)).toBe('核對')
      await expectAnchored(bar, frame)
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('quick-formats.png'),
          animations: 'disabled',
        })
      await use(button(page, '更多格式'))
      await use(quick('清除格式'))
      await expect(row.locator('strong,mark')).toHaveCount(0)
      await expect.poll(() => selectionText(row)).toBe('核對')
      await page.keyboard.press('ControlOrMeta+z')
      await expect(row.locator('mark')).toHaveText('核對')
      await expect(row.locator('strong')).toHaveText('核對')
      await page.keyboard.press('ArrowRight')
      await expect(bar).toBeHidden()
      await use(button(page, '完成編輯'))
      await expect(page.locator('.sigil-inline-quick')).toHaveCount(0)
      await expect(row).toHaveText('請先核對時間')
      expect(errors).toEqual([])
    })
  })
}

test('a constrained canvas wraps touch buttons and restores edge controls on resize', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 })
  const { rows, errors } = await openListStudio(page, ['現場領取工具'])
  const row = rows.first()
  const frame = page.locator('iframe[title="編輯畫布"]')
  const bar = page.getByRole('toolbar', { name: '反白快捷格式' })
  await startEditing(page, row)
  await selectText(page, 2, 4)
  await button(page, '更多格式').click()
  const extend = button(page, '開頭多選一字')
  await expect(extend).toBeVisible()
  await page.setViewportSize({ width: 260, height: 680 })
  await expect(extend).toBeHidden()
  await expectAnchored(bar, frame)
  const boxes = await bar
    .getByRole('button')
    .evaluateAll((buttons) => buttons.map((el) => el.getBoundingClientRect().toJSON() as DOMRect))
  expect(boxes).toHaveLength(6)
  expect(new Set(boxes.map((box) => box.top)).size).toBe(2)
  expect(boxes.every((box) => box.width >= 44 && box.height >= 44)).toBe(true)
  await page.setViewportSize({ width: 320, height: 680 })
  await expect(extend).toBeVisible()
  await expectAnchored(bar, frame)
  await extend.click()
  await expect.poll(() => selectionText(row)).toBe('場領取')
  expect(errors).toEqual([])
})

test('keyboard navigation and dismissal keep the reverse selection on a scaled SDK canvas', async ({
  page,
}, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html')
  const frame = page.locator('iframe[title="Canvas"]')
  const title = frame.contentFrame().locator('h1[data-sigil-id="heading"]')
  const bar = page.getByRole('toolbar', { name: 'Quick formatting', exact: true })
  await page
    .getByRole('combobox', { name: 'Editing zoom', exact: true })
    .selectOption({ label: '125%' })
  await startEditing(page, title)
  await selectText(page, 15)
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowLeft')
  await expectAnchored(bar, frame)
  const bold = bar.getByRole('button', { name: 'Quick format · Bold' })
  const italics = bar.getByRole('button', { name: 'Quick format · Italic' })
  await page.keyboard.press('Alt+F10')
  await expect(bold).toBeFocused()
  await page.keyboard.press('End')
  await expect(button(page, 'More formats')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Common formats')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(bar).toBeHidden()
  await expect(title).toBeFocused()
  await expect.poll(() => selectionText(title)).toBe('agenda')
  expect(
    await title.evaluate((el) => {
      const s = el.ownerDocument.getSelection()!
      return s.anchorOffset > s.focusOffset
    }),
  ).toBe(true)
  await page.keyboard.press('Alt+F10')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  await expect(italics).toBeFocused()
  await page.keyboard.press('Space')
  await expect(title.locator('em')).toHaveText('agenda')
  await expect(italics).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => selectionText(title)).toBe('agenda')
  if (info.project.name === 'chromium')
    await page.screenshot({
      path: info.outputPath('scaled-quick-formats.png'),
      animations: 'disabled',
    })
  await page.keyboard.press('Alt+F10')
  await page.keyboard.press('Tab')
  await expect(button(page, 'Done editing')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(bar).toHaveCount(0)
  expect(errors).toEqual([])
})

test('follows scrolling, pauses during IME input and does not intercept a drag or change the draft', async ({
  page,
}) => {
  const { rows, errors } = await openListStudio(
    page,
    Array.from({ length: 80 }, (_, i) => '報名步驟 ' + (i + 1)),
  )
  const row = rows.nth(6)
  const frame = page.locator('iframe[title="編輯畫布"]')
  const bar = page.getByRole('toolbar', { name: '反白快捷格式' })
  await startEditing(page, row)
  await selectText(page, 0, 2)
  await expectAnchored(bar, frame)
  await expect(bar).not.toHaveAttribute('data-below', '')
  await row.evaluate((el) => (el.ownerDocument.scrollingElement!.scrollTop = 1500))
  await expect(bar).toBeHidden()
  await row.evaluate((el) => (el.ownerDocument.scrollingElement!.scrollTop = 0))
  await expectAnchored(bar, frame)
  await row.dispatchEvent('compositionstart')
  await expect(bar).toBeHidden()
  await row.dispatchEvent('compositionend')
  await expect(bar).toBeVisible()
  const box = (await row.boundingBox())!
  const drag = await row.evaluate((el) => {
    const text = el.firstChild!
    const range = el.ownerDocument.createRange()
    range.setStart(text, 1)
    range.setEnd(text, 4)
    const line = range.getBoundingClientRect()
    return {
      left: line.left - el.getBoundingClientRect().left,
      right: line.right - el.getBoundingClientRect().left,
    }
  })
  // Start outside the existing highlight so the browser selects instead of moving text.
  await page.mouse.move(box.x + drag.right, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + drag.left, box.y + box.height / 2, { steps: 5 })
  await expect.poll(() => selectionText(row)).toBe('名步驟')
  await expect(bar).toBeHidden()
  await page.mouse.up()
  await expectAnchored(bar, frame)
  await bar.getByRole('button', { name: '更多格式' }).click()
  await bar.getByRole('button', { name: '收起快捷格式' }).click()
  await expect(bar).toBeHidden()
  await expect(row).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(row).toHaveText('報名步驟 7')
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('keyboard edge controls adjust the live range before a format shortcut', async ({ page }) => {
  const { notes, errors } = await openListStudio(page, ['檢查時間'])
  await startEditing(page, notes)
  await selectText(page, 1, 3)
  await page.keyboard.press('Alt+F10')
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowDown')
  const extend = button(page, '開頭多選一字')
  await expect(extend).toBeFocused()
  await page.keyboard.press('Space')
  await expect(extend).toHaveAttribute('aria-disabled', 'true')
  await expect(extend).toBeFocused()
  await page.keyboard.press('ControlOrMeta+b')
  await expect(notes.locator('strong')).toHaveText('活動說')
  await expect.poll(() => selectionText(notes)).toBe('活動說')
  expect(errors).toEqual([])
})

test('Alt+F10 reads the current range before selectionchange is delivered', async ({ page }) => {
  const { notes, errors } = await openListStudio(page, ['檢查時間'])
  await startEditing(page, notes)
  await selectText(page, 0)
  const bar = page.getByRole('toolbar', { name: '反白快捷格式' })
  await expect(bar).toBeHidden()
  const handled = await notes.evaluate((el) => {
    const doc = el.ownerDocument
    const text = el.firstChild!
    doc.getSelection()!.setBaseAndExtent(text, 3, text, 1)
    const key = new doc.defaultView!.KeyboardEvent('keydown', {
      key: 'F10',
      altKey: true,
      bubbles: true,
      cancelable: true,
    })
    return !el.dispatchEvent(key)
  })
  expect(handled).toBe(true)
  await expect(button(page, '快捷格式 · 粗體')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(notes.locator('strong')).toHaveText('動說')
  expect(errors).toEqual([])
})
