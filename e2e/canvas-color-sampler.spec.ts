import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })
const component = (page: Page, id: string) =>
  page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="' + id + '"]')
const target: ComponentNode = {
  id: 'sample-target',
  name: '報名資訊',
  type: 'text',
  tagName: 'h2',
  content: '秋日設計工作坊',
  style: { color: '#172033', 'background-color': '#fff', padding: '12px', margin: '0 0 12px' },
}
const source: ComponentNode = {
  id: 'sample-source',
  name: '主題卡片',
  type: 'text',
  tagName: 'p',
  content: '印刷與色彩 · 10.12',
  style: {
    color: '#fff',
    'background-color': '#10746b',
    padding: '24px',
    margin: '0',
    border: '3px solid #daaf55',
  },
  responsiveStyles: { mobile: { 'background-color': '#23468c' } },
}
const doc: SigilDoc = {
  version: 1,
  meta: { title: '秋日設計工作坊' },
  root: { id: 'page', type: 'section', children: [target, source] },
}

async function pointAt(page: Page, source: Locator, touch = false) {
  const box = (await source.boundingBox())!
  const stage = (await page.locator('.sigil-sampler-stage').boundingBox())!
  const x = Math.max(box.x, stage.x) + 15
  const y = Math.max(box.y, stage.y) + 15
  expect(x).toBeLessThan(Math.min(box.x + box.width, stage.x + stage.width))
  expect(y).toBeLessThan(Math.min(box.y + box.height, stage.y + stage.height))
  if (touch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
}

test('Studio 在畫布挑選背景與邊框色，取消保留草稿，套用後可復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    doc,
  )
  await page.goto('/activity/')
  const destination = component(page, target.id)
  const origin = component(page, source.id)
  const row = page.getByRole('treeitem', { name: '報名資訊', exact: true })
  await row.press('Shift+F10')
  await page.getByRole('menuitem', { name: '調整背景顏色', exact: true }).press('Enter')
  const tool = page.getByRole('group', { name: '調整背景顏色', exact: true })
  const field = tool.getByRole('textbox', { name: '背景顏色', exact: true })
  const trigger = button(tool, '從畫布取色')
  const picker = page.getByRole('dialog', { name: '從畫布取色', exact: true })
  await field.fill('#fdeaba')
  await trigger.click()
  await expect(picker).toBeVisible()
  await pointAt(page, origin)
  await expect(picker.getByRole('status')).toHaveText('主題卡片')
  await expect(button(picker, '背景 #10746b')).toBeVisible()
  await expect(button(picker, '邊框 #daaf55')).toBeVisible()
  await expect(destination).toHaveCSS('background-color', 'rgb(253, 234, 186)')
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('studio-sampler.png') })
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(field).toHaveValue('#fdeaba')
  await trigger.press('Enter')
  await page.keyboard.press('ArrowRight')
  await expect(picker.getByRole('status')).toHaveText('主題卡片')
  await button(picker, '邊框 #daaf55').press('Enter')
  await expect(trigger).toBeFocused()
  await expect(field).toHaveValue('#daaf55')
  await expect(destination).toHaveCSS('background-color', 'rgb(218, 175, 85)')
  await expect(button(page, '存檔')).toBeDisabled()
  await expect(destination).toHaveAttribute('data-sigil-selected', '1')
  await button(tool, '套用背景顏色').click()
  await expect(tool).toBeHidden()
  await expect(button(page, '存檔')).toBeEnabled()
  await button(page, '復原').click()
  await expect(destination).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(origin).toHaveCSS('background-color', 'rgb(16, 116, 107)')
  expect(errors).toEqual([])
})

async function setupSdk(page: Page, children: ComponentNode[] = [target, source]) {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&plain-colors')
  await page.evaluate((children) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children })
    engine.select(children[0]!.id)
  }, children)
  return errors
}

async function openTool(page: Page, title: string, query = title) {
  await button(page, 'Search commands').click()
  const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
  await palette.getByRole('combobox').fill(query)
  await palette.getByRole('option', { name: title, exact: true }).click()
  return page.getByRole('group', { name: title, exact: true })
}
const sampler = (page: Page) => page.getByRole('dialog', { name: 'Pick from canvas', exact: true })

