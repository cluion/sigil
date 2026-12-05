import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { fileURLToPath } from 'node:url'

for (const width of [1440, 320]) {
  test.describe(`SDK reader menus at ${width}px`, () => {
    const touch = width === 320
    test.use({ viewport: { width, height: touch ? 720 : 900 }, hasTouch: touch })
    test('marks a repair destination after its image has finished laying out', async ({
      page,
    }, info) => {
      let releaseImage!: () => void
      const imageReady = new Promise<void>((resolve) => {
        releaseImage = resolve
      })
      await page.route('**/late-repair-destination.webp', async (route) => {
        await imageReady
        await route.fulfill({
          path: fileURLToPath(
            new URL('../examples/laravel/public/workshop-printmaking.webp', import.meta.url),
          ),
          contentType: 'image/webp',
        })
      })
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.getByRole('heading', { name: 'Morning session' })).toBeVisible()
      expect(
        await page.evaluate(() => {
          const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
          const root = editor.engine.getTree().id
          editor.engine.insert(root, {
            id: 'late-repair-link',
            type: 'text',
            tagName: 'a',
            content: 'View the workshop print',
            attributes: { href: '#removed-artwork' },
          })
          editor.engine.insert(root, {
            id: 'late-repair-photo',
            type: 'image',
            attributes: { id: 'workshop-print', src: '/late-repair-destination.webp', alt: '' },
            style: { display: 'block', width: '100%', height: 'auto' },
          })
          return editor.runCommand('repair-page-links')
        }),
      ).toBe(true)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const repair = page.getByRole('dialog', { name: 'Repair page links' })
      const panel = repair.locator('[data-repair-destination-preview]')
      const preview = panel.frameLocator('iframe')
      const photo = preview.locator('[data-sigil-id=late-repair-photo]')
      try {
        await use(repair.locator('[data-repair-fragment=removed-artwork]'))
        await use(repair.locator('[data-repair-target=late-repair-photo]'))
        await use(panel.getByText('Preview destination', { exact: true }))
        await expect(photo).not.toHaveAttribute('data-repair-destination')
        await expect(panel.getByText('Opening destination preview…')).toBeVisible()
      } finally {
        releaseImage()
      }
      await expect(photo).toHaveAttribute('data-repair-destination', '')
      await expect(photo).toHaveCSS('outline-style', 'solid')
      const position = () =>
        photo.evaluate((image) => {
          const rect = image.getBoundingClientRect()
          return (
            rect.height > 0 &&
            rect.bottom > 0 &&
            rect.top < image.ownerDocument.defaultView!.innerHeight
          )
        })
      await expect.poll(position).toBe(true)
      await expect(canvas.locator('[data-sigil-id=late-repair-photo]')).not.toHaveAttribute(
        'data-repair-destination',
      )
      await expect(canvas.locator('[data-sigil-id=late-repair-link]')).toHaveAttribute(
        'href',
        '#removed-artwork',
      )
      if (info.project.name === 'chromium') {
        await info.attach('repair-image-' + width, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
    })
    test('previews and repairs link destinations while keeping the selected heading', async ({
      page,
    }) => {
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.getByRole('heading', { name: 'Morning session' })).toBeVisible()
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const root = engine.getTree().id
        engine.insert(root, {
          id: 'broken-preview-link',
          type: 'text',
          tagName: 'a',
          content: 'Check arrivals',
          attributes: { href: '#retired-arrivals' },
        })
        engine.insert(root, {
          id: 'preview-arrivals',
          type: 'section',
          name: 'Arrivals',
          attributes: { id: 'arrivals' },
          children: [
            {
              id: 'preview-copy',
              type: 'text',
              tagName: 'p',
              content: 'Wait near the east entrance.',
            },
          ],
        })
        engine.select('session-0')
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const palette = page.getByRole('button', { name: 'Search commands', exact: true })
      await use(palette)
      const search = page.getByRole('combobox', { name: 'Search commands', exact: true })
      await search.fill('Repair page links')
      if (touch) await page.getByRole('option', { name: /Repair page links/ }).tap()
      else await search.press('Enter')
      const repair = page.getByRole('dialog', { name: 'Repair page links' })
      await use(repair.locator('[data-repair-fragment=retired-arrivals]'))
      await use(repair.locator('[data-repair-target=preview-arrivals]'))
      const panel = repair.locator('[data-repair-destination-preview]')
      const disclosure = panel.locator('summary')
      const frame = panel.frameLocator('iframe')
      await use(disclosure)
      await expect(frame.getByText('Wait near the east entrance.')).toBeVisible()
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('preview-copy', { content: 'Wait by the new sign.' })
      })
      await expect(panel.getByRole('status')).toHaveText(
        'The page changed. Close and reopen the preview.',
      )
      await expect(panel.locator('iframe')).toHaveCount(0)
      await use(disclosure)
      await use(disclosure)
      await expect(frame.getByText('Wait by the new sign.')).toBeVisible()
      await use(repair.getByRole('button', { name: 'Close', exact: true }))
      await expect(panel).toHaveCount(0)
      await expect(palette).toBeFocused()
      await expect(canvas.getByRole('link', { name: 'Check arrivals' })).toHaveAttribute(
        'href',
        '#retired-arrivals',
      )
      await expect(canvas.locator('[data-sigil-id=session-0]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      const ready = await page.evaluate(() => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        editor.engine.update('broken-preview-link', {
          attributes: { href: '#arrivals' },
          hiddenOn: ['desktop', 'tablet'],
        })
        editor.engine.update('preview-arrivals', { hiddenOn: ['tablet', 'mobile'] })
        return editor.runCommand('repair-page-links')
      })
      expect(ready).toBe(true)
      await use(repair.locator('[data-repair-fragment=arrivals]'))
      await use(repair.getByRole('button', { name: /Show original destination on Mobile/ }))
      await use(panel.getByText('Preview original destination', { exact: true }))
      await expect(frame.getByText('Wait by the new sign.')).toBeVisible()
      await use(repair.getByRole('button', { name: 'Apply repair' }))
      await expect(
        repair.getByText(
          'This section is now visible on Mobile. The original addresses were kept.',
        ),
      ).toBeVisible()
      await use(repair.getByRole('button', { name: 'Close', exact: true }))
      const visibility = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const doc = engine.getTree().children!
        return {
          hiddenOn: doc.find((node) => node.id === 'preview-arrivals')?.hiddenOn,
          href: doc.find((node) => node.id === 'broken-preview-link')?.attributes?.href,
        }
      })
      expect(visibility).toEqual({ hiddenOn: ['tablet'], href: '#arrivals' })
      await expect(canvas.locator('[data-sigil-id=session-0]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
    })
    test('reviews a stale menu from the palette and keeps the selected heading and custom text', async ({
      page,
    }, info) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      const response = await page.goto('/fixtures/viewport-sdk.html?sections')
      expect(response?.headers()['content-security-policy']).toContain("script-src 'self'")
      const frame = page.frameLocator('.sigil-canvas-iframe')
      await expect(frame.getByRole('heading', { name: 'Morning session' })).toBeVisible()
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const command = (id: string) =>
        page.evaluate(
          (command) => (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(command),
          id,
        )
      expect(await command('insert-table-of-contents')).toBe(true)
      const insert = page.getByRole('dialog', { name: 'Insert table of contents' })
      await activate(insert.getByRole('button', { name: 'Preview contents' }))
      await activate(insert.getByRole('button', { name: 'Insert contents', exact: true }))
      const nav = frame.getByRole('navigation', { name: 'On this page' })
      await expect(nav.getByRole('link')).toHaveCount(2)
      const otherLink = (await nav
        .getByRole('link', { name: 'Evening session' })
        .getAttribute('data-sigil-id'))!
      await page.evaluate((id) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(id, { content: 'Doors & tickets' })
        engine.update('session-0', { content: 'Morning workshop' })
        engine.update('session-1', { content: 'Evening workshop' })
        engine.select('session-0')
      }, otherLink)
      const palette = page.getByRole('button', { name: 'Search commands', exact: true })
      await activate(palette)
      const search = page.getByRole('combobox', { name: 'Search commands', exact: true })
      await search.fill('Review page contents')
      const option = page.getByRole('option', { name: /Review page contents/ })
      await expect(option).toBeVisible()
      if (touch) await option.tap()
      else await search.press('Enter')
      const report = page.getByRole('dialog', { name: 'Review page contents', exact: true })
      const row = report.locator('[data-contents-health-nav]')
      const review = row.getByRole('button', { name: /Review changes/ })
      await expect(row).toContainText('Link text')
      await activate(row.locator('[data-contents-health-issue-summary]'))
      await expect(row.locator('[data-contents-health-issue]')).toHaveCount(1)
      await expect(row.locator('[data-contents-health-issue]')).toContainText('Morning session')
      await expect(review).toBeInViewport()
      expect((await review.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      expect(await report.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      await info.attach('contents-review', {
        body: await page.screenshot(),
        contentType: 'image/png',
      })
      await activate(review)
      const update = page.getByRole('dialog', { name: 'Update table of contents', exact: true })
      await expect(update.locator('[data-toc-update-change=renamed]')).toContainText(
        'Morning workshop',
      )
      await activate(update.getByRole('button', { name: 'Close', exact: true }))
      await expect(review).toBeFocused()
      await activate(review)
      await activate(update.getByRole('button', { name: 'Apply update' }))
      await expect(row).toHaveAttribute('data-contents-health-status', 'current')
      await expect(row).toBeFocused()
      await expect(report).toContainText('All menus are up to date')
      await activate(report.getByRole('button', { name: 'Close', exact: true }))
      await expect(palette).toBeFocused()
      const state = await page.evaluate(() => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        return { html: editor.toHTML(), selection: editor.engine.getSelection() }
      })
      expect(state.selection).toBe('session-0')
      const reader = await page.context().newPage()
      try {
        await reader.setContent(state.html)
        await expect(reader.getByRole('link', { name: 'Doors & tickets' })).toBeVisible()
        await reader.getByRole('link', { name: 'Morning workshop' }).click()
        await expect(reader.locator(':target')).toHaveText('Morning workshop')
      } finally {
        await reader.close()
      }
      expect(await command('undo')).toBe(true)
      expect(await command('review-page-contents')).toBe(true)
      await expect(report.locator('[data-contents-health-status=changed]')).toHaveCount(1)
      expect(errors).toEqual([])
    })
  })
}
