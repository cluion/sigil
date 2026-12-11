import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

// DOM snapshots inject scripts into the scriptless comparison frames.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const frame = (page: Page) => page.locator('.sigil-canvas-iframe')
const trigger = (page: Page) => page.locator('.sigil-viewport-width-trigger')
const dialog = (page: Page) => page.getByRole('dialog', { name: /^(畫布寬度|Canvas width)$/ })
const widthField = (page: Page) =>
  dialog(page).getByRole('spinbutton', { name: /^(寬度（px）|Width \(px\))$/ })
const heightField = (page: Page) =>
  dialog(page).getByRole('spinbutton', { name: /^(高度（px）|Height \(px\))$/ })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function pasteSize(field: Locator, text: string) {
  await field.focus()
  return field.evaluate((input, value) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', value)
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData })
    if (event.clipboardData !== clipboardData)
      Object.defineProperty(event, 'clipboardData', { value: clipboardData })
    return !input.dispatchEvent(event)
  }, text)
}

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

async function expectFrameViewport(view: Locator, width: number, height: number) {
  await expect
    .poll(() =>
      view.evaluate((iframe: HTMLIFrameElement) => {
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

const expectViewport = (page: Page, width: number, height: number) =>
  expectFrameViewport(frame(page), width, height)

test('Studio 以實際寬高預覽首屏與橫向版面，切回編輯恢復工作區高度', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1360, height: 860 })
  await page.goto('/')
  const exported = await seed(page)
  await button(page, '預覽').press('Enter')
  const rotate = page.locator('.sigil-canvas-orientation')
  await expect(rotate).toBeHidden()
  await trigger(page).press('Enter')
  await expect(widthField(page)).toBeFocused()
  await widthField(page).fill('400')
  await heightField(page).fill('7681')
  await heightField(page).press('Enter')
  await expect(heightField(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(heightField(page)).toBeFocused()
  expect(await pasteSize(widthField(page), '390 × 844 px')).toBe(true)
  await expect(widthField(page)).toHaveValue('390')
  await expect(heightField(page)).toHaveValue('844')
  await expect(dialog(page).getByText('已填入 390 × 844 px。', { exact: true })).toBeVisible()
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

  await expect(rotate).toHaveAccessibleName('旋轉為直向預覽')
  await rotate.press('Enter')
  await expectViewport(page, 390, 844)
  await expect(dialog(page)).toBeHidden()
  await expect(details).toBeInViewport()
  await expect(rotate).toBeFocused()
  await expect(rotate).toHaveAccessibleName('旋轉為橫向預覽')
  await rotate.press('Enter')
  await expectViewport(page, 844, 390)
  await expect(details).toBeInViewport()

  await button(page, '編輯').press('Enter')
  await expect(rotate).toBeHidden()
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
    const initial = await widthField(page).inputValue()
    expect(await pasteSize(heightField(page), '390x0')).toBe(true)
    await expect(widthField(page)).toHaveValue(initial)
    await expect(heightField(page)).toHaveValue('')
    await expect(
      dialog(page).getByText('Both dimensions must be whole numbers from 1 to 7680.'),
    ).toBeVisible()
    expect(await pasteSize(heightField(page), '３９０px x ８４４px')).toBe(true)
    await expect(widthField(page)).toHaveValue('390')
    await expect(heightField(page)).toHaveValue('844')
    await expect(dialog(page).getByText('Entered 390 × 844 px.', { exact: true })).toBeVisible()
    expect(await dialog(page).evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    if (info.project.name === 'chromium') {
      await page.screenshot({
        path: info.outputPath('paste-viewport-size-320.png'),
        animations: 'disabled',
      })
    }
    await button(page, 'Apply').tap()
    await expectViewport(page, 390, 844)
    await expect(frame(page)).toBeInViewport({ ratio: 0.98 })
    await expect(trigger(page)).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('preview-viewport-size-320.png') })

    const rotate = page.locator('.sigil-canvas-orientation')
    await expect(rotate).toHaveAccessibleName('Rotate to landscape preview')
    await expect(rotate).toBeInViewport({ ratio: 1 })
    const target = (await rotate.boundingBox())!
    expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44)
    await rotate.tap()
    await expectViewport(page, 844, 390)
    await expect(page.locator('button[data-device="desktop"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(rotate).toHaveAccessibleName('Rotate to portrait preview')
    await expect(frame(page)).toBeInViewport({ ratio: 0.98 })
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('preview-rotate-landscape-320.png'),
        animations: 'disabled',
      })
    await rotate.tap()
    await expectViewport(page, 390, 844)
    await expect(page.locator('button[data-device="mobile"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    )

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
    await expect(rotate).toBeHidden()
    await expect
      .poll(() => frame(page).evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerHeight))
      .not.toBe(844)
    expect(
      await frame(page).evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth),
    ).toBe(390)
    expect(errors).toEqual([])
  })
})

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 預覽尺寸捷徑' : 'SDK 320 px 預覽尺寸捷徑', () => {
    test.use({
      viewport: { width: studio ? 1360 : 320, height: 740 },
      hasTouch: !studio,
    })

    test('巡覽常用尺寸可即時切換寬高並還原閱讀位置', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const lang = (zh: string, en: string) => (studio ? zh : en)
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&theme=dark')
      const exported = await seed(page)
      await use(button(page, lang('預覽', 'Preview')))
      await use(trigger(page))
      await widthField(page).fill('460')
      await heightField(page).fill('600')
      await dialog(page)
        .getByRole('combobox', { name: lang('預覽倍率', 'Preview zoom'), exact: true })
        .selectOption('1')
      await use(dialog(page).getByRole('button', { name: lang('套用', 'Apply'), exact: true }))
      await expectViewport(page, 460, 600)
      const scroll = await frame(page).evaluate(async (el: HTMLIFrameElement) => {
        const win = el.contentWindow!
        await new Promise<void>((resolve) =>
          win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve())),
        )
        win.scrollTo(0, 570)
        return win.scrollY
      })
      expect(scroll).toBe(570)

      const title = lang('巡覽常用尺寸', 'Review saved sizes')
      const shortcuts = dialog(page).locator('.sigil-viewport-sizes')
      const reviewAction = shortcuts.getByRole('button', { name: title, exact: true })
      await use(trigger(page))
      await use(shortcuts.locator('summary'))
      async function save(width: number, height: number, name: string) {
        await widthField(page).fill(String(width))
        await heightField(page).fill(String(height))
        const size = `${width} × ${height} px`
        await use(
          shortcuts.getByRole('button', {
            name: lang(`儲存 ${size}`, `Save ${size}`),
            exact: true,
          }),
        )
        await shortcuts.getByRole('textbox').fill(name)
        await use(
          shortcuts.getByRole('button', { name: lang('儲存尺寸', 'Save size'), exact: true }),
        )
      }
      await save(390, 667, 'Short phone')
      await expect(reviewAction).toBeHidden()
      await save(390, 844, 'Tall phone')
      await save(844, 390, 'Wide phone')
      const review = page.getByRole('dialog', { name: title, exact: true })
      const current = review.getByRole('combobox', {
        name: lang('目前預覽尺寸', 'Current preview size'),
      })
      const previous = review.getByRole('button', {
        name: lang('上一個尺寸', 'Previous size'),
        exact: true,
      })
      const next = review.getByRole('button', {
        name: lang('下一個尺寸', 'Next size'),
        exact: true,
      })
      const keep = review.getByRole('button', {
        name: lang('保留此尺寸', 'Keep this size'),
        exact: true,
      })
      await use(reviewAction)
      await expect(current).toBeFocused()
      if (studio) {
        await page.keyboard.press('Shift+Tab')
        await expect(keep).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(current).toBeFocused()
      }
      await expect(current).toHaveValue('390x667')
      await expect(previous).toBeDisabled()
      await expectViewport(page, 390, 667)
      await use(next)
      await expectViewport(page, 390, 844)
      await expect(review.getByRole('status')).toHaveText(lang('第 2 組，共 3 組', 'Size 2 of 3'))
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('review-saved-sizes-320.png') })
      await use(next)
      await expectViewport(page, 844, 390)
      await expect(next).toBeDisabled()
      await use(previous)
      await expect(current).toHaveValue('390x844')
      await current.selectOption('844x390')
      await expectViewport(page, 844, 390)
      if (studio) await current.press('Escape')
      else await use(review.getByRole('button', { name: 'Cancel', exact: true }))
      await expect(review).toBeHidden()
      await expect(trigger(page)).toBeFocused()
      await expectViewport(page, 460, 600)
      await expect
        .poll(() => frame(page).evaluate((el: HTMLIFrameElement) => el.contentWindow?.scrollY))
        .toBe(scroll)
      expect(
        await frame(page).evaluate(
          (el: HTMLIFrameElement) => el.getBoundingClientRect().width / el.offsetWidth,
        ),
      ).toBe(1)

      await use(trigger(page))
      await use(reviewAction)
      await current.selectOption('390x844')
      await use(keep)
      await expect(review).toBeHidden()
      await expectViewport(page, 390, 844)
      await use(trigger(page))
      await use(reviewAction)
      await expect(current).toHaveValue('390x844')
      await current.press('Escape')
      await expectViewport(page, 390, 844)
      expect(
        await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML()),
      ).toBe(exported)
      expect(errors).toEqual([])
    })

    test('即時試寬可跨斷點，取消還原並保留選定寬度', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const lang = (zh: string, en: string) => (studio ? zh : en)
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&theme=dark')
      await seed(page)
      const exported = await page.evaluate(() => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        editor.engine.update('hero-title', {
          style: { 'font-size': '42px' },
          responsiveStyles: { tablet: { 'font-size': '26px' }, mobile: { 'font-size': '18px' } },
        })
        return editor.toHTML()
      })
      await use(button(page, lang('預覽', 'Preview')))
      await use(trigger(page))
      await widthField(page).fill('460')
      await heightField(page).fill('600')
      await dialog(page)
        .getByRole('combobox', { name: lang('預覽倍率', 'Preview zoom'), exact: true })
        .selectOption('1')
      await use(dialog(page).getByRole('button', { name: lang('套用', 'Apply'), exact: true }))
      await expectViewport(page, 460, 600)
      const scroll = await frame(page).evaluate(async (el: HTMLIFrameElement) => {
        const view = el.contentWindow!
        await new Promise<void>((resolve) =>
          view.requestAnimationFrame(() => view.requestAnimationFrame(() => resolve())),
        )
        view.scrollTo(0, 570)
        return view.scrollY
      })
      expect(scroll).toBe(570)
      const scale = () =>
        frame(page).evaluate(
          (el: HTMLIFrameElement) => el.getBoundingClientRect().width / el.offsetWidth,
        )
      expect(await scale()).toBe(1)

      const title = lang('即時試寬', 'Try widths live')
      const trial = page.getByRole('dialog', { name: title, exact: true })
      const range = trial.getByRole('slider', { name: lang('試看寬度', 'Live preview width') })
      const edges = trial.getByRole('combobox', {
        name: lang('跳到斷點兩側', 'Jump to a breakpoint edge'),
      })
      const hero = frame(page).contentFrame().getByRole('heading', { name: 'Workshop agenda' })
      async function openTrial() {
        await use(trigger(page))
        await use(dialog(page).getByRole('button', { name: title, exact: true }))
        await expect(range).toBeFocused()
      }
      await openTrial()
      await expect(range).toHaveValue('460')
      if (!studio) {
        const bounds = (await range.boundingBox())!
        await range.tap({ position: { x: bounds.width * 0.58, y: bounds.height / 2 } })
        await expect(range).not.toHaveValue('460')
      }
      await edges.selectOption('480')
      await expectViewport(page, 480, 600)
      await expect(hero).toHaveCSS('font-size', '18px')
      await range.press('ArrowRight')
      await expectViewport(page, 481, 600)
      await expect(hero).toHaveCSS('font-size', '26px')
      await range.press('Shift+ArrowRight')
      await expectViewport(page, 491, 600)
      await edges.selectOption('769')
      await expectViewport(page, 769, 600)
      await expect(hero).toHaveCSS('font-size', '42px')
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('live-width-trial-320.png'),
          animations: 'disabled',
        })
      if (studio) await range.press('Escape')
      else await use(trial.getByRole('button', { name: 'Cancel', exact: true }))
      await expect(trial).toBeHidden()
      await expect(trigger(page)).toBeFocused()
      await expectViewport(page, 460, 600)
      expect(await scale()).toBe(1)
      await expect
        .poll(() => frame(page).evaluate((el: HTMLIFrameElement) => el.contentWindow?.scrollY))
        .toBe(scroll)

      await openTrial()
      await edges.selectOption('481')
      await use(trial.getByRole('button', { name: lang('保留寬度', 'Keep width'), exact: true }))
      await expect(trial).toBeHidden()
      await expectViewport(page, 481, 600)
      if (!studio) expect(await scale()).toBeLessThan(1)
      expect(
        await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML()),
      ).toBe(exported)
      expect(errors).toEqual([])
    })

    test('可用畫布或比較欄的尺寸建立直向與橫向對照', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const lang = (zh: string, en: string) => (studio ? zh : en)
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&theme=dark')
      const exported = await seed(page)
      await use(button(page, lang('預覽', 'Preview')))
      const compareName = lang('比較裝置', 'Compare devices')
      const comparison = page.getByRole('dialog', { name: compareName, exact: true })
      const compareButton = (name: string) => comparison.getByRole('button', { name, exact: true })
      const pairsTrigger = compareButton(lang('尺寸組合', 'Size pairs'))
      const pairs = page.getByRole('dialog', {
        name: lang('比較尺寸組合', 'Comparison size pairs'),
        exact: true,
      })
      const orientations = pairs.getByRole('region', {
        name: lang('比較直向與橫向', 'Compare portrait and landscape'),
        exact: true,
      })
      const close = lang('關閉', 'Close')
      await use(button(page, compareName))
      await expect(pairsTrigger).toBeEnabled()
      await use(pairsTrigger)
      await expect(pairs).toBeVisible()
      await expect(orientations).toHaveCount(0)
      await use(pairs.getByRole('button', { name: close, exact: true }))
      await use(compareButton(close))

      await use(trigger(page))
      await widthField(page).fill('780')
      await heightField(page).fill('430')
      await use(dialog(page).getByRole('button', { name: lang('套用', 'Apply'), exact: true }))
      await expectViewport(page, 780, 430)
      await use(button(page, compareName))
      const firstTitle = lang('第一欄預覽尺寸', 'First preview size')
      await use(comparison.getByRole('button', { name: new RegExp(`^${firstTitle}`) }))
      const firstSize = page.getByRole('dialog', { name: firstTitle, exact: true })
      await firstSize
        .getByRole('spinbutton', { name: lang('寬度（px）', 'Width (px)') })
        .fill('420')
      await firstSize
        .getByRole('spinbutton', { name: lang('高度（px）', 'Height (px)') })
        .fill('650')
      await use(firstSize.getByRole('button', { name: lang('套用', 'Apply'), exact: true }))

      const chaptersTitle = lang('跳至章節', 'Jump to section')
      const chapters = page.getByRole('dialog', { name: chaptersTitle, exact: true })
      await use(compareButton(chaptersTitle))
      await use(chapters.getByRole('button', { name: /^H2 Session details/ }))
      const pane = (side: 0 | 1) => comparison.locator('.sigil-compare-pane iframe').nth(side)
      const readingDetails = (side: 0 | 1) =>
        pane(side).evaluate((iframe: HTMLIFrameElement) => {
          const details = iframe.contentDocument?.querySelector('[data-sigil-id="details"]')
          const box = details?.getBoundingClientRect()
          const midpoint = iframe.contentWindow!.innerHeight / 2
          return !!(box && box.top <= midpoint && box.bottom >= midpoint)
        })
      await expect
        .poll(() => Promise.all([readingDetails(0), readingDetails(1)]))
        .toEqual([true, true])

      await use(pairsTrigger)
      const fromFirst = orientations.getByRole('button', { name: /420 × 650 px \/ 650 × 420 px/ })
      const fromCanvas = orientations.getByRole('button', { name: /430 × 780 px \/ 780 × 430 px/ })
      await expect(orientations.getByRole('button')).toHaveCount(2)
      if (!studio && info.project.name === 'chromium') {
        await expect(fromCanvas).toBeInViewport({ ratio: 1 })
        await page.screenshot({
          path: info.outputPath('orientation-size-pairs-320.png'),
          animations: 'disabled',
        })
      }
      await use(fromFirst)
      await expectFrameViewport(pane(0), 420, 650)
      await expectFrameViewport(pane(1), 650, 420)
      await expect(pairsTrigger).toBeFocused()
      await expect
        .poll(() => Promise.all([readingDetails(0), readingDetails(1)]))
        .toEqual([true, true])

      await use(pairsTrigger)
      await expect(orientations.getByRole('button')).toHaveCount(2)
      await expect(fromFirst).toHaveAttribute('aria-current', 'true')
      await use(fromCanvas)
      await expectFrameViewport(pane(0), 430, 780)
      await expectFrameViewport(pane(1), 780, 430)
      await expect
        .poll(() => Promise.all([readingDetails(0), readingDetails(1)]))
        .toEqual([true, true])
      await use(pairsTrigger)
      await expect(orientations.getByRole('button')).toHaveCount(1)
      await expect(fromCanvas).toHaveAttribute('aria-current', 'true')
      await use(pairs.getByRole('button', { name: close, exact: true }))
      await use(compareButton(close))
      await expectViewport(page, 780, 430)
      expect(
        await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML()),
      ).toBe(exported)
      expect(errors).toEqual([])
    })

    test('從目前畫布帶入比較欄，從另一欄填入後可只改高度', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const namedButton = (host: Locator, name: string) =>
        host.getByRole('button', { name, exact: true })
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&theme=dark')
      const exported = await seed(page)
      await use(button(page, studio ? '預覽' : 'Preview'))
      await use(trigger(page))
      await widthField(page).fill('430')
      await heightField(page).fill('780')
      await use(namedButton(dialog(page), studio ? '套用' : 'Apply'))
      await expectViewport(page, 430, 780)

      const compareTitle = studio ? '比較裝置' : 'Compare devices'
      await use(button(page, compareTitle))
      const comparison = page.getByRole('dialog', { name: compareTitle, exact: true })
      const compareFrame = (side: 0 | 1) =>
        comparison.locator('.sigil-compare-pane iframe').nth(side)
      async function openSize(side: 0 | 1) {
        const title = studio
          ? ['第一欄預覽尺寸', '第二欄預覽尺寸'][side]!
          : ['First preview size', 'Second preview size'][side]!
        await use(comparison.getByRole('button', { name: new RegExp(`^${title}`) }))
        return page.getByRole('dialog', { name: title, exact: true })
      }
      const first = await openSize(0)
      await use(
        namedButton(first, studio ? '使用畫布尺寸 430 × 780 px' : 'Use canvas size 430 × 780 px'),
      )
      await expectFrameViewport(compareFrame(0), 430, 780)

      const second = await openSize(1)
      await use(
        namedButton(
          second,
          studio ? '填入另一欄 430 × 780 px' : 'Copy other preview size 430 × 780 px',
        ),
      )
      const width = second.getByRole('spinbutton', { name: studio ? '寬度（px）' : 'Width (px)' })
      const height = second.getByRole('spinbutton', { name: studio ? '高度（px）' : 'Height (px)' })
      await expect(width).toHaveValue('430')
      await expect(height).toHaveValue('780')
      await expect(width).toBeFocused()
      expect(
        await compareFrame(1).evaluate(
          (iframe: HTMLIFrameElement) => iframe.contentWindow!.innerWidth,
        ),
      ).toBe(375)
      if (!studio && info.project.name === 'chromium') {
        await second
          .getByRole('button', { name: 'Copy other preview size 430 × 780 px' })
          .scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('copy-preview-size-320.png'),
          animations: 'disabled',
        })
      }
      await height.fill('300')
      await use(namedButton(second, studio ? '套用' : 'Apply'))
      await expectFrameViewport(compareFrame(1), 430, 300)
      await expectFrameViewport(compareFrame(0), 430, 780)
      await openSize(0)
      await use(
        namedButton(
          first,
          studio ? '填入另一欄 430 × 300 px' : 'Copy other preview size 430 × 300 px',
        ),
      )
      const firstHeight = first.getByRole('spinbutton', {
        name: studio ? '高度（px）' : 'Height (px)',
      })
      await expect(firstHeight).toHaveValue('300')
      await firstHeight.press('Escape')
      await expectFrameViewport(compareFrame(0), 430, 780)
      await openSize(1)
      expect(await pasteSize(width, '460 × 710')).toBe(true)
      await expectFrameViewport(compareFrame(1), 430, 300)
      await use(namedButton(second, studio ? '套用' : 'Apply'))
      await expectFrameViewport(compareFrame(1), 460, 710)
      await expectFrameViewport(compareFrame(0), 430, 780)
      await use(namedButton(comparison, studio ? '關閉' : 'Close'))
      await expectViewport(page, 430, 780)
      expect(
        await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML()),
      ).toBe(exported)
      expect(errors).toEqual([])
    })

    test('尺寸捷徑可在單一預覽與比較欄共用，重開後可管理', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const preview = () => use(button(page, studio ? '預覽' : 'Preview'))
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&theme=dark')
      const exported = await seed(page)
      const readViewport = () =>
        frame(page).evaluate((el: HTMLIFrameElement) => [
          el.contentWindow!.innerWidth,
          el.contentWindow!.innerHeight,
        ])
      const shortcuts = dialog(page).locator('.sigil-viewport-sizes')
      const title = shortcuts.locator('summary')
      const shortcut = (name: string) => shortcuts.getByRole('button', { name, exact: true })
      const nameField = shortcuts.getByRole('textbox', {
        name: studio ? '尺寸名稱（選填）' : 'Size name (optional)',
        exact: true,
      })
      await preview()
      const initial = await readViewport()
      await use(trigger(page))
      await expect(title).toHaveText(studio ? '常用預覽尺寸' : 'Saved viewport sizes')
      await use(title)
      await expect(shortcuts).toHaveAttribute('open')
      await widthField(page).fill('390')
      async function save(height: number, name: string) {
        await heightField(page).fill(String(height))
        await use(shortcut(studio ? `儲存 390 × ${height} px` : `Save 390 × ${height} px`))
        await expect(nameField).toBeFocused()
        await nameField.fill(name)
        if (studio) await nameField.press('Enter')
        else await use(shortcut('Save size'))
        await expect(shortcut(`${name} · 390 × ${height} px`)).toBeFocused()
      }
      await save(667, 'Short phone')
      await save(844, 'Tall phone')
      expect(await readViewport()).toEqual(initial)
      await use(shortcut('Tall phone · 390 × 844 px'))
      await expectViewport(page, 390, 844)
      await expect(trigger(page)).toBeFocused()
      await expect(frame(page)).toBeInViewport({ ratio: 0.98 })

      await page.reload()
      await seed(page)
      await preview()
      await use(trigger(page))
      await expect(shortcuts).toHaveAttribute('open')
      await expect(shortcut('Short phone · 390 × 667 px')).toBeVisible()
      await expect(shortcut('Tall phone · 390 × 844 px')).toBeVisible()
      expect(await dialog(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      if (!studio && info.project.name === 'chromium') {
        await title.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('saved-preview-sizes-320.png'),
          animations: 'disabled',
        })
      }
      await widthField(page).press('Escape')
      const initialComparisonViewport = await readViewport()
      const compareTitle = studio ? '比較裝置' : 'Compare devices'
      await use(button(page, compareTitle))
      const comparison = page.getByRole('dialog', { name: compareTitle, exact: true })
      const compareFrame = (index: 0 | 1) =>
        comparison.locator('.sigil-compare-pane iframe').nth(index)
      async function openPaneSize(side: 0 | 1) {
        const title = studio
          ? ['第一欄預覽尺寸', '第二欄預覽尺寸'][side]!
          : ['First preview size', 'Second preview size'][side]!
        await use(comparison.getByRole('button', { name: new RegExp(`^${title}`) }))
        return page.getByRole('dialog', { name: title, exact: true })
      }
      function paneShortcut(pane: Locator, name: string) {
        return pane.locator('.sigil-viewport-sizes').getByRole('button', { name, exact: true })
      }
      const first = await openPaneSize(0)
      await use(paneShortcut(first, 'Short phone · 390 × 667 px'))
      const second = await openPaneSize(1)
      await use(paneShortcut(second, 'Tall phone · 390 × 844 px'))
      await expect(
        comparison.getByRole('button', {
          name: studio ? '第二欄預覽尺寸 (390 × 844 px)' : 'Second preview size (390 × 844 px)',
          exact: true,
        }),
      ).toBeFocused()
      await expectFrameViewport(compareFrame(0), 390, 667)
      await expectFrameViewport(compareFrame(1), 390, 844)

      await openPaneSize(1)
      await use(
        second.getByRole('button', {
          name: studio ? '互換寬高' : 'Swap width and height',
          exact: true,
        }),
      )
      await use(paneShortcut(second, studio ? '儲存 844 × 390 px' : 'Save 844 × 390 px'))
      await second
        .getByRole('textbox', { name: studio ? '尺寸名稱（選填）' : 'Size name (optional)' })
        .fill('Landscape check')
      await use(paneShortcut(second, studio ? '儲存尺寸' : 'Save size'))
      await expectFrameViewport(compareFrame(1), 390, 844)
      await second
        .getByRole('spinbutton', { name: studio ? '寬度（px）' : 'Width (px)' })
        .press('Escape')
      await openPaneSize(0)
      if (!studio && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('comparison-size-shortcuts-320.png'),
          animations: 'disabled',
        })
      await use(paneShortcut(first, 'Landscape check · 844 × 390 px'))
      await expectFrameViewport(compareFrame(0), 844, 390)
      await expectFrameViewport(compareFrame(1), 390, 844)
      await use(comparison.getByRole('button', { name: studio ? '關閉' : 'Close', exact: true }))
      await expect(comparison).toBeHidden()
      expect(await readViewport()).toEqual(initialComparisonViewport)
      await use(trigger(page))
      await expect(shortcut('Landscape check · 844 × 390 px')).toBeVisible()

      await use(shortcut('Short phone · 390 × 667 px'))
      await expectViewport(page, 390, 667)
      await use(trigger(page))
      await use(shortcut(`${studio ? '管理' : 'Manage'} · Short phone · 390 × 667 px`))
      await nameField.fill('Compact screen')
      await use(shortcut(studio ? '儲存名稱' : 'Save name'))
      await expect(shortcut('Compact screen · 390 × 667 px')).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await use(shortcut(`${studio ? '管理' : 'Manage'} · Compact screen · 390 × 667 px`))
      await use(shortcut(studio ? '移除尺寸' : 'Remove size'))
      await expect(shortcut('Compact screen · 390 × 667 px')).toHaveCount(0)
      await expect(shortcut('Tall phone · 390 × 844 px')).toBeVisible()
      await expectViewport(page, 390, 667)
      await use(shortcut('Tall phone · 390 × 844 px'))
      await expectViewport(page, 390, 844)
      expect(
        await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML()),
      ).toBe(exported)
      expect(errors).toEqual([])
    })
  })
}
