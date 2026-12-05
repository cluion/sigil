import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { prepareDemo } from './demo-fixture'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const photoInStudio = (page: Page) => canvas(page).locator('img[data-sigil-id="activity-image"]')

async function openStudioPhoto(page: Page, touch = false) {
  const photo = photoInStudio(page)
  await expect(photo).toHaveJSProperty('naturalWidth', 1200)
  await photo.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const box = (await photo.boundingBox())!
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  if (touch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  await expect(photo).toHaveAttribute('data-sigil-selected', '1')
  return photo
}

// Auto-fit can leave collapsed tracks after the last occupied column in the offline page.
async function gridPercent(photo: Locator) {
  return photo.evaluate((el) => {
    const tracks = getComputedStyle(el.parentElement!)
      .gridTemplateColumns.split(' ')
      .map(Number.parseFloat)
    const track = tracks.filter((width) => width > 0).at(-1)!
    return Math.round((el.getBoundingClientRect().width * 100) / track)
  })
}

function controls(page: Page, lang: 'zh' | 'en' = 'zh') {
  const en = lang === 'en'
  const name = en ? 'Resize image' : '調整圖片寬度'
  const toolbar = page.getByRole('toolbar', {
    name: en ? 'Component actions' : '元件操作',
    exact: true,
  })
  const open = toolbar.getByRole('button', { name, exact: true })
  const group = page.getByRole('group', { name, exact: true })
  return {
    open,
    group,
    input: group.getByRole('spinbutton', {
      name: en ? 'Image width (%)' : '圖片寬度 (%)',
      exact: true,
    }),
    apply: group.getByRole('button', { name: en ? 'Apply' : '套用', exact: true }),
    cancel: group.getByRole('button', { name: en ? 'Cancel' : '取消', exact: true }),
    right: page.locator('[data-image-width-handle="right"]'),
  }
}

async function hitBox(control: Locator) {
  await expect(control).toBeInViewport()
  await expect
    .poll(() =>
      control.evaluate((el) => {
        const rect = el.getBoundingClientRect()
        return el.contains(
          el.ownerDocument.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2),
        )
      }),
    )
    .toBe(true)
  return (await control.boundingBox())!
}

async function screenshot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach(name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

test('從兩欄版面拖曳封面寬度，預覽可取消，套用後一次復原、重開與離線匯出保留實際寬度', async ({
  page,
  browser,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const photo = await openStudioPhoto(page)
  const { open, input, apply, right, group } = controls(page)
  const initial = (await photo.boundingBox())!
  const src = await photo.getAttribute('src')
  expect(await gridPercent(photo)).toBe(100)
  await open.press('Enter')
  await expect(input).toHaveValue('100')
  const handle = await hitBox(right)
  const x = handle.x + handle.width / 2,
    y = handle.y + handle.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - initial.width / 4, y, { steps: 7 })
  await page.mouse.up()
  const dragged = Number(await input.inputValue())
  expect(Math.abs(dragged - 75)).toBeLessThanOrEqual(2)
  await expect.poll(() => gridPercent(photo)).toBe(dragged)
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  await screenshot(page, info, 'studio-image-drag')
  await input.press('Escape')
  await expect(group).toBeHidden()
  await expect.poll(() => gridPercent(photo)).toBe(100)
  await expect(open).toBeFocused()
  await open.press('Enter')
  await input.fill('60')
  await expect.poll(() => gridPercent(photo)).toBe(60)
  await apply.press('Enter')
  await expect(group).toBeHidden()
  await expect(open).toBeFocused()
  await expect(photo).toHaveCSS('object-fit', 'cover')
  await expect(photo).toHaveAttribute('src', src!)
  await button(page, '復原').click()
  await expect.poll(() => gridPercent(photo)).toBe(100)
  await expect(button(page, '復原')).toBeDisabled()
  await button(page, '重做').click()
  await expect.poll(() => gridPercent(photo)).toBe(60)
  await button(page, '存檔').click()
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await page.reload()
  await expect.poll(() => gridPercent(photo)).toBe(60)
  await button(page, '匯出').click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('resized-cover.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({
    javaScriptEnabled: false,
    serviceWorkers: 'block',
    viewport: { width: 1280, height: 800 },
  })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const cover = exported.locator('img[alt="兩位參加者在木桌上排列藍色與橙色的版畫紙樣"]')
    await expect(cover).toHaveAttribute('src', /^data:image\//)
    const firstTrack = (await exported.locator('section:has(> h1)').boundingBox())!
    const offlinePhoto = (await cover.boundingBox())!
    // The hero's two occupied tracks share the available width equally.
    const offlinePercent = Math.round((offlinePhoto.width * 100) / firstTrack.width)
    expect(offlinePercent).toBe(60)
    await expect(exported.locator('[data-image-width-handle]')).toHaveCount(0)
    await info.attach('grid-width', {
      contentType: 'application/json',
      body: JSON.stringify({
        initial,
        dragged,
        committed: await photo.boundingBox(),
        exported: offlinePhoto,
        exportedPercent: offlinePercent,
      }),
    })
  } finally {
    await reader.close()
  }
  expect(errors).toEqual([])
})

