import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { findNode } from '@cluion/sigil-core'
import { createActivityDocument } from '../examples/laravel/resources/js/activity-template'
import { prepareDemo } from './demo-fixture'
import { enforcedPolicy } from './security-policy'

const draftKey = 'sigil-demo-activity-v1'
const image = (page: Page, id = 'activity-image') =>
  page.frameLocator('.sigil-canvas-iframe').locator('img[data-sigil-id="' + id + '"]')
const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })

async function load(page: Page, url: string) {
  const response = await page.goto(url)
  expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
}

async function studio(page: Page, touch = false, position = '23% 64%') {
  const errors = await prepareDemo(page)
  await load(page, '/activity/')
  const cover = image(page)
  await expect(cover).toHaveJSProperty('naturalWidth', 1200)
  const doc = createActivityDocument(undefined, (await cover.getAttribute('src'))!)
  const photo = findNode(doc.root, 'activity-image')!
  photo.style = {
    ...photo.style,
    'box-sizing': 'border-box',
    padding: '14px 24px',
    border: '4px solid #28435c',
    height: '340px',
    'object-position': position,
  }
  photo.responsiveStyles = { mobile: { height: '125px' } }
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key!, value!),
    [draftKey, JSON.stringify(doc)],
  )
  await page.reload()
  await cover.scrollIntoViewIfNeeded()
  const box = (await cover.boundingBox())!
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  if (touch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  await expect(cover).toHaveAttribute('data-sigil-selected', '1')
  const open = button(page.getByRole('toolbar', { name: '元件操作' }), '調整圖片構圖')
  if (touch) await open.tap()
  else await open.press('Enter')
  return { cover, errors }
}

function framing(page: Page, en = false) {
  const group = page.getByRole('group', { name: en ? 'Image framing' : '圖片構圖', exact: true })
  return {
    group,
    source: button(group, en ? 'Source image' : '原圖'),
    result: button(group, en ? 'Crop result' : '裁切結果'),
    original: group.locator('.sigil-framing-surface img'),
    guide: group.locator('.sigil-framing-crop-guide'),
    pan: button(group, en ? 'Pan crop' : '拖曳調整裁切'),
    fit: group.getByRole('combobox', { name: en ? 'Image fit' : '圖片適應方式' }),
    ratio: group.getByRole('combobox', { name: en ? 'Frame ratio' : '裁切比例' }),
    x: group.getByRole('spinbutton', { name: en ? 'Horizontal focus (%)' : '水平焦點 (%)' }),
    y: group.getByRole('spinbutton', { name: en ? 'Vertical focus (%)' : '垂直焦點 (%)' }),
  }
}

function contentBox(el: Locator) {
  return el.evaluate((node: HTMLImageElement) => {
    const style = getComputedStyle(node)
    const box = node.getBoundingClientRect()
    const side = (edge: string) =>
      parseFloat(style.getPropertyValue('padding-' + edge)) +
      parseFloat(style.getPropertyValue('border-' + edge + '-width'))
    return {
      left: side('left'),
      top: side('top'),
      width: box.width - side('left') - side('right'),
      height: box.height - side('top') - side('bottom'),
      naturalWidth: node.naturalWidth,
      naturalHeight: node.naturalHeight,
      position: style.objectPosition,
      fit: style.objectFit,
    }
  })
}

async function checkGuide(photo: Locator, ui: ReturnType<typeof framing>) {
  const box = await contentBox(photo)
  const [x, y] = box.position.split(' ').map(parseFloat)
  const scale = Math.max(box.width / box.naturalWidth, box.height / box.naturalHeight)
  const width = box.width / (scale * box.naturalWidth)
  const height = box.height / (scale * box.naturalHeight)
  const expected = [((1 - width) * x!) / 100, ((1 - height) * y!) / 100, width, height]
  await expect(ui.guide).toBeVisible()
  await expect
    .poll(async () => {
      const guide = (await ui.guide.boundingBox())!
      const source = (await ui.original.boundingBox())!
      const actual = [
        (guide.x - source.x) / source.width,
        (guide.y - source.y) / source.height,
        guide.width / source.width,
        guide.height / source.height,
      ]
      return Math.max(...actual.map((value, i) => Math.abs(value - expected[i]!)))
    })
    .toBeLessThan(0.012)
  return { box, expected }
}

