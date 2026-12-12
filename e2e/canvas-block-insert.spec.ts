import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

// Playwright's DOM snapshotter injects scripts into preview frames.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const children = (parent: Locator) =>
  parent
    .locator(':scope > [data-sigil-id]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-sigil-id')))

async function screenshot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach(name, {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
}

async function handleBounds(handle: Locator) {
  await expect(handle).toBeInViewport()
  await expect
    .poll(() =>
      handle.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return el.contains(el.ownerDocument.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }),
    )
    .toBe(true)
  return (await handle.boundingBox())!
}

async function hoverBefore(page: Page, section: Locator) {
  await section.evaluate(async (el) => {
    el.scrollIntoView({ block: 'center' })
    const win = el.ownerDocument.defaultView!
    await new Promise<void>((done) =>
      win.requestAnimationFrame(() => win.requestAnimationFrame(() => done())),
    )
  })
  const boundary = (await section.boundingBox())!
  await page.mouse.move(boundary.x + 48, boundary.y + 3)
  return boundary
}

async function openStudioBoundary(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const frame = canvas(page)
  const section = frame.locator('#event-info')
  const root = frame.locator('[data-sigil-id="activity-root"]')
  await expect(section).toBeVisible()
  const initial = await children(root)
  expect(initial.slice(0, 2)).toEqual(['activity-hero', 'activity-info'])
  const boundary = await hoverBefore(page, section)
  const handle = button(page, '在「活動資訊」之前新增區塊')
  const hit = await handleBounds(handle)
  expect(Math.abs(hit.y + hit.height / 2 - boundary.y)).toBeLessThanOrEqual(hit.height / 2)
  await page.mouse.move(hit.x + hit.width / 2, hit.y + hit.height / 2, { steps: 12 })
  await expect(handle).toBeVisible()
  const library = page.locator('.sigil-blocks-panel')
  const position = library.getByRole('combobox', { name: '插入位置' })
  return { errors, frame, section, root, initial, boundary, handle, hit, library, position }
}

test('從活動資訊前方開啟區塊庫，取消後還原焦點，可在加號上捲動畫布並保留文件與歷程', async ({
  page,
}, info) => {
  const { errors, root, initial, handle, library, position } = await openStudioBoundary(page)
  await handle.click()
  await expect(position).toHaveValue('before')
  await expect(
    library.getByRole('status').filter({ hasText: '插入於「活動資訊」之前' }),
  ).toBeVisible()
  const search = library.getByRole('searchbox', { name: '搜尋區塊' })
  await search.fill('折疊式 FAQ')
  const mediaAction = library.getByRole('button', { name: '插入圖片或相簿', exact: true })
  await mediaAction.press('Enter')
  const media = page.getByRole('dialog', { name: '在此插入圖片', exact: true })
  const mediaPosition = media.getByRole('combobox', { name: '插入位置' })
  await expect(mediaPosition).toHaveValue('before')
  await mediaPosition.selectOption('after')
  await mediaPosition.press('Escape')
  await expect(media).toBeHidden()
  await expect(mediaAction).toBeFocused()
  await expect(search).toHaveValue('折疊式 FAQ')
  await expect(position).toHaveValue('before')
  await library.getByRole('button', { name: '取消', exact: true }).click()
  await expect(handle).toBeFocused()
  expect(await children(root)).toEqual(initial)
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()

  await page.keyboard.press('Enter')
  await expect(position).toHaveValue('before')
  await library.getByRole('button', { name: '取消', exact: true }).click()
  await expect(handle).toBeFocused()
  const hit = await handleBounds(handle)
  await page.mouse.move(hit.x + hit.width / 2, hit.y + hit.height / 2)
  const scrollY = () => root.evaluate((el) => el.ownerDocument.defaultView!.scrollY)
  const before = await scrollY()
  const delta = before >= 64 ? -120 : 120
  await page.mouse.wheel(0, delta)
  await expect.poll(async () => ((await scrollY()) - before) * Math.sign(delta)).toBeGreaterThan(32)
  expect(await children(root)).toEqual(initial)
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  await info.attach('wheel-over-handle', {
    contentType: 'application/json',
    body: JSON.stringify({ before, after: await scrollY(), delta, hit }),
  })
  expect(errors).toEqual([])
})

