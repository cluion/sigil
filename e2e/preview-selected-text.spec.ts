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
  })
}
