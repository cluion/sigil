import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { fileURLToPath } from 'node:url'
import { prepareDemo } from './demo-fixture'
import { enforcedPolicy } from './security-policy'

// Read each scriptless comparison frame through the host document.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

function button(root: Page | Locator, name: string) {
  return root.getByRole('button', { name, exact: true })
}

function renderedImage(frame: Locator, alt: string) {
  return frame.evaluate((iframe: HTMLIFrameElement, alt) => {
    const image = Array.from(iframe.contentDocument?.images ?? []).find((el) => el.alt === alt)
    if (!image?.complete || !image.currentSrc || !image.naturalWidth) return null
    const style = iframe.contentWindow!.getComputedStyle(image)
    const box = image.getBoundingClientRect()
    return {
      viewport: iframe.contentWindow!.innerWidth,
      source: new URL(image.currentSrc).pathname,
      width: image.naturalWidth,
      height: image.naturalHeight,
      layout: [box.width, box.height],
      focus: style.objectPosition,
      dpr: iframe.contentWindow!.devicePixelRatio,
    }
  }, alt)
}

async function routeRemoteArtwork(page: Page, onRequest: () => void) {
  await page.route('https://placehold.co/workshop-cover.webp', (route) => {
    onRequest()
    return route.fulfill({
      path: fileURLToPath(
        new URL('../examples/laravel/public/workshop-printmaking.webp', import.meta.url),
      ),
      contentType: 'image/webp',
      headers: { 'Cache-Control': 'no-store' },
    })
  })
}

function pointOnArtwork(frame: Locator) {
  return frame.evaluate((iframe: HTMLIFrameElement) => {
    const image = iframe.contentDocument!.querySelector('[data-sigil-id="art-photo"]')!
    const box = image.getBoundingClientRect()
    const outer = iframe.getBoundingClientRect()
    const scale = outer.width / iframe.offsetWidth
    const clip = iframe.closest('[role="region"]')?.getBoundingClientRect() ?? outer
    const left = Math.max(0, clip.left, outer.left + box.left * scale)
    const right = Math.min(innerWidth, clip.right, outer.left + box.right * scale)
    const top = Math.max(0, clip.top, outer.top + box.top * scale)
    const bottom = Math.min(innerHeight, clip.bottom, outer.top + box.bottom * scale)
    if (right <= left || bottom <= top)
      throw Error('Artwork is outside its visible comparison pane')
    return { x: (left + right) / 2, y: (top + bottom) / 2 }
  })
}

async function open(page: Page, query: string) {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const response = await page.goto('/fixtures/viewport-sdk.html?' + query)
  expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
  await button(page, 'Preview').press('Enter')
  await button(page, 'Compare devices').press('Enter')
  return { dialog: page.getByRole('dialog', { name: 'Compare devices' }), errors }
}

function documentState(page: Page) {
  return page.evaluate(() => {
    const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
    return { doc: editor.toJSON(), dirty: editor.isDirty(), undo: editor.engine.canUndo() }
  })
}

test('兩個比較欄依各自寬度載入圖片，在手機圖上點選編輯並返回原比較', async ({ page }, info) => {
  const { dialog, errors } = await open(page, 'responsive-source')
  const before = await documentState(page)
  expect(before.dirty).toBe(false)
  expect(before.undo).toBe(false)
  const first = dialog.locator('iframe').nth(0)
  const second = dialog.locator('iframe').nth(1)
  const selectFirst = dialog.getByRole('combobox', { name: 'First preview device' })
  const selectSecond = dialog.getByRole('combobox', { name: 'Second preview device' })
  const artwork = 'Workshop artwork'
  const pair = () => Promise.all([renderedImage(first, artwork), renderedImage(second, artwork)])
  const desktop = {
    viewport: 1024,
    width: 1200,
    height: 800,
    source: expect.stringContaining('workshop-printmaking'),
    focus: '22% 45%',
  }
  const tablet = { ...desktop, viewport: 768 }
  const mobile = {
    viewport: 375,
    width: 1200,
    height: 600,
    source: expect.stringContaining('placeholder'),
    focus: '78% 55%',
  }
  await expect.poll(pair).toMatchObject([desktop, mobile])
  const initial = await pair()
  if (info.project.name === 'chromium')
    await info.attach('compare-pictures', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })

  await selectSecond.selectOption('tablet')
  await expect.poll(pair).toMatchObject([desktop, tablet])
  await selectFirst.selectOption('mobile')
  await expect.poll(pair).toMatchObject([mobile, tablet])
  await button(dialog, 'Actual size').press('Enter')
  await expect.poll(pair).toMatchObject([mobile, tablet])
  const swapped = await pair()
  await button(dialog, 'Select component to edit').press('Enter')
  const point = await pointOnArtwork(first)
  await page.mouse.click(point.x, point.y)
  await expect(dialog).toHaveCount(0)
  const canvas = page.locator('.sigil-canvas-iframe')
  await expect
    .poll(() => renderedImage(canvas, artwork))
    .toMatchObject({
      source: mobile.source,
      width: mobile.width,
      height: mobile.height,
      focus: mobile.focus,
    })
  await expect(
    page.frameLocator('.sigil-canvas-iframe').getByRole('img', { name: artwork }),
  ).toHaveAttribute('data-sigil-selected', '1')
  const editing = await renderedImage(canvas, artwork)
  const resume = button(page, 'Return to device comparison')
  await resume.press('Enter')
  await expect(selectFirst).toHaveValue('mobile')
  await expect(selectSecond).toHaveValue('tablet')
  await expect(button(dialog, 'Actual size')).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.getByRole('region').first()).toBeFocused()
  await expect.poll(pair).toMatchObject([mobile, tablet])
  const resumed = await pair()
  await button(dialog, 'Close').press('Enter')
  await expect(resume).toBeFocused()
  expect(await documentState(page)).toEqual(before)
  expect(errors).toEqual([])
  await info.attach('art-directed-panes', {
    body: JSON.stringify({ initial, swapped, editing, resumed }),
    contentType: 'application/json',
  })
})