test('Studio 從畫布加號貼上 Markdown，預覽後整批加入原位置', async ({ page }) => {
  const { errors, frame, root, initial, handle, library, position } = await openStudioBoundary(page)
  await handle.click()
  const search = library.getByRole('searchbox', { name: '搜尋區塊' })
  await search.fill('折疊式 FAQ')
  const paste = library.getByRole('button', { name: '在此貼上文字', exact: true })
  const dialog = page.locator('dialog.sigil-block-batch-dialog')
  const field = dialog.getByRole('textbox', { name: '要加入的文字' })
  await paste.press('Enter')
  await expect(dialog).toHaveAccessibleName('貼上文字')
  await expect(field).toBeFocused()
  await field.fill('這份文案將取消。')
  await field.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(paste).toBeFocused()
  await expect(search).toHaveValue('折疊式 FAQ')
  await expect(position).toHaveValue('before')
  expect(await children(root)).toEqual(initial)

  await paste.press('Enter')
  await expect(field).toHaveValue('')
  await field.fill('## 報到備忘\n\n請出示 **電子票券**。')
  await dialog.getByRole('checkbox', { name: '辨識 Markdown 格式' }).press('Space')
  const add = dialog.getByRole('button', { name: '加入這批', exact: true })
  await expect(add).toBeEnabled()
  await add.press('Enter')
  await expect(dialog).toHaveAccessibleName('核對區塊順序')
  await expect(dialog.getByRole('combobox', { name: '插入位置' })).toHaveValue('before')
  await dialog.getByRole('button', { name: '預覽版面', exact: true }).press('Enter')
  await expect(
    dialog.frameLocator('iframe').getByRole('heading', { name: '報到備忘' }),
  ).toBeVisible()
  expect(await children(root)).toEqual(initial)
  await dialog.getByRole('button', { name: '一次加入', exact: true }).press('Enter')
  await expect(dialog).toBeHidden()
  const heading = frame.getByRole('heading', { name: '報到備忘', level: 2 })
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await expect(heading.locator('+ p > strong')).toHaveText('電子票券')
  await expect(heading.locator('+ p + [data-sigil-id]')).toHaveAttribute(
    'data-sigil-id',
    initial[1]!,
  )
  await button(page, '復原').press('Enter')
  expect(await children(root)).toEqual(initial)
  expect(errors).toEqual([])
})

test('活動頁從兩段間的畫布加號插入，復原重做、重開草稿及離線匯出皆保留順序', async ({
  page,
  browser,
}, info) => {
  const { errors, frame, section, root, initial, boundary, handle, hit, library, position } =
    await openStudioBoundary(page)
  await screenshot(page, info, 'studio-before-section')
  await handle.click()
  await expect(position).toHaveValue('before')
  await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('折疊式 FAQ')
  await screenshot(page, info, 'studio-block-library')
  await library.getByRole('button', { name: '插入 折疊式 FAQ', exact: true }).click()
  const inserted = root.locator(':scope > [data-faq-accordion]')
  await expect(inserted).toHaveAttribute('data-sigil-selected', '1')
  const id = await inserted.getAttribute('data-sigil-id')
  const expected = [initial[0], id, ...initial.slice(1)]
  expect(await children(root)).toEqual(expected)
  await button(page, '復原').click()
  expect(await children(root)).toEqual(initial)
  await expect(button(page, '復原')).toBeDisabled()
  await button(page, '重做').click()
  expect(await children(root)).toEqual(expected)
  await button(page, '存檔').click()
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await page.reload()
  await expect(inserted).toHaveAttribute('data-sigil-id', id!)
  expect(await children(root)).toEqual(expected)

  await hoverBefore(page, section)
  await expect(handle).toBeVisible()
  await button(page, '預覽').click()
  await hoverBefore(page, section)
  await expect(page.locator('[data-canvas-insert]:visible')).toHaveCount(0)
  await expect(frame.locator('[data-canvas-insert]')).toHaveCount(0)
  await button(page, '編輯').click()
  await button(page, '匯出').click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html' }).click()
  const file = info.outputPath('activity.html')
  await (await downloading).saveAs(file)
  const offline = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await offline.route(/^https?:/, (route) => route.abort())
    const exported = await offline.newPage()
    await exported.goto(pathToFileURL(file).href)
    const between = exported.locator(':has(> h1)').locator('..').locator('+ [data-faq-accordion]')
    await expect(between.locator('summary').first()).toHaveText('需要自備工具嗎？')
    await expect(between.locator('+ #event-info')).toHaveCount(1)
    await expect(exported.locator('[data-canvas-insert]')).toHaveCount(0)
  } finally {
    await offline.close()
  }
  await info.attach('studio-order', {
    contentType: 'application/json',
    body: JSON.stringify({ boundary, hit, initial, expected }),
  })
  expect(errors).toEqual([])
})

