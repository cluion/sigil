import { readFile } from 'node:fs/promises'
import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

// Playwright snapshots would inject scripts into the reader comparison frames.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 分享卡片' : '桌面分享卡片', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 640 : 900 },
      hasTouch: touch,
    })

    test('Studio 預覽分享卡片並下載對應的完整頁首', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.addInitScript(() => {
        localStorage.setItem(
          'sigil-demo-activity-v1',
          JSON.stringify({
            version: 1,
            root: {
              id: 'event',
              type: 'section',
              children: [{ id: 'heading', type: 'text', tagName: 'h1', content: '週末版畫' }],
            },
            meta: { title: '版畫頁草稿' },
          }),
        )
      })
      await page.goto('/activity/')
      const imageBody = await page.evaluate(() => {
        const canvas = document.createElement('canvas')
        canvas.width = 96
        canvas.height = 48
        const context = canvas.getContext('2d')!
        context.fillStyle = '#e8d7b7'
        context.fillRect(0, 0, 96, 48)
        context.fillStyle = '#453660'
        context.fillRect(16, 9, 64, 30)
        return canvas.toDataURL('image/png').split(',')[1]!
      })
      let loads = 0
      await page.route('**/share-cover.png?version=2&view=wide', async (route) => {
        loads++
        await route.fulfill({ contentType: 'image/png', body: Buffer.from(imageBody, 'base64') })
      })
      const button = (root: Locator | typeof page, name: string) =>
        root.getByRole('button', { name, exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const exportButton = button(page, '匯出')
      if (!(await exportButton.isVisible())) await use(button(page, '更多工具'))
      await use(exportButton)
      const exportDialog = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
      const metaButton = button(exportDialog, '頁面標題與摘要')
      await use(metaButton)
      const metadata = page.getByRole('dialog', { name: '頁面標題與摘要', exact: true })
      await metadata.getByRole('textbox', { name: '分頁標題', exact: true }).fill('版畫 & 報名')
      await metadata
        .getByRole('textbox', { name: '頁面摘要', exact: true })
        .fill('六月週末 "開放報名"')
      const sharing = metadata.locator('summary', { hasText: '網址與分享卡片' })
      await use(sharing)
      const canonical = metadata.getByRole('textbox', { name: '正式頁面網址', exact: true })
      const image = metadata.getByRole('textbox', { name: '分享圖片網址', exact: true })
      const apply = button(metadata, '套用')
      const published = 'https://events.example.com/workshop?ref=$2&room=main'
      await canonical.fill(published + '#times')
      await expect(apply).toBeDisabled()
      await canonical.fill(published)
      await image.fill('/share-cover.png')
      await expect(apply).toBeDisabled()
      const imageUrl = new URL('/share-cover.png?version=2&view=wide', page.url()).href
      await image.fill(imageUrl)
      await metadata
        .getByRole('textbox', { name: '分享圖片描述', exact: true })
        .fill('米色背景上的版畫作品')
      const preview = metadata.getByRole('region', { name: '分享卡片預覽', exact: true })
      expect(loads).toBe(0)
      await use(button(preview, '查看分享圖片'))
      const photo = preview.getByRole('img', { name: '米色背景上的版畫作品' })
      const imageView = preview.getByRole('combobox', { name: '圖片檢視', exact: true })
      await expect(photo).toBeVisible()
      await expect(imageView).toHaveValue('wide')
      if (!touch) await expect(imageView).toBeFocused()
      await expect(preview.getByText('原圖 96 × 48 px', { exact: true })).toBeVisible()
      const ratio = () =>
        photo.evaluate((element) => {
          const { width, height } = element.getBoundingClientRect()
          return width / height
        })
      await expect.poll(ratio).toBeCloseTo(1.91, 2)
      await imageView.selectOption('square')
      await expect(photo).toHaveCSS('object-fit', 'cover')
      await expect.poll(ratio).toBeCloseTo(1, 2)
      await expect(photo).toBeInViewport({ ratio: 0.98 })
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('share-image-square-320.png'),
          animations: 'disabled',
        })
      }
      await imageView.selectOption('original')
      await expect(photo).toHaveCSS('object-fit', 'contain')
      await expect.poll(ratio).toBeCloseTo(2, 2)
      expect(loads).toBe(1)
      await expect(image).toHaveValue(imageUrl)
      await expect(preview).toContainText('版畫 & 報名')
      await expect(preview).toContainText(published)
      await expect(apply).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'share-card-320' : 'share-card-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(apply)
      await expect(exportDialog).toBeVisible()
      const fragment = await exportDialog.locator('textarea').inputValue()
      expect(fragment).not.toContain('og:image')
      const downloaded = page.waitForEvent('download')
      await use(button(exportDialog, '下載 .html'))
      const result = await downloaded
      const html = await readFile((await result.path())!, 'utf8')
      expect(html).toContain(
        '<link rel="canonical" href="https://events.example.com/workshop?ref=$2&amp;room=main" />',
      )
      expect(html).toContain('<meta property="og:type" content="website" />')
      expect(html).toContain('<meta property="og:title" content="版畫 &amp; 報名" />')
      expect(html).toContain(
        '<meta property="og:description" content="六月週末 &quot;開放報名&quot;" />',
      )
      expect(html).toContain(
        `<meta property="og:image" content="${imageUrl.replace('&', '&amp;')}" />`,
      )
      expect(html).toContain('<meta property="og:image:alt" content="米色背景上的版畫作品" />')
      expect(html).toContain(
        '<meta property="og:url" content="https://events.example.com/workshop?ref=$2&amp;room=main" />',
      )
      await use(metaButton)
      await expect(canonical).toHaveValue(published)
      await expect(image).toHaveValue(imageUrl)
      await image.fill('')
      await use(apply)
      const canonicalOnly = page.waitForEvent('download')
      await use(button(exportDialog, '下載 .html'))
      const pageHead = await readFile((await (await canonicalOnly).path())!, 'utf8')
      expect(pageHead).toContain(
        '<link rel="canonical" href="https://events.example.com/workshop?ref=$2&amp;room=main" />',
      )
      expect(pageHead).not.toContain('property="og:')
      await use(metaButton)
      const choose = button(metadata, '挑選分享圖片')
      const picker = page.getByRole('dialog', { name: '挑選分享圖片', exact: true })
      await use(choose)
      await expect(picker).toBeVisible()
      await button(picker, '關閉').press('Escape')
      await expect(picker).toBeHidden()
      await expect(choose).toBeFocused()
      await expect(canonical).toHaveValue(published)
      await expect(image).toBeEmpty()
      await use(choose)
      const cover = button(picker, '工作坊版畫照片')
      const coverUrl = await cover.locator('img').getAttribute('src')
      if (touch && info.project.name === 'chromium') {
        await info.attach('share-picker-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(cover)
      await expect(picker).toBeHidden()
      await expect(image).toHaveValue(coverUrl!)
      await expect(preview.getByRole('img', { name: '米色背景上的版畫作品' })).toBeVisible()
      await expect(choose).toBeFocused()
      await use(apply)
      const withAsset = page.waitForEvent('download')
      await use(button(exportDialog, '下載 .html'))
      const pickedHead = await readFile((await (await withAsset).path())!, 'utf8')
      expect(pickedHead).toContain(`<meta property="og:image" content="${coverUrl}" />`)
      expect(errors).toEqual([])
    })
  })
}

