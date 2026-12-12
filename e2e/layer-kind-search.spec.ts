import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { responsiveImageSourceMedia, type ComponentNode } from '@cluion/sigil-core'
import { createActivityDocument } from '../examples/laravel/resources/js/activity-template'
import { layerSearchActions, openLayerResultOptions, prepareDemo } from './demo-fixture'

// Playwright's DOM snapshots inject scripts into the sandboxed preview frames.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')

for (const touch of [false, true]) {
  test.describe(touch ? '320 px CSS property search' : 'Desktop CSS property search', () => {
    test.use({
      viewport: touch ? { width: 320, height: 760 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('chooses CSS filters from the scoped property and value list', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections' + (touch ? '' : '&theme=light'))
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const values = Object.fromEntries(
          Array.from({ length: 27 }, (_, index) => [
            '--audit-' + String(index + 1).padStart(2, '0'),
            '1rem',
          ]),
        )
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'booking',
              type: 'section',
              name: 'Registration',
              children: [
                {
                  id: 'main-booking',
                  type: 'text',
                  name: 'Main booking',
                  className: 'booking',
                  style: { ...values, padding: '12px 24px' },
                  responsiveStyles: { mobile: { padding: '12px 24px' } },
                },
                {
                  id: 'other-booking',
                  type: 'text',
                  name: 'Other booking',
                  className: 'booking',
                  responsiveStyles: { tablet: { padding: '4px' } },
                },
              ],
            },
            {
              id: 'gallery',
              type: 'text',
              name: 'Gallery booking',
              className: 'booking',
              style: { padding: '12px 24px', 'max-width': '36rem' },
            },
          ],
        })
        engine.select('booking')
      })
      const panel = page.locator('.sigil-layer-search')
      const query = panel.getByRole('searchbox', { name: 'Search layers', exact: true })
      const filters = panel.getByRole('button', { name: 'Filters', exact: true })
      const trigger = panel.getByRole('button', { name: 'Add CSS filter', exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await query.fill('class:booking')
      await use(panel.getByRole('button', { name: 'Search within container', exact: true }))
      await expect(panel.locator('[data-layer-result]')).toHaveCount(2)
      const dialog = page.getByRole('dialog', { name: 'Filter layers by CSS' })
      const searchProperties = dialog.getByRole('searchbox', { name: 'Search CSS properties' })
      const searchValues = dialog.getByRole('searchbox', { name: 'Search CSS values' })
      const padding = dialog.getByRole('button', { name: /^padding\s+2 layers$/ })
      const exact = dialog.getByRole('button', { name: /^12px 24px\s+1 layer$/ })
      async function openPicker() {
        if (await filters.isVisible()) await use(filters)
        await use(trigger)
        await expect(searchProperties).toBeFocused()
      }
      await openPicker()
      await searchProperties.fill('--audit-')
      await expect(dialog.getByRole('status')).toHaveText('27 properties')
      await expect(dialog.getByRole('listitem')).toHaveCount(24)
      await use(dialog.getByRole('button', { name: 'Show more', exact: true }))
      await expect(dialog.getByRole('button', { name: /^--audit-25\s+/ })).toBeFocused()
      await searchProperties.fill('max-width')
      await expect(dialog.getByRole('status')).toHaveText('No matches.')
      await searchProperties.fill('padding')
      if (touch) await use(padding)
      else {
        await searchProperties.press('ArrowDown')
        await expect(padding).toBeFocused()
        await padding.press('Enter')
      }
      await expect(searchValues).toBeFocused()
      await expect(dialog.getByRole('status')).toHaveText('2 values')
      await expect(exact).toBeInViewport()
      await expect(exact).toHaveCSS('min-block-size', '44px')
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('css-filter-picker-320.png'),
          animations: 'disabled',
        })
      if (touch) await use(dialog.getByRole('button', { name: 'Back to properties', exact: true }))
      else await exact.press('Escape')
      await expect(searchProperties).toHaveValue('padding')
      await expect(padding).toBeFocused()
      await use(padding)
      await searchValues.fill('24px')
      await expect(dialog.getByRole('status')).toHaveText('1 value')
      await use(exact)
      await expect(dialog).toBeHidden()
      await expect(query).toHaveValue('class:booking style:padding="12px 24px"')
      await expect(query).toBeFocused()
      await expect(panel.locator('[data-layer-result]')).toHaveCount(1)
      await expect(panel.locator('[data-layer-result="main-booking"]')).toBeVisible()

      await openPicker()
      await use(padding)
      await use(dialog.getByRole('button', { name: /^Any value\s+2 layers$/ }))
      await expect(query).toHaveValue('class:booking style:padding')
      await expect(panel.locator('[data-layer-result]')).toHaveCount(2)
      await openPicker()
      await use(dialog.getByRole('button', { name: 'Cancel', exact: true }))
      await expect(trigger).toBeFocused()
      await expect(query).toHaveValue('class:booking style:padding')
      expect(errors).toEqual([])
    })

    test('locates authored CSS declarations and keeps the query when selecting a result', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections' + (touch ? '' : '&theme=light'))
      const baseline = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'workshop-footer',
              type: 'section',
              name: 'Workshop footer',
              children: [
                {
                  id: 'workshop-card',
                  type: 'text',
                  name: 'Registration card',
                  content: 'Reserve a place',
                  className: 'event-card',
                  style: { 'padding-inline': '24px' },
                  responsiveStyles: {
                    tablet: { 'padding-inline': '16px' },
                    mobile: { 'padding-inline': '8px', 'max-width': '18rem' },
                  },
                },
                {
                  id: 'mobile-card',
                  type: 'text',
                  name: 'Mobile note',
                  content: 'Bring a notebook',
                  className: 'event-card',
                  responsiveStyles: { mobile: { 'padding-inline': '6px' } },
                },
              ],
            },
            {
              id: 'other-card',
              type: 'text',
              name: 'Other section',
              content: 'Visit the gallery',
              className: 'event-card',
              style: { 'padding-inline': '12px' },
            },
          ],
        })
        engine.select('workshop-footer')
        return engine.toJSON()
      })
      const panel = page.locator('.sigil-layer-search')
      const query = panel.getByRole('searchbox', { name: 'Search layers', exact: true })
      const filters = panel.getByRole('button', { name: 'Filters', exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const hint = panel.getByText('Use style:padding to find CSS declarations on any device.')
      if (await filters.isVisible()) await use(filters)
      await expect(hint).toBeVisible()
      if (await filters.isVisible()) await use(filters)

      await use(page.getByRole('button', { name: 'Desktop', exact: true }))
      await query.fill('Workshop footer class:event-card style:padding-inline style:max-width')
      const list = panel.locator('[data-layer-result]')
      const card = panel.locator('[data-layer-result="workshop-card"]')
      await expect(list).toHaveCount(1)
      const declarations = card.locator('.sigil-layer-search-declaration')
      await expect(declarations).toHaveText([
        'Desktop · padding-inline: 24px',
        'Tablet · padding-inline: 16px',
        'Mobile · padding-inline: 8px',
        'Mobile · max-width: 18rem',
      ])
      await expect(declarations.first().locator('code')).toHaveCSS(
        'color',
        await declarations.first().evaluate((element) => getComputedStyle(element).color),
      )
      const remove = panel.getByRole('button', { name: 'Remove CSS property filter max-width' })
      await expect(remove).toBeVisible()
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('css-property-search-320.png'),
          animations: 'disabled',
        })
      }
      await use(remove)
      const scopedQuery = 'Workshop footer class:event-card style:padding-inline'
      await expect(query).toHaveValue(scopedQuery)
      await expect(query).toBeFocused()
      await expect(list).toHaveCount(2)
      const mobile = panel.locator('[data-layer-result="mobile-card"]')
      await expect(mobile).toContainText('Mobile · padding-inline: 6px')
      const resultActions = panel.getByRole('button', { name: 'Result actions', exact: true })
      const step = panel.getByRole('button', { name: 'Step through matches', exact: true })
      if (touch) {
        await expect(resultActions).toHaveAttribute('aria-expanded', 'false')
        await expect(step).toBeHidden()
        await expect(card).toBeInViewport({ ratio: 0.5 })
        const collapsed = (await card.boundingBox())!.y
        expect((await resultActions.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        await use(resultActions)
        await expect(resultActions).toHaveAttribute('aria-expanded', 'true')
        await expect(step).toBeVisible()
        expect((await card.boundingBox())!.y - collapsed).toBeGreaterThanOrEqual(44)
        await step.press('Escape')
        await expect(resultActions).toBeFocused()
        await expect(step).toBeHidden()
        await expect(query).toHaveValue(scopedQuery)
        if (info.project.name === 'chromium')
          await page.screenshot({
            path: info.outputPath('compact-layer-results-320.png'),
            animations: 'disabled',
          })
      } else {
        await expect(resultActions).toBeHidden()
        await expect(step).toBeVisible()
      }
      await use(page.getByRole('button', { name: 'Mobile', exact: true }))
      await expect(list).toHaveCount(2)
      await use(mobile)
      await expect(query).toHaveValue(scopedQuery)
      await expect(canvas(page).locator('[data-sigil-id="mobile-card"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      expect(
        await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON()),
      ).toEqual(baseline)
      expect(errors).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px image search results' : 'Desktop image search results', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 780 : 900 },
      hasTouch: touch,
    })

    test('shows loaded image thumbnails and follows the responsive canvas source', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const paths = {
        north: '/layer-thumbs/north.png',
        desktop: '/layer-thumbs/south.png',
        mobile: '/layer-thumbs/south-mobile.png',
      }
      const colors = { north: [173, 63, 92], desktop: [40, 125, 94], mobile: [50, 98, 179] }
      const encoded = await page.evaluate(
        (colors) =>
          Object.fromEntries(
            Object.entries(colors).map(([name, color]) => {
              const image = document.createElement('canvas')
              image.width = 128
              image.height = 80
              const ctx = image.getContext('2d')!
              ctx.fillStyle = 'rgb(' + color.join(',') + ')'
              ctx.fillRect(0, 0, image.width, image.height)
              ctx.fillStyle = '#f1ece1'
              ctx.fillRect(name === 'north' ? 8 : 96, 8, 24, 64)
              return [name, image.toDataURL('image/png').split(',')[1]!]
            }),
          ),
        colors,
      )
      let releaseSecondImage!: () => void
      const secondImage = new Promise<void>((resolve) => {
        releaseSecondImage = resolve
      })
      const imageRequests: string[] = []
      for (const [name, path] of Object.entries(paths)) {
        await page.route('**' + path, async (route) => {
          imageRequests.push(path)
          if (name !== 'north') await secondImage
          await route.fulfill({
            contentType: 'image/png',
            body: Buffer.from(encoded[name]!, 'base64'),
          })
        })
      }
      const photo = (id: string, src?: string): ComponentNode => ({
        id,
        type: 'image',
        name: 'Workshop photo',
        attributes: { alt: 'Workshop photo', ...(src && { src }) },
        style: { width: '128px', height: '80px' },
      })
      const snapshot = await page.evaluate(
        (children) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children })
          engine.select('north-hall')
          return engine.toJSON()
        },
        [
          {
            id: 'north-hall',
            type: 'section',
            name: 'North hall',
            children: [photo('north-photo', paths.north)],
          },
          {
            id: 'south-picture',
            type: 'section',
            tagName: 'picture',
            name: 'Workshop photo variants',
            attributes: { 'data-mobile-picture': 'v1' },
            children: [
              {
                id: 'south-mobile',
                type: 'element',
                tagName: 'source',
                attributes: {
                  'data-mobile-image': 'v1',
                  media: responsiveImageSourceMedia.mobile,
                  srcset: paths.mobile,
                },
              },
              photo('south-photo', paths.desktop),
            ],
          },
          photo('unavailable-photo'),
        ] satisfies ComponentNode[],
      )
      const panel = page.locator('.sigil-layer-search')
      const query = panel.getByRole('searchbox', { name: 'Search layers' })
      const result = (id: string) => panel.locator(`[data-layer-result="${id}"]`)
      const thumbnail = (id: string) => result(id).locator('.sigil-layer-search-thumb')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const device = (name: string) => page.getByRole('button', { name, exact: true })
      async function showsColor(id: string, color: number[]) {
        const thumb = thumbnail(id)
        await thumb.scrollIntoViewIfNeeded()
        await expect(thumb).toHaveAttribute('data-ready', 'true')
        const picture = thumb.locator('canvas')
        await expect
          .poll(() =>
            picture.evaluate((element: HTMLCanvasElement) =>
              Array.from(element.getContext('2d')!.getImageData(60, 36, 1, 1).data).slice(0, 3),
            ),
          )
          .toEqual(color)
        await expect(picture).toHaveJSProperty('width', 120)
      }
      try {
        await use(device('Desktop'))
        if (touch) {
          await use(page.locator('.sigil-viewport-width-trigger'))
          const width = page
            .getByRole('dialog', { name: 'Canvas width' })
            .getByRole('spinbutton', { name: 'Width (px)' })
          await width.fill('900')
          await width.press('Enter')
          await expect(width).toBeHidden()
        }
        await query.fill('Workshop photo')
        await expect(panel.locator('[data-layer-result]')).toHaveCount(4)
        await showsColor('north-photo', colors.north)
        await expect(thumbnail('south-photo').locator('canvas')).toHaveCount(0)
        await expect(thumbnail('unavailable-photo')).toHaveAttribute('aria-hidden', 'true')
        await expect(thumbnail('unavailable-photo').locator('canvas')).toHaveCount(0)
      } finally {
        releaseSecondImage()
      }
      await showsColor('south-photo', colors.desktop)
      await showsColor('south-picture', colors.desktop)
      await use(device('Mobile'))
      await expect(query).toHaveValue('Workshop photo')
      await showsColor('south-picture', colors.mobile)
      await showsColor('south-photo', colors.mobile)
      const requestCount = imageRequests.length
      await query.fill('')
      await query.fill('Workshop photo')
      await showsColor('north-photo', colors.north)
      await showsColor('south-photo', colors.mobile)
      expect(imageRequests).toHaveLength(requestCount)
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('layer-photo-results.png'),
          animations: 'disabled',
        })
      await use(result('south-photo'))
      await expect(canvas(page).locator('[data-sigil-id="south-photo"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      expect(
        await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON()),
      ).toEqual(snapshot)
      expect(errors).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 跨容器批次操作' : '鍵盤跨容器批次操作', () => {
    test.use({
      viewport: touch ? { width: 320, height: 568 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })
    test('從搜尋結果預覽並更名跨容器的圖層，保留查詢和鎖定項目', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const baseline = await page.evaluate(() => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        const { engine } = editor
        const registration = (id: string): ComponentNode => ({
          id,
          type: 'button',
          name: 'Draft registration',
          content: 'Reserve a place',
          attributes: { id: id + '-anchor', type: 'button' },
        })
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'morning',
              type: 'section',
              name: 'Morning room',
              children: Array.from({ length: 17 }, (_, index) => registration('morning-' + index)),
            },
            {
              id: 'evening',
              type: 'section',
              name: 'Evening room',
              children: [
                ...Array.from({ length: 16 }, (_, index) => registration('evening-' + index)),
                { ...registration('locked-button'), locked: true },
              ],
            },
            {
              id: 'locked-room',
              type: 'section',
              locked: true,
              children: [registration('locked-child')],
            },
          ],
        })
        engine.select('morning-0')
        return editor.toJSON()
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-layer-search')
      const query = panel.getByRole('searchbox', { name: 'Search layers' })
      const rows = panel.locator('[data-layer-result]')
      const actions = layerSearchActions(page, panel, use)
      const rename = (count: number) => actions.choose(`Rename matches (${count})`)
      const dialog = page.getByRole('dialog', { name: 'Rename matching layers' })
      const find = dialog.getByRole('textbox', { name: 'Find text' })
      const close = dialog.getByRole('button', { name: 'Cancel', exact: true })
      const read = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
      const originalButton = canvas(page).locator('#morning-0-anchor')
      await originalButton.evaluate((element) =>
        element.setAttribute('data-test-render', 'original'),
      )
      await query.fill('Draft registration')
      await expect(rows).toHaveCount(30)
      await openLayerResultOptions(panel, use)
      if (!touch) await use(panel.getByRole('button', { name: 'Sibling groups', exact: true }))
      const scopeToggle = panel.getByRole('button', { name: 'Only this group', exact: true })
      await use(scopeToggle)
      await rename(17)
      await expect(dialog.getByText('17 matching layers can be renamed.')).toBeVisible()
      await use(close)
      await expect(actions.trigger).toBeFocused()
      await use(scopeToggle)

      await rename(33)
      await expect(find).toBeFocused()
      await expect(dialog.getByText(/Skipped locked layers: 2/)).toBeVisible()
      const preview = dialog.getByRole('list', { name: 'Name preview' })
      const items = preview.getByRole('listitem')
      await expect(items.first()).toContainText('Morning room')
      await expect(items.first()).toContainText('#morning-0-anchor')
      await find.fill('Draft ')
      const next = dialog.getByRole('button', { name: 'Next page', exact: true })
      for (let index = 0; index < 3; index++) await use(next)
      await expect(items).toHaveCount(3)
      await expect(items.last()).toContainText('Evening room')
      await expect(items.last()).toContainText('#evening-15-anchor')
      await expect(items.last()).toContainText('Draft registration → registration')
      await expect(dialog.getByRole('status')).toHaveText('33 layer names will change.')
      const include = (id: string) =>
        items.filter({ hasText: '#' + id + '-anchor' }).getByRole('checkbox')
      const toggleName = (control: Locator) =>
        touch ? control.locator('..').tap() : control.press('Space')
      if (touch) {
        const checkboxLabel = include('evening-15').locator('..')
        expect((await checkboxLabel.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
      await toggleName(include('evening-15'))
      await use(dialog.getByRole('button', { name: 'Previous page', exact: true }))
      await toggleName(include('evening-3'))
      await expect(dialog.getByRole('status')).toHaveText(
        '31 layer names will change. 2 layers will keep their names.',
      )
      await use(dialog.getByRole('button', { name: 'Only kept names (2)', exact: true }))
      await expect(items).toHaveCount(2)
      await expect(include('evening-15')).not.toBeChecked()
      await expect(include('evening-3')).not.toBeChecked()
      await toggleName(include('evening-3'))
      await expect(items).toHaveCount(1)
      const replace = dialog.getByRole('textbox', { name: 'Replace with' })
      await replace.fill('Open ')
      await expect(items.first()).toContainText('Open registration')
      await expect(include('evening-15')).not.toBeChecked()
      await replace.fill('')
      await expect(dialog.getByRole('status')).toHaveText(
        '32 layer names will change. 1 layer will keep its name.',
      )
      expect(await read()).toEqual(baseline)
      const apply = dialog.getByRole('button', { name: 'Apply names', exact: true })
      if (touch) {
        await expect(dialog.getByRole('heading')).toBeInViewport({ ratio: 1 })
        await expect(apply).toBeInViewport({ ratio: 1 })
        if (info.project.name === 'chromium') {
          await page.screenshot({ path: info.outputPath('rename-matching-layers-320.png') })
        }
      }
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(query).toHaveValue('Draft registration')
      await expect(query).toBeFocused()
      await expect(rows).toHaveCount(3)
      await expect(panel.getByRole('status')).toContainText('Renamed layers: 32')
      const edited = (await read()).root.children!
      for (const { children } of edited.slice(0, 2)) {
        expect(
          children!
            .filter(({ locked, id }) => !locked && id !== 'evening-15')
            .every(({ name }) => name === 'registration'),
        ).toBe(true)
      }
      expect(edited[1]?.children?.at(-1)?.name).toBe('Draft registration')
      expect(edited[1]?.children?.find(({ id }) => id === 'evening-15')?.name).toBe(
        'Draft registration',
      )
      expect(edited[2]?.children?.[0]?.name).toBe('Draft registration')
      await expect(originalButton).toHaveText('Reserve a place')
      await expect(originalButton).toHaveAttribute('data-test-render', 'original')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.undo()
      })
      expect(await read()).toEqual(baseline)
      await use(actions.trigger)
      await expect(actions.item('Rename matches (33)')).toBeVisible()
      await expect(originalButton).toHaveAttribute('data-test-render', 'original')
      expect(errors).toEqual([])
    })

    test('可用欄位名稱搜尋批次操作，清空後保留原圖層查詢', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const before = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: ['Morning', 'Evening'].map((label, index) => ({
            id: 'card-' + index,
            type: 'section',
            name: 'Promo card · ' + label,
            children: [
              {
                id: 'title-' + index,
                type: 'text',
                tagName: index ? 'h3' : 'h2',
                name: 'Promo heading · ' + label,
                content: label + ' workshop',
              },
            ],
          })),
        })
        return engine.toJSON()
      })
      const read = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
      const panel = page.locator('.sigil-layer-search')
      const query = panel.getByRole('searchbox', { name: 'Search layers' })
      const batch = layerSearchActions(page, panel, use)
      await query.fill('Promo')
      await openLayerResultOptions(panel, use)
      if (touch) await batch.trigger.tap()
      else await batch.trigger.press('ArrowDown')
      const search = page.getByRole('searchbox', { name: 'Search batch actions', exact: true })
      const clear = page.getByRole('button', { name: 'Clear batch action search', exact: true })
      if (touch) await search.tap()
      else {
        const rename = batch.item('Rename matches (4)')
        await expect(rename).toBeFocused()
        await rename.press('/')
      }
      await expect(search).toBeFocused()
      await expect(search).toHaveValue('')
      await search.fill('ＢＯＲＤＥＲ－ＲＡＤＩＵＳ')
      const appearance = batch.item('Adjust appearance for matches (2)')
      await expect(batch.menu.getByRole('menuitem')).toHaveCount(1)
      await expect(appearance).toBeInViewport({ ratio: 1 })
      if (touch) {
        await page.setViewportSize({ width: 320, height: 375 })
        await expect(search).toBeInViewport({ ratio: 1 })
        await expect(appearance).toBeInViewport({ ratio: 1 })
        await page.setViewportSize({ width: 320, height: 568 })
      }
      await search.fill('No such action')
      await expect(
        page.getByText('No matching actions. Try a shorter search.', { exact: true }),
      ).toBeVisible()
      await expect(batch.menu.getByRole('menuitem')).toHaveCount(0)
      if (touch) {
        expect((await clear.boundingBox())!.width).toBeGreaterThanOrEqual(44)
        await clear.tap()
      } else {
        await search.press('Tab')
        await expect(clear).toBeFocused()
        await clear.press('Shift+Tab')
        await expect(search).toBeFocused()
        await search.press('Escape')
      }
      await expect(search).toHaveValue('')
      await expect(search).toBeFocused()
      await expect(batch.item('Rename matches (4)')).toBeVisible()
      await expect(query).toHaveValue('Promo')
      await search.fill('字級')
      await expect(batch.menu.getByRole('menuitem')).toHaveCount(1)
      await expect(batch.item('Apply typography to matches (2)')).toBeVisible()
      await search.fill('標題層級')
      const headingLevels = batch.item('Set heading levels for matches (2)')
      await expect(batch.menu.getByRole('menuitem')).toHaveCount(1)
      await expect(headingLevels).toBeVisible()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('search-batch-actions-320.png') })
      if (touch) await headingLevels.tap()
      else await search.press('Enter')
      await expect(batch.menu).toBeHidden()
      await expect(batch.trigger).toHaveAttribute('aria-expanded', 'false')
      const dialog = page.getByRole('dialog', {
        name: 'Set heading levels for matches',
        exact: true,
      })
      await dialog.getByRole('combobox', { name: 'Heading level change' }).selectOption('2')
      expect(await read()).toEqual(before)
      await use(dialog.getByRole('button', { name: 'Apply heading level', exact: true }))
      await expect(dialog).toBeHidden()
      await expect(batch.trigger).toBeFocused()
      await expect(query).toHaveValue('Promo')
      await expect(panel.getByRole('status')).toContainText('Updated heading levels: 1')
      const after = structuredClone(before)
      after.root.children![1]!.children![0]!.tagName = 'h2'
      expect(await read()).toEqual(after)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await read()).toEqual(before)
      expect(errors).toEqual([])
    })

    test('批次樣式可預覽並套用至核對後的跨容器搜尋結果', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (scope: Page | Locator, name: string) =>
        scope.getByRole('button', { name, exact: true })
      await use(button(page, 'Mobile'))
      const before = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const tile = (id: string, name: string): ComponentNode => ({
          id,
          type: 'section',
          name: 'Promo tile · ' + name,
          content: 'Workshop details',
          style: { padding: '4px', margin: '6px', width: '50%', opacity: '1' },
        })
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'morning',
              type: 'section',
              name: 'Morning room',
              children: [
                {
                  ...tile('sample', 'format this sample'),
                  style: { padding: '18px', margin: '12px' },
                },
                tile('morning-tile', 'format this card'),
                ...Array.from({ length: 30 }, (_, index) => tile('other-' + index, 'Archive')),
                { ...tile('locked', 'Locked'), locked: true },
              ],
            },
            {
              id: 'evening',
              type: 'section',
              name: 'Evening room',
              children: [
                tile('evening-tile', 'format this card'),
                { ...tile('caption', 'format this caption'), type: 'text' },
              ],
            },
          ],
        })
        engine.select('sample')
        return engine.toJSON()
      })
      const read = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
      const undo = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
      const panel = page.locator('.sigil-layer-search')
      const query = panel.getByRole('searchbox', { name: 'Search layers' })
      const batch = layerSearchActions(page, panel, use)
      await query.fill('Promo tile')
      await openLayerResultOptions(panel, use)
      await expect(panel.locator('[data-layer-result]')).toHaveCount(30)
      await expect(panel.locator('[data-layer-result="evening-tile"]')).toHaveCount(0)
      await use(button(panel, 'Review matches'))
      const review = page.getByRole('dialog', { name: 'Review matching layers', exact: true })
      await review.getByRole('searchbox', { name: 'Search matching layers' }).fill('format this')
      await use(button(review, 'Select these 4 only'))
      await use(button(review, 'Use selection'))
      await expect(review).toBeHidden()

      await batch.choose('Adjust spacing for matches (3)')
      const dialog = page.getByRole('dialog', { name: 'Adjust spacing for selected layers' })
      await expect(dialog).toContainText('Mobile · 3 selected layers')
      await expect(dialog).toContainText('Locked layers skipped: 1.')
      await expect(dialog).toContainText('Unsupported layers skipped: 1.')
      await dialog.getByRole('combobox', { name: 'Spacing source' }).selectOption('sample')
      await dialog.getByRole('combobox', { name: 'Spacing type' }).selectOption('both')
      await expect(dialog.getByText('2 layers will change', { exact: true })).toBeVisible()
      await use(button(dialog, 'Preview spacing'))
      const location = dialog.locator('.sigil-style-preview-location')
      await expect(location).toContainText('Morning room › Promo tile · format this card')
      await use(button(dialog, 'Next component'))
      await expect(location).toContainText('Evening room › Promo tile · format this card')
      if (touch) {
        await expect(location.locator('span')).toBeInViewport({ ratio: 1 })
      }
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('search-match-spacing-320.png') })
      }
      await use(button(dialog, 'Compare both'))
      const styleDifferences = button(dialog, 'Style differences')
      await expect(styleDifferences).toBeEnabled()
      await use(styleDifferences)
      const differences = dialog.getByRole('region', { name: 'Style differences', exact: true })
      await expect(
        differences.getByRole('row', { name: /^padding-left/ }).getByRole('cell'),
      ).toHaveText(['4px', '18px'])
      await expect(
        differences.getByRole('row', { name: /^margin-bottom/ }).getByRole('cell'),
      ).toHaveText(['6px', '12px'])
      await use(button(differences, 'Close style differences'))
      const apply = button(dialog, 'Apply spacing')
      await expect(apply).toBeInViewport({ ratio: 1 })
      expect(await read()).toEqual(before)
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(query).toHaveValue('Promo tile')
      await expect(batch.trigger).toBeFocused()
      await expect(panel.getByRole('status')).toContainText('Updated styles: 2')
      const spaced = structuredClone(before)
      for (const target of [
        spaced.root.children![0]!.children![1]!,
        spaced.root.children![1]!.children![0]!,
      ]) {
        target.responsiveStyles = {
          mobile: {
            'padding-top': '18px',
            'padding-right': '18px',
            'padding-bottom': '18px',
            'padding-left': '18px',
            'margin-top': '12px',
            'margin-right': '12px',
            'margin-bottom': '12px',
            'margin-left': '12px',
          },
        }
      }
      expect(await read()).toEqual(spaced)
      await undo()
      expect(await read()).toEqual(before)

      for (const [mode, field, property, value, cssValue = value] of [
        ['size', 'Width', 'width', '80%'],
        ['appearance', 'Opacity (%)', 'opacity', '80', '0.8'],
      ] as const) {
        await batch.choose('Adjust ' + mode + ' for matches (3)')
        const settings = page.getByRole('dialog', {
          name: 'Adjust ' + mode + ' for selected layers',
          exact: true,
        })
        await settings.getByRole('textbox', { name: field, exact: true }).fill(value)
        await use(button(settings, 'Preview ' + mode))
        await expect(settings.locator('.sigil-style-preview-location')).toContainText(
          'Morning room',
        )
        await use(button(settings, 'Apply ' + mode))
        await expect(settings).toBeHidden()
        await expect(query).toHaveValue('Promo tile')
        await expect(panel.getByRole('status')).toContainText('Updated styles: 3')
        const edited = structuredClone(before)
        for (const target of [
          ...edited.root.children![0]!.children!.slice(0, 2),
          edited.root.children![1]!.children![0]!,
        ])
          target.responsiveStyles = { mobile: { [property]: cssValue } }
        expect(await read()).toEqual(edited)
        await undo()
        expect(await read()).toEqual(before)
      }
      expect(errors).toEqual([])
    })

    test('跨區段標題可升降一級並核對各裝置的跳級', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (scope: Page | Locator, name: string) =>
        scope.getByRole('button', { name, exact: true })
      const before = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const heading = (id: string, tagName: string, name: string): ComponentNode => ({
          id,
          type: 'text',
          tagName,
          content: name,
        })
        engine.update(engine.getTree().id, {
          children: [
            heading('page-title', 'h1', 'Workshop guide'),
            { ...heading('wide-title', 'h2', 'Desktop programme'), hiddenOn: ['mobile'] },
            {
              id: 'morning-room',
              type: 'section',
              name: 'Morning room',
              children: [
                {
                  id: 'morning-heading',
                  type: 'text',
                  tagName: 'h2',
                  name: 'Agenda heading · Keep workshop',
                  attributes: { id: 'morning-workshop' },
                  children: [
                    { id: 'emphasis', type: 'text', tagName: 'em', content: 'Morning workshop' },
                  ],
                },
                heading('advanced-note', 'h4', 'Advanced note'),
                ...Array.from({ length: 31 }, (_, index) =>
                  heading('archive-heading-' + index, 'h2', 'Agenda heading · Archive'),
                ),
              ],
            },
            {
              id: 'evening-room',
              type: 'section',
              name: 'Evening room',
              children: [
                heading('evening-programme', 'h2', 'Evening programme'),
                {
                  ...heading('evening-heading', 'h3', 'Evening studio'),
                  name: 'Agenda heading · Keep studio',
                  responsiveStyles: { mobile: { 'font-size': '22px' } },
                },
                {
                  id: 'protected-room',
                  type: 'section',
                  locked: true,
                  children: [heading('protected-heading', 'h3', 'Agenda heading · Protected')],
                },
                {
                  ...heading('custom-heading', 'h3', 'Agenda heading · Keep ARIA'),
                  attributes: { role: 'heading', 'aria-level': '3' },
                },
              ],
            },
          ],
        })
        return engine.toJSON()
      })
      const read = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
      const panel = page.locator('.sigil-layer-search')
      const query = panel.getByRole('searchbox', { name: 'Search layers' })
      const batch = layerSearchActions(page, panel, use)
      await query.fill('Agenda heading')
      await openLayerResultOptions(panel, use)
      await expect(panel.locator('[data-layer-result="evening-heading"]')).toHaveCount(0)
      await use(button(panel, 'Review matches'))
      const review = page.getByRole('dialog', { name: 'Review matching layers', exact: true })
      await review.getByRole('searchbox', { name: 'Search matching layers' }).fill('keep')
      await use(button(review, 'Select these 3 only'))
      await use(button(review, 'Use selection'))
      await batch.choose('Set heading levels for matches (2)')
      const dialog = page.getByRole('dialog', {
        name: 'Set heading levels for matches',
        exact: true,
      })
      const level = dialog.getByRole('combobox', { name: 'Heading level change' })
      const apply = button(dialog, 'Apply heading level')
      const gaps = dialog.getByRole('table', { name: 'Native heading gaps by device' })
      await expect(level).toBeFocused()
      await expect(apply).toBeDisabled()
      await expect(gaps).toBeHidden()
      await expect(dialog).toContainText('Locked layers skipped: 1.')
      await expect(dialog).toContainText('Unsupported layers skipped: 1.')
      await level.selectOption('2')
      await expect(dialog.locator('[data-section-level-row="evening-heading"]')).toContainText(
        'H3 → H2',
      )
      const morning = dialog.locator('[data-section-level-row="morning-heading"]')
      await level.selectOption('raise')
      await expect(morning).toContainText('H2 → H1')
      await level.selectOption('lower')
      await expect(morning).toContainText('Morning room · #morning-workshop')
      await expect(morning).toContainText('H2 → H3')
      await expect(dialog.locator('[data-section-level-row="evening-heading"]')).toContainText(
        'H3 → H4',
      )
      await expect(gaps.getByRole('row', { name: 'Desktop 1 1' })).toBeVisible()
      await expect(gaps.getByRole('row', { name: 'Tablet 1 1' })).toBeVisible()
      await expect(gaps.getByRole('row', { name: 'Mobile 1 2' })).toBeVisible()
      const warnings = dialog.locator('[data-heading-review-impact]')
      await expect(warnings).toContainText('H3 Morning workshop · Mobile')
      await expect(warnings).toContainText('H4 Evening studio · Desktop · Tablet · Mobile')
      await expect(apply).toBeInViewport({ ratio: 1 })
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('search-heading-levels-320.png') })
      }
      expect(await read()).toEqual(before)
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(batch.trigger).toBeFocused()
      await expect(query).toHaveValue('Agenda heading')
      await expect(panel.getByRole('status')).toContainText('Updated heading levels: 2')
      await expect(canvas(page).locator('h3#morning-workshop > em')).toHaveText('Morning workshop')
      await expect(canvas(page).locator('h4[data-sigil-id="evening-heading"]')).toHaveText(
        'Evening studio',
      )
      const after = structuredClone(before)
      after.root.children![2]!.children![0]!.tagName = 'h3'
      after.root.children![3]!.children![1]!.tagName = 'h4'
      expect(await read()).toEqual(after)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await read()).toEqual(before)
      expect(errors).toEqual([])
    })

    test('跨區段文字排版可參照所選圖層、預覽後一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&limited-text-spacing')
      const use = (control: Locator, key = 'Enter') => (touch ? control.tap() : control.press(key))
      const button = (scope: Page | Locator, name: string) =>
        scope.getByRole('button', { name, exact: true })
      await use(button(page, 'Mobile'))
      const before = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const heading = (id: string, label: string): ComponentNode => ({
          id,
          type: 'text',
          tagName: 'h2',
          name: 'Workshop title · ' + label,
          content: 'Printmaking workshop',
          style: {
            'font-size': '18px',
            'line-height': '1.5',
            'font-weight': '400',
            'letter-spacing': '0.025em',
            'text-align': 'left',
          },
        })
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'morning-room',
              type: 'section',
              name: 'Morning room',
              children: [
                {
                  ...heading('copy-sample', 'Keep sample'),
                  style: {
                    'font-size': '2rem',
                    'line-height': '1.25',
                    'letter-spacing': '4px',
                    'text-align': 'end',
                  },
                  responsiveStyles: {
                    tablet: { 'font-size': '1.5rem' },
                    mobile: { 'font-weight': '650' },
                  },
                },
                heading('morning-heading', 'Keep heading'),
                ...Array.from({ length: 31 }, (_, index) =>
                  heading('archive-heading-' + index, 'Archive'),
                ),
              ],
            },
            {
              id: 'evening-room',
              type: 'section',
              name: 'Evening room',
              children: [
                heading('evening-heading', 'Keep heading'),
                { id: 'unsupported', type: 'section', name: 'Workshop title · Keep container' },
              ],
            },
            {
              id: 'locked-room',
              type: 'section',
              locked: true,
              children: [heading('locked-heading', 'Protected')],
            },
          ],
        })
        return engine.toJSON()
      })
      const read = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
      const panel = page.locator('.sigil-layer-search')
      const query = panel.getByRole('searchbox', { name: 'Search layers' })
      const batch = layerSearchActions(page, panel, use)
      await query.fill('Workshop title')
      await openLayerResultOptions(panel, use)
      await expect(panel.locator('[data-layer-result="evening-heading"]')).toHaveCount(0)
      await use(button(panel, 'Review matches'))
      const review = page.getByRole('dialog', { name: 'Review matching layers', exact: true })
      await review.getByRole('searchbox', { name: 'Search matching layers' }).fill('keep')
      await use(button(review, 'Select these 4 only'))
      await use(button(review, 'Use selection'))
      await batch.choose('Apply typography to matches (3)')
      const dialog = page.getByRole('dialog', { name: 'Apply typography preset', exact: true })
      const preset = dialog.getByRole('combobox', { name: 'Typography preset', exact: true })
      const apply = button(dialog, 'Apply typography')
      await expect(dialog).toContainText('Mobile · 3 layers selected')
      await expect(dialog).toContainText('Locked layers skipped: 1.')
      await expect(dialog).toContainText('Unsupported layers skipped: 1.')
      await preset.selectOption('custom')
      const custom = dialog.getByRole('textbox', { name: 'Font size', exact: true })
      await custom.fill('20px')
      await preset.selectOption('reference')
      await expect(apply).toBeDisabled()
      const source = dialog.getByRole('combobox', { name: 'Reference layer', exact: true })
      await source.selectOption('copy-sample')
      const group = dialog.getByRole('group', { name: 'Typography values to use' })
      const field = (name: string) => group.getByRole('checkbox', { name, exact: true })
      await expect(field('Font size')).toHaveAccessibleDescription('1.5rem')
      await expect(field('Line height')).toHaveAccessibleDescription('1.25')
      await expect(field('Font weight')).toHaveAccessibleDescription('650')
      await expect(field('Letter spacing')).toBeDisabled()
      await expect(field('Letter spacing')).toHaveAccessibleDescription('Unavailable')
      await expect(field('Text alignment')).toHaveAccessibleDescription('end')
      await expect(field('Text alignment')).not.toBeChecked()
      await use(field('Text alignment'), 'Space')
      await use(field('Font weight'), 'Space')
      await preset.selectOption('custom')
      await expect(custom).toHaveValue('20px')
      await preset.selectOption('reference')
      await expect(source).toHaveValue('copy-sample')
      await expect(field('Font weight')).not.toBeChecked()
      await expect(field('Text alignment')).toBeChecked()
      await use(dialog.getByText('Review selected layers', { exact: true }))
      await expect(dialog.getByText('Reference layer kept', { exact: true })).toBeVisible()
      await expect(dialog.getByRole('status')).toHaveText('2 layers will change')
      const open = button(dialog, 'Preview typography')
      await expect(open).toBeInViewport({ ratio: 1 })
      await use(open)
      const location = dialog.locator('.sigil-style-preview-location')
      await expect(location).toContainText('Morning room › Workshop title · Keep heading')
      await use(button(dialog, 'Next component'))
      await expect(location).toContainText('Evening room › Workshop title · Keep heading')
      if (touch) await expect(location.locator('span')).toBeInViewport({ ratio: 1 })
      await use(button(dialog, 'Compare both'))
      const styles = button(dialog, 'Style differences')
      await expect(styles).toBeEnabled()
      await use(styles)
      const differences = dialog.getByRole('region', { name: 'Style differences', exact: true })
      await expect(
        differences.getByRole('row', { name: /^font-size/ }).getByRole('cell'),
      ).toHaveText(['18px', '24px'])
      await expect(
        differences.getByRole('row', { name: /^line-height/ }).getByRole('cell'),
      ).toHaveText(['27px', '30px'])
      await expect(differences.getByRole('row', { name: /^font-weight/ })).toHaveCount(0)
      const alignment = differences.getByRole('row', { name: /^text-align/ })
      await expect(alignment.getByRole('cell')).toHaveText(['left', 'end'])
      await expect(
        differences.getByRole('row', { name: /^letter-spacing/ }).getByRole('cell'),
      ).toHaveText(['0.45px', '0.6px'])
      await expect(differences).toBeInViewport({ ratio: 1 })
      await expect(apply).toBeInViewport({ ratio: 1 })
      if (touch) {
        const values = differences.locator('.sigil-style-difference-scroll')
        await button(differences, 'Close style differences').press('Tab')
        await expect(values).toBeFocused()
        await values.press('End')
        await expect(alignment).toBeInViewport({ ratio: 1 })
      }
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('search-typography-320.png') })
      }
      expect(await read()).toEqual(before)
      await use(button(differences, 'Close style differences'))
      await expect(styles).toBeInViewport({ ratio: 1 })
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(batch.trigger).toBeFocused()
      await expect(query).toHaveValue('Workshop title')
      await expect(panel.getByRole('status')).toContainText('Updated typography: 2')
      const after = structuredClone(before)
      for (const target of [
        after.root.children![0]!.children![1]!,
        after.root.children![1]!.children![0]!,
      ]) {
        target.responsiveStyles = {
          mobile: { 'font-size': '1.5rem', 'line-height': '1.25', 'text-align': 'end' },
        }
      }
      expect(await read()).toEqual(after)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await read()).toEqual(before)
      expect(errors).toEqual([])
    })

    test('核對相符圖層後，命名和裝置顯示都只套用所選範圍', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const baseline = await page.evaluate(() => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        const { engine } = editor
        const room = (id: string, label: string, count: number): ComponentNode => ({
          id,
          type: 'section',
          name: label,
          children: Array.from({ length: count }, (_, index) => ({
            id: `${id}-${index}`,
            type: 'button',
            name: 'Promo booking',
            content: index % 2 === 0 ? 'Reserve a place for guests' : 'Reserve a place',
            attributes: { id: `${id}-${index}-anchor` },
          })),
        })
        engine.update(engine.getTree().id, {
          children: [room('morning', 'Morning room', 2), room('evening', 'Evening room', 41)],
        })
        engine.select('morning-0')
        return editor.toJSON()
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const read = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
      const panel = page.locator('.sigil-layer-search')
      const query = panel.getByRole('searchbox', { name: 'Search layers' })
      const action = (label: string) => panel.getByRole('button', { name: label, exact: true })
      const batch = layerSearchActions(page, panel, use)
      const review = page.getByRole('dialog', { name: 'Review matching layers', exact: true })
      const withinReview = review.getByRole('searchbox', { name: 'Search matching layers' })
      const confirm = review.getByRole('button', { name: 'Use selection', exact: true })
      const checkbox = () => review.getByRole('checkbox', { name: 'Promo booking', exact: true })
      const keepEvening = review.getByRole('checkbox', {
        name: 'Keep all 41 matching layers',
        exact: true,
      })
      const check = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      await query.fill('Promo booking')
      await openLayerResultOptions(panel, use)
      await use(action('Review matches'))
      await expect(withinReview).toBeFocused()
      await expect(checkbox()).toHaveCount(40)
      await withinReview.fill('morning-1-anchor')
      await expect(checkbox()).toHaveCount(1)
      await expect(checkbox()).toHaveAccessibleDescription(/Morning room.*#morning-1-anchor/)
      await check(checkbox())
      await withinReview.clear()
      await expect(checkbox().nth(1)).not.toBeChecked()
      await use(review.getByRole('button', { name: 'Show more matching layers', exact: true }))
      await expect(checkbox()).toHaveCount(43)
      await expect(checkbox().nth(40)).toBeFocused()

      await withinReview.fill('Evening room')
      await expect(keepEvening).toBeChecked()
      await expect(checkbox()).toHaveCount(40)
      const selectOnly = review.getByRole('button', { name: 'Select these 41 only', exact: true })
      const restoreScope = review.getByRole('button', { name: 'Restore selection', exact: true })
      if (touch) await expect(selectOnly).toBeInViewport({ ratio: 1 })
      await use(selectOnly)
      await expect(restoreScope).toBeFocused()
      await expect(review.getByRole('status')).toHaveText('Keep 41 · Deselect 2')
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(`select-only-layer-matches-${touch ? '320' : 'desktop'}.png`),
        })
      }
      await withinReview.clear()
      await use(review.getByRole('button', { name: 'Excluded (2)', exact: true }))
      await expect(checkbox()).toHaveCount(2)
      await expect(checkbox().first()).toHaveAccessibleDescription(/#morning-0-anchor/)
      await expect(checkbox().last()).toHaveAccessibleDescription(/#morning-1-anchor/)
      await use(restoreScope)
      await expect(review.getByRole('status')).toHaveText('Keep 42 · Deselect 1')
      await expect(checkbox()).toHaveCount(1)
      await expect(checkbox()).toHaveAccessibleDescription(/#morning-1-anchor/)
      await use(review.getByRole('button', { name: 'All (43)', exact: true }))
      await withinReview.fill('Evening room')
      const view = review
        .getByRole('button', { name: 'View canvas: Promo booking', exact: true })
        .last()
      await view.scrollIntoViewIfNeeded()
      if (!touch) await view.focus()
      const listViewport = review.locator('.sigil-layer-review-body')
      const scrollTop = await listViewport.evaluate((element) => element.scrollTop)
      expect(scrollTop).toBeGreaterThan(0)
      await use(view)
      const preview = page.getByRole('dialog', { name: 'Layer canvas preview', exact: true })
      const back = preview.getByRole('button', { name: 'Back to review', exact: true })
      const previous = preview.getByRole('button', { name: 'Previous', exact: true })
      const next = preview.getByRole('button', { name: 'Next', exact: true })
      const keepLayer = preview.getByRole('checkbox', { name: 'Keep this layer', exact: true })
      await expect(back).toBeFocused()
      await expect(preview.getByText('40 of 41 layers', { exact: true })).toBeVisible()
      await expect(
        preview.getByText(/Evening room · #evening-39-anchor/).filter({ visible: true }),
      ).toBeVisible()
      const frame = preview.locator('iframe[sandbox="allow-same-origin"]')
      const canvasWidth = await page
        .locator('iframe.sigil-canvas-iframe')
        .evaluate((iframe: HTMLIFrameElement) => iframe.contentWindow?.innerWidth)
      function readCurrentPreview() {
        return frame.evaluate((iframe: HTMLIFrameElement) => {
          const target = iframe.contentDocument?.querySelector('[data-sigil-batch-preview-current]')
          const rect = target?.getBoundingClientRect()
          const view = iframe.contentWindow
          return {
            id: target?.id,
            width: view?.innerWidth,
            visible: !!(rect && view && rect.bottom > 0 && rect.top < view.innerHeight),
            scripts: iframe.contentDocument?.querySelectorAll('script').length,
          }
        })
      }
      await expect
        .poll(readCurrentPreview)
        .toEqual({ id: 'evening-39-anchor', width: canvasWidth, visible: true, scripts: 0 })
      const jump = preview.getByRole('button', { name: 'Jump to layer', exact: true })
      const jumpPanel = preview.getByRole('search', { name: 'Jump to layer', exact: true })
      const jumpQuery = jumpPanel.getByRole('searchbox', { name: 'Search preview layers' })
      await use(jump)
      await expect(jumpQuery).toBeFocused()
      await jumpQuery.fill('no such layer')
      await expect(jumpPanel.getByText('No matching layers.', { exact: true })).toBeVisible()
      if (touch) await jumpPanel.getByRole('button', { name: 'Close search' }).tap()
      else await jumpQuery.press('Escape')
      await expect(jump).toBeFocused()
      await expect(jumpPanel).toBeHidden()
      async function jumpTo(id: string) {
        await use(jump)
        await jumpQuery.fill(id)
        const result = jumpPanel.getByRole('button', { name: new RegExp(`#${id}`) })
        await expect(result).toBeVisible()
        await expect(result).toHaveAccessibleDescription('Kept')
        if (touch && info.project.name === 'chromium' && id === 'evening-3-anchor') {
          await page.screenshot({ path: info.outputPath('jump-preview-layer-320.png') })
        }
        if (touch) await result.getByText('Kept', { exact: true }).tap()
        else await jumpQuery.press('Enter')
        await expect(jump).toBeFocused()
        await expect(jumpPanel).toBeHidden()
      }
      await jumpTo('evening-3-anchor')
      await expect(preview.getByText('4 of 41 layers', { exact: true })).toBeVisible()
      await expect
        .poll(readCurrentPreview)
        .toEqual({ id: 'evening-3-anchor', width: canvasWidth, visible: true, scripts: 0 })
      await use(jump)
      await jumpQuery.fill('guests')
      const focusMatches = jumpPanel.getByRole('button', {
        name: 'Preview 21 matches',
        exact: true,
      })
      await expect(jumpPanel.getByRole('button', { name: /#evening-40-anchor/ })).toBeHidden()
      await use(focusMatches)
      await expect(next).toBeFocused()
      await expect(preview.getByText('1 of 21 matches', { exact: true })).toBeVisible()
      await expect(previous).toBeDisabled()
      await use(next)
      await expect(preview.getByText('2 of 21 matches', { exact: true })).toBeVisible()
      await expect
        .poll(readCurrentPreview)
        .toEqual({ id: 'evening-2-anchor', width: canvasWidth, visible: true, scripts: 0 })
      const allLayers = preview.getByRole('button', { name: 'All layers', exact: true })
      if (touch) await expect(allLayers).toBeInViewport({ ratio: 1 })
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('scoped-layer-preview-320.png') })
      }
      await jumpTo('evening-40-anchor')
      await expect(preview.getByText('21 of 21 matches', { exact: true })).toBeVisible()
      await expect(next).toBeDisabled()
      await use(allLayers)
      await expect(preview.getByText('41 of 41 layers', { exact: true })).toBeVisible()
      await expect(previous).toBeFocused()
      await use(jump)
      await jumpQuery.fill('guests')
      await use(focusMatches)
      await expect(preview.getByText('21 of 21 matches', { exact: true })).toBeVisible()
      await jumpTo('evening-39-anchor')
      await expect(preview.getByText('40 of 41 layers', { exact: true })).toBeVisible()
      await frame.evaluate((iframe: HTMLIFrameElement) =>
        iframe.contentDocument
          ?.querySelector('#evening-39-anchor')
          ?.setAttribute('data-test-rendered', 'same'),
      )
      await use(next)
      await expect(preview.getByText('41 of 41 layers', { exact: true })).toBeVisible()
      await expect(next).toBeDisabled()
      if (!touch) await expect(previous).toBeFocused()
      await expect
        .poll(readCurrentPreview)
        .toEqual({ id: 'evening-40-anchor', width: canvasWidth, visible: true, scripts: 0 })
      await check(keepLayer)
      await expect(keepLayer).not.toBeChecked()
      const undoSelection = preview.getByRole('button', { name: 'Undo selection', exact: true })
      const redoSelection = preview.getByRole('button', { name: 'Redo selection', exact: true })
      if (touch) await undoSelection.tap()
      else await keepLayer.press('ControlOrMeta+z')
      await expect(keepLayer).toBeChecked()
      await expect(preview.getByText('Keep 42 · Deselect 1', { exact: true })).toBeVisible()
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('layer-preview-undo-redo-320.png') })
      }
      if (touch) await redoSelection.tap()
      else await keepLayer.press('ControlOrMeta+Shift+z')
      await expect(keepLayer).not.toBeChecked()
      await expect(preview.getByText('41 of 41 layers', { exact: true })).toBeVisible()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('review-layers-in-canvas-320.png') })
      await use(previous)
      await expect(keepLayer).toBeChecked()
      await expect
        .poll(readCurrentPreview)
        .toEqual({ id: 'evening-39-anchor', width: canvasWidth, visible: true, scripts: 0 })
      expect(
        await frame.evaluate((iframe: HTMLIFrameElement) =>
          iframe.contentDocument
            ?.querySelector('#evening-39-anchor')
            ?.getAttribute('data-test-rendered'),
        ),
      ).toBe('same')
      expect(await read()).toEqual(baseline)
      expect(
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getSelection(),
        ),
      ).toBe('morning-0')
      if (touch) await back.tap()
      else await preview.getByRole('region', { name: 'Scroll preview content' }).press('Escape')
      await expect(preview).toBeHidden()
      await expect(withinReview).toHaveValue('Evening room')
      await expect(checkbox()).toHaveCount(40)
      await expect(view).toBeFocused()
      expect(await listViewport.evaluate((element) => element.scrollTop)).toBeCloseTo(scrollTop, 0)
      await expect(review.getByRole('status')).toHaveText('Keep 41 · Deselect 2')
      await use(review.getByRole('button', { name: 'Show more matching layers', exact: true }))
      await expect(checkbox()).toHaveCount(41)
      await expect(checkbox().last()).not.toBeChecked()
      await expect(keepEvening).toHaveJSProperty('indeterminate', true)
      await check(keepEvening)
      await expect(review.getByRole('status')).toHaveText('Keep 42 · Deselect 1')
      await check(keepEvening)
      if (!touch) await expect(keepEvening).toBeFocused()
      await expect(review.getByRole('status')).toHaveText('Keep 1 · Deselect 42')
      await withinReview.fill('evening-40-anchor')
      await expect(keepEvening).toBeHidden()
      await expect(checkbox()).not.toBeChecked()
      await withinReview.fill('Evening room')
      await expect(keepEvening).not.toBeChecked()
      await check(keepEvening)
      await expect(review.getByRole('status')).toHaveText('Keep 42 · Deselect 1')
      await withinReview.fill('evening-40-anchor')
      await expect(checkbox()).toBeChecked()
      await check(checkbox())
      await withinReview.fill('Evening room')
      await expect(keepEvening).toHaveJSProperty('indeterminate', true)
      await expect(review.getByRole('status')).toHaveText('Keep 41 · Deselect 2')
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('keep-filtered-layer-matches-320.png') })
      const filters = review.getByRole('group', { name: 'Filter by selection state' })
      await use(filters.getByRole('button', { name: 'Excluded (1)', exact: true }))
      await expect(checkbox()).toHaveCount(1)
      await expect(checkbox()).toHaveAccessibleDescription(/Evening room.*#evening-40-anchor/)
      await withinReview.clear()
      const excludedFilter = filters.getByRole('button', { name: 'Excluded (2)', exact: true })
      await expect(excludedFilter).toHaveAttribute('aria-pressed', 'true')
      await expect(checkbox()).toHaveCount(2)
      await expect(checkbox().first()).toHaveAccessibleDescription(
        /Morning room.*#morning-1-anchor/,
      )
      await expect(checkbox().last()).toHaveAccessibleDescription(
        /Evening room.*#evening-40-anchor/,
      )
      await expect(checkbox().last()).not.toBeChecked()
      if (touch) {
        const controls = await filters.getByRole('button').all()
        const top = (await controls[0]!.boundingBox())!.y
        for (const control of controls) {
          await expect(control).toBeInViewport({ ratio: 1 })
          const box = (await control.boundingBox())!
          expect(Math.min(box.height, box.width)).toBeGreaterThanOrEqual(44)
          expect(box.y).toBeCloseTo(top, 0)
        }
      }
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath(`excluded-layer-matches-${touch ? '320' : 'desktop'}.png`),
        })
      await use(confirm)
      await expect(action('Review matches')).toBeFocused()
      await expect(panel.getByRole('status')).toContainText('Batch selection: 41 of 43')
      const excluded = panel.locator('[data-layer-result=morning-1]')
      await expect(excluded).toHaveAccessibleDescription(/Excluded from search batch/)
      expect(await read()).toEqual(baseline)

      if (touch) {
        await use(batch.trigger)
        await expect(batch.menu).toBeInViewport({ ratio: 1 })
        await expect(batch.item('Rename matches (41)')).toHaveCSS('min-height', '44px')
        if (info.project.name === 'chromium')
          await page.screenshot({ path: info.outputPath('layer-search-actions-320.png') })
        await use(batch.trigger)
      } else {
        await batch.trigger.press('ArrowDown')
        await expect(batch.trigger).toHaveAttribute('aria-expanded', 'true')
        const rename = batch.item('Rename matches (41)')
        await expect(rename).toBeFocused()
        await expect(rename).toHaveAttribute('aria-haspopup', 'dialog')
        await rename.press('End')
        await expect(batch.item('Lock matches (41)')).toBeFocused()
        await batch.item('Lock matches (41)').press('Home')
        await expect(rename).toBeFocused()
        await rename.press('Escape')
        await expect(batch.trigger).toBeFocused()
        await expect(batch.menu).toBeHidden()
      }
      await expect(batch.trigger).toHaveAttribute('aria-expanded', 'false')
      await batch.choose('Set visibility for matches (41)')
      const visibility = page.getByRole('dialog', { name: 'Visibility of matching layers' })
      await visibility.getByRole('combobox', { name: 'Mobile', exact: true }).selectOption('hide')
      await expect(visibility.getByRole('status')).toHaveText('41 layers will change')
      await use(visibility.getByRole('button', { name: 'Apply', exact: true }))
      await expect(visibility).toBeHidden()
      await expect(excluded).toHaveAttribute('data-layer-match-excluded', '')
      const beforeNames = (await read()).root.children!.flatMap(({ children }) => children ?? [])
      expect(beforeNames.filter(({ hiddenOn }) => hiddenOn?.includes('mobile'))).toHaveLength(41)
      expect(beforeNames.find(({ id }) => id === 'morning-1')?.hiddenOn).toBeUndefined()
      expect(beforeNames.find(({ id }) => id === 'evening-40')?.hiddenOn).toBeUndefined()

      await batch.choose('Rename matches (41)')
      const names = page.getByRole('dialog', { name: 'Rename matching layers' })
      await names.getByRole('textbox', { name: 'Find text' }).fill('Promo ')
      await expect(names.getByRole('status')).toHaveText('41 layer names will change.')
      await use(names.getByRole('button', { name: 'Apply names', exact: true }))
      await expect(panel.locator('[data-layer-result]')).toHaveCount(2)
      await expect(panel.getByRole('status')).toContainText('Batch selection: 0 of 2')
      await expect(action('Review matches')).toBeVisible()
      await expect(batch.trigger).toBeHidden()
      await expect(query).toBeFocused()

      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await use(batch.trigger)
      await expect(batch.item('Rename matches (41)')).toBeVisible()
      await use(batch.trigger)
      if (touch) {
        await query.fill('Promo')
      } else {
        await use(action('Review matches'))
        await withinReview.fill('morning-1-anchor')
        await expect(checkbox()).not.toBeChecked()
        await use(review.getByRole('button', { name: 'Include all', exact: true }))
        await expect(checkbox()).toBeChecked()
        await use(confirm)
      }
      await use(batch.trigger)
      await expect(batch.item('Rename matches (43)')).toBeVisible()
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('核對圖層時切換裝置預覽，保留原本畫布尺寸和勾選', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&compare-heading-visibility')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const live = page.locator('iframe.sigil-canvas-iframe')
      const readWidth = () =>
        live.evaluate((iframe: HTMLIFrameElement) => iframe.contentWindow!.innerWidth)
      if (!touch) {
        await use(page.locator('.sigil-viewport-width-trigger'))
        const width = page.getByRole('dialog', { name: 'Canvas width' }).getByRole('spinbutton')
        await width.fill('390')
        await width.press('Enter')
        await expect.poll(readWidth).toBe(390)
      }
      const originalWidth = await readWidth()
      const readDevice = () =>
        page
          .locator('.sigil-canvas-device-bar button[aria-pressed="true"]')
          .getAttribute('data-device')
      const originalDevice = await readDevice()
      expect(originalWidth).toBeLessThan(400)
      const baseline = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'compact-offer',
              type: 'text',
              name: 'Workshop option short',
              content: 'Compact schedule',
              className: 'short-trip',
              attributes: { id: 'compact-anchor' },
            },
            {
              id: 'wide-offer',
              type: 'text',
              name: 'Workshop option full',
              content: 'Expanded schedule',
              className: 'long-trip',
              hiddenOn: ['mobile'],
              attributes: { id: 'wide-anchor' },
            },
          ],
        })
        engine.select('wide-offer')
        return engine.toJSON()
      })
      const panel = page.locator('.sigil-layer-search')
      await panel.getByRole('searchbox', { name: 'Search layers' }).fill('Workshop option')
      await openLayerResultOptions(panel, use)
      await use(panel.getByRole('button', { name: 'Review matches', exact: true }))
      const review = page.getByRole('dialog', { name: 'Review matching layers', exact: true })
      const open = review.getByRole('button', {
        name: 'View canvas: Workshop option short',
        exact: true,
      })
      await use(open)
      const preview = page.getByRole('dialog', { name: 'Layer canvas preview', exact: true })
      const select = preview.getByRole('combobox', { name: 'Preview device', exact: true })
      const keep = preview.getByRole('checkbox', { name: 'Keep this layer', exact: true })
      const unavailable = preview.getByText('This layer is unavailable at this preview size.', {
        exact: true,
      })
      const frame = preview.locator('iframe[sandbox="allow-same-origin"]')
      const readPreview = () =>
        frame.evaluate((iframe: HTMLIFrameElement) => ({
          id: iframe.contentDocument?.querySelector('[data-sigil-batch-preview-current]')?.id,
          width: iframe.contentWindow?.innerWidth,
        }))
      await expect(select).toHaveValue('canvas')
      await expect.poll(readPreview).toEqual({ id: 'compact-anchor', width: originalWidth })
      await select.selectOption('desktop')
      await expect.poll(readPreview).toEqual({ id: undefined, width: 960 })
      await expect(unavailable).toBeVisible()
      await (touch ? keep.tap() : keep.press('Space'))
      await expect(keep).not.toBeChecked()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('review-preview-devices-320.png') })
      await select.selectOption('tablet')
      await expect.poll(readPreview).toEqual({ id: undefined, width: 768 })
      await select.selectOption('mobile')
      await expect.poll(readPreview).toEqual({ id: 'compact-anchor', width: 375 })
      await expect(unavailable).toBeHidden()
      await expect(keep).not.toBeChecked()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('review-preview-mobile-320.png') })
      await use(preview.getByRole('button', { name: 'Next', exact: true }))
      await expect(select).toHaveValue('mobile')
      await expect.poll(readPreview).toEqual({ id: undefined, width: 375 })
      await expect(unavailable).toBeVisible()
      await expect(keep).toBeChecked()
      await select.selectOption('desktop')
      await expect.poll(readPreview).toEqual({ id: 'wide-anchor', width: 960 })
      await expect(unavailable).toBeHidden()
      await use(preview.getByRole('button', { name: 'Back to review', exact: true }))
      await expect(open).toBeFocused()
      await expect(
        review.getByRole('checkbox', { name: 'Workshop option short', exact: true }),
      ).not.toBeChecked()
      await expect(review.getByRole('status')).toHaveText('Keep 1 · Deselect 1')
      await use(open)
      await expect(select).toHaveValue('desktop')
      await select.selectOption('canvas')
      await expect.poll(readPreview).toEqual({ id: 'compact-anchor', width: originalWidth })
      await expect(preview.getByText('Keep 1 · Deselect 1', { exact: true })).toBeVisible()
      await use(preview.getByRole('button', { name: 'Use selection', exact: true }))
      await expect(panel.getByRole('status')).toContainText('Batch selection: 1 of 2')
      expect(await readWidth()).toBe(originalWidth)
      expect(await readDevice()).toBe(originalDevice)
      expect(
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          return { doc: engine.toJSON(), selected: engine.getSelection() }
        }),
      ).toEqual({ doc: baseline, selected: 'wide-offer' })
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('在圖層核對預覽只巡覽目前尺寸未顯示的圖層', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&compare-heading-visibility')
      const read = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          return { document: engine.toJSON(), selection: engine.getSelection() }
        })
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            ...Array.from({ length: 10 }, (_, index): ComponentNode => {
              const byRule = index === 1 || index === 4
              return {
                id: 'audit-' + index,
                type: 'text',
                name: 'Audit layer ' + (byRule ? 'CSS ' : '') + index,
                content: 'Workshop schedule ' + index,
                className: byRule ? 'long-trip' : undefined,
                hiddenOn:
                  index === 2
                    ? ['tablet']
                    : [3, 5, 6, 7, 8].includes(index)
                      ? ['mobile']
                      : undefined,
              }
            }),
            {
              id: 'schedule-details',
              type: 'section',
              tagName: 'details',
              children: [
                { id: 'schedule-summary', type: 'text', tagName: 'summary', content: 'More dates' },
                {
                  id: 'extra-schedule',
                  type: 'text',
                  name: 'Audit layer extra dates',
                  content: 'June 5',
                },
              ],
            },
          ],
        })
        engine.select('audit-0')
      })
      const before = await read()
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-layer-search')
      const layerQuery = panel.getByRole('searchbox', { name: 'Search layers' })
      await layerQuery.fill('Audit layer')
      await openLayerResultOptions(panel, use)
      await use(panel.getByRole('button', { name: 'Review matches', exact: true }))
      const review = page.getByRole('dialog', { name: 'Review matching layers', exact: true })
      const open = review.getByRole('button', { name: 'View canvas: Audit layer 0', exact: true })
      await use(open)
      const preview = page.getByRole('dialog', { name: 'Layer canvas preview', exact: true })
      const device = preview.getByRole('combobox', { name: 'Preview device', exact: true })
      const hidden = preview.getByRole('button', { name: 'Hidden only (7)', exact: true })
      const keep = preview.getByRole('checkbox', { name: 'Keep this layer', exact: true })
      const next = preview.getByRole('button', { name: 'Next', exact: true })
      await device.selectOption('mobile')
      await expect(preview.getByText('1 of 11 layers', { exact: true })).toBeVisible()
      await use(hidden)
      await expect(hidden).toHaveAttribute('aria-pressed', 'true')
      await expect(keep).toHaveAccessibleDescription(/Audit layer CSS 1/)
      await expect(preview.getByText('1 of 7 hidden layers', { exact: true })).toBeVisible()
      await use(next)
      await expect(keep).toHaveAccessibleDescription(/Audit layer 3/)
      await expect(preview.getByText('2 of 7 hidden layers', { exact: true })).toBeVisible()
      await (touch ? keep.tap() : keep.press('Space'))
      await expect(keep).not.toBeChecked()
      await expect(preview.getByText('Keep 10 · Deselect 1', { exact: true })).toBeVisible()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('hidden-layers-review-320.png') })

      await device.selectOption('tablet')
      await expect(
        preview.getByRole('button', { name: 'Hidden only (1)', exact: true }),
      ).toHaveAttribute('aria-pressed', 'true')
      await expect(keep).toHaveAccessibleDescription(/Audit layer 2/)
      await expect(next).toBeDisabled()
      await device.selectOption('mobile')
      await expect(hidden).toHaveAttribute('aria-pressed', 'true')
      await expect(keep).toHaveAccessibleDescription(/Audit layer CSS 1/)
      await use(preview.getByRole('button', { name: 'Jump to layer', exact: true }))
      const jump = preview.getByRole('search', { name: 'Jump to layer', exact: true })
      const query = jump.getByRole('searchbox', { name: 'Search preview layers' })
      await query.fill('Audit layer 2')
      await expect(jump.getByText('No matching layers.', { exact: true })).toBeVisible()
      await query.fill('CSS')
      const restrict = jump.getByRole('button', { name: 'Preview 2 matches', exact: true })
      if (touch && info.project.name === 'chromium') {
        await expect(restrict).toBeInViewport({ ratio: 1 })
        await page.screenshot({ path: info.outputPath('hidden-layer-jump-320.png') })
      }
      await use(restrict)
      await expect(preview.getByText('1 of 2 hidden layers', { exact: true })).toBeVisible()
      await use(next)
      await expect(keep).toHaveAccessibleDescription(/Audit layer CSS 4/)
      await device.selectOption('desktop')
      await expect(hidden).toBeHidden()
      await expect(
        preview.getByText('No hidden layers were found in this scope at this size.'),
      ).toBeVisible()
      await expect(preview.getByText('2 of 2 matches', { exact: true })).toBeVisible()
      await expect(keep).toHaveAccessibleDescription(/Audit layer CSS 4/)
      await expect(
        preview.frameLocator('iframe').locator('[data-sigil-batch-preview-current]'),
      ).toHaveText('Workshop schedule 4')

      await use(preview.getByRole('button', { name: 'Back to review', exact: true }))
      await expect(open).toBeFocused()
      await expect(
        review.getByRole('checkbox', { name: 'Audit layer 3', exact: true }),
      ).not.toBeChecked()
      await use(review.getByRole('button', { name: 'Use selection', exact: true }))
      await expect(panel.getByRole('status')).toContainText('Batch selection: 10 of 11')
      await expect(layerQuery).toHaveValue('Audit layer')
      expect(await read()).toEqual(before)
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('從搜尋批次更換跨容器的連結目的地，保留排除和受保護的項目', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const before = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const link = (id: string, href: string): ComponentNode => ({
          id,
          type: 'text',
          tagName: 'a',
          name: 'Workshop link',
          content: 'Reserve a place',
          attributes: { id: id + '-anchor', HREF: href, target: '_blank', rel: 'noopener' },
        })
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'morning',
              type: 'section',
              name: 'Morning room',
              children: [
                { ...link('morning-link', '#early'), hiddenOn: ['mobile'] },
                link('keep-link', '#keep'),
                { ...link('locked-link', '#staff'), locked: true },
                { id: 'note', type: 'text', name: 'Workshop link note', content: 'Bring a pen' },
              ],
            },
            {
              id: 'evening',
              type: 'section',
              name: 'Evening room',
              children: Array.from({ length: 30 }, (_, index) =>
                link('evening-link-' + index, index === 29 ? '#confirmed' : '#late-' + index),
              ),
            },
            {
              id: 'staff',
              type: 'section',
              name: 'Staff room',
              locked: true,
              children: [link('staff-link', '#private')],
            },
            {
              id: 'managed',
              type: 'element',
              tagName: 'event-room',
              name: 'Managed room',
              children: [link('managed-link', '#host')],
            },
            {
              id: 'confirmed',
              type: 'section',
              name: 'Confirmed details',
              attributes: { id: 'confirmed' },
            },
            {
              id: 'desktop-target',
              type: 'section',
              name: 'Desktop details',
              attributes: { id: 'desktop-target' },
              hiddenOn: ['mobile'],
            },
          ],
        })
        engine.select('morning-link')
        return engine.toJSON()
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-layer-search')
      const query = panel.getByRole('searchbox', { name: 'Search layers' })
      const action = (label: string) => panel.getByRole('button', { name: label, exact: true })
      const batch = layerSearchActions(page, panel, use)
      await query.fill('Workshop link')
      await openLayerResultOptions(panel, use)
      await expect(panel.locator('[data-layer-result]')).toHaveCount(30)
      await use(batch.trigger)
      await expect(batch.item('Change link destination (32)')).toBeVisible()
      await use(action('Review matches'))
      const review = page.getByRole('dialog', { name: 'Review matching layers', exact: true })
      await review
        .getByRole('searchbox', { name: 'Search matching layers' })
        .fill('keep-link-anchor')
      const keep = review.getByRole('checkbox', { name: 'Workshop link', exact: true })
      await (touch ? keep.tap() : keep.press('Space'))
      await use(review.getByRole('button', { name: 'Use selection', exact: true }))

      const change = () => batch.choose('Change link destination (31)')
      const dialog = page.getByRole('dialog', { name: 'Change link destinations', exact: true })
      const address = dialog.getByRole('textbox', { name: 'Web address', exact: true })
      const apply = dialog.getByRole('button', { name: 'Apply destination', exact: true })
      await change()
      await expect(address).toBeFocused()
      if (!touch) {
        await address.fill('https://example.com/reserve')
        await expect(apply).toBeEnabled()
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('confirmed', {
            name: 'Updated details',
          }),
        )
        await expect(dialog.getByRole('status')).toContainText('The page or selection changed')
        await expect(apply).toBeDisabled()
        await use(dialog.getByRole('button', { name: 'Cancel', exact: true }))
        await expect(batch.trigger).toBeFocused()
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
        )
        await change()
      }
      const reviewLinks = dialog.getByText('Review selected links (31)', { exact: true })
      await use(reviewLinks)
      const rows = dialog.getByRole('listitem')
      await expect(rows).toHaveCount(12)
      await expect(rows.first()).toContainText('Morning room › Workshop link')
      await expect(rows.first()).toContainText('#early')
      const moreLinks = dialog.getByRole('button', { name: 'Show more links', exact: true })
      await use(moreLinks)
      await expect(rows.nth(12)).toBeFocused()
      await use(moreLinks)
      await expect(rows).toHaveCount(31)
      await expect(rows.last()).toContainText('#confirmed')
      await expect(dialog.getByText('#keep', { exact: true })).toHaveCount(0)
      await expect(dialog.getByText('#host', { exact: true })).toHaveCount(0)
      await expect(apply).toBeInViewport()
      await use(reviewLinks)
      await address.fill('#desktop-target')
      await expect(dialog.getByRole('status')).toContainText('Mobile (30 links)')
      await expect(apply).toBeDisabled()
      await dialog
        .getByRole('combobox', { name: 'Destination type', exact: true })
        .selectOption('section')
      const sections = dialog.getByRole('combobox', { name: 'Page section', exact: true })
      const findSection = dialog.getByRole('searchbox', { name: 'Search page sections' })
      await findSection.fill('desktop details')
      const conflict = dialog.locator('.sigil-layer-link-section-search [data-conflict]')
      await expect(conflict).toHaveText('This section is hidden · Mobile (30 links)')
      await expect(conflict).toBeInViewport({ ratio: 1 })
      await expect(dialog.getByText('Desktop details · #desktop-target')).toBeVisible()
      await expect(sections.locator('option[value="desktop-target"]')).toHaveCount(0)
      await expect(apply).toBeDisabled()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('search-link-reachability-320.png') })
      await findSection.fill('confirmed')
      if (!touch) {
        await findSection.press('ArrowDown')
        await expect(sections).toBeFocused()
      }
      await sections.selectOption('confirmed')
      await findSection.fill('no matching workshop')
      await expect(dialog.getByText('No matching available sections.')).toBeVisible()
      await expect(sections.locator('option:checked')).toHaveText(/^Current selection · /)
      await findSection.press('Escape')
      await expect(findSection).toHaveValue('')
      await expect(sections).toHaveValue('confirmed')
      await expect(dialog.getByRole('status')).toContainText('30 links will change')
      await expect(dialog.getByRole('status')).toContainText('#confirmed')
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('search-link-destination-320.png') })
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(batch.trigger).toBeFocused()
      await expect(query).toHaveValue('Workshop link')
      await expect(panel.getByRole('status')).toContainText('Updated link destinations: 30')
      const frame = canvas(page)
      await expect(frame.locator('[data-sigil-id="morning-link"]')).toHaveAttribute(
        'href',
        '#confirmed',
      )
      await expect(frame.locator('[data-sigil-id="evening-link-28"]')).toHaveAttribute(
        'href',
        '#confirmed',
      )
      await expect(frame.locator('[data-sigil-id="keep-link"]')).toHaveAttribute('href', '#keep')
      const after = await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
      )
      const morning = after.root.children![0]!.children!
      const evening = after.root.children![1]!.children!
      expect(morning[0]!.attributes).toEqual({
        id: 'morning-link-anchor',
        HREF: '#confirmed',
        target: '_blank',
        rel: 'noopener',
      })
      expect(morning.slice(1)).toEqual(before.root.children![0]!.children!.slice(1))
      expect(evening.every((node) => node.attributes?.HREF === '#confirmed')).toBe(true)
      expect(after.root.children!.slice(2)).toEqual(before.root.children!.slice(2))
      const restored = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.undo()
        return engine.toJSON()
      })
      expect(restored).toEqual(before)
      expect(errors).toEqual([])
    })

    test('跨容器設定連結開啟方式，預覽各筆並一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const before = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const link = (id: string, href: string, extra?: Record<string, string>): ComponentNode => ({
          id,
          type: 'text',
          tagName: 'a',
          name: 'Workshop link',
          content: 'Event resources',
          attributes: { id: id + '-anchor', href, ...extra },
        })
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'morning',
              type: 'section',
              name: 'Morning room',
              children: [
                link('morning-link', '#schedule', { TARGET: '_self', REL: 'author' }),
                link('ready-link', '/ready', { target: '_blank', rel: 'noopener' }),
                link('keep-link', '/private', { target: '_self', rel: 'author' }),
                link('download-link', '/handout.pdf', { download: '' }),
                link('email-link', 'mailto:events@example.com'),
                link('phone-link', 'tel:+886223456789'),
              ],
            },
            {
              id: 'evening',
              type: 'section',
              name: 'Evening room',
              children: [
                ...Array.from({ length: 13 }, (_, index) =>
                  link(
                    'evening-link-' + index,
                    '/evening/' + index,
                    index === 0 ? { target: '_blank', rel: 'external opener' } : undefined,
                  ),
                ),
                { ...link('locked-link', '/staff'), locked: true },
              ],
            },
            { id: 'schedule', type: 'section', attributes: { id: 'schedule' } },
          ],
        })
        engine.select('morning-link')
        return engine.toJSON()
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-layer-search')
      const query = panel.getByRole('searchbox', { name: 'Search layers' })
      const batch = layerSearchActions(page, panel, use)
      await query.fill('Workshop link')
      await openLayerResultOptions(panel, use)
      await use(batch.trigger)
      await expect(batch.item('Change link opening (16)')).toBeVisible()
      await use(panel.getByRole('button', { name: 'Review matches', exact: true }))
      const review = page.getByRole('dialog', { name: 'Review matching layers', exact: true })
      await review
        .getByRole('searchbox', { name: 'Search matching layers' })
        .fill('keep-link-anchor')
      const keep = review.getByRole('checkbox', { name: 'Workshop link', exact: true })
      await (touch ? keep.tap() : keep.press('Space'))
      await use(review.getByRole('button', { name: 'Use selection', exact: true }))

      await batch.choose('Change link opening (15)')
      const dialog = page.getByRole('dialog', { name: 'Change how links open', exact: true })
      const opening = dialog.getByRole('combobox', { name: 'Opening behavior', exact: true })
      const apply = dialog.getByRole('button', { name: 'Apply opening behavior', exact: true })
      await expect(opening).toBeFocused()
      await expect(apply).toBeDisabled()
      await expect(
        dialog.getByText('3 selected links have no editable opening behavior.'),
      ).toBeVisible()
      await opening.selectOption('same-tab')
      await expect(dialog.getByRole('status')).toHaveText('Links to update: 14.')
      await opening.selectOption('new-tab')
      await expect(dialog.getByRole('status')).toHaveText('Links to update: 14.')
      const inspect = dialog.getByText('Review selected links (15)', { exact: true })
      await use(inspect)
      const rows = dialog.getByRole('listitem')
      await expect(rows).toHaveCount(12)
      await expect(rows.first()).toContainText('Morning room')
      await expect(rows.first()).toContainText('#schedule')
      await expect(rows.first()).toContainText('Open in the same tab · Will change')
      await expect(rows.nth(1)).toContainText('Open in a new tab · Will keep current setting')
      await use(dialog.getByRole('button', { name: 'Show more links', exact: true }))
      await expect(rows).toHaveCount(15)
      await expect(rows.nth(12)).toBeFocused()
      await expect(rows.last()).toContainText('/evening/12')
      await expect(dialog.getByText('mailto:events@example.com', { exact: true })).toHaveCount(0)
      await expect(apply).toBeInViewport({ ratio: 1 })
      await use(inspect)
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('search-link-opening-320.png') })
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(batch.trigger).toBeFocused()
      await expect(panel.getByRole('status')).toContainText('Updated link opening: 14')
      const rendered = canvas(page).locator('#morning-link-anchor')
      await expect(rendered).toHaveAttribute('target', '_blank')
      await expect(rendered).toHaveAttribute('rel', 'author noopener')
      await expect(rendered).toHaveAttribute('href', '#schedule')
      const after = await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
      )
      const morning = after.root.children![0]!.children!
      const evening = after.root.children![1]!.children!
      expect(morning[0]!.attributes).toEqual({
        id: 'morning-link-anchor',
        href: '#schedule',
        TARGET: '_blank',
        REL: 'author noopener',
      })
      expect(morning.slice(1)).toEqual(before.root.children![0]!.children!.slice(1))
      expect(evening[0]!.attributes?.rel).toBe('external noopener')
      expect(evening.slice(0, 13).map((link) => link.attributes?.target)).toEqual(
        Array(13).fill('_blank'),
      )
      expect(evening.map((link) => link.attributes?.href)).toEqual(
        before.root.children![1]!.children!.map((link) => link.attributes?.href),
      )
      expect(evening.at(-1)).toEqual(before.root.children![1]!.children!.at(-1))
      const restored = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.undo()
        return engine.toJSON()
      })
      expect(restored).toEqual(before)
      await expect(rendered).toHaveAttribute('target', '_self')
      await expect(rendered).toHaveAttribute('rel', 'author')
      expect(errors).toEqual([])
    })

    test('從圖層搜尋校對跨容器圖片替代文字，保護只有圖片命名的連結', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const source =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGO4oxEKQQxwFgBUGggXKr8ekwAAAABJRU5ErkJggg=='
      const before = await page.evaluate((src) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const photo = (id: string, alt?: string): ComponentNode => ({
          id,
          type: 'image',
          name: 'Workshop photo',
          attributes: { id: id + '-anchor', src, ...(alt !== undefined ? { alt } : {}) },
        })
        const picture = (id: string, alt: string): ComponentNode => ({
          id: id + '-picture',
          type: 'element',
          tagName: 'picture',
          name: 'Workshop photo responsive',
          children: [
            {
              id: id + '-source',
              type: 'element',
              tagName: 'source',
              attributes: { srcset: src, media: '(max-width: 600px)' },
            },
            photo(id, alt),
          ],
        })
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'morning',
              type: 'section',
              name: 'Morning room',
              children: [photo('missing-photo')],
            },
            {
              id: 'evening',
              type: 'section',
              name: 'Evening room',
              children: [
                picture('decorative', 'Original evening print'),
                picture('keep', 'Keep this description'),
                {
                  id: 'registration',
                  type: 'element',
                  tagName: 'a',
                  attributes: { href: '#morning' },
                  children: [photo('label-photo', 'Reserve a place')],
                },
                { ...photo('locked-photo', 'Locked description'), locked: true },
                {
                  id: 'managed',
                  type: 'element',
                  tagName: 'event-photo',
                  children: [photo('managed-photo', 'Managed description')],
                },
              ],
            },
          ],
        })
        engine.select('missing-photo')
        return engine.toJSON()
      }, source)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-layer-search')
      const query = panel.getByRole('searchbox', { name: 'Search layers' })
      const batch = layerSearchActions(page, panel, use)
      await query.fill('Workshop photo')
      await openLayerResultOptions(panel, use)
      await use(batch.trigger)
      await expect(batch.item('Edit image descriptions (4)')).toBeVisible()
      await use(panel.getByRole('button', { name: 'Review matches', exact: true }))
      const review = page.getByRole('dialog', { name: 'Review matching layers', exact: true })
      await review.getByRole('searchbox', { name: 'Search matching layers' }).fill('keep-anchor')
      const keep = review.getByRole('checkbox', { name: 'Workshop photo', exact: true })
      await (touch ? keep.tap() : keep.press('Space'))
      await use(review.getByRole('button', { name: 'Use selection', exact: true }))
      await batch.choose('Edit image descriptions (3)')

      const dialog = page.getByRole('dialog', { name: 'Edit image descriptions', exact: true })
      const row = (id: string) => dialog.locator(`[data-layer-alt-image="${id}"]`)
      const first = row('missing-photo').getByRole('textbox')
      const filter = dialog.getByRole('combobox', { name: 'Image status', exact: true })
      const inspect = dialog.getByRole('searchbox', { name: 'Search selected images', exact: true })
      const apply = dialog.getByRole('button', { name: 'Apply alternative text', exact: true })
      await expect(first).toBeFocused()
      await expect(dialog.locator('[data-layer-alt-image]')).toHaveCount(3)
      if (touch) await expect(apply).toBeInViewport({ ratio: 1 })
      await expect(row('missing-photo')).toContainText('Morning room')
      await expect(row('decorative')).toContainText('Evening room')
      await expect(row('missing-photo').locator('[data-ready]')).toBeVisible()
      await first.fill('Paper and carving tools on the workbench')
      await filter.selectOption('missing')
      await expect(first).toHaveValue('Paper and carving tools on the workbench')
      await expect(row('decorative')).toBeHidden()
      await filter.selectOption('all')
      await inspect.fill('Evening room')
      await expect(first).toBeHidden()
      const decoration = row('decorative').getByRole('checkbox')
      await (touch ? decoration.tap() : decoration.press('Space'))
      const label = row('label-photo').getByRole('checkbox')
      await (touch ? label.tap() : label.press('Space'))
      await use(apply)
      await expect(label).toHaveAttribute('aria-invalid', 'true')
      await expect(row('label-photo')).toContainText('so the link or button has a name')
      const frame = canvas(page)
      await expect(frame.locator('#missing-photo-anchor')).not.toHaveAttribute('alt')
      await expect(frame.locator('#decorative-anchor')).toHaveAttribute(
        'alt',
        'Original evening print',
      )
      await use(row('label-photo').getByRole('button', { name: /^Restore this field/ }))
      await expect(dialog.getByRole('status')).toHaveText('2 images will change')
      await inspect.clear()
      await expect(first).toHaveValue('Paper and carving tools on the workbench')
      await expect(row('keep')).toHaveCount(0)
      await expect(row('locked-photo')).toHaveCount(0)
      await expect(row('managed-photo')).toHaveCount(0)
      if (touch && info.project.name === 'chromium') {
        await inspect.fill('Morning room')
        await expect(apply).toBeInViewport({ ratio: 1 })
        await page.screenshot({ path: info.outputPath('search-image-alt-320.png') })
      }
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(batch.trigger).toBeFocused()
      await expect(panel.getByRole('status')).toContainText('Updated image descriptions: 2')
      await expect(frame.locator('#missing-photo-anchor')).toHaveAttribute(
        'alt',
        'Paper and carving tools on the workbench',
      )
      await expect(frame.locator('#decorative-anchor')).toHaveAttribute('alt', '')
      await expect(frame.locator('#keep-anchor')).toHaveAttribute('alt', 'Keep this description')
      await expect(frame.locator('#label-photo-anchor')).toHaveAttribute('alt', 'Reserve a place')
      await expect(frame.locator('[data-sigil-id="decorative-source"]')).toHaveAttribute(
        'srcset',
        source,
      )
      const restored = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.undo()
        return engine.toJSON()
      })
      expect(restored).toEqual(before)
      expect(errors).toEqual([])
    })
  })
}

