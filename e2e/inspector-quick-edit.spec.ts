import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

const button = (host: Locator | Page, name: string) =>
  host.getByRole('button', { name, exact: true })
const group = (page: Page, name: string) => page.getByRole('group', { name, exact: true })
const quick = (page: Page) => page.locator('.sigil-quick-styles')
const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const read = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree())

async function capture(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
}

async function openStudio(page: Page, touch = false) {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  if (touch) await button(page, '圖層／設定').tap()
  const row = page.getByRole('treeitem', { name: '活動資訊', exact: true })
  const style = page.locator('.sigil-inspector').getByRole('tab', { name: '樣式', exact: true })
  if (touch) {
    await row.tap()
    await style.tap()
  } else {
    await row.press('Enter')
    await style.press('Enter')
  }
  const panel = quick(page)
  const card = canvas(page).locator('#event-info')
  await expect(button(panel, '在畫布調整圓角')).toHaveAccessibleDescription('12px')
  return { panel, card, errors }
}

test('Studio reads live appearance, switches tools and returns to the originating control', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const { card, errors, panel } = await openStudio(page)
  const corners = button(panel, '在畫布調整圓角')
  await expect(button(panel, '在畫布調整底色')).toHaveAccessibleDescription('#EEF2F8')
  await expect(button(panel, '在畫布調整不透明度')).toHaveAccessibleDescription('100%')
  await expect(button(panel, '快調外觀')).toHaveAttribute('aria-pressed', 'true')
  const measure = panel.locator('summary small')
  const size = () => card.evaluate((el) => [el.clientWidth, el.clientHeight].join(' × '))
  await expect(measure).toHaveText(await size())
  await capture(page, info, 'studio-appearance')
  await button(panel, '快調外觀').press('ArrowRight')
  await expect(button(panel, '快調版面')).toBeFocused()
  await expect(button(panel, '在畫布調整內距')).toHaveAccessibleDescription('24px')
  await button(panel, '快調版面').press('Home')
  await button(panel, '在畫布調整底色').press('ArrowDown')
  await expect(corners).toBeFocused()
  await corners.press('Enter')
  const form = group(page, '調整圓角')
  const value = form.getByRole('textbox', { name: '圓角', exact: true })
  await expect(value).toBeFocused()
  await value.fill('26px')
  await expect(card).toHaveCSS('border-radius', '26px')
  await expect(corners).toHaveAccessibleDescription('26px')
  await button(form, '查看原圓角').click()
  await expect(corners).toHaveAccessibleDescription('12px')
  await button(form, '返回預覽').click()
  await expect(corners).toHaveAccessibleDescription('26px')
  await expect(button(panel, '在畫布調整底色')).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  await button(form, '透明度').click()
  await button(form, '套用並切換').click()
  await button(group(page, '調整不透明度'), '取消').click()
  await expect(corners).toBeFocused()
  await expect(corners).toHaveAccessibleDescription('26px')
  await expect(card).toHaveCSS('border-radius', '26px')
  await button(page, '復原').click()
  await expect(corners).toHaveAccessibleDescription('12px')
  await expect(button(page, '復原')).toBeDisabled()
  await page.getByRole('treeitem', { name: '活動圖片', exact: true }).press('Enter')
  await expect(button(panel, '在畫布調整漸層')).toBeHidden()
  await expect(button(panel, '快調文字')).toBeHidden()
  await panel.locator('summary').press('Enter')
  await expect(corners).toBeHidden()
  await page.getByRole('treeitem', { name: '活動資訊', exact: true }).press('Enter')
  await expect(panel.locator('summary')).toBeVisible()
  await expect(corners).toBeHidden()
  await panel.locator('summary').press('Enter')
  await expect(corners).toBeVisible()
  expect(errors).toEqual([])
})