const photo: ComponentNode = {
  id: 'palette-photo',
  name: 'Poster',
  type: 'image',
  attributes: { src: '/palette-fixture.png', alt: 'Poster' },
  style: {
    display: 'block',
    width: '160px',
    height: '160px',
    'box-sizing': 'content-box',
    padding: '6px',
    border: '4px solid #123456',
    'object-fit': 'cover',
    'object-position': '100% 50%',
    'background-color': '#daeefd',
  },
}
async function routePoster(page: Page) {
  const png = await page.evaluate(() => {
    const image = document.createElement('canvas')
    image.width = 320
    image.height = 160
    const context = image.getContext('2d')!
    context.fillStyle = '#990000'
    context.fillRect(0, 0, 160, 160)
    context.fillStyle = '#184ba6'
    context.fillRect(0, 0, 80, 32)
    context.fillStyle = '#b489ff'
    context.fillRect(80, 0, 80, 32)
    context.fillStyle = '#00755f'
    context.fillRect(160, 0, 80, 160)
    context.fillStyle = '#ffd966'
    context.fillRect(240, 0, 80, 160)
    context.fillStyle = '#22668c'
    context.fillRect(230, 0, 1, 160)
    context.clearRect(288, 0, 32, 160)
    context.fillStyle = '#ff000080'
    context.fillRect(288, 0, 16, 160)
    return image.toDataURL().split(',')[1]!
  })
  await page.route('**/palette-fixture.png', (route) =>
    route.fulfill({ contentType: 'image/png', body: Buffer.from(png, 'base64') }),
  )
}
async function photoPoint(page: Page, x: number, y: number, touch = false) {
  const box = (await component(page, photo.id).boundingBox())!
  const left = box.x + (box.width * (x + 10)) / 180
  const top = box.y + (box.height * (y + 10)) / 180
  if (touch) await page.touchscreen.tap(left, top)
  else await page.mouse.click(left, top)
}

test('Studio 從活動照片取色，拖動放大鏡後先試色再復原', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/activity/')
  const picture = component(page, 'activity-image')
  await expect
    .poll(() => picture.evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0)
  await page.getByRole('treeitem', { name: '活動標題', exact: true }).click()
  await button(page, '搜尋指令').click()
  const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
  await palette.getByRole('combobox').fill('取色')
  await palette.getByRole('option', { name: '調整背景顏色', exact: true }).click()
  const tool = page.getByRole('group', { name: '調整背景顏色', exact: true })
  await button(tool, '從畫布取色').click()
  const picker = page.getByRole('dialog', { name: '從畫布取色', exact: true })
  const box = (await picture.boundingBox())!
  await page.mouse.click(box.x + box.width * 0.36, box.y + box.height * 0.54)
  const pixel = picker.getByRole('button', { name: /圖片取色點 #[\da-f]{6}/ })
  await expect(pixel).toBeFocused()
  const marker = picker.locator('.sigil-image-probe')
  const start = (await marker.boundingBox())!
  await page.mouse.move(start.x + 10, start.y + 10)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.67, box.y + box.height * 0.6, { steps: 6 })
  await page.mouse.up()
  await expect.poll(async () => (await marker.boundingBox())!.x).toBeGreaterThan(start.x + 70)
  const lens = picker.locator('.sigil-sampler-lens')
  await expect(lens).toBeVisible()
  const color = await lens.locator('code').innerText()
  await expect(pixel).toContainText(color)
  await expect(picker.getByRole('button', { name: /圖片代表色 #/ }).first()).toBeVisible()
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('studio-photo-pick.png') })
  await pixel.click()
  await expect(tool.getByRole('textbox', { name: '背景顏色', exact: true })).toHaveValue(color)
  await expect(button(page, '存檔')).toBeDisabled()
  await button(tool, '套用背景顏色').click()
  const title = component(page, 'activity-title')
  await expect(title).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await button(page, '復原').click()
  await expect(title).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  expect(errors).toEqual([])
})

test('照片依靠右裁切取色，方向鍵以原圖像素微調，代表色排除被裁掉的色塊', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 850 })
  await routePoster(page)
  const errors = await setupSdk(page, [target, photo])
  await page.getByRole('combobox', { name: 'Editing zoom' }).selectOption('1.5')
  const panel = await openTool(page, 'Adjust background color')
  const trigger = button(panel, 'Pick from canvas')
  await trigger.click()
  const picker = sampler(page)
  await photoPoint(page, 40, 62)
  const pixel = picker.getByRole('button', { name: /Image pixel/ })
  await expect(pixel).toHaveAccessibleName('Image pixel #00755f')
  await expect(button(picker, 'Image palette #990000')).toHaveCount(0)
  await expect(button(picker, 'Image palette #ffd966')).toBeVisible()
  await button(picker, 'Cancel').click()
  await trigger.press('Enter')
  await page.keyboard.press('ArrowRight')
  await expect(pixel).toHaveAccessibleName('Image pixel #ffd966')
  await pixel.press('Shift+ArrowLeft')
  await expect(pixel).toHaveAccessibleName('Image pixel #22668c')
  await pixel.press('ArrowLeft')
  await expect(pixel).toHaveAccessibleName('Image pixel #00755f')
  await pixel.press('ArrowRight')
  await pixel.press('Enter')
  await expect(trigger).toBeFocused()
  await expect(component(page, target.id)).toHaveCSS('background-color', 'rgb(34, 102, 140)')
  await button(panel, 'Cancel').click()
  await expect(component(page, target.id)).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  expect(errors).toEqual([])
})