async function openWorkshop(page: Page, { lockHeading = false } = {}) {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const cover = await canvas(page).getByRole('img').getAttribute('src')
  const draft = createActivityDocument('秋日設計工作坊', cover!)
  const [hero, info] = draft.root.children!
  info!.children = [
    {
      id: 'sign-heading',
      type: 'text',
      tagName: 'h2',
      content: '報名',
      ...(lockHeading ? { locked: true } : {}),
    },
    {
      id: 'sign-link',
      type: 'text',
      tagName: 'a',
      content: '報名',
      attributes: { href: '#event-info' },
    },
    { id: 'sign-button', type: 'button', tagName: 'button', content: '報名' },
  ]
  draft.root.children = [hero!, info!]
  await page.evaluate(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    draft,
  )
  await page.reload()
  await expect(canvas(page).getByRole('heading', { name: '報名', exact: true })).toBeVisible()
  return errors
}

test('SDK 逐筆檢查可跨越搜尋分頁並略過已移除圖層', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        ...['Morning', 'Evening'].map((slot, group) => ({
          id: 'review-' + slot,
          type: 'section',
          name: slot,
          children: Array.from({ length: 17 }, (_, index) => ({
            id: `notice-${group * 17 + index + 1}`,
            type: 'text',
            tagName: 'p',
            name: 'Registration notice',
            content: 'Bring your ticket',
            style: { 'min-height': '70px' },
          })),
        })),
        {
          id: 'review-elsewhere',
          type: 'text',
          tagName: 'p',
          content: 'Other notes',
          style: { 'min-height': '70px' },
        },
      ],
    })
    engine.select('notice-30')
  })
  const search = page.getByRole('searchbox', { name: 'Search layers', exact: true })
  await search.fill('Registration notice')
  const row = (id: string) => page.locator(`[data-layer-result="${id}"]`)
  await expect(row('notice-32')).toHaveCount(0)
  await page.getByRole('button', { name: 'Step through matches', exact: true }).press('Enter')
  const review = page.getByRole('region', { name: 'Step through layers', exact: true })
  const next = review.getByRole('button', { name: 'Next matching layer', exact: true })
  const previous = review.getByRole('button', { name: 'Previous matching layer', exact: true })
  async function selectOnCanvas(target: Locator) {
    await target.scrollIntoViewIfNeeded()
    const hit = (await target.boundingBox())!
    await page.mouse.click(hit.x + hit.width / 2, hit.y + hit.height / 2)
  }
  await expect(next).toBeFocused()
  await expect(review.getByRole('status')).toHaveText(
    '30 of 34 · Evening › Registration notice · Text Bring your ticket',
  )

  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.remove('notice-31')
    engine.update('notice-32', { content: 'Bring a printed ticket' })
  })
  await next.press('Enter')
  await expect(review.getByRole('status')).toHaveText(
    '32 of 34 · Evening › Registration notice · Text Bring a printed ticket',
  )
  const target = canvas(page).locator('[data-sigil-id="notice-32"]')
  await expect(target).toHaveAttribute('data-sigil-selected', '1')
  await expect(target).toHaveText('Bring a printed ticket')
  await expect(target).toBeInViewport()
  await previous.press('Enter')
  await expect(review.getByRole('status')).toContainText('30 of 34')
  await next.press('Enter')
  const last = canvas(page).locator('[data-sigil-id="notice-34"]')
  await selectOnCanvas(last)
  await expect(review.getByRole('status')).toContainText('34 of 34')
  await expect(next).toBeDisabled()
  const outside = canvas(page).locator('[data-sigil-id="review-elsewhere"]')
  await selectOnCanvas(outside)
  await expect(outside).toHaveAttribute('data-sigil-selected', '1')
  await expect(review.getByRole('status')).toHaveText(
    'Paused at 34 of 34 · Evening › Registration notice · Text',
  )
  const resume = review.getByRole('button', { name: 'Resume this match', exact: true })
  await resume.press('Enter')
  await expect(last).toHaveAttribute('data-sigil-selected', '1')
  await expect(resume).toBeHidden()
  await expect(previous).toBeFocused()
  await previous.press('Enter')
  await expect(canvas(page).locator('[data-sigil-id="notice-33"]')).toHaveAttribute(
    'data-sigil-selected',
    '1',
  )
  await previous.press('Enter')
  await expect(review.getByRole('status')).toContainText('Bring a printed ticket')
  await page.getByRole('button', { name: 'Heading outline', exact: true }).press('Enter')
  await expect(search).toBeHidden()
  await review.getByRole('button', { name: 'Back to layer search', exact: true }).press('Enter')
  await expect(review).toBeHidden()
  await expect(search).toHaveValue('Registration notice')
  await expect(row('notice-32')).toBeFocused()
  await expect(row('notice-32')).toBeInViewport()
  await expect(target).toHaveAttribute('data-sigil-selected', '1')
  expect(errors).toEqual([])
})

