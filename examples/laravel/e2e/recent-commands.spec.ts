import { expect, test, type Locator } from '@playwright/test'
import { seedEditorPage } from './support/editor-page.js'

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 最近使用' : '桌面鍵盤最近使用', () => {
    test.use({
      viewport: touch ? { width: 320, height: 740 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('重開活動頁後可從最近清單再次執行指令，搜尋詞可沿用至完整清單', async ({ page }, info) => {
      const key = 'command-recents-' + (touch ? 'touch' : 'keyboard')
      const title = '週末陶作課'
      await seedEditorPage(page, key, {
        version: 1,
        meta: { title },
        root: {
          id: 'page',
          type: 'section',
          children: [{ id: 'title', type: 'text', tagName: 'h1', content: title }],
        },
      })
      const entry = page.getByRole('button', { name: '搜尋指令', exact: true })
      const dialog = page.getByRole('dialog', { name: '指令面板', exact: true })
      const search = dialog.getByRole('combobox', { name: '搜尋指令', exact: true })
      const recent = dialog.getByRole('button', { name: '最近使用', exact: true })
      const all = dialog.getByRole('button', { name: '所有指令', exact: true })
      const choices = dialog.getByRole('option')
      const history = page.getByRole('dialog', { name: '編輯歷程', exact: true })
      const replace = page.getByRole('dialog', { name: '尋找與取代', exact: true })
      const act = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      const run = async (id: string) => {
        const choice = dialog.locator(`[role=option][data-command-id="${id}"]`)
        await expect(choice).toHaveAttribute('aria-selected', 'true')
        if (touch) await choice.tap()
        else await search.press('Enter')
      }

      await act(entry)
      await expect(recent).toBeHidden()
      await search.fill('歷程')
      await run('edit-history')
      await expect(history).toBeVisible()
      await act(history.getByRole('button', { name: '關閉', exact: true }))
      await act(entry)
      await search.fill('尋找與取代')
      await run('find-replace')
      await expect(replace).toBeVisible()
      await act(replace.getByRole('button', { name: '取消', exact: true }))

      await page.reload()
      await act(entry)
      await expect(all).toHaveAttribute('aria-pressed', 'true')
      await expect(recent).toBeInViewport({ ratio: 1 })
      if (touch) expect((await recent.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await act(recent)
      await expect(search).toBeFocused()
      await expect(choices).toHaveCount(2)
      await expect(choices.first()).toHaveAttribute('data-command-id', 'find-replace')
      await expect(choices.last()).toHaveAttribute('data-command-id', 'edit-history')
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'command-recents-mobile' : 'command-recents-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await search.fill('History')
      await expect(choices).toHaveCount(1)
      await act(all)
      await expect(search).toHaveValue('History')
      await act(recent)
      await run('edit-history')
      await expect(history).toBeVisible()
      await act(history.getByRole('button', { name: '關閉', exact: true }))
      await act(entry)
      await act(recent)
      await expect(choices.first()).toHaveAttribute('data-command-id', 'edit-history')
      await expect(choices).toHaveCount(2)
    })
  })
}