test('Embedded quick styles follow computed CSS, inherited values, locks and selection changes', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1340, height: 850 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
  const card = canvas(page).locator('[data-sigil-id="heading"]')
  await expect(card).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('heading', {
      style: { color: '#183d78', 'font-size': '32px', 'line-height': '1.25' },
      responsiveStyles: { mobile: { 'font-size': '21px' } },
    })
    engine.select('heading')
  })
  const panel = quick(page)
  await panel.locator('summary').click()
  const font = button(panel, 'Edit Font size on canvas')
  await expect(button(panel, 'Quick Text')).toHaveAttribute('aria-pressed', 'true')
  await expect(font).toHaveAccessibleDescription('32px')
  await expect(button(panel, 'Edit Line height on canvas')).toHaveAccessibleDescription('40px')
  await expect(button(panel, 'Edit Margin on canvas')).toBeHidden()
  await expect(button(panel, 'Edit Fill on canvas')).toBeHidden()
  await expect(panel.locator('[data-quick-style]:visible')).toHaveCount(7)
  await expect(button(panel, 'Edit Letter spacing on canvas')).toBeVisible()
  await expect(button(panel, 'Edit Wrapping on canvas')).toBeVisible()
  await expect(button(panel, 'Edit Typography on canvas')).toBeVisible()
  await expect(button(panel, 'Edit Text color on canvas')).toHaveAccessibleDescription('#183D78')
  await button(page, 'Mobile').click()
  await expect(font).toHaveAccessibleDescription('21px')
  await capture(page, info, 'sdk-type')
  const before = await read(page)
  await font.click()
  const form = group(page, 'Adjust font size')
  await button(form, '24px').click()
  await expect(card).toHaveCSS('font-size', '24px')
  expect(await read(page)).toEqual(before)
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('session-0'),
  )
  await expect(form).toBeHidden()
  await expect(card).toHaveCSS('font-size', '21px')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.select('heading')
    engine.update('heading', { locked: true })
  })
  await expect(panel).toBeHidden()
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('heading', {
      locked: false,
    }),
  )
  await expect(font).toHaveAccessibleDescription('21px')
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('heading', {
      style: { color: '#ac4536' },
    }),
  )
  await expect(button(panel, 'Edit Text color on canvas')).toHaveAccessibleDescription('#AC4536')
  expect(errors).toEqual([])
})

test('each quick style opens the matching canvas editor and can be cancelled without edits', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1340, height: 850 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await expect(canvas(page).locator('[data-sigil-id="heading"]')).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'card',
          type: 'section',
          name: 'Workshop',
          style: {
            padding: '12px 24px',
            margin: '16px',
            border: '2px solid #16304f',
            'background-image': 'linear-gradient(45deg, #dbedff, white)',
            'box-shadow': '0 2px 4px rgba(10, 30, 80, .3), inset 0 0 0 1px red',
          },
          children: [{ id: 'card-title', type: 'text', tagName: 'h2', content: 'Open studio' }],
        },
      ],
    })
    engine.select('card')
  })
  const before = await read(page)
  const panel = quick(page)
  await panel.locator('summary').click()
  const edit = (field: string) => button(panel, 'Edit ' + field + ' on canvas')
  await expect(edit('Shadow')).toHaveAccessibleDescription('2 layers')
  await expect(edit('Gradient')).toHaveAccessibleDescription('Applied')
  await expect(edit('Border')).toHaveAccessibleDescription('2px solid')
  async function exercise(category: string, targets: Record<string, string>) {
    await button(panel, 'Quick ' + category).click()
    await expect(panel.locator('[data-quick-style]:visible')).toHaveCount(
      Object.keys(targets).length,
    )
    for (const [field, title] of Object.entries(targets)) {
      const trigger = edit(field)
      await trigger.click()
      const form = group(page, 'Adjust ' + title)
      await expect(form).toBeVisible()
      await button(form, 'Cancel').click()
      await expect(form).toBeHidden()
      await expect(trigger).toBeFocused()
    }
  }
  await exercise('Appearance', {
    Fill: 'background color',
    Opacity: 'opacity',
    Corners: 'corner radius',
    Border: 'border',
    Shadow: 'shadow',
    Gradient: 'gradient',
  })
  await exercise('Layout', {
    Padding: 'padding',
    Margin: 'margin',
    'Max width': 'section maximum width',
    'Min height': 'section minimum height',
    Position: 'positioning',
    Overflow: 'overflow',
  })
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('card-title'),
  )
  await exercise('Text', {
    'Text color': 'text color',
    'Font size': 'font size',
    'Line height': 'text spacing',
    'Letter spacing': 'text spacing',
    Alignment: 'text alignment',
    Wrapping: 'text wrapping',
    Typography: 'typography',
  })
  expect(await read(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('wrapping opens the active CSS choice and previews long-word wrapping without changing the document', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1360, height: 860 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('heading', { style: { 'white-space': 'nowrap', 'overflow-wrap': 'anywhere' } })
    engine.select('heading')
  })
  const before = await read(page)
  const panel = quick(page)
  await panel.locator('summary').click()
  const wrap = button(panel, 'Edit Wrapping on canvas')
  await expect(wrap).toHaveAccessibleDescription('No wrap')
  await wrap.press('ArrowDown')
  await expect(button(panel, 'Edit Typography on canvas')).toBeFocused()
  await wrap.click()
  const form = group(page, 'Adjust text wrapping')
  const scope = form.getByRole('combobox', { name: 'Wrapping property' })
  await expect(scope).toHaveValue('white-space')
  await button(form, 'Wrap normally').click()
  await expect(wrap).toHaveAccessibleDescription('Break words')
  expect(await read(page)).toEqual(before)
  await button(form, 'Apply text wrapping').click()
  await expect(wrap).toBeFocused()
  await wrap.click()
  await expect(scope).toHaveValue('overflow-wrap')
  await button(form, 'Normal word breaks').click()
  await expect(wrap).toHaveAccessibleDescription('Auto')
  await button(form, 'Cancel').click()
  await expect(wrap).toHaveAccessibleDescription('Break words')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(wrap).toHaveAccessibleDescription('No wrap')
  expect(await read(page)).toEqual(before)
  expect(errors).toEqual([])
})

