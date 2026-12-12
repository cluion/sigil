import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const doc: SigilDoc = {
  version: 1,
  root: {
    id: 'arrival-guide',
    type: 'section',
    children: [
      {
        id: 'locked-time',
        type: 'text',
        tagName: 'p',
        content: 'Locked opening time',
        locked: true,
      },
      { id: 'spacer', type: 'section', style: { 'min-height': '110vh' } },
      {
        id: 'admission',
        type: 'section',
        tagName: 'details',
        children: [
          { id: 'open', type: 'text', tagName: 'summary', content: 'Arrival instructions' },
          {
            id: 'notes',
            type: 'text',
            tagName: 'p',
            content: 'Admission closes at noon. Bring your ticket.',
          },
          { id: 'desk', type: 'text', tagName: 'p', content: 'Collect your badge at the desk.' },
        ],
      },
      { id: 'after', type: 'section', style: { 'min-height': '105vh' } },
    ],
  },
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function selectWord(target: Locator, word: string) {
  await target.evaluate((element, word) => {
    const text = element.firstChild!
    const start = text.textContent!.indexOf(word)
    element.ownerDocument.getSelection()!.setBaseAndExtent(text, start, text, start + word.length)
  }, word)
}

async function dragSelectWord(page: Page, target: Locator, word: string) {
  const positions = await target.evaluate((element, word) => {
    const text = element.firstChild!
    const start = text.textContent!.indexOf(word)
    const range = element.ownerDocument.createRange()
    range.setStart(text, start)
    range.setEnd(text, start + word.length)
    const line = range.getBoundingClientRect()
    const paragraph = element.getBoundingClientRect()
    return {
      start: line.left - paragraph.left + 1,
      end: line.right - paragraph.left - 1,
      y: line.top - paragraph.top + line.height / 2,
    }
  }, word)
  const box = (await target.boundingBox())!
  await page.mouse.move(box.x + positions.end, box.y + positions.y)
  await page.mouse.down()
  await page.mouse.move(box.x + positions.start, box.y + positions.y, { steps: 8 })
  await page.mouse.up()
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px SDK' : 'Desktop Studio', () => {
    test.use({
      viewport: touch ? { width: 320, height: 680 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('edits only the selected preview text and returns to the open disclosure', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      if (touch) {
        await page.goto('/fixtures/viewport-sdk.html?sections')
        await page.evaluate((children) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children })
        }, doc.root.children)
        await button(page, 'Mobile').tap()
      } else {
        await page.addInitScript(
          (draft) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(draft)),
          doc,
        )
        await page.goto('/activity/')
      }
      const text = (zh: string, en: string) => (touch ? en : zh)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(button(page, text('預覽', 'Preview')))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const action = button(page, text('編輯選取文字', 'Edit selected text'))
      const locked = canvas.locator('[data-sigil-id=locked-time]')
      await selectWord(locked, 'opening')
      await expect(action).toBeHidden()

      const disclosure = canvas.locator('details')
      const summary = disclosure.locator('summary')
      await (touch ? summary.tap() : summary.click())
      const notes = disclosure.locator('[data-sigil-id=notes]')
      await notes.scrollIntoViewIfNeeded()
      if (!touch) await notes.click()
      await notes.evaluate((element) => {
        const start = element.firstChild!
        const next = element.nextElementSibling!.firstChild!
        element.ownerDocument.getSelection()!.setBaseAndExtent(start, 10, next, 7)
      })
      await expect(action).toBeHidden()
      await notes.evaluate((el) => el.ownerDocument.getSelection()?.removeAllRanges())

      const readingTop = () => notes.evaluate((el) => el.getBoundingClientRect().top)
      const beforeSelection = await readingTop()
      if (touch) await selectWord(notes, 'noon')
      else await dragSelectWord(page, notes, 'noon')
      await expect
        .poll(() => notes.evaluate((el) => el.ownerDocument.getSelection()?.toString()))
        .toBe('noon')
      await expect(action).toHaveAccessibleDescription('noon')
      await expect.poll(readingTop).toBeCloseTo(beforeSelection, 0)
      await expect(action).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium' && touch)
        await page.screenshot({ path: info.outputPath('preview-text-selection-320.png') })
      const position = await readingTop()
      if (touch) await action.tap()
      else await page.keyboard.press('F2')

      const edit = canvas.locator('[data-sigil-id=notes][role=textbox]')
      await expect(edit).toBeFocused()
      await expect
        .poll(() => edit.evaluate((el) => el.ownerDocument.getSelection()?.toString()))
        .toBe('noon')
      await page.keyboard.insertText('four')
      await use(button(page, text('完成編輯', 'Done editing')))
      const resume = button(page, text('返回剛才的預覽', 'Resume preview'))
      await use(resume)
      await expect(resume).toBeHidden()
      await expect(disclosure).toHaveJSProperty('open', true)
      await expect(notes).toHaveText('Admission closes at four. Bring your ticket.')
      await expect(notes).toBeInViewport()
      await expect.poll(async () => Math.abs((await readingTop()) - position)).toBeLessThan(8)
      await expect(action).toBeHidden()
      if (!touch) {
        await dragSelectWord(page, notes, 'four')
        await expect(action).toHaveAccessibleDescription('four')
        await action.click()
        await expect(edit).toBeFocused()
        await page.keyboard.insertText('five')
        await page.keyboard.press('Escape')
        await use(resume)
        await expect(notes).toHaveText('Admission closes at four. Bring your ticket.')
      }
      expect(errors).toEqual([])
    })

    test('finds selected preview text from a locked paragraph and can edit another match', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const children = [
        doc.root.children![0]!,
        { id: 'editable-time', type: 'text', tagName: 'p', content: 'Confirm the opening time.' },
        { id: 'separate-words', type: 'text', tagName: 'p', content: 'Choose a time for opening.' },
      ]
      if (touch) {
        await page.goto('/fixtures/viewport-sdk.html?sections')
        await page.evaluate((children) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children })
        }, children)
      } else {
        await page.addInitScript(
          (draft) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(draft)),
          { ...doc, root: { ...doc.root, children } },
        )
        await page.goto('/activity/')
      }
      const text = (zh: string, en: string) => (touch ? en : zh)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(button(page, text('預覽', 'Preview')))
      const dialog = page.getByRole('dialog', { name: text('在預覽中搜尋', 'Find in preview') })
      const searchName = text('搜尋頁面文字', 'Search page text')
      const search = dialog.getByRole('searchbox', { name: searchName })
      await use(button(page, searchName))
      await search.fill('older query')
      await use(dialog.getByRole('button', { name: text('關閉', 'Close'), exact: true }))

      const frame = page.frameLocator('.sigil-canvas-iframe')
      const locked = frame.locator('[data-sigil-id=locked-time]')
      const phrase = 'opening time'
      if (touch) await selectWord(locked, phrase)
      else await dragSelectWord(page, locked, phrase)
      const find = button(page, text('搜尋選取文字', 'Find selected text'))
      await expect(find).toHaveAccessibleDescription(phrase)
      await expect(find).toBeInViewport({ ratio: 1 })
      await expect(button(page, text('編輯選取文字', 'Edit selected text'))).toBeHidden()
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('find-selected-text-320.png') })
      }
      if (touch) await find.tap()
      else await page.keyboard.press('ControlOrMeta+Shift+F')
      await expect(search).toBeFocused()
      await expect(search).toHaveValue(phrase)
      await expect(find).toBeHidden()
      const matches = dialog.locator('button[data-section-id]')
      const matchPhrase = dialog.getByRole('button', { name: text('比對完整片語', 'Match phrase') })
      await expect(matchPhrase).toHaveAttribute('aria-pressed', 'true')
      await expect(matches).toHaveCount(2)
      await expect(matches.locator('mark')).toHaveText([phrase, phrase])
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('find-selected-phrase-320.png') })
      }
      await use(matchPhrase)
      await expect(matchPhrase).toHaveAttribute('aria-pressed', 'false')
      await expect(matches).toHaveCount(3)
      await expect(matches.filter({ hasText: 'Choose a time for opening.' })).toBeVisible()
      await use(matchPhrase)
      await expect(matches).toHaveCount(2)
      await use(matches.filter({ hasText: 'Confirm the opening time.' }))
      const next = frame.locator('[data-sigil-id=editable-time]')
      await expect(next).toBeFocused()
      await use(button(page, text('編輯這處', 'Edit match')))
      await expect(next).toHaveAttribute('role', 'textbox')
      await expect(next).toBeFocused()
      expect(await next.evaluate((el) => el.ownerDocument.getSelection()?.toString())).toBe(phrase)
      await page.keyboard.insertText('arrival time')
      await use(button(page, text('返回搜尋結果', 'Back to results')))
      await expect(search).toHaveValue(phrase)
      await expect(matchPhrase).toHaveAttribute('aria-pressed', 'true')
      await expect(matches).toHaveCount(1)
      await expect(matches).toHaveText(/Locked opening time/)
      await expect(next).toHaveText('Confirm the arrival time.')
      await expect(locked).toHaveText('Locked opening time')
      expect(errors).toEqual([])
    })
  })
}