test('embedded editor previews page details and restores them as one history step', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&image-width')
  const label = 'Page title and description'
  const search = page.getByRole('button', { name: 'Search commands', exact: true })
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  await search.press('Enter')
  const input = palette.getByRole('combobox')
  await input.fill(label)
  await expect(palette.getByRole('option', { name: label, exact: true })).toBeVisible()
  await input.press('Enter')
  const dialog = page.getByRole('dialog', { name: label, exact: true })
  const title = dialog.getByRole('textbox', { name: 'Browser tab title' })
  await expect(title).toBeFocused()
  await title.fill('Weekend print workshop')
  await dialog
    .getByRole('textbox', { name: 'Page description' })
    .fill('Find a morning or evening session.')
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const context = canvas.getContext('2d')!
    context.fillStyle = '#4338ca'
    context.fillRect(0, 0, 32, 32)
    return canvas.toDataURL().split(',')[1]!
  })
  const icon = dialog.getByLabel('Browser tab icon', { exact: true })
  await expect(icon).toHaveAccessibleName('Browser tab icon Choose PNG')
  await icon.setInputFiles({
    name: 'workshop.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  })
  const preview = dialog.getByRole('region', { name: 'Title and description preview' })
  await expect(preview.locator('canvas')).toBeVisible()
  await expect(preview).toContainText('Weekend print workshop')
  await expect(preview).toContainText('Find a morning or evening session.')
  await dialog.locator('summary', { hasText: 'URL and share card' }).press('Enter')
  await dialog
    .getByRole('textbox', { name: 'Canonical URL', exact: true })
    .fill('https://events.example.com/workshops')
  const choose = dialog.getByRole('button', { name: 'Choose share image', exact: true })
  await choose.press('Enter')
  const picker = page.getByRole('dialog', { name: 'Choose share image', exact: true })
  const photograph = picker.getByRole('button', { name: 'Workshop cover', exact: true })
  const photographUrl = await photograph.locator('img').getAttribute('src')
  await photograph.press('Enter')
  await expect(choose).toBeFocused()
  await expect(dialog.getByRole('textbox', { name: 'Share image URL' })).toHaveValue(photographUrl!)
  await expect(dialog.getByRole('textbox', { name: 'Share image description' })).toHaveValue(
    'People arranging printed papers',
  )
  await title.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(search).toBeFocused()
  const readMetadata = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().meta)
  expect(await readMetadata()).toMatchObject({
    seoTitle: 'Weekend print workshop',
    description: 'Find a morning or evening session.',
    icon: expect.stringMatching(/^data:image\/png;base64,/),
    canonicalUrl: 'https://events.example.com/workshops',
    shareImageUrl: photographUrl,
    shareImageAlt: 'People arranging printed papers',
  })
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect((await readMetadata())?.seoTitle).toBeUndefined()
  expect((await readMetadata())?.description).toBeUndefined()
  expect((await readMetadata())?.icon).toBeUndefined()
  expect((await readMetadata())?.canonicalUrl).toBeUndefined()
  expect((await readMetadata())?.shareImageUrl).toBeUndefined()
  expect((await readMetadata())?.shareImageAlt).toBeUndefined()
  expect(errors).toEqual([])
})