test.describe('320 px 逐筆檢查圖層', () => {
  test.use({ viewport: { width: 320, height: 720 }, hasTouch: true })

  test('同名卡片的檢查列會顯示各自的標題', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: ['Pottery', 'Printmaking'].map((title, index) => ({
          id: `review-card-${index}`,
          type: 'section',
          name: 'Class card',
          children: [
            {
              id: `review-card-title-${index}`,
              type: 'text',
              tagName: 'h2',
              content: title,
            },
          ],
        })),
      })
    })
    await page.getByRole('searchbox', { name: 'Search layers', exact: true }).fill('Class card')
    const componentType = page.getByRole('combobox', { name: 'Component type', exact: true })
    if (!(await componentType.isVisible()))
      await page.getByRole('button', { name: 'Filters', exact: true }).tap()
    await componentType.selectOption('layout')
    await expect(page.locator('[data-layer-result]')).toHaveCount(2)
    await openLayerResultOptions(page.locator('.sigil-layer-search'), (control) => control.tap())
    await page.getByRole('button', { name: 'Step through matches', exact: true }).tap()
    const review = page.getByRole('region', { name: 'Step through layers', exact: true })
    await expect(review.getByRole('status')).toHaveText('1 of 2 · Class card · Layout Pottery')
    const next = review.getByRole('button', { name: 'Next matching layer', exact: true })
    await next.tap()
    await expect(review.getByRole('status')).toHaveText('2 of 2 · Class card · Layout Printmaking')
    await expect(review).toBeInViewport({ ratio: 1 })
    await expect(next).toHaveCSS(
      'background-color',
      await review.evaluate((element) => getComputedStyle(element).backgroundColor),
    )
    await expect(canvas(page).locator('[data-sigil-id="review-card-1"]')).toHaveAttribute(
      'data-sigil-selected',
      '1',
    )
    if (info.project.name === 'chromium') {
      await page.screenshot({
        path: info.outputPath('layer-review-card-summary-320.png'),
        animations: 'disabled',
      })
    }
    expect(errors).toEqual([])
  })

  test('Studio 可從畫布往返相符圖層並接回原搜尋', async ({ page }, info) => {
    const errors = await openWorkshop(page)
    const drawer = page.locator('[data-compact-panel="settings"]')
    const search = drawer.getByRole('searchbox', { name: '搜尋圖層', exact: true })
    await page.getByRole('button', { name: '圖層／設定', exact: true }).tap()
    await search.fill('報名')
    await openLayerResultOptions(drawer, (control) => control.tap())
    await drawer.getByRole('button', { name: '逐筆檢查', exact: true }).tap()
    const review = page.getByRole('region', { name: '逐筆檢查圖層', exact: true })
    const next = review.getByRole('button', { name: '下個相符圖層', exact: true })
    const previous = review.getByRole('button', { name: '上個相符圖層', exact: true })
    await expect(drawer).toHaveAttribute('aria-hidden', 'true')
    await expect(previous).toBeDisabled()
    await expect(review.getByRole('status')).toContainText('第 1／3 個')
    await next.tap()
    await expect(review.getByRole('status')).toHaveText(
      '第 2／3 個 · 活動資訊 › 報名 · 連結 連結目的地 #event-info',
    )
    await expect(canvas(page).locator('[data-sigil-id="sign-link"]')).toHaveAttribute(
      'data-sigil-selected',
      '1',
    )
    await expect(next).toBeInViewport({ ratio: 1 })
    const bounds = (await next.boundingBox())!
    expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
    if (info.project.name === 'chromium') {
      await page.screenshot({
        path: info.outputPath('layer-search-review-320.png'),
        animations: 'disabled',
      })
    }
    await page.getByRole('button', { name: '編輯 報名', exact: true }).tap()
    await expect(drawer.getByRole('region', { name: '逐筆檢查圖層', exact: true })).toBeVisible()
    const address = drawer.getByRole('textbox', { name: '連結網址', exact: true })
    await expect(address).toHaveValue('#event-info')
    await address.fill('/workshops/registration')
    await address.press('Enter')
    await expect(canvas(page).locator('[data-sigil-id="sign-link"]')).toHaveAttribute(
      'href',
      '/workshops/registration',
    )
    await expect(review.getByRole('status')).toContainText('連結目的地 /workshops/registration')
    await next.tap()
    await expect(review.getByRole('status')).toHaveText('第 3／3 個 · 活動資訊 › 報名 · 按鈕')
    await expect(drawer).toHaveAttribute('aria-hidden', 'false')
    await expect(next).toBeDisabled()
    await previous.tap()
    await expect(drawer).toHaveAttribute('aria-hidden', 'false')
    await expect(address).toHaveValue('/workshops/registration')
    if (info.project.name === 'chromium') {
      await page.screenshot({
        path: info.outputPath('layer-search-review-settings-320.png'),
        animations: 'disabled',
      })
    }
    await review.getByRole('button', { name: '返回圖層搜尋', exact: true }).tap()
    await expect(review).toBeHidden()
    await expect(search).toHaveValue('報名')
    const link = drawer.locator('[data-layer-result="sign-link"]')
    await expect(link).toBeFocused()
    await link.tap()
    await expect(address).toHaveValue('/workshops/registration')
    await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeEnabled()
    expect(errors).toEqual([])
  })
})