for (const [fixture, title] of [
  ['remote-cover', '跨站 img 的桌面照片可與手機 source 切換，兩者均可點選同一元件'],
  ['remote-source', '跨站 source 的桌面照片可與手機 img 切換，兩者均可點選同一元件'],
] as const) {
  test(title, async ({ page }, info) => {
    const errors = await prepareDemo(page)
    const requests: string[] = []
    let phase = 'reading'
    await routeRemoteArtwork(page, () => requests.push(phase))
    await page.setViewportSize({ width: 1440, height: 900 })
    const response = await page.goto('/fixtures/viewport-sdk.html?responsive-source&' + fixture)
    expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
    await button(page, 'Preview').press('Enter')
    const live = page.locator('.sigil-canvas-iframe')
    const artwork = 'Workshop artwork'
    await button(page, 'Mobile').press('Enter')
    await expect
      .poll(() => renderedImage(live, artwork))
      .toMatchObject({
        source: expect.stringContaining('placeholder'),
        height: 600,
      })
    const illustration = await paintedCenter(page, live)
    await button(page, 'Desktop').press('Enter')
    await expect
      .poll(() => renderedImage(live, artwork))
      .toMatchObject({
        source: '/workshop-cover.webp',
        width: 1200,
        height: 800,
      })
    const before = await documentState(page)
    const original = await paintedCenter(page, live)
    expect(colorDifference(original, illustration)).toBeGreaterThan(40)
    expect(requests).toContain('reading')
    phase = 'comparing'
    await button(page, 'Compare devices').press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Compare devices' })
    const left = dialog.locator('iframe').first()
    const right = dialog.locator('iframe').last()
    const chooser = dialog.getByRole('combobox', { name: 'First preview device' })
    const desktop = { viewport: 1024, label: artwork }
    const mobile = {
      viewport: 375,
      source: expect.stringContaining('placeholder'),
      width: 1200,
      height: 600,
      label: artwork,
    }
    async function visibleArtwork(frame: Locator) {
      return frame.evaluate((iframe: HTMLIFrameElement) => {
        const image = iframe.contentDocument!.querySelector<HTMLImageElement>(
          'img[data-sigil-id="art-photo"]',
        )
        if (!image?.getBoundingClientRect().width) return null
        const viewport = iframe.contentWindow!.innerWidth
        return {
          viewport,
          source: image.currentSrc.startsWith('http') ? new URL(image.currentSrc).pathname : null,
          width: image.naturalWidth,
          height: image.naturalHeight,
          label: image.alt,
        }
      })
    }
    const pair = () => Promise.all([visibleArtwork(left), visibleArtwork(right)])
    async function checkPaint(frame: Locator, expected: number[]) {
      let sample: number[] = []
      await expect
        .poll(async () => {
          sample = await paintedCenter(page, frame)
          return colorDifference(sample, expected)
        })
        .toBeLessThan(25)
      return sample
    }
    const paintPair = async (leftColor: number[], rightColor: number[]) => ({
      left: await checkPaint(left, leftColor),
      right: await checkPaint(right, rightColor),
    })
    await expect.poll(pair).toMatchObject([desktop, mobile])
    const initial = await pair()
    const firstPaint = await paintPair(original, illustration)
    await chooser.selectOption('mobile')
    await expect.poll(pair).toMatchObject([mobile, desktop])
    const swappedPaint = await paintPair(illustration, original)
    await chooser.selectOption('desktop')
    await expect.poll(pair).toMatchObject([desktop, mobile])
    const restoredPaint = await paintPair(original, illustration)
    await page.setViewportSize({ width: 960, height: 760 })
    const resizedPaint = await paintPair(original, illustration)
    await page.setViewportSize({ width: 1440, height: 900 })
    expect(requests).not.toContain('comparing')
    if (info.project.name === 'chromium')
      await info.attach('compare-pictures-' + fixture, {
        body: await page.screenshot(),
        contentType: 'image/png',
      })
    for (const [frame, expected] of [
      [left, { source: '/workshop-cover.webp', height: 800 }],
      [right, { source: mobile.source, height: 600 }],
    ] as const) {
      await button(dialog, 'Select component to edit').press('Enter')
      const point = await pointOnArtwork(frame)
      phase = 'editing'
      await page.mouse.click(point.x, point.y)
      await expect(dialog).toHaveCount(0)
      await expect(
        page.frameLocator('.sigil-canvas-iframe').getByRole('img', { name: artwork }),
      ).toHaveAttribute('data-sigil-selected', '1')
      await expect.poll(() => renderedImage(live, artwork)).toMatchObject(expected)
      if (frame === left) {
        phase = 'comparing'
        await button(page, 'Return to device comparison').press('Enter')
        await expect.poll(pair).toMatchObject([desktop, mobile])
      }
    }
    expect(requests).not.toContain('comparing')
    expect(await documentState(page)).toEqual(before)
    expect(errors).toEqual([])
    await info.attach('mixed-picture', {
      body: JSON.stringify({
        initial,
        original,
        illustration,
        firstPaint,
        swappedPaint,
        restoredPaint,
        resizedPaint,
        requests,
      }),
      contentType: 'application/json',
    })
  })
}