test('跨來源照片沿用元件色票，不重新請求或嘗試猜色', async ({ page }) => {
  const remote = 'https://placehold.co/sigil-preview.svg'
  let requests = 0
  page.on('request', (request) => {
    if (request.url() === remote) requests++
  })
  const errors = await setupSdk(page, [
    target,
    { ...photo, attributes: { src: remote, alt: 'Poster' } },
  ])
  await expect
    .poll(() => component(page, photo.id).evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBe(200)
  const panel = await openTool(page, 'Adjust background color')
  await button(panel, 'Pick from canvas').click()
  const picker = sampler(page)
  const before = requests
  await photoPoint(page, 42, 37)
  await expect(picker).toContainText('Image pixels are unavailable')
  await expect(picker.getByRole('button', { name: /Image pixel/ })).toHaveCount(0)
  await expect(picker.locator('.sigil-sampler-lens')).toBeHidden()
  await button(picker, 'Border #123456').click()
  await expect(component(page, target.id)).toHaveCSS('background-color', 'rgb(18, 52, 86)')
  expect(requests).toBe(before)
  await button(panel, 'Cancel').click()
  await expect(component(page, target.id)).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  expect(errors).toEqual([])
})

test('換圖後清除舊色點，可重選新圖，構圖變更後拒絕舊色票', async ({ page }) => {
  await routePoster(page)
  const errors = await setupSdk(page, [target, photo])
  const panel = await openTool(page, 'Adjust background color')
  await button(panel, 'Pick from canvas').click()
  const picker = sampler(page)
  const picture = component(page, photo.id)
  await photoPoint(page, 40, 62)
  await expect(button(picker, 'Image pixel #00755f')).toBeFocused()
  await picture.evaluate((el) => {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#4675be'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ;(el as HTMLImageElement).src = canvas.toDataURL()
  })
  await expect(picker).toContainText('The image or framing changed')
  await expect(picker.locator('.sigil-sampler-lens')).toBeHidden()
  await expect(picker.getByRole('button', { name: /Image pixel/ })).toHaveCount(0)
  await expect(picker.getByRole('button').filter({ hasText: 'Text' }).first()).toBeFocused()
  await photoPoint(page, 39, 60)
  await expect(button(picker, 'Image pixel #4675be')).toBeFocused()
  await picture.evaluate((el) => {
    ;(el as HTMLElement).style.objectPosition = '0% 50%'
  })
  await button(picker, 'Image palette #4675be').click()
  await expect(picker).toContainText('The image or framing changed')
  await expect(picker.locator('.sigil-sampler-lens')).toBeHidden()
  await button(picker, 'Cancel').click()
  await expect(component(page, target.id)).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await button(panel, 'Cancel').click()
  expect(errors).toEqual([])
})

test('旋轉圖片無法對準原圖時只提供元件色票', async ({ page }) => {
  await routePoster(page)
  const errors = await setupSdk(page, [
    target,
    { ...photo, style: { ...photo.style, transform: 'rotate(12deg)' } },
  ])
  const panel = await openTool(page, 'Adjust background color')
  await button(panel, 'Pick from canvas').click()
  await photoPoint(page, 80, 80)
  const picker = sampler(page)
  await expect(picker).toContainText('cannot be sampled precisely')
  await expect(picker.locator('.sigil-sampler-lens')).toBeHidden()
  await expect(button(picker, 'Fill #daeefd')).toBeVisible()
  await button(picker, 'Cancel').click()
  await button(panel, 'Cancel').click()
  expect(errors).toEqual([])
})

test.describe('320 px 圖片取色', () => {
  test.use({ viewport: { width: 320, height: 780 }, hasTouch: true })
  test('完整顯示略過留白和透明點，保留像素透明度或試用代表色', async ({ page }, info) => {
    await routePoster(page)
    const errors = await setupSdk(page, [
      target,
      {
        ...photo,
        style: { ...photo.style, 'object-fit': 'contain', 'object-position': '50% 50%' },
      },
    ])
    await button(page, 'Mobile').tap()
    await page.getByRole('combobox', { name: 'Editing zoom' }).selectOption('fit')
    const panel = await openTool(page, 'Adjust background color')
    const trigger = button(panel, 'Pick from canvas')
    await trigger.tap()
    const picker = sampler(page)
    await photoPoint(page, 40, 15, true)
    await expect(picker).toContainText('outside the picture')
    await expect(button(picker, 'Border #123456')).toBeVisible()
    await photoPoint(page, 156, 80, true)
    const pixel = picker.getByRole('button', { name: /Image pixel/ })
    await expect(pixel).toBeDisabled()
    await expect(picker).toContainText('pixel is transparent')
    await photoPoint(page, 148, 80, true)
    await expect(pixel).toHaveAccessibleName('Image pixel #ff000080')
    await pixel.tap()
    await expect(panel.getByRole('textbox', { name: 'Background color', exact: true })).toHaveValue(
      '#ff000080',
    )
    await trigger.tap()
    await photoPoint(page, 60, 65, true)
    await expect(pixel).toHaveAccessibleName('Image pixel #990000')
    const tones = picker.getByRole('group', { name: 'Image palette', exact: true })
    await expect(tones.getByRole('button', { name: /Image palette #/ })).toHaveCount(6)
    expect(
      await tones.getByRole('button').evaluateAll((buttons) =>
        buttons.every((button) => {
          const r = button.getBoundingClientRect()
          return r.left >= 0 && r.right <= 320 && r.width >= 44 && r.height >= 44
        }),
      ),
    ).toBe(true)
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('sdk-photo-pick-320.png') })
    await button(picker, 'Image palette #00755f').tap()
    await expect(component(page, target.id)).toHaveCSS('background-color', 'rgb(0, 117, 95)')
    await button(panel, 'Cancel').tap()
    await expect(component(page, target.id)).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    expect(errors).toEqual([])
  })
})

test.describe('手機觸控', () => {
  test.use({ viewport: { width: 320, height: 780 }, hasTouch: true })
  test('SDK 以目前裝置的背景試文字色，檢查對比且只套用到手機', async ({ page }, info) => {
    const errors = await setupSdk(page)
    await button(page, 'Mobile').tap()
    await page.getByRole('combobox', { name: 'Editing zoom', exact: true }).selectOption('fit')
    const panel = await openTool(page, 'Adjust text color', 'eyedropper')
    const trigger = button(panel, 'Pick from canvas')
    const dest = component(page, target.id)
    const origin = component(page, source.id)
    await expect(origin).toHaveCSS('background-color', 'rgb(35, 70, 140)')
    await trigger.tap()
    const dialog = sampler(page)
    await expect(dialog).toBeVisible()
    await pointAt(page, origin, true)
    const color = button(dialog, 'Fill #23468c')
    await expect(color).toBeVisible()
    expect(
      await dialog.getByRole('button').evaluateAll((items) =>
        items.every((item) => {
          const box = item.getBoundingClientRect()
          return box.width >= 44 && box.height >= 44 && box.left >= 0 && box.right <= 320
        }),
      ),
    ).toBe(true)
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('sdk-sampler-320.png') })
    await color.tap()
    await expect(dialog).toBeHidden()
    await expect(dest).toHaveCSS('color', 'rgb(35, 70, 140)')
    await expect(panel.locator('.sigil-appearance-contrast')).toContainText(/Preview contrast \d/)
    await expect(page.locator('.sigil-appearance-contrast-source iframe')).toHaveAttribute(
      'sandbox',
      'allow-same-origin',
    )
    const read = () =>
      page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const layer = engine.toJSON().root.children![0]!
        return [
          engine.getSelection(),
          layer.style?.color,
          layer.responsiveStyles?.mobile?.color ?? null,
        ]
      })
    expect(await read()).toEqual([target.id, '#172033', null])
    await button(panel, 'Apply text color').tap()
    expect(await read()).toEqual([target.id, '#172033', '#23468c'])
    // WebKit reports Playwright's probes of the scriptless contrast frame.
    const denial =
      "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
    expect(errors.filter((error) => info.project.name !== 'webkit' || error !== denial)).toEqual([])
  })
})

