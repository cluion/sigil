import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { prepareDemo } from './demo-fixture'
import {
  button,
  expectTouchActions,
  openListStudio,
  selectText,
  startEditing,
} from './inline-list-fixture'

const introduction = '開課前請閱讀'
const words = '報名說明'
const ending = '，並選擇場次。'
const fullText = introduction + words + ending
const controls = (page: Page, english = false) =>
  page.getByRole('group', { name: english ? 'Editing text' : '正在編輯文字', exact: true })

async function expectSelection(element: Locator, text: string) {
  await expect
    .poll(() =>
      element.evaluate((el) => {
        const doc = el.ownerDocument
        return {
          selection: doc.getSelection()?.toString(),
          focused: el.contains(doc.activeElement),
          editable: (doc.activeElement as HTMLElement | null)?.isContentEditable,
        }
      }),
    )
    .toEqual({ selection: text, focused: true, editable: true })
}

async function expectMarks(element: Locator, selection: string, bold: boolean, italic: boolean) {
  for (const [tag, active] of [
    ['strong', bold],
    ['em', italic],
  ] as const) {
    const mark = element.locator(tag)
    if (active) await expect(mark).toHaveText([selection])
    else await expect(mark).toHaveCount(0)
  }
}

async function picture(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach(name, {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
}

test.describe('原生畫布選取文字格式', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('反白字詞可疊加原生文字格式和重點標示，儲存及離線匯出保留標記', async ({
    page,
    browser,
  }, info) => {
    const { notes, rows, errors } = await openListStudio(page, ['領取工具', '核對作品'])
    const dock = controls(page)
    await startEditing(page, notes)
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.insertText(fullText)
    await selectText(page, introduction.length, introduction.length + words.length)
    await expectSelection(notes, words)
    const bold = dock.getByRole('button', { name: '粗體', exact: true })
    const italic = dock.getByRole('button', { name: '斜體', exact: true })
    await expect(bold).toHaveAttribute('aria-pressed', 'false')
    const otherRow = await rows.first().elementHandle()
    await bold.click()
    await expectMarks(notes, words, true, false)
    await expectSelection(notes, words)
    await expect(bold).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(notes).toHaveText(fullText)
    await expectMarks(notes, words, false, false)
    await expectSelection(notes, words)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expectMarks(notes, words, true, false)
    await expectSelection(notes, words)
    await page.keyboard.press('ControlOrMeta+i')
    await expectMarks(notes, words, true, true)
    await expect(italic).toHaveAttribute('aria-pressed', 'true')
    await expectSelection(notes, words)
    const strike = dock.getByRole('button', { name: '刪除線', exact: true })
    await strike.press('Space')
    await expect(notes.locator('s')).toHaveText([words])
    await expect(notes.locator('s')).toHaveCSS('text-decoration-line', 'line-through')
    await expect(strike).toHaveAttribute('aria-pressed', 'true')
    await expectSelection(notes, words)
    await strike.click()
    await expect(notes.locator('s')).toHaveCount(0)
    await expectMarks(notes, words, true, true)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(notes.locator('s')).toHaveText([words])
    await expectSelection(notes, words)
    const highlight = dock.getByRole('button', { name: '標示重點', exact: true })
    await expect(highlight).toHaveAttribute('aria-pressed', 'false')
    await highlight.press('Space')
    await expect(notes.locator('mark')).toHaveText([words])
    await expect(highlight).toHaveAttribute('aria-pressed', 'true')
    await expectSelection(notes, words)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(notes.locator('mark')).toHaveCount(0)
    await expect(notes.locator('s')).toHaveText([words])
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(notes.locator('mark')).toHaveText([words])
    await expectSelection(notes, words)
    const underline = dock.getByRole('button', { name: '底線', exact: true })
    await expect(underline).toHaveAttribute('aria-pressed', 'false')
    await underline.press('Space')
    await expect(underline).toHaveAttribute('aria-pressed', 'true')
    await expect(notes.locator('u')).toHaveText([words])
    await expect(notes.locator('u')).toHaveCSS('text-decoration-line', 'underline')
    await underline.click()
    await expect(notes.locator('u')).toHaveCount(0)
    await expect(notes.locator('mark')).toHaveText([words])
    await page.keyboard.press('ControlOrMeta+z')
    await expect(notes.locator('u')).toHaveText([words])
    await expectSelection(notes, words)
    const superscript = dock.getByRole('button', { name: '上標', exact: true })
    const subscript = dock.getByRole('button', { name: '下標', exact: true })
    await superscript.press('Space')
    await expect(superscript).toHaveAttribute('aria-pressed', 'true')
    await expect(notes.locator('sup')).toHaveText([words])
    await expectSelection(notes, words)
    await notes.evaluate((el) =>
      el.ownerDocument.activeElement!.dispatchEvent(
        new InputEvent('beforeinput', {
          inputType: 'formatSubscript',
          bubbles: true,
          cancelable: true,
        }),
      ),
    )
    await expect(subscript).toHaveAttribute('aria-pressed', 'true')
    await expect(superscript).toHaveAttribute('aria-pressed', 'false')
    await expect(notes.locator('sup')).toHaveCount(0)
    await expect(notes.locator('sub')).toHaveText([words])
    await expectSelection(notes, words)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(notes.locator('sub')).toHaveCount(0)
    await expect(notes.locator('sup')).toHaveText([words])
    await expectSelection(notes, words)
    expect(await otherRow!.evaluate((el) => el.isConnected)).toBe(true)
    await picture(page, info, 'desktop-inline-format')
    await button(page, '完成編輯').click()
    await button(page, '存檔').click()
    await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
      '活動頁已儲存到此瀏覽器。',
    )
    await page.reload()
    await expect(notes).toHaveText(fullText)
    await expectMarks(notes, words, true, true)
    await expect(notes.locator('s')).toHaveText([words])
    await expect(notes.locator('mark')).toHaveText([words])
    await expect(notes.locator('u')).toHaveText([words])
    await expect(notes.locator('sup')).toHaveText([words])
    await button(page, '預覽').click()
    await expectMarks(notes, words, true, true)
    await expect(notes.locator('mark')).toHaveText([words])
    await expect(notes.locator('u')).toHaveCSS('text-decoration-line', 'underline')
    await expect(notes.locator('sup')).toHaveCSS('vertical-align', 'super')
    await button(page, '編輯').click()
    await button(page, '匯出').click()
    const download = page.waitForEvent('download')
    await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
    const file = info.outputPath('workshop-format.html')
    await (await download).saveAs(file)
    const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
    try {
      await reader.route(/^https?:/, (route) => route.abort())
      const exported = await reader.newPage()
      await exported.goto(pathToFileURL(file).href)
      const paragraph = exported.locator('p').filter({ hasText: fullText })
      await expect(paragraph).toHaveText(fullText)
      await expectMarks(paragraph, words, true, true)
      await expect(paragraph.locator('s')).toHaveText([words])
      await expect(paragraph.locator('mark')).toHaveText([words])
      await expect(paragraph.locator('u')).toHaveText([words])
      await expect(paragraph.locator('u')).toHaveCSS('text-decoration-line', 'underline')
      await expect(paragraph.locator('sup')).toHaveText([words])
      await expect(paragraph.locator('sup')).toHaveCSS('vertical-align', 'super')
      await expect(exported.getByRole('listitem')).toHaveText(['領取工具', '核對作品'])
    } finally {
      await reader.close()
    }
    expect(errors).toEqual([])
  })

  test('English SDK keyboard and toolbar toggle each format independently inside a heading', async ({
    page,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html')
    const title = page.frameLocator('iframe[title="Canvas"]').locator('h1[data-sigil-id="heading"]')
    await startEditing(page, title)
    await selectText(page, 15)
    for (let i = 0; i < 'agenda'.length; i++) await page.keyboard.press('Shift+ArrowLeft')
    const bold = controls(page, true).getByRole('button', { name: 'Bold', exact: true })
    const italic = controls(page, true).getByRole('button', { name: 'Italic', exact: true })
    const strike = controls(page, true).getByRole('button', { name: 'Strikethrough', exact: true })
    await expect(strike).toHaveAttribute('aria-pressed', 'false')
    await expect(bold).toHaveAttribute('aria-keyshortcuts', 'Control+b Meta+b')
    await expect(italic).toHaveAttribute('aria-keyshortcuts', 'Control+i Meta+i')
    await page.keyboard.press('ControlOrMeta+b')
    await expectSelection(title, 'agenda')
    await page.keyboard.press('Tab')
    await expect(controls(page, true).getByRole('button', { name: 'Done editing' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(bold).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(italic).toBeFocused()
    await page.keyboard.press('Space')
    await expectMarks(title, 'agenda', true, true)
    await expectSelection(title, 'agenda')
    await picture(page, info, 'sdk-inline-format')
    await page.keyboard.press('ControlOrMeta+b')
    await expectMarks(title, 'agenda', false, true)
    await expectSelection(title, 'agenda')
    await expect(bold).toHaveAttribute('aria-pressed', 'false')
    await expect(italic).toHaveAttribute('aria-pressed', 'true')
    await italic.click()
    await expectMarks(title, 'agenda', false, false)
    const highlight = controls(page, true).getByRole('button', {
      name: 'Highlight text',
      exact: true,
    })
    await highlight.click()
    await expect(title.locator('mark')).toHaveText('agenda')
    await expectSelection(title, 'agenda')
    await highlight.click()
    await expect(title.locator('mark')).toHaveCount(0)
    await expect(title).toHaveText('Workshop agenda')
    const underline = controls(page, true).getByRole('button', { name: 'Underline', exact: true })
    for (const mark of [bold, italic, underline, strike, highlight]) await mark.click()
    const clear = controls(page, true).getByRole('button', {
      name: 'Clear formatting',
      exact: true,
    })
    await clear.press('Space')
    await expect(title.locator('strong,em,u,s,mark')).toHaveCount(0)
    await expectSelection(title, 'agenda')
    await expect(clear).toBeHidden()
    await page.keyboard.press('ControlOrMeta+z')
    await expect(title.locator('strong,em,u,s,mark')).toHaveCount(5)
    await expectSelection(title, 'agenda')
    await expect(clear).toBeVisible()
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(title.locator('strong,em,u,s,mark')).toHaveCount(0)
    await expectSelection(title, 'agenda')
    expect(errors).toEqual([])
  })

  test('已加粗文字可只解除中間兩字，前後粗體與既有錨點都保留', async ({ page }) => {
    const { rows, errors } = await openListStudio(page, [
      {
        id: 'step-0',
        type: 'text',
        tagName: 'li',
        content: '請填寫',
        children: [
          {
            id: 'notice',
            type: 'text',
            tagName: 'strong',
            attributes: { id: 'allergens' },
            content: '餐點過敏註記',
          },
        ],
      },
    ])
    const note = rows.first().locator('#allergens')
    await startEditing(page, note)
    await selectText(page, 2, 4)
    await expect(controls(page).getByRole('button', { name: '粗體' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await page.keyboard.press('ControlOrMeta+b')
    await expect(note.locator('strong')).toHaveText(['餐點', '註記'])
    await expectSelection(note, '過敏')
    await expect(controls(page).getByRole('button', { name: '粗體' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await expect(rows.first()).toHaveText('請填寫餐點過敏註記')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(rows.first().locator('strong#allergens')).toHaveText('餐點過敏註記')
    await expectSelection(note, '過敏')
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(note.locator('strong')).toHaveText(['餐點', '註記'])
    await expectSelection(note, '過敏')
    expect(errors).toEqual([])
  })

  test('折疊游標按格式快捷鍵後，後續輸入維持一般文字', async ({ page }) => {
    const { notes, errors } = await openListStudio(page, ['核對時間'])
    await startEditing(page, notes)
    await selectText(page, 2)
    await expect(controls(page).getByRole('button', { name: '粗體' })).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+b')
    await page.keyboard.press('ControlOrMeta+i')
    await page.keyboard.insertText('流程')
    await expect(notes).toHaveText('活動流程說明')
    await expect(notes.locator('b,i,strong,em,[style*="font-"]')).toHaveCount(0)
    await button(page, '完成編輯').click()
    await expect(notes.locator('b,i,strong,em,[style*="font-"]')).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('既有文字連結可套用及清除格式，並保留網址和錨點', async ({ page }) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?named-link')
    const link = page.frameLocator('iframe[title="Canvas"]').locator('a[data-sigil-id="outbound"]')
    await startEditing(page, link)
    await selectText(page, 8, 15)
    await page.keyboard.press('ControlOrMeta+i')
    await expectMarks(link, 'details', false, true)
    await expectSelection(link, 'details')
    await controls(page, true).getByRole('button', { name: 'Bold', exact: true }).click()
    await expectMarks(link, 'details', true, true)
    await controls(page, true)
      .getByRole('button', { name: 'Clear formatting', exact: true })
      .click()
    await expectMarks(link, 'details', false, false)
    await expectSelection(link, 'details')
    await controls(page, true).getByRole('button', { name: 'Done editing', exact: true }).click()
    await expect(link).toHaveAttribute('href', '#fees')
    await expect(link).toHaveAttribute('name', 'old-registration')
    await expect(link).toHaveAttribute('id', 'registration')
    await expect(link).toHaveText('Sign-up details')
    expect(errors).toEqual([])
  })
})

test.describe('320px 觸控文字格式', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('清單反白後可觸控套用文字格式和重點標示，並保留可見的編輯畫布', async ({ page }, info) => {
    const { rows, errors } = await openListStudio(page, ['請先核對時間', '準時報到'])
    await startEditing(page, rows.first(), true)
    await selectText(page, 2, 4)
    const dock = controls(page)
    const format = dock.getByRole('button', { name: '文字格式', exact: true })
    await expect(format).toHaveAttribute('aria-expanded', 'false')
    await expect(dock.getByRole('button', { name: '斜體' })).toBeHidden()
    const frame = page.locator('iframe[title="編輯畫布"]')
    const collapsedHeight = (await frame.boundingBox())!.height
    await format.tap()
    await expect(format).toHaveAttribute('aria-expanded', 'true')
    await expectSelection(rows.first(), '核對')
    await expect(dock.getByRole('button', { name: '斜體' })).toBeVisible()
    await expectTouchActions(page, dock, [
      '完成編輯',
      '文字格式',
      '粗體',
      '斜體',
      '底線',
      '刪除線',
      '標示重點',
      '上標',
      '下標',
      '新增下一項',
      '加入連結',
      '取消編輯',
    ])
    await picture(page, info, 'compact-inline-format')
    const frameBox = (await frame.boundingBox())!,
      dockBox = (await dock.boundingBox())!
    expect(frameBox.y + frameBox.height).toBeLessThanOrEqual(dockBox.y + 1)
    expect(frameBox.height).toBeGreaterThan(100)
    await dock.getByRole('button', { name: '粗體' }).tap()
    await expectSelection(rows.first(), '核對')
    await dock.getByRole('button', { name: '斜體' }).tap()
    await expectMarks(rows.first(), '核對', true, true)
    await dock.getByRole('button', { name: '底線', exact: true }).tap()
    await expect(rows.first().locator('u')).toHaveText(['核對'])
    await dock.getByRole('button', { name: '刪除線' }).tap()
    await expect(rows.first().locator('s')).toHaveText(['核對'])
    await dock.getByRole('button', { name: '標示重點' }).tap()
    await expect(rows.first().locator('mark')).toHaveText(['核對'])
    const superscript = dock.getByRole('button', { name: '上標', exact: true })
    const subscript = dock.getByRole('button', { name: '下標', exact: true })
    await superscript.tap()
    await expect(rows.first().locator('sup')).toHaveText(['核對'])
    await subscript.tap()
    await expect(rows.first().locator('sup')).toHaveCount(0)
    await expect(rows.first().locator('sub')).toHaveText(['核對'])
    await expect(subscript).toHaveAttribute('aria-pressed', 'true')
    await expectSelection(rows.first(), '核對')
    const actions = await expectTouchActions(page, dock, [
      '完成編輯',
      '文字格式',
      '粗體',
      '斜體',
      '底線',
      '刪除線',
      '標示重點',
      '清除格式',
      '上標',
      '下標',
      '加入連結',
      '取消編輯',
    ])
    expect(actions.find(({ name }) => name === '清除格式')!.rect.y).toBe(
      actions.find(({ name }) => name === '底線')!.rect.y,
    )
    expect((await frame.boundingBox())!.height).toBeGreaterThan(100)
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('inline-scripts-320.png') })
    const clear = dock.getByRole('button', { name: '清除格式', exact: true })
    await clear.tap()
    await expect(rows.first().locator('strong,em,u,s,mark,sup,sub')).toHaveCount(0)
    await expect(clear).toBeHidden()
    await expectSelection(rows.first(), '核對')
    await expect(rows).toHaveText(['請先核對時間', '準時報到'])
    await format.tap()
    await expect(format).toHaveAttribute('aria-expanded', 'false')
    await expect(subscript).toBeHidden()
    await expectSelection(rows.first(), '核對')
    await expect
      .poll(async () => (await frame.boundingBox())!.height)
      .toBeCloseTo(collapsedHeight, 0)
    expect(errors).toEqual([])
  })
})
