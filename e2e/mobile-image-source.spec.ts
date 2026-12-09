import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { findNode, responsiveImageSourceMedia } from '@cluion/sigil-core'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { prepareDemo } from './demo-fixture'
import { enforcedPolicy } from './security-policy'

// Query the scriptless comparison frames through their hosting document.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })
const sandboxMessage =
  "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."

function button(root: Page | Locator, name: string) {
  return root.getByRole('button', { name, exact: true })
}

async function imagePoint(frame: Locator, img: Locator): Promise<[number, number]> {
  await img.scrollIntoViewIfNeeded()
  const image = (await img.boundingBox())!
  const view = (await frame.boundingBox())!
  return [
    (Math.max(image.x, view.x) + Math.min(image.x + image.width, view.x + view.width)) / 2,
    (Math.max(image.y, view.y) + Math.min(image.y + image.height, view.y + view.height)) / 2,
  ]
}

function snapshot(page: Page) {
  return page.evaluate(() => {
    const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
    return {
      doc: editor.toJSON(),
      selected: editor.engine.getSelection(),
      undo: editor.engine.canUndo(),
    }
  })
}

function locationPreview(region: Locator) {
  return region.locator('iframe').evaluate((frame: HTMLIFrameElement) => {
    const doc = frame.contentDocument
    const photo = doc?.querySelector<HTMLImageElement>('img[data-sigil-preview-current]')
    if (!photo?.complete || !photo.naturalWidth) return null
    const { top, bottom } = photo.getBoundingClientRect()
    return {
      alt: photo.alt,
      text: doc?.body.textContent,
      width: frame.contentWindow?.innerWidth,
      visible: top < frame.contentWindow!.innerHeight && bottom > 0,
    }
  })
}

function paintedImage(frame: Locator, id: string) {
  return frame.evaluate((iframe: HTMLIFrameElement, id) => {
    const img = iframe.contentDocument?.querySelector<HTMLImageElement>(
      'img[data-sigil-id="' + id + '"]',
    )
    if (!img?.complete || !img.naturalWidth) return null
    const source = img.closest('picture')?.querySelector('source')
    return {
      viewport: iframe.contentWindow!.innerWidth,
      url: img.currentSrc,
      width: img.naturalWidth,
      height: img.naturalHeight,
      alt: img.alt,
      fallback: img.getAttribute('src'),
      media: source?.media ?? null,
      sourceBoxes: source?.getClientRects().length ?? null,
    }
  }, id)
}

async function shot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('mobile-image-' + name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

for (const touch of [false, true]) {
  test.describe(touch ? '390 px 選圖比較' : '桌面選圖比較', () => {
    test.use({ viewport: { width: touch ? 390 : 1360, height: 850 }, hasTouch: touch })

    test('保留候選圖片作為比較基準，換搜尋與來源後可套用另一張照片', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&image-width&asset-usage')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const cover = canvas.locator('[data-sigil-id="cover-photo"]')
      await expect(cover).toHaveJSProperty('naturalWidth', 1200)
      const originalUrl = (await cover.getAttribute('src'))!
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      if (touch) {
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.select('agenda')
        })
        await use(button(page, 'Search commands'))
        const palette = page.getByRole('dialog', { name: 'Command palette' })
        const command = palette.getByRole('combobox', { name: 'Search commands' })
        await command.fill('Insert image here')
        await command.press('Enter')
      } else {
        await page.evaluate((url) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update('cover-photo', { attributes: { src: url + '#original', alt: 'Workshop' } })
          engine.select('cover-photo')
        }, originalUrl)
        await use(button(page.getByRole('toolbar', { name: 'Component actions' }), 'Replace image'))
      }
      const before = await snapshot(page)
      const media = page.getByRole('dialog', {
        name: touch ? 'Insert image here' : 'Media library',
        exact: true,
      })
      const search = media.getByRole('searchbox', { name: 'Search names or locations' })
      const reference = media.locator('[data-media-preview-photo="current"]')
      const candidate = media.locator('[data-media-preview-photo="candidate"]')
      const summary = media.locator('.sigil-media-reference-summary')
      const back = button(media, 'Back to results')
      await search.fill('Mountain illustration')
      await use(button(media, 'View full image Mountain illustration'))
      const pin = button(media, 'Set as comparison reference')
      await expect(pin).toBeEnabled()
      await use(pin)
      await expect(reference).toBeHidden()
      await expect(button(media, 'Clear comparison reference')).toBeFocused()
      await use(back)
      await expect(summary).toContainText('Comparison reference · Mountain illustration')
      await use(media.getByRole('tab', { name: 'Page images', exact: true }))
      await expect(summary).toBeVisible()
      await use(media.getByRole('tab', { name: 'Asset library', exact: true }))
      await expect(search).toHaveValue('Mountain illustration')
      await search.fill('Printmaking photo')
      await use(button(media, 'View full image Printmaking photo'))
      await expect(reference.locator('img')).toHaveJSProperty('naturalHeight', 600)
      await expect(candidate.locator('img')).toHaveJSProperty('naturalHeight', 800)
      await expect(reference.locator('figcaption')).toContainText('Mountain illustration')
      await expect(reference.locator('figcaption')).toContainText('1200 × 600 px')
      await expect(candidate.locator('figcaption')).toContainText('1200 × 800 px')
      await expect(button(media, 'Compare with reference image')).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      const left = (await reference.boundingBox())!
      const right = (await candidate.boundingBox())!
      if (touch) {
        expect(right.y).toBeGreaterThan(left.y)
        await expect(candidate.locator('img')).toBeInViewport({ ratio: 1 })
      } else expect(right.x).toBeGreaterThan(left.x)
      await shot(page, info, touch ? 'reference-390' : 'reference-desktop')
      const flip = button(media, 'Flip view')
      await use(flip)
      await expect(flip).toHaveAttribute('aria-pressed', 'true')
      const visibleCandidate = (await candidate.locator('img').boundingBox())!
      await use(button(media, 'Show reference'))
      await expect(candidate).toBeHidden()
      await expect(button(media, 'Use image')).toBeHidden()
      const visibleReference = (await reference.locator('img').boundingBox())!
      expect(visibleReference).toEqual(visibleCandidate)
      await use(button(media, 'Show candidate'))
      await expect(reference).toBeHidden()
      await expect(button(media, 'Use image')).toBeEnabled()
      expect(await snapshot(page)).toEqual(before)
      await use(back)
      await use(button(media, 'View full image Printmaking photo'))
      await expect(flip).toHaveAttribute('aria-pressed', 'true')
      await expect(candidate).toBeVisible()
      await use(back)
      await use(summary.getByRole('button', { name: 'Clear comparison reference' }))
      await expect(search).toBeFocused()
      await expect(search).toHaveValue('Printmaking photo')
      await expect(summary).toBeHidden()
      await use(button(media, 'View full image Printmaking photo'))
      await expect(reference).toBeHidden()
      const apply = button(media, 'Use image')
      await expect(apply).toBeEnabled()
      await use(apply)
      await expect(media).toBeHidden()
      await expect(canvas.locator('img[data-sigil-selected="1"]')).toHaveAttribute(
        'src',
        originalUrl,
      )
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect((await snapshot(page)).doc).toEqual(before.doc)
      expect(errors).toEqual([])
    })
  })
}

for (const [width, columns] of [
  [1280, 4],
  [390, 2],
] as const) {
  test(`the ${width}px media grid keeps keyboard focus across pages and large previews`, async ({
    page,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.setViewportSize({ width, height: 850 })
    await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage&media-keyboard')
    const cover = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="cover-photo"]')
    await expect(cover).toBeVisible()
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('cover-photo'),
    )
    const before = await snapshot(page)
    const tools = page.getByRole('toolbar', { name: 'Component actions', exact: true })
    await button(tools, 'Replace image').press('Enter')
    const media = page.getByRole('dialog', { name: 'Media library', exact: true })
    const grid = media.locator('.sigil-media-grid')
    const search = media.getByRole('searchbox', { name: 'Search names or locations' })
    const photoName = (number: number) => 'Catalog photo ' + String(number).padStart(2, '0')
    const photo = (number: number) => button(grid, photoName(number))
    await search.fill('Catalog photo')
    await expect(grid.locator('.sigil-media-tile')).toHaveCount(36)
    await search.press('ArrowDown')
    await expect(photo(1)).toBeFocused()
    await page.keyboard.press('End')
    await expect(photo(columns)).toBeFocused()
    await page.keyboard.press('Home')
    await page.keyboard.press('ArrowRight')
    await expect(photo(2)).toBeFocused()
    let selected = 2
    do {
      await page.keyboard.press('ArrowDown')
      selected += columns
    } while (selected <= 36)
    await expect(photo(selected)).toBeFocused()
    await expect(grid.locator('.sigil-media-tile')).toHaveCount(42)
    expect(await grid.locator('button[tabindex="0"]').count()).toBe(2)
    await expect(photo(selected)).toBeInViewport({ ratio: 0.95 })

    await page.keyboard.press('Shift+Enter')
    await expect(
      media.getByRole('heading', { name: photoName(selected), exact: true }),
    ).toBeVisible()
    await button(media, 'Next image').press('Enter')
    selected++
    await expect(
      media.getByRole('heading', { name: photoName(selected), exact: true }),
    ).toBeVisible()
    expect(await snapshot(page)).toEqual(before)
    await page.keyboard.press('Escape')
    await expect(photo(selected)).toBeFocused()
    await expect(search).toHaveValue('Catalog photo')
    await page.keyboard.press('Tab')
    const preview = button(grid, 'View full image ' + photoName(selected))
    await expect(preview).toBeFocused()
    if (width === 390 && info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('media-grid-keyboard-focus.png'),
        animations: 'disabled',
      })
    await page.keyboard.press('Tab')
    await expect(button(media, 'Close')).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(preview).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(photo(selected)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(media).toBeHidden()
    await expect(cover).toHaveAttribute('src', new RegExp('#catalog-' + selected + '$'))
    await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
    expect((await snapshot(page)).doc.root).toEqual(before.doc.root)
    expect(errors).toEqual([])
  })
}

for (const width of [1440, 390, 320]) {
  test(`the ${width}px media comparison preserves detail position and can sync panning`, async ({
    page,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.setViewportSize({ width, height: 840 })
    await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage')
    const cover = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="cover-photo"]')
    await expect(cover).toHaveJSProperty('naturalHeight', 800)
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('cover-photo'),
    )
    const before = await snapshot(page)
    await button(
      page.getByRole('toolbar', { name: 'Component actions', exact: true }),
      'Replace image',
    ).press('Enter')
    const media = page.getByRole('dialog', { name: 'Media library', exact: true })
    const open = button(media, 'View full image Mountain illustration')
    await open.press('Enter')
    const zoom = media.getByRole('combobox', { name: 'Preview zoom' })
    const compare = button(media, 'Compare with current image')
    const sync = button(media, 'Sync panning')
    const candidate = media.getByRole('region', { name: 'Preview image', exact: true })
    const current = media.getByRole('region', { name: 'Current image', exact: true })
    const center = (pane: Locator) =>
      pane.evaluate((el) => {
        const img = el.querySelector('img')!.getBoundingClientRect()
        const view = el.getBoundingClientRect()
        return (view.top + el.clientTop + el.clientHeight / 2 - img.top) / img.height
      })
    const aligned = async () => Math.abs((await center(candidate)) - (await center(current)))

    await expect(zoom).toHaveValue('fit')
    await zoom.selectOption('2')
    await expect(candidate.locator('img')).toHaveCSS('width', '2400px')
    await expect.poll(() => center(candidate)).toBeCloseTo(0.5, 2)
    await candidate.press('ArrowDown')
    const position = await center(candidate)
    expect(position).toBeGreaterThan(0.5)
    await compare.press('Enter')
    await expect(current.locator('img')).toHaveCSS('height', '1600px')
    await expect(candidate.locator('img')).toHaveCSS('height', '1200px')
    await expect(sync).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(aligned).toBeLessThan(0.01)
    expect(await center(candidate)).toBeCloseTo(position, 2)

    await current.press('ArrowDown')
    await expect.poll(() => center(candidate)).toBeGreaterThan(position + 0.01)
    await expect.poll(aligned).toBeLessThan(0.01)
    const beforeZoom = await center(candidate)
    await zoom.selectOption('1.5')
    await expect(current.locator('img')).toHaveCSS('width', '1800px')
    await expect.poll(() => center(candidate)).toBeCloseTo(beforeZoom, 2)
    await expect.poll(aligned).toBeLessThan(0.01)

    await sync.press('Enter')
    await expect(sync).toHaveAttribute('aria-pressed', 'false')
    const independent = await center(candidate)
    await current.press('ArrowUp')
    await expect.poll(aligned).toBeGreaterThan(0.02)
    expect(await center(candidate)).toBeCloseTo(independent, 2)
    await sync.press('Enter')
    await expect.poll(aligned).toBeLessThan(0.01)
    const beforeFlip = await center(candidate)
    const flip = button(media, 'Flip view')
    await flip.press('Enter')
    await expect.poll(() => center(candidate)).toBeCloseTo(beforeFlip, 2)
    await expect(media.getByRole('combobox', { name: 'Preview zoom' })).toHaveValue('1.5')
    await expect(current).toBeHidden()
    await button(media, 'Show current').press('Enter')
    await expect(candidate).toBeHidden()
    await expect.poll(() => center(current)).toBeCloseTo(beforeFlip, 2)
    await current.press('ArrowDown')
    const moved = await center(current)
    expect(moved).toBeGreaterThan(beforeFlip + 0.02)
    await button(media, 'Show candidate').press('Enter')
    await expect.poll(() => center(candidate)).toBeCloseTo(moved, 2)
    if (width === 320) {
      const panel = media.locator('.sigil-media-panel')
      expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      expect((await flip.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('media-flip-320.png'),
          animations: 'disabled',
        })
      }
    }
    await flip.press('Enter')
    await expect(current).toBeVisible()
    await expect.poll(aligned).toBeLessThan(0.01)
    if (width === 390 && info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('media-comparison-zoom.png'),
        animations: 'disabled',
      })

    await page.keyboard.press('Escape')
    await expect(zoom).toHaveValue('fit')
    await expect(zoom).toBeFocused()
    await expect(sync).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(open).toBeFocused()
    expect(await snapshot(page)).toEqual(before)
    expect(errors).toEqual([])
  })
}

