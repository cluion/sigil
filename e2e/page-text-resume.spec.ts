import { expect, test, type Locator } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { openCompactTextSearchOptions, prepareDemo } from './demo-fixture'

const original = '上午場次、下午場次、晚上場次'
const revised = '上午場次、下午班、晚上加開班'

function proofreadingDocument(): SigilDoc {
  return {
    version: 1,
    root: {
      id: 'agenda',
      type: 'section',
      style: { padding: '16px' },
      children: [
        ...Array.from({ length: 34 }, (_, index) => ({
          id: 'session-' + index,
          type: 'text',
          tagName: 'p',
          name: ['活版印刷', '手工裝幀', '版畫拓印'][index % 3],
          content: '第 ' + (index + 1) + ' 場次開放現場報名',
        })),
        { id: 'title', type: 'text', tagName: 'h2', content: '工作坊報到時段' },
        { id: 'times', type: 'text', tagName: 'p', name: '校稿時段', content: original },
        {
          id: 'ending',
          type: 'text',
          tagName: 'p',
          name: '結尾提醒',
          content: '請於各場次開始前十分鐘報到。',
        },
      ],
    },
  }
}

function deviceProofreadingDocument(): SigilDoc {
  return {
    version: 1,
    root: {
      id: 'registration',
      type: 'section',
      style: { padding: '16px' },
      children: [
        {
          id: 'mobile-copy',
          type: 'text',
          name: '手機專用',
          content: '手機場次',
          style: { display: 'none' },
          responsiveStyles: { mobile: { display: 'block' } },
        },
        {
          id: 'desktop-copy',
          type: 'text',
          name: '桌面專用',
          content: '桌面場次',
          hiddenOn: ['tablet', 'mobile'],
        },
        { id: 'shared-copy', type: 'text', name: '共用說明', content: '共用場次' },
        {
          id: 'tablet-copy',
          type: 'text',
          name: '平板保留',
          content: '平板場次',
          hiddenOn: ['desktop', 'mobile'],
          locked: true,
        },
      ],
    },
  }
}

async function activeRange(owner: Locator, readHighlight = false) {
  return owner.evaluate((el, readHighlight) => {
    const selection = el.ownerDocument.getSelection()
    const highlight = el.ownerDocument.defaultView?.CSS.highlights?.get('sigil-page-text-match')
    const range = readHighlight
      ? (highlight?.values().next().value as Range | undefined)
      : selection?.rangeCount
        ? selection.getRangeAt(0)
        : undefined
    if (!range || !el.contains(range.startContainer)) return null
    const prefix = el.ownerDocument.createRange()
    prefix.selectNodeContents(el)
    prefix.setEnd(range.startContainer, range.startOffset)
    const frame = el.ownerDocument.defaultView!.frameElement as HTMLIFrameElement
    const frameBox = frame.getBoundingClientRect()
    const viewport = frame.closest('.sigil-canvas-viewport')!.getBoundingClientRect()
    const host = frame.ownerDocument.defaultView!
    const line = range.getBoundingClientRect()
    const x = frameBox.left + frame.clientLeft
    const y = frameBox.top + frame.clientTop
    const visible =
      line.width > 0 &&
      line.height > 0 &&
      x + line.left >= Math.max(x, viewport.left, 0) - 1 &&
      x + line.right <= Math.min(frameBox.right, viewport.right, host.innerWidth) + 1 &&
      y + line.top >= Math.max(y, viewport.top, 0) - 1 &&
      y + line.bottom <= Math.min(frameBox.bottom, viewport.bottom, host.innerHeight) + 1
    return { text: range.toString(), start: prefix.toString().length, visible }
  }, readHighlight)
}

