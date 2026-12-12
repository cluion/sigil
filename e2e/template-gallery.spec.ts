import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { SigilEditor } from '@cluion/sigil'
import { responsiveImageSourceMedia, type HistoryEngine } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'
import { enforcedPolicy } from './security-policy'

test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const sandboxDenial =
  "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."

function button(root: Page | Locator, name: string) {
  return root.getByRole('button', { name, exact: true })
}

async function openLibraryForSelection(page: Page, use: (control: Locator) => Promise<void>) {
  const toolbar = page.getByRole('toolbar', { name: 'Component actions' })
  await expect(toolbar).toBeVisible()
  const insert = button(toolbar, 'Add block here')
  if (!(await insert.isVisible())) await use(button(toolbar, 'More component actions'))
  await use(insert)
}

function snapshot(page: Page) {
  return page.evaluate(() => {
    const editor = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
    return {
      document: editor.toJSON(),
      selection: editor.engine.getSelection(),
      history: editor.engine.getHistory(),
    }
  })
}

async function photoPixels(photo: Locator) {
  return photo.evaluate((el: HTMLCanvasElement | HTMLImageElement) => {
    const canvas = document.createElement('canvas')
    canvas.width = 'naturalWidth' in el ? el.naturalWidth : el.width
    canvas.height = 'naturalHeight' in el ? el.naturalHeight : el.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height)
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    const regions = Array.from({ length: 16 }, () => [0, 0, 0, 0])
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const region =
          regions[Math.floor((y * 4) / canvas.height) * 4 + Math.floor((x * 4) / canvas.width)]!
        const index = (y * canvas.width + x) * 4
        for (let channel = 0; channel < 3; channel++) region[channel]! += pixels[index + channel]!
        region[3]!++
      }
    }
    return regions.flatMap(([r, g, b, count]) => [r! / count!, g! / count!, b! / count!])
  })
}

function difference(a: number[], b: number[]) {
  return a.reduce((sum, n, i) => sum + Math.abs(n - b[i]!), 0) / a.length
}

async function shot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('template-gallery-' + name, {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
}

for (const width of [375, 1440]) {
  test.describe(`${width} px 範本同步閱讀`, () => {
    test.use({ viewport: { width, height: 820 }, hasTouch: width === 375 })
    const read = (pane: Locator) =>
      pane.evaluate((view) => {
        const frame = view.querySelector('iframe')!
        const inner = frame.contentDocument!
        const line = frame.clientHeight / 4
        const heading = inner.elementFromPoint(frame.clientWidth / 2, line)?.closest('h2')
        const rect = heading?.getBoundingClientRect()
        return {
          label: heading?.textContent,
          fraction: rect ? (line - rect.top) / rect.height : 0,
          offset: inner.scrollingElement!.scrollTop,
        }
      })
    const scrollSample = (pane: Locator, label: string, fraction: number) =>
      pane.evaluate(
        (view, { label, fraction }) => {
          const frame = view.querySelector('iframe')!
          const doc = frame.contentDocument!
          const scroller = doc.scrollingElement!
          const heading = [...doc.querySelectorAll('h2')].find((el) => el.textContent === label)!
          const rect = heading.getBoundingClientRect()
          scroller.scrollTop += rect.top + rect.height * fraction - frame.clientHeight / 4
        },
        { label, fraction },
      )
    async function expectReading(pane: Locator, label: string, fraction: number) {
      await expect.poll(async () => (await read(pane)).label).toBe(label)
      await expect
        .poll(async () => Math.abs((await read(pane)).fraction - fraction))
        .toBeLessThan(0.04)
    }
    test('同步比對不同範本中的共同段落與錨點', async ({ page }, info) => {
      const use = (control: Locator) => (width === 375 ? control.tap() : control.press('Enter'))
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&templates&reading-templates')
      const panel = page.locator('.sigil-blocks-panel')
      await use(button(panel, 'Template gallery'))
      const before = await snapshot(page)
      await use(button(panel, 'Preview Studio guide'))
      const dialog = page.getByRole('dialog', { name: 'Block preview', exact: true })
      await use(button(dialog, 'Compare templates'))
      const viewport = (name: string) =>
        dialog
          .getByRole('region', { name, exact: true, includeHidden: true })
          .getByRole('region', { name: 'Scroll preview content', exact: true, includeHidden: true })
      const primary = viewport('Selected version')
      const secondary = viewport('Comparison version')
      const sync = button(dialog, 'Sync scrolling')
      const missing = dialog.getByText('No matching content at this position.', { exact: true })
      const views = dialog.getByRole('group', { name: 'View versions', exact: true })
      const compact = width === 375
      const slot = (pane: Locator) =>
        pane.evaluate((el) => {
          const frame = el.getBoundingClientRect()
          const comparison = el.closest('.sigil-block-preview-panes')!.getBoundingClientRect()
          return [
            frame.left - comparison.left,
            frame.top - comparison.top,
            frame.width,
            frame.height,
          ]
        })
      const scrollToHeading = (pane: Locator, label: string) =>
        pane.evaluate((view, text) => {
          const frame = view.querySelector('iframe')!
          const doc = frame.contentDocument!
          const heading = [...doc.querySelectorAll('h2')].find((el) => el.textContent === text)!
          const rect = heading.getBoundingClientRect()
          const scale = frame.getBoundingClientRect().width / frame.clientWidth
          const offset = doc.scrollingElement!.scrollTop + rect.top
          view.scrollTop = (offset + rect.height * 0.35 - frame.clientHeight / 4) * scale
        }, label)
      async function reach(left: string, right: string) {
        await expect
          .poll(async () => {
            const [a, b] = await Promise.all([read(primary), read(secondary)])
            return a.label === left && b.label === right && Math.abs(a.fraction - b.fraction) < 0.03
          })
          .toBe(true)
        await expect(missing).toBeHidden()
      }

      await expect(sync).toHaveAttribute('aria-pressed', 'false')
      if (compact) {
        await expect(button(views, 'Both')).toHaveAttribute('aria-pressed', 'true')
        await use(button(views, 'Selected'))
        await expect(
          dialog.getByRole('region', { name: 'Comparison version', exact: true }),
        ).toHaveCount(0)
      } else await expect(views).toHaveCount(0)
      await use(sync)
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      await expect(missing).toBeVisible()
      await scrollToHeading(primary, 'Workshop schedule')
      await reach('Workshop schedule', 'Workshop schedule')
      if (compact) {
        const selectedSlot = await slot(primary)
        await use(button(views, 'Comparison'))
        await expect(button(views, 'Comparison')).toHaveAttribute('aria-pressed', 'true')
        await expect(
          dialog.getByRole('region', { name: 'Selected version', exact: true }),
        ).toHaveCount(0)
        const otherSlot = await slot(secondary)
        for (const [index, measurement] of otherSlot.entries())
          expect(measurement).toBeCloseTo(selectedSlot[index]!, 2)
        await reach('Workshop schedule', 'Workshop schedule')
        await scrollToHeading(secondary, 'Reserve a place')
        await reach('Booking information', 'Reserve a place')
        await use(button(views, 'Selected'))
        await expect.poll(async () => (await read(primary)).label).toBe('Booking information')
        await use(button(views, 'Both'))
        await expect(
          dialog.getByRole('region', { name: 'Selected version', exact: true }),
        ).toBeVisible()
        await expect(
          dialog.getByRole('region', { name: 'Comparison version', exact: true }),
        ).toBeVisible()
        await reach('Booking information', 'Reserve a place')
        await scrollToHeading(primary, 'Workshop schedule')
        await reach('Workshop schedule', 'Workshop schedule')
      }
      await shot(page, info, 'synchronized-templates-' + width)
      const schedule = (await read(secondary)).offset
      await scrollToHeading(primary, 'Packing the studio')
      await expect.poll(async () => (await read(primary)).label).toBe('Packing the studio')
      await expect(missing).toBeVisible()
      expect((await read(secondary)).offset).toBe(schedule)

      await scrollToHeading(secondary, 'Reserve a place')
      await reach('Booking information', 'Reserve a place')
      const booking = (await read(secondary)).offset
      await use(sync)
      await expect(sync).toHaveAttribute('aria-pressed', 'false')
      await primary.press('Home')
      await expect.poll(async () => (await read(primary)).offset).toBe(0)
      expect((await read(secondary)).offset).toBe(booking)
      if (compact) {
        await use(button(views, 'Selected'))
        await page.setViewportSize({ width: 1152, height: 820 })
        await expect(views).toHaveCount(0)
        await expect(
          dialog.getByRole('region', { name: 'Selected version', exact: true }),
        ).toBeVisible()
        await expect(
          dialog.getByRole('region', { name: 'Comparison version', exact: true }),
        ).toBeVisible()
      }
      expect(await snapshot(page)).toEqual(before)
      expect(errors).toEqual([])
    })

    test('切換裝置時保留同一段，返回範本時接續各自的閱讀位置', async ({ page }, info) => {
      const use = (control: Locator) => (width === 375 ? control.tap() : control.press('Enter'))
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&templates&reading-templates')
      const panel = page.locator('.sigil-blocks-panel')
      await use(button(panel, 'Template gallery'))
      const before = await snapshot(page)
      const studio = button(panel, 'Preview Studio guide')
      await use(studio)
      const dialog = page.getByRole('dialog', { name: 'Block preview', exact: true })
      const viewport = dialog.getByRole('region', { name: 'Scroll preview content', exact: true })
      const next = button(dialog, 'Next result')
      const previous = button(dialog, 'Previous result')
      const desktop = button(dialog, 'Desktop')
      const mobile = button(dialog, 'Mobile')
      await use(desktop)
      await scrollSample(viewport, 'Booking information', 0.35)
      await expectReading(viewport, 'Booking information', 0.35)
      await use(mobile)
      await expect(viewport.locator('iframe')).toHaveCSS('width', '375px')
      await expectReading(viewport, 'Booking information', 0.35)
      await use(next)
      await expect(dialog.locator('.sigil-block-preview-label strong')).toHaveText('Visitor guide')
      await expect.poll(async () => (await read(viewport)).offset).toBe(0)
      await scrollSample(viewport, 'Reserve a place', 0.1)
      await expectReading(viewport, 'Reserve a place', 0.1)
      await use(desktop)
      await expectReading(viewport, 'Reserve a place', 0.1)
      await use(previous)
      await expectReading(viewport, 'Booking information', 0.35)
      await use(next)
      await expectReading(viewport, 'Reserve a place', 0.1)
      if (width === 375 && info.project.name === 'chromium') {
        const path = info.outputPath('resume-template-reading.png')
        await page.screenshot({ path, animations: 'disabled' })
        await info.attach('resume-template-reading', { path, contentType: 'image/png' })
      }
      await viewport.press('Home')
      await expect.poll(async () => (await read(viewport)).offset).toBe(0)
      await use(previous)
      await expectReading(viewport, 'Booking information', 0.35)
      await use(next)
      await expect.poll(async () => (await read(viewport)).offset).toBe(0)
      await use(button(dialog, 'Close'))
      await expect(studio).toBeFocused()
      expect(await snapshot(page)).toEqual(before)
      expect(errors).toEqual([])
    })

    test('比較開關保留兩欄各自的位置，選用另一版後從原段落繼續', async ({ page }, info) => {
      const use = (control: Locator) => (width === 375 ? control.tap() : control.press('Enter'))
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&templates&reading-templates')
      const panel = page.locator('.sigil-blocks-panel')
      await use(button(panel, 'Template gallery'))
      const before = await snapshot(page)
      await use(button(panel, 'Preview Studio guide'))
      const dialog = page.getByRole('dialog', { name: 'Block preview', exact: true })
      const readingPane = (host: Locator) =>
        host.getByRole('region', { name: 'Scroll preview content', exact: true })
      const comparison = dialog.getByRole('region', { name: 'Comparison version', exact: true })
      const primary = readingPane(
        dialog.getByRole('region', { name: 'Selected version', exact: true }),
      )
      const other = readingPane(comparison)
      const compare = button(dialog, 'Compare templates')
      await use(button(dialog, 'Desktop'))
      await scrollSample(readingPane(dialog), 'Booking information', 0.35)
      await use(compare)
      await expectReading(primary, 'Booking information', 0.35)
      await scrollSample(other, 'Reserve a place', 0.1)
      await expectReading(other, 'Reserve a place', 0.1)

      await use(compare)
      await expectReading(readingPane(dialog), 'Booking information', 0.35)
      await use(compare)
      await expectReading(primary, 'Booking information', 0.35)
      await expectReading(other, 'Reserve a place', 0.1)
      if (width === 375) {
        const views = dialog.getByRole('group', { name: 'View versions', exact: true })
        await use(button(views, 'Comparison'))
        await expectReading(other, 'Reserve a place', 0.1)
      }

      const choose = button(
        width === 375 ? dialog.locator('footer') : comparison,
        'Use this version',
      )
      await use(choose)
      await expect(dialog.locator('.sigil-block-preview-label strong')).toHaveText('Visitor guide')
      await expect(compare).toHaveAttribute('aria-pressed', 'false')
      await expect(dialog.locator('iframe')).toHaveCount(1)
      await expectReading(readingPane(dialog), 'Reserve a place', 0.1)
      expect(await snapshot(page)).toEqual(before)
      if (width === 375 && info.project.name === 'chromium') {
        const path = info.outputPath('choose-template-resumes-reading.png')
        await page.screenshot({ path, animations: 'disabled' })
        await info.attach('choose-template-resumes-reading', { path, contentType: 'image/png' })
      }

      await use(button(dialog, 'Insert block'))
      await expect(dialog).toBeHidden()
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(
        canvas.getByRole('heading', { name: 'Reserve a place', exact: true }),
      ).toHaveCount(1)
      await expect(canvas.getByRole('heading', { name: 'Booking information' })).toHaveCount(0)
      expect(errors).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px touch' : 'Desktop keyboard', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 820 }, hasTouch: touch })

    test('downloads a responsive template and imports an independent copy in another library', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto('/fixtures/viewport-sdk.html?sections&templates&gallery-cards&template-notes')
      const panel = page.locator('.sigil-blocks-panel')
      await panel.getByRole('searchbox').fill('Archive cover')
      await use(button(panel, 'Archive cover Template actions'))
      const downloaded = page.waitForEvent('download')
      await use(page.getByRole('menuitem', { name: 'Download template', exact: true }))
      const file = await downloaded
      expect(file.suggestedFilename()).toBe('sigil-Archive cover.sigil-template.json')
      const data = await readFile(await file.path())
      expect(JSON.parse(data.toString())).toMatchObject({
        format: 'sigil-template',
        version: 1,
        label: 'Archive cover',
        usageNote: 'Use for the orientation handoff.',
      })

      await page.goto('/fixtures/viewport-sdk.html?sections&templates')
      const before = await snapshot(page)
      const importer = button(panel, 'Import template')
      const dialog = page.getByRole('dialog', { name: 'Import template', exact: true })
      async function choose(buffer: Buffer) {
        const chosen = page.waitForEvent('filechooser')
        await use(importer)
        await (
          await chosen
        ).setFiles({ name: 'archive.sigil-template.json', mimeType: 'application/json', buffer })
      }

      await choose(Buffer.from(JSON.stringify({ ...JSON.parse(data.toString()), version: 2 })))
      await expect(panel.getByText('This template file version is unsupported.')).toBeVisible()
      await expect(dialog).toBeHidden()
      await choose(data)
      const name = dialog.getByRole('textbox', { name: 'Template name' })
      const category = dialog.getByRole('textbox', { name: 'Category' })
      await expect(name).toHaveValue('Archive cover')
      await expect(name).toBeFocused()
      await expect(category).toHaveValue('Archive')
      await expect(dialog.getByRole('textbox', { name: 'Usage note (optional)' })).toHaveValue(
        'Use for the orientation handoff.',
      )
      await use(button(dialog, 'Cancel'))
      await expect(importer).toBeFocused()
      expect(await snapshot(page)).toEqual(before)
      await expect(button(panel, 'Insert Archive cover')).toHaveCount(0)

      await choose(data)
      await name.fill('Portable exhibition cover')
      await category.fill('Shared designs')
      await shot(page, info, touch ? 'portable-import-320' : 'portable-import-desktop')
      await use(button(dialog, 'Import template'))
      await expect(dialog.getByRole('status')).toHaveText('Saved “Portable exhibition cover”.')
      await use(button(dialog, 'Show in block library'))
      const card = button(panel, 'Insert Portable exhibition cover')
      await expect(card).toBeFocused()
      expect(await snapshot(page)).toEqual(before)
      await panel.getByRole('searchbox').fill('orientation handoff')
      await expect(card).toBeVisible()
      await use(card)
      const picture = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('picture[data-mobile-picture]')
      await expect(picture.locator('source')).toHaveAttribute(
        'srcset',
        /unopened-exhibition-portrait/,
      )
      await expect(picture.locator('img')).toHaveAttribute('alt', 'Archived printmaking exhibition')
      await expect(picture).toHaveCSS('display', 'contents')
      expect(errors).toEqual([])
    })

    test('reviews a batch of template files and imports only the selected valid templates', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto('/fixtures/viewport-sdk.html?sections&templates')
      const before = await snapshot(page)
      const panel = page.locator('.sigil-blocks-panel')
      const importer = button(panel, 'Import template')
      const chooser = page.waitForEvent('filechooser')
      await use(importer)
      const file = (label: string, content: string, version = 1) => ({
        name: label + '.sigil-template.json',
        mimeType: 'application/json',
        buffer: Buffer.from(
          JSON.stringify({
            format: 'sigil-template',
            version,
            label,
            category: 'Festival',
            node: { id: 'note', type: 'text', tagName: 'p', content },
          }),
        ),
      })
      await (
        await chooser
      ).setFiles([
        file('Opening note', 'Join us at the opening.'),
        file('Visitor notice', 'Last admission at five.'),
        file('Member notice', 'Members enter at nine.'),
        file('Later version', 'Unsupported.', 2),
      ])

      const dialog = page.getByRole('dialog', { name: 'Import templates', exact: true })
      const status = dialog.getByRole('status')
      await expect(status).toHaveText('3 selected · 1 unavailable')
      await expect(dialog.getByText('This template file version is unsupported.')).toBeVisible()
      const first = dialog
        .getByRole('listitem')
        .filter({ hasText: 'Opening note.sigil-template.json' })
      await expect(
        first.getByText('Festival · Join us at the opening.', { exact: true }),
      ).toBeVisible()
      await use(first.getByText('Edit name and category', { exact: true }))
      await first.getByRole('textbox', { name: 'Template name' }).fill('Exhibition opening')
      await first.getByRole('textbox', { name: 'Category' }).fill('Exhibitions')
      await dialog.getByRole('checkbox', { name: 'Member notice' }).uncheck()
      await expect(status).toHaveText('2 selected · 1 unavailable')
      await shot(page, info, touch ? 'batch-import-320' : 'batch-import-desktop')
      await use(button(dialog, 'Import selected templates'))
      await expect(status).toHaveText('0 selected · 1 unavailable · Imported 2')
      await use(button(dialog, 'Show in block library'))
      await expect(dialog).toBeHidden()
      await expect(button(panel, 'Insert Exhibition opening')).toBeFocused()
      await expect(button(panel, 'Insert Visitor notice')).toBeVisible()
      await expect(button(panel, 'Insert Member notice')).toHaveCount(0)
      await expect(button(panel, 'Insert Later version')).toHaveCount(0)
      expect(await snapshot(page)).toEqual(before)
      expect(errors).toEqual([])
    })

    test('downloads a filtered template collection and restores it in another library', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto('/fixtures/viewport-sdk.html?sections&templates&gallery-cards&shared-heading')
      const beforeExport = await snapshot(page)
      const panel = page.locator('.sigil-blocks-panel')
      await use(button(panel, 'Template gallery'))
      const search = panel.getByRole('searchbox')
      const directExport = button(panel, 'Download collection')
      const fileActions = button(panel, 'Template files')
      const fileMenu = page.getByRole('menu', { name: 'Template files', exact: true })
      const menuExport = fileMenu.getByRole('menuitem', { name: 'Download collection' })
      const exporter = touch ? fileActions : directExport
      const exportDialog = page.getByRole('dialog', { name: 'Download collection' })
      async function openExport() {
        await use(exporter)
        if (touch) await use(menuExport)
      }
      if (touch) {
        await search.fill('Missing template')
        await expect(directExport).toBeHidden()
        await use(fileActions)
        await expect(menuExport).toBeDisabled()
        await page.keyboard.press('Escape')
        await expect(fileActions).toBeFocused()
      } else {
        await expect(fileActions).toBeHidden()
      }
      await search.fill('Exhibition card')
      if (touch) {
        await use(fileActions)
        await expect(fileMenu).toBeVisible()
        await page.setViewportSize({ width: 700, height: 820 })
        await expect(fileMenu).toBeHidden()
        await expect(directExport).toBeFocused()
        await page.setViewportSize({ width: 320, height: 820 })
        await expect(fileActions).toBeFocused()
      }
      await openExport()
      const selectAll = exportDialog.getByRole('checkbox', {
        name: 'Select all downloadable templates',
      })
      await expect(selectAll).toBeFocused()
      const cards = exportDialog.getByRole('checkbox', { name: 'Exhibition card', exact: true })
      await expect(cards).toHaveCount(2)
      await expect(cards.first()).toBeChecked()
      await expect(selectAll).toBeChecked()
      await expect(exportDialog.getByText(/Cut and ink a maple block/)).toBeVisible()
      await expect(
        exportDialog.getByText(/Late admission for the evening exhibition/),
      ).toBeVisible()
      await selectAll.uncheck()
      const save = button(exportDialog, 'Download selected templates')
      await expect(save).toBeDisabled()
      await cards.first().check()
      await expect(exportDialog.getByRole('status')).toHaveText('1 selected')
      await expect(selectAll).toHaveJSProperty('indeterminate', true)
      await use(button(exportDialog, 'Cancel'))
      await expect(exporter).toBeFocused()
      await expect(search).toHaveValue('Exhibition card')
      await search.fill('')
      await openExport()
      await exportDialog.getByRole('checkbox', { name: 'Archive cover' }).uncheck()
      await expect(exportDialog.getByRole('status')).toHaveText('2 selected')
      await shot(page, info, touch ? 'collection-export-320' : 'collection-export-desktop')
      const downloaded = page.waitForEvent('download')
      await use(save)
      const file = await downloaded
      expect(file.suggestedFilename()).toBe('sigil-templates.sigil-template-collection.json')
      const data = await readFile(await file.path())
      const collection = JSON.parse(data.toString())
      expect(collection).toMatchObject({ format: 'sigil-template-collection', version: 1 })
      expect(collection.templates.map(({ label }: { label: string }) => label)).toEqual([
        'Exhibition card',
        'Exhibition card',
      ])
      await expect(exporter).toBeFocused()
      expect(await snapshot(page)).toEqual(beforeExport)

      await page.goto('/fixtures/viewport-sdk.html?sections&templates')
      const beforeImport = await snapshot(page)
      const importer = button(panel, 'Import template')
      if (touch) {
        await use(button(panel, 'Template gallery'))
        await expect(importer).toBeHidden()
        await use(fileActions)
      }
      const chooser = page.waitForEvent('filechooser')
      await use(touch ? fileMenu.getByRole('menuitem', { name: 'Import template' }) : importer)
      await (
        await chooser
      ).setFiles({
        name: file.suggestedFilename(),
        mimeType: 'application/json',
        buffer: data,
      })
      const importDialog = page.getByRole('dialog', { name: 'Import templates' })
      await expect(importDialog.getByRole('status')).toHaveText('2 selected')
      await use(button(importDialog, 'Import selected templates'))
      await expect(importDialog.getByRole('status')).toHaveText('0 selected · Imported 2')
      await use(button(importDialog, 'Show in block library'))
      await expect(button(panel, 'Insert Exhibition card')).toHaveCount(2)
      expect(await snapshot(page)).toEqual(beforeImport)
      expect(errors).toEqual([])
    })
  })
}