test('嵌入版僅用鍵盤縮放已連結的置中圖片，連結與圖片有相同範圍', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 820 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?image-width')
  const layerSearch = page.getByRole('searchbox', { name: 'Search layers' })
  await layerSearch.fill('Workshop cover')
  await page.locator('[data-layer-result="cover-photo"]').press('Enter')
  const image = canvas(page).locator('img[data-sigil-id="cover-photo"]')
  const link = canvas(page).getByRole('link', { name: 'People arranging printed papers' })
  const { open, input, group, apply } = controls(page, 'en')
  await expect(image).toHaveAttribute('data-sigil-selected', '1')
  await open.press('Enter')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('60')
  await input.fill('25')
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()
  await expect(link).toHaveCSS('width', '192px')
  await expect(link).toHaveCSS('min-width', '112px')
  await input.fill('40')
  await expect(apply).toBeEnabled()
  await expect(image).toHaveCSS('width', '128px')
  await expect(link).toHaveCSS('width', '128px')
  await screenshot(page, info, 'sdk-image-width')
  await apply.press('Enter')
  await expect(group).toBeHidden()
  await expect(open).toBeFocused()
  await expect(link).toHaveAttribute('href', '/registration')
  expect(await image.evaluate((el) => el.style.width)).toBe('100%')
  const actual = (await link.boundingBox())!
  const gallery = (await canvas(page).locator('[data-sigil-id="gallery"]').boundingBox())!
  expect(actual.x + actual.width / 2).toBeCloseTo(gallery.x + gallery.width / 2, 1)
  await layerSearch.fill('Workshop agenda')
  await layerSearch.press('Enter')
  await expect(open).toBeHidden()
  await expect(page.locator('[data-image-width-handle]:visible')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('置中連結圖片的左把手依實際邊緣縮放，切換裝置會捨棄草稿', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 820 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?image-width')
  const query = page.getByRole('searchbox', { name: 'Search layers' })
  await query.fill('Workshop cover')
  await page.locator('[data-layer-result="cover-photo"]').press('Enter')
  const link = canvas(page).getByRole('link', { name: 'People arranging printed papers' })
  const { open, input, group } = controls(page, 'en')
  await open.click()
  const handle = await hitBox(page.locator('[data-image-width-handle="left"]'))
  const initial = (await link.boundingBox())!
  const x = handle.x + handle.width / 2,
    y = handle.y + handle.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 32, y, { steps: 8 })
  await page.mouse.up()
  expect(Math.abs(Number(await input.inputValue()) - 40)).toBeLessThanOrEqual(1)
  const resized = (await link.boundingBox())!
  expect(Math.abs(resized.x - initial.x - 32)).toBeLessThanOrEqual(2)
  expect(Math.abs(resized.width - initial.width + 64)).toBeLessThanOrEqual(3)
  const mobile = button(page, 'Mobile')
  await mobile.focus()
  await mobile.press('Enter')
  await expect(group).toBeHidden()
  await expect(mobile).toBeFocused()
  await expect(link).toHaveCSS('width', '192px')
  await info.attach('centered-left-drag', {
    contentType: 'application/json',
    body: JSON.stringify({ initial, resized, pointerDelta: 32 }),
  })
  expect(errors).toEqual([])
})

