import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { prepareDemo } from './demo-fixture'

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
  await button(page, 'Insert Note').press('Enter')
  const note = empty.getByText('Bring a notebook', { exact: true })
  await expect(note).toHaveAttribute('data-sigil-selected', '1')
  const first = await note.getAttribute('data-sigil-id')
  await expect(position).toHaveValue('after')
  await button(page, 'Insert Note').press('Enter')
  await expect(note).toHaveCount(2)
  await expect(note.last()).toHaveAttribute('data-sigil-selected', '1')
  expect(await children(empty)).toEqual([first, await note.last().getAttribute('data-sigil-id')])
  await button(page, 'Done').press('Enter')
  await expect(position).toBeHidden()
  expect(errors).toEqual([])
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
})