test('keeps separate insertion copy for same-name templates and preserves it when changing destinations', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/fixtures/viewport-sdk.html?sections&templates&gallery-cards')
  const panel = page.locator('.sigil-blocks-panel')
  await button(panel, 'Template gallery').press('Enter')
  await panel.getByRole('searchbox').fill('Exhibition card')
  const start = panel.locator('[data-block-id="template:carving"].sigil-block-row')
  const before = await snapshot(page)
  await button(start, 'Preview Exhibition card').press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Block preview', exact: true })
  const toggle = button(dialog, 'Edit insertion copy')
  const copy = dialog.getByRole('region', { name: 'Copy for this insertion' })
  const field = copy.getByRole('textbox').first()
  const choice = dialog.getByRole('combobox', { name: 'Templates with this name' })
  await toggle.press('Enter')
  await expect(field).toHaveValue('Relief printing')
  await field.fill('Sunday relief printing')
  await field.press('Escape')
  await expect(toggle).toBeFocused()
  await expect(dialog).toBeVisible()
  await expect(copy).toBeHidden()
  await toggle.press('Enter')
  await expect(field).toHaveValue('Sunday relief printing')
  await choice.selectOption('template:evening')
  await expect(field).toHaveValue('Open studio')
  await field.fill('Evening print studio')
  await choice.selectOption('template:carving')
  await expect(field).toHaveValue('Sunday relief printing')
  await button(dialog, 'Compare variants').press('Enter')
  const selectedVersion = dialog.getByRole('region', { name: 'Selected version', exact: true })
  const comparedVersion = dialog.getByRole('region', { name: 'Comparison version', exact: true })
  await expect(
    selectedVersion.frameLocator('iframe').getByRole('heading', { name: 'Sunday relief printing' }),
  ).toBeVisible()
  await expect(
    comparedVersion.frameLocator('iframe').getByRole('heading', { name: 'Evening print studio' }),
  ).toBeVisible()
  await button(comparedVersion, 'Use this version').press('Enter')
  await expect(choice).toHaveValue('template:evening')
  await expect(field).toHaveValue('Evening print studio')

  await button(dialog, 'Choose insertion target').press('Enter')
  const picker = page.getByRole('dialog', { name: 'Choose insertion target', exact: true })
  await picker.getByRole('searchbox', { name: 'Search layers' }).fill('Evening session')
  await button(picker, 'Use this target').press('Enter')
  await expect(field).toHaveValue('Evening print studio')
  await button(dialog, 'Preview in page').press('Enter')
  const sample = dialog.frameLocator('iframe')
  await expect(sample.getByRole('heading', { name: 'Evening print studio' })).toBeVisible()
  await expect(sample.getByRole('heading', { name: 'Sunday relief printing' })).toHaveCount(0)
  await button(dialog, 'Before insertion').press('Enter')
  await expect(sample.getByRole('heading', { name: 'Evening print studio' })).toHaveCount(0)
  await button(dialog, 'After insertion').press('Enter')
  await expect(sample.getByRole('heading', { name: 'Evening print studio' })).toBeVisible()
  expect(await snapshot(page)).toEqual(before)
  await button(dialog, 'Insert block').press('Enter')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const sibling = frame.locator('[data-sigil-id="session-1"] + article')
  await expect(sibling.getByRole('heading', { name: 'Evening print studio' })).toBeVisible()
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px preview batch' : 'keyboard preview batch', () => {
    test.use({
      viewport: { width: touch ? 320 : 1360, height: touch ? 660 : 860 },
      hasTouch: touch,
    })

    test('compares the same batch on two devices through editing, page preview, and reload', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto(
        '/fixtures/viewport-sdk.html?sections&templates&gallery-cards&hide-carving-on-mobile&workspace-session=batch-compare',
      )
      const before = (await snapshot(page)).document
      const panel = page.locator('.sigil-blocks-panel')
      await use(button(panel, 'Template gallery'))
      await panel.getByRole('searchbox').fill('Exhibition card')
      await use(button(panel, 'Add in batch'))
      const batch = page.locator('dialog.sigil-block-batch-dialog')
      const selectAll = batch.getByRole('checkbox', { name: 'Select all results (2)' })
      if (touch) await selectAll.tap()
      else await selectAll.press('Space')
      await use(button(batch, 'Review block order'))
      await use(button(batch, 'Preview layout'))
      await use(button(batch, 'Tablet'))
      const compare = button(batch, 'Compare devices')
      await use(compare)
      await expect(compare).toHaveAttribute('aria-pressed', 'true')
      const tablet = batch.getByRole('region', { name: 'Tablet preview', exact: true })
      const mobile = batch.getByRole('region', { name: 'Mobile preview', exact: true })
      const comparison = batch.getByRole('combobox', { name: 'Comparison device' })
      await expect(comparison).toHaveValue('mobile')
      await expect(tablet.locator('iframe')).toHaveCSS('width', '768px')
      await expect(mobile.locator('iframe')).toHaveCSS('width', '375px')
      expect(await batch.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      const [a, b] = await Promise.all([tablet.boundingBox(), mobile.boundingBox()])
      if (touch) expect(b!.y).toBeGreaterThanOrEqual(a!.y + a!.height)
      else {
        expect(a!.y).toBe(b!.y)
        expect(b!.x).toBeGreaterThanOrEqual(a!.x + a!.width)
      }
      const chooseBlock = batch.getByRole('combobox', { name: 'Preview block' })
      const marked = '[data-sigil-batch-preview-current]'
      await expect(batch.getByText('This block is hidden on Mobile.')).toBeVisible()
      await expect(tablet.frameLocator('iframe').locator(marked)).toContainText('Relief printing')
      await expect(mobile.frameLocator('iframe').locator(marked)).toHaveCount(0)
      await chooseBlock.selectOption('1')
      for (const pane of [tablet, mobile])
        await expect(pane.frameLocator('iframe').locator(marked)).toContainText('Open studio')
      const sync = button(batch, 'Sync scrolling')
      await expect(sync).toHaveAttribute('aria-pressed', 'false')
      await use(sync)
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      if (touch) {
        const [toggle, selector, link] = await Promise.all([
          compare.boundingBox(),
          comparison.boundingBox(),
          sync.boundingBox(),
        ])
        expect(Math.abs(toggle!.y - link!.y)).toBeLessThan(0.5)
        expect(Math.abs(selector!.y - link!.y)).toBeLessThan(0.5)
        expect(Math.round(selector!.height)).toBeGreaterThanOrEqual(44)
        expect(Math.round((await chooseBlock.boundingBox())!.height)).toBeGreaterThanOrEqual(44)
        await shot(page, info, 'batch-compare-scroll-tools')
      }
      await use(button(batch, 'Edit this block'))
      const copy = batch.getByRole('region', { name: 'Copy for this insertion' })
      await copy.getByRole('textbox').first().fill('Studio walkthrough')
      await use(button(batch, 'Apply copy'))
      await expect(compare).toHaveAttribute('aria-pressed', 'true')
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      await expect(chooseBlock).toHaveValue('1')
      for (const pane of [tablet, mobile])
        await expect(pane.frameLocator('iframe').locator(marked)).toContainText(
          'Studio walkthrough',
        )
      if (touch) {
        await mobile.scrollIntoViewIfNeeded()
        await expect(mobile).toBeInViewport({ ratio: 0.95 })
        await expect(button(batch, 'Insert together')).toBeInViewport({ ratio: 1 })
      }
      await shot(page, info, 'batch-compare-devices')

      await use(button(batch, 'Preview in page'))
      const incoming = '[data-sigil-incoming-block]'
      for (const pane of [tablet, mobile])
        await expect(pane.frameLocator('iframe').locator(incoming)).toHaveCount(2)
      await use(button(batch, 'Before insertion'))
      for (const pane of [tablet, mobile])
        await expect(pane.frameLocator('iframe').locator(incoming)).toHaveCount(0)
      await expect(chooseBlock).toBeHidden()
      await use(button(batch, 'After insertion'))
      await use(button(batch, 'Mobile'))
      await expect(comparison).toHaveValue('tablet')
      await expect(mobile.locator('iframe')).toHaveCSS('width', '375px')
      await comparison.selectOption('desktop')
      await use(button(batch, 'Keep for later'))
      expect((await snapshot(page)).document).toEqual(before)

      await page.reload()
      await use(button(panel, 'Continue batch (2)'))
      await use(button(batch, 'Preview layout'))
      await expect(compare).toHaveAttribute('aria-pressed', 'true')
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      await expect(comparison).toHaveValue('desktop')
      await expect(button(batch, 'After insertion')).toHaveAttribute('aria-pressed', 'true')
      const desktop = batch.getByRole('region', { name: 'Desktop preview', exact: true })
      for (const pane of [mobile, desktop]) {
        await expect(pane.frameLocator('iframe').locator(incoming)).toHaveCount(2)
        await expect(pane.frameLocator('iframe').getByText('Studio walkthrough')).toBeVisible()
      }
      await use(compare)
      await expect(batch.locator('iframe')).toHaveCount(1)
      await expect(compare).toHaveAttribute('aria-pressed', 'false')
      await use(button(batch, 'Insert together'))
      await expect(batch).toBeHidden()
      await expect(
        page.frameLocator('.sigil-canvas-iframe').getByText('Studio walkthrough'),
      ).toBeVisible()
      expect(errors).toEqual([])
    })

    test('sets independent batch preview widths across and within a breakpoint', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto(
        '/fixtures/viewport-sdk.html?sections&templates&gallery-cards&hide-carving-on-mobile&workspace-session=batch-widths',
      )
      const before = (await snapshot(page)).document
      const panel = page.locator('.sigil-blocks-panel')
      await use(button(panel, 'Template gallery'))
      await panel.getByRole('searchbox').fill('Exhibition card')
      await use(button(panel, 'Add in batch'))
      const batch = page.locator('dialog.sigil-block-batch-dialog')
      const all = batch.getByRole('checkbox', { name: 'Select all results (2)' })
      if (touch) await all.tap()
      else await all.press('Space')
      await use(button(batch, 'Review block order'))
      await use(button(batch, 'Preview layout'))

      const primaryWidth = batch.getByRole('button', { name: /^Preview width(?: \(|$)/ })
      const otherWidth = batch.getByRole('button', { name: /^Comparison width(?: \(|$)/ })
      const widthDialog = (name: string) => page.getByRole('dialog', { name, exact: true })
      const sizeField = (dialog: Locator) => dialog.getByRole('spinbutton', { name: 'Width (px)' })
      async function setWidth(trigger: Locator, name: string, width: number) {
        await use(trigger)
        const dialog = widthDialog(name)
        await sizeField(dialog).fill(String(width))
        await use(button(dialog, 'Apply'))
        await expect(dialog).toBeHidden()
        await expect(trigger).toHaveAccessibleName(`${name} (${width} px)`)
      }

      await use(primaryWidth)
      const width = widthDialog('Preview width')
      await expect(sizeField(width)).toHaveValue(touch ? '375' : '960')
      await sizeField(width).fill('0')
      await use(button(width, 'Apply'))
      await expect(sizeField(width)).toHaveAttribute('aria-invalid', 'true')
      await sizeField(width).fill('480')
      await use(button(width, 'Apply'))
      await expect(width).toBeHidden()
      await expect(batch.locator('iframe')).toHaveCSS('width', '480px')
      await use(button(batch, 'Compare devices'))
      await setWidth(otherWidth, 'Comparison width', 481)
      const mobile = batch.getByRole('region', { name: 'Mobile preview', exact: true })
      const tablet = batch.getByRole('region', { name: 'Tablet preview', exact: true })
      await expect(mobile.locator('iframe')).toHaveCSS('width', '480px')
      await expect(tablet.locator('iframe')).toHaveCSS('width', '481px')
      await expect(mobile.frameLocator('iframe').getByText('Relief printing')).toBeHidden()
      await expect(tablet.frameLocator('iframe').getByText('Relief printing')).toBeVisible()

      await setWidth(otherWidth, 'Comparison width', 420)
      const main = batch.getByRole('region', { name: 'Primary preview · Mobile', exact: true })
      const reference = batch.getByRole('region', {
        name: 'Comparison preview · Mobile',
        exact: true,
      })
      await expect(main.locator('iframe')).toHaveCSS('width', '480px')
      await expect(reference.locator('iframe')).toHaveCSS('width', '420px')
      await batch.getByRole('combobox', { name: 'Preview block' }).selectOption('1')
      await use(button(batch, 'Edit this block'))
      await expect(button(batch, 'Hide preview')).toBeVisible()
      await expect(batch.locator('iframe')).toHaveCSS('width', '480px')
      await setWidth(primaryWidth, 'Preview width', 390)
      await use(button(batch, 'Apply copy'))
      await expect(main.locator('iframe')).toHaveCSS('width', '390px')
      await expect(reference.locator('iframe')).toHaveCSS('width', '420px')
      expect(await batch.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      await shot(page, info, 'batch-exact-widths')
      await use(button(batch, 'Preview in page'))
      await use(button(batch, 'Keep for later'))
      expect((await snapshot(page)).document).toEqual(before)

      await page.reload()
      await use(button(panel, 'Continue batch (2)'))
      await use(button(batch, 'Preview layout'))
      await expect(main.locator('iframe')).toHaveCSS('width', '390px')
      await expect(reference.locator('iframe')).toHaveCSS('width', '420px')
      await expect(button(batch, 'After insertion')).toHaveAttribute('aria-pressed', 'true')
      await use(otherWidth)
      await use(button(widthDialog('Comparison width'), 'Use device preset'))
      await expect(main.locator('iframe')).toHaveCSS('width', '390px')
      await expect(reference.locator('iframe')).toHaveCSS('width', '375px')
      await use(button(batch, 'Insert together'))
      await expect(batch).toBeHidden()
      await expect(page.frameLocator('.sigil-canvas-iframe').getByText('Open studio')).toBeVisible()
      expect(errors).toEqual([])
    })

    test('reviews hidden and unavailable batch blocks at the current preview widths', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto(
        '/fixtures/viewport-sdk.html?sections&templates&gallery-cards&hide-carving-on-mobile&batch-blocks',
      )
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.insert('agenda', {
          id: 'tablet-hidden-area',
          type: 'section',
          name: 'Tablet-hidden area',
          hiddenOn: ['tablet'],
        })
      })
      const before = (await snapshot(page)).document
      const panel = page.locator('.sigil-blocks-panel')
      await use(button(panel, 'Add in batch'))
      const batch = page.locator('dialog.sigil-block-batch-dialog')
      const search = batch.getByRole('searchbox')
      await search.fill('Exhibition card')
      const all = batch.getByRole('checkbox', { name: 'Select all results (2)' })
      if (touch) await all.tap()
      else await all.press('Space')
      await search.fill('Protected block')
      const protectedBlock = batch.getByRole('checkbox', { name: 'Protected block', exact: true })
      if (touch) await protectedBlock.tap()
      else await protectedBlock.press('Space')
      await use(button(batch, 'Review block order'))
      await use(
        batch
          .getByRole('listitem')
          .first()
          .getByRole('button', { name: /^Add another / }),
      )
      await use(button(batch, 'Preview layout'))
      await use(button(batch, 'Desktop'))
      const reportButton = batch.getByRole('button', { name: /^Visibility \(/ })
      await expect(reportButton).toHaveAccessibleName('Visibility (1)')
      await use(button(batch, 'Compare devices'))
      await expect(reportButton).toHaveAccessibleName('Visibility (3)')
      await use(reportButton)
      const report = page.getByRole('dialog', { name: 'Block visibility', exact: true })
      const rows = report.getByRole('listitem')
      await expect(rows).toHaveText([
        /^1\. Exhibition card.*Relief printing.*Mobile · 375 px: hidden/s,
        /^2\. Exhibition card.*Relief printing.*Mobile · 375 px: hidden/s,
        /^4\. Protected block.*Desktop · 960 px: unable to verify.*Mobile · 375 px: unable to verify/s,
      ])
      await shot(page, info, 'batch-visibility')
      await use(rows.nth(1).getByRole('button'))
      await expect(report).toBeHidden()
      const chooseBlock = batch.getByRole('combobox', { name: 'Preview block' })
      await expect(chooseBlock).toHaveValue('1')
      await expect(chooseBlock).toBeFocused()
      const desktop = batch.getByRole('region', { name: 'Desktop preview', exact: true })
      await expect(
        desktop.frameLocator('iframe').locator('[data-sigil-batch-preview-current]'),
      ).toHaveAttribute('data-sigil-batch-preview-block', '1')

      await use(button(batch, 'Comparison width'))
      const width = page.getByRole('dialog', { name: 'Comparison width', exact: true })
      await width.getByRole('spinbutton', { name: 'Width (px)' }).fill('481')
      await use(button(width, 'Apply'))
      await expect(reportButton).toHaveAccessibleName('Visibility (1)')
      await use(reportButton)
      await expect(rows).toHaveText([
        /^4\. Protected block.*Desktop · 960 px: unable to verify.*Tablet · 481 px: unable to verify/s,
      ])
      await rows.first().getByRole('button').press('Escape')
      await expect(report).toBeHidden()
      await expect(reportButton).toBeFocused()
      await expect(chooseBlock).toHaveValue('1')

      await use(button(batch, 'Preview in page'))
      await expect(reportButton).toHaveAccessibleName('Visibility (1)')
      await use(button(batch, 'Before insertion'))
      await expect(reportButton).toBeHidden()
      await use(button(batch, 'After insertion'))
      await expect(reportButton).toHaveAccessibleName('Visibility (1)')

      const destination = button(batch, 'Choose insertion target')
      if (!(await destination.isVisible())) await use(button(batch, 'Insertion settings'))
      await use(destination)
      await batch.getByRole('searchbox', { name: 'Search layers' }).fill('Tablet-hidden area')
      await expect(
        batch.getByLabel('Matching insertion targets').getByRole('option', { selected: true }),
      ).toHaveAttribute('data-target-id', 'tablet-hidden-area')
      await use(button(batch, 'Use this target'))
      await batch.getByRole('combobox', { name: 'Insertion position' }).selectOption('last')
      await expect(reportButton).toHaveAccessibleName('Visibility (4)')
      await use(reportButton)
      await expect(rows.nth(2)).toContainText('Tablet · 481 px: hidden')
      await use(button(report, 'Close'))
      expect((await snapshot(page)).document).toEqual(before)
      await use(button(batch, 'Insert together'))
      await expect(batch).toBeHidden()
      const target = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-sigil-id="tablet-hidden-area"]')
      await expect(target.getByRole('heading', { name: 'Relief printing' })).toHaveCount(2)
      await expect(target.getByText('Protected content')).toBeVisible()
      expect(errors).toEqual([])
    })

    test('restores a suspended batch after reload and checks changed template copy', async ({
      page,
    }) => {
      const errors = await prepareDemo(page)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const fixture = '/fixtures/viewport-sdk.html?sections&templates&gallery-cards'
      const original = fixture + '&workspace-session=editing-agenda'
      await page.goto(original)
      const before = (await snapshot(page)).document
      const panel = page.locator('.sigil-blocks-panel')
      await activate(button(panel, 'Template gallery'))
      const card = panel.locator('[data-block-id="template:carving"].sigil-block-row')
      await activate(button(card, 'Preview Exhibition card'))
      const preview = page.locator('dialog.sigil-block-preview-dialog')
      await activate(button(preview, 'Edit insertion copy'))
      await preview
        .getByRole('region', { name: 'Copy for this insertion' })
        .getByRole('textbox')
        .first()
        .fill('Weekend workshop')
      await activate(button(preview, 'Add to batch'))
      await activate(button(preview, 'Review batch (1)'))

      const batch = page.locator('dialog.sigil-block-batch-dialog')
      await activate(button(batch, 'Edit selection'))
      await activate(button(batch, 'Paste text'))
      await batch.getByRole('textbox', { name: 'Text to add' }).fill('### Bring **paper**')
      const markdown = batch.getByRole('checkbox', { name: 'Recognize Markdown formatting' })
      if (touch) await markdown.tap()
      else await markdown.press('Space')
      const add = button(batch, 'Add to batch')
      await expect(add).toBeEnabled()
      await activate(add)
      await activate(button(batch, 'Move Bring paper up'))
      await activate(button(batch, 'Preview layout'))
      await activate(button(batch, 'Tablet'))
      await activate(button(batch, 'Keep for later'))
      expect((await snapshot(page)).document).toEqual(before)

      const resume = button(panel, 'Continue batch (2)')
      await expect(resume).toBeFocused()
      await page.reload()
      await expect(resume).toBeVisible()
      await page.goto(fixture + '&workspace-session=another-agenda')
      await expect(button(panel, 'Add in batch')).toBeVisible()
      await expect(resume).toHaveCount(0)

      await page.goto(original + '&shared-heading')
      await activate(resume)
      await expect(batch.getByRole('alert')).toHaveText(
        'A block changed or was removed. Update the selection.',
      )
      await expect(button(batch, 'Insert together')).toBeDisabled()
      expect((await snapshot(page)).document).toEqual(before)

      await page.goto(original)
      await activate(resume)
      await expect(batch).toHaveAccessibleName('Review block order')
      await expect(batch.getByRole('listitem').first()).toContainText('Bring paper')
      await expect(batch.getByRole('listitem').nth(1)).toContainText('Weekend workshop')
      await activate(button(batch, 'Preview layout'))
      await expect(batch.locator('iframe')).toHaveCSS('width', '768px')
      await expect(batch.frameLocator('iframe').locator('h3 strong')).toHaveText('paper')
      expect((await snapshot(page)).document).toEqual(before)
      await activate(button(batch, 'Insert together'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(
        canvas.getByRole('heading', { name: 'Bring paper' }).locator('strong'),
      ).toHaveText('paper')
      await expect(canvas.getByRole('heading', { name: 'Weekend workshop' })).toBeVisible()
      await page.reload()
      await expect(button(panel, 'Add in batch')).toBeVisible()
      expect(errors).toEqual([])
    })

    test('collects edited variants from normal previews and reviews them at the selected target', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&templates&gallery-cards')
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-blocks-panel')
      const search = panel.getByRole('searchbox')
      await activate(button(panel, 'Template gallery'))
      await search.fill('Exhibition card')
      const start = panel.locator('[data-block-id="template:carving"].sigil-block-row')
      const before = await snapshot(page)
      await activate(button(start, 'Preview Exhibition card'))
      const preview = page.getByRole('dialog', { name: 'Block preview', exact: true })
      const add = button(preview, 'Add to batch')
      const choice = preview.getByRole('combobox', { name: 'Templates with this name' })
      const copy = preview.getByRole('region', { name: 'Copy for this insertion' })
      const field = copy.getByRole('textbox').first()
      await activate(button(preview, 'Edit insertion copy'))
      const devices = button(preview, 'Compare devices')
      await activate(devices)
      await field.fill('Sunday relief printing')
      for (const name of ['Desktop', 'Mobile']) {
        await expect(
          preview
            .getByRole('region', { name, exact: true })
            .frameLocator('iframe')
            .getByText('Sunday relief printing', { exact: true }),
        ).toBeVisible()
      }
      const variants = button(preview, 'Compare variants')
      await activate(variants)
      await expect(variants).toHaveAttribute('aria-pressed', 'true')
      await expect(devices).toHaveAttribute('aria-pressed', 'false')
      await activate(devices)
      await expect(field).toHaveValue('Sunday relief printing')
      await expect(variants).toHaveAttribute('aria-pressed', 'false')
      await activate(devices)
      await activate(add)
      await expect(preview.getByText('Added “Exhibition card” to the batch.')).toBeVisible()
      await expect(button(preview, 'Review batch (1)')).toBeVisible()
      await activate(button(preview, 'Close'))
      await expect(button(panel, 'Continue batch (1)')).toBeVisible()
      await activate(button(start, 'Preview Exhibition card'))
      await expect(button(preview, 'Review batch (1)')).toBeVisible()
      await activate(button(preview, 'Edit insertion copy'))

      await choice.selectOption('template:evening')
      await expect(field).toHaveValue('Open studio')
      await field.fill('Evening print studio')
      await activate(add)
      const review = button(preview, 'Review batch (2)')
      await expect(review).toBeVisible()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'staged-preview-320' : 'staged-preview-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      const originalCopy = panel.locator('[data-block-id="template:carving"].sigil-block-row')
      await expect(originalCopy).not.toContainText('Sunday relief printing')
      expect(await snapshot(page)).toEqual(before)

      await activate(button(preview, 'Tablet'))
      await activate(button(preview, 'Choose insertion target'))
      const picker = page.getByRole('dialog', { name: 'Choose insertion target', exact: true })
      await picker.getByRole('searchbox', { name: 'Search layers' }).fill('Evening session')
      await activate(button(picker, 'Use this target'))
      await activate(button(preview, 'Preview in page'))
      await activate(review)
      await expect(preview).toBeHidden()
      const batch = page.locator('dialog.sigil-block-batch-dialog')
      await expect(batch).toHaveAccessibleName('Review block order')
      const position = batch.getByRole('combobox', { name: 'Insertion position' })
      await expect(position).toHaveValue('after')
      await expect(
        batch.getByRole('listitem').filter({ hasText: 'Sunday relief printing' }),
      ).toBeVisible()
      await expect(
        batch.getByRole('listitem').filter({ hasText: 'Evening print studio' }),
      ).toBeVisible()
      const order = batch.getByRole('listitem')
      await activate(order.first().getByRole('button', { name: /^Add another / }))
      await expect(order).toHaveCount(3)
      const firstCopyEdit = order.first().getByRole('button', { name: /^Edit copy for / })
      await activate(firstCopyEdit)
      await expect(batch).toHaveAccessibleName('Edit template copy')
      const batchCopy = batch.getByRole('region', { name: 'Copy for this insertion' })
      const batchTitle = batchCopy.getByRole('textbox').first()
      await expect(batchTitle).toBeFocused()
      await expect(batchTitle).toHaveValue('Sunday relief printing')
      const draftPreview = button(batch, 'Preview draft')
      await activate(draftPreview)
      const draft = batch.frameLocator('iframe')
      await expect(draft.getByRole('heading', { name: 'Sunday relief printing' })).toBeVisible()
      await activate(button(batch, 'Mobile'))
      await expect(batch.locator('iframe')).toHaveCSS('width', '375px')
      await activate(button(batchCopy, 'Reset to template text'))
      await expect(batchTitle).toHaveValue('Relief printing')
      await batchTitle.fill('Printmaking for beginners')
      await expect(draft.getByRole('heading', { name: 'Printmaking for beginners' })).toBeVisible()
      await expect(batch.locator('iframe')).toHaveCSS('width', '375px')
      await expect(batchTitle).toBeFocused()
      expect(await snapshot(page)).toEqual(before)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'edit-batch-copy-320' : 'edit-batch-copy-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      if (touch) {
        expect(await batch.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
        expect((await button(batch, 'Hide preview').boundingBox())!.height).toBeGreaterThanOrEqual(
          44,
        )
        const fields = (await batchCopy.boundingBox())!
        const devices = (await batch.getByRole('group', { name: 'Preview device' }).boundingBox())!
        expect(fields.y + fields.height).toBeLessThanOrEqual(devices.y)
      }
      await activate(button(batch, 'Hide preview'))
      await expect(draftPreview).toHaveAttribute('aria-expanded', 'false')
      await expect(batch.locator('iframe')).toHaveCount(0)
      await expect(batchTitle).toHaveValue('Printmaking for beginners')
      await activate(draftPreview)
      await expect(batch.locator('iframe')).toHaveCSS('width', '375px')
      await activate(button(batch, 'Tablet'))
      await activate(button(batch, 'Apply copy'))
      await expect(firstCopyEdit).toBeFocused()
      await expect(batch.locator('iframe')).toHaveCount(0)
      await expect(order.first()).toContainText('Printmaking for beginners')
      const duplicate = order.nth(1)
      await expect(duplicate).toContainText('Sunday relief printing')
      const frame = batch.frameLocator('iframe')
      const chooser = batch.getByRole('combobox', { name: 'Preview block' })
      const editBlock = button(batch, 'Edit this block')
      const active = frame.locator('[data-sigil-batch-preview-current]')
      await activate(button(batch, 'Preview layout'))
      await chooser.selectOption('1')
      await expect(chooser.locator('option:checked')).toContainText('2. Exhibition card')
      await expect(active).toHaveAttribute('data-sigil-batch-preview-block', '1')
      await expect(active.getByRole('heading', { name: 'Sunday relief printing' })).toBeInViewport()
      await activate(editBlock)
      await expect(batchTitle).toHaveValue('Sunday relief printing')
      await expect(button(batch, 'Hide preview')).toHaveAttribute('aria-expanded', 'true')
      await batchTitle.fill('Unapplied text')
      await expect(draft.getByRole('heading', { name: 'Unapplied text' })).toBeVisible()
      await activate(button(batch, 'Cancel edit'))
      await expect(editBlock).toBeFocused()
      await expect(chooser).toHaveValue('1')
      await expect(active.getByRole('heading', { name: 'Sunday relief printing' })).toBeVisible()
      await activate(button(batch, 'Before insertion'))
      await expect(chooser).toBeHidden()
      await activate(button(batch, 'After insertion'))
      await expect(chooser).toHaveValue('1')
      await expect(active).toHaveAttribute('data-sigil-batch-preview-block', '1')
      await activate(button(batch, 'Back to block order'))
      await expect(duplicate).toContainText('Sunday relief printing')
      await activate(duplicate.getByRole('button', { name: /^Deselect / }))
      await expect(order).toHaveCount(2)
      await expect(position).toHaveValue('after')
      expect(await snapshot(page)).toEqual(before)
      await activate(button(batch, 'Preview layout'))
      await expect(batch.locator('iframe')).toHaveCSS('width', '768px')
      const incoming = frame.locator('[data-sigil-incoming-block]')
      await expect(incoming).toHaveCount(2)
      await expect(
        incoming.nth(0).getByRole('heading', { name: 'Printmaking for beginners' }),
      ).toBeVisible()
      await expect(
        incoming.nth(1).getByRole('heading', { name: 'Evening print studio' }),
      ).toBeVisible()
      await expect(incoming.first().locator('xpath=preceding-sibling::*[1]')).toHaveText(
        'Evening session',
      )
      await chooser.selectOption('1')
      await expect(active.getByRole('heading', { name: 'Evening print studio' })).toBeVisible()
      await activate(editBlock)
      await expect(batchTitle).toHaveValue('Evening print studio')
      await batchTitle.fill('Evening print workshop')
      await expect(draft.getByRole('heading', { name: 'Evening print workshop' })).toBeVisible()
      await activate(button(batch, 'Apply copy'))
      await expect(editBlock).toBeFocused()
      await expect(chooser).toHaveValue('1')
      await expect(batch.locator('iframe')).toHaveCSS('width', '768px')
      await expect(active.getByRole('heading', { name: 'Evening print workshop' })).toBeVisible()
      await expect(
        incoming.nth(0).getByRole('heading', { name: 'Printmaking for beginners' }),
      ).toBeVisible()
      expect(await snapshot(page)).toEqual(before)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'batch-from-preview-320' : 'batch-from-preview-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await activate(button(batch, 'Insert together'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const first = canvas.locator('[data-sigil-id="session-1"] + article')
      await expect(first.getByRole('heading', { name: 'Printmaking for beginners' })).toBeVisible()
      await expect(
        first.locator('+ article').getByRole('heading', { name: 'Evening print workshop' }),
      ).toBeVisible()
      const inserted = await snapshot(page)
      expect(inserted.history.entries).toHaveLength(before.history.entries.length + 1)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      const undone = await snapshot(page)
      expect(undone.document).toEqual(before.document)
      expect(undone.history.currentId).toBe(before.history.currentId)
      expect(errors).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px template replacement' : 'keyboard template replacement', () => {
    test.use({
      viewport: { width: touch ? 320 : 1360, height: touch ? 660 : 860 },
      hasTouch: touch,
    })

    test('maps multiple original photos to individual template slots before replacing', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.route('**/replacement-photos/*.webp', (route) =>
        route.fulfill({ path: 'examples/laravel/public/workshop-printmaking.webp' }),
      )
      await page.route('**/replacement-photos/detail.svg', (route) =>
        route.fulfill({ path: 'examples/laravel/public/placeholder.svg' }),
      )
      const fixture =
        '/fixtures/viewport-sdk.html?sections&templates&gallery-cards&search-template-content'
      await page.goto(touch ? fixture + '&theme=dark' : fixture)
      await page.evaluate((media) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('session-1', {
          type: 'section',
          tagName: 'article',
          name: 'Current workshop',
          content: '',
          attributes: { id: 'current-workshop' },
          children: [
            {
              id: 'current-workshop-heading',
              type: 'heading',
              tagName: 'h2',
              content: 'Current workshop',
            },
            {
              id: 'current-cover-picture',
              type: 'section',
              tagName: 'picture',
              attributes: { 'data-mobile-picture': 'v1' },
              style: { display: 'contents' },
              children: [
                ...(['mobile', 'tablet'] as const).map((device) => ({
                  id: 'current-cover-' + device,
                  type: 'section',
                  tagName: 'source',
                  attributes: {
                    'data-mobile-image': 'v1',
                    media: media[device],
                    srcset: `/replacement-photos/cover-${device}.webp`,
                  },
                })),
                {
                  id: 'current-cover',
                  type: 'image',
                  attributes: {
                    src: '/replacement-photos/cover-desktop.webp',
                    alt: 'Printmaking cover',
                  },
                },
              ],
            },
            {
              id: 'current-detail',
              type: 'image',
              attributes: { src: '/replacement-photos/detail.svg', alt: 'Paper detail' },
            },
          ],
        })
        engine.select('session-1')
      }, responsiveImageSourceMedia)
      const before = await snapshot(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-blocks-panel')
      await use(button(panel, 'Template gallery'))
      const card = panel.locator('[data-block-id="template:carving"].sigil-block-row')
      await use(button(card, 'Preview Exhibition card'))
      const dialog = page.locator('dialog.sigil-block-preview-dialog')
      await use(button(dialog, 'Preview replacing selection'))
      const photos = dialog.locator('.sigil-block-preview-photos')
      await use(photos.getByText('Reuse original photos', { exact: true }))
      const target = photos.getByRole('combobox', { name: 'Template photo', exact: true })
      const original = photos.getByRole('combobox', { name: 'Original photo', exact: true })
      await expect(photos.getByRole('status')).toHaveText('0 matched')
      await expect(target.getByRole('option')).toHaveCount(2)
      await expect(original.getByRole('option')).toHaveCount(3)
      await expect(target).toHaveValue('carving-photo')
      await original.selectOption('current-detail')
      const preview = dialog.frameLocator('iframe')
      const incoming = preview.locator('[data-sigil-incoming-block]')
      await expect(incoming.getByRole('img', { name: 'Paper detail' })).toHaveAttribute(
        'src',
        /\/replacement-photos\/detail\.svg$/,
      )
      await target.selectOption('carving-secondary-photo')
      await expect(original).toHaveValue('')
      await original.selectOption('current-cover')
      await expect(photos.getByRole('status')).toHaveText('2 matched')
      const cover = incoming.getByRole('img', { name: 'Printmaking cover' })
      async function showCover(device: 'Desktop' | 'Tablet' | 'Mobile') {
        await use(button(dialog, device))
        await expect
          .poll(() =>
            cover.evaluate((img: HTMLImageElement) =>
              img.complete && img.naturalWidth ? new URL(img.currentSrc).pathname : '',
            ),
          )
          .toBe(`/replacement-photos/cover-${device.toLowerCase()}.webp`)
      }
      await showCover('Desktop')
      await showCover('Tablet')
      await showCover('Mobile')
      await use(button(dialog, 'Before replacement'))
      await expect(preview.locator('#current-workshop').getByRole('heading')).toHaveText(
        'Current workshop',
      )
      await expect(incoming).toHaveCount(0)
      await use(button(dialog, 'After replacement'))
      await expect(cover).toBeVisible()
      await target.selectOption('carving-photo')
      await expect(original).toHaveValue('current-detail')
      await original.selectOption('')
      await expect(photos.getByRole('status')).toHaveText('1 matched')
      await expect(
        incoming.getByRole('img', { name: 'Ink rollers beside blue proofs' }),
      ).toBeVisible()
      await original.selectOption('current-detail')
      await expect(photos.getByRole('status')).toHaveText('2 matched')
      await expect(incoming.getByRole('img', { name: 'Paper detail' })).toHaveAttribute(
        'data-sigil-preview-current',
        '',
      )
      await target.selectOption('carving-secondary-photo')
      await expect(original).toHaveValue('current-cover')
      await expect(cover).toHaveAttribute('data-sigil-preview-current', '')
      if (info.project.name === 'chromium') {
        await photos.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath(touch ? 'replace-photos-320.png' : 'replace-photos-desktop.png'),
          animations: 'disabled',
        })
      }
      expect(await snapshot(page)).toEqual(before)
      await use(button(dialog, 'Replace block'))
      await expect(dialog).toBeHidden()
      const article = page.frameLocator('.sigil-canvas-iframe').locator('article#current-workshop')
      await expect(article.getByRole('img', { name: 'Paper detail' })).toHaveAttribute(
        'src',
        '/replacement-photos/detail.svg',
      )
      const picture = article.locator('picture > img[alt="Printmaking cover"]').locator('..')
      await expect
        .poll(() =>
          picture
            .locator('source')
            .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('srcset'))),
        )
        .toEqual(['/replacement-photos/cover-mobile.webp', '/replacement-photos/cover-tablet.webp'])
      expect((await snapshot(page)).history.entries).toHaveLength(before.history.entries.length + 1)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect((await snapshot(page)).document).toEqual(before.document)
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('keeps the original photo across devices when replacing a block', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.route('**/photo-reuse/*.webp', (route) =>
        route.fulfill({ path: 'examples/laravel/public/workshop-printmaking.webp' }),
      )
      await page.goto('/fixtures/viewport-sdk.html?sections&templates&gallery-cards')
      await page.evaluate((media) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('session-1', {
          type: 'section',
          tagName: 'article',
          name: 'Original workshop',
          content: '',
          attributes: { id: 'original-workshop' },
          children: [
            {
              id: 'photo-reuse-title',
              type: 'heading',
              tagName: 'h2',
              content: 'Current workshop',
            },
            {
              id: 'photo-reuse-picture',
              type: 'section',
              tagName: 'picture',
              attributes: { 'data-mobile-picture': 'v1' },
              style: { display: 'contents' },
              children: [
                ...(['mobile', 'tablet'] as const).map((device) => ({
                  id: 'photo-reuse-' + device,
                  type: 'section',
                  tagName: 'source',
                  attributes: {
                    'data-mobile-image': 'v1',
                    media: media[device],
                    srcset: '/photo-reuse/' + device + '.webp',
                  },
                })),
                {
                  id: 'photo-reuse-image',
                  type: 'image',
                  attributes: { alt: 'Original workshop photo', src: '/photo-reuse/desktop.webp' },
                  style: { width: '160px', 'object-fit': 'contain' },
                },
              ],
            },
          ],
        })
        engine.select('session-1')
      }, responsiveImageSourceMedia)
      const before = await snapshot(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-blocks-panel')
      await use(button(panel, 'Template gallery'))
      const card = panel.locator('[data-block-id="template:carving"].sigil-block-row')
      await use(button(card, 'Preview Exhibition card'))
      const dialog = page.locator('dialog.sigil-block-preview-dialog')
      const scene = dialog.frameLocator('iframe')
      const incoming = scene.locator('[data-sigil-incoming-block]')
      const keep = dialog.getByRole('checkbox', { name: 'Keep original photo' })
      const togglePhoto = () => (touch ? keep.locator('..').tap() : keep.press('Space'))
      const templatePhoto = scene.getByRole('img', { name: 'Ink rollers beside blue proofs' })
      const originalPhoto = incoming.getByRole('img', { name: 'Original workshop photo' })
      async function shows(device: string) {
        await expect
          .poll(() =>
            originalPhoto.evaluate((img: HTMLImageElement) =>
              img.complete && img.naturalWidth ? new URL(img.currentSrc).pathname : '',
            ),
          )
          .toBe('/photo-reuse/' + device + '.webp')
      }
      await expect(keep).toBeHidden()
      await use(button(dialog, 'Preview replacing selection'))
      await expect(keep).not.toBeChecked()
      await expect(templatePhoto).toBeVisible()
      if (touch) expect((await keep.locator('..').boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await togglePhoto()
      await expect(keep).toBeChecked()
      await use(button(dialog, 'Desktop'))
      await shows('desktop')
      await use(button(dialog, 'Tablet'))
      await shows('tablet')
      await use(button(dialog, 'Mobile'))
      await shows('mobile')
      await expect(incoming.getByRole('heading', { name: 'Relief printing' })).toBeVisible()
      await togglePhoto()
      await expect(templatePhoto).toBeVisible()
      await togglePhoto()
      await shows('mobile')
      if (touch)
        await expect(dialog.getByRole('region', { name: 'Scroll preview content' })).toBeInViewport(
          {
            ratio: 0.65,
          },
        )
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('keep-original-photo.png'),
          animations: 'disabled',
        })
      await use(button(dialog, 'Back to insertion preview'))
      await expect(keep).toBeHidden()
      await expect(templatePhoto).toBeVisible()
      await use(button(dialog, 'Preview replacing selection'))
      await expect(keep).toBeChecked()
      await shows('mobile')
      expect(await snapshot(page)).toEqual(before)
      await use(button(dialog, 'Replace block'))
      await expect(dialog).toBeHidden()
      const article = page.frameLocator('.sigil-canvas-iframe').locator('article#original-workshop')
      await expect(article.getByRole('img', { name: 'Original workshop photo' })).toHaveAttribute(
        'src',
        '/photo-reuse/desktop.webp',
      )
      await expect
        .poll(() =>
          article
            .locator('picture > source')
            .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('srcset'))),
        )
        .toEqual(['/photo-reuse/mobile.webp', '/photo-reuse/tablet.webp'])
      expect((await snapshot(page)).history.entries).toHaveLength(before.history.entries.length + 1)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect((await snapshot(page)).document).toEqual(before.document)
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('reuses original copy in a replacement and keeps insertion copy separate', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&templates&gallery-cards')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('session-1', {
          type: 'section',
          tagName: 'article',
          name: 'Evening registration',
          content: '',
          attributes: { id: 'evening-session' },
          children: [
            { id: 'reopen', type: 'text', tagName: 'h2', content: 'Open late Friday' },
            { id: 'members', type: 'text', tagName: 'h3', content: 'Members’ evening' },
            { id: 'member-details', type: 'text', content: 'Bring your member card.' },
            { id: 'private', type: 'text', tagName: 'h2', hidden: true, content: 'Hidden title' },
          ],
        })
        engine.select('session-1')
      })
      const before = await snapshot(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-blocks-panel')
      await use(button(panel, 'Template gallery'))
      const card = panel.locator('[data-block-id="template:evening"].sigil-block-row')
      await use(button(card, 'Preview Exhibition card'))
      const dialog = page.locator('dialog.sigil-block-preview-dialog')
      const scene = dialog.frameLocator('iframe')
      const incoming = scene.locator('[data-sigil-incoming-block]')
      const insertion = dialog.getByRole('region', { name: 'Copy for this insertion' })
      const editInsertion = button(dialog, 'Edit insertion copy')
      await use(editInsertion)
      await insertion.getByRole('textbox').first().fill('Draft for another insertion')
      await use(editInsertion)
      await use(button(dialog, 'Preview replacing selection'))
      await expect(dialog.locator('iframe')).toHaveAttribute('sandbox', 'allow-same-origin')

      const editReplacement = button(dialog, 'Edit replacement copy')
      await use(editReplacement)
      const copy = dialog.getByRole('region', { name: 'Copy for this replacement' })
      const heading = copy.getByRole('textbox').first()
      const quick = button(copy, 'Copy matching text')
      await expect(quick).toBeFocused()
      await expect(heading).toHaveValue('Draft for another insertion')
      await use(quick)
      await expect(copy.getByRole('status')).toHaveText('Copied to 1 field.')
      await expect(quick).toBeDisabled()
      await expect(heading).toHaveValue('Draft for another insertion')
      await expect(incoming.getByText('Bring your member card.', { exact: true })).toBeVisible()

      const pickHeading = copy.getByRole('combobox', { name: /^Copy from original/ }).filter({
        has: page.getByRole('option', { name: 'Members’ evening', exact: true }),
      })
      await expect(pickHeading.getByRole('option', { name: 'Hidden title' })).toHaveCount(0)
      await pickHeading.selectOption({ label: 'Members’ evening' })
      await expect(heading).toHaveValue('Members’ evening')
      await expect(pickHeading.locator('option:checked')).toHaveText('Members’ evening')
      const revisedHeading = incoming.getByRole('heading', { name: 'Members’ evening', level: 2 })
      await expect(revisedHeading).toBeVisible()
      if (touch) {
        expect((await pickHeading.boundingBox())?.height).toBeGreaterThanOrEqual(44)
        await expect(pickHeading).toBeInViewport({ ratio: 0.95 })
        await expect(revisedHeading).toBeInViewport({ ratio: 0.95 })
      }
      expect(await snapshot(page)).toEqual(before)
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('reuse-replacement-copy-320.png'),
          animations: 'disabled',
        })

      await use(button(dialog, 'Before replacement'))
      await use(copy.getByRole('button', { name: /^Locate .* in preview$/ }).first())
      await expect(button(dialog, 'After replacement')).toHaveAttribute('aria-pressed', 'true')
      await expect(revisedHeading).toHaveAttribute('data-sigil-preview-current', '')
      await use(button(dialog, 'Back to text field'))
      await expect(heading).toBeFocused()
      expect(await snapshot(page)).toEqual(before)

      await use(editReplacement)
      await use(button(dialog, 'Before replacement'))
      await expect(scene.getByRole('heading', { name: 'Members’ evening', level: 3 })).toBeVisible()
      await expect(incoming).toHaveCount(0)
      await use(button(dialog, 'Back to insertion preview'))
      await expect(
        scene.getByRole('heading', { name: 'Draft for another insertion' }),
      ).toBeVisible()
      await expect(scene.getByText('Late admission for the evening exhibition.')).toBeVisible()
      await use(button(dialog, 'Preview replacing selection'))
      await expect(
        incoming.getByRole('heading', { name: 'Members’ evening', level: 2 }),
      ).toBeVisible()
      await expect(incoming.getByText('Bring your member card.', { exact: true })).toBeVisible()

      await use(button(dialog, 'Replace block'))
      await expect(dialog).toBeHidden()
      const result = page.frameLocator('.sigil-canvas-iframe').locator('article#evening-session')
      await expect(
        result.getByRole('heading', { name: 'Members’ evening', level: 2 }),
      ).toBeVisible()
      await expect(result.getByText('Bring your member card.', { exact: true })).toBeVisible()
      expect((await snapshot(page)).history.entries).toHaveLength(before.history.entries.length + 1)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect((await snapshot(page)).document).toEqual(before.document)
      expect(
        errors.filter((message) => info.project.name !== 'webkit' || message !== sandboxDenial),
      ).toEqual([])
    })

    test('reuses selected original link destinations in a template replacement', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(
        '/fixtures/viewport-sdk.html?sections&templates&gallery-cards&replacement-links',
      )
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('session-1', {
          type: 'section',
          tagName: 'article',
          name: 'Original workshop',
          attributes: { id: 'original-workshop' },
          content: '',
          children: [
            {
              id: 'book-workshop',
              type: 'text',
              tagName: 'a',
              content: 'Book a place',
              attributes: { href: '/workshops/book', target: '_blank', rel: 'noreferrer' },
            },
            {
              id: 'workshop-hours-link',
              type: 'text',
              tagName: 'a',
              content: 'Check opening hours',
              attributes: { href: '#workshop-hours' },
            },
            {
              id: 'workshop-terms-link',
              type: 'text',
              tagName: 'a',
              content: 'Read the old terms',
              attributes: { href: '#workshop-terms' },
            },
            {
              id: 'workshop-terms',
              type: 'text',
              tagName: 'p',
              content: 'Original workshop terms',
              attributes: { id: 'workshop-terms' },
            },
          ],
        })
        engine.insert(engine.getTree().id, {
          id: 'workshop-hours',
          type: 'text',
          tagName: 'h2',
          content: 'Opening hours',
          attributes: { id: 'workshop-hours' },
        })
        engine.select('session-1')
      })
      const before = await snapshot(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-blocks-panel')
      await use(button(panel, 'Template gallery'))
      const card = panel.locator('[data-block-id="template:evening"].sigil-block-row')
      await use(button(card, 'Preview Exhibition card'))
      const dialog = page.locator('dialog.sigil-block-preview-dialog')
      const reuse = dialog.getByText('Reuse original links', { exact: true })
      await expect(reuse).toBeHidden()
      await use(button(dialog, 'Preview replacing selection'))
      await use(reuse)
      const booking = dialog.getByRole('combobox', { name: 'Reserve this workshop', exact: true })
      const details = dialog.getByRole('combobox', { name: 'View workshop details', exact: true })
      const replace = button(dialog, 'Replace block')
      await expect(booking).toHaveAccessibleDescription('/reserve')
      await expect(details).toHaveAccessibleDescription('/details')
      if (touch) {
        expect((await booking.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        await expect(booking).toBeInViewport({ ratio: 0.95 })
        await expect(details).toBeInViewport({ ratio: 0.95 })
      }

      await booking.selectOption({ label: 'Read the old terms · #workshop-terms' })
      await expect(replace).toBeDisabled()
      await expect(dialog.getByRole('status')).toContainText('has no usable destination')
      await booking.selectOption({ label: 'Book a place · /workshops/book · Opens in a new tab' })
      await details.selectOption({ label: 'Check opening hours · #workshop-hours' })
      await expect(booking).toHaveAccessibleDescription('/workshops/book · Opens in a new tab')
      await expect(details).toHaveAccessibleDescription('#workshop-hours')
      await expect(replace).toBeEnabled()

      const scene = dialog.frameLocator('iframe')
      await use(button(dialog, 'Before replacement'))
      await expect(scene.getByRole('link', { name: 'Book a place' })).toBeVisible()
      await expect(replace).toBeDisabled()
      await use(button(dialog, 'Mobile'))
      await use(button(dialog, 'After replacement'))
      await expect(scene.getByRole('link', { name: 'Reserve this workshop' })).toBeVisible()
      await expect(booking).toHaveValue('book-workshop')
      await expect(details).toHaveValue('workshop-hours-link')
      if (touch) {
        await use(reuse)
        await use(reuse)
        await expect(booking).toBeInViewport({ ratio: 0.95 })
        await expect(details).toBeInViewport({ ratio: 0.95 })
      }
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('replacement-links.png'),
          animations: 'disabled',
        })
      expect(await snapshot(page)).toEqual(before)

      await use(replace)
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const result = canvas.locator('article#original-workshop')
      const reserve = result.getByRole('link', { name: 'Reserve this workshop' })
      await expect(reserve).toHaveAttribute('href', '/workshops/book')
      await expect(reserve).toHaveAttribute('target', '_blank')
      await expect(reserve).toHaveAttribute('rel', 'noreferrer noopener')
      await expect(result.getByRole('link', { name: 'View workshop details' })).toHaveAttribute(
        'href',
        '#workshop-hours',
      )
      expect((await snapshot(page)).history.entries).toHaveLength(before.history.entries.length + 1)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect((await snapshot(page)).document).toEqual(before.document)
      expect(
        errors.filter((message) => info.project.name !== 'webkit' || message !== sandboxDenial),
      ).toEqual([])
    })

    test('previews replacing a layer in place, preserves its anchor and undoes in one step', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&templates&gallery-cards')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('session-1', { attributes: { id: 'evening-session' } })
        engine.insert(engine.getTree().id, {
          id: 'evening-link',
          type: 'text',
          tagName: 'a',
          content: 'Go to the evening session',
          attributes: { href: '#evening-session' },
        })
        engine.select('session-1')
      })
      const before = await snapshot(page)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-blocks-panel')
      await activate(button(panel, 'Template gallery'))
      const card = panel.locator('[data-block-id="template:evening"].sigil-block-row')
      await activate(button(card, 'Preview Exhibition card'))
      const dialog = page.locator('dialog.sigil-block-preview-dialog')
      await activate(button(dialog, 'Preview replacing selection'))
      await expect(dialog).toHaveAccessibleName('Replace block')
      await expect(dialog.getByText('Replace Evening session', { exact: true })).toBeVisible()
      const scene = dialog.frameLocator('iframe')
      const replacement = scene.locator('[data-sigil-incoming-block]')
      await expect(replacement.getByRole('heading', { name: 'Open studio' })).toBeVisible()
      await expect(replacement).toHaveAttribute('id', 'evening-session')
      await expect(
        scene.getByRole('heading', { name: 'Evening session', exact: true }),
      ).toHaveCount(0)
      await activate(button(dialog, 'Mobile'))
      await expect(dialog.locator('iframe')).toHaveCSS('width', '375px')
      await activate(button(dialog, 'Before replacement'))
      const replace = button(dialog, 'Replace block')
      await expect(replace).toBeDisabled()
      const viewport = dialog.getByRole('region', { name: 'Scroll preview content' })
      await activate(button(dialog, 'Show original block'))
      await expect(viewport).toBeFocused()
      await expect(
        scene.getByRole('heading', { name: 'Evening session', exact: true }),
      ).toBeVisible()
      await expect(replacement).toHaveCount(0)
      await activate(button(dialog, 'After replacement'))
      await expect(replace).toBeEnabled()
      await activate(button(dialog, 'Show replacement'))
      await expect(viewport).toBeFocused()
      await expect(replacement.getByRole('heading', { name: 'Open studio' })).toBeInViewport()
      expect(await snapshot(page)).toEqual(before)
      await shot(page, info, touch ? 'replace-template-320' : 'replace-template-desktop')

      await activate(replace)
      await expect(dialog).toBeHidden()
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const saved = canvas.locator('article#evening-session')
      await expect(saved.getByRole('heading', { name: 'Open studio' })).toBeVisible()
      await expect(saved.locator('xpath=preceding-sibling::*[1]')).toHaveAttribute(
        'data-sigil-id',
        'reserve-0',
      )
      await expect(saved.locator('xpath=following-sibling::*[1]')).toHaveAttribute(
        'data-sigil-id',
        'reserve-1',
      )
      await expect(canvas.getByRole('link', { name: 'Go to the evening session' })).toHaveAttribute(
        'href',
        '#evening-session',
      )
      const after = await snapshot(page)
      expect(after.history.entries).toHaveLength(before.history.entries.length + 1)
      expect(after.selection).toBe(await saved.getAttribute('data-sigil-id'))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect((await snapshot(page)).document).toEqual(before.document)
      expect(errors).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px replacement chooser' : 'keyboard replacement chooser', () => {
    test.use({
      viewport: { width: touch ? 320 : 1360, height: touch ? 660 : 860 },
      hasTouch: touch,
    })

    test('opens replacement directly from commands and restores the template search when going back', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&templates&gallery-cards')
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const commands = button(page, 'Search commands')
      const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
      const command = palette.getByRole('combobox', { name: 'Search commands' })
      const option = palette.getByRole('option', { name: 'Replace with a template', exact: true })
      await activate(commands)
      await command.fill('Replace with a template')
      await expect(option).toHaveCount(0)
      await command.press('Escape')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('session-1'),
      )
      const before = await snapshot(page)
      await activate(commands)
      await command.fill('Replace with a template')
      await expect(option).toBeVisible()
      if (touch) await option.tap()
      else await command.press('Enter')
      const chooser = page.getByRole('dialog', { name: 'Replace with a template', exact: true })
      await expect(chooser).toHaveAccessibleDescription('Replace Evening session')
      const search = chooser.getByRole('searchbox', { name: 'Search templates' })
      const showPreview = button(chooser, 'Preview replacement')
      await search.fill('no matching template')
      await expect(chooser.getByRole('status')).toContainText('No matching templates.')
      await expect(showPreview).toBeDisabled()
      await search.fill('Exhibition')
      const evening = chooser.getByRole('radio', { name: /Exhibition card.*Open studio/ })
      const morning = chooser.getByRole('radio', { name: /Exhibition card.*Relief printing/ })
      if (touch) {
        const row = evening.locator('..')
        expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        await row.tap()
      } else {
        await search.press('ArrowDown')
        await expect(morning).toBeFocused()
        await morning.press('ArrowDown')
      }
      await expect(evening).toBeChecked()
      await shot(page, info, touch ? 'direct-replacement-320' : 'direct-replacement-desktop')
      if (touch) await showPreview.tap()
      else await evening.press('Enter')
      const preview = page.getByRole('dialog', { name: 'Replace block', exact: true })
      await expect(
        preview.frameLocator('iframe').getByRole('heading', { name: 'Open studio' }),
      ).toBeVisible()
      await expect(button(preview, 'Insert block')).toHaveCount(0)
      await activate(button(preview, 'Back to template choices'))
      await expect(preview).toBeHidden()
      await expect(search).toHaveValue('Exhibition')
      await expect(evening).toBeChecked()
      await expect(showPreview).toBeFocused()
      expect(await snapshot(page)).toEqual(before)
      await search.fill('maple block')
      await expect(morning).toBeChecked()
      await activate(showPreview)
      await expect(
        preview.frameLocator('iframe').getByRole('heading', { name: 'Relief printing' }),
      ).toBeVisible()
      await activate(button(preview, 'Replace block'))
      await expect(preview).toBeHidden()
      await expect(chooser).toBeHidden()
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(
        canvas
          .locator('[data-sigil-id="reserve-0"] + article')
          .getByRole('heading', { name: 'Relief printing' }),
      ).toBeVisible()
      expect((await snapshot(page)).history.entries).toHaveLength(before.history.entries.length + 1)
      expect(errors).toEqual([])
    })
  })
}