// Average the same interior region of two browser-painted images at a common resolution.
async function paintedTile(
  page: Page,
  target: Locator,
  box: { left: number; top: number; width: number; height: number },
) {
  const capture = await target.screenshot({ animations: 'disabled', scale: 'css' })
  return page.evaluate(
    async ({ data, box }) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + data
      await img.decode()
      const tile = document.createElement('canvas')
      tile.width = tile.height = 12
      const ctx = tile.getContext('2d')!
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(
        img,
        box.left + box.width * 0.1,
        box.top + box.height * 0.1,
        box.width * 0.8,
        box.height * 0.8,
        0,
        0,
        tile.width,
        tile.height,
      )
      return Array.from(ctx.getImageData(0, 0, tile.width, tile.height).data).filter(
        (_, i) => i % 4 !== 3,
      )
    },
    { data: capture.toString('base64'), box },
  )
}
const meanDifference = (a: number[], b: number[]) =>
  a.reduce((sum, n, i) => sum + Math.abs(n - b[i]!), 0) / a.length

async function shot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('crop-preview-' + name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

test('原圖裁切框與畫布像素吻合，拖曳可取消、放開一次復原，重算縮放與斷點尺寸', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const { cover, errors } = await studio(page)
  const ui = framing(page)
  const undo = button(page, '復原'),
    redo = button(page, '重做'),
    save = button(page, '存檔')
  const stored = () => page.evaluate((key) => localStorage.getItem(key), draftKey)
  const before = await stored()
  await expect(cover).toHaveCSS('object-position', '23% 64%')
  await expect(ui.source).toHaveAttribute('aria-pressed', 'true')
  const initial = await checkGuide(cover, ui)
  expect(initial.box).toMatchObject({
    naturalWidth: 1200,
    naturalHeight: 800,
    left: 28,
    top: 18,
    fit: 'cover',
  })
  await shot(page, info, 'desktop-guide')
  await ui.result.press('Enter')
  await expect(ui.result).toHaveAttribute('aria-pressed', 'true')
  const preview = ui.pan.locator('img')
  await expect(preview).toHaveJSProperty('naturalWidth', 1200)
  const initialPixels = await paintedTile(page, cover, initial.box)
  const previewPixels = () => paintedTile(page, ui.pan, previewBox)
  const previewBox = await contentBox(ui.pan)
  expect(
    Math.abs(previewBox.width / previewBox.height - initial.box.width / initial.box.height),
  ).toBeLessThan(0.02)
  const beforeError = meanDifference(initialPixels, await previewPixels())
  expect(beforeError).toBeLessThan(12)
  async function startDrag() {
    await ui.pan.scrollIntoViewIfNeeded()
    const rect = (await ui.pan.boundingBox())!
    const excess = previewBox.height * 1.5 - previewBox.width
    expect(excess).toBeGreaterThan(18)
    await page.mouse.move(rect.x + rect.width * 0.6, rect.y + rect.height * 0.55)
    await page.mouse.down()
    await page.mouse.move(rect.x + rect.width * 0.6 - excess * 0.45, rect.y + rect.height * 0.55, {
      steps: 8,
    })
    await expect
      .poll(async () => Math.abs(Number(await ui.x.inputValue()) - 68))
      .toBeLessThanOrEqual(2)
    await expect(ui.y).toHaveValue('64')
    await expect(undo).toBeDisabled()
    await expect(save).toBeDisabled()
    expect(await stored()).toBe(before)
  }
  await startDrag()
  const cancelledPixels = await previewPixels()
  expect(meanDifference(initialPixels, cancelledPixels)).toBeGreaterThan(12)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(ui.x).toHaveValue('23')
  await expect(cover).toHaveCSS('object-position', '23% 64%')
  await expect(undo).toBeDisabled()
  await expect(save).toBeDisabled()
  expect(meanDifference(initialPixels, await previewPixels())).toBeLessThan(12)
  await startDrag()
  await page.mouse.up()
  const point = (await ui.x.inputValue()) + '% 64%'
  await expect(cover).toHaveCSS('object-position', point)
  const committedPixels = await paintedTile(page, cover, await contentBox(cover))
  const afterError = meanDifference(committedPixels, await previewPixels())
  const moved = meanDifference(initialPixels, committedPixels)
  expect(afterError).toBeLessThan(12)
  expect(moved).toBeGreaterThan(12)
  await shot(page, info, 'desktop-result')
  await undo.press('Enter')
  await expect(cover).toHaveCSS('object-position', '23% 64%')
  await expect(undo).toBeDisabled()
  await expect(save).toBeDisabled()
  await redo.press('Enter')
  await expect(cover).toHaveCSS('object-position', point)
  await ui.source.press('Enter')
  await page.setViewportSize({ width: 1280, height: 900 })
  const resized = await checkGuide(cover, ui)
  expect(Math.abs(initial.box.width - resized.box.width)).toBeGreaterThan(20)
  await button(page, '手機').press('Enter')
  await expect(cover).toHaveCSS('object-position', point)
  const mobile = await checkGuide(cover, ui)
  expect(mobile.expected[3]).toBeLessThan(1)
  await info.attach('paint-and-geometry', {
    body: JSON.stringify({ initial, resized, mobile, beforeError, afterError, moved }),
    contentType: 'application/json',
  })
  expect(errors).toEqual([])
})