test('在手機裝置縮放有連結的封面，移除連結及復原皆維持圖片的實際寬度', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const photo = await openStudioPhoto(page)
  const inspector = page.locator('.sigil-inspector')
  const address = inspector.getByRole('textbox', { name: '圖片連結', exact: true })
  await address.fill('#event-info')
  await inspector
    .locator('.sigil-image-link-field')
    .getByRole('button', { name: '套用', exact: true })
    .click()
  const wrapper = canvas(page).locator('a:has(> img[data-sigil-id="activity-image"])')
  await expect(wrapper).toHaveAttribute('href', '#event-info')
  await button(page, '手機').click()
  await openStudioPhoto(page)
  const { input, apply } = controls(page)
  await button(page, '搜尋指令').click()
  const palette = page.getByRole('dialog', { name: '指令面板' })
  const query = palette.getByRole('combobox', { name: '搜尋指令' })
  await query.fill('調整圖片寬度')
  await expect(palette.locator('[role="option"][data-command-id="resize-image"]')).toBeVisible()
  await query.press('Enter')
  await input.fill('55')
  await apply.click()
  await expect.poll(() => gridPercent(wrapper)).toBe(55)
  const linkedWidth = (await photo.boundingBox())!.width
  expect(linkedWidth).toBeCloseTo((await wrapper.boundingBox())!.width, 1)
  await inspector.getByRole('button', { name: '移除圖片連結', exact: true }).click()
  await expect(wrapper).toHaveCount(0)
  await expect.poll(() => gridPercent(photo)).toBe(55)
  expect((await photo.boundingBox())!.width).toBeCloseTo(linkedWidth, 1)
  await button(page, '復原').click()
  await expect(wrapper).toHaveAttribute('href', '#event-info')
  expect((await photo.boundingBox())!.width).toBeCloseTo(linkedWidth, 1)
  await button(page, '桌面').click()
  await expect.poll(() => gridPercent(wrapper)).toBe(100)
  expect(errors).toEqual([])
})

test.describe('375px 手機圖片寬度', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })
  test('從手機畫布縮放封面，只套用於手機斷點', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/activity/')
    const photo = await openStudioPhoto(page, true)
    const { open, input, apply, right } = controls(page)
    await open.tap()
    await expect(input).toHaveValue('100')
    const handle = await hitBox(right)
    expect(Math.min(handle.width, handle.height)).toBeGreaterThanOrEqual(44)
    if (info.project.name === 'chromium') {
      const client = await page.context().newCDPSession(page)
      const x = handle.x + handle.width / 2,
        y = handle.y + handle.height / 2
      const width = (await photo.boundingBox())!.width
      try {
        await client.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x, y }],
        })
        await client.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: x - width / 4, y }],
        })
        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      } finally {
        await client.detach()
      }
      expect(Math.abs(Number(await input.inputValue()) - 75)).toBeLessThanOrEqual(2)
    }
    await input.tap()
    await input.fill('70')
    await expect.poll(() => gridPercent(photo)).toBe(70)
    await screenshot(page, info, 'mobile-image-width')
    await apply.tap()
    await expect.poll(() => gridPercent(photo)).toBe(70)
    await page.setViewportSize({ width: 1440, height: 900 })
    await button(page, '桌面').click()
    await expect.poll(() => gridPercent(photo)).toBe(100)
    await button(page, '手機').click()
    await expect.poll(() => gridPercent(photo)).toBe(70)
    await info.attach('touch-target', {
      contentType: 'application/json',
      body: JSON.stringify(handle),
    })
    expect(errors).toEqual([])
  })
})

