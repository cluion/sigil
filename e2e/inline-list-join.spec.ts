import { expect, test } from '@playwright/test'
import {
  button,
  expectCaret,
  expectTouchActions,
  openListStudio,
  selectText,
  startEditing,
} from './inline-list-fixture'

const original = ['核對', '資料', '離場']
const mergeButton = '併入上一項'

test.describe('在桌面畫布合併相鄰清單項目', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('項首 Backspace 併入前項，復原保留尚未提交的文字，重做回接點', async ({ page }, info) => {
    const { rows, errors } = await openListStudio(page, original)
    await startEditing(page, rows.nth(1))
    const draft = '報名資料'
    await page.keyboard.insertText(draft)
    await selectText(page, 0)
    await page.keyboard.press('Backspace')
    const joined = ['核對報名資料', '離場']
    await expect(rows).toHaveText(joined)
    await expect(rows.first()).toHaveAttribute('data-sigil-id', 'step-0')
    await expect(rows.last()).toHaveAttribute('data-sigil-id', 'step-2')
    await expectCaret(rows.first(), 2)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(rows).toHaveText(['核對', draft, '離場'])
    await expect(rows.nth(1)).toHaveAttribute('data-sigil-id', 'step-1')
    await expectCaret(rows.nth(1), 0)
    await expect(button(page, mergeButton)).toBeVisible()
    await expect(button(page, '新增下一項')).toBeVisible()
    if (info.project.name === 'chromium')
      await info.attach('split-and-merge-1440', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(rows).toHaveText(joined)
    await expectCaret(rows.first(), 2)
    await page.keyboard.press('ControlOrMeta+Enter')
    await button(page, '存檔').click()
    await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
      '活動頁已儲存到此瀏覽器。',
    )
    await page.reload()
    await expect(rows).toHaveText(joined)
    await expect(rows.first()).toHaveAttribute('data-sigil-id', 'step-0')
    expect(errors).toEqual([])
    await info.attach('backward-join', {
      contentType: 'application/json',
      body: JSON.stringify({
        browser: page.context().browser()?.version(),
        draft,
        joined: await rows.allTextContents(),
        caret: 2,
      }),
    })
  })

  test('項末 Delete 合併後能再次分項，平時刪除仍只改文字，組字不合項', async ({ page }) => {
    const { rows, errors } = await openListStudio(page, original)
    const first = rows.first()
    await startEditing(page, first)
    const draft = '先核對'
    await page.keyboard.insertText(draft)
    await selectText(page, draft.length)
    await first.dispatchEvent('compositionstart')
    await first.dispatchEvent('keydown', { key: 'Delete', isComposing: true })
    await expect(rows).toHaveText([draft, '資料', '離場'])
    await expect(first).toBeFocused()
    await first.dispatchEvent('compositionend')
    await page.keyboard.press('Delete')
    const joined = ['先核對資料', '離場']
    await expect(rows).toHaveText(joined)
    await expectCaret(first, draft.length)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(rows).toHaveText([draft, '資料', '離場'])
    await expectCaret(first, draft.length)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(rows).toHaveText(joined)
    await expectCaret(first, draft.length)
    await page.keyboard.press('Enter')
    await expect(rows).toHaveText([draft, '資料', '離場'])
    await expectCaret(rows.nth(1), 0)
    await page.keyboard.press('Backspace')
    await expect(rows).toHaveText(joined)
    await expectCaret(first, draft.length)
    await page.keyboard.press('Backspace')
    await expect(rows).toHaveText(['先核資料', '離場'])
    await page.keyboard.press('Delete')
    await expect(rows).toHaveText(['先核料', '離場'])
    await selectText(page, 0, 2)
    await page.keyboard.press('Delete')
    await expect(rows).toHaveText(['料', '離場'])
    expect(errors).toEqual([])
  })

  test('保留被合併項目的頁內錨點，項首或前項末尾的刪除均不改結構', async ({ page }) => {
    const anchored = {
      id: 'anchored',
      type: 'text',
      tagName: 'li',
      content: '資料',
      attributes: { id: 'check-in' },
    }
    const { rows, errors } = await openListStudio(page, ['核對', anchored, '離場'])
    await startEditing(page, rows.first())
    await selectText(page, 0)
    await page.keyboard.press('Backspace')
    await expect(rows).toHaveText(original)
    await expectCaret(rows.first(), 0)
    await page.keyboard.press('ControlOrMeta+Enter')
    await startEditing(page, rows.last())
    await selectText(page, 2)
    await page.keyboard.press('Delete')
    await expect(rows).toHaveText(original)
    await expectCaret(rows.last(), 2)
    await page.keyboard.press('ControlOrMeta+Enter')
    await startEditing(page, rows.nth(1))
    await selectText(page, 0)
    await page.keyboard.press('Backspace')
    await expect(rows).toHaveText(original)
    await expect(rows.nth(1)).toHaveAttribute('id', 'check-in')
    await expectCaret(rows.nth(1), 0)
    await page.keyboard.press('ControlOrMeta+Enter')
    await startEditing(page, rows.first())
    await selectText(page, 2)
    await page.keyboard.press('Delete')
    await expect(rows).toHaveText(original)
    await expect(rows.nth(1)).toHaveAttribute('id', 'check-in')
    await expectCaret(rows.first(), 2)
    await expect(button(page, '復原')).toBeDisabled()
    expect(errors).toEqual([])
  })
})

test.describe('320px 清單觸控合併', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('在項目中途輕點併入上一項，整項合併並保留可續寫的游標', async ({ page }, info) => {
    await page.addInitScript(() => localStorage.setItem('sigil-theme', 'dark'))
    const { rows, errors } = await openListStudio(page, original)
    await startEditing(page, rows.nth(1), true)
    await selectText(page, 1)
    await expectCaret(rows.nth(1), 1)
    await page.keyboard.press('Shift+ArrowRight')
    const toolbar = page.getByRole('group', { name: '正在編輯文字' })
    await expect(toolbar.getByRole('button', { name: '加入連結' })).toBeVisible()
    await expect(button(page, '新增下一項')).toBeVisible()
    const merge = button(page, mergeButton)
    await merge.tap({ trial: true })
    const actions = await expectTouchActions(page, toolbar, [
      '完成編輯',
      '粗體',
      '斜體',
      '底線',
      '刪除線',
      '標示重點',
      '新增下一項',
      mergeButton,
      '加入連結',
      '取消編輯',
    ])
    if (info.project.name === 'chromium')
      await info.attach('split-and-merge-320', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await merge.tap()
    await expect(rows).toHaveText(['核對資料', '離場'])
    await expectCaret(rows.first(), 2)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(rows).toHaveText(original)
    await expectCaret(rows.nth(1), 1)
    await selectText(page, 2)
    await page.keyboard.press('Tab')
    await expect(button(page, '完成編輯')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(button(page, '新增下一項')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(merge).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(rows).toHaveText(['核對資料', '離場'])
    await expectCaret(rows.first(), 2)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(rows).toHaveText(original)
    await expectCaret(rows.nth(1), 2)
    expect(
      await page
        .locator('iframe[title="編輯畫布"]')
        .evaluate((el) => el.ownerDocument.activeElement === el),
    ).toBe(true)
    expect(errors).toEqual([])
    await info.attach('touch-join', {
      contentType: 'application/json',
      body: JSON.stringify({ actions, survivor: 'step-0', caret: 2, restoredCaret: 1 }),
    })
  })
})
