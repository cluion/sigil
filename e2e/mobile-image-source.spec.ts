import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { findNode, responsiveImageSourceMedia } from '@cluion/sigil-core'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { prepareDemo } from './demo-fixture'
import { imagesForReview } from './page-image-alt'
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

    test('跨搜尋與圖片來源整理候選清單，比較後可回到原本結果', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage&media-sorting')
      const cover = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-sigil-id="cover-photo"]')
      await expect(cover).toHaveJSProperty('naturalWidth', 1200)
      const originalUrl = (await cover.getAttribute('src'))!
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('cover-photo'),
      )
      const replace = button(
        page.getByRole('toolbar', { name: 'Component actions' }),
        'Replace image',
      )
      await use(replace)
      const media = page.getByRole('dialog', { name: 'Media library', exact: true })
      const search = media.getByRole('searchbox')
      const back = button(media, 'Back to results')
      const add = button(media, 'Add to shortlist')
      async function shortlistImage() {
        await expect(add).toBeEnabled()
        await use(add)
        await expect(button(media, 'Remove from shortlist')).toBeVisible()
      }
      const candidate = media.locator('[data-media-preview-photo="candidate"]')
      const reference = media.locator('[data-media-preview-photo="current"]')
      const tray = media.getByRole('region', { name: 'Image shortlist' })
      const before = await snapshot(page)
      await search.fill('Mountain illustration')
      const shortlistMountain = button(media, 'Shortlist Mountain illustration')
      if (!touch) {
        await search.press('ArrowDown')
        await expect(button(media, 'Mountain illustration')).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(button(media, 'View full image Mountain illustration')).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(shortlistMountain).toBeFocused()
      }
      await use(shortlistMountain)
      await expect(shortlistMountain).toHaveAttribute('aria-pressed', 'true')
      if (touch) await expect(shortlistMountain).toBeInViewport({ ratio: 1 })
      else await expect(shortlistMountain).toBeFocused()
      await expect(search).toBeVisible()

      await search.fill('Catalog photo 2')
      await use(button(media, 'View full image Catalog photo 2'))
      await shortlistImage()
      await use(button(media, 'Set as comparison reference'))
      await use(back)
      await use(media.getByRole('tab', { name: 'Page images', exact: true }))
      await search.fill('People arranging printed papers')
      const shortlistWorkshop = button(media, 'Shortlist Workshop cover')
      await use(shortlistWorkshop)
      await expect(shortlistWorkshop).toHaveAttribute('aria-pressed', 'true')
      await use(shortlistWorkshop)
      await expect(shortlistWorkshop).toHaveAttribute('aria-pressed', 'false')
      await use(shortlistWorkshop)
      const compare = button(tray, 'Compare shortlisted images (3)')
      await expect(tray.getByRole('listitem')).toHaveCount(3)
      await use(compare)
      const strip = media.getByRole('group', { name: 'Shortlisted images' })
      const baseline = media.getByRole('combobox', { name: 'Comparison reference' })
      const zoom = media.getByRole('combobox', { name: 'Preview zoom' })
      const mountain = button(strip, 'Mountain illustration')
      const catalog = button(strip, 'Catalog photo 2')
      const workshop = button(strip, 'Workshop cover')
      await expect(reference.locator('figcaption')).toContainText('Mountain illustration')
      await expect(candidate.locator('img')).toHaveAttribute('src', /#proof-2$/)
      await expect(catalog).toHaveAttribute('aria-current', 'true')
      await expect(reference.locator('img')).toHaveJSProperty('naturalWidth', 1200)
      await use(workshop)
      await expect(candidate.locator('img')).toHaveAttribute('src', originalUrl)
      await expect(candidate.locator('img')).toHaveJSProperty('naturalWidth', 1200)
      if (!touch) {
        await workshop.press('ArrowLeft')
        await expect(catalog).toBeFocused()
        await expect(catalog).toHaveAttribute('aria-current', 'true')
        await use(workshop)
      }
      await expect(zoom).toBeVisible()
      await zoom.selectOption('1.5')
      await baseline.selectOption({ label: 'Workshop cover' })
      await expect(reference.locator('img')).toHaveAttribute('src', originalUrl)
      await expect(mountain).toHaveAttribute('aria-current', 'true')
      await expect(zoom).toHaveValue('1.5')
      await expect(button(media, 'Sync panning')).toHaveAttribute('aria-pressed', 'true')
      await use(catalog)
      await expect(candidate.locator('img')).toHaveAttribute('src', /#proof-2$/)
      await baseline.selectOption('')
      await expect(reference).toBeHidden()
      await expect(catalog).toHaveAttribute('aria-current', 'true')
      await baseline.selectOption({ label: 'Workshop cover' })
      await expect(reference.locator('img')).toHaveAttribute('src', originalUrl)
      await zoom.selectOption('fit')
      await expect(button(media, 'Use image')).toBeEnabled()
      if (touch) await expect(button(media, 'Use image')).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('shortlist-comparison.png'),
          animations: 'disabled',
        })
      }
      expect(await snapshot(page)).toEqual(before)
      await use(back)
      await expect(compare).toBeFocused()
      await expect(shortlistWorkshop).toHaveAttribute('aria-pressed', 'true')
      await expect(search).toHaveValue('People arranging printed papers')
      await expect(media.locator('.sigil-media-reference-summary')).toContainText('Catalog photo 2')
      await use(compare)
      await expect(reference.locator('img')).toHaveAttribute('src', originalUrl)
      await expect(catalog).toHaveAttribute('aria-current', 'true')
      await use(back)

      await use(tray.getByRole('button', { name: /Remove .*Workshop cover.* from shortlist/ }))
      await expect(tray.getByRole('listitem')).toHaveCount(2)
      await expect(shortlistWorkshop).toHaveAttribute('aria-pressed', 'false')
      await use(button(tray, 'Compare shortlisted images (2)'))
      await expect(reference.locator('figcaption')).toContainText('Mountain illustration')
      await expect(candidate.locator('img')).toHaveAttribute('src', /#proof-2$/)
      const apply = button(media, 'Use image')
      await expect(apply).toBeEnabled()
      await use(apply)
      await expect(media).toBeHidden()
      await expect(cover).toHaveAttribute('src', /#proof-2$/)
      await use(replace)
      await expect(tray).toBeHidden()
      expect(errors).toEqual([])
    })

    if (touch) {
      test('320 px 從縮圖標記候選，清單滿時移出一張即可繼續挑選', async ({ page }, info) => {
        await page.setViewportSize({ width: 320, height: 720 })
        const errors = await prepareDemo(page)
        await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage&media-keyboard')
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('cover-photo'),
        )
        await button(
          page.getByRole('toolbar', { name: 'Component actions' }),
          'Replace image',
        ).tap()
        const media = page.getByRole('dialog', { name: 'Media library', exact: true })
        const search = media.getByRole('searchbox')
        const tray = media.getByRole('region', { name: 'Image shortlist' })
        const before = await snapshot(page)
        const shortlist = (number: number) =>
          button(media, 'Shortlist Catalog photo ' + String(number).padStart(2, '0'))
        await search.fill('Catalog photo')
        await shortlist(1).tap()
        await expect(shortlist(1)).toBeInViewport({ ratio: 1 })
        for (let number = 2; number <= 8; number++) await shortlist(number).tap()
        const compare = button(tray, 'Compare shortlisted images (8)')
        await expect(compare).toBeVisible()
        await expect(tray.getByRole('listitem')).toHaveCount(8)
        await expect(shortlist(9)).toBeDisabled()
        await expect(shortlist(9)).toHaveAccessibleDescription('Shortlist is full')
        await expect(shortlist(1)).toBeEnabled()
        await search.fill('Catalog photo 01')
        await expect(shortlist(1)).toHaveAttribute('aria-pressed', 'true')
        if (info.project.name === 'chromium') {
          await shortlist(1).scrollIntoViewIfNeeded()
          await page.screenshot({
            path: info.outputPath('shortlist-from-results-320.png'),
            animations: 'disabled',
          })
        }
        await shortlist(1).tap()
        await search.fill('Catalog photo 09')
        await expect(shortlist(9)).toBeEnabled()
        await shortlist(9).tap()
        await expect(shortlist(9)).toHaveAttribute('aria-pressed', 'true')
        await expect(tray.getByRole('listitem')).toHaveCount(8)
        await compare.tap()
        await expect(media.locator('[data-media-preview-photo="current"] img')).toHaveAttribute(
          'src',
          /#catalog-02$/,
        )
        await button(media, 'Back to results').tap()
        await expect(compare).toBeFocused()
        await expect(search).toHaveValue('Catalog photo 09')
        expect(await snapshot(page)).toEqual(before)
        expect(errors).toEqual([])
      })
    }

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
      const palette = button(media, 'Image palette')
      await expect(palette).toBeVisible()
      const visibleCandidate = (await candidate.locator('img').boundingBox())!
      await use(button(media, 'Show reference'))
      await expect(candidate).toBeHidden()
      await expect(button(media, 'Use image')).toBeHidden()
      await expect(palette).toBeHidden()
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
    await expect(grid.locator('button[tabindex="0"]')).toHaveCount(3)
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
    await page.keyboard.press('Tab')
    const shortlist = button(grid, 'Shortlist ' + photoName(selected))
    await expect(shortlist).toBeFocused()
    if (width === 390 && info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('media-grid-keyboard-focus.png'),
        animations: 'disabled',
      })
    await page.keyboard.press('Tab')
    await expect(button(media, 'Close')).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(shortlist).toBeFocused()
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