test('embedded editor applies reading settings and keeps both previews current', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const label = 'Page language and reading direction'
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  const query = palette.getByRole('combobox')
  await query.fill(label)
  await expect(palette.getByRole('option', { name: label, exact: true })).toBeVisible()
  await query.press('Enter')
  const dialog = page.getByRole('dialog', { name: label, exact: true })
  const language = dialog.getByLabel('Content language', { exact: true })
  await expect(language).toBeFocused()
  await language.fill('es-419')
  await dialog.getByRole('combobox', { name: 'Reading direction', exact: true }).selectOption('ltr')
  await dialog.getByRole('button', { name: 'Apply', exact: true }).press('Enter')
  await expect(dialog).toBeHidden()
  const canvas = page.frameLocator('iframe[title="Canvas"]').locator('html')
  await expect(canvas).toHaveAttribute('lang', 'es-419')
  await expect(canvas).toHaveAttribute('dir', 'ltr')
  await page.getByRole('button', { name: 'Preview', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Compare devices', exact: true }).press('Enter')
  const comparison = page.getByRole('dialog', { name: 'Compare devices', exact: true })
  function readingSettings() {
    return comparison.evaluate((element) =>
      [...element.querySelectorAll('iframe')].map((frame) => ({
        language: frame.contentDocument?.documentElement.lang,
        direction: frame.contentDocument?.documentElement.dir,
      })),
    )
  }
  await expect.poll(readingSettings).toEqual([
    { language: 'es-419', direction: 'ltr' },
    { language: 'es-419', direction: 'ltr' },
  ])
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.updatePageMetadata?.(engine.toJSON().meta, { language: 'ar', direction: 'rtl' })
  })
  await expect.poll(readingSettings).toEqual([
    { language: 'ar', direction: 'rtl' },
    { language: 'ar', direction: 'rtl' },
  ])
  expect(errors).toEqual([])
})
