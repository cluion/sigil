import { expect, test, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

const frame = (page: Page) => page.locator('.sigil-canvas-iframe')
const trigger = (page: Page) => page.locator('.sigil-viewport-width-trigger')
const dialog = (page: Page) => page.getByRole('dialog', { name: /^(畫布寬度|Canvas width)$/ })
const widthField = (page: Page) =>
  dialog(page).getByRole('spinbutton', { name: /^(寬度（px）|Width \(px\))$/ })
const heightField = (page: Page) =>
  dialog(page).getByRole('spinbutton', { name: /^(高度（px）|Height \(px\))$/ })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function seed(page: Page) {
  return page.evaluate(() => {
    const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
    editor.engine.update(editor.engine.getTree().id, {
      children: [
        {
          id: 'viewport-hero',
          type: 'section',
          style: { 'min-height': '100vh', 'background-color': '#e0f2fe' },
          children: [{ id: 'hero-title', type: 'text', tagName: 'h1', content: 'Workshop agenda' }],
        },
        {
          id: 'details',
          type: 'section',
          style: { 'min-height': '120vh', 'background-color': '#f9fafb' },
          children: [{ id: 'next-title', type: 'text', tagName: 'h2', content: 'Session details' }],
        },
      ],
    })
    return editor.toHTML()
  })
}

async function expectViewport(page: Page, width: number, height: number) {
  await expect
    .poll(() =>
      frame(page).evaluate((iframe: HTMLIFrameElement) => {
        const doc = iframe.contentDocument!
        const win = doc.defaultView!
        const hero = doc.querySelector<HTMLElement>('[data-sigil-id="viewport-hero"]')!
        return [
          win.innerWidth,
          win.innerHeight,
          win.matchMedia('(orientation: landscape)').matches,
          Math.round(parseFloat(win.getComputedStyle(hero).minHeight)),
        ]
      }),
    )
    .toEqual([width, height, width > height, height])
}

test('Studio 以實際寬高預覽首屏與橫向版面，切回編輯恢復工作區高度', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1360, height: 860 })
  await page.goto('/')
  const exported = await seed(page)
  await button(page, '預覽').press('Enter')
  await trigger(page).press('Enter')
  await expect(widthField(page)).toBeFocused()
  await widthField(page).fill('390')
  await heightField(page).fill('7681')
  await heightField(page).press('Enter')
  await expect(heightField(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(heightField(page)).toBeFocused()
  await heightField(page).fill('844')
  await expect(dialog(page).getByRole('combobox', { name: '預覽倍率' })).toHaveValue('fit')
  await heightField(page).press('Enter')
  await expectViewport(page, 390, 844)
  await expect(trigger(page)).toHaveAccessibleName('畫布寬度 (390 × 844 px)')
  await expect(frame(page)).toBeInViewport({ ratio: 0.98 })
  await frame(page).evaluate((iframe: HTMLIFrameElement) => {
    const win = iframe.contentWindow!
    const heading = iframe.contentDocument!.querySelector('[data-sigil-id="next-title"]')!
    win.scrollTo(0, heading.getBoundingClientRect().top + win.scrollY - 24)
  })
  const details = frame(page).contentFrame().getByRole('heading', { name: 'Session details' })
  await expect(details).toBeInViewport()

  await trigger(page).press('Enter')
  const swap = dialog(page).getByRole('button', { name: '互換寬高', exact: true })
  await swap.press('Enter')
  await expect(widthField(page)).toHaveValue('844')
  await expect(heightField(page)).toHaveValue('390')
  await expectViewport(page, 390, 844)
  await heightField(page).press('Enter')
  await expectViewport(page, 844, 390)
  await expect(trigger(page)).toHaveAccessibleName('畫布寬度 (844 × 390 px)')
  await expect(details).toBeInViewport()

  await button(page, '編輯').press('Enter')
  await expect(trigger(page)).toHaveText('844 px')
  await expect
    .poll(() => frame(page).evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerHeight))
    .toBeGreaterThan(390)
  await trigger(page).press('Enter')
  await expect(heightField(page)).toBeHidden()
  await widthField(page).press('Escape')
  await button(page, '預覽').press('Enter')
  await expectViewport(page, 844, 390)
  expect(
    await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML()),
  ).toBe(exported)
  expect(errors).toEqual([])
})

test.describe('SDK 320 px 觸控', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

  test('窄版可配合工作區縮放固定高度，切回自動並沿用畫布寬度', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
    await seed(page)
    await button(page, 'Preview').tap()
    await trigger(page).tap()
    await widthField(page).fill('390')
    await heightField(page).fill('844')
    await button(page, 'Apply').tap()
    await expectViewport(page, 390, 844)
    await expect(frame(page)).toBeInViewport({ ratio: 0.98 })
    await expect(trigger(page)).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('preview-viewport-size-320.png') })

    await trigger(page).tap()
    await dialog(page).getByRole('combobox', { name: 'Preview zoom' }).selectOption('1')
    await button(page, 'Apply').tap()
    await expectViewport(page, 390, 844)
    const workspace = page.locator('.sigil-canvas-viewport')
    await workspace.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    await expect.poll(() => workspace.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
    await button(page, 'Fit to workspace').tap()
    await expect(frame(page)).toBeInViewport({ ratio: 0.98 })

    await trigger(page).tap()
    await heightField(page).fill('')
    await button(page, 'Apply').tap()
    await expect(trigger(page)).toHaveText('390 px')
    await expect
      .poll(() => frame(page).evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerHeight))
      .not.toBe(844)
    expect(
      await frame(page).evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth),
    ).toBe(390)
    expect(errors).toEqual([])
  })
})