test('英文 SDK 由鍵盤開啟空容器的加號，並在容器內連續插入區塊', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks')
  const query = page.getByRole('searchbox', { name: 'Search layers' })
  await query.fill('Break')
  await query.press('Enter')
  const empty = canvas(page).locator('[data-sigil-id="break"]')
  await expect(empty).toHaveAttribute('data-sigil-selected', '1')
  const handle = button(page, 'Add block inside Break')
  await expect(handle).toBeVisible()
  for (let i = 0; i < 80 && !(await handle.evaluate((el) => el === document.activeElement)); i++)
    await page.keyboard.press('Shift+Tab')
  await expect(handle).toBeFocused()
  await screenshot(page, info, 'sdk-keyboard-inside')
  await page.keyboard.press('Enter')
  const position = page.getByRole('combobox', { name: 'Insertion position' })
  await expect(position).toHaveValue('last')
  await expect(
    page.getByRole('status').filter({ hasText: 'Insert at the end of Break' }),
  ).toBeVisible()
  const repeat = page.getByRole('checkbox', { name: 'Keep adding blocks' })
  await repeat.press('Space')
  await expect(repeat).toBeChecked()
  const blockSearch = page.getByRole('searchbox', { name: 'Search blocks', exact: true })
  await blockSearch.fill('Note')
  await expect(blockSearch).toHaveAccessibleDescription(/Enter focuses the first result/)
  await blockSearch.press('Enter')
  await expect(button(page, 'Insert Note')).toBeFocused()
  expect(await children(empty)).toEqual([])
  await page.keyboard.press('Enter')
  const note = empty.getByText('Bring a notebook', { exact: true })
  await expect(note).toHaveAttribute('data-sigil-selected', '1')
  const first = await note.getAttribute('data-sigil-id')
  await expect(position).toHaveValue('after')
  await blockSearch.fill('')
  await blockSearch.press('ArrowDown')
  const again = button(page, 'Insert Note again')
  await expect(again).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(note).toHaveCount(2)
  await expect(note.last()).toHaveAttribute('data-sigil-selected', '1')
  await expect(again).toBeFocused()
  expect(await children(empty)).toEqual([first, await note.last().getAttribute('data-sigil-id')])
  await button(page, 'Done').press('Enter')
  await expect(position).toBeHidden()
  expect(errors).toEqual([])
})