test('先預覽手機自訂裁切比例，套用後和實際畫布一致並可單步復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const { cover, errors } = await studio(page)
  const ui = framing(page)
  const desktop = await contentBox(cover)
  await button(page, '手機').press('Enter')
  await expect(cover).toHaveCSS('height', '125px')
  const mobile = await contentBox(cover)
  const width = ui.group.getByRole('spinbutton', { name: '比例寬', exact: true })
  const height = ui.group.getByRole('spinbutton', { name: '比例高', exact: true })
  const apply = button(ui.group, '套用比例')
  const preview = button(ui.group, '比例預覽')
  await expect(width).toBeHidden()

  await ui.ratio.selectOption('custom')
  await expect(width).toBeFocused()
  await width.fill('0')
  await expect(width).toHaveAttribute('aria-invalid', 'true')
  await expect(apply).toBeDisabled()
  await width.press('Escape')
  await expect(ui.ratio).toBeFocused()
  await expect(width).toBeHidden()
  await expect(cover).toHaveCSS('height', '125px')
  await expect(button(page, '存檔')).toBeDisabled()

  await ui.ratio.selectOption('custom')
  await width.fill('5')
  await height.fill('2')
  await expect(preview).toHaveAttribute('aria-pressed', 'true')
  await expect(ui.original).toBeVisible()
  await expect(cover).toHaveCSS('height', '125px')
  await expect(button(page, '存檔')).toBeDisabled()
  await ui.source.press('Enter')
  await expect(ui.guide).toBeVisible()
  await preview.press('Enter')
  const projected = (await ui.original.boundingBox())!
  await shot(page, info, 'custom-frame-ratio')
  await height.press('Enter')
  await expect(width).toBeHidden()
  await expect(cover).toHaveCSS('aspect-ratio', '5 / 2')
  const applied = await contentBox(cover)
  expect(applied.height).not.toBeCloseTo(mobile.height, 0)
  expect(applied.width / applied.height).toBeCloseTo(projected.width / projected.height, 2)
  expect(applied.position).toBe(mobile.position)

  await ui.ratio.selectOption('custom')
  await expect(width).toHaveValue('5')
  await expect(height).toHaveValue('2')
  await button(ui.group, '取消').press('Enter')
  await button(page, '復原').press('Enter')
  expect(await contentBox(cover)).toEqual(mobile)
  await button(page, '桌面').press('Enter')
  await expect(cover).toHaveCSS('height', '340px')
  expect(await contentBox(cover)).toEqual(desktop)
  expect(errors).toEqual([])
})