test('SDK locates the exact authored use from the image picker without replacing the source', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/fixtures/viewport-sdk.html?image-width&mobile-image')
  const frame = page.locator('.sigil-canvas-iframe')
  const old = frame.contentFrame().locator('[data-sigil-id="cover-photo"]')
  const src = (await old.getAttribute('src'))!
  await page.evaluate((url) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.insert(engine.getTree().id, {
      id: 'detail-gallery',
      name: 'Photo location proof',
      type: 'section',
      style: { 'margin-top': '900px' },
      children: [
        {
          id: 'detail-photo',
          type: 'image',
          name: 'Workshop detail',
          attributes: { src: url, alt: 'Ink detail' },
          style: { width: '160px' },
        },
      ],
    })
  }, src)
  await page.mouse.click(...(await imagePoint(frame, old)))
  const tool = page.getByRole('toolbar', { name: 'Component actions', exact: true })
  await button(tool, 'Replace image').press('Enter')
  const media = page.getByRole('dialog', { name: 'Media library', exact: true })
  await media.getByRole('tab', { name: 'Page images', exact: true }).press('Enter')
  await media.getByRole('searchbox').fill('Photo location proof')
  await media.getByRole('button', { name: /^View full image / }).press('Enter')
  await button(media, 'View 2 image locations').press('Enter')
  const entry = media.getByRole('listitem').filter({ hasText: 'Workshop detail' })
  const locate = button(entry, 'Show on Desktop canvas')
  const before = await snapshot(page)
  await expect(locate).toHaveAccessibleDescription('Workshop detail · Photo location proof')
  await locate.press('Enter')
  await expect(media).toBeHidden()
  await expect(tool).toBeFocused()
  await expect(frame.contentFrame().locator('[data-sigil-id="detail-photo"]')).toBeInViewport()
  expect(await snapshot(page)).toEqual({ ...before, selected: 'detail-photo' })
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px asset library' : 'Desktop asset library', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 760 : 900 },
      hasTouch: touch,
    })

    test('sorts filtered assets and follows that order through full-size previews', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage&media-sorting')
      const cover = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('img[data-sigil-id=cover-photo]')
      await page.evaluate(
        (src) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.insert(engine.getTree().id, {
            id: 'reference-print',
            name: 'Reference print',
            type: 'image',
            attributes: { src: src + '#reference' },
          })
          engine.select('cover-photo')
        },
        (await cover.getAttribute('src'))!,
      )
      const before = await snapshot(page)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(
        button(page.getByRole('toolbar', { name: 'Component actions' }), 'Replace image'),
      )
      const media = page.getByRole('dialog', { name: 'Media library', exact: true })
      const order = media.getByRole('combobox', { name: 'Sort by', exact: true })
      const orientation = media.getByRole('combobox', { name: 'Image orientation', exact: true })
      const search = media.getByRole('searchbox')
      const names = media.locator('.sigil-media-name')
      const catalogOrder = ['Catalog photo 2', 'Catalog photo 10', 'Catalog photo archive']

      await order.selectOption('usage')
      await expect(names.first()).toHaveText('Printmaking photo')
      await search.fill('Catalog photo')
      await expect(names).toHaveText([
        'Catalog photo 10',
        'Catalog photo 2',
        'Catalog photo archive',
      ])
      await order.selectOption('name')
      await expect(names).toHaveText(catalogOrder)
      await order.selectOption('resolution')
      await expect(names).toHaveText(catalogOrder)
      await orientation.selectOption('portrait')
      await expect(names).toHaveText(['Catalog photo 2'])
      await orientation.selectOption('all')
      if (touch) {
        expect((await order.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        const panel = media.locator('.sigil-media-panel')
        expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      }
      await shot(page, info, touch ? 'library-sort-320' : 'library-sort-desktop')

      await activate(media.getByRole('tab', { name: 'Page images', exact: true }))
      await expect(order).toHaveValue('default')
      await order.selectOption('name')
      await activate(media.getByRole('tab', { name: 'Asset library', exact: true }))
      await expect(order).toHaveValue('resolution')
      await expect(search).toHaveValue('Catalog photo')
      await activate(button(media, 'View full image Catalog photo 2'))
      await activate(button(media, 'Next image'))
      await expect(
        media.getByRole('heading', { name: 'Catalog photo 10', exact: true }),
      ).toBeVisible()
      await activate(button(media, 'Back to results'))
      await expect(button(media, 'View full image Catalog photo 10')).toBeFocused()
      await expect(order).toHaveValue('resolution')
      await expect(names).toHaveText(catalogOrder)
      expect(await snapshot(page)).toEqual(before)
      expect(errors).toEqual([])
    })

    test('filters assets by page usage and reveals the exact authored location', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage')
      const frame = page.locator('.sigil-canvas-iframe')
      const cover = frame.contentFrame().locator('[data-sigil-id="cover-photo"]')
      const src = (await cover.getAttribute('src'))!
      await page.evaluate((src) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.insert(engine.getTree().id, {
          id: 'proof-section',
          name: 'Proof gallery',
          type: 'section',
          style: { 'margin-top': '700px' },
          children: [
            { id: 'proof-title', type: 'text', tagName: 'h2', content: 'Proof gallery details' },
            {
              id: 'proof-photo',
              name: 'Final ink proof',
              type: 'image',
              attributes: { src, alt: 'Midnight blue swatch' },
              style: { width: '160px' },
            },
          ],
        })
        engine.select('cover-photo')
      }, src)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const tools = page.getByRole('toolbar', { name: 'Component actions', exact: true })
      const before = await snapshot(page)
      await activate(button(tools, 'Replace image'))
      const media = page.getByRole('dialog', { name: 'Media library', exact: true })
      const library = media.getByRole('tab', { name: 'Asset library' })
      const filter = media.getByRole('combobox', { name: 'Page usage', exact: true })
      const search = media.getByRole('searchbox', { name: 'Search names or locations' })
      const cards = media.locator('.sigil-media-card')
      await expect(filter.locator('option')).toHaveText([
        'All assets (2)',
        'Used here (1)',
        'Unused here (1)',
      ])
      await expect(button(media, 'Printmaking photo')).toHaveAccessibleDescription(
        /Uses on this page: 2/,
      )
      if (touch) expect((await filter.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await filter.selectOption('unused')
      await expect(cards).toHaveCount(1)
      await expect(button(media, 'Mountain illustration')).toBeVisible()
      await search.fill('proof gallery midnight')
      await expect(cards).toHaveCount(0)
      await expect(media.getByText('No images match these filters.')).toBeVisible()
      await activate(button(media, 'Show all assets'))
      await expect(filter).toHaveValue('all')
      await expect(search).toHaveValue('proof gallery midnight')
      await expect(cards).toHaveCount(1)
      await expect(button(media, 'Printmaking photo')).toBeVisible()

      await filter.selectOption('used')
      await activate(media.getByRole('tab', { name: 'Page images' }))
      await expect(filter).toBeHidden()
      await activate(library)
      await expect(library).toHaveAttribute('aria-selected', 'true')
      await expect(filter).toHaveValue('used')
      await expect(search).toHaveValue('proof gallery midnight')
      await shot(page, info, touch ? 'library-usage-320' : 'library-usage-desktop')
      const full = media.getByRole('button', {
        name: 'View full image Printmaking photo',
        exact: true,
      })
      await activate(full)
      await activate(button(media, 'View 2 image locations'))
      const entry = media.getByRole('listitem').filter({ hasText: 'Final ink proof' })
      const locate = entry.getByRole('button', { name: /^Show on .* canvas$/ })
      await expect(locate).toHaveAccessibleDescription('Final ink proof · Proof gallery')
      const previewButton = button(entry, 'Preview in layout')
      await activate(previewButton)
      const region = media.getByRole('region', { name: 'Image in layout', exact: true })
      await expect(button(region, 'Back to locations')).toBeFocused()
      await expect(region.locator('iframe')).toHaveAttribute('sandbox', 'allow-same-origin')
      await expect
        .poll(() => locationPreview(region))
        .toMatchObject({
          alt: 'Midnight blue swatch',
          text: expect.stringContaining('Proof gallery details'),
          visible: true,
        })
      expect(await snapshot(page)).toEqual(before)
      await shot(
        page,
        info,
        touch ? 'image-location-preview-320' : 'image-location-preview-desktop',
      )
      await button(region, 'Back to locations').press('Escape')
      await expect(region).toBeHidden()
      await expect(previewButton).toBeFocused()
      await activate(locate)
      await expect(media).toBeHidden()
      await expect(frame.contentFrame().locator('[data-sigil-id="proof-photo"]')).toBeInViewport()
      expect(await snapshot(page)).toEqual({ ...before, selected: 'proof-photo' })
      expect(errors.filter((error) => error !== sandboxMessage)).toEqual([])
    })

    for (const remote of [false, true])
      test(`previews image replacement reflow for ${remote ? 'external' : 'same-origin'} images`, async ({
        page,
      }, info) => {
        const errors = await prepareDemo(page)
        const externalOriginal = 'https://placehold.co/sigil-replacement-original.webp'
        const externalCandidate = 'https://placehold.co/sigil-replacement-candidate.svg'
        let requests = 0
        if (remote) {
          await page.route(externalOriginal, (route) => {
            requests++
            return route.fulfill({
              path: fileURLToPath(
                new URL('../examples/laravel/public/workshop-printmaking.webp', import.meta.url),
              ),
              contentType: 'image/webp',
              headers: { 'Cache-Control': 'no-store' },
            })
          })
          await page.route(externalCandidate, (route) => {
            requests++
            return route.fulfill({
              path: fileURLToPath(
                new URL('../examples/laravel/public/placeholder.svg', import.meta.url),
              ),
              contentType: 'image/svg+xml',
              headers: { 'Cache-Control': 'no-store' },
            })
          })
        }
        const response = await page.goto(
          '/fixtures/viewport-sdk.html?image-width&asset-usage' +
            (remote ? '&remote-replacement' : ''),
        )
        expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
        if (touch) await page.setViewportSize({ width: 320, height: 568 })
        const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
        const canvas = page.locator('.sigil-canvas-iframe')
        const cover = canvas.contentFrame().locator('img[data-sigil-id="cover-photo"]')
        const fallback = (await cover.getAttribute('src'))!
        const mobileUrl = new URL(fallback, page.url())
        mobileUrl.searchParams.set('mobile-original', '1')
        const original = remote ? externalOriginal : touch ? mobileUrl.href : fallback
        await page.evaluate(
          ({ touch, remote, original, media }) => {
            const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
            engine.batch(() => {
              engine.insert('gallery', {
                id: 'after-photo',
                type: 'text',
                tagName: 'p',
                content: 'Next workshop details',
              })
              if (touch) {
                engine.insert(
                  'cover-link',
                  {
                    id: 'cover-picture',
                    type: 'section',
                    tagName: 'picture',
                    attributes: { 'data-mobile-picture': 'v1' },
                    style: { display: 'contents' },
                    children: [
                      {
                        id: 'cover-mobile',
                        type: 'section',
                        tagName: 'source',
                        attributes: { 'data-mobile-image': 'v1', media, srcset: original },
                      },
                    ],
                  },
                  0,
                )
                engine.move('cover-photo', 'cover-picture', 1)
              } else if (remote) engine.update('cover-photo', { attributes: { src: original } })
            })
            engine.select('cover-photo')
          },
          { touch, remote, original, media: responsiveImageSourceMedia.mobile },
        )
        if (touch) await activate(button(page, 'Mobile'))
        const originalUrl = new URL(original, page.url()).href
        await expect(cover).toHaveJSProperty('currentSrc', originalUrl)
        const before = await snapshot(page)
        const readLayout = (frame: Locator) =>
          frame.evaluate((iframe: HTMLIFrameElement) => {
            const doc = iframe.contentDocument
            const image = doc?.querySelector<HTMLImageElement>('img[data-sigil-id="cover-photo"]')
            const next = doc?.querySelector('[data-sigil-id="after-photo"]')
            if (!image?.complete || !image.naturalHeight || !next) return null
            const rect = image.getBoundingClientRect()
            return {
              url: image.currentSrc.startsWith('data:image/svg+xml')
                ? new URL(image.currentSrc).hash
                : image.currentSrc,
              width: rect.width,
              height: rect.height,
              nextTop: Math.round(next.getBoundingClientRect().top + iframe.contentWindow!.scrollY),
            }
          })
        const initial = (await readLayout(canvas))!
        expect(initial).toMatchObject({ width: 192, height: 128 })
        const tools = page.getByRole('toolbar', { name: 'Component actions', exact: true })
        await activate(button(tools, touch ? 'Change mobile image' : 'Replace image'))
        const media = page.getByRole('dialog', { name: 'Media library', exact: true })
        await activate(button(media, 'View full image Mountain illustration'))
        const candidate = media.getByRole('img', { name: 'Mountain illustration', exact: true })
        const preview = button(media, 'Preview replacement layout')
        await expect(preview).toBeEnabled()
        const url = await candidate.evaluate((image: HTMLImageElement) => image.currentSrc)
        if (touch) {
          await activate(button(media, 'Back to results'))
          await activate(media.getByRole('tab', { name: 'Image URL', exact: true }))
          await media.getByRole('textbox', { name: 'Image URL', exact: true }).fill(url)
          await activate(button(media, 'Preview image'))
        }
        await expect(preview).toBeEnabled()
        const loadedRequests = requests
        await activate(preview)
        const review = page.getByRole('dialog', { name: 'Preview replacement layout', exact: true })
        const frames = review.locator('iframe')
        if (touch) {
          await expect(frames).toHaveCount(1)
          await expect(button(review, 'After')).toHaveAttribute('aria-pressed', 'true')
          await expect.poll(async () => (await readLayout(frames.first()))?.height).toBe(96)
          await activate(button(review, 'Compare both'))
        }
        await expect(frames).toHaveCount(2)
        await expect(frames.first()).toHaveAttribute('sandbox', 'allow-same-origin')
        const expected = { url, width: 192, height: 96, nextTop: initial.nextTop - 32 }
        await expect
          .poll(() => readLayout(frames.first()))
          .toMatchObject({
            url: remote ? '#sigil-still' : originalUrl,
            width: initial.width,
            height: initial.height,
          })
        const previewBefore = (await readLayout(frames.first()))!
        const previewAfter = {
          ...expected,
          url: remote ? '#sigil-still-replacement' : url,
          nextTop: previewBefore.nextTop - 32,
        }
        await expect.poll(() => readLayout(frames.last())).toEqual(previewAfter)
        const painted = () =>
          review
            .locator('.sigil-compare-image-still')
            .evaluateAll((entries) =>
              (entries as HTMLCanvasElement[])
                .filter(
                  (canvas) =>
                    canvas.style.display === 'block' && canvas.getBoundingClientRect().width > 0,
                )
                .map((canvas) => [canvas.width, canvas.height]),
            )
        if (remote) {
          expect(loadedRequests).toBeGreaterThan(0)
          await expect.poll(painted).toEqual([
            [1200, 800],
            [1200, 600],
          ])
        }
        await expect(review.getByText('Height -32 px', { exact: true })).toBeVisible()
        const apply = button(review, 'Replace image')
        await expect(apply).toBeInViewport({ ratio: 1 })
        await activate(button(review, 'Before'))
        await expect(frames).toHaveCount(1)
        await expect.poll(() => readLayout(frames.first())).toEqual(previewBefore)
        if (remote) await expect.poll(painted).toEqual([[1200, 800]])
        await activate(button(review, 'After'))
        await expect.poll(() => readLayout(frames.first())).toEqual(previewAfter)
        if (remote) await expect.poll(painted).toEqual([[1200, 600]])
        if (touch && info.project.name === 'chromium')
          await page.screenshot({
            path: info.outputPath(
              remote ? 'remote-replacement-layout-320.png' : 'replacement-layout-320.png',
            ),
          })
        expect(await snapshot(page)).toEqual(before)
        await activate(button(review, touch ? 'Back to URL preview' : 'Back to image'))
        await expect(preview).toBeFocused()
        expect(await snapshot(page)).toEqual(before)
        await activate(preview)
        await expect.poll(() => readLayout(frames.last())).toEqual(previewAfter)
        await activate(review.getByText('Edit image description', { exact: true }))
        const alt = review.getByRole('textbox', { name: 'Alternative text', exact: true })
        await expect(alt).toHaveValue('People arranging printed papers')
        await alt.fill('Mountain illustration for the workshop')
        expect(requests).toBe(loadedRequests)
        await activate(apply)
        await expect(media).toBeHidden()
        await expect.poll(() => readLayout(canvas)).toEqual(expected)
        await expect(cover).toHaveAttribute('alt', 'Mountain illustration for the workshop')
        if (touch) await expect(cover).toHaveAttribute('src', fallback)
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
        )
        expect(await snapshot(page)).toEqual(before)
        await expect.poll(() => readLayout(canvas)).toEqual(initial)
        expect(errors.filter((error) => error !== sandboxMessage)).toEqual([])
      })

    test('reviews a single replacement crop before applying it with its focus and description', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage')
      if (touch) await page.setViewportSize({ width: 320, height: 568 })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      if (touch) await activate(page.locator('button[data-device="mobile"]'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const cover = canvas.locator('img[data-sigil-id="cover-photo"]')
      const originalUrl = (await cover.getAttribute('src'))!
      await page.evaluate(
        ({ touch, originalUrl }) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update('cover-photo', {
            style: { height: '65px', 'object-fit': 'cover', 'object-position': '35% 40%' },
          })
          if (!touch)
            engine.insert(engine.getTree().id, {
              id: 'other-photo',
              type: 'image',
              attributes: { src: originalUrl, alt: 'The same photo in another section' },
            })
          engine.select('cover-photo')
        },
        { touch, originalUrl },
      )
      await expect(cover).toHaveJSProperty('naturalWidth', 1200)
      const before = await snapshot(page)
      const tools = page.getByRole('toolbar', { name: 'Component actions', exact: true })
      await activate(button(tools, 'Replace image'))
      const media = page.getByRole('dialog', { name: 'Media library', exact: true })
      await activate(button(media, 'View full image Mountain illustration'))
      const crop = button(media, 'Review replacement crop')
      await expect(crop).toBeEnabled()
      const batch = button(media, 'Replace matching image sources')
      if (touch) await expect(batch).toBeHidden()
      else await expect(batch).toBeEnabled()
      const candidate = media.getByRole('img', { name: 'Mountain illustration', exact: true })
      const nextUrl = await candidate.evaluate((image: HTMLImageElement) => image.currentSrc)
      const review = page.getByRole('dialog', { name: 'Review replacement crop', exact: true })
      const focus = review.getByRole('slider', {
        name: `New image vertical focus · ${touch ? 'Mobile' : 'Desktop'} style`,
        exact: true,
      })
      const replacement = review.locator('[data-image-crop=replacement] img')
      const description = review.getByText('Edit image description', { exact: true })
      const alt = review.getByRole('textbox', { name: 'Alternative text', exact: true })
      const decorative = review.getByRole('checkbox', { name: 'Mark as decorative', exact: true })
      const apply = button(review, 'Replace image')
      await activate(crop)
      await expect(review.getByRole('heading', { name: /Workshop cover/ })).toBeVisible()
      await expect(review.getByRole('searchbox')).toBeHidden()
      await expect(focus).toHaveCount(1)
      await focus.press('End')
      await activate(description)
      await expect(alt).toHaveValue('People arranging printed papers')
      await decorative.check()
      await expect(review.getByRole('alert')).toHaveText(
        'This image names a link or button. Enter alternative text.',
      )
      await expect(apply).toBeDisabled()
      await decorative.uncheck()
      await alt.fill('An abandoned description')
      await expect(apply).toBeEnabled()
      expect(await snapshot(page)).toEqual(before)
      await activate(button(review, 'Back to image'))
      await expect(review).toBeHidden()
      await expect(crop).toBeFocused()
      expect(await snapshot(page)).toEqual(before)

      if (touch) {
        await activate(button(media, 'Back to results'))
        await activate(media.getByRole('tab', { name: 'Image URL', exact: true }))
        await media.getByRole('textbox', { name: 'Image URL', exact: true }).fill(nextUrl)
        await activate(button(media, 'Preview image'))
        await expect(crop).toBeEnabled()
        await activate(crop)
        await expect(button(review, 'Back to URL preview')).toBeFocused()
      } else {
        await activate(crop)
      }
      await expect(focus).not.toHaveValue('100')
      await activate(button(review, 'Overlay comparison'))
      await focus.press('End')
      await expect(focus).toHaveValue('100')
      const position = await replacement.evaluate((image) => getComputedStyle(image).objectPosition)
      await activate(description)
      await expect(alt).toHaveValue('People arranging printed papers')
      await alt.fill('Mountain shapes on a\npale background')
      await expect(alt).toBeInViewport({ ratio: 1 })
      await expect(decorative).toBeInViewport({ ratio: 1 })
      await expect(apply).toBeInViewport({ ratio: 1 })
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('single-replacement-crop-320.png') })
      expect(await snapshot(page)).toEqual(before)
      await activate(apply)
      await expect(review).toBeHidden()
      await expect(media).toBeHidden()
      await expect(cover).toHaveJSProperty('currentSrc', nextUrl)
      await expect(cover).toHaveCSS('object-position', position)
      await expect(cover).toHaveAttribute('alt', 'Mountain shapes on a pale background')
      await expect(canvas.locator('[data-sigil-id="cover-link"]')).toHaveAttribute(
        'href',
        '/registration',
      )
      const saved = findNode((await snapshot(page)).doc.root, 'cover-photo')!
      if (touch) {
        expect(saved.responsiveStyles?.mobile?.['object-position']).toBe(position)
        expect(saved.style?.['object-position']).toBe('35% 40%')
      } else {
        expect(saved.style?.['object-position']).toBe(position)
        await expect(canvas.locator('[data-sigil-id="other-photo"]')).toHaveAttribute(
          'src',
          originalUrl,
        )
      }
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await snapshot(page)).toEqual(before)
      await expect(cover).toHaveCSS('object-position', '35% 40%')
      await expect(cover).toHaveAttribute('alt', 'People arranging printed papers')

      if (!touch) {
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update('other-photo', {
            style: { width: '192px', height: '65px', 'object-fit': 'cover' },
          })
          engine.select('other-photo')
        })
        const standalone = canvas.locator('img[data-sigil-id="other-photo"]')
        await expect(standalone).toHaveJSProperty('naturalWidth', 1200)
        const originalStandalone = await snapshot(page)
        await activate(button(tools, 'Replace image'))
        await activate(button(media, 'View full image Mountain illustration'))
        await expect(crop).toBeEnabled()
        await activate(crop)
        await activate(description)
        await decorative.check()
        await expect(apply).toBeEnabled()
        await activate(apply)
        await expect(standalone).toHaveJSProperty('currentSrc', nextUrl)
        await expect(standalone).toHaveAttribute('alt', '')
        await expect(cover).toHaveAttribute('src', originalUrl)
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
        )
        expect(await snapshot(page)).toEqual(originalStandalone)
        await expect(standalone).toHaveAttribute('alt', 'The same photo in another section')
      }
      expect(errors).toEqual([])
    })

    test('replaces only the tablet source shared by one image and leaves the mobile crop intact', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage')
      const frame = page.locator('.sigil-canvas-iframe')
      const cover = frame.contentFrame().locator('img[data-sigil-id="cover-photo"]')
      const src = (await cover.getAttribute('src'))!
      await page.evaluate(
        ({ src, media }) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update('cover-photo', {
            style: { height: '65px', 'object-fit': 'cover', 'object-position': '35% 40%' },
          })
          engine.batch(() => {
            engine.insert(
              'cover-link',
              {
                id: 'cover-picture',
                type: 'section',
                tagName: 'picture',
                attributes: { 'data-mobile-picture': 'v1' },
                style: { display: 'contents' },
                children: (['mobile', 'tablet'] as const).map((device) => ({
                  id: 'cover-' + device,
                  type: 'section',
                  tagName: 'source',
                  attributes: {
                    'data-mobile-image': 'v1',
                    media: media[device],
                    srcset: src,
                  },
                })),
              },
              0,
            )
            engine.move('cover-photo', 'cover-picture', 2)
          })
          engine.select('cover-photo')
        },
        { src, media: responsiveImageSourceMedia },
      )
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(button(page, 'Mobile'))
      await expect(button(page, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
      await expect
        .poll(async () => (await paintedImage(frame, 'cover-photo'))?.viewport)
        .toBeLessThanOrEqual(480)
      const before = await snapshot(page)
      expect(before.selected).toBe('cover-photo')
      const tools = page.getByRole('toolbar', { name: 'Component actions', exact: true })
      const change = button(tools, 'Change mobile image')
      await expect(change).toBeEnabled()
      await activate(change)
      const media = page.getByRole('dialog', { name: 'Media library', exact: true })
      await activate(button(media, 'View full image Mountain illustration'))
      const batch = button(media, 'Replace matching image sources')
      await expect(batch).toBeEnabled()
      await activate(batch)
      const review = page.getByRole('dialog', {
        name: 'Replace matching image sources',
        exact: true,
      })
      const row = review.getByRole('listitem').filter({ hasText: 'Workshop cover' })
      const compare = button(row, 'Compare in frame')
      await expect(compare).toBeEnabled()
      await activate(compare)
      const focus = review.getByRole('slider', { name: /^New image .* focus/ })
      await expect(focus).toBeVisible()
      await focus.press('ArrowRight')
      await expect(review.getByText(/1 with adjusted focus/)).toBeVisible()
      await activate(button(review, 'Back to thumbnails'))
      await activate(row.locator('summary'))
      const defaultSource = row.getByRole('checkbox', { name: 'Default image', exact: true })
      const mobile = row.getByRole('checkbox', { name: 'Mobile image', exact: true })
      const tablet = row.getByRole('checkbox', { name: 'Tablet image', exact: true })
      const location = row.getByRole('checkbox', { name: /^Workshop cover/ })
      await expect(mobile).toHaveAccessibleDescription('Shown on the canvas')
      await expect(location).toBeChecked()
      for (const control of [mobile, defaultSource]) {
        if (touch) await control.tap()
        else await control.press('Space')
      }
      await expect(location).toHaveJSProperty('indeterminate', true)
      await expect(tablet).toBeChecked()
      await expect(compare).toBeDisabled()
      await expect(
        review.getByText('1 location selected · 1 image source', { exact: true }),
      ).toBeVisible()
      expect(await snapshot(page)).toEqual(before)
      const search = review.getByRole('searchbox')
      await search.fill('no such frame')
      await expect(row).toBeHidden()
      await search.fill('')
      await expect(tablet).toBeChecked()
      await expect(mobile).not.toBeChecked()
      await activate(button(review, 'Preview selected layout'))
      await expect(review.getByText(/None of the selected sources can be previewed/)).toBeVisible()
      await expect(review.locator('iframe')).toHaveCount(0)
      expect(await review.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      )
      await shot(page, info, touch ? 'tablet-only-320' : 'tablet-only-desktop')
      await activate(button(review, 'Replace 1 selected location'))
      await expect(review).toBeHidden()
      const changed = (await snapshot(page)).doc.root
      expect(findNode(changed, 'cover-tablet')?.attributes?.srcset).toMatch(/placeholder\.svg/)
      expect(findNode(changed, 'cover-mobile')).toEqual(findNode(before.doc.root, 'cover-mobile'))
      expect(findNode(changed, 'cover-photo')).toEqual(findNode(before.doc.root, 'cover-photo'))
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(async () => (await snapshot(page)).doc).toEqual(before.doc)
      expect(errors).toEqual([])
    })

    test('selects actual canvas sources including fallback variants as the canvas resizes', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage')
      if (touch) await page.setViewportSize({ width: 320, height: 660 })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const canvas = page.locator('.sigil-canvas-iframe')
      const cover = canvas.contentFrame().locator('img[data-sigil-id="cover-photo"]')
      const source = (await cover.getAttribute('src'))!
      const alternate = new URL(source, page.url())
      alternate.searchParams.set('artwork', 'alternate')
      await page.evaluate(
        ({ source, alternate, media }) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          const responsiveSource = (id: string, device: 'mobile' | 'tablet', url: string) => ({
            id,
            type: 'section' as const,
            tagName: 'source',
            attributes: { 'data-mobile-image': 'v1', media: media[device], srcset: url },
          })
          const picture = (id: string, children: ReturnType<typeof responsiveSource>[]) => ({
            id,
            type: 'section' as const,
            tagName: 'picture',
            style: { display: 'contents' },
            attributes: { 'data-mobile-picture': 'v1' },
            children,
          })
          const image = (id: string, name: string) => ({
            id,
            name,
            type: 'image' as const,
            attributes: { src: source, alt: name },
            style: { display: 'block', width: '100px', height: 'auto' },
          })
          engine.batch(() => {
            engine.insert(
              'cover-link',
              picture('cover-picture', [
                responsiveSource('cover-mobile', 'mobile', source),
                responsiveSource('cover-tablet', 'tablet', source),
              ]),
              0,
            )
            engine.move('cover-photo', 'cover-picture', 2)
            engine.insert('gallery', image('plain-default', 'Default fallback'))
            engine.insert(
              'gallery',
              picture('tablet-picture', [responsiveSource('inherited-tablet', 'tablet', source)]),
            )
            engine.insert('tablet-picture', image('tablet-default', 'Tablet fallback'))
            engine.insert(
              'gallery',
              picture('alternate-picture', [
                responsiveSource('alternate-mobile', 'mobile', alternate),
              ]),
            )
            engine.insert(
              'alternate-picture',
              image('alternate-default', 'Different mobile artwork'),
            )
            engine.insert('gallery', { ...image('hidden-photo', 'Hidden artwork'), hidden: true })
            engine.insert('gallery', { ...image('locked-photo', 'Locked artwork'), locked: true })
            engine.insert('gallery', image('late-photo', 'Late artwork'))
          })
          engine.select('cover-photo')
        },
        { source, alternate: alternate.href, media: responsiveImageSourceMedia },
      )
      await activate(button(page, 'Mobile'))
      await expect.poll(async () => (await paintedImage(canvas, 'cover-photo'))?.viewport).toBe(375)
      const viewport = await canvas.evaluate((frame: HTMLIFrameElement) => frame.style.width)
      for (const id of ['plain-default', 'tablet-default']) {
        await expect(canvas.contentFrame().locator(`img[data-sigil-id="${id}"]`)).toHaveJSProperty(
          'naturalWidth',
          1200,
        )
      }
      await expect(
        canvas.contentFrame().locator('img[data-sigil-id="alternate-default"]'),
      ).toHaveJSProperty('currentSrc', alternate.href)
      const late = canvas.contentFrame().locator('img[data-sigil-id="late-photo"]')
      await late.evaluate((image: HTMLImageElement) => image.removeAttribute('src'))
      await expect(late).toHaveJSProperty('naturalWidth', 0)
      const before = await snapshot(page)
      const toolbar = page.getByRole('toolbar', { name: 'Component actions', exact: true })
      await activate(button(toolbar, 'Change mobile image'))
      const media = page.getByRole('dialog', { name: 'Media library', exact: true })
      await activate(button(media, 'View full image Mountain illustration'))
      const batch = button(media, 'Replace matching image sources')
      await expect(batch).toBeEnabled()
      await activate(batch)
      const review = page.getByRole('dialog', {
        name: 'Replace matching image sources',
        exact: true,
      })
      await review
        .getByRole('combobox', { name: 'Source type', exact: true })
        .selectOption('canvas')
      const location = (name: string) =>
        review.getByRole('checkbox', { name: new RegExp('^' + name) })
      await expect(review.getByText('Canvas width 375 px', { exact: true })).toBeVisible()
      await expect(location('Workshop cover')).toHaveAccessibleName(/Mobile image/)
      await expect(location('Default fallback')).toHaveAccessibleName(/Default image/)
      await expect(location('Tablet fallback')).toHaveAccessibleName(/Tablet image/)
      for (const name of [
        'Different mobile artwork',
        'Hidden artwork',
        'Locked artwork',
        'Late artwork',
      ])
        await expect(location(name)).toBeHidden()
      await activate(button(review, 'Select only matches'))
      await expect(
        review.getByText('3 locations selected · 3 image sources', { exact: true }),
      ).toBeVisible()
      await expect(button(review, 'Deselect matches (3)')).toBeEnabled()
      await late.evaluate((image: HTMLImageElement, url) => {
        image.src = url
      }, source)
      await expect(location('Late artwork')).toBeVisible()
      await expect(location('Late artwork')).not.toBeChecked()
      await location('Default fallback').focus()
      await canvas.evaluate((frame: HTMLIFrameElement) => {
        frame.style.width = '1120px'
      })
      await expect(review.getByText('Canvas width 1120 px', { exact: true })).toBeVisible()
      await expect(location('Workshop cover')).toHaveAccessibleName(/Default image/)
      await expect(location('Workshop cover')).not.toBeChecked()
      await expect(location('Default fallback')).toBeChecked()
      await expect(location('Default fallback')).toBeFocused()
      await expect(location('Different mobile artwork')).toBeVisible()
      await expect(review.getByText('2 selected sources are outside these results.')).toBeVisible()
      if (!touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('batch-current-canvas-desktop.png') })

      await canvas.evaluate((frame: HTMLIFrameElement, previous) => {
        frame.style.width = previous
      }, viewport)
      await expect(review.getByText('Canvas width 375 px', { exact: true })).toBeVisible()
      await expect(location('Workshop cover')).toBeChecked()
      await expect(location('Default fallback')).toBeChecked()
      await expect(location('Tablet fallback')).toBeChecked()
      await expect(location('Different mobile artwork')).toBeHidden()
      expect(await snapshot(page)).toEqual(before)
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('batch-current-canvas-320.png') })
      await activate(button(review, 'Replace 3 selected locations'))
      await expect(media).toBeHidden()
      const after = (await snapshot(page)).doc.root
      for (const id of ['cover-mobile', 'inherited-tablet'])
        expect(findNode(after, id)?.attributes?.srcset).toMatch(/placeholder\.svg/)
      expect(findNode(after, 'plain-default')?.attributes?.src).toMatch(/placeholder\.svg/)
      for (const id of [
        'cover-photo',
        'cover-tablet',
        'tablet-default',
        'alternate-picture',
        'hidden-photo',
        'locked-photo',
        'late-photo',
      ])
        expect(findNode(after, id)).toEqual(findNode(before.doc.root, id))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await snapshot(page)).toEqual(before)
      expect(errors).toEqual([])
    })

    test('filters and selects matching sources across pages without touching other variants', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage')
      if (touch) await page.setViewportSize({ width: 320, height: 660 })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const cover = canvas.locator('img[data-sigil-id="cover-photo"]')
      const original = (await cover.getAttribute('src'))!
      const names = Array.from(
        { length: 18 },
        (_, index) => 'Landing ' + String(index + 1).padStart(2, '0'),
      )
      await page.evaluate(
        ({ original, names, media }) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.batch(() => {
            for (const name of [...names, 'Landing locked', 'Archive print']) {
              engine.insert(engine.getTree().id, {
                id: name + '-picture',
                type: 'section',
                tagName: 'picture',
                locked: name === 'Landing locked',
                attributes: { 'data-mobile-picture': 'v1' },
                children: [
                  ...(['mobile', 'tablet'] as const).map((variant) => ({
                    id: name + '-' + variant,
                    type: 'section',
                    tagName: 'source',
                    attributes: {
                      'data-mobile-image': 'v1',
                      media: media[variant],
                      srcset: original,
                    },
                  })),
                  {
                    id: name + '-default',
                    name,
                    type: 'image',
                    attributes: { src: original, alt: name },
                    style: { display: 'block', width: '80px', height: 'auto' },
                  },
                ],
              })
            }
          })
          engine.select('cover-photo')
        },
        { original, names, media: responsiveImageSourceMedia },
      )
      await expect(cover).toHaveJSProperty('naturalWidth', 1200)
      const before = await snapshot(page)
      const actions = page.getByRole('toolbar', { name: 'Component actions', exact: true })
      await activate(button(actions, 'Replace image'))
      const media = page.getByRole('dialog', { name: 'Media library', exact: true })
      await activate(button(media, 'View full image Mountain illustration'))
      const candidate = media.getByRole('img', { name: 'Mountain illustration', exact: true })
      const batch = button(media, 'Replace matching image sources')
      await expect(batch).toBeEnabled()
      const nextUrl = await candidate.evaluate((image: HTMLImageElement) => image.currentSrc)
      await activate(batch)
      const review = page.getByRole('dialog', {
        name: 'Replace matching image sources',
        exact: true,
      })
      const filter = review.getByRole('combobox', { name: 'Source type', exact: true })
      const search = review.getByRole('searchbox')
      const row = (name: string) => review.getByRole('checkbox', { name: new RegExp('^' + name) })
      const selectMatches = button(review, 'Select matches (18)')
      const deselectMatches = button(review, 'Deselect matches (18)')
      const onlyMatches = button(review, 'Select only matches')
      const summary = (count: number) =>
        review.getByText(`18 locations selected · ${count} image sources`, { exact: true })
      await activate(button(review, 'Clear selection'))
      await expect(button(review, 'Replace 0 selected locations')).toBeDisabled()
      await activate(button(review, 'Select all editable sources'))
      await filter.selectOption('tablet')
      await search.fill('Landing')
      await expect(row('Landing 01')).toBeChecked()
      await expect(row('Landing 18')).toBeHidden()
      await expect(review.getByText('40 selected sources are outside these results.')).toBeVisible()
      if (!touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('batch-source-filter-desktop.png') })
      await activate(button(review, 'Next page'))
      await expect(row('Landing 18')).toBeChecked()
      const showSelected = button(review, 'Review selected')
      const selectedReview = page.getByRole('dialog', {
        name: 'Selected image sources',
        exact: true,
      })
      const backToFilters = button(selectedReview, 'Back to filter results')
      const selectedSearch = selectedReview.getByRole('searchbox', {
        name: 'Search selected sources',
      })
      const selectedType = selectedReview.getByRole('combobox', {
        name: 'Source type',
        exact: true,
      })
      const outsideOnly = selectedReview.getByRole('checkbox', {
        name: 'Only sources outside previous results',
        exact: true,
      })
      const first = selectedReview.getByRole('listitem').filter({ hasText: 'Landing 01' })
      const tablet = first.getByRole('checkbox', { name: 'Tablet image', exact: true })
      const defaultSource = first.getByRole('checkbox', { name: 'Default image', exact: true })
      const outside = (count: number) =>
        review.getByRole('button', {
          name: `${count} selected sources are outside these results. Review`,
          exact: true,
        })
      await activate(outside(40))
      await expect(outsideOnly).toBeChecked()
      await expect(tablet).toBeHidden()
      await expect(defaultSource).toBeChecked()
      await outsideOnly.uncheck()
      await expect(tablet).toBeChecked()
      await outsideOnly.check()
      await expect(tablet).toBeHidden()
      await selectedSearch.fill('Archive')
      await selectedType.selectOption('tablet')
      const archiveTablet = selectedReview.getByRole('checkbox', {
        name: /^Archive print.*Tablet image/,
      })
      await expect(archiveTablet).toBeChecked()
      await expect(selectedReview.getByText('Showing 1 of 58 selected sources.')).toBeVisible()
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath(
            touch ? 'batch-outside-review-320.png' : 'batch-outside-review-desktop.png',
          ),
        })
      await activate(button(selectedReview, 'Deselect matches (1)'))
      await expect(archiveTablet).toBeHidden()
      await expect(selectedReview.getByText('Showing 0 of 57 selected sources.')).toBeVisible()
      await expect(selectedSearch).toBeFocused()
      await activate(backToFilters)
      await expect(outside(39)).toBeFocused()
      await expect(filter).toHaveValue('tablet')
      await expect(search).toHaveValue('Landing')
      await expect(row('Landing 18')).toBeChecked()

      await activate(showSelected)
      await expect(backToFilters).toBeFocused()
      await expect(selectedSearch).toHaveValue('')
      await expect(selectedType).toHaveValue('')
      await expect(outsideOnly).not.toBeChecked()
      await expect(tablet).toBeChecked()
      if (touch) await tablet.tap()
      else await tablet.press('Space')
      await expect(tablet).toBeHidden()
      await expect(defaultSource).toBeFocused()
      await expect(first.getByRole('checkbox', { name: 'Mobile image', exact: true })).toBeChecked()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('batch-selected-sources-320.png') })
      if (!touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('batch-selected-sources-desktop.png') })
      await activate(button(selectedReview, 'Next page'))
      const archive = selectedReview.getByRole('checkbox', { name: /^Archive print/ })
      if (touch) await archive.tap()
      else await archive.press('Space')
      await expect(archive).toBeHidden()
      await expect(selectedReview.getByRole('checkbox', { name: /^Landing 18/ })).toBeFocused()
      await activate(button(selectedReview, 'Preview selected layout'))
      const selectedLayout = page.getByRole('dialog', {
        name: 'Preview replacement layout',
        exact: true,
      })
      await activate(button(selectedLayout, 'Back to selected sources'))
      await expect(selectedReview.getByRole('checkbox', { name: /^Landing 18/ })).toBeVisible()
      await activate(backToFilters)
      await expect(showSelected).toBeFocused()
      await expect(search).toHaveValue('Landing')
      await expect(filter).toHaveValue('tablet')
      await expect(row('Landing 18')).toBeChecked()
      await expect(row('Landing 01')).toBeHidden()
      await expect(review.getByText('37 selected sources are outside these results.')).toBeVisible()
      await activate(onlyMatches)
      await expect(deselectMatches).toBeFocused()
      await expect(onlyMatches).toBeHidden()
      await expect(summary(18)).toBeVisible()
      await expect(
        review.getByRole('button', { name: 'Compare in frame', exact: true }),
      ).toHaveCount(0)
      await expect(row('Landing 18')).toBeChecked()
      await expect(row('Landing locked')).toBeDisabled()
      expect(await snapshot(page)).toEqual(before)

      await activate(showSelected)
      await activate(button(selectedReview, 'Clear selection'))
      await expect(
        selectedReview.getByText('No image sources selected.', { exact: true }),
      ).toBeVisible()
      await expect(button(selectedReview, 'Replace 0 selected locations')).toBeDisabled()
      await expect(backToFilters).toBeFocused()
      await backToFilters.press('Escape')
      await expect(search).toBeFocused()
      await expect(row('Landing 18')).not.toBeChecked()
      await activate(selectMatches)
      await expect(summary(18)).toBeVisible()

      await filter.selectOption('mobile')
      await expect(row('Landing 01')).not.toBeChecked()
      await activate(selectMatches)
      await expect(summary(36)).toBeVisible()
      await expect(review.getByText('18 selected sources are outside these results.')).toBeVisible()
      await filter.selectOption('tablet')
      await activate(deselectMatches)
      await expect(summary(18)).toBeVisible()
      await expect(row('Landing 01')).not.toBeChecked()
      await activate(selectMatches)
      await activate(showSelected)
      await selectedType.selectOption('tablet')
      await expect(selectedReview.getByText('Showing 18 of 36 selected sources.')).toBeVisible()
      await activate(button(selectedReview, 'Deselect matches (18)'))
      await expect(selectedReview.getByText('Showing 0 of 18 selected sources.')).toBeVisible()
      await activate(backToFilters)
      await activate(button(review, 'Next page'))
      await expect(row('Landing 18')).not.toBeChecked()
      await filter.selectOption('')
      await search.fill('Landing 18 mobile image')
      await expect(row('Landing 01')).toBeHidden()
      await expect(row('Landing 18')).toBeChecked()
      await expect(button(review, 'Deselect matches (1)')).toBeVisible()
      await expect(review.getByText('17 selected sources are outside these results.')).toBeVisible()
      await search.fill('Landing mobile')
      await expect(deselectMatches).toBeVisible()
      await expect(onlyMatches).toBeHidden()
      await filter.selectOption('mobile')
      await search.fill('Landing')
      await expect(row('Landing 01')).toBeChecked()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('batch-source-filter-320.png') })
      await activate(button(review, 'Replace 18 selected locations'))
      await expect(media).toBeHidden()
      const after = (await snapshot(page)).doc.root
      for (const name of names) {
        expect(findNode(after, name + '-mobile')?.attributes?.srcset).toBe(nextUrl)
        expect(findNode(after, name + '-tablet')?.attributes?.srcset).toBe(original)
        expect(findNode(after, name + '-default')?.attributes?.src).toBe(original)
      }
      for (const id of ['Landing locked-picture', 'Archive print-picture', 'cover-photo'])
        expect(findNode(after, id)).toEqual(findNode(before.doc.root, id))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await snapshot(page)).toEqual(before)
      expect(errors.filter((error) => error !== sandboxMessage)).toEqual([])
    })

    test('previews the combined layout of selected image replacements', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const externalCandidate = 'https://placehold.co/sigil-replacement-candidate.svg'
      if (touch) {
        await page.setViewportSize({ width: 320, height: 660 })
        await page.route(externalCandidate, (route) =>
          route.fulfill({
            path: fileURLToPath(
              new URL('../examples/laravel/public/placeholder.svg', import.meta.url),
            ),
            contentType: 'image/svg+xml',
            headers: { 'Cache-Control': 'no-store' },
          }),
        )
      }
      await page.goto(
        '/fixtures/viewport-sdk.html?image-width&asset-usage' +
          (touch ? '&remote-replacement' : ''),
      )
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const canvas = page.locator('.sigil-canvas-iframe')
      const cover = canvas.contentFrame().locator('img[data-sigil-id="cover-photo"]')
      const original = (await cover.getAttribute('src'))!
      await page.evaluate(
        ({ touch, original, media }) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.batch(() => {
            if (!touch) {
              engine.insert(
                'cover-link',
                {
                  id: 'cover-picture',
                  type: 'section',
                  tagName: 'picture',
                  style: { display: 'contents' },
                  attributes: { 'data-mobile-picture': 'v1' },
                  children: [
                    {
                      id: 'cover-mobile',
                      type: 'section',
                      tagName: 'source',
                      attributes: { 'data-mobile-image': 'v1', media, srcset: original },
                    },
                  ],
                },
                0,
              )
              engine.move('cover-photo', 'cover-picture', 1)
            }
            for (const [id, name] of [
              ['second-photo', 'Second print'],
              ['third-photo', 'Third print'],
            ] as const) {
              engine.insert('gallery', {
                id,
                name,
                type: 'image',
                attributes: { src: original, alt: name },
                style: { width: '192px', height: 'auto', display: 'block' },
              })
            }
            engine.insert('gallery', {
              id: 'after-prints',
              type: 'text',
              tagName: 'p',
              content: 'Next workshop details',
            })
          })
          engine.select('cover-photo')
        },
        { touch, original, media: responsiveImageSourceMedia.mobile },
      )
      if (touch) await activate(button(page, 'Mobile'))
      const geometry = (frame: Locator) =>
        frame.evaluate((iframe: HTMLIFrameElement) => {
          const doc = iframe.contentDocument!
          const images = ['cover-photo', 'second-photo', 'third-photo'].map((id) =>
            doc.querySelector<HTMLImageElement>('img[data-sigil-id="' + id + '"]'),
          )
          const next = doc.querySelector('[data-sigil-id="after-prints"]')
          if (!images.every((image) => image?.complete && image.naturalHeight) || !next) return null
          return {
            heights: images.map((image) => Math.round(image!.getBoundingClientRect().height)),
            nextTop: Math.round(next.getBoundingClientRect().top + iframe.contentWindow!.scrollY),
          }
        })
      await expect.poll(() => geometry(canvas)).toMatchObject({ heights: [128, 128, 128] })
      const initial = (await geometry(canvas))!
      const before = await snapshot(page)
      const tools = page.getByRole('toolbar', { name: 'Component actions', exact: true })
      await activate(button(tools, 'Replace image'))
      const media = page.getByRole('dialog', { name: 'Media library', exact: true })
      await activate(button(media, 'View full image Mountain illustration'))
      const batch = button(media, 'Replace matching image sources')
      await expect(batch).toBeEnabled()
      await activate(batch)
      const list = page.getByRole('dialog', { name: 'Replace matching image sources', exact: true })
      const review = page.getByRole('dialog', { name: 'Preview replacement layout', exact: true })
      const view = button(list, 'Preview selected layout')
      await activate(view)
      const frames = review.locator('iframe')
      if (touch) await activate(button(review, 'Compare both'))
      await expect.poll(() => geometry(frames.first())).toMatchObject({ heights: [128, 128, 128] })
      const comparisonBefore = (await geometry(frames.first()))!
      await expect
        .poll(() => geometry(frames.last()))
        .toEqual({ heights: [96, 96, 96], nextTop: comparisonBefore.nextTop - 96 })
      await activate(button(review, 'Back to source list'))
      await expect(view).toBeFocused()
      const third = list.getByRole('checkbox', { name: /^Third print/ })
      if (touch) await third.tap()
      else await third.press('Space')
      const search = list.getByRole('searchbox')
      await search.fill('Second print')
      await expect(third).toBeHidden()
      await activate(view)
      if (touch) await activate(button(review, 'Compare both'))
      else
        await expect(
          review.getByText('2 of 3 selected sources can be previewed on this canvas.'),
        ).toBeVisible()
      await expect
        .poll(() => geometry(frames.last()))
        .toEqual({ heights: [96, 96, 128], nextTop: comparisonBefore.nextTop - 64 })
      if (!touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('batch-replacement-layout-desktop.png') })
      await activate(button(review, 'After'))
      await expect(frames).toHaveCount(1)
      await activate(button(review, 'Next'))
      await expect(review.locator('.sigil-style-preview-location')).toContainText('Second print')
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('batch-replacement-layout-320.png') })
      expect(await snapshot(page)).toEqual(before)
      const apply = button(review, 'Replace 2 selected locations')
      await expect(apply).toBeInViewport({ ratio: 1 })
      await activate(apply)
      await expect(media).toBeHidden()
      await expect
        .poll(() => geometry(canvas))
        .toEqual({ heights: [96, 96, 128], nextTop: initial.nextTop - 64 })
      expect(findNode((await snapshot(page)).doc.root, 'third-photo')?.attributes?.src).toBe(
        original,
      )
      if (!touch)
        expect(
          findNode((await snapshot(page)).doc.root, 'cover-mobile')?.attributes?.srcset,
        ).toMatch(/placeholder\.svg/)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await snapshot(page)).toEqual(before)
      expect(errors.filter((error) => error !== sandboxMessage)).toEqual([])
    })

    test('compares registered crops and pans the replacement independently of the divider', async ({
      page,
      browserName,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const cover = canvas.locator('img[data-sigil-id="cover-photo"]')
      const proof = canvas.locator('img[data-sigil-id="proof-photo"]')
      const src = (await cover.getAttribute('src'))!
      await page.evaluate(
        ({ src, height }) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update('cover-photo', {
            style: {
              display: 'block',
              width: '100%',
              height,
              'object-fit': 'cover',
              'object-position': '35% 40%',
            },
          })
          engine.insert(engine.getTree().id, {
            id: 'skipped-photo',
            name: 'Keep this workshop photo',
            type: 'image',
            attributes: { src, alt: 'A photo to leave as is' },
            style: { width: '100px' },
          })
          for (let index = 0; index < 16; index++) {
            engine.insert(engine.getTree().id, {
              id: 'locked-crop-photo-' + index,
              name: 'Locked workshop photo ' + (index + 1),
              type: 'image',
              locked: true,
              attributes: { src },
              style: { display: 'none' },
            })
          }
          engine.insert(engine.getTree().id, {
            id: 'proof-photo',
            name: 'Secondary workshop photo',
            type: 'image',
            attributes: { src, alt: 'Second use of the photo' },
            style: { width: '160px' },
          })
          engine.select('cover-photo')
        },
        { src, height: touch ? '65px' : '105px' },
      )
      await expect(cover).toHaveJSProperty('naturalWidth', 1200)
      await expect(proof).toHaveJSProperty('naturalWidth', 1200)
      const before = await snapshot(page)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const tools = page.getByRole('toolbar', { name: 'Component actions', exact: true })
      await activate(button(tools, 'Replace image'))
      const media = page.getByRole('dialog', { name: 'Media library', exact: true })
      await activate(button(media, 'View full image Mountain illustration'))
      const batch = button(media, 'Replace matching image sources')
      await expect(batch).toBeEnabled()
      await activate(batch)
      const review = page.getByRole('dialog', {
        name: 'Replace matching image sources',
        exact: true,
      })
      const search = review.getByRole('searchbox')
      await search.fill('workshop')
      const unchanged = review.getByRole('checkbox', { name: /^Keep this workshop photo/ })
      if (touch) await unchanged.tap()
      else await unchanged.press('Space')
      await expect(review.getByText('2 locations selected', { exact: true })).toBeVisible()
      const row = review.getByRole('listitem').filter({ hasText: 'Workshop cover' })
      await activate(button(row, 'Compare in frame'))
      await expect(search).toBeHidden()
      const navigation = review.getByRole('navigation', { name: 'Selected frames' })
      const previousFrame = button(navigation, 'Previous frame')
      const nextFrame = button(navigation, 'Next frame')
      await expect(previousFrame).toBeDisabled()
      await expect(nextFrame).toBeEnabled()
      const group = review.getByRole('group', { name: 'Frame comparison mode', exact: true })
      const original = review.locator('[data-image-crop=current] img')
      const replacement = review.locator('[data-image-crop=replacement] img')
      const side = button(group, 'Side by side')
      const overlay = button(group, 'Overlay comparison')
      const divider = review.getByRole('slider', { name: 'Comparison divider', exact: true })
      const axis = touch ? 'vertical' : 'horizontal'
      const focus = review.getByRole('slider', { name: new RegExp('New image ' + axis + ' focus') })
      const surface = review.locator(
        '[data-image-crop=replacement] .sigil-image-source-crop-surface',
      )
      await expect(overlay).toBeEnabled()
      await expect(side).toHaveAttribute('aria-pressed', 'true')
      await expect(divider).toBeHidden()
      const sideWidth = (await original.boundingBox())!.width
      expect(sideWidth).toBeGreaterThan(0)
      await activate(overlay)
      await expect(overlay).toHaveAttribute('aria-pressed', 'true')
      await expect(divider).toHaveValue('50')
      await expect
        .poll(async () => (await original.boundingBox())!.width)
        .toBeGreaterThan(sideWidth + 20)
      expect(await original.boundingBox()).toEqual(await replacement.boundingBox())
      expect(await review.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)

      const preview = review.locator('.sigil-image-source-crops')
      async function shownImages() {
        return preview.evaluate((el) => {
          const box = el.querySelector('[data-image-crop=replacement] img')!.getBoundingClientRect()
          return [0.25, 0.75].map((fraction) =>
            el.ownerDocument
              .elementsFromPoint(box.left + box.width * fraction, box.y + box.height / 2)
              .find((node) => node.matches('img') && el.contains(node))
              ?.closest('figure')
              ?.getAttribute('data-image-crop'),
          )
        })
      }
      await divider.press('Home')
      await expect(divider).toHaveAttribute(
        'aria-valuetext',
        'Current image 0% · Replacement image 100%',
      )
      await expect.poll(shownImages).toEqual(['replacement', 'replacement'])
      await divider.press('End')
      await expect.poll(shownImages).toEqual(['current', 'current'])
      if (touch) {
        const box = (await divider.boundingBox())!
        await divider.tap({ position: { x: box.width / 2, y: box.height / 2 } })
      } else await divider.fill('50')
      await expect.poll(shownImages).toEqual(['current', 'replacement'])
      const dividerValue = await divider.inputValue()
      const line = preview.locator('.sigil-image-source-wipe-guide > span > span')
      await expect
        .poll(async () => {
          const mark = (await line.boundingBox())!
          const box = (await replacement.boundingBox())!
          return Math.abs(
            mark.x + mark.width / 2 - (box.x + (box.width * Number(dividerValue)) / 100),
          )
        })
        .toBeLessThan(1)
      const previousFocus = await focus.inputValue()
      await focus.press('Home')
      await expect(focus).toHaveValue('0')
      expect(previousFocus).not.toBe('0')
      const startingPosition = await replacement.evaluate(
        (el) => getComputedStyle(el).objectPosition,
      )
      await expect(surface).toHaveAttribute('data-crop-pan', touch ? 'y' : 'x')
      await expect(
        review.getByText('Drag the new image to adjust focus', { exact: true }),
      ).toBeVisible()

      const session =
        touch && browserName === 'chromium' ? await page.context().newCDPSession(page) : undefined
      async function drag() {
        await surface.scrollIntoViewIfNeeded()
        const box = (await surface.boundingBox())!
        const start = { x: box.x + box.width * 0.8, y: box.y + box.height * 0.55 }
        const end = touch ? { ...start, y: start.y - 24 } : { ...start, x: start.x - 12 }
        if (session) {
          await session.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [start],
          })
          await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [end] })
        } else {
          await page.mouse.move(start.x, start.y)
          await page.mouse.down()
          await page.mouse.move(end.x, end.y, { steps: 4 })
        }
        await expect(surface).toHaveAttribute('data-panning', '')
        await expect.poll(async () => Number(await focus.inputValue())).toBeGreaterThan(0)
        await expect(divider).toHaveValue(dividerValue)
        expect(await snapshot(page)).toEqual(before)
      }
      try {
        await drag()
        if (session)
          await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
        else {
          await page.keyboard.press('Escape')
          await page.mouse.up()
        }
        await expect(review).toBeVisible()
        await expect(focus).toHaveValue('0')
        await expect(replacement).toHaveCSS('object-position', startingPosition)
        await drag()
        await shot(page, info, touch ? 'pan-crop-320' : 'pan-crop-desktop')
        if (session)
          await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        else await page.mouse.up()
      } finally {
        await session?.detach()
      }
      await expect(surface).not.toHaveAttribute('data-panning', '')
      expect(Number(await focus.inputValue())).toBeGreaterThan(0)
      await expect(original).toHaveCSS('object-position', '35% 40%')
      const adjusted = await replacement.evaluate((el) => getComputedStyle(el).objectPosition)
      expect(adjusted).not.toBe('35% 40%')
      await activate(side)
      await expect(divider).toBeHidden()
      await activate(overlay)
      await expect(divider).toHaveValue(dividerValue)
      await expect(replacement).toHaveCSS('object-position', adjusted)
      expect(await snapshot(page)).toEqual(before)
      await activate(nextFrame)
      await expect(review.getByRole('heading', { name: /^Secondary workshop photo/ })).toBeVisible()
      await expect(nextFrame).toBeDisabled()
      await expect(overlay).toHaveAttribute('aria-pressed', 'true')
      await shot(page, info, touch ? 'navigate-frames-320' : 'navigate-frames-desktop')
      const unframed = review.getByRole('listitem').filter({ hasText: 'Secondary workshop photo' })
      await expect(surface).not.toHaveAttribute('data-crop-pan', /[xy]/)
      await expect(focus).toBeHidden()
      await activate(previousFrame)
      await expect(replacement).toHaveCSS('object-position', adjusted)
      await expect(overlay).toHaveAttribute('aria-pressed', 'true')
      await expect(divider).toHaveValue(dividerValue)
      await activate(nextFrame)
      await activate(button(review, 'Back to thumbnails'))
      await expect(button(unframed, 'Compare in frame')).toBeFocused()
      await expect(button(review, 'Previous page')).toBeEnabled()
      await expect(search).toHaveValue('workshop')
      await activate(button(review, 'Preview selected layout'))
      const layout = page.getByRole('dialog', { name: 'Preview replacement layout', exact: true })
      await expect
        .poll(() =>
          layout
            .locator('iframe')
            .last()
            .evaluate((frame: HTMLIFrameElement) => {
              const image = frame.contentDocument?.querySelector('[data-sigil-id="cover-photo"]')
              return image && frame.contentWindow?.getComputedStyle(image).objectPosition
            }),
        )
        .toBe(adjusted)
      await activate(button(layout, 'Back to source list'))
      await expect(search).toHaveValue('workshop')
      await activate(button(review, 'Replace 2 selected locations'))
      await expect(review).toBeHidden()
      await expect(cover).toHaveAttribute('src', /placeholder\.svg/)
      await expect(proof).toHaveAttribute('src', /placeholder\.svg/)
      await expect(canvas.locator('img[data-sigil-id="skipped-photo"]')).toHaveAttribute('src', src)
      await expect(cover).toHaveCSS('object-position', adjusted)
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(async () => (await snapshot(page)).doc).toEqual(before.doc)
      expect(errors.filter((error) => error !== sandboxMessage)).toEqual([])
    })
  })
}

