import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

function button(host: Page | Locator, name: string) {
  return host.getByRole('button', { name, exact: true })
}
const positionNames = {
  before: '同層之前',
  after: '同層之後',
  first: '容器內開頭',
  last: '容器內結尾',
} as const
type Position = keyof typeof positionNames
const positions: Position[] = ['before', 'after', 'first', 'last']

test('SDK reviews a batch after the destination changes and preserves each inserted block’s anchor', async ({
  page,
}, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&batch-blocks')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const root = frame.locator('[data-sigil-id="agenda"]')
  const before = await children(root)
  await button(page, 'Add in batch').press('Enter')
  const dialog = page.locator('dialog.sigil-block-batch-dialog')
  const search = dialog.getByRole('searchbox', { name: 'Search blocks to add' })
  const review = button(dialog, 'Review block order')
  const insert = button(dialog, 'Insert together')
  const preview = button(dialog, 'Preview layout')
  const returnToOrder = button(dialog, 'Back to block order')
  const position = dialog.getByRole('combobox', { name: 'Insertion position' })
  const previewFrame = dialog.locator('iframe')
  const previewContent = dialog.frameLocator('iframe').locator('body')
  await expect(search).toBeFocused()
  await expect(review).toBeDisabled()
  await search.fill('Note')
  await dialog.getByRole('checkbox', { name: 'Note', exact: true }).press('Space')
  await search.fill('Reminder')
  await dialog.getByRole('checkbox', { name: 'Reminder', exact: true }).press('Space')
  await expect(dialog.getByRole('status')).toHaveText('2 selected')
  await review.press('Enter')
  const selectInserted = dialog.getByRole('checkbox', { name: 'Select all inserted blocks' })
  await expect(selectInserted).not.toBeChecked()
  await selectInserted.press('Space')
  await button(dialog, 'Move Reminder up').press('Enter')
  const ordered = dialog.getByRole('listitem')
  await expect(ordered.first()).toContainText('Reminder')
  expect(await children(root)).toEqual(before)
  await expect(position).toHaveValue('last')
  await position.selectOption('first')
  await expect(dialog.getByText('Before Workshop agenda')).toBeVisible()
  await position.selectOption('last')
  await button(dialog, 'Edit selection').press('Enter')
  await expect(search).toHaveValue('Reminder')
  await expect(dialog.getByRole('checkbox', { name: 'Reminder', exact: true })).toBeChecked()
  await review.press('Enter')
  await preview.press('Enter')
  await button(dialog, 'Tablet').press('Enter')
  await expect(previewFrame).toHaveCSS('width', '768px')

  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.insert('agenda', { id: 'host-tail', type: 'text', content: 'Live update' })
  })
  await expect(insert).toBeDisabled()
  await expect(dialog.getByRole('alert')).toContainText('The insertion position changed')
  await expect(dialog.getByText('After Live update')).toBeVisible()
  await expect(previewContent).toContainText(/Reminder sample.*Notebook sample/s)
  if (info.project.name === 'chromium')
    await info.attach('sdk-batch-reconfirm-position', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await button(dialog, 'Confirm current position').press('Enter')
  await expect(insert).toBeEnabled()
  await expect(insert).toBeFocused()
  await expect(dialog).toHaveAccessibleName('Preview selected blocks')
  await expect(previewFrame).toHaveCSS('width', '768px')
  await returnToOrder.press('Enter')
  await expect(ordered.first()).toContainText('Reminder')
  await expect(dialog.getByText(/After.*Live update/)).toBeVisible()
  if (info.project.name === 'chromium')
    await info.attach('sdk-batch-block-review', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await preview.press('Enter')
  await expect(dialog).toHaveAccessibleName('Preview selected blocks')
  await expect(previewFrame).toHaveAttribute('sandbox', 'allow-same-origin')
  await button(dialog, 'Desktop').press('Enter')
  await expect(previewFrame).toHaveCSS('width', '960px')
  await expect(previewContent).toContainText(/Reminder sample.*Notebook sample/s)
  await expect(
    previewContent.getByText('Notebook sample', { exact: true }).locator('..'),
  ).toHaveCSS('padding-top', '24px')
  await button(dialog, 'Tablet').press('Enter')
  await expect(previewFrame).toHaveCSS('width', '768px')
  await button(dialog, 'Mobile').press('Enter')
  await expect(previewFrame).toHaveCSS('width', '375px')
  await expect(
    previewContent.getByText('Notebook sample', { exact: true }).locator('..'),
  ).toHaveCSS('padding-top', '8px')
  expect(await children(root)).toEqual([...before, 'host-tail'])
  if (info.project.name === 'chromium')
    await info.attach('sdk-batch-block-layout-preview', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await returnToOrder.press('Enter')
  await expect(preview).toBeFocused()
  await expect(previewFrame).toHaveCount(0)
  await button(dialog, 'Move Note up').press('Enter')
  await preview.press('Enter')
  await expect(previewContent).toContainText(/Notebook sample.*Reminder sample/s)
  await expect(button(dialog, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveAccessibleName('Review block order')
  await button(dialog, 'Move Reminder up').press('Enter')
  const duplicateReminder = button(dialog, 'Add another Reminder')
  await duplicateReminder.press('Enter')
  await expect(button(dialog, 'Add another Reminder (copy 2 of 2)')).toBeFocused()
  await button(dialog, 'Deselect Reminder (copy 2 of 2)').press('Enter')
  await expect(dialog.getByRole('status')).toHaveText('2 selected')
  await duplicateReminder.press('Enter')
  await button(dialog, 'Edit selection').press('Enter')
  const reminderCopies = dialog.getByRole('checkbox', { name: /Reminder.*2 copies selected/ })
  await expect(reminderCopies).toBeChecked()
  await reminderCopies.press('Space')
  await expect(dialog.getByRole('status')).toHaveText('1 selected')
  await dialog.getByRole('checkbox', { name: 'Reminder', exact: true }).press('Space')
  await review.press('Enter')
  await button(dialog, 'Move Reminder up').press('Enter')
  await duplicateReminder.press('Enter')
  await button(dialog, 'Move Note up').press('Enter')
  await expect(ordered).toHaveText([/Reminder.*copy 1 of 2/, /Note/, /Reminder.*copy 2 of 2/])
  if (info.project.name === 'chromium')
    await info.attach('sdk-batch-repeat-blocks', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await preview.press('Enter')
  await expect(previewContent).toContainText(/Reminder sample.*Notebook sample.*Reminder sample/s)
  await expect(selectInserted).toBeChecked()
  await insert.press('Enter')
  await expect(dialog).toBeHidden()
  const reminders = root.getByText('Arrive early', { exact: true }).locator('..')
  const note = root.getByText('Bring a notebook', { exact: true }).locator('..')
  await expect(reminders).toHaveCount(2)
  await expect(reminders.first()).toHaveAttribute('data-sigil-selected', '1')
  await expect(
    root.locator(':scope > :is([data-sigil-selected], [data-sigil-batch-selected])'),
  ).toHaveCount(3)
  await expect(note).toHaveAttribute('data-sigil-batch-selected', '1')
  const canvasSelection = page.getByRole('group', { name: 'Canvas selection', exact: true })
  await expect(canvasSelection.getByRole('status')).toHaveText('3 layers selected')
  await expect(button(canvasSelection, 'Layer actions')).toBeFocused()
  const nodeIds = [
    await reminders.first().getAttribute('data-sigil-id'),
    await note.getAttribute('data-sigil-id'),
    await reminders.last().getAttribute('data-sigil-id'),
  ]
  expect(new Set(nodeIds).size).toBe(3)
  expect(await children(root)).toEqual([...before, 'host-tail', ...nodeIds])
  await expect(reminders.first().getByRole('link', { name: 'Back to note' })).toHaveAttribute(
    'href',
    '#batch-note-anchor',
  )
  await expect(note.getByRole('link', { name: 'Back to note' })).toHaveAttribute(
    'href',
    '#batch-note-anchor-copy',
  )
  await expect(note.locator('[id="batch-note-anchor-copy"]')).toHaveText('Bring a notebook')
  await expect(reminders.last().getByRole('link', { name: 'Back to note' })).toHaveAttribute(
    'href',
    '#batch-note-anchor-copy-2',
  )
  await expect(reminders.last().locator('[id="batch-note-anchor-copy-2"]')).toHaveText(
    'Arrive early',
  )
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(note).toHaveCount(0)
  await expect(canvasSelection).toBeHidden()
  expect(await children(root)).toEqual([...before, 'host-tail'])

  await button(page, 'Add in batch').press('Enter')
  await dialog.getByRole('checkbox', { name: 'Note', exact: true }).press('Space')
  await dialog.getByRole('checkbox', { name: 'Protected block', exact: true }).press('Space')
  await review.press('Enter')
  await expect(selectInserted).not.toBeChecked()
  await selectInserted.press('Space')
  await insert.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText(
    'These blocks cannot be selected together here.',
  )
  expect(await children(root)).toEqual([...before, 'host-tail'])
  await selectInserted.press('Space')
  await insert.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(root.getByText('Protected content', { exact: true })).toBeVisible()
  await expect(note).toHaveAttribute('data-sigil-selected', '1')
  await expect(canvasSelection).toBeHidden()
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(note).toHaveCount(0)

  await button(page, 'Add in batch').press('Enter')
  await dialog.getByRole('checkbox', { name: 'Note', exact: true }).press('Space')
  await dialog.getByRole('checkbox', { name: 'Unavailable block', exact: true }).press('Space')
  await review.press('Enter')
  await preview.press('Enter')
  await expect(previewContent).toContainText(
    /Notebook sample.*Preview unavailable for Unavailable block/s,
  )
  await insert.press('Enter')
  await expect(dialog.getByRole('alert')).toHaveText(
    'Could not insert the blocks. Review the selection and position.',
  )
  expect(await children(root)).toEqual([...before, 'host-tail'])
  const sandboxDenial =
    "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
  expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
})

async function children(node: Locator) {
  return node
    .locator(':scope > [data-sigil-id]')
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-sigil-id')!))
}
function workspace(page: Page, touch: boolean) {
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const library = page.locator('.sigil-blocks-panel')
  const position = library.getByRole('combobox', { name: '插入位置' })
  const search = library.getByRole('searchbox', { name: '搜尋區塊' })
  const action = button(page.getByRole('toolbar', { name: '元件操作' }), '在此新增區塊')
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  const drawer = button(page, '圖層／設定')
  const settings = page.locator('[data-compact-panel="settings"]')
  async function use(control: Locator) {
    if (touch) await control.tap()
    else await control.press('Enter')
  }
  async function layer(path: string[], name: string) {
    if (touch) {
      if ((await drawer.getAttribute('aria-expanded')) !== 'true') await drawer.tap()
      if (!(await tree.isVisible())) await button(settings, '圖層').tap()
    } else if (!(await tree.isVisible())) await button(page, '頁面結構').press('Enter')
    for (const item of path) {
      const parent = tree.getByRole('treeitem', { name: item, exact: true })
      if ((await parent.getAttribute('aria-expanded')) === 'false') await parent.press('ArrowRight')
    }
    return tree.getByRole('treeitem', { name, exact: true })
  }
  async function select(path: string[], name: string) {
    await use(await layer(path, name))
    if (touch && (await drawer.getAttribute('aria-expanded')) === 'true')
      await button(settings, '關閉面板').tap()
  }
  async function open(expected: Position, allowed: Position[]) {
    await use(action)
    await expect(position).toBeFocused()
    await expect(position).toHaveValue(expected)
    const options = await position.locator('option').evaluateAll((nodes) =>
      nodes.map((option) => ({
        value: (option as HTMLOptionElement).value,
        label: (option as HTMLOptionElement).label,
      })),
    )
    expect(options).toEqual(allowed.map((value) => ({ value, label: positionNames[value] })))
    if (touch) {
      const bounds = (await position.boundingBox())!
      expect(Math.min(bounds.height, bounds.width)).toBeGreaterThanOrEqual(44)
      await expect
        .poll(() =>
          position.evaluate((el) => {
            const r = el.getBoundingClientRect()
            return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          }),
        )
        .toBe(true)
    }
  }
  return {
    frame,
    library,
    position,
    search,
    action,
    tree,
    settings,
    drawer,
    use,
    layer,
    select,
    open,
  }
}

for (const width of [1440, 375]) {
  const touch = width === 375
  test.describe(width + 'px 指定區塊插入位置', () => {
    test.use({ viewport: { width, height: touch ? 812 : 900 }, hasTouch: touch })

    test('連續插入兩種區塊，保留搜尋與順序，完成後可逐筆復原及重開', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: 720 })
      const w = workspace(page, touch)
      await page.goto('/activity/')
      const root = w.frame.locator('[data-sigil-id="activity-root"]')
      const section = w.frame.locator('#event-info')
      const originalRoot = await children(root)
      const originalInfo = await children(section)
      await w.select(['活動頁'], '活動資訊')
      await w.open('after', positions)
      const repeat = w.library.getByRole('checkbox', { name: '插入後繼續新增' })
      await expect(repeat).not.toBeChecked()
      if (touch) await repeat.locator('..').tap()
      else await repeat.press('Space')
      await expect(repeat).toBeChecked()
      await w.search.fill('折疊式 FAQ')
      const previewTrigger = button(w.library, '預覽 折疊式 FAQ')
      await w.use(previewTrigger)
      const preview = page.getByRole('dialog', { name: '區塊預覽' })
      await preview.getByRole('combobox', { name: '插入位置' }).selectOption('first')
      await w.use(button(preview, '插入並繼續新增'))
      await expect(preview).toBeHidden()
      await expect(previewTrigger).toBeFocused()
      await expect(w.search).toHaveValue('折疊式 FAQ')
      await expect(w.position).toHaveValue('after')
      await expect(
        w.library.getByRole('status').filter({ hasText: '插入於「折疊式 FAQ」之後' }),
      ).toBeVisible()
      const faq = section.locator(':scope > [data-faq-accordion]')
      await expect(faq).toHaveAttribute('data-sigil-selected', '1')
      const faqId = (await faq.getAttribute('data-sigil-id'))!
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'repeat-blocks-320' : 'repeat-blocks-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })

      await w.search.fill('活動流程')
      await w.use(button(w.library, '插入 活動流程'))
      const agenda = section.getByRole('heading', { name: '活動流程', exact: true }).locator('..')
      await expect(agenda).toHaveAttribute('data-sigil-selected', '1')
      const agendaId = (await agenda.getAttribute('data-sigil-id'))!
      const final = [faqId, agendaId, ...originalInfo]
      expect(await children(section)).toEqual(final)
      expect(await children(root)).toEqual(originalRoot)
      const done = button(w.library, '完成新增')
      await w.use(done)
      await expect(w.position).toBeHidden()

      async function tool(name: string) {
        if (!(await button(page, name).isVisible())) await w.use(button(page, '更多工具'))
        await w.use(button(page, name))
      }
      await tool('復原')
      expect(await children(section)).toEqual([faqId, ...originalInfo])
      await tool('復原')
      expect(await children(section)).toEqual(originalInfo)
      await tool('重做')
      await tool('重做')
      await tool('存檔')
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      expect(await children(section)).toEqual(final)
      expect(await children(root)).toEqual(originalRoot)
    })

    test('預覽並將 FAQ 插入活動資訊內，復原重做及重開後保留階層', async ({ page }, info) => {
      const w = workspace(page, touch)
      await page.goto('/activity/')
      const root = w.frame.locator('[data-sigil-id="activity-root"]')
      const section = w.frame.locator('#event-info')
      const originalRoot = await children(root),
        originalInfo = await children(section)
      await w.select(['活動頁'], '活動資訊')
      await w.open('after', positions)
      const destination = touch ? 'last' : 'first'
      const message = touch ? '插入「活動資訊」的結尾' : '插入「活動資訊」的開頭'
      const positionControl = await w.position.boundingBox()
      await w.search.fill('折疊式 FAQ')
      await expect(w.position).toHaveValue('after')
      if (info.project.name === 'chromium') {
        if (touch) await page.waitForTimeout(350)
        await info.attach('position-' + width, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      const trigger = button(w.library, '預覽 折疊式 FAQ')
      await w.use(trigger)
      const preview = page.getByRole('dialog', { name: '區塊預覽' })
      const previewPosition = preview.getByRole('combobox', { name: '插入位置' })
      const order = preview.getByRole('region', { name: '插入後順序' })
      const list = order.getByRole('listitem')
      await expect(previewPosition).toHaveValue('after')
      await expect(order).toBeInViewport({ ratio: 1 })
      await expect(order.getByText('在「活動頁」內', { exact: true })).toBeVisible()
      await expect(list).toHaveText([/前一個\s*活動資訊/, /新增\s*折疊式 FAQ/, /後一個\s*常見問題/])
      if (info.project.name === 'chromium') {
        await info.attach('placement-order-' + width, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      if (!touch) {
        await expect(button(preview, '桌面')).toBeFocused()
        for (let step = 0; step < 3; step++) await page.keyboard.press('Tab')
        await expect(previewPosition).toBeFocused()
      } else {
        await expect(previewPosition).toBeInViewport({ ratio: 1 })
        expect((await previewPosition.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
      await previewPosition.selectOption(destination)
      await expect(preview.getByText(message, { exact: true })).toBeVisible()
      await expect(order.getByText('在「活動資訊」內', { exact: true })).toBeVisible()
      await expect(list).toHaveText(
        touch
          ? [/前一個\s*參加對象/, /新增\s*折疊式 FAQ/]
          : [/新增\s*折疊式 FAQ/, /後一個\s*資訊標題/],
      )
      if (touch) await button(preview, '關閉').tap()
      else await previewPosition.press('Escape')
      await expect(preview).toHaveCount(0)
      await expect(trigger).toBeFocused()
      await expect(w.position).toHaveValue('after')
      await expect(w.search).toHaveValue('折疊式 FAQ')
      expect(await children(root)).toEqual(originalRoot)
      expect(await children(section)).toEqual(originalInfo)
      await w.use(trigger)
      await expect(previewPosition).toHaveValue('after')
      await previewPosition.selectOption(destination)
      await expect(preview.getByText(message, { exact: true })).toBeVisible()
      if (info.project.name === 'chromium') {
        if (touch) await page.waitForTimeout(350)
        await info.attach('placement-preview-' + width, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      expect(await children(section)).toEqual(originalInfo)
      const confirm = button(preview, '插入區塊')
      await expect(confirm).toHaveAccessibleDescription(message)
      await w.use(confirm)
      const faq = section.locator(':scope > [data-faq-accordion]')
      await expect(faq).toHaveAttribute('data-sigil-selected', '1')
      const id = (await faq.getAttribute('data-sigil-id'))!
      const expected = touch ? [...originalInfo, id] : [id, ...originalInfo]
      expect(await children(section)).toEqual(expected)
      expect(await children(root)).toEqual(originalRoot)
      await expect(faq.locator('summary').first()).toHaveText('需要自備工具嗎？')
      const undo = button(page, '復原'),
        redo = button(page, '重做'),
        more = button(page, '更多工具')
      if (touch && !(await undo.isVisible())) await more.tap()
      await w.use(undo)
      expect(await children(section)).toEqual(originalInfo)
      await expect(undo).toBeDisabled()
      await w.use(redo)
      expect(await children(section)).toEqual(expected)
      if (touch && (await undo.isVisible())) await more.tap()
      await w.use(button(page, '存檔'))
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      await expect(faq).toHaveAttribute('data-sigil-id', id)
      expect(await children(section)).toEqual(expected)
      expect(await children(root)).toEqual(originalRoot)
      await expect(w.frame.locator('a[href="#event-info"]')).toHaveText('查看活動資訊')
      const row = await w.layer(['活動頁', '活動資訊'], '折疊式 FAQ')
      const parent = w.tree.getByRole('treeitem', { name: '活動資訊', exact: true })
      expect(Number(await row.getAttribute('aria-level'))).toBe(
        Number(await parent.getAttribute('aria-level')) + 1,
      )
      await w.use(row)
      await expect(faq).toHaveAttribute('data-sigil-selected', '1')
      if (touch && (await w.drawer.getAttribute('aria-expanded')) === 'true')
        await button(w.settings, '關閉面板').tap()
      if (info.project.name === 'chromium') {
        if (touch) await page.waitForTimeout(350)
        await info.attach('inserted-' + width, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await info.attach('saved-structure', {
        body: JSON.stringify({
          destination,
          message,
          positionControl,
          originalRoot,
          originalInfo,
          expected,
          id,
        }),
        contentType: 'application/json',
      })
    })

    test('根層、空容器與葉節點提供對應位置，取消不寫入且同層之前順序正確', async ({
      page,
    }, info) => {
      const w = workspace(page, touch)
      await page.goto('/activity/')
      const root = w.frame.locator('[data-sigil-id="activity-root"]')
      const old = await children(root)
      await w.select([], '活動頁')
      await w.open('last', ['first', 'last'])
      await w.position.selectOption('first')
      await w.use(button(w.library, '取消'))
      await expect(w.action).toBeFocused()
      expect(await children(root)).toEqual(old)
      await expect(button(page, '存檔')).toBeDisabled()
      await w.open('last', ['first', 'last'])
      await w.position.selectOption('first')
      await w.search.fill('容器')
      await w.use(button(w.library, '插入 容器'))
      const empty = root.locator(':scope > [data-sigil-id]').first()
      await expect(empty).toHaveAttribute('data-sigil-selected', '1')
      const containerId = (await empty.getAttribute('data-sigil-id'))!
      expect(await children(root)).toEqual([containerId, ...old])
      expect(await children(empty)).toEqual([])
      await w.open('last', positions)
      await w.search.fill('文字')
      await w.use(button(w.library, '插入 文字'))
      const text = empty.locator(':scope > [data-sigil-id]').first()
      await expect(text).toHaveText('文字')
      await expect(text).toHaveAttribute('data-sigil-selected', '1')
      const textId = (await text.getAttribute('data-sigil-id'))!
      await w.open('after', ['before', 'after'])
      await w.position.selectOption('before')
      await w.search.fill('標題')
      await w.use(button(w.library, '插入 標題'))
      const heading = empty.getByRole('heading', { name: '標題', exact: true })
      await expect(heading).toHaveAttribute('data-sigil-selected', '1')
      const headingId = (await heading.getAttribute('data-sigil-id'))!
      expect(await children(empty)).toEqual([headingId, textId])
      expect(await children(root)).toEqual([containerId, ...old])
      await info.attach('contextual-positions', {
        body: JSON.stringify({
          containerId,
          headingId,
          textId,
          rootOrder: await children(root),
          childOrder: await children(empty),
        }),
        contentType: 'application/json',
      })
    })
  })
}

test.describe('320×568 區塊插入順序', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('短螢幕同時看得到前後圖層、區塊內容與確認操作', async ({ page }, info) => {
    const w = workspace(page, true)
    await page.goto('/activity/')
    await w.select(['活動頁'], '活動資訊')
    await w.open('after', positions)
    await w.search.fill('折疊式 FAQ')
    await button(w.library, '預覽 折疊式 FAQ').tap()
    const dialog = page.getByRole('dialog', { name: '區塊預覽' })
    const order = dialog.getByRole('region', { name: '插入後順序' })
    const confirm = button(dialog, '插入區塊')
    await expect(order).toBeInViewport({ ratio: 1 })
    await expect(order.getByRole('listitem')).toHaveCount(3)
    await expect(
      dialog
        .frameLocator('iframe[title="手機版面預覽"]')
        .getByRole('heading', { name: '常見問題' }),
    ).toBeInViewport({ ratio: 0.99 })
    await expect(confirm).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium')
      await info.attach('placement-order-320', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await dialog.getByRole('combobox', { name: '插入位置' }).selectOption('before')
    await expect(order.getByRole('listitem').last()).toHaveText(/後一個\s*活動資訊/)
    await confirm.tap()
    await expect(w.frame.locator('[data-faq-accordion] + #event-info')).toHaveCount(1)
  })
})

test('指定區塊插入位置時，拖到其他容器依滑鼠落點插入，於畫布外放開則取消拖放', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const w = workspace(page, false)
  await page.goto('/activity/')
  const section = w.frame.locator('#event-info')
  const title = w.frame.locator('[data-sigil-id="activity-title"]')
  const intro = title.locator('..')
  const original = await children(intro)
  const target = await children(section)
  await w.select(['活動頁'], '活動資訊')
  await w.open('after', positions)
  await w.position.selectOption('first')
  await w.search.fill('標題')
  const item = button(w.library, '插入 標題')
  const drag = async (x: number, y: number) => {
    const box = (await item.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(x, y, { steps: 20 })
    await page.mouse.up()
  }
  const toolbar = (await page.locator('.sigil-topbar').boundingBox())!
  await drag(toolbar.x + toolbar.width / 2, toolbar.y + toolbar.height / 2)
  await expect(w.position).toHaveValue('first')
  await expect(button(page, '存檔')).toBeDisabled()
  expect(await children(section)).toEqual(target)
  expect(await children(intro)).toEqual(original)
  await title.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await expect(title).toBeInViewport({ ratio: 1 })
  const box = (await title.boundingBox())!
  await drag(box.x + box.width / 2, box.y + box.height * 0.8)
  const inserted = title.locator('+ h2')
  await expect(inserted).toHaveText('標題')
  await expect(inserted).toHaveAttribute('data-sigil-selected', '1')
  const id = (await inserted.getAttribute('data-sigil-id'))!
  const expected = [...original]
  expected.splice(original.indexOf('activity-title') + 1, 0, id)
  expect(await children(intro)).toEqual(expected)
  expect(await children(section)).toEqual(target)
  await button(page, '復原').click()
  expect(await children(intro)).toEqual(original)
  expect(await children(section)).toEqual(target)
  await expect(button(page, '復原')).toBeDisabled()
  await info.attach('pointer-placement', {
    body: JSON.stringify({
      requested: 'activity-info:first',
      drop: 'activity-title:after',
      original,
      expected,
      target,
    }),
    contentType: 'application/json',
  })
})

test('桌面拖曳期間顯示圖層樹，取消可返回大綱，放開則在容器內選取新區塊', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const w = workspace(page, false)
  await page.goto('/activity/')
  const outline = button(page, '標題大綱')
  const library = page
    .locator('.sigil-workspace-rail')
    .getByRole('button', { name: '新增區塊', exact: true })
  const structure = button(page, '頁面結構')
  const section = w.frame.locator('#event-info')
  const inserted = section.locator(':scope > [data-faq-accordion]')
  const original = await children(section)
  const temporary = page.locator('.sigil-inspector-wrap[data-block-drop-layers]')
  const group = w.tree.getByRole('treeitem', { name: '活動資訊', exact: true })
  const canvas = page.locator('.sigil-canvas-iframe')
  await outline.click()
  await expect(outline).toHaveAttribute('aria-pressed', 'true')
  await library.click()
  await w.search.fill('折疊式 FAQ')
  const block = button(w.library, '插入 折疊式 FAQ')
  const pointer = page.locator('.sigil-drag-feedback')

  async function dragToLayer() {
    const { x, y, width, height } = (await block.boundingBox())!
    const previousCanvas = await canvas.boundingBox()
    await page.mouse.move(x + width / 2, y + height / 2)
    await page.mouse.down()
    await page.mouse.move(x + width / 2 + 10, y + height / 2)
    await expect(temporary.getByRole('tree', { name: '圖層', exact: true })).toBeVisible()
    await expect(block).toBeVisible()
    expect(await canvas.boundingBox()).toEqual(previousCanvas)
    await group.scrollIntoViewIfNeeded()
    const target = (await group.boundingBox())!
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 })
    await expect(group).toHaveAttribute('data-layer-drop', 'inside')
    await expect(pointer.locator('span')).toHaveText('放入「活動資訊」')
  }

  await dragToLayer()
  await expect(inserted).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(temporary).toHaveCount(0)
  await expect(pointer).toHaveCount(0)
  await expect(w.search).toHaveValue('折疊式 FAQ')
  expect(await children(section)).toEqual(original)
  await structure.click()
  await expect(outline).toHaveAttribute('aria-pressed', 'true')
  await library.click()
  await expect(w.search).toHaveValue('折疊式 FAQ')

  await dragToLayer()
  if (info.project.name === 'chromium')
    await info.attach('studio-block-to-layer', {
      contentType: 'image/png',
      body: await page.screenshot(),
    })
  await page.mouse.up()
  await expect(temporary).toHaveCount(0)
  await expect(pointer).toHaveCount(0)
  await expect(structure).toHaveAttribute('aria-expanded', 'true')
  await expect(inserted).toHaveAttribute('data-sigil-selected', '1')
  const id = (await inserted.getAttribute('data-sigil-id'))!
  await expect(w.tree.locator(`[role="treeitem"][data-layer-id="${id}"]`)).toBeFocused()
  expect(await children(section)).toEqual([...original, id])
  await expect(button(page, '返回標題大綱')).toBeVisible()
  await button(page, '復原').click()
  expect(await children(section)).toEqual(original)
})