test('連結封面的手機寬度可恢復繼承，存檔、離線輸出與解除連結延續平板寬度', async ({
  page,
  browser,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const photo = await openStudioPhoto(page)
  const inspector = page.locator('.sigil-inspector')
  await inspector.getByRole('textbox', { name: '圖片連結', exact: true }).fill('#event-info')
  await inspector
    .locator('.sigil-image-link-field')
    .getByRole('button', { name: '套用', exact: true })
    .click()
  const wrapper = canvas(page).locator('a:has(> img[data-sigil-id="activity-image"])')
  const { input, group, open, apply, cancel } = controls(page)
  const inherit = group.getByRole('button', { name: '沿用上層寬度', exact: true })
  const edit = async () => {
    await openStudioPhoto(page)
    await open.click()
  }
  const setWidth = async (value: number) => {
    await edit()
    await input.fill(String(value))
    await apply.click()
  }
  const expectLinkedWidth = async (percent: number) => {
    await expect.poll(() => gridPercent(wrapper)).toBe(percent)
    const image = (await photo.boundingBox())!
    const link = (await wrapper.boundingBox())!
    expect(image.width).toBeCloseTo(link.width, 1)
    return image.width
  }

  await button(page, '平板').click()
  await edit()
  await expect(group).toContainText('寬度來源：桌面')
  await input.fill('70')
  await apply.click()
  await button(page, '手機').click()
  await expectLinkedWidth(70)
  await edit()
  await expect(group).toContainText('寬度來源：平板')
  await input.fill('45')
  await apply.click()
  const independent = await expectLinkedWidth(45)
  await edit()
  await expect(group).toContainText('寬度來源：手機')
  await inherit.click()
  const preview = await expectLinkedWidth(70)
  await expect(group).toContainText('寬度來源：平板')
  await cancel.click()
  await expectLinkedWidth(45)
  await edit()
  await inherit.click()
  await apply.click()
  await expectLinkedWidth(70)
  await button(page, '復原').click()
  await expectLinkedWidth(45)
  await button(page, '復原').click()
  await expectLinkedWidth(70)
  await button(page, '重做').click()
  await expectLinkedWidth(45)
  await button(page, '重做').click()
  await expectLinkedWidth(70)

  await button(page, '平板').click()
  await setWidth(85)
  await button(page, '手機').click()
  const inherited = await expectLinkedWidth(85)
  await button(page, '存檔').click()
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await page.reload()
  await button(page, '手機').click()
  await expectLinkedWidth(85)
  await edit()
  await expect(group).toContainText('寬度來源：平板')
  await cancel.click()

  await button(page, '匯出').click()
  const dialog = page.getByRole('dialog')
  const downloading = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('inherited-cover.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  const offlineWidths = []
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const cover = exported.locator('img[alt="兩位參加者在木桌上排列藍色與橙色的版畫紙樣"]')
    const link = exported.locator('a[href="#event-info"]:has(> img)')
    await expect(cover).toHaveAttribute('src', /^data:image\//)
    await expect
      .poll(() => cover.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth))
      .toBe(1200)
    for (const [viewport, percent] of [
      [1280, 100],
      [700, 85],
      [375, 85],
    ] as const) {
      await exported.setViewportSize({ width: viewport, height: 830 })
      await expect.poll(() => gridPercent(link)).toBe(percent)
      const actual = (await cover.boundingBox())!.width
      expect(actual).toBeCloseTo((await link.boundingBox())!.width, 1)
      offlineWidths.push({ viewport, percent, actual })
    }
  } finally {
    await reader.close()
  }
  await dialog.press('Escape')
  await openStudioPhoto(page)
  await inspector.getByRole('button', { name: '移除圖片連結', exact: true }).click()
  await expect(wrapper).toHaveCount(0)
  await expect.poll(() => gridPercent(photo)).toBe(85)
  await button(page, '平板').click()
  await setWidth(65)
  await button(page, '手機').click()
  await expect.poll(() => gridPercent(photo)).toBe(65)
  await info.attach('inherited-linked-cover', {
    contentType: 'application/json',
    body: JSON.stringify({ independent, preview, inherited, offlineWidths }),
  })
  expect(errors).toEqual([])
})

test('英文鍵盤操作可將平板寬度還原到桌面，手機跟隨後續桌面變更', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1280, height: 820 })
  await page.goto('/fixtures/viewport-sdk.html?image-width')
  const layerSearch = page.getByRole('searchbox', { name: 'Search layers' })
  const image = canvas(page).locator('img[data-sigil-id="cover-photo"]')
  const link = canvas(page).getByRole('link', { name: 'People arranging printed papers' })
  const { open, input, group, apply } = controls(page, 'en')
  const inherit = group.getByRole('button', { name: 'Use inherited width', exact: true })
  const select = async () => {
    await layerSearch.fill('Workshop cover')
    await page.locator('[data-layer-result="cover-photo"]').press('Enter')
    await open.press('Enter')
  }
  const measured = async (pixels: number) => {
    await expect(image).toHaveCSS('width', pixels + 'px')
    await expect(link).toHaveCSS('width', pixels + 'px')
  }

  await button(page, 'Tablet').press('Enter')
  await select()
  await expect(group).toContainText('Width source: Desktop')
  await input.fill('75')
  await apply.press('Enter')
  await measured(240)
  await open.press('Enter')
  await expect(group).toContainText('Width source: Tablet')
  await input.press('Tab')
  await expect(inherit).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(inherit).toHaveAttribute('aria-pressed', 'true')
  await measured(192)
  await expect(group).toContainText('Width source: Desktop')
  await screenshot(page, info, 'english-inherited-width')
  await input.fill('65')
  await measured(208)
  await inherit.press('Enter')
  await measured(192)
  await inherit.press('Enter')
  await measured(208)
  await expect(group).toContainText('Width source: Tablet')
  await inherit.press('Escape')
  await expect(open).toBeFocused()
  await measured(240)
  await open.press('Enter')
  await input.press('Tab')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(apply).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(open).toBeFocused()
  await measured(192)
  await button(page, 'Desktop').press('Enter')
  await select()
  await input.fill('50')
  await apply.press('Enter')
  for (const device of ['Tablet', 'Mobile']) {
    await button(page, device).press('Enter')
    await measured(160)
    await select()
    await expect(group).toContainText('Width source: Desktop')
    await input.press('Escape')
  }
  expect(errors).toEqual([])
})

