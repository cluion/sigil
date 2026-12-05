import { expect, test, type Locator } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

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

async function activeRange(owner: Locator) {
  return owner.evaluate((el) => {
    const selection = el.ownerDocument.getSelection()
    if (!selection?.rangeCount || !el.contains(selection.anchorNode)) return null
    const range = selection.getRangeAt(0)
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
    return { text: selection.toString(), start: prefix.toString().length, visible }
  })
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
      await dialog.getByRole('checkbox').check()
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
      await expect(dialog.getByRole('checkbox')).toBeChecked()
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
  })
}

test('嵌入版以鍵盤在畫布前進或返回搜尋，修完最後一處後繼續輸入搜尋', async ({ page }) => {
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
  await query.press('ArrowDown')
  await list.press('F2')
  await expect.poll(() => activeRange(first)).toEqual({ text: 'session', start: 8, visible: true })
  await page.keyboard.press('Shift+F2')
  await expect.poll(() => activeRange(last)).toEqual({ text: 'session', start: 8, visible: true })

  await expect(resume).toHaveAttribute('aria-keyshortcuts', 'F2')
  for (let stop = 0; stop < 8; stop++) {
    await page.keyboard.press('Tab')
    if (await resume.evaluate((el) => el.ownerDocument.activeElement === el)) break
  }
  await expect(resume).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(list).toBeFocused()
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