function colorDifference(a: number[], b: number[]) {
  return Math.max(...a.map((channel, i) => Math.abs(channel - b[i]!)))
}

// Read the screenshot to compare the painted result of cross-origin and snapshot images.
async function paintedCenter(page: Page, frame: Locator) {
  const { x, y } = await pointOnArtwork(frame)
  const capture = await page.screenshot({
    clip: { x: Math.round(x) - 12, y: Math.round(y) - 12, width: 24, height: 24 },
    scale: 'css',
  })
  return page.evaluate(async (bytes) => {
    const sample = new Image()
    sample.src = 'data:image/png;base64,' + bytes
    await sample.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 24
    const context = canvas.getContext('2d')!
    context.drawImage(sample, 0, 0)
    const pixels = context.getImageData(0, 0, 24, 24).data
    return [0, 1, 2].map((channel) => {
      let sum = 0
      for (let i = channel; i < pixels.length; i += 4) sum += pixels[i]!
      return Math.round(sum / (pixels.length / 4))
    })
  }, capture.toString('base64'))
}

test.describe('320px 觸控宿主', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 740 } })
  test('手機畫布開啟後可在上下兩欄看見各自的圖，觸控選取手機圖', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    const response = await page.goto('/fixtures/viewport-sdk.html?responsive-source')
    expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
    await button(page, 'Preview').tap()
    await button(page, 'Mobile').tap()
    const live = page.locator('.sigil-canvas-iframe')
    const artwork = 'Workshop artwork'
    await expect
      .poll(() => renderedImage(live, artwork))
      .toMatchObject({ height: 600, source: expect.stringContaining('placeholder') })
    const before = await documentState(page)
    await button(page, 'Compare devices').tap()
    const dialog = page.getByRole('dialog', { name: 'Compare devices' })
    const top = dialog.locator('iframe').first(),
      bottom = dialog.locator('iframe').last()
    await expect
      .poll(() => renderedImage(top, artwork))
      .toMatchObject({ viewport: 1024, height: 800 })
    await expect
      .poll(() => renderedImage(bottom, artwork))
      .toMatchObject({ viewport: 375, height: 600 })
    const panes = await dialog.getByRole('region').evaluateAll((regions) =>
      regions.map((region) => {
        const box = region.getBoundingClientRect()
        return { top: box.top, bottom: box.bottom, left: box.left, right: box.right }
      }),
    )
    expect(panes[1]!.top).toBeGreaterThan(panes[0]!.bottom)
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    if (info.project.name === 'chromium')
      await info.attach('compare-pictures-320', {
        body: await page.screenshot(),
        contentType: 'image/png',
      })
    await button(dialog, 'Select component to edit').tap()
    const point = await pointOnArtwork(bottom)
    await page.touchscreen.tap(point.x, point.y)
    await expect(dialog).toHaveCount(0)
    await expect(
      page.frameLocator('.sigil-canvas-iframe').getByRole('img', { name: artwork }),
    ).toHaveAttribute('data-sigil-selected', '1')
    const properties = page.locator('.sigil-sdk-settings')
    const styles = properties.getByRole('heading', { name: 'Styles · Mobile', exact: true })
    await expect(styles).toBeFocused()
    await expect(styles).toBeInViewport({ ratio: 1 })
    await expect.poll(async () => (await properties.boundingBox())?.width).toBe(320)
    expect(await documentState(page)).toEqual(before)
    expect(errors).toEqual([])
    await info.attach('touch-panes', {
      body: JSON.stringify({ panes, point }),
      contentType: 'application/json',
    })
  })
})