test('usage preview crosses result pages without switching the workspace device or losing the location filter', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 760 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage')
  await button(page, 'Mobile').press('Enter')
  const canvas = page.locator('.sigil-canvas-iframe')
  const cover = canvas.contentFrame().locator('[data-sigil-id="cover-photo"]')
  const width = await canvas.evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth)
  await page.evaluate(
    (src) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.insert(engine.getTree().id, {
        id: 'usage-walk',
        name: 'Ink archive',
        type: 'section',
        children: Array.from({ length: 15 }, (_, index) => ({
          id: `archive-photo-${index}`,
          name: `Archive print ${index + 1}`,
          type: 'image',
          attributes: { src, alt: `Swatch ${index + 1}` },
          style: { display: 'block', width: '180px', height: '110px', 'object-fit': 'cover' },
          ...(index === 12 && { hiddenOn: ['mobile', 'tablet'] }),
        })),
      })
      engine.select('cover-photo')
    },
    (await cover.getAttribute('src'))!,
  )
  const before = await snapshot(page)
  await button(page.getByRole('toolbar', { name: 'Component actions' }), 'Replace image').press(
    'Enter',
  )
  const media = page.getByRole('dialog', { name: 'Media library', exact: true })
  await button(media, 'View full image Printmaking photo').press('Enter')
  await button(media, 'View 16 image locations').press('Enter')
  const search = media.getByRole('searchbox', {
    name: 'Search sections, layers, or alternative text',
  })
  await search.fill('ink archive')
  await button(media, 'Next page').press('Enter')
  const previewButton = (name: string) =>
    button(media.getByRole('listitem').filter({ hasText: name }), 'Preview in layout')
  await previewButton('Archive print 13').press('Enter')
  const region = media.getByRole('region', { name: 'Image in layout', exact: true })
  await expect(region).toContainText('Desktop · 1024 px')
  await expect
    .poll(() => locationPreview(region))
    .toMatchObject({ alt: 'Swatch 13', width: 1024, visible: true })
  const earlier = button(region, 'Previous location')
  await earlier.press('Enter')
  await expect(earlier).toBeFocused()
  await expect(region).toContainText('Mobile · ' + width + ' px')
  await expect
    .poll(() => locationPreview(region))
    .toMatchObject({ alt: 'Swatch 12', width, visible: true })
  const mobilePreview = await region.locator('iframe').elementHandle()
  await earlier.press('Enter')
  await expect
    .poll(() => locationPreview(region))
    .toMatchObject({ alt: 'Swatch 11', width, visible: true })
  expect(await mobilePreview!.evaluate((element) => element.isConnected)).toBe(true)
  await button(region, 'Next location').press('Enter')
  await expect
    .poll(() => locationPreview(region))
    .toMatchObject({ alt: 'Swatch 12', width, visible: true })
  if (info.project.name === 'chromium') {
    await page.screenshot({
      path: info.outputPath('location-layout-320.png'),
      animations: 'disabled',
    })
  }
  expect(await snapshot(page)).toEqual(before)
  expect(await canvas.evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth)).toBe(
    width,
  )
  await button(region, 'Back to locations').press('Escape')
  await expect(search).toHaveValue('ink archive')
  await expect(media.getByText('1–12 of 15 locations')).toBeVisible()
  await expect(previewButton('Archive print 12')).toBeFocused()
  await search.press('Escape')
  await expect(button(media, 'View 16 image locations')).toBeFocused()
  expect(errors.filter((error) => error !== sandboxMessage)).toEqual([])
})

