import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const button = (host: Locator, name: string) => host.getByRole('button', { name, exact: true })
const container = (host: Page | Locator, id: string) =>
  host.locator('iframe').contentFrame().locator(`[data-sigil-id="${id}"]`)
const ids = (parent: Locator) =>
  parent
    .locator(':scope > [data-sigil-id]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-sigil-id')))

async function openOrder(page: Page, node: ComponentNode, selection: string, command?: string) {
  await page.evaluate(
    async ({ node, selection, command }) => {
      const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
      editor.engine.update(editor.engine.getTree().id, {
        children: [
          node,
          {
            id: 'note',
            type: 'text',
            content: 'Outside the reorder scope',
            style: { 'padding-bottom': '900px' },
          },
        ],
      })
      editor.engine.select(selection)
      if (command) await editor.runCommand(command)
    },
    { node, selection, command },
  )
}

const cards: ComponentNode = {
  id: 'cards',
  type: 'section',
  style: { display: 'grid', 'grid-template-columns': 'repeat(2,minmax(0,1fr))', gap: '12px' },
  responsiveStyles: { mobile: { 'grid-template-columns': 'minmax(0,1fr)' } },
  children: ['Alpha', 'Beta', 'Gamma'].map((title, index) => ({
    id: title.toLowerCase(),
    type: 'heading',
    tagName: 'h2',
    content: title,
    style: { background: ['#dbeafe', '#fef3c7', '#dcfce7'][index]!, padding: '14px', margin: '0' },
  })),
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px SDK 觸控' : 'Studio 鍵盤', () => {
    test.use({
      viewport: { width: touch ? 320 : 1360, height: touch ? 680 : 860 },
      hasTouch: touch,
    })

    test('先比較響應式排列，返回後保留草稿並可套用及復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections' : '/')
      await openOrder(page, cards, 'cards', 'reorder-children')
      const order = page.getByRole('dialog', {
        name: touch ? 'Reorder children' : '排列子元件',
        exact: true,
      })
      const live = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="cards"]')
      const list = order.getByRole('listbox')
      const opener = button(order, touch ? 'Compare before and after' : '比較排列前後')
      await expect(opener).toBeHidden()
      if (touch) {
        await list.getByRole('option', { name: /Beta/ }).tap()
        await button(order, 'Move earlier').tap()
      } else {
        await expect(list).toBeFocused()
        await list.press('ArrowDown')
        await list.press('Alt+ArrowUp')
      }
      const active = await list.getAttribute('aria-activedescendant')
      const original = ['alpha', 'beta', 'gamma']
      const draft = ['beta', 'alpha', 'gamma']
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await activate(opener)
      const preview = page.getByRole('dialog', {
        name: touch ? 'Compare before and after' : '比較排列前後',
        exact: true,
      })
      const beforeRegion = preview.getByRole('region', {
        name: touch ? 'Current order' : '目前順序',
      })
      const before = container(beforeRegion, 'cards')
      const afterRegion = preview.getByRole('region', { name: touch ? 'Draft order' : '排列草稿' })
      const after = container(afterRegion, 'cards')
      await expect.poll(() => ids(before)).toEqual(original)
      await expect.poll(() => ids(after)).toEqual(draft)
      await expect(after.locator('[data-sigil-preview-focus="outlined"]')).toHaveAttribute(
        'data-sigil-id',
        'beta',
      )
      await expect.poll(() => ids(live)).toEqual(original)
      const columns = () =>
        after.evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(/\s+/).length)
      await activate(button(preview, touch ? 'Mobile' : '手機'))
      await expect.poll(columns).toBe(1)
      const sync = button(preview, touch ? 'Sync scrolling' : '同步捲動')
      await activate(sync)
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      if (touch) {
        expect(
          await preview.evaluate((node) => node.getBoundingClientRect().width),
        ).toBeLessThanOrEqual(320)
        if (info.project.name === 'chromium')
          await page.screenshot({
            path: info.outputPath('order-comparison-320.png'),
            animations: 'disabled',
          })
      } else {
        const scrollPosition = (el: Locator) =>
          el.evaluate((node) => node.ownerDocument.scrollingElement?.scrollTop ?? 0)
        const previous = await scrollPosition(after)
        await beforeRegion.getByLabel('捲動預覽內容').press('PageDown')
        await expect.poll(() => scrollPosition(after)).toBeGreaterThan(previous + 60)
      }
      await activate(button(preview, touch ? 'Desktop' : '桌面'))
      await expect.poll(columns).toBe(2)
      await expect.poll(() => ids(after)).toEqual(draft)
      if (touch) await button(preview, 'Back to reordering').tap()
      else await page.keyboard.press('Escape')
      await expect(opener).toBeFocused()
      expect(await list.getAttribute('aria-activedescendant')).toEqual(active)

      await activate(opener)
      await page.evaluate(() => {
        ;(window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('note', {
          content: 'Host update',
        })
      })
      await expect(preview).toBeHidden()
      await expect(opener).toBeFocused()
      await activate(button(order, touch ? 'Apply order' : '套用順序'))
      await expect(order).toBeHidden()
      await expect.poll(() => ids(live)).toEqual(draft)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect.poll(() => ids(live)).toEqual(original)
      await expect(
        page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="note"]'),
      ).toHaveText('Host update')
      expect(
        errors.filter((error) => !error.includes("'allow-scripts' permission is not set.")),
      ).toEqual([])
    })
  })
}