test.describe('375px 圖片寬度繼承', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })
  test('觸控預覽沿用上層寬度後可套用', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/activity/')
    const photo = await openStudioPhoto(page, true)
    const { open, group, input, apply } = controls(page)
    const inherit = group.getByRole('button', { name: '沿用上層寬度', exact: true })
    await open.tap()
    await input.fill('55')
    await apply.tap()
    await expect.poll(() => gridPercent(photo)).toBe(55)
    await open.tap()
    await hitBox(inherit)
    await inherit.tap()
    await expect.poll(() => gridPercent(photo)).toBe(100)
    await expect(group).toContainText('寬度來源：桌面')
    await screenshot(page, info, 'touch-inherited-width')
    const sizes = async () => ({
      viewport: page.viewportSize(),
      form: await group.boundingBox(),
      canvas: await page.locator('.sigil-canvas-iframe').boundingBox(),
      image: await photo.boundingBox(),
      inheritButton: await inherit.boundingBox(),
    })
    const initial = await sizes()
    await page.setViewportSize({ width: 390, height: 844 })
    await hitBox(inherit)
    await info.attach('narrow-inherited-width', {
      contentType: 'application/json',
      body: JSON.stringify([initial, await sizes()]),
    })
    await hitBox(apply)
    await apply.tap()
    await expect(group).toBeHidden()
    await expect.poll(() => gridPercent(photo)).toBe(100)
    expect(errors).toEqual([])
  })
})