for (const width of [1440, 375]) {
  const touch = width === 375
  test.describe(`${width}px 返回搜尋結果`, () => {
    test.use({ viewport: { width, height: touch ? 812 : 900 }, hasTouch: touch })
    test('接續末頁的同段命中，連續校對兩處後儲存', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.addInitScript((doc) => {
        const key = 'sigil-demo-activity-v1'
        if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(doc))
      }, proofreadingDocument())
      await page.goto('/activity/')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const dialog = page.getByRole('dialog', { name: '尋找與取代' })
      const query = dialog.getByRole('searchbox')
      const replacement = dialog.getByRole('textbox')
      const list = dialog.getByRole('listbox')
      const selected = list.getByRole('option', { selected: true })
      const resume = button('返回搜尋結果')
      const paragraph = page
        .frameLocator('iframe[title="編輯畫布"]')
        .locator('[data-sigil-id="times"]')
      const act = (control: Locator) => (touch ? control.tap() : control.click())

      if (touch) await button('更多工具').tap()
      await act(button('尋找與取代'))
      await query.fill('場次')
      await replacement.fill('梯次')
      await openCompactTextSearchOptions(dialog)
      await dialog.getByRole('checkbox', { name: '區分大小寫', exact: true }).check()
      await act(button('下一批結果'))
      await act(list.locator('[aria-posinset="36"]'))
      await expect(selected).toContainText('校稿時段')
      await expect(selected).toHaveAttribute('aria-setsize', '38')

      async function editAt(start: number) {
        if (touch) await act(button('在畫布編輯'))
        else await list.press('F2')
        await expect(dialog).toBeHidden()
        await expect
          .poll(() => activeRange(paragraph))
          .toEqual({ text: '場次', start, visible: true })
        await expect(resume).toBeVisible()
      }
      await editAt(original.indexOf('場次', original.indexOf('下午')))
      const box = (await resume.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width + 1)
      if (touch) {
        expect(box.width).toBeGreaterThanOrEqual(44)
        expect(box.height).toBeGreaterThanOrEqual(44)
      }
      if (info.project.name === 'chromium') {
        await info.attach('resume-toolbar-' + width, {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      await page.keyboard.insertText('班')
      await act(resume)
      await expect(list).toBeFocused()
      await expect(query).toHaveValue('場次')
      await expect(replacement).toHaveValue('梯次')
      await expect(dialog.getByRole('checkbox', { name: '區分大小寫', exact: true })).toBeChecked()
      await expect(selected).toHaveAttribute('aria-posinset', '36')
      await expect(selected).toHaveAttribute('aria-setsize', '37')
      await expect(list.getByRole('option')).toHaveCount(30)
      await expect(list).toHaveAttribute(
        'aria-activedescendant',
        (await selected.getAttribute('id'))!,
      )
      await expect
        .poll(() =>
          selected.evaluate((row) => {
            const bounds = row.getBoundingClientRect()
            const list = row.parentElement!.getBoundingClientRect()
            return (
              bounds.top >= Math.max(list.top, 0) - 1 &&
              bounds.bottom <= Math.min(list.bottom, row.ownerDocument.defaultView!.innerHeight) + 1
            )
          }),
        )
        .toBe(true)
      if (info.project.name === 'chromium') {
        await info.attach('resume-results-' + width, {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      await editAt('上午場次、下午班、晚上'.length)
      await page.keyboard.insertText('加開班')
      await act(resume)
      await expect(list).toBeFocused()
      await expect(selected).toContainText('結尾提醒')
      await expect(selected).toHaveAttribute('aria-posinset', '36')
      await expect(selected).toHaveAttribute('aria-setsize', '36')
      await expect(paragraph).toHaveText(revised)
      await dialog.press('Escape')
      await expect(touch ? button('更多工具') : button('尋找與取代')).toBeFocused()

      if (touch) await button('更多工具').tap()
      await act(button('復原'))
      await expect(paragraph).toHaveText('上午場次、下午班、晚上場次')
      await act(button('重做'))
      await act(button('存檔'))
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      await expect(paragraph).toHaveText(revised)
      expect(errors).toEqual([])
      await info.attach('resume-geometry', {
        contentType: 'application/json',
        body: JSON.stringify({
          width,
          returnButton: box,
          firstSelected: 36,
          initialTotal: 38,
          remaining: 36,
          saved: revised,
        }),
      })
    })

    test('跨裝置校稿會切換畫布並回到原搜尋與寬度', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.addInitScript((doc) => {
        localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
      }, deviceProofreadingDocument())
      await page.goto('/activity/')

      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const dialog = page.getByRole('dialog', { name: '尋找與取代' })
      const query = dialog.getByRole('searchbox')
      const device = dialog.getByRole('combobox', { name: '搜尋裝置' })
      const list = dialog.getByRole('listbox')
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const mobile = frame.locator('[data-sigil-id="mobile-copy"]')
      const desktop = frame.locator('[data-sigil-id="desktop-copy"]')
      const tablet = frame.locator('[data-sigil-id="tablet-copy"]')
      const act = (control: Locator) => (touch ? control.tap() : control.click())
      const canvasWidth = () =>
        frame.locator('html').evaluate((el) => el.ownerDocument.defaultView!.innerWidth)

      await expect(desktop).toBeVisible()
      const originalWidth = 947
      await act(page.locator('.sigil-viewport-width-trigger'))
      const widthField = page.getByRole('dialog', { name: '畫布寬度' }).getByRole('spinbutton')
      await widthField.fill(String(originalWidth))
      await widthField.press('Enter')
      await expect.poll(canvasWidth).toBe(originalWidth)
      await expect(desktop).not.toHaveAttribute('data-sigil-hidden', '1')

      if (touch) await button('更多工具').tap()
      await act(button('尋找與取代'))
      await query.fill('場次')
      await openCompactTextSearchOptions(dialog)
      await expect(device).toHaveValue('current')
      await expect(list.getByRole('option')).toHaveCount(2)
      await device.selectOption('mobile')
      await expect(list.getByRole('option')).toHaveCount(2)
      await expect(list.getByRole('option', { name: /手機專用/ })).toHaveCount(1)
      await device.selectOption('tablet')
      const tabletResult = list.getByRole('option', { name: /平板保留/ })
      await expect(tabletResult).toContainText('已鎖定')
      await device.selectOption('all')
      await expect(list.getByRole('option')).toHaveCount(4)
      await expect(list.getByRole('option', { name: /共用說明/ })).toHaveCount(1)
      await expect(
        list.getByRole('option', { name: /手機專用/ }).getByText('手機', { exact: true }),
      ).toBeVisible()
      await dialog.getByRole('textbox').fill('梯次')

      if (info.project.name === 'chromium') {
        await info.attach('find-devices-' + width, {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }

      const mobileResult = list.getByRole('option', { name: /手機專用/ })
      await act(mobileResult)
      await act(button('跳到畫布'))
      const canvasReview = page.getByRole('group', { name: '在畫布核對文字' })
      const place = canvasReview.getByRole('status')
      const nextMatch = button('下一處命中')
      const previousMatch = button('上一處命中')
      const editMatch = button('編輯此處')
      const returnToSearch = button('返回文字搜尋')
      await expect(place).toHaveText('1 / 4')
      await expect(previousMatch).toBeDisabled()
      await expect
        .poll(() => activeRange(mobile, true))
        .toEqual({ text: '場次', start: 2, visible: true })
      if (touch) {
        for (const control of [nextMatch, previousMatch, returnToSearch, editMatch]) {
          const hit = (await control.boundingBox())!
          expect(Math.min(hit.width, hit.height)).toBeGreaterThanOrEqual(44 - 0.01)
          expect(hit.x).toBeGreaterThanOrEqual(0)
          expect(hit.x + hit.width).toBeLessThanOrEqual(width + 1)
        }
        if (info.project.name === 'chromium')
          await page.screenshot({
            path: info.outputPath('edit-exact-match-375.png'),
            animations: 'disabled',
          })
        await editMatch.tap()
        await expect(canvasReview).toBeHidden()
        await expect
          .poll(() => activeRange(mobile))
          .toEqual({ text: '場次', start: 2, visible: true })
        await button('取消編輯').tap()
        await expect
          .poll(() => activeRange(mobile, true))
          .toEqual({ text: '場次', start: 2, visible: true })
      } else await expect(nextMatch).toBeFocused()
      await act(nextMatch)
      await expect(place).toHaveText('2 / 4')
      await expect.poll(canvasWidth).toBe(originalWidth)
      await expect
        .poll(() => activeRange(desktop, true))
        .toEqual({ text: '場次', start: 2, visible: true })
      await act(nextMatch)
      await expect(place).toHaveText('3 / 4')
      await act(nextMatch)
      await expect(place).toHaveText('4 / 4')
      await expect(nextMatch).toBeDisabled()
      await expect(editMatch).toBeHidden()
      await expect(tablet).not.toHaveAttribute('contenteditable', 'true')
      await expect
        .poll(() => activeRange(tablet, true))
        .toEqual({ text: '場次', start: 2, visible: true })
      if (info.project.name === 'chromium' && touch)
        await page.screenshot({
          path: info.outputPath('canvas-proofreading-375.png'),
          animations: 'disabled',
        })
      await act(previousMatch)
      await expect(place).toHaveText('3 / 4')
      await act(returnToSearch)
      await expect(canvasReview).toBeHidden()
      await expect(list.getByRole('option', { selected: true })).toContainText('共用說明')
      await expect(device).toHaveValue('all')
      await expect(dialog.getByRole('textbox')).toHaveValue('梯次')
      await expect.poll(canvasWidth).toBe(originalWidth)

      async function editMobile() {
        await act(mobileResult)
        if (touch) await act(button('在畫布編輯'))
        else await list.press('F2')
        await expect(dialog).toBeHidden()
        await expect(desktop).toHaveAttribute('data-sigil-hidden', '1')
        await expect
          .poll(() => activeRange(mobile))
          .toEqual({ text: '場次', start: 2, visible: true })
      }

      await editMobile()
      await act(button('返回搜尋結果'))
      await expect(device).toHaveValue('all')
      await expect(query).toHaveValue('場次')
      await expect(dialog.getByRole('textbox')).toHaveValue('梯次')
      await expect(mobileResult).toHaveAttribute('aria-selected', 'true')
      await expect(desktop).not.toHaveAttribute('data-sigil-hidden', '1')
      await expect.poll(canvasWidth).toBe(originalWidth)

      await editMobile()
      await act(button('下一處'))
      await expect
        .poll(() => activeRange(desktop))
        .toEqual({ text: '場次', start: 2, visible: true })
      const previous = button('上一處')
      if (touch) {
        const hit = (await previous.boundingBox())!
        expect(hit.x).toBeGreaterThanOrEqual(0)
        expect(hit.x + hit.width).toBeLessThanOrEqual(width)
        expect(Math.min(hit.width, hit.height)).toBeGreaterThanOrEqual(44)
      }
      await act(previous)
      await expect(desktop).toHaveAttribute('data-sigil-hidden', '1')
      await expect
        .poll(() => activeRange(mobile))
        .toEqual({ text: '場次', start: 2, visible: true })
      await page.keyboard.insertText('梯次')
      if (touch) await act(button('下一處'))
      else await page.keyboard.press('Shift+F2')
      await expect(desktop).not.toHaveAttribute('data-sigil-hidden', '1')
      await expect
        .poll(() => activeRange(desktop))
        .toEqual({ text: '場次', start: 2, visible: true })
      await act(button('返回搜尋結果'))
      await expect(list.getByRole('option', { selected: true })).toContainText('桌面專用')
      await expect(list.getByRole('option')).toHaveCount(3)
      await expect.poll(canvasWidth).toBe(originalWidth)

      await act(button('全部取代'))
      await act(button('確認取代 2 處'))
      await expect(list.getByRole('option')).toHaveCount(1)
      await expect(tabletResult).toContainText('已鎖定')
      await expect(desktop).toHaveText('桌面梯次')

      await act(tabletResult)
      await act(button('跳到畫布'))
      await expect(dialog).toBeHidden()
      await expect(desktop).toHaveAttribute('data-sigil-hidden', '1')
      await expect(tablet).not.toHaveAttribute('data-sigil-hidden', '1')
      await expect(tablet).toHaveAttribute('data-sigil-selected', '1')
      await expect(tablet).toHaveText('平板場次')
      await expect
        .poll(() => activeRange(tablet, true))
        .toEqual({
          text: '場次',
          start: 2,
          visible: true,
        })

      const hitTarget = (await returnToSearch.boundingBox())!
      expect(hitTarget.height).toBeGreaterThanOrEqual(44)
      expect(hitTarget.x + hitTarget.width).toBeLessThanOrEqual(width)
      if (info.project.name === 'chromium') {
        await info.attach('return-to-text-search-' + width, {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      await act(returnToSearch)
      await expect(returnToSearch).toBeHidden()
      await expect.poll(() => activeRange(tablet, true)).toBeNull()
      await expect(list).toBeFocused()
      await expect(tabletResult).toHaveAttribute('aria-selected', 'true')
      await expect(button('在畫布編輯')).toBeDisabled()
      await expect(query).toHaveValue('場次')
      await expect(device).toHaveValue('all')
      await expect(dialog.getByRole('textbox')).toHaveValue('梯次')
      await expect(desktop).not.toHaveAttribute('data-sigil-hidden', '1')
      await expect.poll(canvasWidth).toBe(originalWidth)
      expect(errors).toEqual([])
    })
  })
}

test('嵌入版以鍵盤在畫布來回校稿，到首尾時返回搜尋', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const find = page.getByRole('button', { name: 'Find and replace', exact: true })
  await find.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Find and replace' })
  const query = dialog.getByRole('searchbox')
  const list = dialog.getByRole('listbox')
  const selected = list.getByRole('option', { selected: true })
  const resume = page.getByRole('button', { name: 'Back to results', exact: true })
  const frame = page.frameLocator('iframe[title="Canvas"]')
  const first = frame.locator('[data-sigil-id="session-0"]')
  const last = frame.locator('[data-sigil-id="session-1"]')
  await query.fill('session')
  const wholeWords = dialog.getByRole('checkbox', { name: 'Whole words', exact: true })
  await wholeWords.check()
  await query.press('ArrowDown')
  await list.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(first).toHaveAttribute('data-sigil-selected', '1')
  await expect(first).not.toHaveAttribute('contenteditable', 'true')
  const returnToSearch = page.getByRole('button', { name: 'Return to text search', exact: true })
  await returnToSearch.press('Enter')
  await expect(returnToSearch).toBeHidden()
  await expect(list).toBeFocused()
  await expect(wholeWords).toBeChecked()
  await expect(selected).toHaveAttribute('aria-posinset', '1')
  await list.press('F2')
  await expect.poll(() => activeRange(first)).toEqual({ text: 'session', start: 8, visible: true })
  await page.keyboard.press('Shift+F2')
  await expect.poll(() => activeRange(last)).toEqual({ text: 'session', start: 8, visible: true })

  const previous = page.getByRole('button', { name: 'Previous match', exact: true })
  await expect(previous).toHaveAttribute('aria-keyshortcuts', 'Shift+F1')
  await page.keyboard.press('Shift+F1')
  await expect.poll(() => activeRange(first)).toEqual({ text: 'session', start: 8, visible: true })
  await previous.press('Shift+F1')
  await expect(list).toBeFocused()
  await expect(dialog.getByRole('status')).toContainText('No more editable matches before this one')
  await expect(selected).toHaveAttribute('aria-posinset', '1')
  await list.press('F2')
  await page.keyboard.press('Shift+F2')
  await expect.poll(() => activeRange(last)).toEqual({ text: 'session', start: 8, visible: true })

  await expect(resume).toHaveAttribute('aria-keyshortcuts', 'F2')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Done editing', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(resume).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(list).toBeFocused()
  await expect(wholeWords).toBeChecked()
  await expect(selected).toHaveAttribute('aria-posinset', '2')
  await page.keyboard.press('F2')
  await expect.poll(() => activeRange(last)).toEqual({ text: 'session', start: 8, visible: true })
  await page.keyboard.insertText('workshop')
  await page.keyboard.press('F2')
  await expect(selected).toHaveAttribute('aria-posinset', '1')
  await expect(list).toBeFocused()
  await page.keyboard.press('F2')
  await page.keyboard.insertText('class')
  await page.keyboard.press('Shift+F2')
  await expect(query).toBeFocused()
  await expect(dialog.getByRole('status')).toContainText('No matches')
  await expect(dialog.getByRole('status')).toContainText('No more editable matches after this one')
  await expect(dialog.getByRole('button', { name: 'Edit on canvas' })).toBeDisabled()
  await query.fill('workshop')
  await expect(list.getByRole('option')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(find).toBeFocused()
  expect(errors).toEqual([])
})