const sections: ComponentNode = {
  id: 'sections',
  type: 'section',
  children: ['alpha', 'beta'].flatMap((id) => [
    { id: `${id}-heading`, type: 'heading', tagName: 'h2', content: id },
    { id: `${id}-body`, type: 'text', content: `${id} section body` },
  ]),
}
const album: ComponentNode = {
  id: 'album',
  type: 'section',
  children: ['alpha', 'beta'].map((id) => ({
    id: `${id}-figure`,
    type: 'section',
    tagName: 'figure',
    children: [
      { id: `${id}-image`, type: 'image', attributes: { src: '/order-photo.webp', alt: id } },
      { id: `${id}-caption`, type: 'text', tagName: 'figcaption', content: `${id} photo caption` },
    ],
  })),
}

for (const scope of [
  {
    node: sections,
    selection: 'alpha-heading',
    command: 'reorder-sections',
    name: 'Reorder sibling sections',
    expected: ['beta-heading', 'beta-body', 'alpha-heading', 'alpha-body'],
  },
  {
    node: album,
    selection: 'alpha-image',
    name: 'Arrange album photos',
    expected: ['beta-figure', 'alpha-figure'],
  },
]) {
  test(`${scope.node.id} 的視覺預覽保留群組與其內容`, async ({ page }) => {
    await prepareDemo(page)
    await page.route('**/order-photo.webp', (route) =>
      route.fulfill({ path: 'examples/laravel/public/workshop-printmaking.webp' }),
    )
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.setViewportSize({ width: 1440, height: 900 })
    await openOrder(page, scope.node, scope.selection, scope.command)
    if (scope.node === album)
      await button(page.getByRole('toolbar', { name: 'Component actions' }), scope.name).click()
    const order = page.getByRole('dialog', { name: scope.name, exact: true })
    const list = order.getByRole('listbox')
    const live = page
      .frameLocator('.sigil-canvas-iframe')
      .locator(`[data-sigil-id="${scope.node.id}"]`)
    const original = scope.node.children?.map((child) => child.id)
    await expect(list).toBeFocused()
    await list.press('ArrowDown')
    await list.press('Alt+ArrowUp')
    await button(order, 'Compare before and after').press('Enter')
    const preview = page.getByRole('dialog', { name: 'Compare before and after', exact: true })
    const before = container(preview.getByRole('region', { name: 'Current order' }), scope.node.id)
    const after = container(preview.getByRole('region', { name: 'Draft order' }), scope.node.id)
    await expect.poll(() => ids(before)).toEqual(original)
    await expect.poll(() => ids(after)).toEqual(scope.expected)
    if (scope.node === album)
      await expect(after.locator('[data-sigil-id="beta-figure"] figcaption')).toHaveText(
        'beta photo caption',
      )
    await button(preview, 'Back to reordering').press('Enter')
    await button(order, 'Cancel').press('Enter')
    await expect(order).toBeHidden()
    await expect.poll(() => ids(live)).toEqual(original)
  })
}
