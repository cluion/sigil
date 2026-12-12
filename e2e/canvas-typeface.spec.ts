import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

test.use({ viewport: { width: 1440, height: 900 } })
const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })
const group = (page: Page, name: string) => page.getByRole('group', { name, exact: true })
const item = (page: Page, id: string) =>
  page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="' + id + '"]')
const quick = (page: Page) => page.locator('.sigil-quick-styles')
const read = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
const undo = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'))
const computed = (target: Locator) =>
  target.evaluate((el) => {
    const s = getComputedStyle(el)
    return {
      size: s.fontSize,
      family: s.fontFamily,
      weight: s.fontWeight,
      height: s.lineHeight,
      spacing: s.letterSpacing,
    }
  })
async function capture(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
}

async function studio(page: Page, touch = false) {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  if (touch) await button(page, '圖層／設定').tap()
  const row = page.getByRole('treeitem', { name: '活動標題', exact: true })
  if (touch) await row.tap()
  else await row.press('Enter')
  const title = item(page, 'activity-title')
  const launch = button(quick(page), '在畫布調整字型與排版')
  await expect(launch).toBeVisible()
  const editor = group(page, '文字試排')
  return { editor, launch, title, errors }
}
test('內容面板可預覽組合、比較原稿，再把五個樣式一起套用及復原', async ({ page }, info) => {
  const { launch, title, editor, errors } = await studio(page)
  const initial = await title.getAttribute('style')
  const before = await computed(title)
  await expect(quick(page).locator('summary')).toContainText('桌面')
  await capture(page, info, 'text-appearance')
  await launch.press('Enter')
  const display = button(editor, '展示標題')
  await expect(display).toBeFocused()
  const apply = button(editor, '套用排版')
  await expect(apply).toBeDisabled()
  await page.keyboard.press('End')
  await expect(button(editor, '註解')).toBeFocused()
  await page.keyboard.press('Home')
  await expect(display).toBeFocused()
  await expect(apply).toBeDisabled()
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight')
  await expect(button(editor, '襯線')).toBeFocused()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('End')
  await expect(button(editor, '800')).toBeFocused()
  await expect(title).toHaveCSS('font-weight', '700')
  await page.keyboard.press('Enter')
  await expect(title).toHaveCSS('font-weight', '800')
  await expect(launch).toHaveAccessibleDescription('Georgia · 800')
  await expect(launch).toBeDisabled()
  await expect(editor.locator('.sigil-appearance-detail')).toContainText('→')
  const preview = await computed(title)
  expect(preview.family).toContain('Georgia')
  expect(preview.size).not.toBe(before.size)
  await capture(page, info, 'typography-preview')
  await button(editor, '查看原排版').press('Enter')
  expect(await computed(title)).toEqual(before)
  await expect(display).toBeDisabled()
  await expect(apply).toBeDisabled()
  await expect(button(page, '復原')).toBeDisabled()
  expect(await title.getAttribute('style')).toEqual(initial)
  await button(editor, '返回試排').press('Enter')
  expect(await computed(title)).toEqual(preview)
  await apply.press('Enter')
  await expect(editor).toHaveCount(0)
  await expect(launch).toBeFocused()
  expect(await computed(title)).toEqual(preview)
  await expect(title).toHaveText('秋日設計工作坊')
  const style = await title.evaluate((el: HTMLElement) =>
    Array.from(el.style).map((key) => [key, el.style.getPropertyValue(key)]),
  )
  expect(Object.fromEntries(style)).toMatchObject({
    'font-weight': '800',
    'font-family': expect.stringContaining('Georgia'),
    'font-size': expect.stringContaining('5vw'),
    'line-height': '1.1',
    'letter-spacing': '-0.035em',
    'overflow-wrap': 'anywhere',
  })
  await button(page, '匯出').click()
  const exported = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
  await expect(exported.locator('textarea')).toHaveValue(/font-family:\s*Georgia/)
  await expect(exported.locator('textarea')).toHaveValue(/font-weight:\s*800/)
  await page.keyboard.press('Escape')
  await button(page, '復原').click()
  expect(await title.getAttribute('style')).toEqual(initial)
  expect(await computed(title)).toEqual(before)
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

async function sdk(page: Page, options = '') {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark' + options)
  const title = item(page, 'heading')
  await expect(title).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('heading', {
      style: {
        color: '#183d78',
        'font-size': '29px',
        'font-family': 'system-ui',
        'font-weight': '500',
      },
      responsiveStyles: { mobile: { 'font-size': '18px', 'font-weight': '700', color: '#123456' } },
    })
    engine.select('heading')
  })
  await quick(page).locator('summary').click()
  const launch = button(quick(page), 'Edit Typography on canvas')
  await expect(launch).toBeVisible()
  return { errors, title, launch, editor: group(page, 'Adjust typography') }
}