test('英文 SDK 可用鍵盤平移裁切，原尺寸與完整顯示時隱藏裁切框', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 850 })
  const errors = await prepareDemo(page)
  await load(page, '/fixtures/viewport-sdk.html?image-width&sections')
  const query = page.getByRole('searchbox', { name: 'Search layers' })
  await query.fill('Workshop cover')
  await page.locator('[data-layer-result="cover-photo"]').press('Enter')
  const photo = image(page, 'cover-photo')
  await expect(photo).toHaveJSProperty('naturalWidth', 1200)
  await button(
    page.getByRole('toolbar', { name: 'Component actions' }),
    'Adjust image framing',
  ).press('Enter')
  const ui = framing(page, true)
  await expect(ui.original).toBeVisible()
  await ui.fit.selectOption('cover')
  await expect(ui.guide).toBeHidden()
  await expect(ui.result).toBeHidden()
  await ui.ratio.selectOption('1 / 1')
  await checkGuide(photo, ui)
  await ui.result.press('Enter')
  await ui.pan.press('Shift+ArrowLeft')
  await expect(photo).toHaveCSS('object-position', '60% 50%')
  await ui.pan.press('ArrowUp')
  await expect(photo).toHaveCSS('object-position', '60% 50%')
  await shot(page, info, 'english-keyboard')
  for (const fit of ['contain', 'fill']) {
    await ui.fit.selectOption(fit)
    await expect(photo).toHaveCSS('object-fit', fit)
    await expect(ui.original).toBeVisible()
    await expect(ui.guide).toBeHidden()
    await expect(ui.result).toBeHidden()
    await expect(ui.pan).toBeHidden()
  }
  await ui.fit.selectOption('contain')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('cover-photo', { style: { 'object-position': 'right 6px bottom 8px' } })
  })
  const before = await contentBox(photo)
  const link = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="cover-link"]')
  const ratioPreview = button(ui.group, 'Ratio preview')
  await ui.ratio.selectOption({ label: 'Custom ratio' })
  expect((await ui.ratio.boundingBox())!.y).toBe((await ui.fit.boundingBox())!.y)
  await expect(ratioPreview).toHaveAttribute('aria-pressed', 'true')
  await expect(ui.original).toHaveCSS('object-fit', 'contain')
  await expect(ui.original).toHaveCSS('object-position', before.position)
  await ratioPreview.press('Escape')
  await expect(ui.ratio).toBeFocused()
  await expect(photo).toHaveCSS('aspect-ratio', '1 / 1')
  await ui.ratio.selectOption({ label: 'Custom ratio' })
  await ui.group.getByRole('spinbutton', { name: 'Ratio width', exact: true }).fill('7')
  await ui.group.getByRole('spinbutton', { name: 'Ratio height', exact: true }).fill('4')
  await shot(page, info, 'sdk-custom-frame')
  await button(ui.group, 'Apply ratio').press('Enter')
  await expect(photo).toHaveCSS('aspect-ratio', '7 / 4')
  await expect(photo).toHaveCSS('object-fit', 'contain')
  await expect(link).toHaveAttribute('href', '/registration')
  await expect
    .poll(async () =>
      Math.abs((await photo.boundingBox())!.height - (await link.boundingBox())!.height),
    )
    .toBeLessThan(1)
  expect(errors).toEqual([])
})