test('圖片沒有桌面寬度時可恢復頁面樣式決定的實際尺寸', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1280, height: 820 })
  await page.goto('/fixtures/viewport-sdk.html?image-width&page-width')
  await button(page, 'Mobile').press('Enter')
  const search = page.getByRole('searchbox', { name: 'Search layers' })
  await search.fill('Workshop cover')
  await page.locator('[data-layer-result="cover-photo"]').press('Enter')
  const image = canvas(page).locator('img[data-sigil-id="cover-photo"]')
  const { open, input, apply, group } = controls(page, 'en')
  const inherit = group.getByRole('button', { name: 'Use inherited width', exact: true })
  await expect(image).toHaveCSS('width', '219px')
  await open.press('Enter')
  await expect(group).toContainText('Width source: Page styles')
  await input.fill('50')
  await apply.press('Enter')
  await expect(image).toHaveCSS('width', '160px')
  await open.press('Enter')
  await inherit.press('Enter')
  await expect(group).toContainText('Width source: Page styles')
  await expect(image).toHaveCSS('width', '219px')
  await apply.press('Enter')
  await expect(image).toHaveCSS('width', '219px')
  await open.press('Enter')
  await expect(group).toContainText('Width source: Page styles')
  await expect(inherit).toHaveCount(0)
  expect(errors).toEqual([])
})

test('英文嵌入版可從指令面板預覽原生圖片圓角', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1280, height: 820 })
  await page.goto('/fixtures/viewport-sdk.html?image-width')
  const search = page.getByRole('searchbox', { name: 'Search layers' })
  await search.fill('Workshop cover')
  await page.locator('[data-layer-result="cover-photo"]').press('Enter')
  const image = canvas(page).locator('img[data-sigil-id="cover-photo"]')
  await expect(image).toHaveAttribute('data-sigil-selected', '1')
  const initial = await image.evaluate((el) => getComputedStyle(el).borderRadius)
  const source = await image.getAttribute('src')
  await button(page, 'Search commands').press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
  const query = palette.getByRole('combobox')
  await query.fill('Adjust corner radius')
  await expect(
    palette.getByRole('option', { name: 'Adjust corner radius', exact: true }),
  ).toBeVisible()
  await query.press('Enter')
  const group = page.getByRole('group', { name: 'Adjust corner radius', exact: true })
  const input = group.getByRole('textbox', { name: 'Corner radius', exact: true })
  await expect(input).toBeFocused()
  await group.getByRole('button', { name: '24px', exact: true }).press('Enter')
  await expect(image).toHaveCSS('border-radius', '24px')
  await group
    .getByRole('combobox', { name: 'Corners', exact: true })
    .selectOption({ label: 'Bottom left' })
  await group.getByRole('button', { name: '16px', exact: true }).press('Enter')
  await expect(image).toHaveCSS('border-bottom-left-radius', '16px')
  await expect(image).toHaveCSS('border-top-left-radius', '24px')
  await input.press('Escape')
  await expect(group).toBeHidden()
  await expect(image).toHaveCSS('border-radius', initial)
  await expect(image).toHaveAttribute('src', source!)
  expect(errors).toEqual([])
})

test('英文嵌入版可從指令面板預覽圖片陰影後取消', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1280, height: 820 })
  await page.goto('/fixtures/viewport-sdk.html?image-width')
  await page.getByRole('searchbox', { name: 'Search layers' }).fill('Workshop cover')
  await page.locator('[data-layer-result="cover-photo"]').press('Enter')
  const image = canvas(page).locator('img[data-sigil-id="cover-photo"]')
  await expect(image).toHaveAttribute('data-sigil-selected', '1')
  const initial = await image.evaluate((el) => getComputedStyle(el).boxShadow)
  const source = await image.getAttribute('src')

  await button(page, 'Search commands').press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
  const query = palette.getByRole('combobox')
  await query.fill('Adjust shadow')
  await expect(palette.getByRole('option', { name: 'Adjust shadow', exact: true })).toBeVisible()
  await query.press('Enter')
  const group = page.getByRole('group', { name: 'Adjust shadow', exact: true })
  const add = group.getByRole('button', { name: 'Add shadow', exact: true })
  const horizontal = group.getByRole('spinbutton', { name: 'Horizontal (px)', exact: true })
  await expect(add).toBeFocused()
  await add.press('Enter')
  await expect(horizontal).toBeFocused()
  await horizontal.fill('-3')
  await expect(image).toHaveCSS('box-shadow', /-3px 2px 6px 0px/)
  await group.getByRole('button', { name: 'Lifted', exact: true }).press('Enter')
  await expect(image).toHaveCSS('box-shadow', /0px 8px 20px -4px/)
  await group.getByRole('button', { name: 'Inset', exact: true }).press('Enter')
  await expect(image).toHaveCSS('box-shadow', /inset/)
  await horizontal.press('Escape')
  await expect(group).toBeHidden()
  await expect(image).toHaveCSS('box-shadow', initial)
  await expect(image).toHaveAttribute('src', source!)
  expect(errors).toEqual([])
})

