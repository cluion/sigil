import { expect, test, type Locator } from '@playwright/test'
import { createEngine, findNode, type SigilDoc } from '@cluion/sigil-core'
import { setImageLink } from '../../../packages/ui/src/image-link.js'
import { setMobileImageSource } from '../../../packages/ui/src/mobile-image-source.js'
import { seedEditorPage } from './support/editor-page.js'

const document: SigilDoc = {
  version: 1,
  meta: { title: '社區市集攤位', device: 'desktop' },
  root: {
    id: 'page',
    type: 'section',
    children: [
      { id: 'heading', type: 'text', tagName: 'h1', content: '社區市集攤位' },
      {
        id: 'stalls',
        type: 'section',
        style: {
          display: 'grid',
          'grid-template-columns': 'repeat(3, minmax(0, 1fr))',
          gap: '8px',
        },
        responsiveStyles: {
          tablet: { 'grid-template-columns': 'repeat(auto-fit, minmax(85px, 1fr))' },
          mobile: { 'grid-template-columns': 'minmax(0, 1fr) repeat(3, minmax(0, 1fr))' },
        },
        children: ['主攤位', '茶飲', '手作', '點心'].map((content, index) => ({
          id: `stall-${index}`,
          type: 'text',
          tagName: 'p',
          content,
          style: {
            padding: '8px',
            margin: '0',
            'background-color': index === 0 ? '#bfdbfe' : '#ecfeff',
            ...(index === 0 ? { 'grid-row': '1' } : {}),
          },
          ...(index === 0 ? { responsiveStyles: { mobile: { color: '#172033' } } } : {}),
        })),
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '觸控跨欄' : '鍵盤跨欄', () => {
    test.use({
      viewport: touch ? { width: 320, height: 740 } : { width: 1440, height: 860 },
      hasTouch: touch,
    })

    test('在畫布試排跨欄，復原及儲存只影響目前裝置的欄配置', async ({ page }, info) => {
      const key = touch ? 'grid-item-touch' : 'grid-item-desktop'
      await seedEditorPage(page, key, document)
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const first = frame.getByText('主攤位', { exact: true })
      const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
      const shortcut = toolbar.getByRole('button', { name: '調整跨欄', exact: true })
      const panel = page.getByRole('group', { name: '版面輔助線', exact: true })
      const adjust = panel.getByRole('button', { name: '調整跨欄', exact: true })
      const form = panel.getByRole('form', { name: '調整跨欄', exact: true })
      const span = form.getByRole('button', { name: '跨 2 欄', exact: true })
      const full = form.getByRole('button', { name: '橫跨整列', exact: true })
      const auto = form.getByRole('button', { name: '自動排列', exact: true })
      const apply = form.getByRole('button', { name: '套用跨欄', exact: true })
      const cancel = form.getByRole('button', { name: '取消', exact: true })
      const inherit = form.getByRole('button', { name: '預覽沿用上層', exact: true })
      async function tool(name: string) {
        if (!(await button(name).isVisible())) await activate(button('更多工具'))
        await activate(button(name))
        const more = button('更多工具')
        if (touch && (await more.getAttribute('aria-expanded')) === 'true') await activate(more)
      }
      async function arrangement() {
        return first.evaluate((element) => {
          const card = element.getBoundingClientRect()
          const next = element.nextElementSibling!.getBoundingClientRect()
          const last = element.parentElement!.lastElementChild!.getBoundingClientRect()
          const grid = element.parentElement!
          const { paddingLeft, paddingRight } = getComputedStyle(grid)
          const contentWidth = grid.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)
          return {
            ratio: card.width / contentWidth,
            nextOnSameRow: next.top === card.top,
            lastOnSameRow: last.top === card.top,
          }
        })
      }
      async function selectFirst() {
        await first.scrollIntoViewIfNeeded()
        const bounds = (await first.boundingBox())!
        if (touch)
          await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
        else await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
        await expect(first).toHaveAttribute('data-sigil-selected', '1')
      }
      async function save() {
        const response = page.waitForResponse(
          (res) => res.request().method() === 'PUT' && res.url().endsWith('/sigil/pages/' + key),
        )
        await tool('存檔')
        expect((await response).status()).toBe(200)
        return (await (await page.request.get('/sigil/pages/' + key)).json()).doc as SigilDoc
      }

      await tool('手機')
      await selectFirst()
      await expect(shortcut).toBeInViewport({ ratio: 1 })
      await expect(panel).toBeHidden()
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'span-shortcut-touch' : 'span-shortcut-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await activate(shortcut)
      await expect(auto).toBeFocused()
      await expect(inherit).toHaveCount(0)
      await expect(auto).toHaveAttribute('aria-pressed', 'true')
      const original = await arrangement()
      expect(original.lastOnSameRow).toBe(true)
      await activate(span)
      await expect(span).toHaveAttribute('aria-pressed', 'true')
      await expect.poll(async () => (await arrangement()).ratio).toBeGreaterThan(original.ratio * 2)
      await expect.poll(async () => (await arrangement()).lastOnSameRow).toBe(false)
      await expect(first).toHaveCSS('grid-row-start', '1')
      await expect(button('存檔')).toBeDisabled()
      if (touch) {
        const allVisible = await form.getByRole('button').evaluateAll((elements) =>
          elements.every((element) => {
            const { left, right, height, width } = element.getBoundingClientRect()
            return left >= 0 && right <= innerWidth && Math.min(height, width) >= 44
          }),
        )
        expect(allVisible).toBe(true)
      }
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'span-preview-touch' : 'span-preview-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      if (touch) await activate(cancel)
      else await span.press('Escape')
      await expect(panel).toBeHidden()
      await expect(shortcut).toBeFocused()
      await expect.poll(arrangement).toEqual(original)

      await activate(shortcut)
      await activate(panel.getByRole('button', { name: '關閉版面輔助線', exact: true }))
      await expect(panel).toBeHidden()
      await expect(shortcut).toBeFocused()

      await tool('搜尋指令')
      const palette = page.getByRole('dialog', { name: '指令面板' })
      const query = palette.getByRole('combobox')
      await query.fill('版面輔助線')
      const suggestion = palette.getByRole('option', { name: '版面輔助線', exact: true })
      if (touch) await suggestion.tap()
      else await query.press('Enter')
      await expect(adjust).toBeInViewport()
      await activate(adjust)
      await activate(full)
      await expect.poll(async () => (await arrangement()).ratio).toBeCloseTo(1)
      await expect.poll(async () => (await arrangement()).nextOnSameRow).toBe(false)
      await tool('平板')
      await expect(form).toBeHidden()
      await activate(adjust)
      await expect(span).toHaveCount(0)
      await expect(full).toBeEnabled()
      await tool('手機')
      await expect(form).toBeHidden()
      await expect.poll(arrangement).toEqual(original)

      await activate(shortcut)
      await activate(span)
      await activate(apply)
      await expect(adjust).toBeVisible()
      await expect(shortcut).toBeFocused()
      await expect(first).toHaveCSS('grid-column-start', 'span 2')
      await tool('復原')
      await expect.poll(arrangement).toEqual(original)
      await expect(button('存檔')).toBeDisabled()
      await tool('重做')
      await expect(first).toHaveCSS('grid-column-start', 'span 2')
      await tool('桌面')
      await expect(first).toHaveCSS('grid-column-start', 'auto')
      await tool('手機')
      const stored = await save()
      const card = stored.root.children![1]!.children![0]!
      expect(card.responsiveStyles).toEqual({
        mobile: { color: '#172033', 'grid-column': 'span 2' },
      })
      expect(card.style?.['grid-row']).toBe('1')
      await page.reload()
      await tool('平板')
      await selectFirst()
      await activate(shortcut)
      await activate(full)
      await activate(apply)
      await tool('手機')
      await expect(first).toHaveCSS('grid-column-start', 'span 2')
      await save()

      await activate(shortcut)
      await activate(inherit)
      await expect(inherit).toHaveAttribute('aria-pressed', 'true')
      await expect(form.getByRole('note')).toBeVisible()
      await expect.poll(async () => (await arrangement()).ratio).toBeCloseTo(1)
      await expect(button('存檔')).toBeDisabled()
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'span-inherit-touch' : 'span-inherit-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await activate(span)
      await expect(first).toHaveCSS('grid-column-start', 'span 2')
      await expect(apply).toBeDisabled()
      await activate(inherit)
      if (touch) await activate(cancel)
      else await inherit.press('Escape')
      await expect(first).toHaveCSS('grid-column-start', 'span 2')
      await expect(button('存檔')).toBeDisabled()

      await activate(shortcut)
      await activate(inherit)
      await activate(apply)
      await expect(first).toHaveCSS('grid-column-end', '-1')
      await tool('復原')
      await expect(first).toHaveCSS('grid-column-start', 'span 2')
      await expect(button('存檔')).toBeDisabled()
      await tool('重做')
      await expect(first).toHaveCSS('grid-column-end', '-1')
      const inherited = await save()
      expect(inherited.root.children![1]!.children![0]!.responsiveStyles).toEqual({
        tablet: { 'grid-column': '1 / -1' },
        mobile: { color: '#172033' },
      })
      await page.reload()
      await tool('手機')
      await expect(first).toHaveCSS('grid-column-end', '-1')
      await expect(first).toHaveCSS('grid-row-start', '1')
    })

    test('直接選取手機圖與連結圖片跨欄，保留圖片來源與連結', async ({ page }, info) => {
      const key = touch ? 'grid-pictures-touch' : 'grid-pictures-desktop'
      const imageUrl = '/workshop-printmaking.webp'
      const mobileUrl = imageUrl + '?source=mobile'
      const fixture = createEngine({
        doc: {
          version: 1,
          meta: { title: '版畫作品展' },
          root: {
            id: 'page',
            type: 'section',
            children: [
              {
                id: 'heading',
                type: 'text',
                tagName: 'h1',
                content: '版畫作品展',
                attributes: { id: 'overview' },
              },
              {
                id: 'gallery',
                type: 'section',
                style: {
                  display: 'grid',
                  'grid-template-columns': 'repeat(3, minmax(0, 1fr))',
                  gap: '8px',
                },
                children: [
                  ['mobile-photo', '版畫原稿'],
                  ['linked-photo', '完成作品'],
                  ['combined-photo', '製作過程'],
                ].map(([id, alt]) => ({
                  id: id!,
                  type: 'image',
                  attributes: { src: imageUrl, alt: alt! },
                  style: { width: '100%', 'aspect-ratio': '4 / 3', 'object-fit': 'cover' },
                })),
              },
            ],
          },
        },
      })
      expect(setMobileImageSource(fixture, 'mobile-photo', mobileUrl)).toBe(true)
      expect(setMobileImageSource(fixture, 'combined-photo', mobileUrl)).toBe(true)
      expect(setImageLink(fixture, 'linked-photo', '#overview')).toBe(true)
      expect(setImageLink(fixture, 'combined-photo', '#overview')).toBe(true)
      const seeded = fixture.toJSON()
      const [picture, link, combined] = findNode(seeded.root, 'gallery')!.children!
      expect([picture?.tagName, link?.tagName, combined?.children?.[0]?.tagName]).toEqual([
        'picture',
        'a',
        'picture',
      ])
      await seedEditorPage(page, key, seeded)
      const mobileSource = new URL(mobileUrl, page.url()).href

      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
      const open = toolbar.getByRole('button', { name: '調整跨欄', exact: true })
      const form = page.getByRole('form', { name: '調整跨欄', exact: true })
      const full = form.getByRole('button', { name: '橫跨整列', exact: true })
      const apply = form.getByRole('button', { name: '套用跨欄', exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const member = (id: string) => frame.locator('[data-sigil-id="' + id + '"]')
      const mobileImage = member('mobile-photo')
      const linkedImage = member('linked-photo')
      const combinedImage = member('combined-photo')
      const linkOwner = member(link!.id)
      const combinedOwner = member(combined!.id)
      async function tool(name: string) {
        const more = button('更多工具')
        if (!(await button(name).isVisible())) await use(more)
        await use(button(name))
        if (touch && (await more.getAttribute('aria-expanded')) === 'true') await use(more)
      }
      async function select(photo: Locator) {
        await photo.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        const { x, y, width, height } = (await photo.boundingBox())!
        if (touch) await page.touchscreen.tap(x + width / 2, y + height / 2)
        else await page.mouse.click(x + width / 2, y + height / 2)
        await expect(photo).toHaveAttribute('data-sigil-selected', '1')
        await expect(open).toBeInViewport()
        await use(open)
        await expect(member('gallery')).toHaveAttribute('data-sigil-layout-guides', '')
      }

      await tool('手機')
      await select(linkedImage)
      await use(full)
      await expect(linkOwner).toHaveCSS('grid-column-end', '-1')
      await expect(linkedImage).toHaveCSS('grid-column-end', 'auto')
      await use(form.getByRole('button', { name: '取消', exact: true }))
      await expect(linkOwner).toHaveCSS('grid-column-end', 'auto')
      await expect(button('存檔')).toBeDisabled()

      await select(mobileImage)
      await use(form.getByRole('button', { name: '跨 2 欄', exact: true }))
      await expect(mobileImage).toHaveCSS('grid-column-start', 'span 2')
      await expect(member(picture!.id)).toHaveCSS('display', 'contents')
      await use(apply)
      await expect(mobileImage).toHaveCSS('grid-column-start', 'span 2')
      await select(combinedImage)
      await use(full)
      await expect(combinedOwner).toHaveCSS('grid-column-end', '-1')
      await expect(combinedImage).toHaveCSS('grid-column-end', 'auto')
      await expect(combinedImage).toHaveJSProperty('currentSrc', mobileSource)
      if (touch) {
        const badge = toolbar.locator('[data-sigil-type-badge]')
        await expect(badge).toHaveText('製作過程')
        const labels = [
          badge,
          toolbar.getByRole('button', { name: '更換手機圖片', exact: true }).locator('span'),
          toolbar.getByRole('button', { name: '圖片連結', exact: true }).locator('span'),
        ]
        for (const label of labels) {
          await expect(label).toBeVisible()
          expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
        }
        const targets = await toolbar
          .getByRole('button')
          .evaluateAll((buttons) =>
            buttons.map((button) => button.getBoundingClientRect().toJSON()),
          )
        expect(new Set(targets.map(({ top }) => Math.round(top))).size).toBeLessThanOrEqual(2)
        for (const { left, right, width, height } of targets) {
          expect(left).toBeGreaterThanOrEqual(0)
          expect(right).toBeLessThanOrEqual(320)
          expect(Math.min(width, height)).toBeGreaterThanOrEqual(44)
        }
      }
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'grid-picture-touch' : 'grid-picture-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(apply)
      await expect(open).toBeFocused()
      await tool('復原')
      await expect(combinedOwner).toHaveCSS('grid-column-end', 'auto')
      await expect(mobileImage).toHaveCSS('grid-column-start', 'span 2')
      await tool('重做')
      await expect(combinedOwner).toHaveCSS('grid-column-end', '-1')

      const response = page.waitForResponse(
        (res) => res.request().method() === 'PUT' && res.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await response).status()).toBe(200)
      const stored = (await (await page.request.get('/sigil/pages/' + key)).json()).doc as SigilDoc
      const expected = structuredClone(seeded.root)
      findNode(expected, 'mobile-photo')!.responsiveStyles = { mobile: { 'grid-column': 'span 2' } }
      findNode(expected, combined!.id)!.responsiveStyles = { mobile: { 'grid-column': '1 / -1' } }
      expect(stored.root).toEqual(expected)
      await page.reload()
      await tool('手機')
      await expect(combinedOwner).toHaveCSS('grid-column-end', '-1')
      await expect(combinedOwner).toHaveAttribute('href', '#overview')
      await expect(combinedImage).toHaveJSProperty('currentSrc', mobileSource)
    })
  })
}
