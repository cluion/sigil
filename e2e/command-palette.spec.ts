import { expect, test, type Locator } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

// Trace actions without injecting snapshot scripts into the scriptless preview frames.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const jumpPage: SigilDoc = {
  version: 1,
  root: {
    id: 'quick-layer-page',
    type: 'section',
    children: [
      {
        id: 'morning',
        type: 'section',
        name: '上午場',
        style: { 'min-height': '1100px' },
        children: [
          {
            id: 'morning-register',
            type: 'text',
            tagName: 'p',
            name: '報名資訊',
            content: '預約早場',
          },
        ],
      },
      {
        id: 'afternoon',
        type: 'section',
        name: '下午場',
        children: [
          {
            id: 'afternoon-register',
            type: 'text',
            tagName: 'p',
            name: '報名資訊',
            attributes: { id: 'afternoon-signup' },
            content: '預約晚場',
          },
        ],
      },
    ],
  },
}

test('Studio 從指令面板暫覽並確認同名圖層', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 820 })
  const errors = await prepareDemo(page)
  await page.addInitScript((doc) => {
    localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
  }, jumpPage)
  await page.goto('/activity/')
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const target = canvas.locator('#afternoon-signup')
  const marker = canvas.locator('[data-sigil-layer-preview]')
  const selected = canvas.locator('[data-sigil-selected="1"]')
  const scrollY = () => target.evaluate((el) => el.ownerDocument.defaultView!.scrollY)
  await expect(target).toBeAttached()
  await target.evaluate((el) => el.ownerDocument.defaultView!.scrollTo(0, 110))
  await expect.poll(scrollY).toBe(110)
  await expect(target).not.toBeInViewport()
  const before = await scrollY()
  await page.getByRole('button', { name: '搜尋指令', exact: true }).focus()
  await page.keyboard.press('Control+k')
  const dialog = page.getByRole('dialog', { name: '指令面板' })
  await expect(dialog).toBeVisible()
  const input = dialog.getByRole('combobox')
  await input.fill('@報名資訊')
  await expect(dialog.getByRole('button', { name: '圖層', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(input).toHaveAccessibleName('搜尋圖層')
  const results = dialog.getByRole('option', { name: '報名資訊', exact: true })
  await expect(results).toHaveCount(2)
  await expect(results.nth(0)).toHaveAccessibleDescription('上午場')
  await expect(results.nth(1)).toHaveAccessibleDescription('下午場 · #afternoon-signup')
  await input.press('ArrowDown')
  await expect(results.nth(1)).toHaveAttribute('aria-selected', 'true')
  const preview = page.getByRole('dialog', { name: '報名資訊', exact: true })
  await input.press('Alt+Enter')
  await expect(preview.getByRole('button', { name: '返回結果' })).toBeFocused()
  await expect(marker).toHaveAttribute('data-sigil-id', 'afternoon-register')
  await expect(selected).toHaveCount(0)
  await expect(target).toBeInViewport()
  await expect.poll(scrollY).toBeGreaterThan(before)
  const navigation = preview.getByRole('group', { name: '預覽結果' })
  await expect(navigation).toContainText('第 2／2 個')
  await expect(navigation.getByRole('button', { name: '下一個' })).toBeDisabled()
  await page.keyboard.press('ArrowUp')
  await expect(marker).toHaveAttribute('data-sigil-id', 'morning-register')
  await expect(navigation).toContainText('第 1／2 個')
  await expect(navigation.getByRole('button', { name: '上一個' })).toBeDisabled()
  await expect(selected).toHaveCount(0)
  await page.keyboard.press('ArrowDown')
  await expect(marker).toHaveAttribute('data-sigil-id', 'afternoon-register')
  await page.keyboard.press('Escape')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('報名資訊')
  await expect(results.nth(1)).toHaveAttribute('aria-selected', 'true')
  await expect(marker).toHaveCount(0)
  await expect.poll(scrollY).toBe(before)
  await input.press('Alt+Enter')
  await preview.getByRole('button', { name: '選取圖層' }).press('Enter')
  await expect(dialog).toBeHidden()
  await expect(preview).toBeHidden()
  await expect(marker).toHaveCount(0)
  await expect(target).toHaveAttribute('data-sigil-selected', '1')
  await expect(target).toBeInViewport()
  expect(errors).toEqual([])
})

test.describe('320 px 圖層快速定位', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })
  test('SDK 以觸控暫覽同名結果並確認選取', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate((doc) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, { children: doc.root.children })
    }, jumpPage)
    const entry = page.getByRole('button', { name: 'Search commands', exact: true })
    await entry.tap()
    const dialog = page.getByRole('dialog', { name: 'Command palette', exact: true })
    await dialog.getByRole('button', { name: 'Layers', exact: true }).tap()
    await expect(dialog.getByRole('status')).toHaveText('Search by layer name, text, or #anchor')
    const input = dialog.getByRole('combobox', { name: 'Search layers', exact: true })
    await expect(input).toBeFocused()
    await input.fill('預約晚場')
    const result = dialog.getByRole('option', { name: '報名資訊', exact: true })
    await expect(result).toHaveAccessibleDescription('下午場 · #afternoon-signup')
    await input.fill('#afternoon-signup')
    await expect(dialog.getByRole('status')).toHaveText('1 layer')
    await expect(result).toBeVisible()
    await input.fill('報名資訊')
    await expect(result).toHaveCount(2)
    await dialog.getByRole('button', { name: 'Preview location' }).tap()
    await result.nth(0).tap()
    const preview = page.getByRole('dialog', { name: '報名資訊', exact: true })
    const target = page.frameLocator('.sigil-canvas-iframe').locator('#afternoon-signup')
    const navigation = preview.getByRole('group', { name: 'Preview results' })
    await expect(navigation.getByRole('button', { name: 'Previous' })).toBeDisabled()
    await navigation.getByRole('button', { name: 'Next' }).tap()
    await expect(navigation).toContainText('2 of 2')
    await expect(navigation.getByRole('button', { name: 'Next' })).toBeDisabled()
    await expect(preview).toHaveAccessibleDescription('下午場 · #afternoon-signup')
    await expect(target).toHaveAttribute('data-sigil-layer-preview', '')
    await expect(target).not.toHaveAttribute('data-sigil-selected', '1')
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('palette-layer-preview-browse-320.png') })
    await preview.getByRole('button', { name: 'Back to results' }).tap()
    await expect(input).toHaveValue('報名資訊')
    await expect(result.nth(1)).toHaveAttribute('aria-selected', 'true')
    await expect(target).not.toHaveAttribute('data-sigil-layer-preview')
    await result.nth(1).tap()
    await preview.getByRole('button', { name: 'Select layer' }).tap()
    await expect(dialog).toBeHidden()
    await expect(preview).toBeHidden()
    await expect(target).toHaveAttribute('data-sigil-selected', '1')
    await expect(target).toBeInViewport()
    expect(errors).toEqual([])
  })
})