test.describe('裝置圖源比較', () => {
  test('兩欄試調焦點可同步預覽、捨棄及一次套用與復原', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.setViewportSize({ width: 1360, height: 850 })
    await page.goto('/fixtures/viewport-sdk.html?image-width&mobile-image')
    const frame = page.locator('.sigil-canvas-iframe')
    const photo = frame.contentFrame().locator('img[data-sigil-id="cover-photo"]')
    await expect(photo).toHaveJSProperty('naturalWidth', 1200)
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('cover-photo', {
        style: { height: '96px', 'object-fit': 'cover', 'object-position': '50% 50%' },
        responsiveStyles: { mobile: { height: '256px' } },
      })
    })
    await page.mouse.click(...(await imagePoint(frame, photo)))
    const original = (await snapshot(page)).doc
    const compare = page.getByRole('dialog', { name: 'Compare devices', exact: true })
    const images = page.getByRole('dialog', { name: 'Compare image sources', exact: true })
    const first = images.getByRole('group', { name: 'First preview', exact: true })
    const second = images.getByRole('group', { name: 'Second preview', exact: true })
    const positions = () =>
      compare.locator('iframe').evaluateAll((frames) =>
        frames.map((el) => {
          const frame = el as HTMLIFrameElement
          const photo = frame.contentDocument!.querySelector('img[data-sigil-id="cover-photo"]')!
          return frame.contentWindow!.getComputedStyle(photo).objectPosition
        }),
      )
    async function openComparison() {
      await button(page, 'Preview').press('Enter')
      await button(page, 'Compare devices').press('Enter')
    }
    async function tryFocus() {
      await button(compare, 'Compare image sources').press('Enter')
      await button(images, 'Show crop bounds').press('Enter')
      await button(images, 'Try focus adjustments').press('Enter')
    }
    async function closeComparison() {
      await button(images, 'Close').press('Enter')
      await button(compare, 'Close').press('Enter')
      await button(page, 'Back to editing').press('Enter')
    }

    await openComparison()
    await tryFocus()
    const vertical = first.getByRole('slider', { name: 'Vertical focus', exact: true })
    const horizontal = second.getByRole('slider', { name: 'Horizontal focus', exact: true })
    const apply = button(images, 'Apply focus')
    const close = button(images, 'Close')
    const discard = button(images, 'Discard adjustments')
    await expect(vertical).toBeFocused()
    await expect(apply).toBeDisabled()
    await close.press('Shift+Tab')
    await expect(discard).toBeFocused()
    await discard.press('Tab')
    await expect(close).toBeFocused()
    const surface = first.locator('[data-crop-pan="y"]')
    await surface.scrollIntoViewIfNeeded()
    const box = (await surface.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.66, { steps: 4 })
    await expect(surface).toHaveAttribute('data-panning', '')
    const dragged = Number(await vertical.inputValue())
    expect(dragged).toBeGreaterThan(50)
    await expect.poll(positions).toEqual([`50% ${dragged}%`, `50% ${dragged}%`])
    expect((await snapshot(page)).doc).toEqual(original)
    await page.mouse.up()
    await expect(surface).not.toHaveAttribute('data-panning', '')
    await surface.click({ position: { x: box.width / 2, y: 2 } })
    await expect(vertical).toHaveValue('0')
    await expect.poll(positions).toEqual(['50% 0%', '50% 0%'])
    await vertical.press('End')
    await vertical.press('Home')
    await expect(vertical).toBeFocused()
    await expect.poll(positions).toEqual(['50% 0%', '50% 0%'])
    await horizontal.press('End')
    await expect.poll(positions).toEqual(['50% 0%', '100% 0%'])
    const framingPreview = images.getByRole('group', { name: 'Framing preview', exact: true })
    const originalFraming = button(framingPreview, 'Original')
    const adjustedFraming = button(framingPreview, 'Adjusted')
    await originalFraming.press('Enter')
    await expect(originalFraming).toHaveAttribute('aria-pressed', 'true')
    await expect(originalFraming).toBeFocused()
    await expect.poll(positions).toEqual(['50% 50%', '50% 50%'])
    await expect(vertical).toHaveValue('50')
    await expect(horizontal).toBeDisabled()
    await expect(apply).toBeDisabled()
    await adjustedFraming.press('Enter')
    await expect(adjustedFraming).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(positions).toEqual(['50% 0%', '100% 0%'])
    await expect(horizontal).toHaveValue('100')
    await expect(apply).toBeEnabled()
    expect((await snapshot(page)).doc).toEqual(original)
    await shot(page, info, 'compare-focus-trial')
    await apply.press('Enter')
    await expect(images.getByRole('status')).toHaveText(
      'Focus applied. Undo restores the previous settings.',
    )
    const applied = (await snapshot(page)).doc
    const authored = findNode(applied.root, 'cover-photo')!
    expect(authored.style?.['object-position']).toBe('50% 0%')
    expect(authored.responsiveStyles?.mobile?.['object-position']).toBe('100% 0%')
    await expect.poll(positions).toEqual(['50% 0%', '100% 0%'])
    await closeComparison()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await snapshot(page)).doc).toEqual(original)

    await openComparison()
    await compare.getByRole('button', { name: /^First preview size/ }).press('Enter')
    const width = page.getByRole('spinbutton', { name: 'Width (px)' })
    await width.fill('320')
    await width.press('Enter')
    await tryFocus()
    await expect(images.getByText(/These previews share the same device style/)).toBeVisible()
    const firstSlider = first.getByRole('slider', { name: 'Horizontal focus', exact: true })
    await firstSlider.press('Home')
    await expect(horizontal).toHaveValue('0')
    await expect.poll(positions).toEqual(['0% 50%', '0% 50%'])
    await button(images, 'Discard adjustments').press('Enter')
    await expect.poll(positions).toEqual(['50% 50%', '50% 50%'])
    expect((await snapshot(page)).doc).toEqual(original)
    await closeComparison()
    expect(errors).toEqual([])
  })

  test.describe('320 px 裁切試調', () => {
    test.use({ hasTouch: true, viewport: { width: 320, height: 760 } })

    test('點按原圖可試調手機裁切，取消手勢可回到觸碰前的焦點', async ({
      page,
      browserName,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?image-width&mobile-image')
      const frame = page.locator('.sigil-canvas-iframe')
      const photo = frame.contentFrame().locator('img[data-sigil-id="cover-photo"]')
      await expect(photo).toHaveJSProperty('naturalWidth', 1200)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('cover-photo', {
          style: { height: '96px', 'object-fit': 'cover', 'object-position': '50% 50%' },
          responsiveStyles: { mobile: { height: '256px' } },
        })
      })
      await page.touchscreen.tap(...(await imagePoint(frame, photo)))
      const original = (await snapshot(page)).doc
      await button(page, 'Preview').tap()
      await button(page, 'Compare devices').tap()
      const compare = page.getByRole('dialog', { name: 'Compare devices', exact: true })
      const images = page.getByRole('dialog', { name: 'Compare image sources', exact: true })
      await button(compare, 'Compare image sources').tap()
      await button(images, 'Show crop bounds').tap()
      await button(images, 'Try focus adjustments').tap()
      const second = images.getByRole('group', { name: 'Second preview', exact: true })
      const horizontal = second.getByRole('slider', { name: 'Horizontal focus', exact: true })
      const surface = second.locator('[data-crop-pan="x"]')
      await surface.scrollIntoViewIfNeeded()
      await surface.tap({ position: { x: 3, y: (await surface.boundingBox())!.height / 2 } })
      await expect(horizontal).toHaveValue('0')
      const mobile = compare.locator('iframe').last()
      const position = () =>
        mobile.evaluate(
          (el: HTMLIFrameElement) =>
            el.contentWindow!.getComputedStyle(el.contentDocument!.querySelector('img')!)
              .objectPosition,
        )
      await expect.poll(position).toBe('0% 50%')
      const framingPreview = images.getByRole('group', { name: 'Framing preview', exact: true })
      await button(framingPreview, 'Original').tap()
      await expect.poll(position).toBe('50% 50%')
      await expect(surface).toHaveCount(0)
      await shot(page, info, 'compare-focus-original-320')
      await button(framingPreview, 'Adjusted').tap()
      await expect.poll(position).toBe('0% 50%')
      await shot(page, info, 'compare-focus-touch-320')
      if (browserName === 'chromium') {
        const box = (await surface.boundingBox())!
        const session = await page.context().newCDPSession(page)
        const start = {
          x: Math.round(box.x + box.width * 0.25),
          y: Math.round(box.y + box.height / 2),
        }
        const end = { ...start, x: start.x + 40 }
        await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
        try {
          await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [end] })
          await expect.poll(() => horizontal.inputValue()).not.toBe('0')
        } finally {
          await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
          await session.detach()
        }
        await expect(horizontal).toHaveValue('0')
        await expect.poll(position).toBe('0% 50%')
      }
      await button(images, 'Discard adjustments').tap()
      await expect.poll(position).toBe('50% 50%')
      expect((await snapshot(page)).doc).toEqual(original)
      expect(errors).toEqual([])
    })
  })

  test('對照圖片裁切範圍，修改手機焦點後返回同一欄核對', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.setViewportSize({ width: 1360, height: 850 })
    await page.goto('/fixtures/viewport-sdk.html?image-width&mobile-image')
    const frame = page.locator('.sigil-canvas-iframe')
    const image = frame.contentFrame().locator('img[data-sigil-id="cover-photo"]')
    await expect(image).toHaveJSProperty('naturalWidth', 1200)
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('cover-photo', {
        style: { height: '128px', 'object-fit': 'cover' },
        responsiveStyles: { mobile: { height: '256px', 'object-position': '75% 50%' } },
      })
    })
    await page.mouse.click(...(await imagePoint(frame, image)))
    await button(page, 'Preview').press('Enter')
    await button(page, 'Compare devices').press('Enter')
    const compare = page.getByRole('dialog', { name: 'Compare devices', exact: true })
    await compare.getByRole('button', { name: /^Second preview size/ }).press('Enter')
    const width = page.getByRole('spinbutton', { name: 'Width (px)' })
    await width.fill('412')
    await width.press('Enter')
    await button(compare, 'Compare image sources').press('Enter')
    const sources = page.getByRole('dialog', { name: 'Compare image sources', exact: true })
    const first = sources.getByRole('group', { name: 'First preview', exact: true })
    const second = sources.getByRole('group', { name: 'Second preview', exact: true })
    const toggle = button(sources, 'Show crop bounds')
    const outline = second.locator('.sigil-compare-image-crop-stage span')
    await expect(sources.locator('figure')).toHaveCount(0)
    await toggle.press('Enter')
    await expect(first.locator('figcaption')).toHaveText('Full image visible')
    await expect(second.locator('figcaption')).toContainText('50% of the original visible')
    const [desktopCard, mobileCard] = await Promise.all([first.boundingBox(), second.boundingBox()])
    expect(mobileCard!.x).toBeGreaterThan(desktopCard!.x + desktopCard!.width)
    expect(mobileCard!.y).toBeCloseTo(desktopCard!.y)
    await expect(outline).toHaveAttribute('style', /width: 50%/)
    await expect(outline).toHaveAttribute('style', /left: 37\.5%/)
    const bitmap = second.locator('figure canvas')
    const alpha = await bitmap.evaluate(
      (canvas: HTMLCanvasElement) =>
        canvas.getContext('2d')!.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3],
    )
    expect(alpha).toBe(255)
    await shot(page, info, 'compare-crop-bounds')

    await button(second, 'Edit framing · Second preview').press('Enter')
    const framing = page.getByRole('group', { name: 'Image framing', exact: true })
    await expect(framing).toBeFocused()
    expect(await frame.evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth)).toBe(412)
    const focus = framing.getByRole('spinbutton', { name: 'Horizontal focus (%)' })
    await expect(focus).toHaveValue('75')
    await focus.fill('25')
    await focus.press('Enter')
    await expect(image).toHaveCSS('object-position', '25% 50%')
    await button(page, 'Return to device comparison').press('Enter')
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await expect(first.locator('figcaption')).toHaveText('Full image visible')
    await expect(second.locator('figcaption')).toContainText('Starts 12.5% from the left')
    await expect(outline).toHaveAttribute('style', /left: 12\.5%/)
    expect(errors).toEqual([])
  })

  test('比較平板與手機圖源，從原欄寬另選手機圖片後返回核對', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.setViewportSize({ width: 1360, height: 850 })
    await page.goto('/fixtures/viewport-sdk.html?image-width&mobile-image')
    const frame = page.locator('.sigil-canvas-iframe')
    const img = frame.contentFrame().getByRole('img', { name: 'People arranging printed papers' })
    await page.mouse.click(...(await imagePoint(frame, img)))
    const mobile = page.getByRole('group', { name: 'Mobile image', exact: true })
    const tablet = page.getByRole('group', { name: 'Tablet image', exact: true })
    const media = page.getByRole('dialog', { name: 'Media library' })
    await button(tablet, 'Choose tablet image').press('Enter')
    await button(media, 'Mountain illustration').press('Enter')
    const inherited = (await snapshot(page)).doc

    await button(page, 'Preview').press('Enter')
    await button(page, 'Compare devices').press('Enter')
    const compare = page.getByRole('dialog', { name: 'Compare devices', exact: true })
    await compare.getByRole('button', { name: /^First preview size/ }).press('Enter')
    const width = page.getByRole('spinbutton', { name: 'Width (px)' })
    await width.fill('615')
    await width.press('Enter')
    await compare.getByRole('button', { name: /^Second preview size/ }).press('Enter')
    await width.fill('412')
    await width.press('Enter')
    await button(compare, 'Compare image sources').press('Enter')
    const sources = page.getByRole('dialog', { name: 'Compare image sources', exact: true })
    const first = sources.getByRole('row', { name: /^First preview/ })
    const second = sources.getByRole('row', { name: /^Second preview/ })
    await expect(first).toContainText('Tablet · 615 px')
    await expect(first).toContainText('Tablet source')
    await expect(first).toContainText('1200 × 600 px')
    await expect(second).toContainText('Mobile · 412 px')
    await expect(second).toContainText('Inherits tablet source')
    await expect(second).toContainText('1200 × 600 px')
    await shot(page, info, 'compare-inherited-image')
    await button(second, 'Edit Mobile source · Second preview').press('Enter')
    const choose = button(mobile, 'Choose mobile image')
    await expect(choose).toBeFocused()
    expect(await frame.evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth)).toBe(412)
    expect((await snapshot(page)).doc).toEqual(inherited)

    const portrait = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 32
      canvas.height = 48
      const context = canvas.getContext('2d')!
      context.fillStyle = '#5e4177'
      context.fillRect(0, 0, 32, 48)
      return canvas.toDataURL('image/png').split(',')[1]!
    })
    await page.route('**/comparison-portrait.png', (route) =>
      route.fulfill({
        contentType: 'image/png',
        body: Buffer.from(portrait, 'base64'),
      }),
    )
    await choose.press('Enter')
    await media.getByRole('tab', { name: 'Image URL' }).press('Enter')
    const address = media.getByRole('textbox', { name: 'Image URL', exact: true })
    await address.fill('/comparison-portrait.png')
    await address.press('Enter')
    const use = button(media, 'Use image')
    await expect(use).toBeEnabled()
    await use.press('Enter')
    await expect(button(mobile, 'Change mobile image')).toBeFocused()
    await button(page, 'Return to device comparison').press('Enter')
    await expect(sources).toBeVisible()
    await expect(first).toContainText('1200 × 600 px')
    await expect(second).toContainText('32 × 48 px')
    await expect(second.getByText('Inherits tablet source')).toHaveCount(0)
    await expect(
      second.getByRole('cell', { name: /^Mobile source comparison-portrait\.png/ }),
    ).toBeVisible()
    await button(sources, 'Close').press('Enter')
    await expect(button(compare, 'Compare image sources')).toBeFocused()
    expect(errors).toEqual([])
  })

  test.describe('320 px 圖源核對', () => {
    test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

    test('Studio 觸控從圖源比較開啟手機選圖欄位', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const frame = page.locator('.sigil-canvas-iframe')
      const photo = frame.contentFrame().locator('[data-sigil-id="activity-image"]')
      await page.touchscreen.tap(...(await imagePoint(frame, photo)))
      await expect(photo).toHaveAttribute('data-sigil-selected', '1')
      await button(page, '預覽').tap()
      await button(page, '比較裝置').tap()
      const compare = page.getByRole('dialog', { name: '比較裝置', exact: true })
      await button(compare, '比較圖源').tap()
      const sources = page.getByRole('dialog', { name: '比較圖源', exact: true })
      const first = sources.getByRole('row', { name: /^第一欄/ })
      const second = sources.getByRole('row', { name: /^第二欄/ })
      await expect(first).toContainText('預設圖片')
      await expect(second).toContainText('沿用預設圖片')
      await expect(second).toContainText('1200 × 800 px')
      const dimensions = await sources.evaluate((el) => ({
        width: el.clientWidth,
        scroll: el.scrollWidth,
      }))
      expect(dimensions.scroll - dimensions.width).toBeLessThanOrEqual(1)
      await shot(page, info, 'compare-sources-320')
      const crop = button(sources, '顯示裁切範圍')
      await crop.tap()
      const cropMobile = sources.getByRole('group', { name: '第二欄', exact: true })
      await expect(cropMobile.locator('figure canvas')).toBeVisible()
      const cropDesktop = sources.getByRole('group', { name: '第一欄', exact: true })
      const [desktopCard, mobileCard] = await Promise.all([
        cropDesktop.boundingBox(),
        cropMobile.boundingBox(),
      ])
      expect(mobileCard!.y).toBeGreaterThan(desktopCard!.y + desktopCard!.height)
      expect(await sources.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      await shot(page, info, 'compare-crop-320')
      await button(sources, '試調焦點').tap()
      const slider = cropDesktop.getByRole('slider', { name: '水平焦點' })
      await expect(slider).toBeFocused()
      const previousFocus = await slider.inputValue()
      await slider.tap({ position: { x: 16, y: 22 } })
      await expect(slider).not.toHaveValue(previousFocus)
      await expect(button(sources, '套用焦點')).toBeEnabled()
      expect(await sources.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      await shot(page, info, 'compare-focus-trial-320')
      await button(sources, '捨棄試調').tap()
      await button(cropMobile, '編輯構圖 · 第二欄').tap()
      await expect(page.getByRole('group', { name: '圖片構圖', exact: true })).toBeFocused()
      await button(page, '返回裝置比較').tap()
      await expect(crop).toHaveAttribute('aria-pressed', 'true')
      await button(cropMobile, '編輯手機圖源 · 第二欄').tap()
      const mobile = page.locator('.sigil-inspector').getByRole('group', { name: '手機版圖片' })
      await expect(button(mobile, '選擇手機圖片')).toBeFocused()
      await expect(sources).toHaveCount(0)
      expect(errors).toEqual([])
    })
  })
})