test('Studio opens the replacement chooser from the canvas context menu', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const heading = canvas.locator('[data-sigil-id="activity-title"]')
  await heading.evaluate((element) => element.scrollIntoView({ block: 'center' }))
  const headingBox = (await heading.boundingBox())!
  await page.mouse.click(headingBox.x + 6, headingBox.y + 6)
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await button(page, '存為範本').press('Enter')
  const save = page.getByRole('dialog', { name: '存為範本', exact: true })
  await save.getByRole('textbox', { name: '範本名稱' }).fill('工作坊標題範本')
  await button(save, '儲存範本').press('Enter')
  await button(save, '完成').press('Enter')
  const target = canvas.getByText('用紙張、色塊與油墨，親手完成一張屬於你的海報。', { exact: true })
  await target.evaluate((element) => element.scrollIntoView({ block: 'center' }))
  const targetBox = (await target.boundingBox())!
  await page.mouse.click(targetBox.x + 6, targetBox.y + 6, { button: 'right' })
  await page.getByRole('menuitem', { name: '用範本替換', exact: true }).press('Enter')
  const chooser = page.getByRole('dialog', { name: '用範本替換', exact: true })
  await expect(chooser).toHaveAccessibleDescription('替換「活動說明」')
  await chooser.getByRole('searchbox', { name: '搜尋範本' }).fill('工作坊標題範本')
  await button(chooser, '預覽替換').press('Enter')
  const preview = page.getByRole('dialog', { name: '替換區塊', exact: true })
  await expect(preview.frameLocator('iframe').locator('[data-sigil-incoming-block]')).toBeVisible()
  await button(preview, '返回範本清單').press('Enter')
  await button(chooser, '取消').press('Enter')
  await expect(chooser).toBeHidden()
  await expect(target).toBeVisible()
  expect(errors).toEqual([])
})

