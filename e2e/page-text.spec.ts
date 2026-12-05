import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'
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
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('museum-entry', { content: 'Book a gallery place' })
  })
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
  await dialog.getByRole('button', { name: 'Confirm selected replacements (1)' }).press('Enter')
  await expect(frame.locator('[data-sigil-id=studio-entry]')).toHaveText('Request a studio place')
  await expect(frame.locator('[data-sigil-id=museum-entry]')).toHaveText('Book a gallery place')
})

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
  const results = dialog.getByRole('listbox')
  const draft = dialog.getByRole('textbox', { name: 'Replace with' })
  await dialog.getByRole('searchbox').fill('Book')
  await draft.fill('Reserve')
  await expect(results.getByRole('option')).toHaveCount(3)
  await scope.selectOption({ label: 'Morning workshop' })
  await expect(results.getByRole('option')).toHaveCount(2)
  await results.press('F2')
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('button', { name: 'Back to results' })).toBeVisible()
  await page.keyboard.insertText('Request')
  await page.keyboard.press('F2')
  await expect(scope).toHaveValue('morning-workshop')
  await expect(draft).toHaveValue('Reserve')
  await expect(results).toBeFocused()
  await expect(results.getByRole('option')).toHaveCount(1)
  await expect(results.getByRole('option', { selected: true })).toContainText('Book tickets')
  await expect(frame.locator('[data-sigil-id=intro]')).toHaveText('Request a studio place')
  await dialog.getByRole('button', { name: 'Replace one' }).press('Enter')
  await expect(frame.locator('[data-sigil-id=tickets]')).toHaveText('Reserve tickets')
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
        .locator('button:visible, [role="option"], input[type="text"], input[type="search"]')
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
  await page.keyboard.press('F2')
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const first = frame.locator('[data-sigil-id="reserve-0"]')
  const last = frame.locator('[data-sigil-id="reserve-1"]')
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
  await dialog.getByRole('option').nth(1).click()
  await dialog.getByRole('button', { name: '在畫布編輯', exact: true }).click()
  await expect
    .poll(() => readCanvasRange(target))
    .toEqual({
      text: '報到',
      start: (start + middle + ending).lastIndexOf('報到'),
      focused: true,
    })
  async function readBounds() {
    return port.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const range = el.ownerDocument.getSelection()!.getRangeAt(0).getBoundingClientRect()
      return {
        scrollTop: el.scrollTop,
        portTop: rect.top,
        portBottom: rect.bottom,
        rangeTop: range.top,
        rangeBottom: range.bottom,
        frameHeight: el.ownerDocument.documentElement.clientHeight,
      }
    })
  }
  await expect
    .poll(async () => {
      const { scrollTop, portTop, portBottom, rangeTop, rangeBottom, frameHeight } =
        await readBounds()
      return (
        scrollTop > 0 &&
        rangeTop >= Math.max(portTop, 0) - 1 &&
        rangeBottom <= Math.min(portBottom, frameHeight) + 1
      )
    })
    .toBe(true)
  await info.attach('selected-line-geometry', {
    contentType: 'application/json',
    body: JSON.stringify(await readBounds()),
  })
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  expect(errors).toEqual([])
})