test('searches for a block from the canvas, previews it, then inserts from batch review', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/fixtures/viewport-sdk.html?sections&batch-blocks')
  const canvas = page.frameLocator('iframe[title="Canvas"]')
  const heading = canvas.getByRole('heading', { name: 'Morning session', exact: true })
  await expect(heading).toBeVisible()
  await page.evaluate(() => {
    const sdk = (window as unknown as { __sigil: SigilEditor }).__sigil
    sdk.engine.select('session-0')
    return sdk.runCommand('canvas-focus')
  })
  const library = page.locator('.sigil-sdk-blocks')
  await expect(library).toBeHidden()
  const toolbar = page.getByRole('button', { name: 'Search commands', exact: true })
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  const query = palette.getByRole('combobox', { name: 'Search commands' })
  const result = palette.getByRole('option', { name: 'Preview Note', exact: true })
  const preview = page.getByRole('dialog', { name: 'Block preview' })
  const batch = page.locator('.sigil-block-batch-dialog')
  const snapshot = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree())
  const before = await snapshot()
  await toolbar.press('Enter')
  await expect(result).toHaveCount(0)
  await query.fill('block')
  await expect(result).toBeVisible()
  await result.click()
  await expect(preview.getByText('Insert after Morning session', { exact: true })).toBeVisible()
  const position = preview.getByRole('combobox', { name: 'Insertion position' })
  await position.selectOption('before')
  await preview.getByRole('button', { name: 'Tablet', exact: true }).press('Enter')
  await preview.getByRole('button', { name: 'Next result', exact: true }).press('Enter')
  await expect(preview).toHaveAccessibleDescription(/^Reminder/)
  await expect(preview.getByText('Insert before Morning session', { exact: true })).toBeVisible()
  await expect(position).toHaveValue('before')
  await expect(preview.locator('iframe')).toHaveCSS('width', '768px')
  expect(await snapshot()).toEqual(before)
  await preview.getByRole('button', { name: 'Back to search results', exact: true }).press('Enter')
  const reminder = palette.getByRole('option', { name: 'Preview Reminder', exact: true })
  await expect(query).toBeFocused()
  await expect(query).toHaveValue('block')
  await expect(reminder).toHaveAttribute('aria-selected', 'true')
  await expect(reminder).toBeInViewport({ ratio: 1 })
  if (info.project.name === 'chromium')
    await page.screenshot({
      path: info.outputPath('block-search-restored-320.png'),
      animations: 'disabled',
    })
  await query.press('Enter')
  await expect(preview).toHaveAccessibleDescription(/^Reminder/)
  await preview.press('Escape')
  await expect(query).toHaveValue('block')
  await expect(reminder).toHaveAttribute('aria-selected', 'true')
  await query.press('Escape')
  await expect(toolbar).toBeFocused()

  await toolbar.press('Enter')
  await query.fill('Note')
  await expect(result).toHaveAttribute('aria-selected', 'true')
  await query.press('Enter')
  await expect(preview).toBeVisible()
  await expect(preview.getByText('Insert after Morning session', { exact: true })).toBeVisible()
  await expect(library).toBeHidden()
  await preview.getByRole('button', { name: 'Add to batch', exact: true }).press('Enter')
  await preview.getByRole('button', { name: 'Review batch (1)', exact: true }).press('Enter')
  await expect(preview).toBeHidden()
  await expect(batch).toHaveAccessibleName('Review block order')
  await expect(batch.getByRole('combobox', { name: 'Insertion position' })).toHaveValue('after')
  await expect(
    batch.getByText('After Morning session · Before Reserve a place', { exact: true }),
  ).toBeVisible()
  if (info.project.name === 'chromium')
    await page.screenshot({
      path: info.outputPath('block-command-batch-320.png'),
      animations: 'disabled',
    })
  await batch.getByRole('button', { name: 'Insert together', exact: true }).press('Enter')
  await expect(batch).toBeHidden()
  await expect(heading.locator('xpath=following-sibling::*[1]')).toContainText('Bring a notebook')
  await expect(library).toBeHidden()
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect(await snapshot()).toEqual(before)
})

