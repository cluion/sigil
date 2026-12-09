import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'
import { workshopRegistration } from './mixed-content'

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

const original = '上午場次已滿，下午場次請閱讀'

async function expectSelection(element: Locator, start: number) {
  await expect
    .poll(() =>
      element.evaluate((node) => {
        const doc = node.ownerDocument
        const selection = doc.getSelection()
        return {
          words: selection?.toString(),
          start: selection?.rangeCount && selection.getRangeAt(0).startOffset,
          editing:
            node.contains(doc.activeElement) &&
            (doc.activeElement as HTMLElement).isContentEditable,
        }
      }),
    )
    .toEqual({ words: '場次', start, editing: true })
}

async function openOccurrence(page: Page, tag: 'strong' | 'a') {
  const errors = await prepareDemo(page)
  const doc = workshopRegistration()
  const source = doc.root.children!.find((node) => node.id === 'instructions')!
  doc.root.children![0]!.attributes = { id: 'registration' }
  source.content = original
  await page.addInitScript((seed) => {
    if (!localStorage.getItem('sigil-demo-activity-v1'))
      localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(seed))
  }, doc)
  await page.goto('/activity/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  async function showTool(name: string) {
    const tool = button(name)
    if (!(await tool.isVisible())) await button('更多工具').tap()
    return tool
  }
  await (await showTool('尋找與取代')).tap()
  const find = page.getByRole('dialog', { name: '尋找與取代' })
  await find.getByRole('searchbox').fill('場次')
  await find.getByRole('listbox').getByRole('option').nth(1).tap()
  await find.getByRole('button', { name: '在畫布編輯', exact: true }).tap()
  const paragraph = page
    .frameLocator('iframe[title="編輯畫布"]')
    .locator('[data-sigil-id=instructions]')
  const changed = paragraph.locator(
    tag + ':not([data-sigil-id=deadline],[data-sigil-id=terms-link])',
  )
  async function expectOriginalChildren() {
    await expect(paragraph).toHaveText(original + '參加須知（週五截止）')
    const link = paragraph.locator('a[data-sigil-id=terms-link]')
    await expect(link).toHaveText('參加須知')
    await expect(link).toHaveAttribute('href', '#terms')
    await expect(paragraph.locator('strong[data-sigil-id=deadline]')).toHaveText('（週五截止）')
  }
  async function expectApplied() {
    await expectOriginalChildren()
    await expect(changed).toHaveText('場次')
    if (tag === 'a') await expect(changed).toHaveAttribute('href', '#registration')
    const before = await changed.evaluate((node) => {
      const range = node.ownerDocument.createRange()
      range.selectNodeContents(node.parentElement!)
      range.setEndBefore(node)
      return range.toString()
    })
    expect(before).toBe(original.slice(0, original.lastIndexOf('場次')))
  }
  async function saveAndReload() {
    await button('存檔').tap()
    await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
      '活動頁已儲存到此瀏覽器。',
    )
    const saved = await page.evaluate(
      () => JSON.parse(localStorage.getItem('sigil-demo-activity-v1')!) as SigilDoc,
    )
    expect(
      saved.root.children!.find((node) => node.id === 'instructions')!.children!.slice(-2),
    ).toEqual(source.children)
    await page.reload()
    await expectApplied()
    expect(errors).toEqual([])
  }
  await expectSelection(paragraph, original.lastIndexOf('場次'))
  return {
    button,
    showTool,
    paragraph,
    changed,
    expectOriginalChildren,
    expectApplied,
    saveAndReload,
  }
}

test('將命中的第二處前導文字加粗，復原與重做能繼續編輯同一處', async ({ page }) => {
  const ui = await openOccurrence(page, 'strong')
  await ui.button('粗體').tap()
  await expectSelection(ui.changed, 0)
  await ui.expectApplied()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(ui.changed).toHaveCount(0)
  await ui.expectOriginalChildren()
  await expectSelection(ui.paragraph, original.lastIndexOf('場次'))
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await ui.expectApplied()
  await expectSelection(ui.changed, 0)
  await ui.button('完成編輯').tap()
  await ui.saveAndReload()
})

test('替命中前導文字加入連結，取消還原選取，套用與單步復原均保留原有連結', async ({ page }) => {
  const ui = await openOccurrence(page, 'a')
  await ui.button('加入連結').tap()
  const dialog = page.getByRole('dialog', { name: '加入連結', exact: true })
  const address = dialog.getByRole('textbox', { name: '連結網址', exact: true })
  await expect(address).toBeFocused()
  await dialog.getByRole('button', { name: '取消', exact: true }).tap()
  await expectSelection(ui.paragraph, original.lastIndexOf('場次'))
  await ui.button('加入連結').tap()
  await address.fill('#registration')
  await dialog.getByRole('button', { name: '套用', exact: true }).tap()
  await expect(ui.changed).toHaveAttribute('data-sigil-selected', '1')
  await expect(
    page
      .getByRole('toolbar', { name: '元件操作' })
      .getByRole('button', { name: '編輯文字', exact: true }),
  ).toBeFocused()
  await ui.expectApplied()
  await (await ui.showTool('復原')).tap()
  await expect(ui.changed).toHaveCount(0)
  await ui.expectOriginalChildren()
  const redo = await ui.showTool('重做')
  await expect(ui.button('復原')).toBeDisabled()
  await redo.tap()
  await ui.expectApplied()
  await ui.saveAndReload()
})

test('取消中間一處粗體後以 F2 返回，能繼續校對同一處', async ({ page }) => {
  const errors = await prepareDemo(page)
  const doc = workshopRegistration()
  const paragraph = doc.root.children!.find((node) => node.id === 'instructions')!
  paragraph.children!.find((node) => node.id === 'deadline')!.content =
    '春季梯次、夏季梯次、秋季梯次'
  await page.addInitScript((seed) => {
    localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(seed))
  }, doc)
  await page.goto('/activity/')
  await page.getByRole('button', { name: '更多工具', exact: true }).tap()
  await page.getByRole('button', { name: '尋找與取代', exact: true }).tap()
  const dialog = page.getByRole('dialog', { name: '尋找與取代' })
  const list = dialog.getByRole('listbox')
  const active = list.getByRole('option', { selected: true })
  await dialog.getByRole('searchbox').fill('梯次')
  await list.getByRole('option').nth(1).tap()
  await list.press('F2')
  const bold = page.getByRole('button', { name: '粗體', exact: true })
  await expect(bold).toHaveAttribute('aria-pressed', 'true')
  await bold.tap()
  await expect(bold).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('F2')
  await expect(list).toBeFocused()
  await expect(active).toHaveAttribute('aria-posinset', '2')
  await list.press('F2')
  await page.keyboard.insertText('體驗班')
  await page.keyboard.press('F2')
  await expect(list).toBeFocused()
  await expect(active).toContainText('秋季')
  const deadline = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="deadline"]')
  await expect(deadline).toHaveText('春季梯次、夏季體驗班、秋季梯次')
  await expect(deadline.locator('strong')).toHaveText(['春季梯次、夏季', '、秋季梯次'])
  expect(errors).toEqual([])
})