test('英文嵌入版可從指令面板預覽圖片邊框後取消', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1280, height: 820 })
  await page.goto('/fixtures/viewport-sdk.html?image-width')
  await page.getByRole('searchbox', { name: 'Search layers' }).fill('Workshop cover')
  await page.locator('[data-layer-result="cover-photo"]').press('Enter')
  const image = canvas(page).locator('img[data-sigil-id="cover-photo"]')
  await expect(image).toHaveAttribute('data-sigil-selected', '1')
  const original = await image.evaluate((el) => getComputedStyle(el).borderTop)
  const source = await image.getAttribute('src')

  await button(page, 'Search commands').press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
  const query = palette.getByRole('combobox')
  await query.fill('Adjust border')
  await expect(palette.getByRole('option', { name: 'Adjust border', exact: true })).toBeVisible()
  await query.press('Enter')
  const form = page.getByRole('group', { name: 'Adjust border', exact: true })
  const width = form.getByRole('spinbutton', { name: 'Width (px)', exact: true })
  await expect(width).toBeFocused()
  await form.getByRole('button', { name: 'Bold', exact: true }).press('Enter')
  await expect(image).toHaveCSS('border-top-width', '3px')
  const tools = form.getByRole('group', { name: 'Appearance tools', exact: true })
  await expect(tools.getByRole('button', { name: 'Gradient', exact: true })).toHaveCount(0)
  const corners = tools.getByRole('button', { name: 'Corners', exact: true })
  await corners.press('Enter')
  const switchTool = form.getByRole('group', { name: 'Switch appearance tool', exact: true })
  const keepEditing = switchTool.getByRole('button', { name: 'Keep editing', exact: true })
  await expect(keepEditing).toBeFocused()
  await keepEditing.press('Escape')
  await expect(corners).toBeFocused()
  await expect(width).toHaveValue('3')
  await form
    .getByRole('combobox', { name: 'Border sides', exact: true })
    .selectOption({ label: 'Bottom' })
  await width.fill('7')
  await expect(image).toHaveCSS('border-bottom-width', '7px')
  await expect(image).toHaveCSS('border-top-width', '3px')
  await width.press('Escape')
  await expect(form).toBeHidden()
  await expect(image).toHaveCSS('border-top', original)
  await expect(image).toHaveAttribute('src', source!)
  expect(errors).toEqual([])
})

test('英文嵌入版可從指令面板預覽按鈕漸層後取消', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1280, height: 820 })
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.getByRole('searchbox', { name: 'Search layers' }).fill('Reserve a place')
  await page.locator('[data-layer-result="reserve-0"]').press('Enter')
  const selected = canvas(page).locator('[data-sigil-id="reserve-0"]')
  await expect(selected).toHaveAttribute('data-sigil-selected', '1')
  const original = await selected.evaluate((el) => getComputedStyle(el).backgroundImage)
  await button(page, 'Search commands').press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
  const query = palette.getByRole('combobox')
  await query.fill('Adjust gradient')
  await expect(palette.getByRole('option', { name: 'Adjust gradient', exact: true })).toBeVisible()
  await query.press('Enter')
  const form = page.getByRole('group', { name: 'Adjust gradient', exact: true })
  const angle = form.getByRole('spinbutton', { name: 'Angle (°)', exact: true })
  await expect(angle).toBeFocused()
  const colors = form.getByRole('button', { name: 'Page colors', exact: true })
  await colors.press('Enter')
  const swatches = form.getByRole('group', { name: 'Page colors', exact: true })
  await expect(swatches).toContainText('No reusable colors on this page')
  await colors.press('Escape')
  await expect(swatches).toBeHidden()
  await expect(form).toBeVisible()
  await form.getByRole('button', { name: 'Dawn', exact: true }).press('Enter')
  const positionSlider = form.getByRole('slider', { name: 'Stop position slider', exact: true })
  await positionSlider.press('ArrowRight')
  await expect(form.getByRole('spinbutton', { name: 'Position (%)', exact: true })).toHaveValue('1')
  await angle.fill('225')
  await expect(selected).toHaveCSS('background-image', /linear-gradient\(225deg,/)
  await expect(selected).toHaveCSS('background-image', /rgb\(248, 220, 189\) 1%/)
  await angle.press('Escape')
  await expect(form).toBeHidden()
  await expect(selected).toHaveCSS('background-image', original)
  expect(errors).toEqual([])
})