test('Studio 可在畫布指定位置再次插入最近區塊', async ({ page }) => {
  const { errors, root, section, handle, library, position } = await openStudioBoundary(page)
  await handle.click()
  await expect(position).toHaveValue('before')
  await library.getByRole('button', { name: '插入 折疊式 FAQ', exact: true }).click()
  const duplicates = root.locator(':scope > [data-faq-accordion]')
  await expect(duplicates).toHaveCount(1)
  const id = await duplicates.first().getAttribute('data-sigil-id')
  await hoverBefore(page, section)
  await handleBounds(handle)
  await handle.click()
  const again = library.getByRole('button', { name: '再次插入「折疊式 FAQ」', exact: true })
  await expect(again).toBeInViewport()
  await again.click()
  await expect(duplicates).toHaveCount(2)
  await expect(duplicates.first()).toHaveAttribute('data-sigil-id', id!)
  await expect(duplicates.last()).toHaveAttribute('data-sigil-selected', '1')
  await expect(duplicates.last().locator('+ #event-info')).toHaveCount(1)
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px recent insertion' : 'Keyboard recent insertion', () => {
    test.use({
      viewport: touch ? { width: 320, height: 760 } : { width: 1280, height: 800 },
      hasTouch: touch,
    })

    test('inserts the most recent block at a new canvas position and undoes only that insertion', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks')
      const frame = canvas(page)
      const root = frame.locator('[data-sigil-id="agenda"]')
      const blockSearch = page.getByRole('searchbox', { name: 'Search blocks', exact: true })
      const position = page.locator('.sigil-block-placement-select')
      const again = button(page, 'Insert Note again')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))

      async function openAfter(name: string) {
        const anchor = frame.getByRole('heading', { name, exact: true })
        if (touch) {
          await anchor.scrollIntoViewIfNeeded()
          const { x, y, width, height } = (await anchor.boundingBox())!
          await page.touchscreen.tap(x + width / 2, y + height / 2)
        } else {
          const layers = page.getByRole('searchbox', { name: 'Search layers', exact: true })
          await layers.fill(name)
          await layers.press('Enter')
        }
        await expect(anchor).toHaveAttribute('data-sigil-selected', '1')
        await use(button(page, 'Add block after ' + name))
        await expect(position).toHaveValue('after')
        return anchor
      }

      const morning = await openAfter('Morning session')
      await expect(again).toBeHidden()
      await use(button(page, 'Insert Note'))
      const first = morning.locator('+ [data-sigil-id]')
      await expect(first).toHaveText('Bring a notebook')
      const firstId = await first.getAttribute('data-sigil-id')
      const firstOrder = await children(root)

      const evening = await openAfter('Evening session')
      await expect(again).toBeInViewport()
      await expect(again).toHaveCSS('min-block-size', '44px')
      if (touch) {
        const options = button(page, 'Insertion options · Insert after Evening session')
        await expect(options).toHaveAttribute('aria-expanded', 'false')
        await use(options)
        await expect(position).toBeVisible()
        await use(options)
        await expect(again).toBeInViewport()
      }
      await blockSearch.fill('Note')
      await expect(again).toBeHidden()
      await blockSearch.fill('')
      await expect(again).toBeInViewport()
      if (!touch) {
        await blockSearch.press('ArrowDown')
        await expect(again).toBeFocused()
      } else if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('insert-again-320.png'),
          animations: 'disabled',
        })
      }
      await use(again)
      const second = evening.locator('+ [data-sigil-id]')
      await expect(second).toHaveText('Bring a notebook')
      await expect(second).toHaveAttribute('data-sigil-selected', '1')
      expect(await second.getAttribute('data-sigil-id')).not.toBe(firstId)
      await expect(first).toHaveAttribute('data-sigil-id', firstId!)
      await expect(again).toBeHidden()
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect.poll(() => children(root)).toEqual(firstOrder)
      await expect(first).toHaveText('Bring a notebook')
      await expect(second).toHaveAttribute('data-sigil-id', 'reserve-1')
      expect(errors).toEqual([])
    })
  })
}

for (const width of [1280, 320]) {
  test(`區塊搜尋可直接預覽、取消後回原焦點，再依原位置插入 (${width} px)`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 760 })
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks&batch-blocks')
    const layers = page.getByRole('searchbox', { name: 'Search layers', exact: true })
    await layers.fill('Break')
    await layers.press('Enter')
    const empty = canvas(page).locator('[data-sigil-id="break"]')
    await expect(empty).toHaveAttribute('data-sigil-selected', '1')
    await empty.evaluate((element) => element.scrollIntoView({ block: 'center' }))
    const add = button(page, 'Add block inside Break')
    await expect(add).toBeVisible()
    await add.press('Enter')
    const search = page.getByRole('searchbox', { name: 'Search blocks', exact: true })
    const preview = page.getByRole('dialog', { name: 'Block preview', exact: true })
    await page.getByRole('combobox', { name: 'Insertion position' }).selectOption('last')
    await search.focus()
    await expect(search).toBeFocused()
    await search.fill('not-matched-entry')
    await search.press('Enter')
    await expect(preview).toBeHidden()
    await expect(search).toBeFocused()
    await search.fill('Note')
    await expect(search).toHaveAccessibleDescription(
      /Insert at the end of Break.*Enter previews the first result/,
    )
    await search.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
    await expect(preview).toBeHidden()
    if (width === 320 && info.project.name === 'chromium') {
      const path = info.outputPath('keyboard-block-search.png')
      await page.screenshot({ path, animations: 'disabled' })
      await info.attach('keyboard-block-search', { path, contentType: 'image/png' })
    }

    await search.press('Enter')
    await expect(preview.frameLocator('iframe').getByText('Notebook sample')).toBeVisible()
    expect(await children(empty)).toEqual([])
    await page.keyboard.press('Escape')
    await expect(preview).toBeHidden()
    await expect(search).toBeFocused()
    await expect(search).toHaveValue('Note')

    await search.press('ArrowDown')
    const result = button(page, 'Insert Note')
    await expect(result).toBeFocused()
    await page.keyboard.press('Alt+Enter')
    await expect(preview.frameLocator('iframe').getByText('Notebook sample')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(result).toBeFocused()
    expect(await children(empty)).toEqual([])

    await search.press('Enter')
    await preview.getByRole('button', { name: 'Insert block', exact: true }).press('Enter')
    await expect(preview).toBeHidden()
    const inserted = empty.locator(':scope > [data-sigil-id]')
    await expect(inserted).toHaveCount(1)
    await expect(inserted).toContainText('Bring a notebook')
    await expect(inserted).toHaveAttribute('data-sigil-selected', '1')
    expect(errors).toEqual([])
  })
}