test('Studio 從搜尋指令預覽並插入區塊，無選取時預設頁尾', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(() => {
    if (window === window.top) localStorage.setItem('sigil:pin:"sigil-block-pins":divider', '1')
  })
  await page.goto('/activity/')
  const trigger = page.getByRole('button', { name: '搜尋指令', exact: true })
  const palette = page.getByRole('dialog', { name: '指令面板' })
  const search = palette.getByRole('combobox', { name: '搜尋指令' })
  const library = page.locator('.sigil-blocks-panel')
  await expect(library).toBeHidden()
  await trigger.press('Enter')
  const pins = palette.getByRole('button', { name: '釘選區塊', exact: true })
  await pins.press('Enter')
  const pinnedSearch = palette.getByRole('combobox', { name: '搜尋釘選區塊' })
  await pinnedSearch.fill('分隔線')
  await pinnedSearch.press('Enter')
  const preview = page.getByRole('dialog', { name: '區塊預覽' })
  await preview.getByRole('button', { name: '返回搜尋結果', exact: true }).press('Enter')
  await expect(pins).toHaveAttribute('aria-pressed', 'true')
  await expect(pinnedSearch).toHaveValue('分隔線')
  await palette.getByRole('button', { name: '所有指令', exact: true }).press('Enter')
  await expect(search).toHaveValue('分隔線')
  await search.fill('分隔線')
  const result = palette.getByRole('option', { name: '預覽 分隔線', exact: true })
  await expect(result).toBeVisible()
  await search.press('Enter')
  await preview.getByRole('button', { name: '返回搜尋結果', exact: true }).press('Enter')
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('分隔線')
  await expect(result).toHaveAttribute('aria-selected', 'true')
  await search.press('Enter')
  const position = preview.getByRole('combobox', { name: '插入位置' })
  await expect(position).toHaveValue('last')
  const divider = page.frameLocator('.sigil-canvas-iframe').getByRole('separator')
  await expect(divider).toHaveCount(0)
  await preview.getByRole('button', { name: '插入區塊', exact: true }).press('Enter')
  await expect(divider).toHaveCount(1)
  expect(await divider.evaluate((el) => el.nextElementSibling === null)).toBe(true)
  await expect(library).toBeHidden()
})

test.describe('320 px 釘選區塊', () => {
  test.use({
    viewport: { width: 320, height: 740 },
    hasTouch: true,
  })

  test('SDK 從指令面板依釘選順序預覽，返回後保留範圍與查詢', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.addInitScript(() => {
      if (window !== window.top) return
      const ids = ['batch-reminder', 'batch-note', 'batch-protected']
      for (const id of ids) localStorage.setItem(`sigil:pin:"sigil-block-pins":${id}`, '1')
      localStorage.setItem('sigil:block-pin-order:"sigil-block-pins"', JSON.stringify(ids))
    })
    await page.goto('/fixtures/viewport-sdk.html?sections&batch-blocks')
    const heading = page
      .frameLocator('iframe[title="Canvas"]')
      .getByRole('heading', { name: 'Morning session', exact: true })
    await expect(heading).toBeVisible()
    await page.evaluate(() => {
      const sdk = (window as unknown as { __sigil: SigilEditor }).__sigil
      sdk.engine.select('session-0')
      return sdk.runCommand('canvas-focus')
    })
    const library = page.locator('.sigil-sdk-blocks')
    await expect(library).toBeHidden()
    await page.getByRole('button', { name: 'Search commands', exact: true }).tap()
    const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
    const scope = palette.getByRole('button', { name: 'Pinned blocks', exact: true })
    await scope.tap()
    const scopeButtons = palette.getByRole('group', { name: 'Command scope' }).getByRole('button')
    await expect
      .poll(() =>
        scopeButtons.evaluateAll(
          (buttons) => new Set(buttons.map((button) => button.getBoundingClientRect().top)).size,
        ),
      )
      .toBe(1)
    const lookup = palette.getByRole('combobox', { name: 'Search pinned blocks' })
    const rows = palette.getByRole('option')
    await expect
      .poll(() => rows.evaluateAll((items) => items.map((item) => item.getAttribute('aria-label'))))
      .toEqual(['Preview Reminder', 'Preview Note'])
    if (info.project.name === 'chromium') {
      await page.screenshot({ path: info.outputPath('pinned-block-palette-320.png') })
    }
    await lookup.fill('Note')
    const note = palette.getByRole('option', { name: 'Preview Note', exact: true })
    await note.tap()
    const preview = page.getByRole('dialog', { name: 'Block preview', exact: true })
    await expect(preview).toHaveAccessibleDescription(/^Note/)
    await expect(preview.getByText('Insert after Morning session', { exact: true })).toBeVisible()
    const inserted = heading.locator('xpath=following-sibling::*[1]')
    await expect(inserted).not.toContainText('Bring a notebook')
    await preview.getByRole('button', { name: 'Back to search results', exact: true }).tap()
    await expect(scope).toHaveAttribute('aria-pressed', 'true')
    await expect(lookup).toHaveValue('Note')
    await expect(note).toHaveAttribute('aria-selected', 'true')
    await note.tap()
    await preview.getByRole('button', { name: 'Add to batch', exact: true }).tap()
    await preview.getByRole('button', { name: 'Review batch (1)', exact: true }).tap()
    const batch = page.locator('dialog.sigil-block-batch-dialog')
    await batch.getByRole('button', { name: 'Edit selection', exact: true }).tap()
    await expect(batch.getByRole('combobox', { name: 'Block source', exact: true })).toHaveValue(
      'pinned',
    )
    await expect(batch.getByRole('searchbox', { name: 'Search blocks to add' })).toHaveValue('Note')
    await expect(batch.locator('li input[data-block-id="batch-note"]')).toBeChecked()
    await batch.getByRole('button', { name: 'Review block order', exact: true }).tap()
    await batch.getByRole('button', { name: 'Insert together', exact: true }).tap()
    await expect(inserted).toContainText('Bring a notebook')
    await expect(inserted.getByRole('link', { name: 'Back to note' })).toBeVisible()
    await expect(library).toBeHidden()
    expect(errors).toEqual([])
  })
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 最近指令' : '桌面鍵盤最近指令', () => {
    test.use({
      viewport: { width: touch ? 320 : 1360, height: touch ? 680 : 810 },
      hasTouch: touch,
    })

    test('可從空白清單直接重用最近指令', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const toolbar = page.getByRole('button', { name: 'Search commands', exact: true })
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      const entry = palette.getByRole('combobox', { name: 'Search commands' })
      const recent = palette.getByRole('button', { name: 'Recently used' })
      const all = palette.getByRole('button', { name: 'All commands' })
      const options = palette.getByRole('option')
      const result = palette.getByRole('option', { name: 'Find and replace', exact: true })
      const find = page.getByRole('dialog', { name: 'Find and replace' })

      await use(toolbar)
      await expect(recent).toBeHidden()
      await entry.fill('Find and replace')
      if (touch) await result.tap()
      else await entry.press('Enter')
      await expect(find).toBeVisible()
      await use(find.getByRole('button', { name: 'Cancel' }))
      await use(toolbar)
      await expect(entry).toBeFocused()
      await expect(entry).toHaveValue('')
      await expect(all).toHaveAttribute('aria-pressed', 'true')
      await expect(recent).toBeInViewport({ ratio: 1 })
      await expect(options.first()).toHaveAccessibleName('Find and replace')
      await expect(options.first()).toHaveAccessibleDescription(/Recently used/)
      await expect(options.first()).toHaveAttribute('aria-selected', 'true')
      await expect(options.first()).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'recent-command-320' : 'recent-command-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await use(recent)
      await expect(entry).toBeFocused()
      await expect(options).toHaveCount(1)
      await expect(result).toBeVisible()
      await use(all)
      if (touch) await options.first().tap()
      else await entry.press('Enter')
      await expect(find).toBeVisible()
      expect(errors).toEqual([])
    })
  })
}

