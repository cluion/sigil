import { expect, test, type Locator, type Page } from '@playwright/test'
import { prepareDemo } from './demo-fixture'

// Keep the event trace without injecting snapshot scripts into read-only preview frames.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

function button(host: Page | Locator, name: string) {
  return host.getByRole('button', { name, exact: true })
}

function listedIds(library: Locator) {
  return library
    .locator('.sigil-block-item')
    .evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.blockId))
}

const faq = '折疊式 FAQ'
const faqId = 'marketing-accordion-faq'

for (const touch of [false, true]) {
  const width = touch ? 375 : 1440
  test.describe(width + 'px 區塊庫', () => {
    test.use({ viewport: { width, height: touch ? 812 : 900 }, hasTouch: touch })

    test('從最近插入找回區塊，放在活動資訊內並單步復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const frame = page.frameLocator('.sigil-canvas-iframe')
      const root = frame.locator('[data-sigil-id="activity-root"]')
      const library = page.locator('.sigil-blocks-panel')
      const search = library.getByRole('searchbox', { name: '搜尋區塊' })
      const recent = library.getByRole('button', { name: /^最近插入/ })
      const pins = button(library, '只看已釘選')
      const faqItem = button(library, '插入 ' + faq)
      const undo = button(page, '復原')
      async function use(control: Locator) {
        if (touch) await control.tap()
        else await control.press('Enter')
      }
      async function openLibrary() {
        if (!(await search.isVisible())) await use(button(page, touch ? '區塊' : '新增區塊'))
      }
      async function closeDrawer() {
        if (touch && (await search.isVisible()))
          await button(page.locator('[data-compact-panel="blocks"]'), '關閉面板').tap()
      }
      await openLibrary()
      await expect(recent).toBeHidden()
      await search.fill('折疊式')
      await use(faqItem)
      const originalFaq = root.locator(':scope > [data-faq-accordion]')
      await expect(originalFaq).toHaveCount(1)
      const originalId = await originalFaq.getAttribute('data-sigil-id')
      await openLibrary()
      await search.fill('標題')
      const titleButton = button(library, '插入 標題')
      const headingId = (await titleButton.getAttribute('data-block-id'))!
      await use(titleButton)
      await closeDrawer()
      await use(button(page, '存檔'))
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      await expect(originalFaq).toHaveAttribute('data-sigil-id', originalId!)

      // Open the library from a selected section so that insertion has an explicit destination.
      const settings = page.locator('[data-compact-panel="settings"]')
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      if (touch) {
        await button(page, '圖層／設定').tap()
        if (!(await tree.isVisible())) await button(settings, '圖層').tap()
      } else if (!(await tree.isVisible())) await button(page, '頁面結構').press('Enter')
      const rootLayer = tree.getByRole('treeitem', { name: '活動頁', exact: true })
      if ((await rootLayer.getAttribute('aria-expanded')) === 'false')
        await rootLayer.press('ArrowRight')
      await use(tree.getByRole('treeitem', { name: '活動資訊', exact: true }))
      if (touch && (await settings.isVisible())) await button(settings, '關閉面板').tap()
      await use(button(page.getByRole('toolbar', { name: '元件操作' }), '在此新增區塊'))
      await library.getByRole('combobox', { name: '插入位置' }).selectOption('first')
      await use(recent)
      await expect.poll(() => listedIds(library)).toEqual([headingId, faqId])
      await expect(search).toHaveValue('')
      await use(pins)
      await expect(recent).toHaveAttribute('aria-pressed', 'false')
      await use(recent)
      await expect(pins).toHaveAttribute('aria-pressed', 'false')
      await expect.poll(() => listedIds(library)).toEqual([headingId, faqId])

      await use(button(library, '預覽 ' + faq))
      const preview = page.getByRole('dialog', { name: '區塊預覽' })
      await expect(preview.getByText('插入「活動資訊」的開頭', { exact: true })).toBeVisible()
      await use(button(preview, '關閉'))
      await expect.poll(() => listedIds(library)).toEqual([headingId, faqId])
      const section = frame.locator('#event-info')
      const innerFaq = section.locator(':scope > [data-faq-accordion]')
      await expect(innerFaq).toHaveCount(0)
      if (touch) {
        const boxes = []
        for (const control of [
          recent,
          faqItem,
          library.getByRole('combobox', { name: '插入位置' }),
        ]) {
          await expect(control).toBeInViewport({ ratio: 1 })
          const rect = (await control.boundingBox())!
          expect(Math.min(rect.height, rect.width)).toBeGreaterThanOrEqual(44)
          expect(rect.x).toBeGreaterThanOrEqual(0)
          expect(rect.x + rect.width).toBeLessThanOrEqual(width)
          boxes.push(rect)
        }
        await info.attach('recent-touch-controls', {
          contentType: 'application/json',
          body: JSON.stringify(boxes),
        })
      }
      if (info.project.name === 'chromium')
        await info.attach('recent-blocks-' + width, {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      if (touch) await faqItem.tap()
      else {
        await recent.press('ArrowDown')
        await expect(titleButton).toBeFocused()
        await page.keyboard.press('ArrowDown')
        await expect(faqItem).toBeFocused()
        await page.keyboard.press('Enter')
      }
      await expect(innerFaq).toHaveAttribute('data-sigil-selected', '1')
      await expect(section.locator(':scope > [data-sigil-id]').first()).toHaveAttribute(
        'data-faq-accordion',
        'true',
      )
      expect(await innerFaq.getAttribute('data-sigil-id')).not.toBe(originalId)
      await expect(originalFaq).toHaveAttribute('data-sigil-id', originalId!)
      if (touch && !(await undo.isVisible())) await button(page, '更多工具').tap()
      await use(undo)
      await expect(innerFaq).toHaveCount(0)
      await expect(undo).toBeDisabled()
      await expect(originalFaq).toHaveAttribute('data-sigil-id', originalId!)
      if (touch && (await undo.isVisible())) await button(page, '更多工具').tap()
      await openLibrary()
      if ((await recent.getAttribute('aria-pressed')) !== 'true') await use(recent)
      await expect.poll(() => listedIds(library)).toEqual([faqId, headingId])
      if (!touch) {
        await recent.press('Enter')
        await recent.press('Enter')
        await page.keyboard.press('ArrowDown')
        await expect(faqItem).toBeFocused()
        await page.keyboard.press('Enter')
        await expect(originalFaq).toHaveCount(2)
        await expect.poll(() => listedIds(library)).toEqual([faqId, headingId])
      }
      expect(errors).toEqual([])
    })
  })
}

test('英文最近清單可辨識兩份同名範本，更新後重插選定的新版', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?templates')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const library = page.locator('.sigil-blocks-panel')
  const recent = library.getByRole('button', { name: /^Recently inserted/ })
  const row = (id: string) =>
    library.locator('.sigil-block-row[data-block-id="template:' + id + '"]')
  const insert = (id: string) => row(id).locator('.sigil-block-item')
  await insert('morning').press('Enter')
  await insert('evening').press('Enter')
  await recent.press('Enter')
  await expect.poll(() => listedIds(library)).toEqual(['template:evening', 'template:morning'])
  for (const category of ['Evening', 'Morning']) {
    await expect(row(category.toLowerCase())).toContainText(category)
    await expect(insert(category.toLowerCase())).toHaveAccessibleDescription(category)
  }
  const background = (control: Locator) =>
    control.evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(await background(recent)).not.toBe(
    await background(library.locator('.sigil-blocks-pin-filter')),
  )
  const title = frame.getByRole('heading', { name: 'Workshop agenda' })
  const searchLayers = page.getByRole('searchbox', { name: 'Search layers' })
  await searchLayers.fill('Workshop agenda')
  await searchLayers.press('Enter')
  await page.locator('[data-command-id="save-as-template"]').first().press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Save as template' })
  await dialog.getByRole('radio', { name: 'Update existing template' }).check()
  await dialog.getByRole('combobox', { name: 'Template to update' }).selectOption('evening')
  await button(dialog, 'Update template').press('Enter')
  await button(dialog, 'Show in block library').press('Enter')
  await expect.poll(() => listedIds(library)).toEqual(['template:evening', 'template:morning'])
  if (info.project.name === 'chromium')
    await info.attach('recent-blocks-sdk', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await insert('evening').press('Enter')
  await expect(title).toHaveCount(2)
  await insert('morning').press('Enter')
  await expect(frame.getByText('Morning registration', { exact: true })).toHaveCount(2)
  await expect(frame.getByText('Evening registration', { exact: true })).toHaveCount(1)
  await expect.poll(() => listedIds(library)).toEqual(['template:morning', 'template:evening'])

  const host = page.locator('main')
  const widths = []
  for (const width of [1280, 320]) {
    if (width === 320) {
      await host.evaluate((el) => {
        el.style.width = '320px'
        el.style.marginInline = 'auto'
      })
      await expect(page.locator('.sigil-sdk-panels')).toHaveAttribute('data-compact', '')
    }
    const controls = []
    const box = (await library.boundingBox())!
    const hostBox = (await host.boundingBox())!
    expect(hostBox.width).toBe(width)
    for (const control of [
      recent,
      library.locator('.sigil-blocks-pin-filter'),
      library.getByRole('searchbox'),
      insert('morning'),
      row('morning').locator('.sigil-block-preview'),
      row('morning').locator('[data-block-pin]'),
    ]) {
      await control.scrollIntoViewIfNeeded()
      const rect = (await control.boundingBox())!
      expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44)
      expect(rect.x).toBeGreaterThanOrEqual(Math.max(box.x, hostBox.x) - 0.5)
      expect(rect.x + rect.width).toBeLessThanOrEqual(
        Math.min(box.x + box.width, hostBox.x + width) + 0.5,
      )
      expect(
        await control.evaluate((el) => {
          const r = el.getBoundingClientRect()
          return el.contains(
            el.ownerDocument.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
          )
        }),
      ).toBe(true)
      controls.push({ control: await control.getAttribute('class'), ...rect })
    }
    widths.push({ width, pane: box.width, controls })
    if (width === 320 && info.project.name === 'chromium')
      await info.attach('recent-blocks-sdk-320', {
        contentType: 'image/png',
        body: await host.screenshot({ animations: 'disabled' }),
      })
  }
  const expand = button(page, 'Expand block library')
  const collapse = button(page, 'Collapse block library')
  const sdkSearch = library.getByRole('searchbox')
  const settings = page.locator('.sigil-sdk-settings')
  const narrowPane = (await library.boundingBox())!
  await expand.press('Enter')
  await expect(collapse).toBeVisible()
  await expect(settings).toBeHidden()
  const expandedPane = (await library.boundingBox())!
  expect(expandedPane.width).toBeGreaterThanOrEqual(300)
  expect(expandedPane.width).toBeLessThanOrEqual(320)
  await sdkSearch.fill('Morning')
  await expect.poll(() => listedIds(library)).toEqual(['template:morning'])
  await sdkSearch.press('ArrowDown')
  await expect(insert('morning')).toBeFocused()
  if (info.project.name === 'chromium')
    await info.attach('recent-blocks-sdk-expanded-320', {
      contentType: 'image/png',
      body: await host.screenshot({ animations: 'disabled' }),
    })
  await page.keyboard.press('Escape')
  await expect(expand).toBeVisible()
  await expect(settings).toBeVisible()
  await expect.poll(async () => (await library.boundingBox())?.width).toBe(narrowPane.width)
  await expect(sdkSearch).toHaveValue('Morning')
  await expect(recent).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => listedIds(library)).toEqual(['template:morning'])
  await expand.press('Enter')
  await collapse.press('Enter')
  await expect(expand).toBeVisible()
  await expect(settings).toBeVisible()
  await sdkSearch.fill('')
  await button(page, 'Add block here').press('Enter')
  const position = library.getByRole('combobox', { name: 'Insertion position' })
  await expect(position).toHaveValue('after')
  const picker = (await library.boundingBox())!
  expect(picker.width).toBeGreaterThan(290)
  expect(picker.width).toBeLessThanOrEqual(320)
  const filter = library.getByRole('searchbox')
  await filter.fill('Evening')
  await expect.poll(() => listedIds(library)).toEqual(['template:evening'])
  await filter.press('ArrowDown')
  await expect(insert('evening')).toBeFocused()
  if (info.project.name === 'chromium')
    await info.attach('recent-blocks-sdk-placement-320', {
      contentType: 'image/png',
      body: await host.screenshot({ animations: 'disabled' }),
    })
  await page.keyboard.press('Enter')
  await expect(title).toHaveCount(3)
  await info.attach('sdk-widths', {
    contentType: 'application/json',
    body: JSON.stringify({ normal: widths, expanded: expandedPane.width, placement: picker.width }),
  })
  expect(errors).toEqual([])
})

