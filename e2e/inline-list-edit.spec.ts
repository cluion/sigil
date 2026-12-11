import { expect, test, type Page } from '@playwright/test'
import {
  button,
  expectCaret,
  expectTouchActions,
  openListStudio,
  selectText,
  startEditing,
} from './inline-list-fixture'

const original = ['報到領材料', '收拾場地']
async function copyText(page: Page, value: string) {
  const source = await page.context().newPage()
  try {
    await source.setContent('<textarea aria-label="貼上來源"></textarea>')
    const field = source.getByRole('textbox', { name: '貼上來源' })
    await field.fill(value)
    await field.press('ControlOrMeta+a')
    await field.press('ControlOrMeta+c')
  } finally {
    await source.close()
    await page.bringToFront()
  }
}

test.describe('桌面清單行內編輯', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  test('Enter 取代反白文字並在下一項開頭續寫，復原整次分項', async ({ page }) => {
    const { rows, notes, errors } = await openListStudio(page, original)
    await startEditing(page, rows.first())
    expect(await page.evaluate(() => getSelection()?.toString().trim())).toBe('')
    await expect(page.getByText('Enter 可分項', { exact: true })).toBeVisible()
    await expect(button(page, '完成編輯')).toHaveAttribute(
      'aria-keyshortcuts',
      'Control+Enter Meta+Enter',
    )
    await selectText(page, 2, 3)
    const first = rows.first()
    await first.dispatchEvent('compositionstart')
    await first.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
    await expect(rows).toHaveText(original)
    await expect(first).toBeFocused()
    await expect(button(page, '完成編輯')).toBeDisabled()
    await first.dispatchEvent('compositionend')
    await page.keyboard.press('Enter')
    const split = ['報到', '材料', original[1]!]
    await expect(rows).toHaveText(split)
    await expectCaret(rows.nth(1), 0)
    await expect(rows.first()).toHaveAttribute('data-sigil-id', 'step-0')
    await expect(rows.last()).toHaveAttribute('data-sigil-id', 'step-1')
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(rows.nth(1)).toHaveJSProperty('isContentEditable', false)
    await button(page, '復原').press('Enter')
    await expect(rows).toHaveText(original)
    await expect(button(page, '復原')).toBeDisabled()
    await button(page, '重做').press('Enter')
    await expect(rows).toHaveText(split)
    await startEditing(page, rows.nth(1))
    await selectText(page, 1)
    await page.keyboard.press('Enter')
    await expect(rows).toHaveText(['報到', '材', '料', original[1]!])
    await expectCaret(rows.nth(2), 0)
    await page.keyboard.press('ControlOrMeta+Enter')
    await button(page, '復原').press('Enter')
    await expect(rows).toHaveText(split)
    await startEditing(page, notes)
    await page.keyboard.insertText('領取作品注意事項')
    await page.keyboard.press('Enter')
    await expect(notes).toHaveText('領取作品注意事項')
    await expect(notes).toHaveJSProperty('isContentEditable', false)
    await expect(rows).toHaveText(split)
    expect(errors).toEqual([])
  })

  test('原生貼上多行純文字，保留首尾、游標、單步復原與重開後的項目', async ({ page }, info) => {
    const { rows, errors } = await openListStudio(page, original)
    const text = '核對資料\n簽名\n進場'
    await copyText(page, text)
    await startEditing(page, rows.first())
    const draft = '報到領工具'
    await page.keyboard.insertText(draft)
    await selectText(page, 2, 3)
    await page.keyboard.press('ControlOrMeta+v')
    const pasted = ['報到核對資料', '簽名', '進場工具', original[1]!]
    await expect(rows).toHaveText(pasted)
    await expectCaret(rows.nth(2), '進場'.length)
    const insertedId = await rows.nth(2).getAttribute('data-sigil-id')
    await expect(rows.last()).toHaveAttribute('data-sigil-id', 'step-1')
    if (info.project.name === 'chromium')
      await info.attach('pasted-steps-1440', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await page.keyboard.press('ControlOrMeta+z')
    await expect(rows).toHaveText([draft, original[1]!])
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(rows).toHaveText(pasted)
    await expectCaret(rows.nth(2), '進場'.length)
    await expect(rows.nth(2)).toHaveAttribute('data-sigil-id', insertedId!)
    await button(page, '完成編輯').click()
    await button(page, '存檔').click()
    await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
      '活動頁已儲存到此瀏覽器。',
    )
    await page.reload()
    await expect(rows).toHaveText(pasted)
    await expect(rows.nth(2)).toHaveAttribute('data-sigil-id', insertedId!)
    expect(errors).toEqual([])
    await info.attach('paste', {
      contentType: 'application/json',
      body: JSON.stringify({
        browserVersion: page.context().browser()?.version(),
        clipboard: text,
        rows: await rows.allTextContents(),
        caret: 2,
        nativeShortcut: 'ControlOrMeta+v',
      }),
    })
  })

  test('分項後直接用快捷鍵復原與重做，新打的字可先獨立撤回', async ({ page }) => {
    const { rows, errors } = await openListStudio(page, original)
    await startEditing(page, rows.first())
    const draft = '先核對資格再報到'
    await page.keyboard.insertText(draft)
    await selectText(page, 5)
    await page.keyboard.press('Enter')
    const split = ['先核對資格', '再報到', original[1]!]
    await expect(rows).toHaveText(split)
    await expectCaret(rows.nth(1), 0)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(rows).toHaveText([draft, original[1]!])
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(rows).toHaveText(split)
    await expectCaret(rows.nth(1), 0)
    await page.keyboard.type('!')
    await expect(rows.nth(1)).toHaveText('!再報到')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(rows).toHaveText(split)
    await expect(rows.nth(1)).toBeFocused()
    await page.keyboard.press('ControlOrMeta+Enter')
    expect(errors).toEqual([])
  })
})