test('Studio 從鍵盤固定指令，離開管理後可直接執行', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const trigger = page.getByRole('button', { name: '搜尋指令', exact: true })
  const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
  const search = palette.getByRole('combobox', { name: '搜尋指令' })
  const find = page.getByRole('dialog', { name: '尋找與取代', exact: true })

  await trigger.press('Enter')
  await palette.getByRole('button', { name: '管理固定指令', exact: true }).press('Enter')
  await expect(search).toBeFocused()
  await search.fill('尋找與取代')
  await search.press('Enter')
  await expect(palette.getByRole('option', { name: '尋找與取代' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(find).toBeHidden()
  await search.press('Escape')
  await expect(palette).toBeVisible()
  await expect(search).toHaveValue('尋找與取代')
  const quickPin = palette.getByRole('button', { name: '固定所選指令', exact: true })
  const quickUnpin = palette.getByRole('button', { name: '取消固定所選指令', exact: true })
  await expect(quickUnpin).toBeVisible()
  await search.press('Alt+Enter')
  await expect(quickPin).toBeVisible()
  await expect(search).toHaveValue('尋找與取代')
  await expect(search).toBeFocused()
  await expect(find).toBeHidden()
  await search.press('Alt+Enter')
  await expect(quickUnpin).toBeVisible()
  await search.fill('')
  await expect(palette.getByRole('option').first()).toHaveAccessibleName('尋找與取代')
  await search.press('Enter')
  await expect(find).toBeVisible()
  await find.getByRole('button', { name: '取消', exact: true }).press('Enter')
  await expect(page.getByRole('button', { name: '尋找與取代', exact: true })).toBeFocused()
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 縮寫搜尋' : '桌面相近拼字搜尋', () => {
    test.use({
      viewport: { width: touch ? 320 : 1360, height: touch ? 680 : 810 },
      hasTouch: touch,
    })

    test('找到有比對標示的指令並執行', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(touch ? '/fixtures/viewport-sdk.html' : '/activity/')
      const searchLabel = touch ? 'Search commands' : '搜尋指令'
      const trigger = page.getByRole('button', { name: searchLabel, exact: true })
      if (touch) await trigger.tap()
      else await trigger.press('Enter')
      const palette = page.getByRole('dialog', { name: touch ? 'Command palette' : '指令面板' })
      const query = palette.getByRole('combobox', { name: searchLabel })
      const commandLabel = touch ? 'Find and replace' : '尋找與取代'
      await query.fill(touch ? 'far' : 'find replcae')
      const command = palette.getByRole('option', { name: commandLabel, exact: true })
      await expect(command).toHaveAccessibleDescription(touch ? /Initials/ : /相近拼字/)
      await expect(command).toHaveAttribute('aria-selected', 'true')
      await expect(command).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'command-initials-320' : 'command-spelling-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      if (touch) await command.tap()
      else await query.press('Enter')
      await expect(palette).toBeHidden()
      await expect(page.getByRole('dialog', { name: commandLabel, exact: true })).toBeVisible()
      expect(errors).toEqual([])
    })
  })
}