test('取色可跨過隱藏圖層，捲動到遠處取上層背景並回到原位', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 })
  const errors = await setupSdk(page, [
    target,
    { id: 'skip', type: 'text', content: 'hidden', style: { display: 'none' } },
    {
      id: 'distant',
      name: 'End card',
      type: 'section',
      style: { 'margin-top': '1450px', 'background-color': '#fbeddc', padding: '20px' },
      children: [
        { id: 'caption', type: 'text', content: 'Caption', style: { color: 'rgb(255, 0, 0)' } },
      ],
    },
  ])
  const dest = component(page, target.id)
  const caption = component(page, 'caption')
  const panel = await openTool(page, 'Adjust background color')
  const trigger = button(panel, 'Pick from canvas')
  const dialog = sampler(page)
  const offset = () => dest.evaluate((el) => el.ownerDocument.defaultView!.scrollY)
  const start = await offset()
  await trigger.press('Enter')
  await page.keyboard.press('ArrowRight')
  await expect(dialog.getByRole('status')).toHaveText('End card')
  await expect.poll(offset).toBeGreaterThan(start + 500)
  await expect(caption).toBeInViewport()
  await pointAt(page, caption)
  await expect(button(dialog, 'Text #ff0000')).toBeVisible()
  const layers = dialog.getByRole('combobox', { name: 'Source layer and parents' })
  await layers.selectOption({ label: 'End card' })
  await expect(button(dialog, 'Fill #fbeddc')).toBeVisible()
  await layers.selectOption({ label: 'Caption' })
  await button(dialog, 'Parent fill #fbeddc').click()
  await expect.poll(offset).toBe(start)
  await expect(dest).toHaveCSS('background-color', 'rgb(251, 237, 220)')
  await trigger.click()
  await page.keyboard.press('ArrowRight')
  await expect.poll(offset).toBeGreaterThan(start + 500)
  await button(dialog, 'Cancel').click()
  await expect.poll(offset).toBe(start)
  await expect(dest).toHaveCSS('background-color', 'rgb(251, 237, 220)')
  await button(panel, 'Cancel').click()
  await expect(dest).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  expect(errors).toEqual([])
})

