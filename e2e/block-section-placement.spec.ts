import { expect, test, type Locator, type Page } from '@playwright/test'
import type { ComponentNode } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

const children: ComponentNode[] = [
  { id: 'morning', type: 'text', tagName: 'h2', content: 'Morning session' },
  { id: 'morning-details', type: 'text', tagName: 'p', content: 'Arrive by 9:00' },
  { id: 'materials', type: 'text', tagName: 'h3', content: 'Materials' },
  { id: 'materials-note', type: 'text', tagName: 'p', content: 'Paper and ink' },
  {
    id: 'afternoon',
    type: 'section',
    children: [
      { id: 'afternoon-heading', type: 'text', tagName: 'h2', content: 'Afternoon session' },
    ],
  },
]

async function installChapters(page: Page) {
  return page.evaluate((children) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const id = engine.getTree().id
    engine.update(id, { children })
    engine.select('morning')
    return id
  }, children)
}

const button = (host: Page | Locator, name: string) =>
  host.getByRole('button', { name, exact: true })
const childIds = (root: Locator) =>
  root
    .locator(':scope > [data-sigil-id]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-sigil-id')))

for (const mobile of [false, true]) {
  test.describe(mobile ? 'SDK 320 px' : 'Studio 鍵盤', () => {
    test.use({
      viewport: { width: mobile ? 320 : 1360, height: mobile ? 700 : 860 },
      hasTouch: mobile,
    })

    test('從章節標題預覽並插入區塊到小節後方', async ({ page }, info) => {
      await prepareDemo(page)
      await page.goto(mobile ? '/fixtures/viewport-sdk.html?sections&batch-blocks' : '/')
      const rootId = await installChapters(page)
      const original = children.map(({ id }) => id)
      const live = page.frameLocator('.sigil-canvas-iframe').locator(`[data-sigil-id="${rootId}"]`)
      const toolbar = page.getByRole('toolbar', { name: mobile ? 'Component actions' : '元件操作' })
      const use = (control: Locator) => (mobile ? control.tap() : control.press('Enter'))
      const add = button(toolbar, mobile ? 'Add block here' : '在此新增區塊')
      if (!(await add.isVisible()))
        await use(button(toolbar, mobile ? 'More component actions' : '更多元件操作'))
      await use(add)
      const library = page.locator('.sigil-blocks-panel')
      const positionName = mobile ? 'Insertion position' : '插入位置'
      const position = library.getByRole('combobox', { name: positionName })
      await expect(position).toHaveValue('after')
      await expect(position.locator('option[value="section-end"]')).toHaveText(
        mobile ? 'End of section' : '章節結尾',
      )
      await position.selectOption('section-end')
      await use(button(library, mobile ? 'Preview Note' : '預覽 分隔線'))
      const preview = page.getByRole('dialog', {
        name: mobile ? 'Block preview' : '區塊預覽',
        exact: true,
      })
      await expect(preview.getByRole('combobox', { name: positionName })).toHaveValue('section-end')
      await use(button(preview, mobile ? 'Preview in page' : '在頁面預覽'))
      const incoming = preview.frameLocator('iframe').locator('[data-sigil-incoming-block]')
      await expect(incoming.locator('xpath=preceding-sibling::*[1]')).toHaveText('Paper and ink')
      await expect(incoming.locator('xpath=following-sibling::*[1]')).toHaveText(
        'Afternoon session',
      )
      await use(button(preview, mobile ? 'Before insertion' : '插入前'))
      await expect(incoming).toHaveCount(0)
      await expect(preview.frameLocator('iframe').locator('[data-sigil-preview-focus]')).toHaveText(
        'Paper and ink',
      )
      await use(button(preview, mobile ? 'After insertion' : '插入後'))
      await expect(incoming).toHaveCount(1)
      await expect.poll(() => childIds(live)).toEqual(original)
      if (mobile && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('insert-at-section-end-320.png'),
          animations: 'disabled',
        })
      await use(button(preview, mobile ? 'Insert block' : '插入區塊'))
      await expect(preview).toBeHidden()
      const inserted = live.locator('[data-sigil-id="materials-note"] + [data-sigil-id]')
      if (mobile) await expect(inserted).toContainText('Bring a notebook')
      else await expect(inserted).toHaveRole('separator')
      await expect(inserted).toHaveAttribute('data-sigil-selected', '1')
      await expect(inserted.locator('xpath=following-sibling::*[1]')).toHaveAttribute(
        'data-sigil-id',
        'afternoon',
      )
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect.poll(() => childIds(live)).toEqual(original)
    })
  })
}

test('暫存批次的章節結尾位置，重新整理後先核對已變動的章節界線', async ({ page }) => {
  await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&batch-blocks&workspace-session=section-end')
  const rootId = await installChapters(page)
  const live = page.frameLocator('.sigil-canvas-iframe').locator(`[data-sigil-id="${rootId}"]`)
  await button(page, 'Add in batch').press('Enter')
  const dialog = page.locator('dialog.sigil-block-batch-dialog')
  await dialog.getByRole('checkbox', { name: 'Note', exact: true }).press('Space')
  await dialog.getByRole('checkbox', { name: 'Reminder', exact: true }).press('Space')
  await button(dialog, 'Review block order').press('Enter')
  await button(dialog, 'Choose insertion target').press('Enter')
  await button(dialog, 'Use selection').press('Enter')
  const position = dialog.getByRole('combobox', { name: 'Insertion position' })
  await position.selectOption('section-end')
  await button(dialog, 'Keep for later').press('Enter')
  await expect(dialog).toBeHidden()
  await page.reload()
  await installChapters(page)
  await page.evaluate((parentId) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.insert(
      parentId,
      { id: 'new-note', type: 'text', tagName: 'p', content: 'Extra note' },
      4,
    )
  }, rootId)
  await button(page, 'Continue batch (2)').press('Enter')
  await expect(position).toHaveValue('section-end')
  const insert = button(dialog, 'Insert together')
  await expect(insert).toBeDisabled()
  await expect(dialog.getByRole('alert')).toContainText('The insertion position changed.')
  await button(dialog, 'Confirm current position').press('Enter')
  await insert.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(live.locator('[data-sigil-id="new-note"] + *')).toContainText('Bring a notebook')
  await expect(
    live.locator('[data-sigil-id="afternoon"]').locator('xpath=preceding-sibling::*[1]'),
  ).toContainText('Arrive early')
})
