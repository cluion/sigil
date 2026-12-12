import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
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
    test('locates a same-name repair source on another device and returns to the selected repair', async ({
      page,
    }, info) => {
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const opened = await page.evaluate(() => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        const root = editor.engine.getTree()
        const booking = (id: string): ComponentNode => ({
          id,
          type: 'text',
          tagName: 'a',
          attributes: { href: '#old-booking' },
          content: 'Book now',
        })
        editor.engine.update(root.id, {
          children: [
            {
              id: 'desktop-placement',
              type: 'section',
              name: 'Desktop welcome',
              hiddenOn: ['tablet', 'mobile'],
              children: [booking('desktop-booking')],
            },
            {
              id: 'mobile-placement',
              type: 'section',
              name: 'Mobile workshop',
              hiddenOn: ['desktop'],
              children: [
                {
                  id: 'booking-details',
                  type: 'section',
                  tagName: 'details',
                  children: [
                    {
                      id: 'details-name',
                      type: 'text',
                      tagName: 'summary',
                      content: 'Workshop pass',
                    },
                    booking('mobile-booking'),
                  ],
                },
              ],
            },
            {
              id: 'destination',
              type: 'section',
              name: 'Registration',
              attributes: { id: 'register' },
            },
          ],
        })
        editor.engine.select('desktop-placement')
        return editor.runCommand('repair-page-links')
      })
      expect(opened).toBe(true)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const repair = page.getByRole('dialog', { name: 'Repair page links' })
      await use(repair.locator('[data-repair-fragment=old-booking]'))
      const sources = repair.locator('[data-repair-sources]')
      await use(sources.locator('summary'))
      const desktop = sources.getByRole('listitem').filter({ hasText: 'Desktop welcome' })
      const mobile = sources.getByRole('listitem').filter({ hasText: 'Mobile workshop' })
      await desktop.getByRole('checkbox').uncheck()
      const action = mobile.getByRole('button', { name: 'Preview source “Book now”' })
      await use(action)

      const review = page.getByRole('dialog', { name: 'Preview link source' })
      const panel = review.locator('[data-repair-source-preview]')
      const frame = panel.frameLocator('iframe')
      const source = frame.locator('[data-sigil-id=mobile-booking]')
      await expect(review.getByText(/Mobile workshop/)).toBeVisible()
      await expect(review.getByRole('combobox', { name: 'Preview device' })).toHaveValue('tablet')
      await expect(source).toHaveAttribute('data-repair-source-location', '')
      await expect(source).toHaveCSS('outline-style', 'solid')
      await expect(source).not.toHaveAttribute('href', /.+/)
      await expect(frame.locator('[data-sigil-id=booking-details]')).toHaveAttribute('open', '')
      await review.getByRole('combobox', { name: 'Preview device' }).selectOption('mobile')
      await expect(panel.locator('iframe')).toHaveAttribute('title', 'Preview link source · Mobile')
      await expect(source).toBeVisible()
      if (info.project.name === 'chromium' && touch) {
        await info.attach('repair-source-preview-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      if (touch) await use(review.getByRole('button', { name: 'Back to sources' }))
      else await frame.locator('body').press('Escape')
      await expect(review).toBeHidden()
      await expect(panel.locator('iframe')).toHaveCount(0)
      await expect(action).toBeFocused()
      await expect(sources.locator('summary')).toContainText('1 of 2 selected')
      await expect(desktop.getByRole('checkbox')).not.toBeChecked()
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator('[data-sigil-id=desktop-placement]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await expect(canvas.locator('[data-sigil-id=booking-details]')).not.toHaveAttribute(
        'open',
        '',
      )
      await expect(canvas.locator('[data-sigil-id=mobile-booking]')).toHaveAttribute(
        'href',
        '#old-booking',
      )
      await use(repair.locator('[data-repair-target=destination]'))
      await expect(repair.locator('[data-repair-preview]')).toContainText('Point 1 link from')
      await use(repair.getByRole('button', { name: 'Apply repair' }))
      await expect(canvas.locator('[data-sigil-id=mobile-booking]')).toHaveAttribute(
        'href',
        '#register',
      )
      await expect(canvas.locator('[data-sigil-id=desktop-booking]')).toHaveAttribute(
        'href',
        '#old-booking',
      )
    })

    test('filters grouped link repairs by affected device and issue while retaining every repair source', async ({
      page,
    }, info) => {
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const root = engine.getTree()
        const desktop = ['tablet', 'mobile'] as const
        const tablet = ['desktop', 'mobile'] as const
        const mobile = ['desktop', 'tablet'] as const
        const link = (
          id: string,
          href: string,
          content: string,
          hiddenOn: typeof desktop | typeof tablet | typeof mobile,
        ) => ({
          id,
          type: 'text',
          tagName: 'a',
          attributes: { href },
          content,
          hiddenOn: [...hiddenOn],
        })
        engine.update(root.id, {
          children: [
            ...Array.from({ length: 26 }, (_, n) =>
              link('desktop-' + n, '#missing-' + n, 'Desktop ticket ' + n, desktop),
            ),
            link('mobile-missing', '#mobile-only', 'Mobile archive', mobile),
            link('tablet-link', '#shared', 'Tablet check-in', tablet),
            link('mobile-link', '#shared', 'Mobile check-in', mobile),
            link('desktop-link', '#shared', 'Desktop check-in', desktop),
            {
              id: 'shared',
              type: 'section',
              name: 'Old information',
              attributes: { id: 'shared' },
              hiddenOn: ['tablet', 'mobile'],
            },
            { id: 'arrival', type: 'section', name: 'Arrivals', attributes: { id: 'arrivals' } },
          ],
        })
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const palette = page.getByRole('button', { name: 'Search commands', exact: true })
      await use(palette)
      const command = page.getByRole('combobox', { name: 'Search commands', exact: true })
      await command.fill('Repair page links')
      if (touch) await page.getByRole('option', { name: 'Repair page links', exact: true }).tap()
      else await command.press('Enter')
      const repair = page.getByRole('dialog', { name: 'Repair page links' })
      const button = (name: string) => repair.getByRole('button', { name, exact: true })
      const shared = repair.locator('[data-repair-fragment=shared]')
      const groups = repair.locator('[data-repair-fragment]')
      const reason = repair.getByRole('combobox', { name: 'Issue type' })
      const device = repair.getByRole('combobox', { name: 'Affected device' })
      const search = repair.getByRole('searchbox', {
        name: 'Search addresses or source links to repair',
      })
      await expect(repair.locator('[data-repair-action=showOriginal]')).toBeHidden()
      await expect(groups).toHaveCount(24)
      await expect(shared).toHaveCount(0)
      await device.selectOption('mobile')
      await expect(groups).toHaveCount(2)
      await reason.selectOption('missing')
      await expect(repair.locator('[data-repair-fragment=mobile-only]')).toBeVisible()
      await expect(groups).toHaveCount(1)
      await reason.selectOption('hidden')
      await expect(shared).toHaveText(/1 of 2 links/)
      await search.fill('tablet check-in')
      await expect(repair.getByText('No matching link groups.')).toBeVisible()
      await expect(repair.getByText('0 of 28 destinations', { exact: true })).toBeVisible()
      await use(button('Clear search and filters'))
      await expect(search).toBeFocused()
      await expect(device).toHaveValue('all')
      await expect(reason).toHaveValue('all')
      await expect(groups).toHaveCount(24)

      await device.selectOption('mobile')
      await reason.selectOption('hidden')
      await search.fill('mobile check-in')
      await expect(shared).toContainText('Mobile check-in')
      await expect(repair.getByText('1 of 28 destinations', { exact: true })).toBeVisible()
      if (info.project.name === 'chromium' && touch) {
        await info.attach('repair-filters-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(shared)
      const sources = repair.locator('[data-repair-sources]')
      await use(sources.locator('summary'))
      await expect(sources.getByRole('button', { name: 'Select matches (1)' })).toBeVisible()
      await expect(sources.locator('li strong')).toHaveText(['Mobile check-in', 'Tablet check-in'])
      await use(button('Back'))
      await expect(shared).toBeFocused()
      await expect(search).toHaveValue('mobile check-in')
      await expect(device).toHaveValue('mobile')
      await expect(reason).toHaveValue('hidden')
      await use(shared)
      await use(repair.locator('[data-repair-target=arrival]'))
      await expect(repair.locator('[data-repair-preview]')).toContainText('Point 2 links')
      await use(button('Apply repair'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const checkIn = (device: string) => canvas.locator('[data-sigil-id=' + device + '-link]')
      await expect(checkIn('mobile')).toHaveAttribute('href', '#arrivals')
      await expect(checkIn('tablet')).toHaveAttribute('href', '#arrivals')
      await expect(checkIn('desktop')).toHaveAttribute('href', '#shared')
      await use(button('Undo this repair'))
      await expect(checkIn('tablet')).toHaveAttribute('href', '#shared')
      await expect(checkIn('mobile')).toHaveAttribute('href', '#shared')
      await expect(shared).toBeFocused()
      await expect(device).toHaveValue('mobile')
      await expect(search).toHaveValue('mobile check-in')

      await use(shared)
      await expect(repair.locator('[data-repair-action=showOriginal]')).toBeVisible()
      await use(sources.locator('summary'))
      const mobile = sources.getByRole('checkbox', { name: 'Mobile check-in' })
      const tablet = sources.getByRole('checkbox', { name: 'Tablet check-in' })
      const toggle = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      await expect(mobile).toBeChecked()
      await expect(tablet).toBeChecked()
      await toggle(tablet)
      if (!touch) await expect(tablet).toBeFocused()
      await expect(repair.locator('[data-repair-action=showOriginal]')).toBeHidden()
      await expect(sources.locator('summary')).toContainText('1 of 2 selected')
      await toggle(mobile)
      await expect(repair.getByText('Select at least one source.')).toBeVisible()
      await expect(repair.locator('[data-repair-target]')).toHaveCount(0)
      await toggle(mobile)
      if (info.project.name === 'chromium' && touch) {
        await info.attach('repair-selected-sources-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(repair.locator('[data-repair-target=arrival]'))
      await expect(repair.locator('[data-repair-preview]')).toContainText('Point 1 link from')
      await use(button('Back'))
      await use(sources.locator('summary'))
      await expect(mobile).toBeChecked()
      await expect(tablet).not.toBeChecked()
      await use(repair.locator('[data-repair-target=arrival]'))
      await use(button('Apply repair'))
      await expect(checkIn('mobile')).toHaveAttribute('href', '#arrivals')
      await expect(checkIn('tablet')).toHaveAttribute('href', '#shared')
      await expect(checkIn('desktop')).toHaveAttribute('href', '#shared')
      await use(button('Continue review'))
      await expect(shared).toHaveCount(0)
      await use(button('Clear search and filters'))
      await device.selectOption('tablet')
      await expect(shared).toContainText('Tablet check-in')
    })

    test('selects editable repair matches beyond the first page and keeps the other links intact', async ({
      page,
    }, info) => {
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const opened = await page.evaluate(() => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        const root = editor.engine.getTree()
        const phoneLink = (id: string, content: string): ComponentNode => ({
          id,
          type: 'text',
          tagName: 'a',
          attributes: { href: '#registration' },
          content,
          hiddenOn: ['desktop', 'tablet'],
        })
        editor.engine.update(root.id, {
          children: [
            { ...phoneLink('locked', 'Locked check-in'), locked: true },
            phoneLink('directions', 'Workshop directions'),
            { ...phoneLink('desktop', 'Desktop check-in'), hiddenOn: ['tablet', 'mobile'] },
            ...Array.from({ length: 30 }, (_, n) => phoneLink('phone-' + n, 'Check-in ' + n)),
            { id: 'arrival', type: 'section', name: 'Arrivals', attributes: { id: 'arrivals' } },
          ],
        })
        return editor.runCommand('repair-page-links')
      })
      expect(opened).toBe(true)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const toggle = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      const repair = page.getByRole('dialog', { name: 'Repair page links' })
      const group = repair.locator('[data-repair-fragment=registration]')
      const sources = repair.locator('[data-repair-sources]')
      const summary = sources.locator('summary')
      await use(group)
      await use(summary)
      await use(sources.getByRole('button', { name: 'Select editable (32)', exact: true }))
      await expect(summary).toContainText('32 of 33 selected')
      await use(repair.getByRole('button', { name: 'Back', exact: true }))

      await repair.getByRole('combobox', { name: 'Affected device' }).selectOption('mobile')
      await repair.getByRole('searchbox').fill('check-in')
      await expect(group).toContainText('31 of 33 links')
      await use(group)
      await use(summary)
      await expect(sources.locator('li')).toHaveCount(24)
      const all = sources.getByRole('checkbox', { name: 'Select all', exact: true })
      const matches = sources.getByRole('button', { name: 'Select editable matches (30)' })
      const lastMatch = sources.getByRole('checkbox', { name: 'Check-in 29', exact: true })
      await expect(all).toBeChecked()
      await expect(lastMatch).toHaveCount(0)
      await use(matches)
      if (!touch) await expect(matches).toBeFocused()
      await expect(all).toHaveJSProperty('indeterminate', true)
      await expect(summary).toContainText('30 of 33 selected')
      await expect(sources.getByRole('checkbox', { name: 'Locked check-in' })).not.toBeChecked()
      if (info.project.name === 'chromium' && touch) {
        await info.attach('repair-bulk-sources-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(sources.getByRole('button', { name: 'Show more', exact: true }))
      await expect(lastMatch).toBeChecked()
      await expect(sources.getByRole('checkbox', { name: 'Desktop check-in' })).not.toBeChecked()

      await toggle(all)
      await expect(all).toBeChecked()
      await expect(sources.getByRole('checkbox', { name: 'Locked check-in' })).toBeChecked()
      await toggle(all)
      await expect(repair.getByText('Select at least one source.')).toBeVisible()
      await expect(lastMatch).not.toBeChecked()
      await use(matches)
      await use(repair.locator('[data-repair-target=arrival]'))
      await expect(repair.locator('[data-repair-preview]')).toContainText('Point 30 links from')
      await use(repair.getByRole('button', { name: 'Apply repair', exact: true }))
      const readLinks = () =>
        page.evaluate(() => {
          const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
          return editor.engine.getTree().children!.flatMap((node) => node.attributes?.href ?? [])
        })
      await expect
        .poll(readLinks)
        .toEqual([
          '#registration',
          '#registration',
          '#registration',
          ...Array(30).fill('#arrivals'),
        ])
      await use(repair.getByRole('button', { name: 'Undo this repair', exact: true }))
      await expect.poll(readLinks).toEqual(Array(33).fill('#registration'))
      await expect(group).toBeFocused()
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