test('keeps image preview available when its pixels cannot be sampled', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.route('https://placehold.co/sigil-replacement-candidate.svg', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="32"><path fill="#176b65" d="M0 0h48v32H0z"/></svg>',
    }),
  )
  await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage&remote-replacement')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.select('cover-photo')
  })
  await button(page.getByRole('toolbar', { name: 'Component actions' }), 'Replace image').press(
    'Enter',
  )
  const media = page.getByRole('dialog', { name: 'Media library', exact: true })
  await button(media, 'View full image Mountain illustration').press('Enter')
  const showColors = button(media, 'Image palette')
  await expect(showColors).toBeEnabled()
  await showColors.press('Enter')
  const colors = media.getByRole('region', { name: 'Sampled colors', exact: true })
  await expect(colors.getByRole('status')).toContainText('Could not read colors from this image.')
  await expect(colors.getByRole('button')).toHaveCount(0)
  await expect(button(media, 'Use image')).toBeEnabled()
  await showColors.press('Escape')
  await expect(colors).toBeHidden()
  await expect(showColors).toBeFocused()
  await expect(media).toBeVisible()
  await button(media, 'Back to results').press('Enter')
  await button(media, 'Close').press('Enter')
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px asset library' : 'Desktop asset library', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 760 : 900 },
      hasTouch: touch,
    })

    test('copies and pins image colors for reuse in the canvas color picker', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.addInitScript((failCopy) => {
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: async (text: string) => {
              if (failCopy) throw new Error('Clipboard unavailable')
              sessionStorage.setItem('sampled-color', text)
            },
          },
        })
      }, touch)
      await page.route('**/placeholder.svg*', (route) =>
        route.fulfill({
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="32"><path fill="#176b65" d="M0 0h24v32H0z"/><path fill="#e38541" d="M24 0h16v32H24z"/><path fill="#493574" d="M40 0h8v32H40z"/></svg>',
        }),
      )
      await page.route('**/workshop-printmaking.webp*', (route) =>
        route.fulfill({
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="32"><path fill="#35456d" d="M0 0h48v32H0z"/></svg>',
        }),
      )
      await page.goto(
        `/fixtures/viewport-sdk.html?image-width&asset-usage&theme=${touch ? 'dark' : 'light'}`,
      )
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.select('cover-photo')
      })
      const before = await snapshot(page)
      const tools = page.getByRole('toolbar', { name: 'Component actions' })
      const media = page.getByRole('dialog', { name: 'Media library', exact: true })
      await use(button(tools, 'Replace image'))
      await use(button(media, 'View full image Mountain illustration'))
      const showColors = button(media, 'Image palette')
      const colors = media.getByRole('region', { name: 'Sampled colors', exact: true })
      await expect(showColors).toBeEnabled()
      await use(showColors)
      await expect(button(colors, 'Copy #176b65')).toBeVisible()
      await expect(button(colors, 'Copy #e38541')).toBeVisible()
      await expect(button(colors, 'Copy #493574')).toBeVisible()
      await use(button(colors, 'Copy #e38541'))
      if (touch) {
        const manual = colors.getByRole('textbox', { name: 'Color code' })
        await expect(manual).toBeFocused()
        await expect(manual).toHaveValue('#e38541')
        expect(
          await manual.evaluate(
            (el: HTMLInputElement) => (el.selectionEnd ?? 0) - (el.selectionStart ?? 0),
          ),
        ).toBe(7)
      } else {
        await expect(colors.getByRole('status')).toHaveText('Copied #e38541.')
        expect(await page.evaluate(() => sessionStorage.getItem('sampled-color'))).toBe('#e38541')
      }
      await use(button(colors, 'Pin #176b65'))
      await expect(button(colors, 'Pinned #176b65')).toBeDisabled()
      await expect(colors.getByRole('status')).toHaveText(
        'Pinned #176b65 to the workspace palette.',
      )
      if (touch && info.project.name === 'chromium')
        await media
          .locator('.sigil-media-panel')
          .screenshot({ path: info.outputPath('image-palette-320.png') })
      await use(button(media, 'Next image'))
      await expect(button(colors, 'Copy #35456d')).toBeVisible()
      await expect(button(colors, 'Copy #176b65')).toHaveCount(0)
      await use(button(media, 'Back to results'))
      await use(button(media, 'Close'))
      expect(await snapshot(page)).toEqual(before)

      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.select('gallery')
      })
      await use(button(page, 'Search commands'))
      const commands = page.getByRole('dialog', { name: 'Command palette' })
      await commands.getByRole('combobox').fill('Adjust background color')
      await use(commands.getByRole('option', { name: 'Adjust background color', exact: true }))
      const background = page.getByRole('group', { name: 'Adjust background color', exact: true })
      await use(button(background, 'Page colors'))
      const pins = background.getByRole('group', { name: 'Pinned colors', exact: true })
      await use(button(pins, '#176b65'))
      const gallery = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="gallery"]')
      await expect(gallery).toHaveCSS('background-color', 'rgb(23, 107, 101)')
      await use(button(background, 'Apply background color'))
      await expect(gallery).toHaveCSS('background-color', 'rgb(23, 107, 101)')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect((await snapshot(page)).doc).toEqual(before.doc)
      expect(errors).toEqual([])
    })

    test('picks an exact image color with touch or keyboard and follows zoom and pan', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.route('**/placeholder.svg*', (route) =>
        route.fulfill({
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="480"><path fill="#17344d" d="M16 0h224v480H16z"/><path fill="#f69e34" d="M108 238h5v5h-5z"/><path fill="#e45bbe" d="M120 294h5v5h-5z"/></svg>',
        }),
      )
      await page.goto(
        `/fixtures/viewport-sdk.html?image-width&asset-usage&theme=${touch ? 'dark' : 'light'}`,
      )
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('cover-photo'),
      )
      const before = await snapshot(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const activateAt = (x: number, y: number) =>
        touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y)
      const tools = page.getByRole('toolbar', { name: 'Component actions' })
      const media = page.getByRole('dialog', { name: 'Media library', exact: true })
      await use(button(tools, 'Replace image'))
      await use(button(media, 'View full image Mountain illustration'))
      const showPalette = button(media, 'Image palette')
      await expect(showPalette).toBeEnabled()
      await use(showPalette)
      const palette = media.getByRole('region', { name: 'Sampled colors', exact: true })
      await expect(button(palette, 'Copy #17344d')).toBeVisible()
      await expect(button(palette, 'Copy #f69e34')).toHaveCount(0)
      const status = palette.getByRole('status')
      const start = button(palette, 'Pick from image')
      const point = button(media, 'Image color point')
      const stage = media.locator('[data-media-preview-photo=candidate] .sigil-media-preview-stage')
      await use(start)
      await expect(point).toBeFocused()
      const fit = (await point.boundingBox())!
      const viewport = (await stage.boundingBox())!
      await activateAt(viewport.x + 8, fit.y + fit.height / 2)
      await expect(point).toBeVisible()
      if (touch) {
        if (info.project.name === 'chromium')
          await page.screenshot({ path: info.outputPath('image-point-picker-320.png') })
        await activateAt(fit.x + (110.5 / 240) * fit.width, fit.y + (240.5 / 480) * fit.height)
      } else {
        await point.press('Escape')
        await expect(start).toBeFocused()
        await expect(point).toBeHidden()
        await use(start)
        await point.press('Shift+ArrowLeft')
        await point.press('Enter')
      }
      await expect(status).toHaveText('Picked #f69e34.')
      await expect(button(palette, 'Copy #f69e34')).toBeFocused()
      await use(button(palette, 'Pin #f69e34'))
      await expect(button(palette, 'Pinned #f69e34')).toBeDisabled()
      await use(start)
      const transparent = (await point.boundingBox())!
      await activateAt(transparent.x + 4, transparent.y + transparent.height / 2)
      await expect(status).toHaveText('This point is too transparent to sample.')
      await expect(start).toBeFocused()

      await media.getByRole('combobox', { name: 'Preview zoom' }).selectOption('2')
      await expect(stage).toHaveAttribute('data-media-zoomed', '')
      await stage.evaluate((el) => el.scrollBy(0, 100))
      await use(start)
      const zoomed = (await point.boundingBox())!
      expect(zoomed.height).toBeCloseTo(960, 0)
      await activateAt(zoomed.x + 245, zoomed.y + 593)
      await expect(status).toHaveText('Picked #e45bbe.')
      await expect(button(palette, 'Copy #e45bbe')).toBeFocused()

      await use(start)
      await use(button(media, 'Next image'))
      await expect(point).toBeHidden()
      await expect(button(palette, 'Copy #e45bbe')).toHaveCount(0)
      await expect(start).toBeVisible()
      await use(start)
      await use(point)
      await expect(status).toHaveText(/^Picked #[\da-f]{6}\.$/)
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('picked-photo-color-320.png') })
      }
      await use(button(media, 'Back to results'))
      await use(button(media, 'Close'))
      expect(await snapshot(page)).toEqual(before)
      expect(errors).toEqual([])
    })

    test('pins library images across reopening and combines pins with search and usage', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage&asset-pins')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const media = page.getByRole('dialog', { name: 'Media library', exact: true })
      const tools = page.getByRole('toolbar', { name: 'Component actions', exact: true })
      const open = async () => {
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('cover-photo'),
        )
        await use(button(tools, 'Replace image'))
      }
      const search = media.getByRole('searchbox', { name: 'Search names or locations' })
      const usage = media.getByRole('combobox', { name: 'Page usage', exact: true })
      const cards = media.locator('.sigil-media-card')
      const full = button(media, 'View full image Mountain illustration')
      const pin = button(media, 'Pin image')
      const pinned = button(media, 'Pinned (1)')
      await open()
      const before = await snapshot(page)
      await search.fill('Mountain')
      await usage.selectOption('unused')
      await use(full)
      await expect(pin).toHaveAttribute('aria-pressed', 'false')
      await use(pin)
      await expect(pin).toHaveAttribute('aria-pressed', 'true')
      await use(button(media, 'Back to results'))
      await use(pinned)
      await expect(pinned).toHaveAttribute('aria-pressed', 'true')
      await expect(search).toHaveValue('Mountain')
      await expect(usage).toHaveValue('unused')
      await expect(cards).toHaveCount(1)
      await expect(cards).toHaveAccessibleName('Mountain illustration')
      if (touch) expect((await pinned.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await shot(page, info, touch ? 'pinned-assets-320' : 'pinned-assets-desktop')
      await usage.selectOption('used')
      await expect(cards).toHaveCount(0)
      await expect(media.getByText('No images match these filters.')).toBeVisible()
      await usage.selectOption('unused')
      expect(await snapshot(page)).toEqual(before)

      await use(button(media, 'Close'))
      await page.reload()
      await open()
      await expect(cards).toHaveCount(2)
      await use(pinned)
      await expect(cards).toHaveCount(1)
      await use(full)
      await expect(pin).toHaveAttribute('aria-pressed', 'true')
      const afterReload = await snapshot(page)
      await use(pin)
      await use(button(media, 'Back to results'))
      await expect(cards).toHaveCount(0)
      await expect(button(media, 'Pinned (0)')).toBeFocused()
      await use(button(media, 'Clear filters'))
      await expect(cards).toHaveCount(2)
      await expect(button(media, 'Pinned (0)')).toBeHidden()
      expect(await snapshot(page)).toEqual(afterReload)
      expect(errors).toEqual([])
    })

    test('reuses recently chosen library images after reopening and reload', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(
        '/fixtures/viewport-sdk.html?image-width&asset-usage&media-sorting&asset-recents',
      )
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const media = page.getByRole('dialog', { name: 'Media library', exact: true })
      const tools = page.getByRole('toolbar', { name: 'Component actions', exact: true })
      const open = async () => {
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('cover-photo'),
        )
        await use(button(tools, 'Replace image'))
        await expect(button(media, 'View full image Catalog photo 10')).toBeVisible()
      }
      const recent = button(media, 'Recent picks (2)')
      const cards = media.locator('.sigil-media-card')
      const names = cards.locator('.sigil-media-name')
      const search = media.getByRole('searchbox')
      const usage = media.getByRole('combobox', { name: 'Page usage', exact: true })
      await open()
      await use(button(media, 'View full image Catalog photo 10'))
      await expect(media.locator('[data-media-preview-photo="candidate"] img')).toHaveJSProperty(
        'complete',
        true,
      )
      await use(button(media, 'Back to results'))
      await expect(media.getByRole('button', { name: /^Recent picks/ })).toBeHidden()

      await use(button(media, 'Mountain illustration'))
      await expect(media).toBeHidden()
      await open()
      await expect(button(media, 'Recent picks (1)')).toBeVisible()
      await use(button(media, 'Printmaking photo'))
      await expect(media).toBeHidden()
      await open()
      await use(recent)
      await expect(recent).toHaveAttribute('aria-pressed', 'true')
      await expect(names).toHaveText(['Printmaking photo', 'Mountain illustration'])
      if (touch) expect((await recent.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(touch ? 'recent-assets-320.png' : 'recent-assets-desktop.png'),
          animations: 'disabled',
        })
      }
      await search.fill('Mountain')
      await expect(names).toHaveText(['Mountain illustration'])
      await usage.selectOption('used')
      await expect(cards).toHaveCount(0)
      await expect(media.getByText('No images match these filters.')).toBeVisible()
      await use(button(media, 'Clear filters'))
      await expect(search).toHaveValue('Mountain')
      await expect(recent).toHaveAttribute('aria-pressed', 'false')
      await use(button(media, 'Close'))

      await page.reload()
      await open()
      await use(recent)
      await expect(names).toHaveText(['Printmaking photo', 'Mountain illustration'])
      await use(media.getByRole('tab', { name: 'Page images', exact: true }))
      await expect(recent).toBeHidden()
      await use(media.getByRole('tab', { name: 'Asset library', exact: true }))
      await expect(recent).toHaveAttribute('aria-pressed', 'true')
      await expect(names).toHaveText(['Printmaking photo', 'Mountain illustration'])
      expect(errors).toEqual([])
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

    test('sorts and compares original image file sizes before applying a replacement', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(
        `/fixtures/viewport-sdk.html?image-width&asset-usage&media-sorting&media-file-size&theme=${touch ? 'dark' : 'light'}`,
      )
      const cover = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-sigil-id="cover-photo"]')
      await expect(cover).toHaveJSProperty('naturalWidth', 1200)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.select('cover-photo')
      })
      const before = await snapshot(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(button(page.getByRole('toolbar', { name: 'Component actions' }), 'Replace image'))
      const dialog = page.getByRole('dialog', { name: 'Media library', exact: true })
      const sort = dialog.getByRole('combobox', { name: 'Sort by', exact: true })
      const names = dialog.locator('.sigil-media-name')
      await sort.selectOption({ label: 'Largest file first' })
      await expect(names).toHaveText([
        'Catalog photo 10',
        'Printmaking photo',
        'Catalog photo 2',
        'Mountain illustration',
        'Catalog photo archive',
      ])
      await expect(button(dialog, 'View full image Catalog photo 10')).toHaveAccessibleDescription(
        /1\.5 MiB/,
      )
      await use(dialog.getByRole('tab', { name: 'Page images', exact: true }))
      await expect(
        dialog.locator('.sigil-media-metadata').filter({ hasText: '768 KiB' }),
      ).toBeVisible()
      await use(dialog.getByRole('tab', { name: 'Asset library', exact: true }))
      await expect(sort).toHaveValue('largest')
      await sort.selectOption({ label: 'Smallest file first' })
      await dialog.getByRole('searchbox').fill('Catalog photo')
      await expect(names).toHaveText([
        'Catalog photo 2',
        'Catalog photo 10',
        'Catalog photo archive',
      ])
      await use(button(dialog, 'View full image Catalog photo 2'))
      await expect(dialog.locator('.sigil-media-preview-info')).toContainText('40 KiB')
      await use(button(dialog, 'Compare with current image'))
      const fileSizes = dialog.locator('.sigil-media-preview-file-sizes')
      await expect(fileSizes.locator('dd')).toHaveText(['768 KiB', '40 KiB'])
      const setReference = button(dialog, 'Set as comparison reference')
      await expect(setReference).toBeEnabled()
      await use(setReference)
      await use(button(dialog, 'Next image'))
      await expect(fileSizes.locator('dd')).toHaveText(['40 KiB', '1.5 MiB'])
      await expect(fileSizes).toBeInViewport({ ratio: 0.95 })
      const pick = button(dialog, 'Use image')
      await expect(pick).toBeEnabled()
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('media-file-sizes.png'),
          animations: 'disabled',
        })
      }
      expect(await snapshot(page)).toEqual(before)
      await use(button(dialog, 'Next image'))
      await expect(fileSizes.locator('dd')).toHaveText(['40 KiB', 'Size unknown'])
      await use(button(dialog, 'Previous image'))
      await use(button(dialog, 'Previous image'))
      await expect(pick).toBeEnabled()
      await use(pick)
      await expect(cover).toHaveAttribute('src', /#proof-2$/)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      )
      expect((await snapshot(page)).doc).toEqual(before.doc)
      expect(errors).toEqual([])
    })

    test('combines a file size budget with pixel limits and restores the saved filter', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(
        `/fixtures/viewport-sdk.html?image-width&asset-usage&media-sorting&media-file-size&asset-pins&theme=${touch ? 'dark' : 'light'}`,
      )
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const dialog = page.getByRole('dialog', { name: 'Media library', exact: true })
      async function openPicker() {
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.select('cover-photo')
        })
        await use(button(page.getByRole('toolbar', { name: 'Component actions' }), 'Replace image'))
        await expect(dialog.locator('.sigil-media-name').first()).toBeVisible()
      }
      await openPicker()
      const before = await snapshot(page)
      const trigger = dialog.getByRole('button', { name: /^Image and file size/ })
      const form = dialog.getByRole('form', { name: 'Image and file size', exact: true })
      const minWidth = form.getByRole('spinbutton', { name: 'Min width (px)', exact: true })
      const maxSize = form.getByRole('spinbutton', { name: 'Max file size (KiB)', exact: true })
      const apply = button(form, 'Apply size limits')
      const names = dialog.locator('.sigil-media-name')
      await use(trigger)
      await expect(minWidth).toBeFocused()
      await expect(maxSize).toBeInViewport({ ratio: 0.95 })
      await expect(apply).toBeInViewport({ ratio: 0.95 })
      await minWidth.fill('1200')
      await maxSize.fill('0.5')
      await use(apply)
      await expect(maxSize).toBeFocused()
      await expect(maxSize).toHaveAttribute('aria-invalid', 'true')
      await expect(form.getByRole('alert')).toContainText('whole number in KiB')
      await maxSize.fill('40')
      await use(apply)
      await expect(trigger).toBeFocused()
      await expect(trigger).toHaveText('Image and file size · 1200 × – px · ≤ 40 KiB')
      await expect(names).toHaveText(['Catalog photo 2'])
      await use(trigger)
      await expect(maxSize).toHaveValue('40')
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('media-file-size-budget.png'),
          animations: 'disabled',
        })
      }
      await form.getByRole('checkbox', { name: 'Include unknown sizes', exact: true }).check()
      await use(apply)
      await expect(names).toHaveText(['Mountain illustration', 'Catalog photo 2'])
      await use(trigger)
      await form.getByRole('checkbox', { name: 'Include images with unknown file size' }).check()
      await use(apply)
      await expect(trigger).toContainText('Includes unknown file sizes')
      await expect(names).toHaveText([
        'Mountain illustration',
        'Catalog photo 2',
        'Catalog photo archive',
      ])
      await use(dialog.getByRole('tab', { name: 'Page images', exact: true }))
      await expect(trigger).toHaveText('Image and file size')
      await expect(
        dialog.locator('.sigil-media-metadata').filter({ hasText: '768 KiB' }),
      ).toBeVisible()
      await use(dialog.getByRole('tab', { name: 'Asset library', exact: true }))
      await expect(trigger).toContainText('≤ 40 KiB')
      await use(button(dialog, 'Save filters'))
      const saved = dialog.getByRole('region', { name: 'Saved filters', exact: true })
      await saved
        .getByRole('textbox', { name: 'Filter name', exact: true })
        .fill('Lightweight photos')
      await use(button(saved, 'Save filters'))
      await expect(saved.getByText('These filters are saved as Lightweight photos.')).toBeVisible()
      expect(await snapshot(page)).toEqual(before)

      await page.reload()
      await openPicker()
      await expect(trigger).toHaveText('Image and file size')
      await use(button(dialog, 'Saved filters'))
      const open = saved.getByRole('button', { name: /^Open Lightweight photos/ })
      await expect(open).toHaveAccessibleName(/≤ 40 KiB.*unknown file size/)
      await use(open)
      await expect(names).toHaveText([
        'Mountain illustration',
        'Catalog photo 2',
        'Catalog photo archive',
      ])
      await use(trigger)
      await expect(minWidth).toHaveValue('1200')
      await expect(maxSize).toHaveValue('40')
      await form.getByRole('checkbox', { name: 'Include images with unknown file size' }).uncheck()
      await maxSize.fill('1')
      await use(apply)
      await expect(names).toHaveCount(0)
      await expect(
        dialog.getByText('No images match these filters.', { exact: true }),
      ).toBeVisible()
      await use(button(dialog, 'Clear filters'))
      await expect(trigger).toHaveText('Image and file size')
      await expect(names).toHaveCount(5)
      expect(errors).toEqual([])
    })

    test('saves and restores named asset filters across selection contexts', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const use = async (control: Locator) => {
        await expect(control).toBeEnabled()
        return touch ? control.tap() : control.press('Enter')
      }
      await page.goto(
        '/fixtures/viewport-sdk.html?sections&image-width&asset-usage&media-sorting&asset-pins',
      )
      const cover = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id=cover-photo]')
      const replace = page.getByRole('dialog', { name: 'Media library', exact: true })
      async function openReplacement() {
        await expect(cover).toHaveJSProperty('naturalWidth', 1200)
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update('cover-photo', {
            style: { width: '180px', height: '120px', 'object-fit': 'cover' },
          })
          engine.select('cover-photo')
        })
        await expect(cover).toHaveCSS('width', '180px')
        const before = await snapshot(page)
        await use(button(page.getByRole('toolbar', { name: 'Component actions' }), 'Replace image'))
        await expect(replace.locator('.sigil-media-name').first()).toBeVisible()
        return before
      }

      const before = await openReplacement()
      const results = (dialog: Locator) => dialog.locator('.sigil-media-name')
      const presets = (dialog: Locator) => dialog.getByRole('region', { name: 'Saved filters' })
      const sizes = (dialog: Locator) => dialog.getByRole('button', { name: /^Minimum size/ })
      const orientation = (dialog: Locator) =>
        dialog.getByRole('combobox', { name: 'Image orientation', exact: true })
      const order = (dialog: Locator) =>
        dialog.getByRole('combobox', { name: 'Sort by', exact: true })
      const search = replace.getByRole('searchbox')
      await expect(button(replace, 'Save filters')).toBeHidden()
      await search.fill('photo')
      await orientation(replace).selectOption('landscape')
      await order(replace).selectOption('frame')
      await use(sizes(replace))
      await replace.getByRole('spinbutton', { name: 'Min width (px)' }).fill('1200')
      await replace
        .getByRole('combobox', { name: 'Keep at least when filling frame' })
        .selectOption('85')
      await use(button(replace, 'Apply size limits'))
      await expect(results(replace)).toHaveText(['Printmaking photo'])

      const saved = presets(replace)
      await use(button(replace, 'Save filters'))
      const name = saved.getByRole('textbox', { name: 'Filter name', exact: true })
      await expect(name).toBeFocused()
      await name.fill('Cover shortlist')
      await use(button(saved, 'Save filters'))
      await expect(saved.getByText('These filters are saved as Cover shortlist.')).toBeVisible()
      await use(button(saved, 'Rename Cover shortlist'))
      const newName = saved.getByRole('textbox', { name: 'New filter name', exact: true })
      await newName.fill('Wide cover photos')
      await use(button(saved, 'Save name'))
      await expect(saved.getByText('Filter renamed.')).toBeVisible()
      expect(await snapshot(page)).toEqual(before)

      await page.reload()
      const reopened = await openReplacement()
      await expect(search).toHaveValue('')
      await use(button(replace, 'Saved filters'))
      const open = saved.getByRole('button', { name: /^Open Wide cover photos/ })
      await expect(open).toHaveAccessibleName(/1200 × – px · Retain at least 85%/)
      const panel = replace.locator('.sigil-media-panel')
      expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      await shot(page, info, touch ? 'saved-filters-320' : 'saved-filters-desktop')
      await use(open)
      await expect(search).toHaveValue('photo')
      await expect(search).toBeFocused()
      await expect(orientation(replace)).toHaveValue('landscape')
      await expect(order(replace)).toHaveValue('frame')
      await expect(sizes(replace)).toHaveText(/1200.*85%/)
      await expect(results(replace)).toHaveText(['Printmaking photo'])
      await expect(
        replace.getByText('Opened filter Wide cover photos.', { exact: true }),
      ).toBeVisible()
      expect(await snapshot(page)).toEqual(reopened)
      await use(button(replace, 'Close'))

      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('agenda'),
      )
      const beforeInsert = await snapshot(page)
      await use(button(page, 'Search commands'))
      const command = page.getByRole('combobox', { name: 'Search commands' })
      await command.fill('Insert image here')
      await command.press('Enter')
      const insert = page.getByRole('dialog', { name: 'Insert image here', exact: true })
      await use(button(insert, 'Saved filters'))
      await use(presets(insert).getByRole('button', { name: /^Open Wide cover photos/ }))
      await expect(insert.getByRole('searchbox')).toHaveValue('photo')
      await expect(order(insert)).toHaveValue('default')
      await expect(sizes(insert)).toHaveText('Minimum size · 1200 × – px')
      await expect(results(insert)).toHaveText(['Printmaking photo', 'Catalog photo 10'])
      await expect(
        insert.getByText('Opened Wide cover photos, skipping filters unavailable here.'),
      ).toBeVisible()
      await use(button(insert, 'Saved filters'))
      await expect(
        presets(insert).getByRole('button', { name: /^Open Wide cover photos/ }),
      ).toBeFocused()
      await use(button(presets(insert), 'Remove Wide cover photos'))
      await use(button(presets(insert), 'Remove filter'))
      await expect(presets(insert).getByText('Removed Wide cover photos.')).toBeVisible()
      await expect(
        presets(insert).getByRole('button', { name: /^Open Wide cover photos/ }),
      ).toBeHidden()
      expect(await snapshot(page)).toEqual(beforeInsert)
      expect(errors).toEqual([])
    })

    test('filters the original image format and applies a replacement through the preview', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage&media-sorting')
      const image = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-sigil-id="cover-photo"]')
      const original = await image.getAttribute('src')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.select('cover-photo')
      })
      const before = await snapshot(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(button(page.getByRole('toolbar', { name: 'Component actions' }), 'Replace image'))
      const media = page.getByRole('dialog', { name: 'Media library', exact: true })
      const format = media.getByRole('combobox', { name: 'Image format', exact: true })
      const names = media.locator('.sigil-media-name')
      const order = media.getByRole('combobox', { name: 'Sort by', exact: true })
      const search = media.getByRole('searchbox')
      await expect(format.getByRole('option', { name: 'WebP (1)' })).toHaveCount(1)
      await expect(format.getByRole('option', { name: 'SVG (4)' })).toHaveCount(1)
      await order.selectOption('name')
      await format.selectOption('svg')
      await expect(names).toHaveText([
        'Catalog photo 2',
        'Catalog photo 10',
        'Catalog photo archive',
        'Mountain illustration',
      ])
      await search.fill('Catalog photo')
      await expect(names).toHaveCount(3)
      await format.selectOption('webp')
      await expect(names).toHaveCount(0)
      await use(button(media, 'Clear filters'))
      await expect(format).toBeFocused()
      await expect(format).toHaveValue('all')
      await expect(search).toHaveValue('Catalog photo')
      await expect(order).toHaveValue('name')
      await expect(names).toHaveCount(3)

      await search.fill('Mountain')
      await format.selectOption('svg')
      await use(media.getByRole('tab', { name: 'Page images', exact: true }))
      await expect(format).toBeHidden()
      await use(media.getByRole('tab', { name: 'Asset library', exact: true }))
      await expect(format).toHaveValue('svg')
      await expect(search).toHaveValue('Mountain')
      await expect(names).toHaveText(['Mountain illustration'])
      await expect(button(media, 'Mountain illustration')).toHaveAccessibleDescription(/SVG/)
      if (touch) {
        expect((await format.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        expect(
          await media
            .locator('.sigil-media-panel')
            .evaluate((el) => el.scrollWidth - el.clientWidth),
        ).toBeLessThanOrEqual(1)
      }
      if (info.project.name === 'chromium')
        await media.locator('.sigil-media-panel').screenshot({
          path: info.outputPath(touch ? 'media-format-320.png' : 'media-format-desktop.png'),
          animations: 'disabled',
        })
      await use(button(media, 'View full image Mountain illustration'))
      const candidate = media.locator('[data-media-preview-photo="candidate"] img')
      await expect(candidate).toHaveJSProperty('naturalWidth', 1200)
      const replacement = await candidate.getAttribute('src')
      await expect(media.locator('.sigil-media-preview-info')).toContainText('SVG')
      await expect(image).toHaveAttribute('src', original!)
      await use(button(media, 'Use image'))
      await expect(media).toBeHidden()
      await expect(image).toHaveAttribute('src', replacement!)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect((await snapshot(page)).doc).toEqual(before.doc)
      expect(errors).toEqual([])
    })

    test('ranks images by frame coverage and filters acceptable crops per source', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(
        `/fixtures/viewport-sdk.html?image-width&asset-usage&media-sorting&theme=${touch ? 'dark' : 'light'}`,
      )
      const cover = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('img[data-sigil-id=cover-photo]')
      await expect(cover).toHaveJSProperty('naturalWidth', 1200)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('cover-photo', {
          style: { width: '180px', height: '120px', 'object-fit': 'cover' },
        })
        engine.select('cover-photo')
      })
      await expect(cover).toHaveCSS('width', '180px')
      await expect(cover).toHaveCSS('height', '120px')
      const before = await snapshot(page)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(
        button(page.getByRole('toolbar', { name: 'Component actions' }), 'Replace image'),
      )
      const media = page.getByRole('dialog', { name: 'Media library', exact: true })
      const order = media.getByRole('combobox', { name: 'Sort by', exact: true })
      const names = media.locator('.sigil-media-name')
      const coverage = media.locator('.sigil-media-frame-coverage')
      const filter = media.getByRole('button', { name: /^Minimum size/ })
      const keep = media.getByRole('combobox', { name: 'Keep at least when filling frame' })
      await expect(coverage).toHaveCount(0)
      await order.selectOption({ label: 'Closest to frame ratio' })
      await expect(names).toHaveText([
        'Printmaking photo',
        'Catalog photo 2',
        'Catalog photo 10',
        'Mountain illustration',
        'Catalog photo archive',
      ])
      await expect(coverage).toHaveText([
        'Cover retains 100%',
        'Cover retains 50%',
        'Cover retains 21%',
        'Original size unknown',
        'Original size unknown',
      ])
      await expect(
        media.getByRole('button', { name: 'Catalog photo 2', exact: true }),
      ).toHaveAccessibleDescription(/Cover retains 50%/)
      const panel = media.locator('.sigil-media-panel')
      expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      await shot(page, info, touch ? 'frame-coverage-320' : 'frame-coverage-desktop')
      await activate(button(media, 'View full image Printmaking photo'))
      await expect(media.getByText('1200 × 800 px · Cover retains 100%')).toBeVisible()
      await activate(button(media, 'Back to results'))
      await expect(order).toHaveValue('frame')

      await order.selectOption('default')
      await activate(filter)
      await keep.selectOption('85')
      await activate(button(media, 'Apply size limits'))
      await expect(filter).toHaveText('Minimum size · Retain at least 85%')
      await expect(names).toHaveText(['Printmaking photo'])
      await expect(coverage).toHaveText(['Cover retains 100%'])
      await activate(media.getByRole('tab', { name: 'Page images', exact: true }))
      await expect(filter).toHaveText('Minimum size')
      await expect(coverage).toHaveCount(0)
      await activate(media.getByRole('tab', { name: 'Asset library', exact: true }))
      await expect(filter).toHaveText('Minimum size · Retain at least 85%')
      await activate(filter)
      await expect(keep).toHaveValue('85')
      await media.getByRole('checkbox', { name: 'Include unknown sizes' }).check()
      await activate(button(media, 'Apply size limits'))
      await expect(names).toHaveText([
        'Mountain illustration',
        'Printmaking photo',
        'Catalog photo archive',
      ])
      expect(await snapshot(page)).toEqual(before)
      expect(errors).toEqual([])
    })

    test('filters image sizes per source using canvas dimensions and catalog metadata', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(
        `/fixtures/viewport-sdk.html?image-width&asset-usage&media-sorting&theme=${touch ? 'dark' : 'light'}`,
      )
      const cover = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('img[data-sigil-id=cover-photo]')
      await expect(cover).toHaveJSProperty('naturalWidth', 1200)
      const measured = await cover.evaluate((el) => {
        const style = el.ownerDocument.defaultView!.getComputedStyle(el)
        return [
          Math.ceil(Number.parseFloat(style.width)),
          Math.ceil(Number.parseFloat(style.height)),
        ]
      })
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('cover-photo'),
      )
      const before = await snapshot(page)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(
        button(page.getByRole('toolbar', { name: 'Component actions' }), 'Replace image'),
      )
      const media = page.getByRole('dialog', { name: 'Media library', exact: true })
      const filter = media.getByRole('button', { name: /^Minimum size/ })
      const minWidth = media.getByRole('spinbutton', { name: 'Min width (px)' })
      const minHeight = media.getByRole('spinbutton', { name: 'Min height (px)' })
      const apply = button(media, 'Apply size limits')
      const names = media.locator('.sigil-media-name')
      const search = media.getByRole('searchbox')
      const includeUnknown = media.getByRole('checkbox', { name: 'Include unknown sizes' })
      const library = media.getByRole('tab', { name: 'Asset library', exact: true })
      const pageImages = media.getByRole('tab', { name: 'Page images', exact: true })
      await search.fill('Catalog photo')
      await expect(names).toHaveCount(3)
      await activate(filter)
      await expect(minWidth).toBeFocused()
      await activate(button(media, 'Use canvas frame size'))
      await expect(minWidth).toHaveValue(String(measured[0]))
      await expect(minHeight).toHaveValue(String(measured[1]))
      await expect(names).toHaveCount(3)

      await minWidth.fill('1200')
      await minHeight.fill('900')
      if (touch) {
        const clearBox = (await button(media, 'Clear size limits').boundingBox())!
        const applyBox = (await apply.boundingBox())!
        expect(applyBox.height).toBeGreaterThanOrEqual(44)
        expect(Math.abs(clearBox.y - applyBox.y)).toBeLessThanOrEqual(1)
        const panel = media.locator('.sigil-media-panel')
        expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
        await shot(page, info, 'minimum-image-size-320')
        await activate(apply)
      } else {
        await minHeight.press('Enter')
      }
      await expect(filter).toBeFocused()
      await expect(filter).toHaveText('Minimum size · 1200 × 900 px')
      await expect(names).toHaveText(['Catalog photo 2'])
      await expect(media.getByText('Images matching the filters: 1', { exact: true })).toBeVisible()

      await activate(filter)
      await minWidth.fill('0')
      await activate(apply)
      await expect(minWidth).toHaveAttribute('aria-invalid', 'true')
      await expect(minWidth).toBeFocused()
      await expect(names).toHaveText(['Catalog photo 2'])
      await minWidth.press('Escape')
      await expect(minWidth).toBeHidden()
      await expect(filter).toBeFocused()
      await activate(filter)
      await expect(minWidth).toHaveValue('1200')
      await includeUnknown.check()
      await activate(apply)
      await expect(names).toHaveText(['Catalog photo 2', 'Catalog photo archive'])

      await activate(pageImages)
      await expect(filter).toHaveText('Minimum size')
      await activate(filter)
      await minWidth.fill('1600')
      await expect(minHeight).toBeEmpty()
      await activate(apply)
      await expect(names).toHaveCount(0)
      await expect(filter).toHaveText('Minimum size · 1600 × – px')

      await activate(library)
      await expect(filter).toHaveText('Minimum size · 1200 × 900 px')
      await expect(search).toHaveValue('Catalog photo')
      await activate(button(media, 'View full image Catalog photo 2'))
      await activate(button(media, 'Back to results'))
      await expect(filter).toHaveText('Minimum size · 1200 × 900 px')
      await expect(names).toHaveText(['Catalog photo 2', 'Catalog photo archive'])

      await activate(pageImages)
      await expect(filter).toHaveText('Minimum size · 1600 × – px')
      await activate(button(media, 'Clear filters'))
      await expect(filter).toBeFocused()
      await expect(names).toHaveText(['Workshop cover'])
      expect(await snapshot(page)).toEqual(before)
      expect(errors).toEqual([])
    })

    test('filters asset results by device and opens their matching image locations', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage')
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const replace = button(
        page.getByRole('toolbar', { name: 'Component actions' }),
        'Replace image',
      )
      const media = page.getByRole('dialog', { name: 'Media library', exact: true })
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('cover-photo'),
      )
      await activate(replace)
      const assetUrl = (name: string) => button(media, name).locator('img').getAttribute('src')
      const artwork = (await assetUrl('Printmaking photo'))!
      const illustration = (await assetUrl('Mountain illustration'))!
      await activate(button(media, 'Close'))
      await page.evaluate(
        ({ artwork, illustration, tablet }) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          const root = engine.getTree().id
          engine.batch(() => {
            engine.insert(root, {
              id: 'desktop-proof',
              type: 'image',
              name: 'Wall proof',
              hiddenOn: ['mobile', 'tablet'],
              attributes: { src: artwork, alt: 'Desktop edition' },
            })
            engine.insert(root, {
              id: 'custom-density',
              type: 'image',
              name: 'Density experiment',
              attributes: { src: artwork, srcset: illustration + ' 2x' },
            })
            engine.insert(root, {
              id: 'illustration-picture',
              type: 'section',
              tagName: 'picture',
              attributes: { 'data-mobile-picture': 'v1' },
              children: [
                {
                  id: 'illustration-tablet',
                  type: 'section',
                  tagName: 'source',
                  attributes: { 'data-mobile-image': 'v1', media: tablet, srcset: illustration },
                },
                {
                  id: 'illustrated-trail',
                  type: 'image',
                  name: 'Illustrated trail',
                  attributes: { src: artwork + '#fallback', alt: 'Hill route' },
                },
              ],
            })
            engine.insert(root, {
              id: 'phone-illustration',
              type: 'image',
              name: 'Pocket map',
              hiddenOn: ['desktop', 'tablet'],
              attributes: { src: illustration },
            })
          })
        },
        { artwork, illustration, tablet: responsiveImageSourceMedia.tablet },
      )
      const before = await snapshot(page)
      await activate(replace)
      const filter = media.getByRole('combobox', { name: 'Page usage', exact: true })
      const names = media.locator('.sigil-media-card .sigil-media-name')
      const search = media.getByRole('searchbox')
      await media.getByRole('combobox', { name: 'Sort by', exact: true }).selectOption('usage')
      await expect(names).toHaveText(['Printmaking photo', 'Mountain illustration'])
      await expect(filter.locator('option[value="mobile"]')).toHaveText('Mobile (2)')
      await expect(filter.locator('option[value="desktop"]')).toHaveText('Desktop (1)')
      await filter.selectOption('mobile')
      await expect(names).toHaveText(['Mountain illustration', 'Printmaking photo'])
      await expect(button(media, 'Mountain illustration')).toHaveAccessibleDescription(
        /Uses on mobile: 2/,
      )
      await expect(button(media, 'Printmaking photo')).toHaveAccessibleDescription(
        /Uses on mobile: 1/,
      )
      await search.fill('Desktop edition')
      await expect(names).toHaveCount(0)
      await expect(button(media, 'Show all assets')).toBeVisible()
      await search.fill('Hill route')
      await expect(names).toHaveText(['Mountain illustration'])
      if (info.project.name === 'chromium') await shot(page, info, 'asset-results-by-device')

      const locations = button(media, 'View locations Mountain illustration')
      await activate(locations)
      const list = media.getByRole('list', { name: 'Image locations', exact: true })
      const device = media.getByRole('combobox', { name: 'Display device', exact: true })
      await expect(device).toHaveValue('mobile')
      await expect(list.getByRole('listitem')).toHaveCount(2)
      const inherited = list.getByRole('listitem').filter({ hasText: 'Illustrated trail' })
      await expect(button(inherited, 'Show on Mobile canvas')).toBeVisible()
      await expect(button(inherited, 'Replace tablet image')).toBeVisible()
      await activate(button(media, 'Back to results'))
      await expect(locations).toBeFocused()
      await expect(search).toHaveValue('Hill route')

      await activate(media.getByRole('tab', { name: 'Page images', exact: true }))
      await expect(filter).toHaveValue('all')
      await expect(filter.locator('option')).toHaveText([
        'All images (3)',
        'Desktop (2)',
        'Tablet (2)',
        'Mobile (2)',
      ])
      await filter.selectOption('desktop')
      await expect(names).toHaveCount(2)
      await activate(media.getByRole('tab', { name: 'Asset library', exact: true }))
      await expect(filter).toHaveValue('mobile')
      await expect(names).toHaveText(['Mountain illustration'])

      const saved = media.getByRole('region', { name: 'Saved filters', exact: true })
      await activate(button(media, 'Save filters'))
      await saved.getByRole('textbox', { name: 'Filter name' }).fill('Phone assets')
      await activate(button(saved, 'Save filters'))
      await expect(saved.getByText('These filters are saved as Phone assets.')).toBeVisible()
      await activate(button(media, 'Saved filters'))
      await filter.selectOption('desktop')
      await expect(names).toHaveCount(0)
      await activate(button(media, 'Saved filters'))
      await activate(saved.getByRole('button', { name: /^Open Phone assets.*Mobile/ }))
      await expect(filter).toHaveValue('mobile')
      await expect(names).toHaveText(['Mountain illustration'])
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
        'Desktop (1)',
        'Tablet (1)',
        'Mobile (1)',
      ])
      await expect(button(media, 'Printmaking photo')).toHaveAccessibleDescription(
        /Uses on this page: 2/,
      )
      if (touch) expect((await filter.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await filter.selectOption('unused')
      await expect(cards).toHaveCount(1)
      await expect(button(media, 'Mountain illustration')).toBeVisible()
      await expect(media.getByRole('button', { name: /^View locations / })).toHaveCount(0)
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
      await expect(filter).toHaveValue('all')
      await activate(library)
      await expect(library).toHaveAttribute('aria-selected', 'true')
      await expect(filter).toHaveValue('used')
      await expect(search).toHaveValue('proof gallery midnight')
      await shot(page, info, touch ? 'library-usage-320' : 'library-usage-desktop')
      const full = media.getByRole('button', {
        name: 'View full image Printmaking photo',
        exact: true,
      })
      const locations = button(media, 'View locations Printmaking photo')
      if (touch) {
        expect((await locations.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        await locations.tap()
      } else {
        await full.focus()
        await page.keyboard.press('Tab')
        await expect(locations).toBeFocused()
        await page.keyboard.press('Enter')
      }
      const usageList = media.getByRole('list', { name: 'Image locations' })
      await expect(usageList).toBeFocused()
      await expect(usageList.getByText('Final ink proof')).toBeVisible()
      await expect(media.getByText('2 locations', { exact: true })).toBeVisible()
      if (touch) await button(media, 'Back to results').tap()
      else await page.keyboard.press('Escape')
      await expect(locations).toBeFocused()
      await expect(filter).toHaveValue('used')
      await expect(search).toHaveValue('proof gallery midnight')
      expect(await snapshot(page)).toEqual(before)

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
      const returnToLocations = button(page, 'Return to image locations')
      if (touch) expect((await returnToLocations.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await activate(returnToLocations)
      const review = page.getByRole('dialog', { name: 'Image locations', exact: true })
      await expect(review.getByRole('heading', { name: 'Printmaking photo' })).toBeVisible()
      const proofLocation = review.getByRole('listitem').filter({ hasText: 'Final ink proof' })
      await expect(proofLocation.getByRole('button', { name: /^Show on .* canvas$/ })).toBeFocused()
      await shot(
        page,
        info,
        touch ? 'image-locations-return-320' : 'image-locations-return-desktop',
      )
      await activate(button(review, 'Close'))
      await expect(review).toBeHidden()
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
        if (touch) {
          const device = review.getByRole('combobox', { name: 'Preview device' })
          await device.selectOption('desktop')
          await expect(
            review.getByText('No selected source changes are visible at this width.', {
              exact: false,
            }),
          ).toBeVisible()
          await expect.poll(async () => (await readLayout(frames.last()))?.height).toBe(128)
          await expect.poll(async () => (await readLayout(canvas))?.url).toBe(originalUrl)
          await device.selectOption('mobile')
          await expect.poll(() => readLayout(frames.last())).toEqual(previewAfter)
        }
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
      const details = review.getByText('Show crop on the full image', { exact: true })
      const guide = review.getByRole('slider', {
        name: `New image crop guide · ${touch ? 'Mobile' : 'Desktop'} style`,
        exact: true,
      })
      await expect(guide).toBeHidden()
      await activate(details)
      await expect(guide).toHaveAttribute('aria-orientation', 'vertical')
      await expect(guide).toHaveAttribute('aria-valuenow', '40')
      await guide.press('Home')
      await expect(replacement).toHaveCSS('object-position', '35% 0%')
      await guide.scrollIntoViewIfNeeded()
      const box = (await guide.boundingBox())!
      if (touch) {
        await guide.tap({ position: { x: box.width / 2, y: box.height * 0.95 } })
      } else {
        const x = box.x + box.width / 2
        const y = box.y + box.height * 0.3
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x, box.y + box.height * 0.9, { steps: 3 })
        await expect(guide).toHaveAttribute('data-panning', '')
        await expect(focus).toHaveValue('100')
        await page.keyboard.press('Escape')
        await page.mouse.up()
        await expect(review).toBeVisible()
        await expect(focus).toHaveValue('0')
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x, box.y + box.height * 0.9, { steps: 3 })
        await page.mouse.up()
      }
      await expect(focus).toHaveValue('100')
      await guide.press('Shift+ArrowUp')
      await expect(guide).toHaveAttribute('aria-valuenow', '90')
      await expect(focus).toHaveValue('90')
      await expect(replacement).toHaveCSS('object-position', '35% 90%')
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('replacement-crop-guide-320.png') })
      await activate(details)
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
        await activate(button(media, 'Recent picks (1)'))
        await expect(media.locator('.sigil-media-card')).toHaveAccessibleName(
          'Mountain illustration',
        )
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
      } else {
        await activate(button(tools, 'Replace image'))
        await expect(button(media, 'View full image Mountain illustration')).toBeVisible()
        await expect(media.getByRole('button', { name: /^Recent picks/ })).toBeHidden()
        await activate(button(media, 'Close'))
      }
      expect(errors).toEqual([])
    })

    test('keeps the tablet-only replacement selection when changing candidates', async ({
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

      const variant = review.getByRole('combobox', { name: 'Source type', exact: true })
      await variant.selectOption('tablet')
      await search.fill('Workshop cover')
      await activate(button(review, 'Back to image'))
      await expect(batch).toBeFocused()
      await activate(batch)
      await expect(search).toHaveValue('Workshop cover')
      await expect(variant).toHaveValue('tablet')
      await expect(
        review.getByText('1 location selected · 1 image source', { exact: true }),
      ).toBeVisible()
      await activate(button(review, 'Back to image'))
      await activate(button(media, 'Back to results'))
      await activate(media.getByRole('tab', { name: 'Image URL', exact: true }))
      const alternate = new URL(src, page.url())
      alternate.hash = 'alternate-replacement'
      await media.getByRole('textbox', { name: 'Image URL', exact: true }).fill(alternate.href)
      await activate(button(media, 'Preview image'))
      await expect(batch).toBeEnabled()
      await activate(batch)
      await expect(search).toHaveValue('Workshop cover')
      await expect(variant).toHaveValue('tablet')
      await expect(location).toBeChecked()
      await expect(
        review.getByText('1 location selected · 1 image source', { exact: true }),
      ).toBeVisible()
      if (touch) await location.tap()
      else await location.press('Space')
      await expect(review.locator('[data-apply]')).toBeDisabled()
      await activate(button(review, 'Back to URL preview'))
      await activate(batch)
      await expect(location).not.toBeChecked()
      await expect(review.locator('[data-apply]')).toBeDisabled()
      if (touch) await location.tap()
      else await location.press('Space')
      expect(await snapshot(page)).toEqual(before)
      await activate(button(review, 'Replace 1 selected location'))
      await expect(review).toBeHidden()
      const changed = (await snapshot(page)).doc.root
      expect(findNode(changed, 'cover-tablet')?.attributes?.srcset).toBe(alternate.href)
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
      const externalTablet = 'https://placehold.co/sigil-inactive-tablet.svg'
      let tabletRequests = 0
      await page.route(externalTablet, (route) => {
        tabletRequests++
        return route.fulfill({
          path: fileURLToPath(
            new URL('../examples/laravel/public/placeholder.svg', import.meta.url),
          ),
          contentType: 'image/svg+xml',
          headers: { 'Cache-Control': 'no-store' },
        })
      })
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
        ({ touch, original, media, externalTablet }) => {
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
                      attributes: {
                        'data-mobile-image': 'v1',
                        media: media.mobile,
                        srcset: original,
                      },
                    },
                    {
                      id: 'cover-tablet',
                      type: 'section',
                      tagName: 'source',
                      attributes: {
                        'data-mobile-image': 'v1',
                        media: media.tablet,
                        srcset: externalTablet,
                      },
                    },
                  ],
                },
                0,
              )
              engine.move('cover-photo', 'cover-picture', 2)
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
        { touch, original, media: responsiveImageSourceMedia, externalTablet },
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
      const requestsBeforeLayout = tabletRequests
      await activate(view)
      const frames = review.locator('iframe')
      if (touch) await activate(button(review, 'Compare both'))
      await expect.poll(() => geometry(frames.first())).toMatchObject({ heights: [128, 128, 128] })
      const comparisonBefore = (await geometry(frames.first()))!
      await expect
        .poll(() => geometry(frames.last()))
        .toEqual({ heights: [96, 96, 96], nextTop: comparisonBefore.nextTop - 96 })
      const device = review.getByRole('combobox', { name: 'Preview device' })
      if (!touch) {
        await device.selectOption('tablet')
        const previewCover = frames.last().contentFrame().locator('[data-sigil-id="cover-photo"]')
        await expect
          .poll(() => previewCover.evaluate((image: HTMLImageElement) => image.currentSrc))
          .toContain('#sigil-unavailable')
        await expect(review.getByText(/Unloaded external sources appear blank/)).toBeVisible()
      }
      await activate(review.getByRole('button', { name: /^Preview width \(/ }))
      const widthField = review.getByRole('spinbutton', { name: 'Width (px)' })
      await widthField.fill('430')
      await widthField.press('Enter')
      await expect(device).toHaveValue('mobile')
      await expect
        .poll(() =>
          frames.last().evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth),
        )
        .toBe(430)
      await expect.poll(() => geometry(frames.last())).toMatchObject({ heights: [96, 96, 96] })
      expect(await geometry(canvas)).toEqual(initial)
      await activate(button(review, 'Back to source list'))
      await expect(view).toBeFocused()
      const third = list.getByRole('checkbox', { name: /^Third print/ })
      if (touch) await third.tap()
      else await third.press('Space')
      const search = list.getByRole('searchbox')
      await search.fill('Second print')
      await expect(third).toBeHidden()
      await activate(view)
      await expect(device).toHaveValue('mobile')
      await expect(frames).toHaveCount(2)
      await expect
        .poll(() =>
          frames.last().evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth),
        )
        .toBe(430)
      if (!touch) {
        await device.selectOption('desktop')
        await expect(
          review.getByText('2 of 3 selected sources can be previewed at this width.'),
        ).toBeVisible()
      }
      const selectedBefore = (await geometry(frames.first()))!
      await expect
        .poll(() => geometry(frames.last()))
        .toEqual({ heights: [96, 96, 128], nextTop: selectedBefore.nextTop - 64 })
      if (!touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('batch-replacement-layout-desktop.png') })
      await activate(button(review, 'After'))
      await expect(frames).toHaveCount(1)
      await activate(button(review, 'Next'))
      await expect(review.locator('.sigil-style-preview-location')).toContainText('Second print')
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('batch-replacement-layout-320.png') })
      expect(tabletRequests).toBe(requestsBeforeLayout)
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

    test('copies a crop adjustment to compatible selected frames and can undo the draft copy', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const photo = (id: string) => canvas.locator(`img[data-sigil-id="${id}"]`)
      const src = (await photo('cover-photo').getAttribute('src'))!
      await page.evaluate((src) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const frame = { display: 'block', width: '160px', height: '120px', 'object-fit': 'cover' }
        engine.batch(() => {
          engine.update('cover-photo', { style: { ...frame, 'object-position': '35% 40%' } })
          for (const [id, name, position] of [
            ['focus-copy', 'Matching crop', '10% 73%'],
            ['focus-manual', 'Individually edited crop', '20% 34%'],
            ['focus-other-axis', 'Vertical crop', '28% 62%'],
            ['focus-unselected', 'Leave this crop alone', '25% 15%'],
          ] as const) {
            engine.insert('gallery', {
              id,
              name,
              type: 'image',
              attributes: { src, alt: name },
              style: {
                ...frame,
                ...(id === 'focus-other-axis' && { height: '50px' }),
                'object-position': position,
              },
            })
          }
          engine.select('cover-photo')
        })
      }, src)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      if (touch) await activate(button(page, 'Mobile'))
      for (const id of ['cover-photo', 'focus-copy', 'focus-manual', 'focus-other-axis'])
        await expect(photo(id)).toHaveJSProperty('naturalWidth', 1200)
      const before = await snapshot(page)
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
      const row = (name: string) => review.getByRole('listitem').filter({ hasText: name })
      const compare = (name: string) => activate(button(row(name), 'Compare in frame'))
      const closeCompare = () => activate(button(review, 'Back to thumbnails'))
      const skip = row('Leave this crop alone').getByRole('checkbox')
      if (touch) await skip.tap()
      else await skip.press('Space')
      await expect(skip).not.toBeChecked()
      const position = review.getByRole('slider', { name: /^New image horizontal focus/ })
      await compare('Individually edited crop')
      await position.press('Home')
      await expect(position).toHaveValue('0')
      await closeCompare()

      const search = review.getByRole('searchbox')
      await search.fill('Workshop cover')
      await compare('Workshop cover')
      await position.press('End')
      const copy = button(review, 'Copy focus to selected frames')
      await activate(copy)
      await expect(review.getByText(/Copied focus to 1 frame/)).toBeVisible()
      expect(await snapshot(page)).toEqual(before)
      await closeCompare()
      await expect(search).toHaveValue('Workshop cover')
      await search.fill('')
      await compare('Matching crop')
      const replacement = review.locator('[data-image-crop=replacement] img')
      await expect(replacement).toHaveCSS('object-position', '100% 73%')
      const undo = button(review, 'Undo last focus copy')
      if (info.project.name === 'chromium') {
        await undo.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('copied-crop-focus.png'),
          animations: 'disabled',
        })
      }
      await activate(undo)
      await expect(position).toHaveValue('10')
      await expect(replacement).toHaveCSS('object-position', '10% 73%')
      await expect(review.getByText(/The last focus copy was undone/)).toBeVisible()
      await closeCompare()
      await compare('Workshop cover')
      await activate(copy)
      await closeCompare()
      await activate(button(review, 'Replace 4 selected locations'))
      await expect(media).toBeHidden()
      await expect(photo('cover-photo')).toHaveCSS('object-position', '100% 40%')
      await expect(photo('focus-copy')).toHaveCSS('object-position', '100% 73%')
      await expect(photo('focus-manual')).toHaveCSS('object-position', '0% 34%')
      await expect(photo('focus-other-axis')).toHaveCSS('object-position', '28% 62%')
      await expect(photo('focus-unselected')).toHaveAttribute('src', src)
      await expect(photo('focus-unselected')).toHaveCSS('object-position', '25% 15%')
      if (touch) {
        await activate(button(page, 'Desktop'))
        await expect(photo('focus-copy')).toHaveCSS('object-position', '10% 73%')
      }
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect.poll(async () => (await snapshot(page)).doc).toEqual(before.doc)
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
      const guide = review.getByRole('slider', { name: /^New image crop guide/ })
      await activate(review.getByText('Show crop on the full image', { exact: true }))
      await expect(guide).toHaveAttribute('aria-orientation', axis)
      const guidedFocus = await focus.inputValue()
      await expect(guide).toHaveAttribute('aria-valuenow', guidedFocus)
      expect(await snapshot(page)).toEqual(before)
      await activate(nextFrame)
      await expect(review.getByRole('heading', { name: /^Secondary workshop photo/ })).toBeVisible()
      await expect(nextFrame).toBeDisabled()
      await expect(overlay).toHaveAttribute('aria-pressed', 'true')
      await shot(page, info, touch ? 'navigate-frames-320' : 'navigate-frames-desktop')
      const unframed = review.getByRole('listitem').filter({ hasText: 'Secondary workshop photo' })
      await expect(surface).not.toHaveAttribute('data-crop-pan', /[xy]/)
      await expect(focus).toBeHidden()
      await expect(guide).toBeHidden()
      await activate(previousFrame)
      await expect(replacement).toHaveCSS('object-position', adjusted)
      await expect(guide).toBeVisible()
      await expect(guide).toHaveAttribute('aria-valuenow', guidedFocus)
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