test('SDK 用鍵盤新增、改選、移除手機版圖，一次復原並保留桌面圖和圖片連結', async ({
  page,
}, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const response = await page.goto('/fixtures/viewport-sdk.html?image-width&mobile-image')
  expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
  const frame = page.locator('.sigil-canvas-iframe')
  const img = frame.contentFrame().getByRole('img', { name: 'People arranging printed papers' })
  await page.mouse.click(...(await imagePoint(frame, img)))
  await expect(img).toHaveAttribute('data-sigil-selected', '1')
  const layout = () =>
    img.evaluate((el) => {
      const { x, y, width, height } = el.getBoundingClientRect()
      return { x, y, width, height }
    })
  const originalLayout = await layout()
  const before = await snapshot(page)
  const desktop = await paintedImage(frame, 'cover-photo')
  expect(desktop).toMatchObject({ width: 1200, height: 800, media: null })
  const group = page.getByRole('group', { name: 'Mobile image', exact: true })
  const choose = button(group, 'Choose mobile image')
  const change = button(group, 'Change mobile image')
  const reset = button(group, 'Use default image')
  await expect(page.getByRole('textbox', { name: 'Image', exact: true })).toBeVisible()
  await choose.press('Enter')
  const media = page.getByRole('dialog', { name: 'Media library' })
  await expect(button(media, 'Close')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(choose).toBeFocused()
  expect(await snapshot(page)).toEqual(before)

  await choose.press('Enter')
  await button(media, 'Mountain illustration').press('Enter')
  await expect(media).toHaveCount(0)
  await expect(change).toBeFocused()
  await expect(page.getByRole('textbox', { name: 'Default image', exact: true })).toBeVisible()
  const added = await snapshot(page)
  expect(added.selected).toBe('cover-photo')
  expect(added.undo).toBe(true)
  const mobile = {
    url: expect.stringContaining('placeholder'),
    width: 1200,
    height: 600,
    alt: desktop!.alt,
    fallback: desktop!.fallback,
  }
  const unchanged = {
    url: desktop!.url,
    width: desktop!.width,
    height: desktop!.height,
    alt: desktop!.alt,
    fallback: desktop!.fallback,
  }
  await expect.poll(() => paintedImage(frame, 'cover-photo')).toMatchObject(unchanged)
  expect(await layout()).toEqual(originalLayout)
  await expect(img.locator('xpath=ancestor::a')).toHaveAttribute('href', '/registration')
  await page.keyboard.press('ControlOrMeta+z')
  expect((await snapshot(page)).doc).toEqual(before.doc)
  await expect(choose).toBeVisible()
  await page.keyboard.press('ControlOrMeta+Shift+z')
  expect((await snapshot(page)).doc).toEqual(added.doc)

  await button(page, 'Preview').press('Enter')
  await button(page, 'Compare devices').press('Enter')
  const compare = page.getByRole('dialog', { name: 'Compare devices' })
  const pair = () =>
    Promise.all(
      [compare.locator('iframe').first(), compare.locator('iframe').last()].map((f) =>
        paintedImage(f, 'cover-photo'),
      ),
    )
  await expect.poll(pair).toMatchObject([
    { ...unchanged, viewport: 1024, sourceBoxes: 0 },
    { ...mobile, viewport: 375, sourceBoxes: 0 },
  ])
  const panes = await pair()
  await expect(
    compare.getByText('The selected component is not visible at this size.', { exact: true }),
  ).toHaveCount(0)
  await shot(page, info, 'compare')
  await button(compare, 'Close').press('Enter')
  await button(page, 'Back to editing').press('Enter')
  await button(page, 'Mobile').press('Enter')
  await expect.poll(() => paintedImage(frame, 'cover-photo')).toMatchObject(mobile)

  const tool = button(
    page.getByRole('toolbar', { name: 'Component actions' }),
    'Change mobile image',
  )
  await tool.press('Enter')
  await expect(button(media, 'Mountain illustration')).toHaveAttribute('aria-current', 'true')
  await page.keyboard.press('Escape')
  await expect(tool).toBeFocused()
  expect((await snapshot(page)).doc).toEqual(added.doc)
  await page.mouse.dblclick(...(await imagePoint(frame, img)))
  await expect(button(media, 'Mountain illustration')).toHaveAttribute('aria-current', 'true')
  await media.getByRole('tab', { name: 'Page images' }).press('Enter')
  await expect(media.locator('button[aria-current="true"]')).toHaveAccessibleName(/placeholder/)
  await media.getByRole('tab', { name: 'Image URL' }).press('Enter')
  const address = media.getByRole('textbox', { name: 'Image URL', exact: true })
  const stamp = 'https://placehold.co/200x120?text=Stamp'
  await address.fill(stamp)
  await address.press('Enter')
  const use = media.getByRole('button', { name: 'Use image', exact: true })
  await expect(use).toBeEnabled()
  await use.press('Enter')
  await expect
    .poll(() => paintedImage(frame, 'cover-photo'))
    .toMatchObject({ ...mobile, url: stamp, width: 200, height: 120 })
  const changed = await snapshot(page)
  await reset.press('Enter')
  await expect(choose).toBeFocused()
  await expect(page.getByRole('textbox', { name: 'Image', exact: true })).toBeVisible()
  expect((await snapshot(page)).doc).toEqual(before.doc)
  await expect
    .poll(() => paintedImage(frame, 'cover-photo'))
    .toMatchObject({ ...unchanged, media: null })
  await page.keyboard.press('ControlOrMeta+z')
  expect((await snapshot(page)).doc).toEqual(changed.doc)
  await page.keyboard.press('ControlOrMeta+z')
  expect((await snapshot(page)).doc).toEqual(added.doc)
  await page.keyboard.press('ControlOrMeta+z')
  expect((await snapshot(page)).doc).toEqual(before.doc)
  expect(errors).toEqual([])
  await info.attach('authoring', {
    body: JSON.stringify({
      panes,
      originalLayout,
      changedPhoto: stamp,
      selected: changed.selected,
    }),
    contentType: 'application/json',
  })
})

const uploaded = {
  name: '手機用印刷色票.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGO4oxEKQQxwFgBUGggXKr8ekwAAAABJRU5ErkJggg==',
    'base64',
  ),
}