test('protects referenced descendants and refuses a stale replacement target', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&templates&gallery-cards')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const rootId = engine.getTree().id
    engine.insert(rootId, {
      id: 'session-summary',
      type: 'section',
      name: 'Session summary',
      children: [
        {
          id: 'session-facts',
          type: 'text',
          tagName: 'h2',
          content: 'Old session facts',
          attributes: { id: 'facts' },
        },
      ],
    })
    engine.insert(rootId, {
      id: 'facts-link',
      type: 'text',
      tagName: 'a',
      content: 'See facts',
      attributes: { href: '#facts' },
    })
    engine.select('session-summary')
  })
  const before = await snapshot(page)
  const panel = page.locator('.sigil-blocks-panel')
  await button(panel, 'Template gallery').press('Enter')
  await button(
    panel.locator('[data-block-id="template:evening"].sigil-block-row'),
    'Preview Exhibition card',
  ).press('Enter')
  const dialog = page.locator('dialog.sigil-block-preview-dialog')
  await button(dialog, 'Preview replacing selection').press('Enter')
  const replace = button(dialog, 'Replace block')
  await expect(replace).toBeDisabled()
  await expect(dialog.getByRole('status')).toContainText(
    'remove a target used by existing links or references',
  )
  expect(await snapshot(page)).toEqual(before)
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.remove('facts-link'),
  )
  await expect(replace).toBeEnabled()
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('session-facts', {
      content: 'Updated session facts',
    }),
  )
  await expect(replace).toBeDisabled()
  await expect(dialog.getByRole('status')).toContainText('The original block changed')
  await button(dialog, 'Back to insertion preview').press('Enter')
  await expect(dialog).toHaveAccessibleName('Block preview')
  await expect(button(dialog, 'Insert block')).toBeEnabled()
  await button(dialog, 'Close').press('Enter')
  await expect(
    page
      .frameLocator('.sigil-canvas-iframe')
      .getByRole('heading', { name: 'Updated session facts' }),
  ).toBeVisible()
  expect(errors).toEqual([])
})