test('放大後可拖曳捲動畫布取半透明色，保留倍率與選取', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 850 })
  const errors = await setupSdk(page, [
    target,
    {
      ...source,
      style: {
        margin: '180px 0 800px',
        padding: '25px',
        'background-color': 'rgba(202, 47, 83, 0.5)',
      },
    },
  ])
  const zoom = page.getByRole('combobox', { name: 'Editing zoom' })
  await zoom.selectOption('1.5')
  const panel = await openTool(page, 'Adjust background color')
  const dest = component(page, target.id)
  const offset = () => dest.evaluate((el) => el.ownerDocument.defaultView!.scrollY)
  const start = await offset()
  await button(panel, 'Pick from canvas').click()
  const dialog = sampler(page)
  const stage = (await page.locator('.sigil-sampler-stage').boundingBox())!
  const x = stage.x + stage.width / 2
  const y = stage.y + stage.height - 20
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y - 230, { steps: 5 })
  await page.mouse.up()
  await expect.poll(offset).toBeGreaterThan(start + 100)
  await expect(dialog.getByRole('status')).toHaveText(target.name!)
  await pointAt(page, component(page, source.id))
  await button(dialog, 'Fill rgba(202, 47, 83, 0.5)').click()
  await expect(dest).toHaveCSS('background-color', 'rgba(202, 47, 83, 0.5)')
  await expect.poll(offset).toBe(start)
  await expect(zoom).toHaveValue('1.5')
  await expect(dest).toHaveAttribute('data-sigil-selected', '1')
  await button(panel, 'Cancel').click()
  expect(errors).toEqual([])
})