test('usage preview and canvas return preserve the workspace device and paged location search', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 760 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage')
  const canvas = page.locator('.sigil-canvas-iframe')
  await page.locator('.sigil-viewport-width-trigger').press('Enter')
  const widthField = page.getByRole('spinbutton', { name: 'Width (px)' })
  await widthField.fill('430')
  await widthField.press('Enter')
  await expect(button(page, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
  const cover = canvas.contentFrame().locator('[data-sigil-id="cover-photo"]')
  const width = await canvas.evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth)
  expect(width).toBe(430)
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

  await button(media, 'View 16 image locations').press('Enter')
  await search.fill('ink archive')
  await button(media, 'Next page').press('Enter')
  await previewButton('Archive print 13').press('Enter')
  await button(region, 'Show on Desktop canvas').press('Enter')
  await expect(media).toBeHidden()
  await expect.poll(async () => (await snapshot(page)).selected).toBe('archive-photo-12')
  await expect(button(page, 'Desktop')).toHaveAttribute('aria-pressed', 'true')
  const previousUsage = button(page, 'Previous image location')
  const nextUsage = button(page, 'Next image location')
  await previousUsage.press('Enter')
  await expect(previousUsage).toBeFocused()
  await expect.poll(async () => (await snapshot(page)).selected).toBe('archive-photo-11')
  await expect(button(page, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
  await expect
    .poll(() => canvas.evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth))
    .toBe(width)
  await nextUsage.press('Enter')
  await expect(nextUsage).toBeFocused()
  await expect.poll(async () => (await snapshot(page)).selected).toBe('archive-photo-12')
  await expect(button(page, 'Desktop')).toHaveAttribute('aria-pressed', 'true')

  const returnToLocations = button(page, 'Return to image locations')
  const review = page.getByRole('dialog', { name: 'Image locations', exact: true })
  const restoredSearch = review.getByRole('searchbox', {
    name: 'Search sections, layers, or alternative text',
  })
  await returnToLocations.press('Enter')
  await expect(restoredSearch).toHaveValue('ink archive')
  await expect(review.getByText('13–15 of 15 locations')).toBeVisible()
  const restoredLocation = button(
    review.getByRole('listitem').filter({ hasText: 'Archive print 13' }),
    'Show on Desktop canvas',
  )
  await expect(restoredLocation).toBeFocused()
  expect(await canvas.evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth)).toBe(
    width,
  )
  expect(await snapshot(page)).toEqual({ ...before, selected: 'archive-photo-12' })

  await restoredLocation.press('Enter')
  await expect(review).toBeHidden()
  const replacement = new URL((await cover.getAttribute('src'))!, page.url())
  replacement.searchParams.set('archive-variant', '1')
  await page.evaluate((src) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('archive-photo-12', { attributes: { src } })
  }, replacement.href)
  const edited = await snapshot(page)
  await returnToLocations.press('Enter')
  await expect(restoredSearch).toHaveValue('ink archive')
  await expect(restoredSearch).toBeFocused()
  await expect(review.getByText('13–14 of 14 locations')).toBeVisible()
  await expect(review.getByText('Archive print 13', { exact: true })).toHaveCount(0)
  expect(await snapshot(page)).toEqual(edited)
  await restoredSearch.press('Escape')
  await expect(review).toBeHidden()
  await expect(button(page, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
  expect(errors.filter((error) => error !== sandboxMessage)).toEqual([])
})

test.describe('320 px 素材位置巡覽', () => {
  test.use({ viewport: { width: 320, height: 760 }, hasTouch: true })

  test('直接巡覽畫布上的圖片使用位置並略過已換圖的位置', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?image-width&asset-usage')
    const cover = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="cover-photo"]')
    const src = (await cover.getAttribute('src'))!
    await page.evaluate((src) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.insert(engine.getTree().id, {
        id: 'mobile-proof',
        type: 'image',
        name: 'Mobile proof',
        attributes: { src, alt: 'Mobile printing sample' },
        hiddenOn: ['desktop', 'tablet'],
      })
      engine.insert(engine.getTree().id, {
        id: 'desktop-proof',
        type: 'image',
        name: 'Desktop proof',
        attributes: { src, alt: 'Desktop printing sample' },
        hiddenOn: ['mobile', 'tablet'],
      })
      engine.select('cover-photo')
    }, src)
    const before = await snapshot(page)
    const actions = page.getByRole('toolbar', { name: 'Component actions' })
    await button(actions, 'Replace image').tap()
    const media = page.getByRole('dialog', { name: 'Media library', exact: true })
    await button(media, 'View full image Printmaking photo').tap()
    await button(media, 'View 3 image locations').tap()
    await button(media, 'Show on Desktop canvas').first().tap()
    await expect(media).toBeHidden()
    await expect.poll(async () => (await snapshot(page)).selected).toBe('cover-photo')
    const previous = button(page, 'Previous image location')
    const next = button(page, 'Next image location')
    await expect(previous).toHaveAttribute('aria-disabled', 'true')
    await next.tap()
    await expect(next).toBeFocused()
    await expect.poll(async () => (await snapshot(page)).selected).toBe('mobile-proof')
    await expect(button(page, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
    expect((await snapshot(page)).doc).toEqual(before.doc)
    const replacement = new URL(src, page.url())
    replacement.searchParams.set('usage-location', 'changed')
    await page.evaluate((src) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('mobile-proof', { attributes: { src } })
    }, replacement.href)
    const changed = await snapshot(page)
    await previous.tap()
    await expect.poll(async () => (await snapshot(page)).selected).toBe('cover-photo')
    await next.tap()
    await expect.poll(async () => (await snapshot(page)).selected).toBe('desktop-proof')
    await expect(button(page, 'Desktop')).toHaveAttribute('aria-pressed', 'true')
    await expect(next).toHaveAttribute('aria-disabled', 'true')
    const visit = page.locator('.sigil-image-location-visit')
    await expect(visit.getByRole('status')).toHaveText('3 of 3 locations · Desktop proof')
    expect(await visit.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('image-location-navigation-320.png') })
    await button(page, 'Return to image locations').tap()
    const review = page.getByRole('dialog', { name: 'Image locations', exact: true })
    const restored = review.getByRole('listitem').filter({ hasText: 'Desktop proof' })
    await expect(button(restored, 'Show on Desktop canvas')).toBeFocused()
    expect((await snapshot(page)).doc).toEqual(changed.doc)
    expect(errors.filter((error) => error !== sandboxMessage)).toEqual([])
  })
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

