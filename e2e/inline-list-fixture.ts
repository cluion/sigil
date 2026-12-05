import { expect, type Page, type Locator } from '@playwright/test'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

export async function openListStudio(page: Page, entries: readonly (string | ComponentNode)[]) {
  const errors = await prepareDemo(page)
  await page.addInitScript((values) => {
    const key = 'sigil-demo-activity-v1'
    if (localStorage.getItem(key)) return
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 1,
        root: {
          id: 'program',
          type: 'section',
          children: [
            {
              id: 'steps',
              type: 'section',
              tagName: 'ol',
              children: values.map((item, i) =>
                typeof item === 'string'
                  ? { id: 'step-' + i, type: 'text', tagName: 'li', content: item }
                  : item,
              ),
            },
            { id: 'notes', type: 'text', tagName: 'p', content: '活動說明' },
          ],
        },
      }),
    )
  }, entries)
  await page.goto('/activity/')
  const canvas = page.frameLocator('iframe[title="編輯畫布"]')
  return {
    rows: canvas.locator('ol[data-sigil-id="steps"] > li'),
    notes: canvas.locator('p[data-sigil-id="notes"]'),
    errors,
  }
}

export async function startEditing(page: Page, row: Locator, touch = false) {
  const box = (await row.boundingBox())!
  const x = box.x + 8,
    y = box.y + box.height / 2
  if (touch) {
    await page.touchscreen.tap(x, y)
    await button(page, '編輯文字').tap()
  } else await page.mouse.dblclick(x, y)
  await expect(row).toBeFocused()
  await expect(row).toHaveJSProperty('isContentEditable', true)
}

export async function selectText(page: Page, start: number, end = start) {
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('ArrowLeft')
  for (let i = 0; i < start; i++) await page.keyboard.press('ArrowRight')
  for (let i = start; i < end; i++) await page.keyboard.press('Shift+ArrowRight')
}

export async function expectCaret(row: Locator, offset: number) {
  await expect(row).toBeFocused()
  await expect
    .poll(() =>
      row.evaluate((el) => {
        const sel = el.ownerDocument.getSelection()
        if (!sel?.rangeCount || !sel.isCollapsed || !el.contains(sel.anchorNode)) return null
        const prefix = sel.getRangeAt(0).cloneRange()
        prefix.setStart(el, 0)
        return prefix.toString().length
      }),
    )
    .toBe(offset)
}

export async function expectTouchActions(page: Page, group: Locator, names: string[]) {
  const actions = await group.getByRole('button').evaluateAll((buttons) =>
    buttons.map((el) => ({
      name: el.getAttribute('aria-label') || el.textContent,
      rect: el.getBoundingClientRect().toJSON() as DOMRect,
    })),
  )
  expect(actions.map((a) => a.name)).toEqual(names)
  const viewport = page.viewportSize()!
  for (const [i, { rect }] of actions.entries()) {
    expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44)
    expect(rect.x).toBeGreaterThanOrEqual(0)
    expect(rect.y).toBeGreaterThanOrEqual(0)
    expect(rect.right).toBeLessThanOrEqual(viewport.width)
    expect(rect.bottom).toBeLessThanOrEqual(viewport.height)
    for (const { rect: earlier } of actions.slice(0, i))
      expect(
        rect.left >= earlier.right ||
          rect.top >= earlier.bottom ||
          rect.right <= earlier.left ||
          rect.bottom <= earlier.top,
      ).toBe(true)
  }
  return actions
}
