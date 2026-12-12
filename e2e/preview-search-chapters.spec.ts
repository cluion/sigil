import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const draft: SigilDoc = {
  version: 1,
  root: {
    id: 'arrival-guide',
    type: 'section',
    children: [
      { id: 'intro', type: 'text', tagName: 'p', content: 'Keep your ticket handy.' },
      { id: 'arrival', type: 'text', tagName: 'h1', content: 'Arrival' },
      {
        id: 'morning',
        type: 'section',
        children: [
          { id: 'morning-title', type: 'text', tagName: 'h2', content: 'Check-in' },
          {
            id: 'hidden-title',
            type: 'text',
            tagName: 'h2',
            content: 'Internal heading',
            style: { display: 'none' },
          },
          ...Array.from({ length: 25 }, (_, id) => ({
            id: 'morning-' + id,
            type: 'text',
            tagName: 'p',
            content: 'Show your ticket at desk ' + (id + 1) + '.',
          })),
        ],
      },
      {
        id: 'afternoon',
        type: 'section',
        children: [
          { id: 'afternoon-title', type: 'text', tagName: 'h2', content: 'Check-in' },
          {
            id: 'afternoon-ticket',
            type: 'text',
            tagName: 'p',
            content: 'Show your ticket at reception.',
            locked: true,
          },
        ],
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px SDK' : 'Desktop Studio', () => {
    test.use({
      viewport: touch ? { width: 320, height: 680 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('jumps to the next section with results and keeps the full search', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const labels = (zh: string, en: string) => (touch ? en : zh)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      if (touch) {
        await page.goto('/fixtures/viewport-sdk.html?sections')
        await page.evaluate((children) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children })
        }, draft.root.children)
        await use(button('Mobile'))
      } else {
        await page.addInitScript(
          (draft) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(draft)),
          draft,
        )
        await page.goto('/activity/')
      }
      await use(button(labels('預覽', 'Preview')))
      await use(button(labels('搜尋頁面文字', 'Search page text')))
      const finder = page.getByRole('dialog', { name: labels('在預覽中搜尋', 'Find in preview') })
      const input = finder.getByRole('searchbox')
      const groups = finder.locator('.sigil-preview-sections-chapter-jump')
      const toggle = groups.locator('summary')
      await input.fill('ticket')
      await expect(finder.getByRole('status')).toHaveText(
        labels('找到 27 處文字', '27 text results'),
      )
      await expect(toggle).toHaveText(labels('跳到章節', 'Jump to section'))
      await use(toggle)
      await expect(groups.locator('button > span')).toHaveText([
        labels('未分章節', 'Outside sections'),
        labels('Arrival › Check-in（第 1 處）', 'Arrival › Check-in (section 1)'),
        labels('Arrival › Check-in（第 2 處）', 'Arrival › Check-in (section 2)'),
      ])
      await expect(groups.locator('button > small')).toHaveText([
        labels('1 處', '1 match'),
        labels('25 處', '25 matches'),
        labels('1 處', '1 match'),
      ])
      const lastChapter = groups.getByRole('button', { name: /第 2 處|section 2/ })
      if (touch && info.project.name === 'chromium') {
        await lastChapter.scrollIntoViewIfNeeded()
        await page.screenshot({ path: info.outputPath('preview-search-chapters-320.png') })
      }
      const result = finder.locator('button[data-section-id="afternoon-ticket"]')
      await expect(result).toHaveCount(0)
      await use(lastChapter)
      await expect(result).toBeFocused()
      await expect(result.locator('small')).toHaveText('Arrival · Check-in')
      await expect(lastChapter).toBeHidden()

      await input.fill('reception')
      await expect(toggle).toBeHidden()
      await expect(finder.getByRole('status')).toHaveText(labels('找到 1 處文字', '1 text result'))
      await input.fill('ticket')
      await use(toggle)
      await use(lastChapter)
      await use(result)
      await expect(finder).toBeHidden()
      const navigation = page.locator('.sigil-preview-search-navigation:not([hidden])')
      await expect(navigation.locator('.sigil-preview-search-count')).toHaveText('27 / 27')
      await use(button(labels('上一筆搜尋結果', 'Previous search result')))
      await expect(navigation.locator('.sigil-preview-search-count')).toHaveText('26 / 27')
      expect(errors).toEqual([])
    })
  })
}