test('SDK keeps other device styles and previews inherited values without clearing color', async ({
  page,
}, info) => {
  const { title, editor, launch, errors } = await sdk(page)
  await button(page, 'Mobile').click()
  await expect(title).toHaveCSS('font-size', '18px')
  const original = await read(page)
  await launch.click()
  await button(editor, 'Caption').click()
  await expect(button(editor, '400')).toHaveAttribute('aria-current', 'true')
  await button(editor, 'Monospace').click()
  const preview = await computed(title)
  expect(preview.family).toContain('monospace')
  expect(await read(page)).toEqual(original)
  await capture(page, info, 'sdk-mobile-draft')
  await button(editor, 'Apply typography').click()
  await expect(launch).toBeFocused()
  expect(await computed(title)).toEqual(preview)
  await button(page, 'Desktop').click()
  await expect(title).toHaveCSS('font-size', '29px')
  await expect(title).toHaveCSS('font-weight', '500')
  await button(page, 'Mobile').click()
  await launch.click()
  await button(editor, 'Preview inherited typography').click()
  await expect(title).toHaveCSS('font-size', '24px')
  await expect(title).toHaveCSS('color', 'rgb(18, 52, 86)')
  await button(editor, 'Back to typography').click()
  expect(await computed(title)).toEqual(preview)
  await button(editor, 'Preview inherited typography').click()
  await button(editor, 'Apply typography').click()
  await expect(title).toHaveCSS('font-size', '24px')
  await expect(title).toHaveCSS('color', 'rgb(18, 52, 86)')
  await undo(page)
  expect(await computed(title)).toEqual(preview)
  await undo(page)
  expect(await read(page)).toEqual(original)
  expect(errors).toEqual([])
})

test('the applied preview preserves italics from a font shorthand and undo restores it', async ({
  page,
}) => {
  const { title, editor, launch, errors } = await sdk(page)
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('heading', { style: { font: 'italic 600 26px/1.4 Georgia, serif' } })
  })
  await expect(title).toHaveCSS('font-style', 'italic')
  const original = await read(page)
  const initial = await computed(title)
  await launch.click()
  await button(editor, 'Heading').click()
  await button(editor, 'Monospace').click()
  await button(editor, '800').click()
  const preview = await computed(title)
  expect(preview.weight).toBe('800')
  expect(preview.family).toContain('monospace')
  await button(editor, 'Apply typography').click()
  expect(await computed(title)).toEqual(preview)
  await expect(title).toHaveCSS('font-style', 'italic')
  await undo(page)
  expect(await read(page)).toEqual(original)
  expect(await computed(title)).toEqual(initial)
  expect(errors).toEqual([])
})

test('a protected weight disables affected choices and leaves independent families available', async ({
  page,
}) => {
  const { title, editor, launch, errors } = await sdk(page)
  await title.evaluate((el) => {
    const sheet = el.ownerDocument.createElement('style')
    sheet.textContent = '[data-sigil-id="heading"] {font-weight:900!important}'
    el.ownerDocument.head.append(sheet)
  })
  await expect(title).toHaveCSS('font-weight', '900')
  await launch.click()
  await expect(button(editor, 'Heading')).toBeDisabled()
  await expect(button(editor, '700')).toBeDisabled()
  await button(editor, 'Serif').click()
  await button(editor, 'Apply typography').click()
  await expect(title).toHaveCSS('font-family', /Georgia/)
  await expect(title).toHaveCSS('font-weight', '900')
  expect(errors).toEqual([])
})