test('Studio 從搜尋更名圖層後，畫布上的報名文字與連結維持原樣', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openWorkshop(page)
  const panel = page.locator('.sigil-layer-search')
  const query = panel.getByRole('searchbox', { name: '搜尋圖層' })
  await query.fill('報名')
  const actions = layerSearchActions(page, panel, (control) => control.press('Enter'), '批次操作')
  await actions.choose('命名相符圖層（3）')
  const dialog = page.getByRole('dialog', { name: '命名相符圖層' })
  const find = dialog.getByRole('textbox', { name: '尋找文字' })
  await expect(find).toBeFocused()
  await find.fill('報名')
  await dialog.getByRole('textbox', { name: '取代為' }).fill('報名項目')
  await dialog
    .getByRole('listitem')
    .nth(1)
    .getByRole('checkbox', { name: '更名「報名」' })
    .press('Space')
  await dialog.getByRole('button', { name: '只看保留原名（1）' }).press('Enter')
  await expect(dialog.getByRole('listitem')).toHaveCount(1)
  await expect(dialog.getByRole('checkbox')).not.toBeChecked()
  await dialog.getByRole('button', { name: '套用名稱', exact: true }).press('Enter')
  await expect(actions.trigger).toBeFocused()
  await expect(query).toHaveValue('報名')
  await expect(panel.locator('[data-layer-result] .sigil-layer-search-name')).toHaveText([
    '報名項目',
    '報名',
    '報名項目',
  ])
  await expect(canvas(page).getByRole('link', { name: '報名', exact: true })).toHaveAttribute(
    'href',
    '#event-info',
  )
  expect(errors).toEqual([])
})