test.describe('高密度畫面', () => {
  test.use({ deviceScaleFactor: 2 })
  test('跨站高密度照片在兩個比較欄都保留其自然尺寸', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    let requests = 0
    await routeRemoteArtwork(page, () => {
      requests++
    })
    await page.setViewportSize({ width: 1440, height: 900 })
    const response = await page.goto('/fixtures/viewport-sdk.html?density-source&remote-density')
    expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
    await button(page, 'Preview').press('Enter')
    await button(page, 'Desktop').press('Enter')
    const live = page.locator('.sigil-canvas-iframe')
    const read = (frame: Locator) =>
      Promise.all([
        renderedImage(frame, 'Printmaking detail'),
        renderedImage(frame, 'Workshop poster'),
      ])
    const size = (width: number) => ({
      width,
      height: (width * 2) / 3,
      layout: [width, (width * 2) / 3],
      dpr: 2,
    })
    const desktop = [size(600), size(540)]
    await expect
      .poll(() => read(live))
      .toMatchObject(desktop.map((item) => ({ ...item, source: '/workshop-cover.webp' })))
    const reading = await read(live)
    const originalRequests = requests
    expect(originalRequests).toBeGreaterThan(0)
    await button(page, 'Compare devices').press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Compare devices' })
    const panes = dialog.locator('iframe')
    await expect.poll(() => read(panes.first())).toMatchObject(desktop)
    await expect.poll(() => read(panes.last())).toMatchObject([size(600), size(120)])
    const bitmaps = () =>
      dialog.getByRole('region').evaluateAll((regions) =>
        regions.map((region) =>
          Array.from(region.querySelectorAll<HTMLCanvasElement>('.sigil-compare-image-still'))
            .filter((canvas) => canvas.getBoundingClientRect().width > 0)
            .map((canvas) => [canvas.width, canvas.height]),
        ),
      )
    const pixels = [1200, 800]
    await expect.poll(bitmaps).toEqual([
      [pixels, pixels],
      [pixels, pixels],
    ])
    expect(requests).toBe(originalRequests)
    expect(errors).toEqual([])
    await info.attach('remote-intrinsic-sizes', {
      body: JSON.stringify({
        reading,
        desktop: await read(panes.first()),
        mobile: await read(panes.last()),
        bitmapPixels: await bitmaps(),
        comparisonRequests: requests - originalRequests,
      }),
      contentType: 'application/json',
    })
  })
  test('比較框保留 img 的密度與寬度描述以及每個斷點的 sizes', async ({ page }, info) => {
    const { dialog, errors } = await open(page, 'density-source')
    const panes = dialog.locator('iframe')
    const readings = []
    for (const [i, viewport, width] of [
      [0, 1024, 540],
      [1, 375, 120],
    ] as const) {
      const frame = panes.nth(i)
      const density = () => renderedImage(frame, 'Printmaking detail')
      const poster = () => renderedImage(frame, 'Workshop poster')
      await expect.poll(density).toMatchObject({
        viewport,
        dpr: 2,
        source: expect.stringContaining('workshop-printmaking'),
        width: 600,
        height: 400,
      })
      await expect.poll(poster).toMatchObject({
        viewport,
        dpr: 2,
        source: expect.stringContaining('workshop-printmaking'),
        width,
        height: (width * 2) / 3,
      })
      readings.push({ density: await density(), poster: await poster() })
    }
    expect(errors).toEqual([])
    await info.attach('density-corrected-sizes', {
      body: JSON.stringify(readings),
      contentType: 'application/json',
    })
  })
})