test.describe('320px 觸控 Studio', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })
  test('從素材庫上傳手機用圖，儲存重開及離線下載都在 480px 換圖', async ({
    page,
    browser,
  }, info) => {
    const errors = await prepareDemo(page)
    const response = await page.goto('/activity/')
    expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
    const frame = page.locator('.sigil-canvas-iframe')
    const img = frame.contentFrame().locator('img[data-sigil-id="activity-image"]')
    await expect(img).toHaveJSProperty('naturalWidth', 1200)
    const fallback = await img.getAttribute('src')
    const alt = await img.getAttribute('alt')
    await page.touchscreen.tap(...(await imagePoint(frame, img)))
    await expect(img).toHaveAttribute('data-sigil-selected', '1')
    await button(page, '圖層／設定').tap()
    const settings = page.locator('[data-compact-panel="settings"]')
    await button(settings, '元件設定').tap()
    const group = settings.getByRole('group', { name: '手機版圖片', exact: true })
    const choose = button(group, '選擇手機圖片')
    await choose.tap()
    const media = page.getByRole('dialog', { name: '媒體庫' })
    const picker = page.waitForEvent('filechooser')
    await button(media, '加入裝置照片').tap()
    await (await picker).setFiles(uploaded)
    await expect(media).toHaveCount(0)
    await expect(img).toHaveJSProperty('naturalWidth', 3)
    await expect(img).toHaveAttribute('src', fallback!)
    await expect(img).toHaveAttribute('alt', alt!)
    const touch = await group.getByRole('button').evaluateAll((buttons) =>
      buttons.map((el) => {
        const box = el.getBoundingClientRect()
        return { label: el.textContent, width: box.width, height: box.height }
      }),
    )
    expect(touch.length).toBeGreaterThanOrEqual(2)
    for (const control of touch)
      expect(Math.min(control.width, control.height)).toBeGreaterThanOrEqual(44)
    expect(await settings.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    await group.scrollIntoViewIfNeeded()
    await shot(page, info, 'settings-320')
    await button(settings, '關閉面板').tap()
    await button(page, '更多工具').tap()
    await button(page, '存檔').tap()
    await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
      '活動頁已儲存到此瀏覽器。',
    )
    const saved = await page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1')!)
    expect(saved).not.toContain('data:image/')
    const envelope = JSON.parse(saved)
    expect(envelope.format).toBe('workshop-photos-v2')
    expect(envelope.photoRefs).toHaveLength(1)
    await page.reload()
    await expect(img).toHaveJSProperty('naturalWidth', 3)
    await expect(img).toHaveAttribute('alt', alt!)
    await expect(img).toHaveAttribute('src', fallback!)
    const restored = await paintedImage(frame, 'activity-image')
    expect(restored?.url).toMatch(/^data:image\/png;base64,/)
    await button(page, '更多工具').tap()
    await button(page, '匯出').tap()
    const download = page.waitForEvent('download')
    await button(page.getByRole('dialog', { name: '匯出 HTML' }), '下載 .html').tap()
    const file = info.outputPath('workshop.html')
    await (await download).saveAs(file)
    const reader = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 480, height: 800 },
    })
    const network: string[] = []
    try {
      await reader.route(/^https?:/, (route) => {
        network.push(route.request().url())
        return route.abort()
      })
      const exported = await reader.newPage()
      await exported.goto(pathToFileURL(file).href)
      await expect(exported.locator('meta[name=viewport]')).toHaveAttribute(
        'content',
        /width=device-width/,
      )
      const image = exported.getByRole('img', { name: alt!, exact: true })
      await expect(image).toHaveJSProperty('naturalWidth', 3)
      const pixel = await image.evaluate((img: HTMLImageElement) => {
        const ctx = document.createElement('canvas').getContext('2d')!
        ctx.drawImage(img, 0, 0)
        return Array.from(ctx.getImageData(0, 0, 1, 1).data)
      })
      expect(pixel).toEqual([220, 40, 85, 255])
      await exported.setViewportSize({ width: 481, height: 800 })
      await expect(image).toHaveJSProperty('naturalWidth', 1200)
      await expect(image).toHaveJSProperty('naturalHeight', 800)
      expect(await image.evaluate((el: HTMLImageElement) => el.currentSrc.split(',')[0])).toBe(
        'data:image/webp;base64',
      )
      expect(network).toEqual([])
      await info.attach('local-draft', {
        body: JSON.stringify({
          touch,
          format: envelope.format,
          photoRefs: envelope.photoRefs.length,
          restored: [restored?.width, restored?.height],
          at480: { width: 3, height: 2, pixel },
          at481: { width: 1200, height: 800 },
          network,
        }),
        contentType: 'application/json',
      })
    } finally {
      await reader.close()
    }
    const incompatible = JSON.stringify({ ...envelope, format: 'workshop-photos-v1' })
    await page.evaluate(
      (draft) => localStorage.setItem('sigil-demo-activity-v1', draft),
      incompatible,
    )
    await page.reload()
    await expect(page.locator('#page-status')).toContainText('已保留原資料')
    expect(await page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))).toBe(
      incompatible,
    )
    expect(errors).toEqual([])
  })
})