test('英文嵌入版可從指令面板預覽圖片不透明度後取消', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1280, height: 820 })
  await page.goto('/fixtures/viewport-sdk.html?image-width')
  await page.getByRole('searchbox', { name: 'Search layers' }).fill('Workshop cover')
  await page.locator('[data-layer-result="cover-photo"]').press('Enter')
  const image = canvas(page).locator('img[data-sigil-id="cover-photo"]')
  await expect(image).toHaveAttribute('data-sigil-selected', '1')
  await expect(image).toHaveCSS('opacity', '1')
  const src = await image.getAttribute('src')

  await button(page, 'Search commands').press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
  const query = palette.getByRole('combobox')
  await query.fill('Adjust opacity')
  await expect(palette.getByRole('option', { name: 'Adjust opacity', exact: true })).toBeVisible()
  await query.press('Enter')
  const group = page.getByRole('group', { name: 'Adjust opacity', exact: true })
  const amount = group.getByRole('spinbutton', { name: 'Opacity (%)', exact: true })
  const slider = group.getByRole('slider', { name: 'Opacity slider', exact: true })
  await expect(amount).toBeFocused()
  await expect(amount).toHaveValue('100')
  await group.getByRole('button', { name: '25%', exact: true }).press('Enter')
  await slider.press('ArrowRight')
  await expect(image).toHaveCSS('opacity', '0.26')
  await amount.fill('37.5')
  await expect(image).toHaveCSS('opacity', '0.375')
  await amount.press('Escape')
  await expect(group).toBeHidden()
  await expect(image).toHaveCSS('opacity', '1')
  await expect(image).toHaveAttribute('src', src!)
  expect(errors).toEqual([])
})

test('英文嵌入版可從指令面板預覽圖片方向後取消', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1280, height: 820 })
  await page.goto('/fixtures/viewport-sdk.html?image-width')
  await page.getByRole('searchbox', { name: 'Search layers' }).fill('Workshop cover')
  await page.locator('[data-layer-result="cover-photo"]').press('Enter')
  const image = canvas(page).locator('img[data-sigil-id="cover-photo"]')
  await expect(image).toHaveAttribute('data-sigil-selected', '1')
  const src = await image.getAttribute('src')

  await button(page, 'Search commands').press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
  const query = palette.getByRole('combobox')
  await query.fill('Rotate and flip')
  await expect(palette.getByRole('option', { name: 'Rotate and flip', exact: true })).toBeVisible()
  await query.press('Enter')
  const group = page.getByRole('group', { name: 'Rotate and flip', exact: true })
  const angle = group.getByRole('spinbutton', { name: 'Angle (°)', exact: true })
  await expect(angle).toBeFocused()
  await group.getByRole('button', { name: 'Left 90°', exact: true }).press('Enter')
  await expect(image).toHaveCSS('rotate', '-90deg')
  await group.getByRole('button', { name: 'Flip horizontally', exact: true }).press('Enter')
  await expect(image).toHaveCSS('scale', '-1 1')
  await angle.press('Escape')
  await expect(group).toBeHidden()
  await expect(image).toHaveCSS('rotate', 'none')
  await expect(image).toHaveCSS('scale', 'none')
  await expect(image).toHaveAttribute('src', src!)
  expect(errors).toEqual([])
})