for (const studio of [true, false]) {
  test.describe(studio ? '桌面 Studio 素材圖源' : '320px SDK 素材圖源', () => {
    test.use({ viewport: { width: studio ? 1360 : 320, height: 820 }, hasTouch: !studio })

    test('依裝置篩選素材位置，沿用繼承圖源和平板圖的手機預覽', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const label = (zh: string, en: string) => (studio ? zh : en)
      const activate = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&asset-usage')
      const artwork = new URL(
        '../examples/laravel/public/workshop-printmaking.webp',
        import.meta.url,
      ).pathname
      const shared = new URL('/@fs' + artwork, page.url()).href
      const another = shared + '?alternate=1'
      await page.evaluate(
        ({ shared, another, tablet, mobile, studio }) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, {
            children: [
              {
                id: 'all-widths',
                type: 'image',
                name: 'Shared photo',
                attributes: { src: shared },
              },
              {
                id: 'inherited-picture',
                type: 'section',
                tagName: 'picture',
                attributes: { 'data-mobile-picture': 'v1' },
                children: [
                  {
                    id: 'tablet-only-source',
                    type: 'section',
                    tagName: 'source',
                    attributes: { 'data-mobile-image': 'v1', media: tablet, srcset: shared },
                  },
                  {
                    id: 'inherited-cover',
                    type: 'image',
                    name: 'Inherited on phone',
                    attributes: { src: another },
                  },
                ],
              },
              {
                id: 'mobile-picture',
                type: 'section',
                tagName: 'picture',
                attributes: { 'data-mobile-picture': 'v1' },
                children: [
                  {
                    id: 'different-mobile-image',
                    type: 'section',
                    tagName: 'source',
                    attributes: { 'data-mobile-image': 'v1', media: mobile, srcset: another },
                  },
                  {
                    id: 'different-on-mobile',
                    type: 'image',
                    name: 'Different on phone',
                    attributes: { src: shared },
                  },
                ],
              },
              {
                id: 'hidden-on-mobile',
                type: 'section',
                hiddenOn: ['mobile'],
                children: [
                  {
                    id: 'hidden-image',
                    type: 'image',
                    name: 'Hidden on phone',
                    attributes: { src: shared },
                  },
                ],
              },
              {
                id: 'unknown-density',
                type: 'image',
                name: 'Custom source',
                attributes: { src: shared, srcset: another + ' 2x' },
              },
            ],
          })
          if (!studio) engine.select('all-widths')
        },
        {
          shared,
          another,
          tablet: responsiveImageSourceMedia.tablet,
          mobile: responsiveImageSourceMedia.mobile,
          studio,
        },
      )
      const iframe = page.locator('.sigil-canvas-iframe')
      await expect(
        iframe.contentFrame().locator('[data-sigil-id="inherited-cover"]'),
      ).toBeAttached()
      const readWidth = () =>
        iframe.evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth)
      const originalWidth = await readWidth()
      if (studio) await activate(page.getByTitle('插入圖片至頁尾', { exact: true }))
      else
        expect(
          await page.evaluate(() =>
            (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('insert-image-here'),
          ),
        ).toBe(true)
      const media = page.getByRole('dialog', {
        name: label('插入圖片至頁尾', 'Insert image here'),
        exact: true,
      })
      await activate(
        media.getByRole('tab', { name: label('本頁圖片', 'Page images'), exact: true }),
      )
      await activate(button(media, label('查看位置 Shared photo', 'View locations Shared photo')))
      const select = (dialog: Locator) =>
        dialog.getByRole('combobox', {
          name: label('顯示裝置', 'Display device'),
          exact: true,
        })
      const list = (dialog: Locator) =>
        dialog.getByRole('list', {
          name: label('圖片使用位置', 'Image locations'),
          exact: true,
        })
      const named = (dialog: Locator, name: string) =>
        list(dialog).getByRole('listitem').filter({ hasText: name })
      await expect(list(media).getByRole('listitem')).toHaveCount(5)
      await select(media).selectOption('mobile')
      await expect(list(media).getByRole('listitem')).toHaveCount(2)
      await expect(named(media, 'Inherited on phone')).toBeVisible()
      await expect(named(media, 'Shared photo')).toBeVisible()
      await expect(
        media.getByText(/另有 1 處需預覽|Device usage is unknown for 1 other/),
      ).toBeVisible()
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('image-location-device-filter.png'),
          animations: 'disabled',
        })
      }

      await activate(
        button(named(media, 'Inherited on phone'), label('預覽所在版面', 'Preview in layout')),
      )
      const preview = media.getByRole('region', { name: label('圖片所在版面', 'Image in layout') })
      await expect(button(preview, label('在手機畫布定位', 'Show on Mobile canvas'))).toBeVisible()
      await expect
        .poll(() => paintedImage(preview.locator('iframe'), 'inherited-cover'))
        .toMatchObject({ viewport: studio ? 375 : originalWidth, url: shared })
      await expect(button(preview, label('更換平板圖', 'Replace tablet image'))).toBeVisible()
      await expect(button(preview, label('更換手機圖', 'Replace mobile image'))).toHaveCount(0)
      await activate(button(preview, label('返回使用位置', 'Back to locations')))
      await expect(select(media)).toHaveValue('mobile')
      await activate(
        button(
          named(media, 'Inherited on phone'),
          label('在手機畫布定位', 'Show on Mobile canvas'),
        ),
      )
      await expect(media).toBeHidden()
      const previous = button(page, label('上一處圖片位置', 'Previous image location'))
      await activate(previous)
      await expect(iframe.contentFrame().locator('[data-sigil-id="all-widths"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await activate(button(page, label('返回圖片使用位置', 'Return to image locations')))
      const review = page.getByRole('dialog', {
        name: label('圖片使用位置', 'Image locations'),
        exact: true,
      })
      await expect(select(review)).toHaveValue('mobile')
      await expect(
        button(named(review, 'Shared photo'), label('在手機畫布定位', 'Show on Mobile canvas')),
      ).toBeFocused()
      await expect.poll(readWidth).toBe(originalWidth)
      await select(review).selectOption('tablet')
      await expect(list(review).getByRole('listitem')).toHaveCount(4)
      await expect(named(review, 'Hidden on phone')).toBeVisible()
      await select(review).selectOption('desktop')
      await expect(list(review).getByRole('listitem')).toHaveCount(3)
      await expect(named(review, 'Inherited on phone')).toHaveCount(0)

      await select(review).selectOption('mobile')
      await activate(
        button(named(review, 'Inherited on phone'), label('預覽所在版面', 'Preview in layout')),
      )
      const layout = review.getByRole('region', { name: label('圖片所在版面', 'Image in layout') })
      await activate(button(layout, label('更換平板圖', 'Replace tablet image')))
      const picker = page.getByRole('dialog', {
        name: label('媒體庫', 'Media library'),
        exact: true,
      })
      await activate(
        picker.getByRole('tab', { name: label('本頁圖片', 'Page images'), exact: true }),
      )
      await activate(button(picker, 'Inherited on phone'))
      await expect(picker).toBeHidden()
      await expect(
        iframe.contentFrame().locator('[data-sigil-id="tablet-only-source"]'),
      ).toHaveAttribute('srcset', another)
      await activate(button(page, label('返回圖片使用位置', 'Return to image locations')))
      await expect(select(review)).toHaveValue('mobile')
      await expect(list(review).getByRole('listitem')).toHaveCount(1)
      await expect(named(review, 'Shared photo')).toBeVisible()
      await expect.poll(readWidth).toBe(originalWidth)
      expect(errors.filter((error) => error !== sandboxMessage)).toEqual([])
    })

    test('從素材使用位置直接更換指定的平板圖源', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const label = (zh: string, en: string) => (studio ? zh : en)
      const activate = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const src = 'https://placehold.co/200x120.png'
      const candidate = 'https://placehold.co/320x180.png'
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&asset-usage')
      await page.evaluate(
        async ({ src, candidate, tablet, mobile, studio }) => {
          const app = (window as unknown as { __sigil: SigilEditor }).__sigil
          app.engine.update(app.engine.getTree().id, {
            children: [
              {
                id: 'shared-picture',
                type: 'section',
                tagName: 'picture',
                attributes: { 'data-mobile-picture': 'v1' },
                children: [
                  {
                    id: 'phone-source',
                    type: 'section',
                    tagName: 'source',
                    attributes: { 'data-mobile-image': 'v1', media: mobile, srcset: src },
                  },
                  {
                    id: 'tablet-source',
                    type: 'section',
                    tagName: 'source',
                    attributes: { 'data-mobile-image': 'v1', media: tablet, srcset: src },
                  },
                  {
                    id: 'shared-cover',
                    type: 'image',
                    name: 'Shared cover',
                    attributes: { src, alt: 'Keep this description' },
                  },
                ],
              },
              {
                id: 'locked-cover',
                type: 'image',
                name: 'Locked cover',
                locked: true,
                attributes: { src },
              },
              {
                id: 'candidate-cover',
                type: 'image',
                name: 'Replacement photo',
                attributes: { src: candidate },
              },
            ],
          })
          if (!studio) app.engine.select('candidate-cover')
        },
        {
          src,
          candidate,
          tablet: responsiveImageSourceMedia.tablet,
          mobile: responsiveImageSourceMedia.mobile,
          studio,
        },
      )
      const iframe = page.locator('.sigil-canvas-iframe')
      const width = () =>
        iframe.evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth)
      const originalWidth = await width()
      const picture = iframe.contentFrame().locator('[data-sigil-id="shared-picture"]')
      await expect(picture).toBeAttached()
      if (studio) await activate(page.getByTitle('插入圖片至頁尾', { exact: true }))
      else
        expect(
          await page.evaluate(() =>
            (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('insert-image-here'),
          ),
        ).toBe(true)
      const library = page.getByRole('dialog', {
        name: label('插入圖片至頁尾', 'Insert image here'),
        exact: true,
      })
      await expect(library).toBeVisible()
      await activate(
        library.getByRole('tab', { name: label('本頁圖片', 'Page images'), exact: true }),
      )
      await activate(button(library, label('查看位置 Shared cover', 'View locations Shared cover')))
      const choices = (dialog: Locator) =>
        dialog.getByRole('listitem').filter({ hasText: 'Shared cover' })
      const locked = library.getByRole('listitem').filter({ hasText: 'Locked cover' })
      await expect(locked.locator('[data-media-location-replace]')).toHaveCount(0)
      await activate(choices(library).locator('summary'))
      const replaceTablet = (dialog: Locator) =>
        button(dialog, label('更換平板圖', 'Replace tablet image'))
      await expect(replaceTablet(choices(library))).toBeVisible()
      if (info.project.name === 'chromium') {
        await replaceTablet(choices(library)).scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('media-location-replace.png'),
          animations: 'disabled',
        })
      }
      await activate(replaceTablet(choices(library)))
      const picker = page.getByRole('dialog', {
        name: label('媒體庫', 'Media library'),
        exact: true,
      })
      await expect(library).toBeHidden()
      await expect(picker).toBeVisible()
      await expect.poll(width).toBe(768)
      await page.keyboard.press('Escape')
      const back = button(page, label('返回圖片使用位置', 'Return to image locations'))
      await activate(back)
      const review = page.getByRole('dialog', {
        name: label('圖片使用位置', 'Image locations'),
        exact: true,
      })
      await expect(replaceTablet(choices(review))).toBeFocused()
      await expect.poll(width).toBe(originalWidth)

      await activate(button(choices(review), label('預覽所在版面', 'Preview in layout')))
      const layout = review.getByRole('region', { name: label('圖片所在版面', 'Image in layout') })
      await activate(layout.locator('.sigil-media-replacement-options summary'))
      await activate(replaceTablet(layout))
      await expect(picker).toBeVisible()
      await activate(
        picker.getByRole('tab', { name: label('本頁圖片', 'Page images'), exact: true }),
      )
      await activate(button(picker, 'Replacement photo'))
      await expect(picker).toBeHidden()
      await expect(picture.locator('[data-sigil-id="tablet-source"]')).toHaveAttribute(
        'srcset',
        candidate,
      )
      await expect(picture.locator('[data-sigil-id="phone-source"]')).toHaveAttribute('srcset', src)
      await expect(picture.locator('img')).toHaveAttribute('src', src)
      await expect(picture.locator('img')).toHaveAttribute('alt', 'Keep this description')
      await activate(back)
      await expect(review).toBeVisible()
      await expect(replaceTablet(choices(review))).toHaveCount(0)
      await expect.poll(width).toBe(originalWidth)
      await page.keyboard.press('Escape')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      )
      await expect(picture.locator('[data-sigil-id="tablet-source"]')).toHaveAttribute(
        'srcset',
        src,
      )
      expect(errors.filter((error) => error !== sandboxMessage)).toEqual([])
    })
  })
}