for (const width of [375, 320]) {
  test.describe(`${width}px 觸控清單行內編輯`, () => {
    test.use({ viewport: { width, height: width === 320 ? 568 : 812 }, hasTouch: true })
    test('輕點新增下一項會保留草稿與反白文字，可立即從空項續寫', async ({ page }, info) => {
      if (width === 320) await page.addInitScript(() => localStorage.setItem('sigil-theme', 'dark'))
      const { rows, errors } = await openListStudio(page, original)
      if (width === 320) await expect(page.locator('.sigil-app')).toHaveClass(/sigil-theme-dark/)
      await startEditing(page, rows.first(), true)
      const revised = '報到並領取材料'
      await page.keyboard.insertText(revised)
      await page.keyboard.press('Shift+ArrowLeft')
      await page.keyboard.press('Shift+ArrowLeft')
      const add = button(page, '新增下一項')
      await add.tap({ trial: true })
      const formats =
        width === 320
          ? ['文字格式']
          : ['粗體', '斜體', '底線', '刪除線', '標示重點', '上標', '下標']
      const actions = await expectTouchActions(
        page,
        page.getByRole('group', { name: '正在編輯文字' }),
        ['完成編輯', ...formats, '新增下一項', '加入連結', '取消編輯'],
      )
      await info.attach('touch-target', {
        contentType: 'application/json',
        body: JSON.stringify({ viewport: width, actions }),
      })
      await add.tap()
      await expect(rows).toHaveText([revised, '', original[1]!])
      await expectCaret(rows.nth(1), 0)
      if (info.project.name === 'chromium')
        await info.attach('next-item-' + width, {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await button(page, '完成編輯').tap()
      await button(page, '更多工具').tap()
      await button(page, '復原').tap()
      await expect(rows).toHaveText([revised, original[1]!])
      await button(page, '復原').tap()
      await expect(rows).toHaveText(original)
      await expect(button(page, '復原')).toBeDisabled()
      expect(errors).toEqual([])
    })
  })
}
