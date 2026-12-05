import { expect, test, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { findNode } from '@cluion/sigil-core'
import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { prepareDemo } from './demo-fixture'
import { enforcedPolicy } from './security-policy'

// Comparison frames disable scripts, including Playwright trace snapshot injection.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test('樣式表在閱讀、裝置比較與獨立 HTML 依寬度生效，並侷限於文件', async ({
  page,
  browser,
}, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const response = await page.goto('/fixtures/viewport-sdk.html?responsive-source')
  expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
  const sdk = () =>
    page.evaluate(() => {
      const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
      return { doc: editor.toJSON(), dirty: editor.isDirty() }
    })
  const before = await sdk()
  expect(before.dirty).toBe(false)
  expect(before.doc.stylesheets?.map((sheet) => sheet.id)).toEqual([
    'base-workshop',
    'art-direction',
  ])
  expect(findNode(before.doc.root, 'art-photo')?.style).not.toHaveProperty('object-fit')
  await button(page, 'Preview').press('Enter')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const photo = frame.getByRole('img', { name: 'Workshop artwork' })
  const title = frame.getByRole('heading', { name: 'Workshop agenda' })
  for (const [device, position, height] of [
    ['Desktop', '22% 45%', 800],
    ['Mobile', '78% 55%', 600],
    ['Desktop', '22% 45%', 800],
  ] as const) {
    await button(page, device).press('Enter')
    await expect(photo).toHaveCSS('object-fit', 'cover')
    await expect(photo).toHaveCSS('object-position', position)
    await expect(photo).toHaveJSProperty('naturalHeight', height)
    await expect(title).toHaveCSS('font-size', device === 'Mobile' ? '16px' : '32px')
    await expect(title).toHaveCSS('letter-spacing', device === 'Mobile' ? '2px' : '1px')
  }
  await button(page, 'Compare devices').press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Compare devices' })
  const pane = (index: number) =>
    dialog
      .locator('iframe')
      .nth(index)
      .evaluate((frame: HTMLIFrameElement) => {
        const win = frame.contentWindow!
        const element = frame.contentDocument?.querySelector('.workshop-cover')
        const heading = frame.contentDocument?.querySelector('h1')
        if (!element || !heading) return
        const style = win.getComputedStyle(element)
        const title = win.getComputedStyle(heading)
        return {
          width: win.innerWidth,
          fit: style.objectFit,
          position: style.objectPosition,
          fontSize: title.fontSize,
          letterSpacing: title.letterSpacing,
        }
      })
  const layouts = [
    { width: 1024, fit: 'cover', position: '22% 45%', fontSize: '32px', letterSpacing: '1px' },
    { width: 375, fit: 'cover', position: '78% 55%', fontSize: '16px', letterSpacing: '2px' },
  ]
  await expect.poll(() => Promise.all([pane(0), pane(1)])).toEqual(layouts)
  const comparison = await Promise.all([pane(0), pane(1)])
  if (info.project.name === 'chromium')
    await info.attach('document-stylesheets-compare', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await dialog.getByRole('button', { name: 'Close', exact: true }).press('Enter')
  await button(page, 'Back to editing').press('Enter')
  expect(await sdk()).toEqual(before)
  expect(
    await page
      .locator('html')
      .evaluate((root) => getComputedStyle(root).getPropertyValue('--workshop-focus')),
  ).toBe('')

  const rendered = []
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    const published = await reader.newPage()
    for (const mode of ['static', 'hydrated'] as const) {
      const html = await page.evaluate(
        (mode) => (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML(mode),
        mode,
      )
      const file = info.outputPath('workshop-' + mode + '.html')
      await writeFile(file, html)
      await published.goto(pathToFileURL(file).href)
      const exportedPhoto = published.getByRole('img', { name: 'Workshop artwork' })
      const exportedTitle = published.getByRole('heading', { name: 'Workshop agenda' })
      for (const layout of layouts) {
        await published.setViewportSize({ width: layout.width, height: 800 })
        await expect(exportedPhoto).toHaveCSS('object-fit', layout.fit)
        await expect(exportedPhoto).toHaveCSS('object-position', layout.position)
        await expect(exportedTitle).toHaveCSS('font-size', layout.fontSize)
        await expect(exportedTitle).toHaveCSS('letter-spacing', layout.letterSpacing)
        await expect
          .poll(() => exportedPhoto.evaluate((el: HTMLImageElement) => el.naturalHeight))
          .toBe(layout.width > 600 ? 800 : 600)
        rendered.push({
          mode,
          width: layout.width,
          ...(await exportedTitle.evaluate((el) => ({
            fontSize: getComputedStyle(el).fontSize,
            letterSpacing: getComputedStyle(el).letterSpacing,
          }))),
          ...(await exportedPhoto.evaluate((el: HTMLImageElement) => ({
            fit: getComputedStyle(el).objectFit,
            position: getComputedStyle(el).objectPosition,
            source: new URL(el.currentSrc).pathname,
            naturalHeight: el.naturalHeight,
          }))),
        })
      }
    }
  } finally {
    await reader.close()
  }
  await info.attach('document-stylesheets', {
    contentType: 'application/json',
    body: JSON.stringify({ comparison, rendered }),
  })
  expect(errors).toEqual([])
})