for (const width of [320, 1360]) {
  test.describe(`${width}px 素材位置描述`, () => {
    test.use({ viewport: { width, height: 810 }, hasTouch: width === 320 })

    test('批次更新同一素材的各處描述後返回原使用位置', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const frame = page.frameLocator('.sigil-canvas-iframe')
      const cover = frame.locator('img[data-sigil-id="activity-image"]')
      await expect(cover).toHaveJSProperty('naturalWidth', 1200)
      const src = (await cover.getAttribute('src'))!
      const draft = imagesForReview(src)
      draft.root.children = [
        {
          id: 'activity-image',
          type: 'image',
          name: '桌面封面',
          attributes: { src, alt: '原始活動照片' },
        },
        {
          id: 'phone-picture',
          type: 'section',
          tagName: 'picture',
          attributes: { 'data-mobile-picture': 'v1' },
          children: [
            {
              id: 'phone-source',
              type: 'section',
              tagName: 'source',
              attributes: {
                'data-mobile-image': 'v1',
                media: responsiveImageSourceMedia.mobile,
                srcset: src,
              },
            },
            {
              id: 'phone-cover',
              type: 'image',
              name: '手機封面',
              attributes: { src: src + '#fallback' },
            },
          ],
        },
        {
          id: 'other-cover',
          type: 'image',
          name: '其他封面',
          attributes: { src: src + '#another', alt: '另一張照片的描述' },
        },
        ...Array.from({ length: 12 }, (_, index) => ({
          id: `proof-${index}`,
          type: 'image',
          name: `印刷色票 ${index + 1}`,
          attributes: { src, alt: `色票 ${index + 1}` },
        })),
      ]
      await page.evaluate(
        (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
        draft,
      )
      await page.reload()
      const use = (control: Locator) => (width === 320 ? control.tap() : control.press('Enter'))
      if (width === 320) await use(button(page, '更多工具'))
      await use(
        width === 320
          ? button(page, '插入圖片至頁尾')
          : page.getByTitle('插入圖片至頁尾', { exact: true }),
      )
      const media = page.getByRole('dialog', { name: '插入圖片至頁尾', exact: true })
      const catalogFilter = media.getByRole('combobox', { name: '本頁使用情況' })
      await catalogFilter.selectOption('used')
      await use(button(media, '查看位置 工作坊版畫照片'))
      const locationSearch = media.getByRole('searchbox', {
        name: '搜尋區段、圖層或替代文字',
      })
      await locationSearch.fill('封面')
      const edit = button(media, '編輯各處圖片描述')
      await use(edit)
      const audit = page.getByRole('dialog', { name: '素材使用位置的描述', exact: true })
      await expect(audit.getByText('工作坊版畫照片', { exact: true })).toBeVisible()
      const imageList = audit.getByRole('listbox', { name: '頁面圖片' })
      await expect(imageList.getByRole('option')).toHaveCount(14)
      const alt = audit.getByRole('textbox', { name: '替代文字', exact: true })
      const search = audit.getByRole('searchbox', { name: '搜尋圖片' })
      await search.fill('封面')
      await expect(imageList.getByRole('option')).toHaveCount(2)
      await imageList.getByRole('option', { name: /手機封面/ }).click()
      await expect(audit.locator('.sigil-alt-current img')).toHaveAttribute('src', src)
      await alt.fill('版畫紙張的近照')
      await imageList.getByRole('option', { name: /桌面封面/ }).click()
      await alt.fill('學員在桌邊整理版畫')
      await use(button(audit, '核對草稿（2）'))
      const drafts = audit.getByRole('region', { name: '核對圖片描述草稿' })
      await expect(drafts.getByRole('checkbox')).toHaveCount(2)
      const phone = frame.locator('img[data-sigil-id="phone-cover"]')
      await expect(cover).toHaveAttribute('alt', '原始活動照片')
      expect(await phone.getAttribute('alt')).toBeNull()
      if (width === 320 && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('description-drafts-from-asset-320.png'),
          animations: 'disabled',
        })
      await use(button(drafts, '套用所選描述'))
      await expect(cover).toHaveAttribute('alt', '學員在桌邊整理版畫')
      await expect(phone).toHaveAttribute('alt', '版畫紙張的近照')
      await expect(frame.locator('img[data-sigil-id="other-cover"]')).toHaveAttribute(
        'alt',
        '另一張照片的描述',
      )
      await use(button(audit, '完成'))
      await expect(audit).toBeHidden()
      await expect(edit).toBeFocused()
      await expect(locationSearch).toHaveValue('封面')
      const locations = media.getByRole('list', { name: '圖片使用位置' })
      await expect(locations).toContainText('版畫紙張的近照')
      await expect(locations).toContainText('學員在桌邊整理版畫')
      await locationSearch.fill('')
      await use(button(media, '下一頁'))
      await expect(locations).toContainText('印刷色票 12')
      await use(edit)
      await use(button(audit, '完成'))
      await expect(edit).toBeFocused()
      await expect(locations.getByRole('listitem')).toHaveCount(2)
      await expect(locations).toContainText('印刷色票 12')
      await use(button(media, '返回搜尋結果'))
      await expect(catalogFilter).toHaveValue('used')
      await page.keyboard.press('Escape')
      await expect(media).toBeHidden()
      const undo = button(page, '復原')
      if (!(await undo.isVisible())) await use(button(page, '更多工具'))
      await use(undo)
      await expect(cover).toHaveAttribute('alt', '原始活動照片')
      expect(await phone.getAttribute('alt')).toBeNull()
      await expect(undo).toBeDisabled()
      expect(errors).toEqual([])
    })
  })
}