test('無法從既有定位推算百分比時保留原樣', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const { cover, errors } = await studio(page, false, '12px 7px')
  const ui = framing(page)
  await expect(cover).toHaveCSS('object-position', '12px 7px')
  await expect(ui.group).toContainText('12px 7px')
  await expect(ui.original).toBeVisible()
  await expect(ui.guide).toBeHidden()
  await expect(ui.result).toBeHidden()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320px 觸控裁切', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })
  test('從手機切換裁切結果，保留桌面水平焦點並可回復繼承', async ({ page }, info) => {
    const { cover, errors } = await studio(page, true)
    const ui = framing(page)
    const initial = await checkGuide(cover, ui)
    expect(initial.expected[3]).toBeLessThan(1)
    await ui.result.tap()
    await ui.pan.scrollIntoViewIfNeeded()
    const rect = (await ui.pan.boundingBox())!
    expect(rect.width).toBeGreaterThanOrEqual(44)
    expect(rect.height).toBeGreaterThanOrEqual(44)
    const x = rect.x + rect.width / 2,
      y = rect.y + rect.height / 2
    expect(
      await ui.pan.evaluate((el, [x, y]) => el.contains(document.elementFromPoint(x!, y!)), [x, y]),
    ).toBe(true)
    expect(await ui.group.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    if (info.project.name === 'chromium') {
      const input = await page.context().newCDPSession(page)
      const slide = (rect.width / 1.5 - rect.height) * 0.3
      try {
        await input.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x, y }],
        })
        await input.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x, y: y - slide }],
        })
        await expect.poll(async () => Number(await ui.y.inputValue())).toBeGreaterThan(84)
        await expect(button(page, '存檔')).toBeDisabled()
        await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      } finally {
        await input.detach()
      }
    } else {
      // Playwright's cross-engine touchscreen exposes tap; keyboard also operates the focused surface.
      await ui.pan.tap()
      await ui.pan.press('Shift+ArrowUp')
    }
    const point = '23% ' + (await ui.y.inputValue()) + '%'
    await expect(cover).toHaveCSS('object-position', point)
    await expect(button(page, '存檔')).toBeEnabled()
    await ui.y.evaluate((field) => field.scrollIntoView({ block: 'end' }))
    await shot(page, info, '320-touch-result')
    await button(ui.group, '沿用上層焦點').tap()
    await expect(cover).toHaveCSS('object-position', '23% 64%')
    await expect(button(ui.group, '沿用上層焦點')).toBeDisabled()
    await info.attach('touch-geometry', {
      body: JSON.stringify({
        initial,
        pan: rect,
        point,
        interaction:
          info.project.name === 'chromium' ? 'native touch drag' : 'native tap and keyboard pan',
      }),
      contentType: 'application/json',
    })
    expect(errors).toEqual([])
  })
})

test('picture 隨畫布斷點換圖，裁切框依文件樣式與瀏覽器選中的資產更新', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await load(page, '/fixtures/viewport-sdk.html?responsive-source')
  await page.getByRole('searchbox', { name: 'Search layers' }).fill('Responsive cover')
  await page.locator('[data-layer-result="art-photo"]').press('Enter')
  const photo = image(page, 'art-photo')
  const ui = framing(page, true)
  const readings = []
  for (const [device, height, position] of [
    ['Desktop', 800, '22% 45%'],
    ['Mobile', 600, '78% 55%'],
    ['Desktop', 800, '22% 45%'],
  ] as const) {
    await button(page, device).press('Enter')
    await expect(photo).toHaveJSProperty('naturalWidth', 1200)
    await expect(photo).toHaveJSProperty('naturalHeight', height)
    await expect(photo).toHaveCSS('object-fit', 'cover')
    await expect(photo).toHaveCSS('object-position', position)
    await expect(photo).toHaveCSS('border-top-left-radius', '12px')
    await expect(ui.fit).toHaveValue('cover')
    const src = await photo.evaluate((el) => (el as HTMLImageElement).currentSrc)
    if (await ui.pan.isVisible()) await ui.source.press('Enter')
    await expect(ui.original).toHaveJSProperty('currentSrc', src)
    await expect(ui.original).toHaveJSProperty('naturalHeight', height)
    const result = await checkGuide(photo, ui)
    if (!readings.length && info.project.name === 'chromium') {
      await ui.original.scrollIntoViewIfNeeded()
      await info.attach('document-stylesheets-crop', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    }
    await ui.result.press('Enter')
    await expect(ui.pan.locator('img')).toHaveJSProperty('currentSrc', src)
    await expect(ui.pan.locator('img')).toHaveJSProperty('naturalHeight', height)
    readings.push({
      device,
      height,
      position: result.box.position,
      source: src.startsWith('data:') ? 'embedded SVG' : new URL(src).pathname,
      guide: result.expected,
    })
  }
  expect(readings[0]!.source).not.toBe(readings[1]!.source)
  expect(readings[0]!.guide).toEqual(readings[2]!.guide)
  await ui.fit.selectOption('fill')
  await expect(photo).toHaveCSS('object-fit', 'fill')
  await expect(ui.fit).toHaveValue('fill')
  await expect(ui.result).toBeHidden()
  await expect(ui.guide).toBeHidden()
  await button(page, 'Search commands').press('ControlOrMeta+z')
  await expect(photo).toHaveCSS('object-fit', 'cover')
  await expect(ui.fit).toHaveValue('cover')
  await expect(ui.guide).toBeVisible()
  await info.attach('responsive-sources', {
    body: JSON.stringify(readings),
    contentType: 'application/json',
  })
  expect(errors).toEqual([])
})