test.describe('320 px 固定指令', () => {
  test.use({ viewport: { width: 320, height: 620 }, hasTouch: true })

  test('以觸控固定常用指令，重開後依工作區與目前選取列出', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    const workspace = '/fixtures/viewport-sdk.html?command-palette-scope=workshop'
    await page.goto(workspace)
    const trigger = page.getByRole('button', { name: 'Search commands', exact: true })
    const palette = page.getByRole('dialog', { name: 'Command palette' })
    const search = palette.getByRole('combobox', { name: 'Search commands' })
    const pins = palette.getByRole('button', { name: 'Pinned', exact: true })
    const manage = palette.getByRole('button', { name: 'Manage pins', exact: true })
    const done = palette.getByRole('button', { name: 'Done pinning', exact: true })
    const find = page.getByRole('dialog', { name: 'Find and replace' })
    const results = palette.getByRole('option')
    const heading = page
      .frameLocator('.sigil-canvas-iframe')
      .getByRole('heading', { name: 'Workshop agenda' })
    async function chooseHeading() {
      const rect = (await heading.boundingBox())!
      await page.touchscreen.tap(rect.x + rect.width / 2, rect.y + rect.height / 2)
      await expect(heading).toHaveAttribute('data-sigil-selected', '1')
    }

    await chooseHeading()
    await trigger.tap()
    await expect(pins).toBeHidden()
    await search.fill('Find and replace')
    const quickPin = palette.getByRole('button', { name: 'Pin selected command', exact: true })
    const quickUnpin = palette.getByRole('button', { name: 'Unpin selected command', exact: true })
    await expect(quickPin).toBeInViewport({ ratio: 1 })
    expect(Math.round((await quickPin.boundingBox())!.height)).toBeGreaterThanOrEqual(44)
    await quickPin.tap()
    await expect(quickUnpin).toBeInViewport({ ratio: 1 })
    await quickUnpin.tap()
    await expect(quickPin).toBeVisible()
    await quickPin.tap()
    await expect(search).toHaveValue('Find and replace')
    await expect(find).toBeHidden()
    await manage.tap()
    const label = 'Open component properties'
    await search.fill(label)
    const item = palette.getByRole('option', { name: label, exact: true })
    await item.tap()
    await expect(item).toHaveAttribute('aria-checked', 'true')
    await expect(palette).toBeVisible()
    await expect(find).toBeHidden()
    await expect(palette.getByRole('status')).toHaveText(`Pinned ${label}.`)
    await search.fill('')
    await done.tap()
    await pins.tap()
    await expect(results).toHaveCount(2)
    for (const control of [pins, manage, results.first(), results.last()]) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const bounds = (await control.boundingBox())!
      expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44 - 0.001)
    }
    if (info.project.name === 'chromium') {
      await info.attach('sdk-320-pinned-commands', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    }

    await page.reload()
    await trigger.tap()
    await pins.tap()
    await expect(results).toHaveCount(1)
    await expect(results).toHaveAccessibleName('Find and replace')
    await results.tap()
    await expect(find).toBeVisible()
    await find.getByRole('button', { name: 'Cancel' }).tap()
    await chooseHeading()
    await trigger.tap()
    await pins.tap()
    await expect(results).toHaveCount(2)
    await manage.tap()
    await palette.getByRole('option', { name: 'Open component properties' }).tap()
    await expect(results).toHaveCount(1)
    await expect(palette.getByRole('status')).toHaveText('Unpinned Open component properties.')

    await page.goto('/fixtures/viewport-sdk.html?command-palette-scope=separate-workshop')
    await trigger.tap()
    await expect(pins).toBeHidden()
    await page.goto(workspace)
    await chooseHeading()
    await trigger.tap()
    await pins.tap()
    await expect(results).toHaveCount(1)
    await expect(results).toHaveAccessibleName('Find and replace')
    expect(errors).toEqual([])
  })
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 固定排序' : '桌面固定排序', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 720 }, hasTouch: touch })

    test('重排固定指令後可直接從搜尋清單開頭使用', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?command-palette-scope=pin-order')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const trigger = page.getByRole('button', { name: 'Search commands', exact: true })
      const pinnedShortcut = page.getByRole('button', { name: 'Pinned commands', exact: true })
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      const button = (name: string) => palette.getByRole('button', { name, exact: true })
      const commands = palette.getByRole('option')
      const search = palette.getByRole('combobox', { name: 'Search commands' })
      const ordering = palette.getByRole('combobox', { name: 'Select a command to move' })
      const heading = page
        .frameLocator('.sigil-canvas-iframe')
        .getByRole('heading', { name: 'Workshop agenda' })
      async function selectHeading() {
        const box = (await heading.boundingBox())!
        const x = box.x + box.width / 2
        const y = box.y + box.height / 2
        if (touch) await page.touchscreen.tap(x, y)
        else await page.mouse.click(x, y)
        await expect(heading).toHaveAttribute('data-sigil-selected', '1')
      }

      await selectHeading()
      await expect(pinnedShortcut).toBeHidden()
      await use(trigger)
      await use(button('Manage pins'))
      for (const name of ['Find and replace', 'Open component properties']) {
        await search.fill(name)
        const option = palette.getByRole('option', { name, exact: true })
        if (touch) await option.tap()
        else await search.press('Enter')
        await expect(option).toHaveAttribute('aria-checked', 'true')
      }
      await search.fill('')
      await use(button('Done pinning'))
      await use(button('Pinned'))
      await expect(commands).toHaveCount(2)
      const formerFirst = (await commands.first().getAttribute('aria-label'))!
      const preferred = (await commands.last().getAttribute('aria-label'))!
      await use(button('Arrange pins'))
      await expect(ordering).toBeFocused()
      const up = button('Move up')
      const down = button('Move down')
      await expect(up).toBeDisabled()
      if (touch) await commands.last().tap()
      else await ordering.press('ArrowDown')
      await expect(commands.last()).toHaveAttribute('aria-selected', 'true')
      if (touch) await up.tap()
      else await ordering.press('Alt+ArrowUp')
      await expect(commands.first()).toHaveAccessibleName(preferred)
      await expect(commands.first()).toHaveAttribute('aria-selected', 'true')
      await expect(palette.getByRole('status')).toHaveText(`${preferred} moved to position 1.`)
      await expect(up).toBeDisabled()
      expect((await down.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      expect(await palette.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'pin-order-320' : 'pin-order-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      if (touch) await down.tap()
      else await ordering.press('Alt+ArrowDown')
      await expect(commands.first()).toHaveAccessibleName(formerFirst)
      await expect(commands.last()).toHaveAccessibleName(preferred)
      if (touch) await up.tap()
      else await ordering.press('Alt+ArrowUp')
      if (touch) await use(button('Done arranging'))
      else await ordering.press('Escape')
      await expect(search).toBeFocused()
      await expect(commands.first()).toHaveAccessibleName(preferred)
      await page.reload()
      await use(pinnedShortcut)
      await expect(commands).toHaveCount(1)
      await expect(commands.first()).toHaveAccessibleName('Find and replace')
      await expect(commands.first()).toHaveAttribute('aria-keyshortcuts', 'Alt+2')
      if (!touch) {
        await search.press('Alt+Digit1')
        await expect(palette.getByRole('status')).toHaveText('This command is no longer available.')
      }
      await use(button('Arrange pins'))
      const unavailable = palette.getByRole('option', { name: preferred, exact: true })
      await expect(commands).toHaveCount(2)
      await expect(unavailable).toHaveAccessibleDescription(/Unavailable here/)
      await expect(unavailable).toBeInViewport({ ratio: 1 })
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('unavailable-command-order-320.png') })
      if (touch) await unavailable.tap()
      else await ordering.press('ArrowUp')
      if (touch) await down.tap()
      else await ordering.press('Alt+ArrowDown')
      await expect(commands.last()).toHaveAccessibleName(preferred)
      await use(button('Done arranging'))
      await expect(commands).toHaveCount(1)
      await expect(commands.first()).toHaveAttribute('aria-keyshortcuts', 'Alt+1')
      await use(button('Arrange pins'))
      if (touch) await unavailable.tap()
      else await ordering.press('ArrowDown')
      if (touch) await up.tap()
      else await ordering.press('Alt+ArrowUp')
      await use(button('Done arranging'))
      await expect(commands.first()).toHaveAttribute('aria-keyshortcuts', 'Alt+2')
      await use(button('Close'))
      await selectHeading()
      if (touch) await use(pinnedShortcut)
      else {
        const layerSearch = page.getByRole('searchbox', { name: 'Search layers', exact: true })
        await layerSearch.press('Control+Alt+K')
        await expect(palette).toBeHidden()
        await expect(layerSearch).toBeFocused()
        const canvas = page.locator('.sigil-canvas-overlay')
        await canvas.press('Control+Alt+K')
        await expect(search).toBeFocused()
        await expect(button('Pinned')).toHaveAttribute('aria-pressed', 'true')
        await search.press('Escape')
        await expect(canvas).toBeFocused()
        await heading.dispatchEvent('keydown', {
          key: '˚',
          code: 'KeyK',
          metaKey: true,
          altKey: true,
          bubbles: true,
          cancelable: true,
        })
      }
      await expect(button('Pinned')).toHaveAttribute('aria-pressed', 'true')
      await expect(commands).toHaveCount(2)
      await expect(commands.first()).toHaveAccessibleName(preferred)
      await expect(commands.first()).toHaveAttribute('aria-keyshortcuts', 'Alt+1')
      await expect(commands.nth(1)).toHaveAccessibleName(formerFirst)
      await expect(commands.nth(1)).toHaveAttribute('aria-keyshortcuts', 'Alt+2')
      if (!touch && info.project.name === 'chromium')
        await info.attach('pinned-command-number-keys', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      if (touch) await commands.first().tap()
      else await search.press('Alt+Digit1')
      await expect(palette).toBeHidden()
      expect(errors).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px Studio 固定入口' : '桌面 Studio 固定入口', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 810 }, hasTouch: touch })

    test('從工具列直接打開固定指令，取消最後一個固定後回到搜尋', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const trigger = page.getByRole('button', { name: '搜尋指令', exact: true })
      const pinned = page.getByRole('button', { name: '固定指令', exact: true })
      const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
      const button = (name: string) => palette.getByRole('button', { name, exact: true })
      const search = palette.getByRole('combobox', { name: '搜尋指令' })
      const command = palette.getByRole('option', { name: '尋找與取代', exact: true })
      await expect(pinned).toBeHidden()
      if (!touch) {
        await trigger.press('ControlOrMeta+Alt+K')
        await expect(palette).toBeHidden()
      }
      await use(trigger)
      await use(button('管理固定指令'))
      await search.fill('尋找與取代')
      if (touch) await command.tap()
      else await search.press('Enter')
      await expect(command).toHaveAttribute('aria-checked', 'true')
      await use(button('關閉'))

      if (touch) await use(page.getByRole('button', { name: '更多工具', exact: true }))
      else {
        await trigger.press('ControlOrMeta+Alt+K')
        await expect(button('已固定')).toHaveAttribute('aria-pressed', 'true')
        await search.press('Escape')
        await expect(trigger).toBeFocused()
      }
      await use(pinned)
      await expect(pinned).toHaveAttribute('aria-keyshortcuts', 'Control+Alt+K Meta+Alt+K')
      await expect(button('已固定')).toHaveAttribute('aria-pressed', 'true')
      await expect(command).toBeVisible()
      await expect(palette.getByRole('option')).toHaveCount(1)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'studio-pinned-shortcut-320' : 'studio-pinned-shortcut-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(button('管理固定指令'))
      if (touch) await command.tap()
      else await search.press('Enter')
      await expect(command).toHaveCount(0)
      await use(button('關閉'))
      await expect(pinned).toBeHidden()
      await expect(trigger).toBeFocused()
      expect(errors).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  const viewport = touch ? { width: 375, height: 812 } : { width: 1440, height: 900 }
  test.describe(`${viewport.width}px 搜尋指令`, () => {
    test.use({ viewport, hasTouch: touch })
    test('依選取搜尋可執行指令，保留焦點，並開啟內距與歷程', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const section = page.frameLocator('iframe[title="編輯畫布"]').locator('#event-info')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const entry = button('搜尋指令')
      const dialog = page.getByRole('dialog', { name: '指令面板', exact: true })
      const query = dialog.getByRole('combobox', { name: '搜尋指令', exact: true })
      const list = dialog.getByRole('listbox')
      const option = (id: string) => list.locator(`[role="option"][data-command-id="${id}"]`)
      const activate = (item: Locator) => (touch ? item.tap() : item.press('Enter'))
      async function open() {
        if (touch) await entry.tap()
        else await page.keyboard.press('Control+k')
        await expect(query).toBeFocused()
      }
      async function run(id: string) {
        await expect(option(id)).toHaveAttribute('aria-selected', 'true')
        if (touch) await option(id).tap()
        else await query.press('Enter')
        await expect(dialog).toBeHidden()
      }
      await expect(section).toHaveCSS('padding', '24px')
      await expect(entry).toBeInViewport()
      const entryBox = await entry.boundingBox()
      const thumbnail = entry.locator('svg')
      await expect(thumbnail).toHaveCSS('fill', 'none')
      expect((await thumbnail.boundingBox())!.height).toBeLessThanOrEqual(24)
      expect((await page.locator('.sigil-topbar').boundingBox())!.height).toBeLessThanOrEqual(64)
      const preview = button('預覽')
      if (touch) {
        await entry.tap()
      } else {
        await preview.focus()
        await page.keyboard.press('Meta+k')
      }
      await expect(query).toBeFocused()
      await query.fill('內距')
      await expect(list.getByRole('option')).toHaveCount(0)
      await query.press('Enter')
      await expect(query).toBeFocused()
      await query.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(touch ? entry : preview).toBeFocused()

      await section.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      const target = (await section.boundingBox())!
      if (touch) await page.touchscreen.tap(target.x + 12, target.y + 12)
      else await page.mouse.click(target.x + 12, target.y + 12)
      await expect(section).toHaveAttribute('data-sigil-selected', '1')
      if (!touch) {
        const canvasFocus = page.locator('.sigil-canvas-overlay')
        await expect(canvasFocus).toBeFocused()
        await open()
        await query.press('Escape')
        await expect(canvasFocus).toBeFocused()
      }
      await open()
      const choices = list.getByRole('option')
      await expect(choices.nth(1)).toBeVisible()
      if (!touch) {
        const first = await query.getAttribute('aria-activedescendant')
        await query.press('ArrowDown')
        await expect(query).not.toHaveAttribute('aria-activedescendant', first!)
        await query.press('ArrowUp')
        await expect(query).toHaveAttribute('aria-activedescendant', first!)
      }
      const controls = [entryBox, await query.boundingBox(), await choices.first().boundingBox()]
      if (touch) {
        for (const box of controls) {
          expect(box).not.toBeNull()
          expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44)
          expect(box!.x).toBeGreaterThanOrEqual(0)
          expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width)
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width)
      }
      if (info.project.name === 'chromium') {
        // Wait for the native touch highlight on the toolbar button behind the dialog.
        if (touch) await page.waitForTimeout(350)
        await page.screenshot({
          path: info.outputPath(`commands-${viewport.width}.png`),
          animations: 'disabled',
        })
      }
      await query.fill('內距')
      await run('adjust-padding')
      const padding = page.getByRole('group', { name: '調整內距', exact: true })
      await expect(padding.getByRole('combobox', { name: '方向', exact: true })).toBeFocused()
      await padding.getByRole('spinbutton', { name: '內距（px）' }).fill('41')
      await activate(padding.getByRole('button', { name: '套用內距', exact: true }))
      await expect(section).toHaveCSS('padding-top', '41px')

      await open()
      await query.fill('歷程')
      await run('edit-history')
      const history = page.getByRole('dialog', { name: '編輯歷程', exact: true })
      await expect(history.getByRole('listbox')).toBeFocused()
      await expect(history.getByRole('option')).toHaveCount(2)
      const opened = history.getByRole('option', { name: /開啟文件/ })
      if (touch) await opened.tap()
      else await history.getByRole('listbox').press('Home')
      await activate(history.getByRole('button', { name: '回到這一步', exact: true }))
      await expect(section).toHaveCSS('padding-top', '24px')
      if (touch) await button('更多工具').tap()
      await expect(button('編輯歷程')).toBeVisible()
      await activate(button('快捷鍵'))
      const help = page.getByRole('dialog', { name: '快捷鍵', exact: true })
      await help.getByRole('combobox', { name: '按鍵顯示方式' }).selectOption('pc')
      await help.getByRole('searchbox', { name: '搜尋指令或快捷鍵' }).fill('存檔')
      await expect(help.getByRole('region', { name: '快捷鍵清單' })).toContainText('Ctrl+S')
      await activate(help.getByRole('button', { name: '關閉', exact: true }))
      await expect(button('快捷鍵')).toBeFocused()
      if (touch) await button('更多工具').tap()
      await entry.press('Control+Shift+f')
      await expect(page.getByRole('dialog', { name: '尋找與取代', exact: true })).toBeVisible()
      expect(errors).toEqual([])
      await info.attach('command-palette', {
        contentType: 'application/json',
        body: JSON.stringify({
          viewport,
          choiceTargets: controls,
          unavailableBeforeSelection: 'adjust-padding',
          executed: ['adjust-padding', 'edit-history'],
          beforeTop: '24px',
          appliedTop: '41px',
          restoredTop: '24px',
          escapeReturnedTo: touch ? '搜尋指令' : '預覽',
        }),
      })
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320px 快捷鍵查詢' : '1440px 快捷鍵查詢', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 680 : 900 },
      hasTouch: touch,
    })

    test('查找目前的宿主快捷鍵，切換平台並保留原操作焦點', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      await page.goto('/fixtures/viewport-sdk.html?custom-shortcut')
      const entry = page.getByRole('button', { name: 'Search commands', exact: true })
      await use(entry)
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      await palette.getByRole('combobox').fill('keyboard shortcuts')
      await use(palette.getByRole('option', { name: 'Keyboard shortcuts', exact: true }))

      const help = page.getByRole('dialog', { name: 'Keyboard shortcuts', exact: true })
      const search = help.getByRole('searchbox', { name: 'Search commands or keys' })
      const platform = help.getByRole('combobox', { name: 'Key labels' })
      const list = help.getByRole('region', { name: 'Shortcut list' })
      const record = help.getByRole('button', { name: 'Find by keystroke', exact: true })
      const download = help.getByRole('button', { name: 'Download shortcut list', exact: true })
      await expect(search).toBeFocused()
      await platform.selectOption('pc')
      await use(record)
      await record.press('Shift+F6')
      await expect(list.locator('dt')).toHaveText(['Focus the previous editor pane'])
      await expect(list.locator('dd')).toHaveText(['Shift+F6'])
      await search.fill('zoom editing canvas')
      await expect(list.locator('dt')).toHaveText([
        'Zoom in on the editing canvas',
        'Zoom out on the editing canvas',
        'Reset editing canvas zoom to 100%',
      ])
      await expect(list.locator('dd')).toHaveText(['=', '-', '0'])
      await use(record)
      await record.press('Equal')
      await expect(list.locator('dt')).toHaveText(['Zoom in on the editing canvas'])
      await expect(list.locator('dd')).toHaveText(['='])
      await search.fill('ctrl+k')
      await expect(list.locator('dt')).toHaveText([
        'Search commands',
        'Pinned commands',
        'Edit link for selected text',
      ])
      await search.fill('Ctrl+Alt+K')
      await expect(list.locator('dt')).toHaveText(['Pinned commands'])
      await expect(list.locator('dd')).toHaveText(['Ctrl+Alt+K'])
      await search.fill('ctrl+k')
      await use(help.getByRole('button', { name: 'Inline text', exact: true }))
      await expect(list.locator('dt')).toHaveText(['Edit link for selected text'])
      await use(help.getByRole('button', { name: 'All', exact: true }))
      await search.fill('Ctrl + Y')
      await expect(list).toContainText('No matching shortcuts.')
      await expect(download).toBeDisabled()
      await use(record)
      await expect(record).toHaveAttribute('aria-pressed', 'true')
      await record.press('Escape')
      await expect(record).toBeFocused()
      await expect(record).toHaveAttribute('aria-pressed', 'false')
      await use(record)
      await expect(record).toHaveAttribute('aria-pressed', 'true')
      await record.press('Alt+F8')
      await expect(search).toBeFocused()
      await expect(search).toHaveValue('Alt+F8')
      await expect(list.locator('dt')).toHaveText(['Replay from host'])
      await expect(list.locator('dd')).toHaveText(['Alt+F8 / Ctrl+Alt+8'])
      await expect(page.locator('html')).not.toHaveAttribute('data-custom-shortcut')
      await platform.selectOption('mac')
      await expect(search).toHaveValue('⌥F8')
      await expect(list.locator('dd')).toHaveText(['⌥F8 / ⌘⌥8'])
      const pending = page.waitForEvent('download')
      await use(download)
      const file = await pending
      expect(file.suggestedFilename()).toBe('sigil-keyboard-shortcuts.txt')
      expect(await readFile(await file.path(), 'utf8')).toBe(
        'Keyboard shortcuts · macOS\n\nWorkspace\nReplay from host\t⌥F8 / ⌘⌥8\n',
      )

      await use(help.getByRole('button', { name: 'Inline text', exact: true }))
      await search.fill('Shift+F1')
      await expect(list.locator('dt')).toHaveText(['Edit the previous search match'])
      await expect(list.locator('dd')).toHaveText(['⇧F1'])
      await use(help.getByRole('button', { name: 'Preview', exact: true }))
      await search.fill('Shift+F8')
      await expect(list.locator('dt')).toHaveText(['Toggle keyboard focus markers'])

      await search.fill('')
      await use(help.getByRole('button', { name: 'All', exact: true }))
      await expect(list).toContainText('Find text in the preview')
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'shortcuts-320' : 'shortcuts-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled', caret: 'hide' }),
        })
      }
      const dismiss = help.getByRole('button', { name: 'Close', exact: true })
      await expect(dismiss).toBeInViewport()
      if (touch) {
        const scopes = help.getByRole('group', { name: 'Shortcut scope' }).getByRole('button')
        const sizes = await scopes.evaluateAll((buttons) =>
          buttons.map((button) => {
            const { offsetWidth, offsetHeight } = button as HTMLElement
            return Math.min(offsetWidth, offsetHeight)
          }),
        )
        for (const size of sizes) expect(size).toBeGreaterThanOrEqual(44)
      }
      await expect(
        await help.evaluate((element) => element.scrollWidth - element.clientWidth),
      ).toBe(0)
      await use(dismiss)
      await expect(entry).toBeFocused()
      await entry.press('Alt+F8')
      await expect(page.locator('html')).toHaveAttribute('data-custom-shortcut', 'ran')
      expect(errors).toEqual([])
    })
  })
}