test.describe('320px 觸控 Studio', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })
  test('從頁尾插入圖片的素材庫定位並返回圖片使用位置', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/activity/')
    const img = page
      .frameLocator('.sigil-canvas-iframe')
      .locator('img[data-sigil-id="activity-image"]')
    await expect(img).toHaveJSProperty('naturalWidth', 1200)
    await button(page, '更多工具').tap()
    await button(page, '插入圖片至頁尾').tap()
    const media = page.getByRole('dialog', { name: '插入圖片至頁尾', exact: true })
    await button(media, '查看位置 工作坊版畫照片').tap()
    const locate = (dialog: Locator) => dialog.getByRole('button', { name: /^在.+畫布定位$/ })
    await locate(media).tap()
    await expect(media).toBeHidden()
    await expect(img).toHaveAttribute('data-sigil-selected', '1')
    await button(page, '返回圖片使用位置').tap()
    const review = page.getByRole('dialog', { name: '圖片使用位置', exact: true })
    await expect(review.getByRole('heading', { name: '工作坊版畫照片' })).toBeVisible()
    await expect(locate(review)).toBeFocused()
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('studio-image-locations-320.png'),
        animations: 'disabled',
      })
    await button(review, '關閉').tap()
    await expect(review).toBeHidden()
    expect(errors).toEqual([])
  })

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