test.describe('320 px text insertion', () => {
  test.use({ viewport: { width: 320, height: 680 }, hasTouch: true })

  test('SDK 從元件工具列貼上試算表，保留相鄰元件', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks')
    const frame = canvas(page)
    const anchor = frame.getByRole('heading', { name: 'Morning session' })
    await expect(anchor).toBeInViewport()
    const target = (await anchor.boundingBox())!
    await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2)
    await expect(anchor).toHaveAttribute('data-sigil-selected', '1')
    await button(page, 'Add block here').tap()
    const library = page.locator('.sigil-sdk-blocks')
    const paste = library.getByRole('button', { name: 'Paste text here', exact: true })
    await expect(paste).toBeInViewport()
    const bounds = (await paste.boundingBox())!
    expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
    if (info.project.name === 'chromium') {
      await page.screenshot({ path: info.outputPath('canvas-paste-entry-320.png') })
    }
    await paste.tap()
    const dialog = page.getByRole('dialog', { name: 'Paste text', exact: true })
    await expect(dialog.getByRole('textbox', { name: 'Text to add' })).toBeFocused()
    await dialog.getByRole('combobox', { name: 'Paste format' }).selectOption('tsv')
    const field = dialog.getByRole('textbox', { name: 'Spreadsheet data' })
    await field.fill('Session\tRoom\nMorning\tHall A')
    if (info.project.name === 'chromium') {
      await page.screenshot({ path: info.outputPath('canvas-paste-text-320.png') })
    }
    await dialog.getByRole('button', { name: 'Add to batch', exact: true }).tap()
    const review = page.getByRole('dialog', { name: 'Review block order', exact: true })
    await expect(review.getByRole('combobox', { name: 'Insertion position' })).toHaveValue('after')
    await review.getByRole('button', { name: 'Insert together', exact: true }).tap()
    await expect(review).toBeHidden()
    const inserted = anchor.locator('+ [data-sigil-id]')
    await expect(inserted).toHaveAttribute('data-sigil-selected', '1')
    await expect(inserted.getByRole('columnheader')).toHaveText(['Session', 'Room'])
    await expect(inserted.getByRole('cell')).toHaveText(['Morning', 'Hall A'])
    await expect(inserted.locator('+ [data-sigil-id]')).toHaveAttribute(
      'data-sigil-id',
      'reserve-0',
    )
    expect(errors).toEqual([])
  })
})