test('batch catalog distinguishes same-name templates and adds a previewed version without leaving the search', async ({
  page,
}, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/fixtures/viewport-sdk.html?sections&templates&gallery-cards&shared-heading')
  const initial = await snapshot(page)
  const panel = page.locator('.sigil-blocks-panel')
  await button(panel, 'Template gallery').press('Enter')
  await panel.getByRole('searchbox').fill('Exhibition card')
  await button(panel, 'Add in batch').press('Enter')
  const dialog = page.locator('dialog.sigil-block-batch-dialog')
  const search = dialog.getByRole('searchbox', { name: 'Search blocks to add' })
  const checkbox = (clue: string) => dialog.getByRole('checkbox', { name: new RegExp(clue) })
  const previewFor = (clue: string) =>
    dialog.getByRole('button', { name: new RegExp('Preview Exhibition card.*' + clue) })
  const preview = dialog.frameLocator('iframe')
  const count = dialog.getByRole('status')
  const morning = 'Cut and ink a maple block.'
  const evening = 'Late admission for the evening exhibition.'
  await expect(search).toHaveValue('Exhibition card')
  await expect(checkbox('maple block')).toBeVisible()
  await expect(checkbox('evening exhibition')).toBeVisible()
  await shot(page, info, 'batch-same-name-picker')
  await previewFor('maple block').press('Enter')
  await expect(dialog).toHaveAccessibleName('Block preview')
  await expect(preview.getByText(morning, { exact: true })).toBeVisible()
  await button(dialog, 'Mobile').press('Enter')
  await page.keyboard.press('Escape')
  await expect(previewFor('maple block')).toBeFocused()
  await expect(search).toHaveValue('Exhibition card')
  await expect(count).toHaveText('0 selected')
  expect(await snapshot(page)).toEqual(initial)

  await search.fill('evening exhibition')
  await previewFor('evening exhibition').press('Enter')
  await expect(button(dialog, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
  await expect(preview.getByText(evening, { exact: true })).toBeVisible()
  await shot(page, info, 'batch-same-name-preview')
  await button(dialog, 'Add to batch').press('Enter')
  await expect(previewFor('evening exhibition')).toBeFocused()
  await expect(search).toHaveValue('evening exhibition')
  await expect(checkbox('evening exhibition')).toBeChecked()
  await expect(count).toHaveText('1 selected')

  await search.fill('blue proofs')
  await previewFor('maple block').press('Enter')
  await expect(preview.getByText(morning, { exact: true })).toBeVisible()
  await button(dialog, 'Add to batch').press('Enter')
  await button(dialog, 'Review block order').press('Enter')
  await expect(dialog.getByRole('listitem')).toHaveText([
    /Exhibition card.*Late admission/,
    /Exhibition card.*Cut and ink/,
  ])
  await expect(
    dialog.getByRole('button', { name: /Move Exhibition card.*maple block.*up/ }),
  ).toBeEnabled()
  await dialog
    .getByRole('button', { name: /Edit copy for Exhibition card.*evening exhibition/ })
    .press('Enter')
  const copy = dialog.getByRole('region', { name: 'Copy for this insertion' })
  const heading = copy.getByRole('textbox').first()
  await expect(heading).toHaveValue('Exhibition details')
  await heading.fill('Evening exhibit timetable')
  await button(dialog, 'Apply copy').press('Enter')
  expect(await snapshot(page)).toEqual(initial)
  await button(dialog, 'Insert together').press('Enter')
  await expect(dialog).toBeHidden()
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const cards = canvas
    .locator('article')
    .filter({ hasText: /Late admission|Cut and ink a maple block/ })
  await expect(cards).toHaveText([/Late admission/, /Cut and ink/])
  await expect(
    cards.first().getByRole('heading', { name: 'Evening exhibit timetable' }),
  ).toBeVisible()
  await expect(cards.last().getByRole('heading', { name: 'Exhibition details' })).toBeVisible()
  expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
})

test('鍵盤依內容與圖片描述辨認同名範本，更新後可再次搜尋並插入', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  const unseen: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('unopened-exhibition-')) unseen.push(r.url())
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  const response = await page.goto(
    '/fixtures/viewport-sdk.html?templates&gallery-cards&insert-blocks&image-width&mobile-image',
  )
  expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
  const panel = page.locator('.sigil-blocks-panel')
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const original = canvas.locator('[data-sigil-id="cover-photo"]')
  await expect(original).toHaveJSProperty('naturalWidth', 1200)
  const before = await snapshot(page)
  const toggle = button(panel, 'Template gallery')
  await toggle.press('Enter')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  const row = (id: string) => panel.locator('.sigil-block-row[data-block-id="template:' + id + '"]')
  const twins = button(panel, 'Insert Exhibition card')
  await expect(twins).toHaveCount(2)
  await expect(row('carving')).toContainText('Relief printing')
  await expect(row('carving')).toContainText('Cut and ink a maple block.')
  await expect(row('evening')).toContainText('Open studio')
  await expect(row('evening')).toContainText('Late admission for the evening exhibition.')
  const painted = row('carving').locator('.sigil-gallery-photo[data-ready] :is(canvas,img)')
  await expect(painted).toBeVisible()
  const pixelError = difference(await photoPixels(original), await photoPixels(painted))
  expect(pixelError).toBeLessThan(5)
  await shot(page, info, 'sdk')
  const query = panel.getByRole('searchbox')
  await expect(query).toHaveAccessibleName('Search template names or content')
  await expect(query).toHaveAttribute('placeholder', 'Search name or content')
  await query.fill('maple block')
  await expect(twins).toHaveCount(1)
  await expect(row('carving')).toBeVisible()
  await query.fill('blue proofs')
  await expect(row('carving')).toBeVisible()
  await expect(twins).toHaveCount(1)
  const preview = button(row('carving'), 'Preview Exhibition card')
  await preview.press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('combobox', { name: 'Templates with this name' })).toHaveCount(0)
  await expect(
    dialog.frameLocator('iframe').getByRole('heading', { name: 'Relief printing' }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(preview).toBeFocused()
  await expect(query).toHaveValue('blue proofs')
  expect(await snapshot(page)).toEqual(before)
  await query.fill('archived printmaking')
  await expect(row('archive-photo')).toBeVisible()
  await expect(row('archive-photo').locator('.sigil-gallery-photo')).toHaveCount(2)
  await expect(row('archive-photo').locator('.sigil-gallery-photo[data-ready]')).toHaveCount(0)
  await expect(row('archive-photo')).toContainText('Archived printmaking exhibition')
  const filename = 'unopened-exhibition-portrait.png'
  await query.fill(filename)
  await expect(panel.locator('.sigil-block-row')).toHaveCount(1)
  const archive = row('archive-photo')
  await expect(
    archive.locator('.sigil-gallery-photo').getByText(filename, { exact: true }),
  ).toBeVisible()
  const actions = archive.getByRole('button')
  await expect(actions).toHaveCount(4)
  for (const control of await actions.all()) {
    await expect(control).toHaveAccessibleDescription(/Includes desktop and mobile images/)
    await expect(control).toHaveAccessibleDescription(/unopened-exhibition-portrait\.png/)
  }
  await expect(panel).not.toContainText('edition=proof-only')
  await expect(panel).not.toContainText('batch-14')
  await query.fill('proof-only')
  await expect(panel.locator('.sigil-block-row')).toHaveCount(0)
  expect(unseen).toEqual([])
  await query.fill('maple block')
  await query.press('ArrowDown')
  await expect(twins).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(canvas.getByRole('heading', { name: 'Relief printing' })).toHaveCount(1)
  await expect(canvas.getByRole('img', { name: 'Ink rollers beside blue proofs' })).toHaveCount(1)
  await page.keyboard.press('ControlOrMeta+z')
  expect((await snapshot(page)).document).toEqual(before.document)
  await page.getByRole('searchbox', { name: 'Search layers' }).fill('Workshop agenda')
  await page.getByRole('searchbox', { name: 'Search layers' }).press('Enter')
  await button(page, 'Save as Template').press('Enter')
  await dialog.getByRole('radio', { name: 'Update existing template' }).check()
  await dialog.getByRole('combobox', { name: 'Template to update' }).selectOption('evening')
  await button(dialog, 'Update template').press('Enter')
  await button(dialog, 'Done').press('Enter')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await query.fill('Workshop agenda')
  await expect(row('evening')).toContainText('Workshop agenda')
  await query.fill('Late admission')
  await expect(panel.locator('.sigil-block-row')).toHaveCount(0)
  await query.fill('Workshop agenda')
  await query.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas.getByRole('heading', { name: 'Workshop agenda' })).toHaveCount(2)
  expect(unseen).toEqual([])
  expect(errors).toEqual([])
  await info.attach('keyboard-gallery', {
    contentType: 'application/json',
    body: JSON.stringify({
      twins: 2,
      bodyMatches: 1,
      photoMatches: 1,
      mobileFilenameMatches: 1,
      queryStringMatches: 0,
      pixelError,
      unseenRequests: unseen.length,
      updated: true,
    }),
  })
})