test('取色時宿主換掉選取，關閉取色器並清除預覽', async ({ page }) => {
  const errors = await setupSdk(page)
  const panel = await openTool(page, 'Adjust background color')
  await panel.getByRole('textbox', { name: 'Background color', exact: true }).fill('#d8ecfa')
  await button(panel, 'Pick from canvas').click()
  await expect(sampler(page)).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.select('sample-source')
  })
  await expect(sampler(page)).toHaveCount(0)
  await expect(panel).toBeHidden()
  await expect(component(page, target.id)).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(component(page, source.id)).toHaveAttribute('data-sigil-selected', '1')
  expect(errors).toEqual([])
})

for (const [tool, css, value] of [
  ['Adjust gradient', 'background-image', 'Stop 2 #ff9020'],
  ['Adjust border', 'border-top-color', 'Shadow 1 #ff9020'],
  ['Adjust shadow', 'box-shadow', 'Fill #ff9020'],
] as const) {
  test(tool + ' 在外觀編輯中取色，取消時還原', async ({ page }) => {
    const errors = await setupSdk(page, [
      {
        ...target,
        type: 'button',
        tagName: 'button',
        style: {
          ...target.style,
          'background-image': 'linear-gradient(90deg, #310724, #f1fffc)',
          border: '2px solid #111111',
          'box-shadow': '2px 4px 10px #c2d2ff',
        },
      },
      {
        ...source,
        style: {
          ...source.style,
          'background-color': tool === 'Adjust shadow' ? '#ff9020' : '#260209',
          'background-image':
            tool === 'Adjust gradient' ? 'linear-gradient(90deg, #23468c, #ff9020)' : 'none',
          'box-shadow': tool === 'Adjust border' ? '0px 4px 6px #ff9020' : 'none',
        },
      },
    ])
    const dest = component(page, target.id)
    const original = await dest.evaluate(
      (element, css) => getComputedStyle(element).getPropertyValue(css),
      css,
    )
    const panel = await openTool(page, tool)
    const trigger = button(panel, 'Pick from canvas')
    await trigger.click()
    const dialog = sampler(page)
    await button(dialog, 'Next component').click()
    await button(dialog, value).click()
    await expect(dest).toHaveCSS(css, /rgb\(255, 144, 32\)/)
    await expect(trigger).toBeFocused()
    await trigger.press('Escape')
    await expect(panel).toBeHidden()
    await expect(dest).toHaveCSS(css, original)
    expect(errors).toEqual([])
  })
}

test('Studio 以取色搜尋兩種顏色工具，從主按鈕取色不會跟隨連結', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/activity/')
  await page.getByRole('treeitem', { name: '活動標題', exact: true }).click()
  await button(page, '搜尋指令').click()
  const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
  await palette.getByRole('combobox').fill('從畫布取色')
  await expect(palette.getByRole('option', { name: '調整文字顏色', exact: true })).toBeVisible()
  await palette.getByRole('option', { name: '調整背景顏色', exact: true }).click()
  const panel = page.getByRole('group', { name: '調整背景顏色', exact: true })
  await button(panel, '從畫布取色').click()
  const dialog = page.getByRole('dialog', { name: '從畫布取色', exact: true })
  const link = page
    .frameLocator('.sigil-canvas-iframe')
    .getByRole('link', { name: '查看活動資訊', exact: true })
  await pointAt(page, link)
  await expect(dialog.getByRole('status')).toHaveText('主要行動')
  const layers = dialog.getByRole('combobox', { name: '來源元件與上層容器' })
  await layers.selectOption({ label: '主視覺' })
  await expect(button(dialog, '背景 #f8f4eb')).toBeVisible()
  await layers.selectOption({ label: '主要行動' })
  await expect(button(dialog, '背景 #243e83')).toBeVisible()
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('activity-colors.png') })
  await button(dialog, '背景 #243e83').click()
  const heading = component(page, 'activity-title')
  await expect(heading).toHaveCSS('background-color', 'rgb(36, 62, 131)')
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await expect(link).toBeInViewport()
  expect(await link.evaluate((el) => el.ownerDocument.location.hash)).toBe('')
  await button(panel, '取消').click()
  await expect(heading).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  expect(errors).toEqual([])
})