test.describe('320 px quick styles', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

  test('Studio restores the compact drawer on cancel and apply and updates device spacing', async ({
    page,
  }, info) => {
    const { panel, card, errors } = await openStudio(page, true)
    const drawer = page.locator('[data-compact-panel="settings"]')
    const padding = button(panel, '在畫布調整內距')
    await button(panel, '快調版面').tap()
    await expect(padding).toHaveAccessibleDescription('24px')
    await capture(page, info, 'studio-compact-layout')
    const form = group(page, '調整內距')
    const size = panel.locator('summary small')
    const before = await size.innerText()
    for (const apply of [false, true]) {
      await padding.tap()
      await expect(drawer).toBeHidden()
      await expect(form).toBeVisible()
      await form.getByRole('combobox', { name: '方向' }).selectOption('vertical')
      await form.getByRole('spinbutton').fill('40')
      await expect(card).toHaveCSS('padding', '40px 24px')
      await button(form, apply ? '套用內距' : '取消').tap()
      await expect(drawer).toBeVisible()
      await expect(padding).toBeFocused()
      await expect(padding).toBeInViewport({ ratio: 1 })
      await expect(button(panel, '快調版面')).toHaveAttribute('aria-pressed', 'true')
      await expect(padding).toHaveAccessibleDescription(apply ? '40px 24px' : '24px')
      if (!apply) await expect(size).toHaveText(before)
    }
    await expect(size).not.toHaveText(before)
    await expect(card).toHaveCSS('padding', '40px 24px')
    expect(errors).toEqual([])
  })

  test('SDK returns to properties with the right type size and original CSS on undo', async ({
    page,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
    const heading = canvas(page).locator('[data-sigil-id="heading"]')
    await expect(heading).toBeVisible()
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('heading'),
    )
    const settings = page.locator('.sigil-sdk-settings')
    await button(settings, 'Open component properties').tap()
    const panel = quick(page)
    await panel.locator('summary').tap()
    const font = button(panel, 'Edit Font size on canvas')
    const old = await heading.evaluate((el) => getComputedStyle(el).fontSize)
    const before = await read(page)
    await expect(font).toHaveAccessibleDescription(old)
    await font.scrollIntoViewIfNeeded()
    for (const control of await panel.locator('button:visible').all()) {
      const rect = (await control.boundingBox())!
      expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44)
      expect(rect.x + rect.width).toBeLessThanOrEqual(320)
    }
    await capture(page, info, 'sdk-compact-type')
    await font.tap()
    await expect(settings).toBeHidden()
    const form = group(page, 'Adjust font size')
    await form.getByRole('textbox', { name: 'Font size', exact: true }).fill('27px')
    await expect(heading).toHaveCSS('font-size', '27px')
    expect(await read(page)).toEqual(before)
    await button(form, 'Apply font size').tap()
    await expect(settings).toBeVisible()
    await expect(font).toBeFocused()
    await expect(font).toBeInViewport({ ratio: 1 })
    await expect(font).toHaveAccessibleDescription('27px')
    await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
    await expect(font).toHaveAccessibleDescription(old)
    expect(await read(page)).toEqual(before)
    expect(errors).toEqual([])
  })
})