test.describe('375px 觸控 SDK', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })
  test('輕點畫布元件後可直接觸及英文加號，在原元件之後插入', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks')
    const frame = canvas(page)
    const anchor = frame.getByRole('heading', { name: 'Morning session' })
    await expect(anchor).toBeInViewport()
    const initial = (await anchor.boundingBox())!
    await page.touchscreen.tap(initial.x + initial.width / 2, initial.y + initial.height / 2)
    await expect(anchor).toHaveAttribute('data-sigil-selected', '1')
    const handle = button(page, 'Add block after Morning session')
    const hit = await handleBounds(handle)
    expect(Math.min(hit.width, hit.height)).toBeGreaterThanOrEqual(44)
    const target = (await anchor.boundingBox())!
    expect(Math.abs(hit.y + hit.height / 2 - (target.y + target.height))).toBeLessThanOrEqual(
      hit.height / 2,
    )
    await screenshot(page, info, 'sdk-touch-after')
    await page.touchscreen.tap(hit.x + hit.width / 2, hit.y + hit.height / 2)
    await expect(page.getByRole('combobox', { name: 'Insertion position' })).toHaveValue('after')
    await button(page, 'Insert Note').tap()
    const next = anchor.locator('+ [data-sigil-id]')
    await expect(next).toHaveText('Bring a notebook')
    await expect(next).toHaveAttribute('data-sigil-selected', '1')
    await expect(next.locator('+ [data-sigil-id]')).toHaveAttribute('data-sigil-id', 'reserve-0')
    await info.attach('touch-target', {
      contentType: 'application/json',
      body: JSON.stringify({ target, hit }),
    })
    expect(errors).toEqual([])
  })

  test('從畫布加號選圖並放在同一個插入位置', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks&image-width&asset-usage')
    const frame = canvas(page)
    const anchor = frame.getByRole('heading', { name: 'Morning session' })
    const source = (await frame.locator('[data-sigil-id="cover-photo"]').getAttribute('src'))!
    async function openFromCanvas() {
      await expect(anchor).toBeInViewport()
      const bounds = (await anchor.boundingBox())!
      await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
      await expect(anchor).toHaveAttribute('data-sigil-selected', '1')
      await button(page, 'Add block after Morning session').tap()
    }
    await openFromCanvas()
    const library = page.locator('.sigil-sdk-blocks')
    const imageAction = library.getByRole('button', { name: 'Insert image or album', exact: true })
    await expect(imageAction).toBeInViewport()
    const actionBounds = (await imageAction.boundingBox())!
    expect(Math.min(actionBounds.height, actionBounds.width)).toBeGreaterThanOrEqual(44)
    if (info.project.name === 'chromium') {
      await page.screenshot({
        path: info.outputPath('sdk-positioned-image-insertion.png'),
        animations: 'disabled',
      })
    }
    await imageAction.tap()
    const media = page.getByRole('dialog', { name: 'Insert image here', exact: true })
    await expect(media.getByRole('combobox', { name: 'Insertion position' })).toHaveValue('after')
    await media.getByRole('tab', { name: 'Image URL', exact: true }).tap()
    await media.locator('[data-image-url]').fill(source)
    await media.getByRole('button', { name: 'Preview image', exact: true }).tap()
    await media.locator('[data-image-alt]').fill('Printed workshop samples')
    await media.getByRole('button', { name: 'Insert image', exact: true }).tap()
    await expect(media).toBeHidden()
    await expect(imageAction).toBeHidden()
    const inserted = anchor.locator('+ img')
    await expect(inserted).toHaveAttribute('alt', 'Printed workshop samples')
    await expect(inserted).toHaveAttribute('data-sigil-selected', '1')
    const findCommand = page.getByRole('combobox', { name: 'Search commands' })
    await button(page, 'Search commands').tap()
    await findCommand.fill('Undo')
    await page.getByRole('option', { name: 'Undo', exact: true }).tap()
    await expect(inserted).toHaveCount(0)
    await expect(anchor.locator('+ [data-sigil-id]')).toHaveAttribute('data-sigil-id', 'reserve-0')

    await openFromCanvas()
    await imageAction.tap()
    await media.getByRole('button', { name: 'Create album', exact: true }).tap()
    const choosePhotos = page.getByRole('dialog', { name: 'Choose album photos', exact: true })
    await choosePhotos.getByRole('button', { name: 'Select all results (2)', exact: true }).tap()
    await choosePhotos.getByRole('button', { name: 'Arrange album (2)', exact: true }).tap()
    const albumReview = page.getByRole('dialog', { name: 'Arrange album', exact: true })
    await expect(albumReview.getByRole('combobox', { name: 'Insertion position' })).toHaveValue(
      'after',
    )
    await albumReview.getByRole('button', { name: 'Insert album', exact: true }).tap()
    await expect(albumReview).toBeHidden()
    await expect(imageAction).toBeHidden()
    const album = anchor.locator('+ section[aria-label="Photo album"]')
    await expect(album).toHaveAttribute('data-sigil-selected', '1')
    await expect(album.locator('img')).toHaveCount(2)
    expect(errors).toEqual([])
  })
})
