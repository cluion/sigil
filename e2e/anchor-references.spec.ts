import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'

for (const width of [1440, 320]) {
  test.describe(`SDK anchor references at ${width}px`, () => {
    const touch = width === 320
    test.use({ viewport: { width, height: touch ? 720 : 900 }, hasTouch: touch })
    test('finds a phone-only link in a closed FAQ without editing the saved page', async ({
      page,
    }, info) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      const response = await page.goto('/fixtures/viewport-sdk.html?sections')
      expect(response?.headers()['content-security-policy']).toContain("script-src 'self'")
      const frame = page.frameLocator('.sigil-canvas-iframe')
      await expect(frame.getByRole('heading', { name: 'Morning session' })).toBeVisible()
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const before = await page.evaluate(async () => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        const engine = editor.engine
        engine.update('session-0', { attributes: { id: 'travel-info' } })
        engine.insert(engine.getTree().id, {
          id: 'studio-guide',
          type: 'section',
          tagName: 'section',
          name: 'Studio guide',
          children: [
            {
              id: 'intro',
              type: 'text',
              tagName: 'p',
              content: 'Check the doors.',
              attributes: { 'aria-describedby': 'travel-info' },
            },
            {
              id: 'faq',
              type: 'section',
              tagName: 'details',
              children: [
                { id: 'faq-summary', type: 'text', tagName: 'summary', content: 'Directions' },
                {
                  id: 'phone-link',
                  type: 'text',
                  tagName: 'a',
                  content: 'Open travel notes',
                  attributes: { href: '#travel-info' },
                  hiddenOn: ['desktop', 'tablet'],
                },
              ],
            },
          ],
        })
        engine.select('session-0')
        await editor.save()
        return editor.toJSON()
      })
      // Keep the same starting canvas device on either host width.
      await activate(page.locator('.sigil-canvas-chrome [data-device=desktop]'))
      const entry = page.locator('[data-anchor-references]')
      await activate(entry)
      const dlg = page.getByRole('dialog', { name: 'Show anchor references' })
      const row = (id: string) => dlg.locator('[data-anchor-refs-source="' + id + '"]')
      await expect(dlg.locator('[data-anchor-refs-target]')).toContainText('travel-info')
      await expect(row('intro')).toContainText('aria-describedby')
      await expect(row('phone-link')).toContainText('Studio guide')
      const search = dlg.locator('[data-anchor-refs-search]')
      await search.fill('travel notes')
      await expect(row('intro')).toHaveCount(0)
      const reveal = row('phone-link').locator('[data-anchor-refs-action=reveal]')
      await expect(reveal).toContainText(/mobile/i)
      expect((await reveal.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      expect(await dlg.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      await info.attach('anchor-references', {
        body: await page.screenshot(),
        contentType: 'image/png',
      })
      await activate(dlg.locator('[data-anchor-refs-action=close]'))
      await expect(entry).toBeFocused()
      await expect(frame.locator('[data-sigil-id=faq]')).not.toHaveAttribute('open', '')
      await activate(entry)
      await search.fill('travel notes')
      await activate(row('phone-link').locator('[data-anchor-refs-action=reveal]'))
      await expect(dlg).toHaveCount(0)
      await expect(page.locator('.sigil-canvas-chrome [data-device=mobile]')).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      const link = frame.getByRole('link', { name: 'Open travel notes' })
      await expect(frame.locator('[data-sigil-id=faq]')).toHaveAttribute('open', '')
      await expect(link).toBeInViewport()
      await expect(link).toHaveAttribute('data-sigil-selected', '1')
      const back = page.getByRole('button', { name: 'Return to anchor references', exact: true })
      await expect(back).toBeVisible()
      await activate(back)
      await expect(search).toHaveValue('travel notes')
      await expect(row('phone-link').locator('[data-anchor-refs-action=reveal]')).toBeFocused()
      await activate(dlg.locator('[data-anchor-refs-action=close]'))
      await expect(back).toBeFocused()
      const result = await page.evaluate(() => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        return {
          doc: editor.toJSON(),
          dirty: editor.isDirty(),
          html: editor.toHTML(),
          selection: editor.engine.getSelection(),
        }
      })
      expect(result.selection).toBe('phone-link')
      expect(result.dirty).toBe(false)
      expect(result.doc).toEqual(before)
      const reader = await page.context().newPage()
      try {
        await reader.setViewportSize({ width: 320, height: 720 })
        await reader.setContent(result.html)
        const summary = reader.getByText('Directions', { exact: true })
        await expect(reader.locator('details').filter({ has: summary })).not.toHaveAttribute(
          'open',
          '',
        )
        await summary.click()
        await reader.getByRole('link', { name: 'Open travel notes' }).click()
        await expect(reader.locator(':target')).toHaveText('Morning session')
      } finally {
        await reader.close()
      }
      expect(errors).toEqual([])
    })
  })
}