test.describe('320 px 觸控範本圖庫的插入選項', () => {
  test.use({ viewport: { width: 320, height: 680 }, hasTouch: true })

  test('收合插入選項後可直接看到範本，展開仍可改位置並連續新增', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?templates&insert-blocks&sections')
    const layers = page.getByRole('searchbox', { name: 'Search layers' })
    await layers.fill('Break')
    await layers.press('Enter')
    await openLibraryForSelection(page, (control) => control.tap())

    const library = page.locator('.sigil-blocks-panel')
    const position = library.getByRole('combobox', { name: 'Insertion position' })
    const repeat = library.getByRole('checkbox', { name: 'Keep adding blocks' })
    const toggle = library.getByRole('button', { name: /^Insertion options/ })
    const imageAction = button(library, 'Insert image or album')
    await expect(position).toHaveValue('last')
    await expect(toggle).toBeHidden()
    await button(library, 'Template gallery').tap()
    await expect(toggle).toHaveAccessibleName(/Insert at the end of Break/)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(position).toBeHidden()
    await expect(repeat).toBeHidden()
    await expect(imageAction).toBeHidden()
    await expect(button(library, 'Template files')).toBeInViewport()
    const morning = library.locator('.sigil-block-row[data-block-id="template:morning"]')
    const insert = button(morning, 'Insert Session card')
    await expect(insert).toBeInViewport({ ratio: 0.5 })
    await shot(page, info, 'compact-gallery-placement')

    await toggle.tap()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(imageAction).toBeVisible()
    await position.selectOption('before')
    await repeat.check()
    await position.press('Escape')
    await expect(toggle).toBeFocused()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(toggle).toHaveAccessibleName(/Insert before Break/)
    await insert.tap()

    const frame = page.frameLocator('.sigil-canvas-iframe')
    await expect(
      frame.locator('[data-sigil-id="break"]').locator('xpath=preceding-sibling::*[1]'),
    ).toHaveText('Morning registration')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await toggle.tap()
    await expect(position).toHaveValue('after')
    await expect(repeat).toBeChecked()
    await button(library, 'Done').tap()
    await expect(toggle).toBeHidden()
    expect(errors).toEqual([])
  })

  test('展開圖庫使用整個編輯區，收合後接續原插入位置', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?templates&insert-blocks&sections')
    const layers = page.getByRole('searchbox', { name: 'Search layers' })
    await layers.fill('Break')
    await layers.press('Enter')
    await openLibraryForSelection(page, (control) => control.tap())

    const library = page.locator('.sigil-blocks-panel')
    const canvas = page.locator('.sigil-sdk-canvas-column')
    const frame = page.frameLocator('.sigil-canvas-iframe')
    const parent = frame.locator('[data-sigil-id="break"]')
    const expand = button(library, 'Expand block library')
    const collapse = button(library, 'Collapse block library')
    const position = library.getByRole('button', { name: /^Insertion options/ })
    await library.getByRole('checkbox', { name: 'Keep adding blocks' }).check()
    await button(library, 'Template gallery').tap()
    const search = library.getByRole('searchbox')
    await search.fill('Morning registration')
    await expect(position).toHaveAccessibleName(/Insert at the end of Break/)
    const split = (await library.boundingBox())!
    await expand.tap()
    await expect(collapse).toBeFocused()
    await expect(canvas).toBeHidden()
    expect((await library.boundingBox())!.height).toBeGreaterThan(split.height + 150)

    const morning = library.locator('.sigil-block-row[data-block-id="template:morning"]')
    const previewButton = button(morning, 'Preview Session card')
    await expect(morning).toBeInViewport({ ratio: 0.9 })
    await shot(page, info, 'expanded-mobile-gallery')
    await previewButton.tap()
    const preview = page.getByRole('dialog', { name: 'Block preview' })
    await expect(preview.frameLocator('iframe').getByText('Morning registration')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(previewButton).toBeFocused()
    await expect(collapse).toBeVisible()

    await collapse.tap()
    await expect(canvas).toBeVisible()
    await expect(expand).toBeFocused()
    await expect(search).toHaveValue('Morning registration')
    await expect(position).toHaveAccessibleName(/Insert at the end of Break/)

    await expand.tap()
    const insert = button(morning, 'Insert Session card')
    const card = (await insert.boundingBox())!
    const footer = (await page.locator('.sigil-sdk-footer').boundingBox())!
    const center = card.x + card.width / 2
    await page.mouse.move(center, card.y + card.height / 2)
    await page.mouse.down()
    await page.mouse.move(center, footer.y + footer.height / 2, { steps: 3 })
    await expect(canvas).toBeVisible()
    await page.mouse.up()
    await expect(parent.getByText('Morning registration')).toHaveCount(0)
    await expect(position).toHaveAccessibleName(/Insert at the end of Break/)

    await expand.tap()
    await insert.tap()
    await expect(parent.getByText('Morning registration')).toHaveCount(1)
    await expect(canvas).toBeHidden()
    await expect(search).toHaveValue('Morning registration')
    await button(library, 'Done').tap()
    await expect(canvas).toBeVisible()
    await expect(parent.getByText('Morning registration')).toBeVisible()

    await expand.tap()
    const toggleCanvasFocus = () =>
      page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('canvas-focus'),
      )
    await toggleCanvasFocus()
    await expect(canvas).toBeVisible()
    await expect(library).toBeHidden()
    await toggleCanvasFocus()
    await expect(collapse).toBeVisible()
    await expect(canvas).toBeHidden()
    await search.fill('Evening registration')
    await button(library, 'Insert Session card').tap()
    await expect(canvas).toBeVisible()
    await expect(frame.getByText('Evening registration')).toHaveAttribute(
      'data-sigil-selected',
      '1',
    )
    expect(errors).toEqual([])
  })
})