test('host restrictions and locked layers prevent unsafe presets and discard stale previews', async ({
  page,
}) => {
  const { title, editor, launch, errors } = await sdk(page, '&plain-font-sizes')
  const before = await read(page)
  await launch.click()
  for (const name of ['Display', 'Heading', 'Body', 'Caption'])
    await expect(button(editor, name)).toBeDisabled()
  const serif = button(editor, 'Serif')
  await expect(button(editor, 'System sans serif')).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(button(editor, 'System sans serif')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(serif).toBeFocused()
  await serif.click()
  await expect(title).toHaveCSS('font-family', /Georgia/)
  await serif.click()
  await expect(button(editor, 'Apply typography')).toBeDisabled()
  await expect(title).toHaveCSS('font-family', 'system-ui')
  await button(editor, '800').click()
  await expect(title).toHaveCSS('font-weight', '800')
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('heading', {
      locked: true,
    }),
  )
  await expect(editor).toHaveCount(0)
  await expect(title).toHaveCSS('font-weight', '500')
  await expect(launch).toBeHidden()
  await undo(page)
  expect(await read(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('searching component actions by CSS property opens a cancellable type preview', async ({
  page,
}) => {
  const { title, editor, errors } = await sdk(page)
  const before = await read(page)
  const bar = page.getByRole('toolbar', { name: 'Component actions', exact: true })
  await button(bar, 'Search component actions').click()
  const search = page
    .getByRole('dialog', { name: 'Search component actions' })
    .getByRole('combobox')
  await search.fill('font-family')
  await search.press('Enter')
  await button(editor, 'Body').click()
  await expect(title).toHaveCSS('font-weight', '400')
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
  await expect(button(bar, 'Adjust typography')).toBeFocused()
  await expect(title).toHaveCSS('font-weight', '500')
  expect(await read(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('font weight can be edited from computed styles and returns to the same property', async ({
  page,
}) => {
  const { editor, title, errors } = await sdk(page)
  await button(page, 'Search commands').click()
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  await palette.getByRole('combobox').fill('Inspect box model')
  await palette.getByRole('option', { name: 'Inspect box model', exact: true }).click()
  const box = page.getByRole('dialog', { name: 'Inspect box model' })
  await button(box, 'Computed styles').click()
  const search = box.getByRole('searchbox', { name: 'Search CSS properties or values' })
  await search.fill('font-weight')
  const edit = button(box, 'Edit font-weight')
  await edit.click()
  await button(editor, '700').click()
  await button(editor, 'Apply typography').click()
  await expect(edit).toBeFocused()
  await expect(search).toHaveValue('font-weight')
  await expect(title).toHaveCSS('font-weight', '700')
  await expect(box.getByRole('listitem')).toContainText('700')
  expect(errors).toEqual([])
})

test('切換裝置後從指令面板試排，取消不會改寫文件', async ({ page }) => {
  const { title, editor, errors } = await studio(page)
  await button(page, '手機').click()
  await expect(quick(page).locator('summary')).toContainText('手機')
  const initial = await computed(title)
  await button(page, '搜尋指令').click()
  const palette = page.getByRole('dialog', { name: '指令面板' })
  await palette.getByRole('combobox').fill('文字試排')
  await palette.getByRole('option', { name: '文字試排', exact: true }).click()
  await button(editor, '襯線').click()
  await expect(title).toHaveCSS('font-family', /Georgia/)
  await page.keyboard.press('Escape')
  expect(await computed(title)).toEqual(initial)
  await button(page, '桌面').click()
  await expect(quick(page).locator('summary')).toContainText('桌面')
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320 px', () => {
  test.use({ viewport: { width: 320, height: 760 }, hasTouch: true })
  test('觸控試排能看見標題，取消或套用後回到原面板', async ({ page }, info) => {
    const { launch, title, editor, errors } = await studio(page, true)
    const before = await computed(title)
    const inline = await title.getAttribute('style')
    const drawer = page.locator('[data-compact-panel="settings"]')
    for (const apply of [false, true]) {
      await launch.tap()
      await expect(drawer).toBeHidden()
      await button(editor, '章節標題').tap()
      await button(editor, '等寬').tap()
      await button(editor, '500').tap()
      await expect(title).toHaveCSS('font-weight', '500')
      await expect(title).toBeInViewport()
      await expect(button(editor, '查看原排版')).toBeInViewport({ ratio: 1 })
      await button(editor, '查看原排版').tap()
      expect(await computed(title)).toEqual(before)
      await button(editor, '返回試排').tap()
      await expect(title).toHaveCSS('font-weight', '500')
      await expect(button(editor, '章節標題')).toBeInViewport({ ratio: 1 })
      await expect(button(editor, '500')).toBeInViewport({ ratio: 1 })
      await expect(title).toBeInViewport({ ratio: 1 })
      expect(await title.getAttribute('style')).toBe(inline)
      expect(
        await editor.evaluate((el) =>
          Array.from(el.querySelectorAll('button'))
            .filter((b) => b.getClientRects().length)
            .every((b) => b.offsetWidth >= 44 && b.offsetHeight >= 44),
        ),
      ).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
      await capture(page, info, 'mobile-type')
      await button(editor, apply ? '套用排版' : '取消').tap()
      await expect(drawer).toBeVisible()
      await expect(launch).toBeFocused()
      if (!apply) expect(await computed(title)).toEqual(before)
    }
    await expect(launch).toHaveAccessibleDescription(/monospace.*500/)
    await expect(title).toHaveCSS('font-weight', '500')
    await expect(title).toHaveCSS('font-family', /monospace/)
    expect(errors).toEqual([])
  })
})