test.describe('320px 英文搜尋指令', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('工具列可直接觸控，使用英語介面仍可搜尋中文指令', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/')
    await page.getByRole('button', { name: '中/EN', exact: true }).tap()
    const app = page.locator('.sigil-app')
    const entry = app.getByRole('button', { name: 'Search commands', exact: true })
    await expect(entry).toBeInViewport()
    const toolbar = app.locator('.sigil-topbar')
    const toolbarBounds = (await toolbar.boundingBox())!
    expect(toolbarBounds.height).toBeLessThanOrEqual(64)
    const buttons = await toolbar.locator('button:visible').evaluateAll((controls) =>
      controls.map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect()
        return {
          name: el.getAttribute('aria-label') || el.textContent,
          x,
          width,
          height,
          hittable: el.contains(el.ownerDocument.elementFromPoint(x + width / 2, y + height / 2)),
        }
      }),
    )
    for (const b of buttons) {
      expect(Math.min(b.width, b.height), b.name ?? '').toBeGreaterThanOrEqual(44)
      expect(b.x, b.name ?? '').toBeGreaterThanOrEqual(0)
      expect(b.x + b.width, b.name ?? '').toBeLessThanOrEqual(320)
      expect(b.hittable, b.name ?? '').toBe(true)
    }
    expect(await toolbar.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('commands-320-en-toolbar.png'),
        animations: 'disabled',
      })
    await entry.tap()
    const dialog = app.getByRole('dialog', { name: 'Command palette', exact: true })
    const query = dialog.getByRole('combobox', { name: 'Search commands', exact: true })
    await expect(query).toBeFocused()
    await query.fill('歷程')
    await dialog.getByRole('option', { name: 'Edit history', exact: true }).tap()
    await expect(app.getByRole('dialog', { name: 'Edit history', exact: true })).toBeVisible()
    expect(errors).toEqual([])
    await info.attach('english-toolbar', {
      contentType: 'application/json',
      body: JSON.stringify({ toolbarBounds, buttons, query: '歷程', opened: 'Edit history' }),
    })
  })
})