for (const width of [1440, 375]) {
  const touch = width === 375
  test.describe(width + ' px 同名範本預覽', () => {
    test.use({ viewport: { width, height: touch ? 812 : 900 }, hasTouch: touch })
    test('圖庫和指令可搜尋範本後段文案及第二張圖片', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      if (touch) await page.setViewportSize({ width: 320, height: 812 })
      const requests: string[] = []
      page.on('request', (request) => {
        if (request.url().includes('unopened-gallery-rack')) requests.push(request.url())
      })
      await page.goto(
        '/fixtures/viewport-sdk.html?templates&gallery-cards&insert-blocks&sections&search-template-content&template-notes',
      )
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-blocks-panel')
      if (touch) await use(button(panel, 'Expand block library'))
      await use(button(panel, 'Template gallery'))
      const search = panel.getByRole('searchbox')
      const cards = panel.locator('.sigil-block-row')
      const carving = cards.filter({ hasText: 'Relief printing' })
      await search.fill('collector tickets')
      await expect(cards).toHaveCount(1)
      await expect(carving.locator('.sigil-gallery-match mark')).toHaveText([
        'Collector',
        'tickets',
      ])
      await search.fill('drying rack')
      await expect(carving.locator('.sigil-gallery-photo')).toHaveCount(1)
      await expect(
        carving.getByRole('button', { name: 'Insert Exhibition card' }),
      ).toHaveAccessibleDescription(/Paper drying rack beside the press/)
      const filename = 'unopened-gallery-rack-mobile.png'
      await search.fill(filename)
      const match = carving.locator('.sigil-gallery-match mark')
      await expect(match).toHaveText(filename)
      await match.scrollIntoViewIfNeeded()
      await expect(match).toBeInViewport()
      await shot(page, info, 'secondary-image-search')
      for (const excluded of ['Internal installation notes', 'revision=staff-only']) {
        await search.fill(excluded)
        await expect(cards).toHaveCount(0)
      }

      await use(button(page, 'Search commands'))
      const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
      const query = palette.getByRole('combobox', { name: 'Search commands' })
      const result = palette.getByRole('option', { name: 'Preview Exhibition card', exact: true })
      await query.fill('orientation handoff')
      const archive = palette.getByRole('option', { name: 'Preview Archive cover', exact: true })
      await expect(archive.locator('mark')).toHaveText(['orientation', 'handoff'])
      await query.fill('collector drying rack')
      await expect(result).toHaveCount(1)
      await expect(result.locator('mark')).toHaveText(['drying', 'rack'])
      await query.fill(filename)
      await expect(result.locator('mark')).toHaveText(filename)
      expect(requests).toEqual([])
      expect(errors).toEqual([])
    })

    test('從畫布搜尋範本文案、圖片描述和檔名，並預覽正確版本', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      if (touch) await page.setViewportSize({ width: 320, height: 740 })
      const archivedRequests: string[] = []
      page.on('request', (request) => {
        if (request.url().includes('unopened-exhibition-')) archivedRequests.push(request.url())
      })
      await page.goto('/fixtures/viewport-sdk.html?templates&gallery-cards&insert-blocks&sections')
      const before = await snapshot(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(button(page, 'Search commands'))
      const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
      const search = palette.getByRole('combobox', { name: 'Search commands' })
      const card = palette.getByRole('option', { name: 'Preview Exhibition card', exact: true })
      await search.fill('maple block')
      await expect(card).toHaveCount(1)
      await expect(card.locator('mark')).toHaveText(['maple', 'block'])
      await search.fill('Exhibition card blue proofs')
      await expect(card).toHaveCount(1)
      await expect(card).toHaveAccessibleDescription(/Ink rollers beside blue proofs/)
      await expect(card.locator('mark')).toHaveText(['blue', 'proofs'])
      if (touch) {
        const clear = button(palette, 'Clear search')
        await expect(clear).toBeVisible()
        expect((await clear.boundingBox())?.width).toBe(44)
      }
      await shot(page, info, 'command-template-content')
      if (touch) await card.tap()
      else await search.press('Enter')

      const preview = page.getByRole('dialog', { name: 'Block preview', exact: true })
      await expect(
        preview.frameLocator('iframe').getByRole('heading', { name: 'Relief printing' }),
      ).toBeVisible()
      await use(button(preview, 'Back to search results'))
      await expect(search).toHaveValue('Exhibition card blue proofs')
      await expect(card).toHaveAttribute('aria-selected', 'true')

      const filename = 'unopened-exhibition-portrait.png'
      await search.fill(filename)
      const archive = palette.getByRole('option', { name: 'Preview Archive cover', exact: true })
      await expect(archive.locator('mark')).toHaveText(filename)
      await expect(archive).toHaveAccessibleDescription(new RegExp(filename.replace('.', '\\.')))
      await search.fill('edition=proof-only')
      await expect(archive).toHaveCount(0)
      expect(archivedRequests).toEqual([])
      expect(await snapshot(page)).toEqual(before)
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('在圖庫跨分類排列釘選範本，重開仍沿用新順序', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      if (touch) await page.setViewportSize({ width: 320, height: 812 })
      await page.goto('/fixtures/viewport-sdk.html?templates&insert-blocks&sections')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const library = page.locator('.sigil-blocks-panel')
      const gallery = button(library, 'Template gallery')
      const pins = button(library, 'Pinned templates')
      const arrange = button(library, 'Arrange pinned templates')
      const search = library.getByRole('searchbox')
      const categories = library.getByRole('combobox', { name: 'Template category' })
      const sort = library.getByRole('combobox', { name: 'Sort', exact: true })
      const cards = library.locator('.sigil-block-row')
      const morning = cards.filter({ hasText: 'Morning registration' })
      const evening = cards.filter({ hasText: 'Evening registration' })
      const before = await snapshot(page)

      await use(gallery)
      await use(button(morning, 'Pin Session card'))
      await use(button(evening, 'Pin Session card'))
      await sort.selectOption('pinned')
      await expect(arrange).toBeVisible()
      await use(pins)
      await sort.selectOption('name')
      await categories.selectOption({ label: 'Morning' })
      await search.fill('Morning registration')
      await expect(cards).toHaveCount(1)
      await use(arrange)

      const dialog = page.getByRole('dialog', { name: 'Arrange pinned templates' })
      const rows = dialog.getByRole('listitem')
      await expect(rows).toHaveCount(2)
      await expect(rows.first()).toContainText('Morning registration')
      const eveningRow = rows.filter({ hasText: 'Evening registration' })
      const earlier = button(eveningRow, 'Move Session card earlier')
      if (touch) await earlier.tap()
      else await earlier.press('Alt+ArrowUp')
      await expect(rows.first()).toContainText('Evening registration')
      const later = button(eveningRow, 'Move Session card later')
      await expect(later).toBeFocused()
      await expect(dialog.getByRole('status')).toHaveText('Moved Session card to position 1.')
      await shot(page, info, 'pinned-template-order')
      if (touch) await use(button(dialog, 'Done'))
      else await later.press('Escape')

      await expect(arrange).toBeFocused()
      await expect(search).toHaveValue('Morning registration')
      await expect(categories).toHaveValue('category:Morning')
      await expect(sort).toHaveValue('pinned')
      await expect(cards).toHaveCount(1)
      expect(await snapshot(page)).toEqual(before)
      await categories.selectOption({ index: 0 })
      await search.clear()
      await expect(cards.first()).toHaveAttribute('data-block-id', 'template:evening')

      await page.reload()
      await use(gallery)
      await use(pins)
      await expect(cards).toHaveCount(2)
      await expect(cards.first()).toHaveAttribute('data-block-id', 'template:evening')
      expect(errors).toEqual([])
    })

    test('範本圖庫按名稱與釘選排序，保留篩選並預覽第一筆', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      if (touch) await page.setViewportSize({ width: 320, height: 812 })
      await page.goto('/fixtures/viewport-sdk.html?templates&gallery-cards&insert-blocks&sections')
      const layers = page.getByRole('searchbox', { name: 'Search layers' })
      await layers.fill('Break')
      await layers.press('Enter')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await openLibraryForSelection(page, use)

      const panel = page.locator('.sigil-blocks-panel')
      const gallery = button(panel, 'Template gallery')
      const sort = panel.getByRole('combobox', { name: 'Sort', exact: true })
      const category = panel.getByRole('combobox', { name: 'Template category' })
      const search = panel.getByRole('searchbox')
      const cards = panel.locator('.sigil-block-row')
      const carving = cards.filter({ hasText: 'Relief printing' })
      const evening = cards.filter({ hasText: 'Open studio' })
      await expect(sort).toBeHidden()
      await use(gallery)
      await expect(cards.first()).toHaveAttribute('data-block-id', 'template:carving')
      await sort.selectOption({ label: 'By name' })
      await expect(cards.first()).toHaveAttribute('data-block-id', 'template:archive-photo')

      await category.selectOption({ label: 'Public programme' })
      await search.fill('Exhibition card')
      await expect(cards).toHaveCount(2)
      await expect(cards.first()).toHaveAttribute('data-block-id', 'template:carving')
      await sort.selectOption({ label: 'Pinned first' })
      const pin = button(evening, 'Pin Exhibition card')
      await use(pin)
      await expect(cards.first()).toHaveAttribute('data-block-id', 'template:evening')
      await expect(pin).toBeFocused()
      await expect(pin).toHaveAttribute('aria-pressed', 'true')
      await expect(carving).toBeVisible()

      await use(gallery)
      await expect(sort).toBeHidden()
      await use(gallery)
      await expect(search).toHaveValue('Exhibition card')
      await expect(category).toHaveValue('category:Public programme')
      await expect(sort).toHaveValue('pinned')
      if (touch) {
        const categoryBox = (await category.boundingBox())!
        const sortBox = (await sort.boundingBox())!
        expect(sortBox.y).toBeCloseTo(categoryBox.y)
        expect(sortBox.x).toBeGreaterThanOrEqual(categoryBox.x + categoryBox.width)
      }
      await shot(page, info, 'pinned-first-sort')
      await search.press('Enter')
      const preview = page.getByRole('dialog', { name: 'Block preview' })
      await expect(preview.frameLocator('iframe').getByText('Open studio')).toBeVisible()
      await page.keyboard.press('Escape')
      await use(pin)
      await expect(cards.first()).toHaveAttribute('data-block-id', 'template:carving')
      await expect(cards).toHaveCount(2)
      expect(errors).toEqual([])
    })

    test('在圖庫瀏覽已釘選與最近範本，批次沿用目前篩選', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      if (touch) await page.setViewportSize({ width: 320, height: 812 })
      await page.goto('/fixtures/viewport-sdk.html?templates&insert-blocks&sections')
      const layers = page.getByRole('searchbox', { name: 'Search layers' })
      await layers.fill('Break')
      await layers.press('Enter')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await openLibraryForSelection(page, use)
      const panel = page.locator('.sigil-blocks-panel')
      const gallery = button(panel, 'Template gallery')
      const search = panel.getByRole('searchbox')
      const category = panel.getByRole('combobox', { name: 'Template category' })
      const pins = button(panel, 'Pinned templates')
      const recents = button(panel, 'Recent templates')
      const cards = panel.locator('.sigil-block-row')
      const morning = cards.filter({ hasText: 'Morning registration' })
      const evening = cards.filter({ hasText: 'Evening registration' })
      await use(gallery)
      await search.fill('Session card')
      await expect(evening).toBeVisible()
      await use(button(morning, 'Pin Session card'))
      await use(pins)
      await expect(pins).toHaveAttribute('aria-pressed', 'true')
      await expect(gallery).toHaveAttribute('aria-pressed', 'true')
      await expect(search).toHaveValue('Session card')
      await expect(cards).toHaveCount(1)
      await expect(morning).toBeVisible()
      await category.selectOption({ label: 'Morning' })
      await shot(page, info, 'pinned-gallery')
      await use(button(panel, 'Add in batch'))
      const batch = page.getByRole('dialog', { name: 'Add blocks in a batch' })
      const scope = batch.getByRole('combobox', { name: 'Block source' })
      await expect(scope.locator('option:checked')).toHaveText('Pinned templates · Morning')
      await expect(batch.getByRole('checkbox', { name: /Morning registration/ })).toBeVisible()
      await expect(batch.getByRole('checkbox', { name: /Evening registration/ })).toHaveCount(0)
      await scope.selectOption({ label: 'Evening' })
      await expect(batch.getByRole('checkbox', { name: /Evening registration/ })).toBeVisible()
      await use(button(batch, 'Cancel'))
      await use(gallery)
      await expect(gallery).toHaveAttribute('aria-pressed', 'false')
      await use(gallery)
      await expect(pins).toHaveAttribute('aria-pressed', 'true')
      await expect(category).toHaveValue('category:Morning')
      await expect(search).toHaveValue('Session card')
      await use(button(morning, 'Insert Session card'))
      await expect(
        page
          .frameLocator('.sigil-canvas-iframe')
          .getByText('Morning registration', { exact: true }),
      ).toBeVisible()
      if (!(await panel.isVisible())) await openLibraryForSelection(page, use)
      if ((await gallery.getAttribute('aria-pressed')) === 'false') await use(gallery)
      await use(recents)
      await expect(recents).toHaveAttribute('aria-pressed', 'true')
      await expect(pins).toHaveAttribute('aria-pressed', 'false')
      await expect(morning).toBeVisible()
      await expect(evening).toHaveCount(0)
      expect(errors).toEqual([])
    })

    test('從圖庫依分類預覽，保留搜尋並跨分類批次插入', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?templates&insert-blocks&sections')
      const layers = page.getByRole('searchbox', { name: 'Search layers' })
      await layers.fill('Break')
      await layers.press('Enter')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await openLibraryForSelection(page, use)
      const panel = page.locator('.sigil-blocks-panel')
      await use(button(panel, 'Template gallery'))
      const search = panel.getByRole('searchbox')
      const category = panel.getByRole('combobox', { name: 'Template category' })
      await search.fill('Session card')
      await category.selectOption({ label: 'Morning' })
      const openPreview = button(panel, 'Preview Session card')
      await expect(openPreview).toHaveCount(1)
      await shot(page, info, 'category-' + width)
      await use(openPreview)
      const preview = page.getByRole('dialog', { name: 'Block preview' })
      await expect(preview.frameLocator('iframe').getByText('Morning registration')).toBeVisible()
      await expect(preview.getByRole('combobox', { name: 'Templates with this name' })).toBeHidden()
      await use(button(preview, 'Close'))
      await expect(openPreview).toBeFocused()
      await expect(category).toHaveValue('category:Morning')
      await search.fill('Evening registration')
      await expect(openPreview).toHaveCount(0)
      await use(button(panel, 'Show all categories'))
      await expect(search).toBeFocused()
      await expect(search).toHaveValue('Evening registration')
      await expect(panel.locator('.sigil-block-row')).toContainText('Evening registration')

      await search.fill('Session card')
      await category.selectOption({ label: 'Morning' })
      await use(button(panel, 'Add in batch'))
      const batch = page.getByRole('dialog', { name: 'Add blocks in a batch' })
      const scope = batch.getByRole('combobox', { name: 'Block source' })
      const batchSearch = batch.getByRole('searchbox')
      const morning = batch.getByRole('checkbox', { name: /Morning registration/ })
      const evening = batch.getByRole('checkbox', { name: /Evening registration/ })
      await expect(batchSearch).toHaveValue('Session card')
      await expect(scope).toHaveValue('category:Morning')
      await expect(evening).toHaveCount(0)
      if (touch) {
        expect((await category.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        expect((await scope.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
      if (touch) await morning.tap()
      else await morning.press('Space')
      await expect(morning).toBeChecked()
      await scope.selectOption({ label: 'All blocks' })
      await batchSearch.fill('Note')
      await expect(batch.getByRole('checkbox', { name: 'Note' })).toBeVisible()
      await scope.selectOption({ label: 'Evening' })
      await batchSearch.fill('Session card')
      if (touch) await evening.tap()
      else await evening.press('Space')
      await expect(batch.getByRole('status')).toHaveText('2 selected')
      await shot(page, info, 'category-batch-' + width)
      await use(button(batch, 'Review block order'))
      await expect(
        page.getByRole('dialog', { name: 'Review block order' }).getByRole('listitem'),
      ).toHaveText([/Morning registration/, /Evening registration/])
      await use(button(page, 'Insert together'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.getByText(/^(Morning|Evening) registration$/)).toHaveText([
        'Morning registration',
        'Evening registration',
      ])
      await expect(category).toHaveValue('category:Morning')
      await expect(search).toHaveValue('Session card')
      expect(errors).toEqual([])
    })

    test('selects batch results without changing picks outside the current search or category', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      if (touch) await page.setViewportSize({ width: 320, height: 568 })
      await page.goto('/fixtures/viewport-sdk.html?templates&insert-blocks&sections')
      const layers = page.getByRole('searchbox', { name: 'Search layers' })
      await layers.fill('Break')
      await layers.press('Enter')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const toggle = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      await openLibraryForSelection(page, use)
      const panel = page.locator('.sigil-blocks-panel')
      await use(button(panel, 'Template gallery'))
      await panel.getByRole('combobox', { name: 'Template category' }).selectOption({
        label: 'Morning',
      })
      await use(button(panel, 'Add in batch'))
      const batch = page.getByRole('dialog', { name: 'Add blocks in a batch' })
      const search = batch.getByRole('searchbox')
      const scope = batch.getByRole('combobox', { name: 'Block source' })
      const master = batch.getByRole('checkbox', { name: /^Select all results/ })
      const morning = batch.getByRole('checkbox', { name: /Morning registration/ })
      const evening = batch.getByRole('checkbox', { name: /Evening registration/ })
      const status = batch.getByRole('status')
      const before = await snapshot(page)

      await scope.selectOption({ label: 'All blocks' })
      await search.fill('Note')
      await toggle(batch.getByRole('checkbox', { name: 'Note', exact: true }))
      await search.fill('no matching blocks here')
      await expect(master).toBeDisabled()
      await expect(status).toHaveText('1 selected')

      await search.fill('Session card')
      await scope.selectOption({ label: 'All templates' })
      await expect(master).toHaveAccessibleName('Select all results (14)')
      await toggle(morning)
      await expect(master).toHaveJSProperty('indeterminate', true)
      await expect(evening).not.toBeChecked()
      await expect(status).toHaveText('2 selected')
      if (touch) {
        const label = master.locator('..')
        await expect(label).toBeInViewport({ ratio: 1 })
        expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
      await toggle(master)
      if (!touch) await expect(master).toBeFocused()
      await expect(master).toBeChecked()
      await expect(morning).toBeChecked()
      await expect(evening).toBeChecked()
      await expect(status).toHaveText('15 selected')
      await shot(page, info, 'batch-select-results')

      await scope.selectOption({ label: 'Morning' })
      await expect(master).toHaveAccessibleName('Select all results (1)')
      await toggle(master)
      await expect(morning).not.toBeChecked()
      await expect(status).toHaveText('14 selected')
      await expect.poll(() => snapshot(page)).toEqual(before)

      await use(button(batch, 'Review block order'))
      const review = page.getByRole('dialog', { name: 'Review block order' })
      const order = review.getByRole('listitem')
      await expect(order).toHaveCount(14)
      await expect(order.nth(0)).toContainText('Note')
      await expect(order.nth(1)).toContainText('Evening registration')
      await expect(order.last()).toContainText('Day 12 registration')
      await use(button(review, 'Insert together'))
      await expect(review).toBeHidden()
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.getByText('Bring a notebook')).toBeVisible()
      await expect(canvas.getByText('Evening registration')).toBeVisible()
      await expect(canvas.getByText('Morning registration')).toHaveCount(0)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil.engine.undo(),
      )
      expect((await snapshot(page)).document).toEqual(before.document)
      expect(errors).toEqual([])
    })

    test('recovers edited copies in their original order after clearing a batch filter', async ({
      page,
    }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: 568 })
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?templates&insert-blocks&sections')
      const layers = page.getByRole('searchbox', { name: 'Search layers' })
      await layers.fill('Break')
      await layers.press('Enter')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const toggle = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      await openLibraryForSelection(page, use)
      const panel = page.locator('.sigil-blocks-panel')
      await use(button(panel, 'Template gallery'))
      await panel.getByRole('combobox', { name: 'Template category' }).selectOption({
        label: 'Morning',
      })
      await use(button(panel, 'Add in batch'))
      const batch = page.locator('dialog.sigil-block-batch-dialog')
      const search = batch.getByRole('searchbox')
      const scope = batch.getByRole('combobox', { name: 'Block source' })
      const master = batch.getByRole('checkbox', { name: 'Select all results (1)' })
      const morning = batch.getByRole('checkbox', { name: /Morning registration/ })
      const status = batch.getByRole('status')
      const undo = button(batch, 'Undo selection')
      const redo = button(batch, 'Redo selection')
      const before = await snapshot(page)

      await scope.selectOption({ label: 'All blocks' })
      await search.fill('Note')
      await toggle(batch.getByRole('checkbox', { name: 'Note', exact: true }))
      await scope.selectOption({ label: 'Morning' })
      await search.fill('Session card')
      await toggle(morning)
      await use(button(batch, 'Review block order'))
      const order = batch.getByRole('listitem')
      const template = order.nth(1)
      await use(template.getByRole('button', { name: /^Add another / }))
      await use(template.getByRole('button', { name: /^Edit copy for / }))
      const copy = batch.getByRole('region', { name: 'Copy for this insertion' })
      await copy.getByRole('textbox').fill('Doors open at nine')
      await use(button(batch, 'Apply copy'))
      await use(template.getByRole('button', { name: /^Move .* up$/ }))
      await expect(order).toHaveText([/Doors open at nine/, /^Note/, /Morning registration/])
      await use(button(batch, 'Edit selection'))

      await expect(morning).toHaveAccessibleName(/2 copies selected/)
      await toggle(master)
      await expect(status).toHaveText('1 selected')
      await expect(master).not.toBeChecked()
      await expect(redo).toBeDisabled()
      await expect(undo).toBeInViewport({ ratio: 1 })
      if (touch) expect((await undo.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await shot(page, info, 'undo-cleared-batch')

      if (touch) await use(undo)
      else {
        await master.press('ControlOrMeta+z')
        await expect(master).toBeFocused()
      }
      await expect(master).toBeChecked()
      await expect(status).toHaveText('3 selected')
      await expect(undo).toBeDisabled()
      await expect(redo).toBeEnabled()
      await scope.selectOption({ label: 'Evening' })
      await use(redo)
      await expect(status).toHaveText('1 selected')
      await expect(scope).toHaveValue('category:Evening')
      await expect(search).toHaveValue('Session card')
      await use(undo)
      await expect(status).toHaveText('3 selected')
      if (!touch) await expect(redo).toBeFocused()
      expect(await snapshot(page)).toEqual(before)

      await use(button(batch, 'Review block order'))
      await expect(order).toHaveText([/Doors open at nine/, /^Note/, /Morning registration/])
      await use(button(batch, 'Insert together'))
      await expect(batch).toBeHidden()
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(
        canvas.getByText(/^(Doors open at nine|Bring a notebook|Morning registration)$/),
      ).toHaveText(['Doors open at nine', 'Bring a notebook', 'Morning registration'])
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil.engine.undo(),
      )
      expect((await snapshot(page)).document).toEqual(before.document)
      expect(errors).toEqual([])
    })

    test('從預覽釘選範本，在對照中管理兩份候選並回圖庫接續', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      if (touch) await page.setViewportSize({ width: 320, height: 760 })
      const url = '/fixtures/viewport-sdk.html?templates&gallery-cards&insert-blocks&sections'
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-blocks-panel')
      const gallery = button(panel, 'Template gallery')
      const search = panel.getByRole('searchbox')
      const cards = panel.locator('.sigil-block-row')
      const first = cards.filter({ hasText: 'Relief printing' })
      const second = cards.filter({ hasText: 'Open studio' })
      const filter = button(panel, 'Pinned templates')
      async function openGallery() {
        const layers = page.getByRole('searchbox', { name: 'Search layers' })
        await layers.fill('Break')
        await layers.press('Enter')
        await openLibraryForSelection(page, use)
        if ((await gallery.getAttribute('aria-pressed')) !== 'true') await use(gallery)
      }
      await page.goto(url)
      await openGallery()
      await search.fill('Exhibition card')
      await panel.getByRole('combobox', { name: 'Sort', exact: true }).selectOption('pinned')
      await expect(cards).toHaveCount(2)
      const trigger = button(first, 'Preview Exhibition card')
      await use(trigger)
      const preview = page.getByRole('dialog', { name: 'Block preview', exact: true })
      const pin = button(preview, 'Pin Exhibition card · Relief printing')
      const otherPin = button(preview, 'Pin Exhibition card · Open studio')
      const position = preview.getByRole('combobox', { name: 'Insertion position' })
      await expect(pin).toHaveAttribute('aria-pressed', 'false')
      await use(button(preview, 'Mobile'))
      await position.selectOption('first')
      const before = await snapshot(page)
      await use(pin)
      await expect(pin).toBeFocused()
      await expect(pin).toHaveAttribute('aria-pressed', 'true')
      await use(button(preview, 'Compare variants'))
      const modes = preview.getByRole('group', { name: 'View versions', exact: true })
      if (touch) {
        await use(button(modes, 'Comparison'))
        await expect(pin).toBeHidden()
      }
      await use(otherPin)
      await expect(otherPin).toBeFocused()
      await expect(otherPin).toHaveAttribute('aria-pressed', 'true')
      await expect(
        preview
          .getByRole('region', { name: 'Comparison version', exact: true })
          .frameLocator('iframe')
          .getByText('Open studio', { exact: true }),
      ).toBeVisible()
      const bounds = await otherPin.boundingBox()
      expect(bounds?.width).toBeGreaterThanOrEqual(44)
      expect(bounds?.height).toBeGreaterThanOrEqual(44)
      expect(await preview.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await shot(page, info, 'pin-compared-template')
      if (touch) await use(button(modes, 'Both'))
      await expect(pin).toHaveAttribute('aria-pressed', 'true')
      await use(pin)
      await expect(pin).toHaveAttribute('aria-pressed', 'false')
      await expect(otherPin).toHaveAttribute('aria-pressed', 'true')
      await expect(button(preview, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
      await expect(position).toHaveValue('first')
      expect(await snapshot(page)).toEqual(before)
      await use(button(preview, 'Close'))
      await expect(trigger).toBeFocused()
      await expect(search).toHaveValue('Exhibition card')
      await expect(cards.first()).toHaveAttribute('data-block-id', 'template:evening')
      await use(filter)
      await expect(cards).toHaveCount(1)
      await expect(second).toBeVisible()

      await page.reload()
      await openGallery()
      if ((await filter.getAttribute('aria-pressed')) !== 'true') await use(filter)
      await expect(cards).toHaveCount(1)
      await use(button(second, 'Preview Exhibition card'))
      const beforeUnpin = await snapshot(page)
      await expect(otherPin).toHaveAttribute('aria-pressed', 'true')
      await use(otherPin)
      await expect(otherPin).toHaveAttribute('aria-pressed', 'false')
      await expect(
        preview.frameLocator('iframe').getByText('Open studio', { exact: true }),
      ).toBeVisible()
      expect(await snapshot(page)).toEqual(beforeUnpin)
      await use(button(preview, 'Close'))
      await expect(search).toBeFocused()
      await expect(cards).toHaveCount(0)
      await expect(filter).toHaveAttribute('aria-pressed', 'true')
      expect(errors).toEqual([])
    })

    test('在同一頁面位置對照兩份範本，保留各自文案直到確認插入', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      if (touch) await page.setViewportSize({ width: 320, height: 760 })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto('/fixtures/viewport-sdk.html?templates&gallery-cards&insert-blocks&sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('break', {
          style: { 'max-width': '270px', padding: '16px' },
          children: [
            { id: 'context-intro', type: 'text', tagName: 'h2', content: 'Printmaking sessions' },
            { id: 'context-next', type: 'text', tagName: 'p', content: 'For registered visitors' },
          ],
        })
      })
      await page.getByRole('searchbox', { name: 'Search layers' }).fill('Break')
      await page.getByRole('searchbox', { name: 'Search layers' }).press('Enter')
      await openLibraryForSelection(page, use)
      const library = page.locator('.sigil-blocks-panel')
      await use(button(library, 'Template gallery'))
      await library.getByRole('searchbox').fill('Exhibition card')
      await use(
        button(library.locator('[data-block-id="template:carving"]'), 'Preview Exhibition card'),
      )
      const dialog = page.getByRole('dialog', { name: 'Block preview', exact: true })
      const choice = dialog.getByRole('combobox', { name: 'Templates with this name' })
      const position = dialog.getByRole('combobox', { name: 'Insertion position' })
      const copy = dialog
        .getByRole('region', { name: 'Copy for this insertion' })
        .getByRole('textbox')
        .first()
      const compare = button(dialog, 'Compare variants')
      const contextual = button(dialog, 'Compare in page')
      const pane = (name: string) => dialog.getByRole('region', { name, exact: true })
      const selected = pane('Selected version')
      const reference = pane('Comparison version')
      const target = '[data-sigil-id="break"]'
      const incoming = '[data-sigil-incoming-block]'
      const left = selected.frameLocator('iframe')
      const right = reference.frameLocator('iframe')
      await use(button(dialog, 'Mobile'))
      await position.selectOption('first')
      await use(button(dialog, 'Edit insertion copy'))
      await copy.fill('Morning relief printing')
      await choice.selectOption('template:evening')
      await copy.fill('Evening open studio')
      await choice.selectOption('template:carving')
      await expect(copy).toHaveValue('Morning relief printing')
      await use(button(dialog, 'Preview in page'))
      const before = await snapshot(page)
      await use(compare)
      await expect(contextual).toHaveAttribute('aria-pressed', 'true')
      if (touch) {
        const bounds = (await contextual.boundingBox())!
        const compareBounds = (await compare.boundingBox())!
        expect(bounds.width).toBeGreaterThan(55)
        expect(bounds.y).toBe(compareBounds.y)
      }
      for (const [preview, content] of [
        [left, 'Morning relief printing'],
        [right, 'Evening open studio'],
      ] as const) {
        await expect(preview.locator(target)).toHaveCSS('max-width', '270px')
        await expect(preview.locator(`${target} > :first-child${incoming}`)).toContainText(content)
        await expect(preview.getByText('For registered visitors')).toBeVisible()
      }
      await expect(selected.locator('iframe')).toHaveCSS('width', '375px')
      await expect(reference.locator('iframe')).toHaveCSS('width', '375px')
      await use(contextual)
      await expect(contextual).toHaveAttribute('aria-pressed', 'false')
      await expect(right.getByText('For registered visitors')).toHaveCount(0)
      await expect(right.getByText('Evening open studio')).toBeVisible()
      await use(contextual)
      await position.selectOption('last')
      await expect(left.locator(`${target} > :last-child${incoming}`)).toContainText(
        'Morning relief printing',
      )
      await expect(right.locator(`${target} > :last-child${incoming}`)).toContainText(
        'Evening open studio',
      )
      expect(await snapshot(page)).toEqual(before)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('context-next', { content: 'Check in at the courtyard' })
      })
      await expect(left.getByText('Check in at the courtyard')).toBeVisible()
      await expect(right.getByText('Check in at the courtyard')).toBeVisible()
      const beforeInsert = await snapshot(page)
      if (touch) {
        const modes = dialog.getByRole('group', { name: 'View versions', exact: true })
        await use(button(modes, 'Comparison'))
        await expect(button(modes, 'Comparison')).toHaveAttribute('aria-pressed', 'true')
        await expect(right.getByText('Evening open studio')).toBeInViewport()
        if (info.project.name === 'chromium')
          await page.screenshot({ path: info.outputPath('compare-in-page-320.png') })
      }
      await use(button(touch ? dialog.locator('footer') : reference, 'Use this version'))
      await expect(position).toHaveValue('last')
      await expect(choice).toHaveValue('template:evening')
      await expect(button(dialog, 'Preview in page')).toHaveAttribute('aria-pressed', 'true')
      await expect(dialog.frameLocator('iframe').locator(incoming)).toContainText(
        'Evening open studio',
      )
      expect(await snapshot(page)).toEqual(beforeInsert)
      await use(button(dialog, 'Insert block'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator(`${target} > :last-child`)).toContainText('Evening open studio')
      await expect(canvas.getByText('Morning relief printing')).toHaveCount(0)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil.engine.undo(),
      )
      expect((await snapshot(page)).document).toEqual(beforeInsert.document)
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('同一視窗切換同名範本，沿用裝置與位置並插入目前這份', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(
        '/fixtures/viewport-sdk.html?templates&gallery-cards&insert-blocks&sections' +
          (touch ? '&shared-heading' : ''),
      )
      const layers = page.getByRole('searchbox', { name: 'Search layers' })
      await layers.fill('Break')
      await layers.press('Enter')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await openLibraryForSelection(page, use)
      const panel = page.locator('.sigil-blocks-panel')
      await use(button(panel, 'Template gallery'))
      const search = panel.getByRole('searchbox')
      const carving = touch ? 'Cut and ink a maple block.' : 'Relief printing'
      const evening = touch ? 'Late admission for the evening exhibition.' : 'Open studio'
      await search.fill('maple block')
      await expect(panel.locator('.sigil-gallery-identity')).toHaveText(carving)
      await search.fill('Exhibition card')
      await expect(button(panel, 'Preview Exhibition card')).toHaveCount(2)
      const start = button(
        panel.locator('[data-block-id="template:carving"].sigil-block-row'),
        'Preview Exhibition card',
      )
      await expect(start).toHaveAccessibleDescription(new RegExp(carving))
      if (touch) await shot(page, info, 'shared-heading-cards')
      await use(start)
      const dialog = page.getByRole('dialog', { name: 'Block preview' })
      const choice = dialog.getByRole('combobox', { name: 'Templates with this name' })
      const position = dialog.getByRole('combobox', { name: 'Insertion position' })
      await expect(choice.locator('option')).toHaveText([carving, evening])
      await expect(dialog.frameLocator('iframe').getByText(carving, { exact: true })).toBeVisible()
      await use(button(dialog, 'Mobile'))
      await position.selectOption('first')
      const before = await snapshot(page)
      const compare = button(dialog, 'Compare variants')
      await use(compare)
      const selectedVersion = dialog.getByRole('region', { name: 'Selected version', exact: true })
      const comparisonVersion = dialog.getByRole('region', {
        name: 'Comparison version',
        exact: true,
      })
      await expect(compare).toHaveAttribute('aria-pressed', 'true')
      await expect(dialog.locator('iframe')).toHaveCount(2)
      await expect(
        selectedVersion.frameLocator('iframe').getByText(carving, { exact: true }),
      ).toBeVisible()
      await expect(
        comparisonVersion.frameLocator('iframe').getByText(evening, { exact: true }),
      ).toBeVisible()
      await use(button(dialog, 'Desktop'))
      await expect(selectedVersion.locator('iframe')).toHaveCSS('width', '960px')
      await expect(comparisonVersion.locator('iframe')).toHaveCSS('width', '960px')
      await use(button(dialog, 'Mobile'))
      await expect(selectedVersion.locator('iframe')).toHaveCSS('width', '375px')
      await expect(comparisonVersion.locator('iframe')).toHaveCSS('width', '375px')
      const firstBox = (await selectedVersion.boundingBox())!
      const secondBox = (await comparisonVersion.boundingBox())!
      if (touch) {
        expect(secondBox.y).toBeGreaterThanOrEqual(firstBox.y + firstBox.height)
        await expect(
          comparisonVersion.frameLocator('iframe').getByText(evening, { exact: true }),
        ).toBeInViewport()
      } else {
        expect(secondBox.x).toBeGreaterThanOrEqual(firstBox.x + firstBox.width)
        expect((await selectedVersion.locator('iframe').boundingBox())!.y).toBeCloseTo(
          (await comparisonVersion.locator('iframe').boundingBox())!.y,
        )
      }
      expect(await snapshot(page)).toEqual(before)
      await shot(page, info, 'same-name-compare-' + width)
      if (touch) {
        const mode = dialog.getByRole('group', { name: 'View versions', exact: true })
        await use(button(mode, 'Comparison'))
        await expect(button(mode, 'Comparison')).toHaveAttribute('aria-pressed', 'true')
        await expect(
          comparisonVersion.frameLocator('iframe').getByText(evening, { exact: true }),
        ).toBeInViewport()
        await expect(button(dialog, 'Insert selected version')).toHaveCount(0)
        const useCompared = button(dialog.locator('footer'), 'Use this version')
        await expect(useCompared).toBeInViewport()
        if (info.project.name === 'chromium')
          await page.screenshot({ path: info.outputPath('template-single-view-375.png') })
        await use(useCompared)
      } else await use(button(comparisonVersion, 'Use this version'))
      await expect(choice).toBeFocused()
      await expect(choice).toHaveValue('template:evening')
      await expect(compare).toHaveAttribute('aria-pressed', 'false')
      await expect(dialog.locator('iframe')).toHaveCount(1)
      await expect(dialog.frameLocator('iframe').getByText(evening, { exact: true })).toBeVisible()
      await expect(dialog.getByRole('listitem').filter({ hasText: 'New' })).toContainText(evening)
      await expect(button(dialog, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
      await expect(position).toHaveValue('first')
      expect(await snapshot(page)).toEqual(before)
      if (touch) {
        await expect(choice).toBeInViewport({ ratio: 1 })
        expect((await choice.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        expect((await position.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
      await shot(page, info, 'same-name-' + width)
      await use(button(dialog, 'Close'))
      await expect(start).toBeFocused()
      await expect(search).toHaveValue('Exhibition card')

      await search.fill('')
      await use(start)
      await use(button(dialog, 'Mobile'))
      await position.selectOption('first')
      const navigation = dialog.getByRole('group', { name: 'Browse block results', exact: true })
      await expect(navigation.getByRole('note')).toContainText('1 / 3')
      await use(button(navigation, 'Next result'))
      await expect(choice).toHaveValue('template:evening')
      await use(button(navigation, 'Next result'))
      await expect(navigation.getByRole('note')).toContainText('3 / 3')
      await expect(dialog.locator('.sigil-block-preview-label strong')).toHaveText('Archive cover')
      await expect(choice).toBeHidden()
      await expect(button(dialog, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
      await expect(position).toHaveValue('first')
      const compareTemplates = button(dialog, 'Compare templates')
      await use(compareTemplates)
      const counterpart = dialog.getByRole('combobox', { name: 'Compare with', exact: true })
      await expect(counterpart).toHaveValue('template:carving')
      await expect(counterpart.locator('option').first()).toHaveText('Exhibition card · ' + carving)
      await counterpart.selectOption('template:evening')
      await expect(
        comparisonVersion.frameLocator('iframe').getByText(evening, { exact: true }),
      ).toBeVisible()
      if (touch && info.project.name === 'chromium') {
        await counterpart.scrollIntoViewIfNeeded()
        await page.screenshot({ path: info.outputPath('compare-templates-mobile.png') })
      }
      await use(button(comparisonVersion, 'Use this version'))
      await expect(choice).toHaveValue('template:evening')
      await use(compare)
      await counterpart.selectOption('template:archive-photo')
      await expect(counterpart.locator('option:checked')).toHaveText(/^Archive cover/)
      await use(button(comparisonVersion, 'Use this version'))
      await expect(compareTemplates).toBeFocused()
      await expect(choice).toBeHidden()
      await expect(button(dialog, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
      await expect(position).toHaveValue('first')
      await use(button(navigation, 'Previous result'))
      await expect(choice).toHaveValue('template:evening')
      await expect(dialog.frameLocator('iframe').getByText(evening, { exact: true })).toBeVisible()
      expect(await snapshot(page)).toEqual(before)
      if (touch) await shot(page, info, 'browse-gallery-' + width)
      await use(button(dialog, 'Close'))
      await expect(start).toBeFocused()
      await expect(search).toHaveValue('')

      await search.fill('Exhibition card')
      await use(start)
      await position.selectOption('first')
      await use(compare)
      await use(button(comparisonVersion, 'Use this version'))
      await use(button(dialog, 'Insert block'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(
        canvas.locator('[data-sigil-id="break"]').getByText(evening, { exact: true }),
      ).toHaveCount(1)
      await expect(canvas.getByText(carving, { exact: true })).toHaveCount(0)
      expect(errors).toEqual([])
    })
  })
}

test('畫布照片較晚載入時，已打開的範本卡會補上縮圖並保留焦點', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const urls: string[] = []
  await page.route(/workshop-printmaking[^/]*\.webp(?:\?|$)/, async (route) => {
    urls.push(route.request().url())
    await held
    await route.continue()
  })
  try {
    const response = await page.goto(
      '/fixtures/viewport-sdk.html?templates&gallery-cards&insert-blocks&image-width',
      { waitUntil: 'domcontentloaded' },
    )
    expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
    const panel = page.locator('.sigil-blocks-panel')
    await button(panel, 'Template gallery').press('Enter')
    const card = panel.locator('.sigil-block-row[data-block-id="template:carving"]')
    const slot = card.locator('.sigil-gallery-photo')
    await expect(slot).toBeVisible()
    const fallback = slot.getByText(/workshop-printmaking[^/]*\.webp/)
    await expect(fallback).toBeVisible()
    await expect.poll(() => urls.length).toBeGreaterThan(0)
    const initialRequests = urls.length
    const search = panel.getByRole('searchbox')
    await search.fill('maple block')
    await search.press('ArrowDown')
    const insert = button(card, 'Insert Exhibition card')
    await expect(insert).toBeFocused()
    const height = (await insert.boundingBox())!.height
    release()
    const thumb = slot.locator('canvas')
    await expect(thumb).toBeVisible()
    await expect(fallback).toBeHidden()
    await expect(insert).toBeFocused()
    expect((await insert.boundingBox())!.height).toBe(height)
    expect(urls).toHaveLength(initialRequests)
    const original = page
      .frameLocator('.sigil-canvas-iframe')
      .locator('[data-sigil-id="cover-photo"]')
    const pixelError = difference(await photoPixels(original), await photoPixels(thumb))
    expect(pixelError).toBeLessThan(5)
    expect(errors).toEqual([])
    await info.attach('delayed-gallery-image', {
      contentType: 'application/json',
      body: JSON.stringify({
        requests: urls.length,
        additionalRequests: urls.length - initialRequests,
        focused: true,
        pixelError,
        height,
      }),
    })
  } finally {
    release()
  }
})

test('範本圖庫可找到未展開的卡片，返回時保留既有的釘選與搜尋', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const response = await page.goto(
    '/fixtures/viewport-sdk.html?templates&insert-blocks&mobile-image',
  )
  expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
  const panel = page.locator('.sigil-blocks-panel')
  const search = panel.getByRole('searchbox')
  await search.fill('Note')
  const note = button(panel, 'Insert Note')
  await expect(note).toBeVisible()
  await button(panel, 'Pin Note').press('Enter')
  const pinned = panel.locator('.sigil-blocks-pin-filter')
  await pinned.press('Enter')
  const toggle = button(panel, 'Template gallery')
  await toggle.press('Enter')
  await expect(search).toHaveValue('')
  const more = button(panel, 'Show more templates')
  await expect(panel.locator('.sigil-block-row')).toHaveCount(12)
  const last = panel.locator('.sigil-block-row[data-block-id="template:day-12"]')
  await expect(last).toHaveCount(0)
  await button(
    panel.locator('.sigil-block-row[data-block-id="template:day-1"]'),
    'Preview Session card',
  ).press('Enter')
  const preview = page.getByRole('dialog', { name: 'Block preview' })
  await preview
    .getByRole('combobox', { name: 'Templates with this name' })
    .selectOption('template:day-12')
  await expect(preview.frameLocator('iframe').getByText('Day 12 registration')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(last).toHaveCount(0)
  await search.fill('Day 12 registration')
  await expect(last).toBeVisible()
  await expect(panel.locator('.sigil-block-row')).toHaveCount(1)
  await toggle.press('Enter')
  await expect(search).toHaveValue('Note')
  await expect(pinned).toHaveAttribute('aria-pressed', 'true')
  await expect(note).toBeVisible()
  await toggle.press('Enter')
  await expect(search).toHaveValue('Day 12 registration')
  await search.fill('')
  await more.press('Enter')
  await expect(panel.locator('.sigil-block-row')).toHaveCount(14)
  const focus = panel.locator('.sigil-block-item:focus')
  await expect(focus).toHaveAttribute('data-block-id', 'template:day-11')
  await page.keyboard.press('ArrowDown')
  await expect(button(last, 'Insert Session card')).toBeFocused()
  const results = panel.locator('.sigil-blocks-list')
  const position = () => results.evaluate((el) => el.scrollTop)
  const galleryTop = await position()
  expect(galleryTop).toBeGreaterThan(100)
  await expect(toggle).toBeInViewport({ ratio: 1 })
  await toggle.press('Enter')
  await expect(note).toBeVisible()
  expect(await position()).toBe(0)
  await toggle.press('Enter')
  await expect(panel.locator('.sigil-block-row')).toHaveCount(14)
  await expect.poll(async () => Math.abs((await position()) - galleryTop)).toBeLessThan(2)
  await expect(toggle).toBeFocused()
  const previewMode = page.locator('.sigil-canvas-mode-btn')
  await previewMode.click()
  await expect(panel).toBeHidden()
  await previewMode.click()
  await expect(toggle).toBeInViewport({ ratio: 1 })
  await expect.poll(async () => Math.abs((await position()) - galleryTop)).toBeLessThan(2)
  if (info.project.name === 'chromium')
    await info.attach('resumed-gallery-sdk', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await toggle.press('ArrowDown')
  await expect(focus).toBeInViewport({ ratio: 1 })
  await expect(focus).not.toHaveAttribute(
    'data-block-id',
    (await results.locator('.sigil-block-item').first().getAttribute('data-block-id'))!,
  )
  await button(last, 'Insert Session card').press('Enter')
  await expect(
    page.frameLocator('.sigil-canvas-iframe').getByText('Day 12 registration'),
  ).toHaveCount(1)
  expect(errors).toEqual([])
  await info.attach('gallery-catalog-state', {
    contentType: 'application/json',
    body: JSON.stringify({
      firstPage: 12,
      totalTemplates: 14,
      previousPinnedSearch: 'Note',
      expandedFocus: 'template:day-11',
    }),
  })
})

test('重開工作區後可接續圖庫篩選，條件失效時可清除', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const fixture = '/fixtures/viewport-sdk.html?templates&insert-blocks&sections'
  const session = '&workspace-session=gallery-reading'
  const cardsUrl = fixture + '&gallery-cards'
  await page.goto(cardsUrl + session)
  const before = await snapshot(page)
  const library = page.locator('.sigil-blocks-panel')
  const openGallery = button(library, 'Template gallery')
  const query = library.getByRole('searchbox')
  const category = library.getByRole('combobox', { name: 'Template category' })
  const sort = library.getByRole('combobox', { name: 'Sort', exact: true })
  const pins = button(library, 'Pinned templates')
  const cards = library.locator('.sigil-block-row')
  const evening = cards.filter({ hasText: 'Open studio' })

  await openGallery.press('Enter')
  await query.fill('Exhibition card')
  await category.selectOption({ label: 'Public programme' })
  await sort.selectOption({ label: 'By name' })
  await button(evening, 'Pin Exhibition card').press('Enter')
  await pins.press('Enter')
  await expect(cards).toHaveCount(1)
  expect(await snapshot(page)).toEqual(before)

  await page.reload()
  await expect(openGallery).toHaveAttribute('aria-pressed', 'false')
  await openGallery.press('Enter')
  await expect(query).toHaveValue('Exhibition card')
  await expect(category).toHaveValue('category:Public programme')
  await expect(sort).toHaveValue('name')
  await expect(pins).toHaveAttribute('aria-pressed', 'true')
  await expect(cards).toHaveCount(1)
  await expect(evening).toBeVisible()
  await shot(page, info, 'restored-gallery-filters')

  await page.goto(cardsUrl + '&workspace-session=another-gallery')
  await openGallery.press('Enter')
  await expect(query).toHaveValue('')
  await expect(category).toHaveValue('all-templates')
  await expect(sort).toHaveValue('default')
  await expect(pins).toHaveAttribute('aria-pressed', 'false')
  await expect(cards).toHaveCount(3)

  await page.goto(fixture + session)
  await openGallery.press('Enter')
  await expect(category).toHaveValue('all-templates')
  await expect(query).toHaveValue('Exhibition card')
  await expect(sort).toHaveValue('name')
  await expect(cards).toHaveCount(0)
  await button(library, 'Clear template filters').press('Enter')
  await expect(query).toBeFocused()
  await expect(query).toHaveValue('')
  await expect(pins).toHaveAttribute('aria-pressed', 'false')
  await expect(cards).toHaveCount(12)
  await page.reload()
  await openGallery.press('Enter')
  await expect(query).toHaveValue('')
  await expect(sort).toHaveValue('name')
  await expect(cards).toHaveCount(12)
  expect(errors).toEqual([])
})

test.describe('320 px 觸控工作坊', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

  test('儲存雙圖封面後重開工作坊，在圖庫查看兩張實際縮圖再插入', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    const response = await page.goto('/activity/')
    expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
    const frame = page.locator('.sigil-canvas-iframe')
    await button(page, '區塊').tap()
    const library = page.locator('.sigil-blocks-panel')
    await expect(button(library, '範本圖庫')).toBeHidden()
    await button(page.locator('[data-compact-panel="blocks"]'), '關閉面板').tap()
    const original = frame.contentFrame().locator('[data-sigil-id="activity-image"]')
    await expect(original).toHaveJSProperty('naturalWidth', 1200)
    const desktopPixels = await photoPixels(original)
    const portrait = await original.evaluate((img: HTMLImageElement) => {
      const crop = document.createElement('canvas')
      crop.width = 130
      crop.height = 180
      crop.getContext('2d')!.drawImage(img, 25, 160, 260, 360, 0, 0, 130, 180)
      return crop.toDataURL('image/png')
    })
    async function selectCover() {
      await original.scrollIntoViewIfNeeded()
      const area = (await original.boundingBox())!
      const bounds = (await frame.boundingBox())!
      await page.touchscreen.tap(
        (Math.max(area.x, bounds.x) + Math.min(area.x + area.width, bounds.x + bounds.width)) / 2,
        (Math.max(area.y, bounds.y) + Math.min(area.y + area.height, bounds.y + bounds.height)) / 2,
      )
      await expect(original).toHaveAttribute('data-sigil-selected', '1')
    }
    await selectCover()
    await button(page, '圖層／設定').tap()
    const settings = page.locator('[data-compact-panel="settings"]')
    await button(settings, '元件設定').tap()
    await button(
      settings.getByRole('group', { name: '手機版圖片', exact: true }),
      '選擇手機圖片',
    ).tap()
    const choosing = page.waitForEvent('filechooser')
    await button(page.getByRole('dialog', { name: '媒體庫' }), '加入裝置照片').tap()
    await (
      await choosing
    ).setFiles({
      name: '版畫局部.png',
      mimeType: 'image/png',
      buffer: Buffer.from(portrait.split(',')[1]!, 'base64'),
    })
    await expect(original).toHaveJSProperty('naturalWidth', 130)
    const mobilePixels = await photoPixels(original)
    await button(settings, '關閉面板').tap()
    async function tool(name: string) {
      const control = button(page, name)
      if (!(await control.isVisible())) await button(page, '更多工具').tap()
      await control.tap()
    }
    await tool('存為範本')
    const dialog = page.getByRole('dialog', { name: '存為範本', exact: true })
    const label = '秋季版畫展封面'
    await dialog.getByRole('textbox', { name: '範本名稱' }).fill(label)
    await button(dialog, '儲存範本').tap()
    await button(dialog, '完成').tap()
    await page.locator('.host-options > summary').tap()
    const drafts = page.getByRole('navigation', { name: '本機草稿' })
    await drafts.getByRole('textbox', { name: '新草稿名稱' }).fill('週末版畫小聚')
    await button(drafts, '建立並開啟').tap()
    await expect(page.locator('#workspace-title')).toHaveText('週末版畫小聚')
    const panel = page.locator('.sigil-blocks-panel')
    const toggle = button(panel, '範本圖庫')
    const gallerySearch = panel.getByRole('searchbox', { name: '搜尋範本名稱或內容' })
    const gallerySort = panel.getByRole('combobox', { name: '排序' })
    await button(page, '區塊').tap()
    await toggle.tap()
    await gallerySearch.fill('秋季版畫展')
    await gallerySort.selectOption('name')

    await page.reload()
    await expect(original).toHaveJSProperty('naturalWidth', 1200)
    await selectCover()
    const toolbar = page.getByRole('toolbar', { name: '元件操作' })
    const add = button(toolbar, '在此新增區塊')
    if (!(await add.isVisible())) {
      await button(toolbar, '更多元件操作').tap()
      await toolbar.getByRole('searchbox', { name: '搜尋元件操作' }).fill('在此新增區塊')
    }
    await add.tap()
    const position = panel.getByRole('combobox', { name: '插入位置' })
    await expect(position).toHaveValue('after')
    await toggle.tap()
    await expect(gallerySearch).toHaveValue('秋季版畫展')
    await expect(gallerySort).toHaveValue('name')
    await expect(panel.getByRole('button', { name: /^插入選項/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    await expect(position).toBeHidden()
    const fileActions = button(panel, '範本檔案')
    await fileActions.tap()
    const fileMenu = page.getByRole('menu', { name: '範本檔案', exact: true })
    await expect(fileMenu.getByRole('menuitem', { name: '匯入範本' })).toBeEnabled()
    await expect(fileMenu.getByRole('menuitem', { name: '下載範本套件' })).toBeEnabled()
    await page.keyboard.press('Escape')
    await expect(fileActions).toBeFocused()
    const row = panel.locator('.sigil-block-row').filter({ has: button(page, '插入 ' + label) })
    await expect(row).toContainText('版畫紙樣')
    const photos = row.locator('.sigil-gallery-photo[data-ready] :is(canvas,img)')
    await expect(photos).toHaveCount(2)
    const errorsByDevice = [
      difference(desktopPixels, await photoPixels(photos.nth(0))),
      difference(mobilePixels, await photoPixels(photos.nth(1))),
    ]
    expect(difference(desktopPixels, mobilePixels)).toBeGreaterThan(15)
    expect(Math.max(...errorsByDevice)).toBeLessThan(5)
    const insert = button(row, '插入 ' + label)
    const box = (await insert.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(320)
    expect(box.height).toBeGreaterThanOrEqual(44)
    const overflow = await panel.evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow).toBeLessThanOrEqual(1)
    await shot(page, info, 'mobile')
    await insert.tap()
    const image = frame.contentFrame().locator('picture > img')
    await expect(image).toHaveAttribute('data-sigil-selected', '1')
    await expect(image).toHaveJSProperty('naturalWidth', 130)
    expect(errors).toEqual([])
    await info.attach('touch-gallery', {
      contentType: 'application/json',
      body: JSON.stringify({
        errorsByDevice,
        overflow,
        viewport: 320,
        insertHeight: box.height,
        selectedCopy: true,
      }),
    })
  })
})