test('在畫布外取消拖放不列入最近，實際放下才記錄並可再次插入', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  await button(page, '新增區塊').click()
  const library = page.locator('.sigil-blocks-panel')
  const recent = library.getByRole('button', { name: /^最近插入/ })
  const search = library.getByRole('searchbox', { name: '搜尋區塊' })
  await search.fill('標題')
  const item = button(library, '插入 標題')
  const id = await item.getAttribute('data-block-id')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const title = frame.locator('[data-sigil-id="activity-title"]')
  const root = frame.locator('[data-sigil-id="activity-root"]')
  async function dragTo(x: number, y: number) {
    const box = (await item.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(x, y, { steps: 20 })
    await page.mouse.up()
  }
  const bar = (await page.locator('.sigil-topbar').boundingBox())!
  await dragTo(bar.x + bar.width / 2, bar.y + bar.height / 2)
  await expect(recent).toBeHidden()
  await expect(button(page, '復原')).toBeDisabled()
  await title.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const target = (await title.boundingBox())!
  await dragTo(target.x + target.width / 2, target.y + target.height * 0.8)
  await expect(title.locator('+ h2')).toHaveText('標題')
  await expect(title.locator('+ h2')).toHaveAttribute('data-sigil-selected', '1')
  await search.fill('')
  await recent.click()
  await expect.poll(() => listedIds(library)).toEqual([id])
  await item.click()
  await expect(root.locator(':scope > h2').last()).toHaveText('標題')
  await expect.poll(() => listedIds(library)).toEqual([id])
  expect(errors).toEqual([])
})