test('在同名的報名標題、連結與按鈕之間用鍵盤找到正確圖層', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openWorkshop(page)
  const panel = page.locator('.sigil-layer-search')
  const query = panel.getByRole('searchbox', { name: '搜尋圖層' })
  const kind = panel.getByRole('combobox', { name: '元件類型' })
  const rows = panel.locator('[data-layer-result]')
  await query.fill('報名')
  await panel.getByRole('button', { name: '篩選', exact: true }).press('Enter')
  await expect(rows).toHaveCount(3)
  await expect(kind.locator('option[value="all"]')).toHaveText('全部類型 (3)')
  await expect(rows.locator('.sigil-layer-search-name')).toHaveText(['報名', '報名', '報名'])
  for (const [id, label] of [
    ['sign-heading', 'H2'],
    ['sign-link', '連結'],
    ['sign-button', '按鈕'],
  ] as const) {
    const row = panel.locator(`[data-layer-result="${id}"]`)
    await expect(row.locator('.sigil-layer-search-kind')).toContainText(label)
    await expect(row).toHaveAccessibleName(/報名/)
    await expect(row).toHaveAccessibleName(/活動資訊/)
    await expect(row).toHaveAccessibleName(new RegExp(label))
  }
  if (info.project.name === 'chromium') {
    const labels = await rows.evaluateAll((results) =>
      results.map((row) => ({
        id: row.getAttribute('data-layer-result'),
        accessibleName: row.getAttribute('aria-label'),
        visibleText: (row as HTMLElement).innerText,
      })),
    )
    await info.attach('same-name-results', {
      body: JSON.stringify(labels),
      contentType: 'application/json',
    })
    await info.attach('desktop-same-name', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  }

  await kind.selectOption('heading')
  await expect(kind.locator('option[value="link"]')).toHaveText('連結 (1)')
  await expect(rows).toHaveCount(1)
  await expect(rows).toHaveAttribute('data-layer-result', 'sign-heading')
  await kind.selectOption('button')
  await expect(rows).toHaveAttribute('data-layer-result', 'sign-button')
  await kind.selectOption('link')
  await expect(rows).toHaveAttribute('data-layer-result', 'sign-link')
  await query.fill('#event-info')
  await expect(rows).toHaveCount(2)
  await expect(rows.last()).toHaveAccessibleName(/#event-info/)
  await query.fill('')
  await expect(rows.locator('.sigil-layer-search-name')).toHaveText(['主要行動', '報名'])
  await query.press('ArrowDown')
  await expect(rows.first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(rows.nth(1)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(canvas(page).getByRole('link', { name: '報名', exact: true })).toHaveAttribute(
    'data-sigil-selected',
    '1',
  )
  await expect(
    page
      .getByRole('treeitem', { name: '報名', exact: true })
      .and(page.locator('[data-layer-id="sign-link"]')),
  ).toBeFocused()
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320 px 觸控', () => {
  test.use({ viewport: { width: 320, height: 720 }, hasTouch: true })

  test('收起圖層篩選後可單獨移除條件，保留搜尋詞與另一個篩選', async ({ page }, info) => {
    const errors = await openWorkshop(page, { lockHeading: true })
    await page.getByRole('button', { name: '圖層／設定', exact: true }).tap()
    const drawer = page.locator('[data-compact-panel="settings"]')
    const query = drawer.getByRole('searchbox', { name: '搜尋圖層' })
    const filters = drawer.getByRole('button', { name: /^篩選(?:\s|$)/ })
    const kind = drawer.getByRole('combobox', { name: '元件類型' })
    const state = drawer.getByRole('combobox', { name: '圖層狀態' })
    const clearKind = drawer.getByRole('button', { name: '移除元件類型篩選「連結」' })
    const clearState = drawer.getByRole('button', { name: '移除圖層狀態篩選「已鎖定」' })
    const clearQuery = drawer.getByRole('button', { name: '清除關鍵字', exact: true })
    const resetFilters = drawer.getByRole('button', { name: '清除篩選', exact: true })
    const matches = drawer.locator('[data-layer-result]')
    await query.fill('報名')
    await filters.tap()
    await kind.selectOption('link')
    await state.selectOption('locked')
    await expect(clearKind).toBeHidden()
    await filters.tap()
    await expect(kind).toBeHidden()
    await expect(state).toBeHidden()
    await expect(matches).toHaveCount(0)
    for (const chip of [clearKind, clearState]) {
      await expect(chip).toBeInViewport({ ratio: 1 })
      expect((await chip.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('compact-layer-filters-320.png') })

    await clearQuery.tap()
    await expect(query).toHaveValue('')
    await expect(query).toBeFocused()
    await expect(clearQuery).toBeHidden()
    await expect(filters).toHaveText('篩選 (2)')
    await expect(clearKind).toBeVisible()
    await expect(clearState).toBeVisible()
    await query.fill('報名')

    await clearState.press('Enter')
    await expect(clearKind).toBeFocused()
    await expect(clearState).toBeHidden()
    await expect(matches).toHaveAttribute('data-layer-result', 'sign-link')
    await expect(query).toHaveValue('報名')
    await filters.tap()
    await expect(kind).toHaveValue('link')
    await expect(state).toHaveValue('all')
    await state.selectOption('locked')
    await filters.tap()
    await clearKind.tap()
    await expect(clearState).toBeFocused()
    await expect(clearKind).toBeHidden()
    await expect(matches).toHaveAttribute('data-layer-result', 'sign-heading')
    await clearState.tap()
    await expect(filters).toBeFocused()
    await expect(filters).toHaveText('篩選')
    await expect(filters).toHaveAttribute('aria-expanded', 'false')
    await expect(query).toHaveValue('報名')
    await expect(matches).toHaveCount(3)
    await filters.tap()
    await kind.selectOption('link')
    await state.selectOption('locked')
    expect((await resetFilters.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await resetFilters.tap()
    await expect(kind).toHaveValue('all')
    await expect(state).toHaveValue('all')
    await expect(kind).toBeFocused()
    await expect(resetFilters).toBeHidden()
    await expect(query).toHaveValue('報名')
    await expect(matches).toHaveCount(3)
    await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
    expect(errors).toEqual([])
  })

  test('從同名結果開啟連結設定，返回圖層後保留類型、搜尋與焦點', async ({ page }, info) => {
    const errors = await openWorkshop(page)
    await page.getByRole('button', { name: '圖層／設定', exact: true }).tap()
    const drawer = page.locator('[data-compact-panel="settings"]')
    const query = drawer.getByRole('searchbox', { name: '搜尋圖層' })
    const kind = drawer.getByRole('combobox', { name: '元件類型' })
    const options = drawer.getByRole('button', { name: /^篩選(?:\s|$)/ })
    await query.fill('報名')
    await options.tap()
    await kind.selectOption('link')
    const link = drawer.locator('[data-layer-result="sign-link"]')
    await expect(link).toHaveAccessibleName(/連結/)
    await expect(link).toBeInViewport({ ratio: 1 })
    await expect
      .poll(() => kind.evaluate((el) => el.getBoundingClientRect().height))
      .toBeGreaterThanOrEqual(44)
    await expect(options).toHaveAccessibleDescription('連結')
    await options.tap()
    await expect(kind).toBeHidden()
    await link.tap()
    await expect(drawer.getByRole('textbox', { name: '連結網址', exact: true })).toHaveValue(
      '#event-info',
    )
    await drawer.getByRole('button', { name: '圖層', exact: true }).tap()
    await expect(link).toBeFocused()
    await expect(options).toHaveAttribute('aria-expanded', 'false')
    await expect(options).toHaveText('篩選 (1)')
    await options.tap()
    await expect(kind).toHaveValue('link')
    await expect(query).toHaveValue('報名')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    if (info.project.name === 'chromium')
      await info.attach('mobile-link-filter', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await drawer.getByRole('button', { name: '關閉面板', exact: true }).tap()
    await expect(canvas(page).getByRole('link', { name: '報名', exact: true })).toHaveAttribute(
      'data-sigil-selected',
      '1',
    )
    await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
    expect(errors).toEqual([])
  })
})

test.describe('手機橫向圖層抽屜', () => {
  test.use({ viewport: { width: 667, height: 375 }, hasTouch: true })

  test('可捲過搜尋控制，用手指從樹狀清單和搜尋結果開啟元件', async ({ page }) => {
    const errors = await openWorkshop(page)
    await page.getByRole('button', { name: '圖層／設定', exact: true }).tap()
    const drawer = page.locator('[data-compact-panel="settings"]')
    const tree = drawer.getByRole('tree', { name: '圖層', exact: true })
    for (const name of ['活動頁', '活動資訊']) {
      const branch = tree.getByRole('treeitem', { name, exact: true })
      if ((await branch.getAttribute('aria-expanded')) === 'false')
        await branch.getByRole('button', { name: '展開子圖層 · ' + name }).tap()
    }
    await tree.locator('[role=treeitem][data-layer-id="sign-link"]').tap()
    await expect(drawer.getByRole('textbox', { name: '連結網址', exact: true })).toHaveValue(
      '#event-info',
    )

    await drawer.getByRole('button', { name: '圖層', exact: true }).tap()
    await drawer.getByRole('searchbox', { name: '搜尋圖層' }).fill('報名')
    await drawer.getByRole('button', { name: '篩選', exact: true }).tap()
    await drawer.getByRole('combobox', { name: '元件類型' }).selectOption('link')
    await drawer.locator('[data-layer-result="sign-link"]').tap()
    await expect(drawer.getByRole('textbox', { name: '連結網址', exact: true })).toHaveValue(
      '#event-info',
    )
    await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
    expect(errors).toEqual([])
  })
})

test('英文暗色 SDK 可只找標題、重設空結果並選取畫布元件', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html')
  const panel = page.locator('.sigil-sdk-layers .sigil-layer-search')
  const query = panel.getByRole('searchbox', { name: 'Search layers' })
  const kind = panel.getByRole('combobox', { name: 'Component type' })
  const result = panel.locator('[data-layer-result]')
  await expect(page.locator('.sigil-sdk')).toHaveClass(/sigil-theme-dark/)
  await panel.getByRole('button', { name: 'Filters', exact: true }).press('Enter')
  await kind.selectOption('link')
  await expect(panel.getByRole('status')).toHaveText('No matching layers')
  await expect(result).toHaveCount(0)
  await kind.press('h')
  await expect(kind).toHaveValue('heading')
  await expect(result).toHaveAttribute('data-layer-result', 'heading')
  await expect(result).toHaveAccessibleName(/Workshop agenda/)
  await expect(result).toHaveAccessibleName(/H1/)
  await expect(result.locator('.sigil-layer-search-kind')).toContainText('H1')
  if (info.project.name === 'chromium')
    await info.attach('sdk-dark-heading-filter', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await query.press('Escape')
  await expect(kind).toHaveValue('all')
  await expect(query).toBeFocused()
  await expect(page.getByRole('tree')).toBeVisible()
  await kind.selectOption('heading')
  await query.press('Enter')
  await expect(canvas(page).getByRole('heading', { name: 'Workshop agenda' })).toHaveAttribute(
    'data-sigil-selected',
    '1',
  )
  expect(errors).toEqual([])
})

test('inspects and batch-renames a sibling group beyond the first page of search results', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const card = (id: string): ComponentNode => ({
    id,
    type: 'text',
    name: 'Reservation card',
    content: 'Reserve a seat',
  })
  const children: ComponentNode[] = [
    {
      id: 'hall',
      type: 'section',
      name: 'Main hall',
      children: [
        card('hall-1'),
        card('hall-2'),
        ...Array.from({ length: 32 }, (_, index) => card('hall-spare-' + index)),
        { id: 'staff', type: 'text', name: 'Staff only', locked: true },
        card('hall-3'),
        card('hall-4'),
      ],
    },
    { id: 'annex', type: 'section', name: 'Annex', children: [card('annex-1'), card('annex-2')] },
  ]
  await page.evaluate((children) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { children })
    engine.select(null)
  }, children)
  const panel = page.locator('.sigil-sdk-layers')
  const query = panel.getByRole('searchbox', { name: 'Search layers' })
  const picker = panel.getByRole('combobox', { name: 'Selection group' })
  const rows = panel.locator('[data-layer-result]')
  const only = panel.getByRole('button', { name: 'Only this group' })
  const more = panel.getByRole('button', { name: 'Show more results' })
  await query.fill('Reservation')
  await expect(rows).toHaveCount(30)
  await expect(more).toBeVisible()
  await panel.getByRole('button', { name: 'Sibling groups', exact: true }).press('Enter')
  await expect(picker.locator('option')).toHaveText([
    'Choose a sibling group',
    '(1/2) Main hall · 34',
    '(2/2) Main hall · 2',
    'Annex · 2',
  ])
  await expect(
    panel.getByRole('button', { name: 'Select matching siblings', exact: true }),
  ).toBeDisabled()
  await picker.selectOption('hall-3')
  const select = panel.getByRole('button', { name: 'Select matching siblings (2)' })
  const included = panel.locator('[data-layer-group-match]')
  await expect(included).toHaveCount(0)
  await only.press('Enter')
  await expect(only).toHaveAttribute('aria-pressed', 'true')
  await expect(panel.getByText('2 layers in this group, 38 matches in all.')).toBeVisible()
  await expect(rows).toHaveCount(2)
  await expect(more).toBeHidden()
  await expect(included).toHaveCount(2)
  await expect(included.first()).toHaveAttribute('data-layer-result', 'hall-3')
  await expect(included.first()).toHaveAccessibleDescription('Included in the current group')
  await expect(included.last()).toHaveAttribute('data-layer-result', 'hall-4')
  expect(
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getSelection(),
    ),
  ).toBeNull()
  if (info.project.name === 'chromium') {
    await included.first().scrollIntoViewIfNeeded()
    await info.attach('sibling-search-groups', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  }
  await select.press('Enter')
  const tree = panel.getByRole('tree', { name: 'Layers' })
  const row = (id: string) => tree.locator(`[role="treeitem"][data-layer-id="${id}"]`)
  await expect(row('hall-3')).toBeFocused()
  await expect(row('hall-3')).toHaveAttribute('aria-selected', 'true')
  await expect(row('hall-4')).toHaveAttribute('aria-selected', 'true')
  await expect(row('hall-1')).toHaveAttribute('aria-selected', 'false')
  await expect(canvas(page).locator('[data-sigil-id="annex-1"]')).not.toHaveAttribute(
    'data-sigil-batch-selected',
  )
  await panel.getByRole('button', { name: 'More layer actions' }).press('Enter')
  await page.getByRole('menuitem', { name: 'Rename layers', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Rename layers' })
  await dialog.getByRole('combobox', { name: 'Rename method' }).selectOption('replace')
  await dialog.getByRole('textbox', { name: 'Find text' }).fill('card')
  await dialog.getByRole('textbox', { name: 'Replace with' }).fill('panel')
  await dialog.getByRole('button', { name: 'Apply names' }).press('Enter')
  await expect(row('hall-3')).toHaveAccessibleName('Reservation panel')
  await expect(row('hall-4')).toHaveAccessibleName('Reservation panel')
  await expect(row('hall-1')).toHaveAccessibleName('Reservation card')
  await panel.getByRole('button', { name: 'Back to search results' }).press('Enter')
  await expect(query).toHaveValue('Reservation')
  await expect(picker).toHaveValue('hall-3')
  await expect(select).toBeFocused()
  await expect(only).toHaveAttribute('aria-pressed', 'true')
  await expect(rows.first()).toHaveAccessibleName(/Reservation panel/)

  await picker.selectOption('hall-1')
  await expect(rows).toHaveCount(30)
  await expect(panel.getByText('34 layers in this group, 38 matches in all.')).toBeVisible()
  await more.press('Enter')
  await expect(rows).toHaveCount(34)
  await expect(rows.nth(30)).toBeFocused()
  await picker.selectOption('annex-1')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toHaveAttribute('data-layer-result', 'annex-1')
  await expect(only).toHaveAttribute('aria-pressed', 'true')
  await only.press('Escape')
  await expect(only).toHaveAttribute('aria-pressed', 'false')
  await expect(query).toHaveValue('Reservation')
  await expect(rows).toHaveCount(30)
  await more.press('Enter')
  await expect(rows).toHaveCount(38)
  await only.press('Enter')
  await expect(rows).toHaveCount(2)
  await only.press('Enter')
  await expect(rows).toHaveCount(38)
})
