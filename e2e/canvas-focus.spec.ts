import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

const button = (root: Page | Locator, name: string) =>
  root.getByRole('button', { name, exact: true })
const viewport = (page: Page) => page.locator('.sigil-canvas-viewport')
const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')

async function chooseCommand(page: Page, search: string, command: string) {
  await button(page, search).press('Enter')
  const palette = page
    .locator('dialog')
    .filter({ has: page.getByRole('combobox', { name: search }) })
  const query = palette.getByRole('combobox', { name: search })
  await query.fill(command)
  await expect(palette.getByRole('option', { name: command, exact: true })).toBeVisible()
  await query.press('Enter')
  await expect(palette).toBeHidden()
}

for (const shell of ['Studio', 'SDK'] as const) {
  for (const width of [1440, 320]) {
    test(`${shell} switches editor panes with F6 at ${width}px`, async ({ page }, info) => {
      const studio = shell === 'Studio'
      await page.setViewportSize({ width, height: 900 })
      const errors = await prepareDemo(page)
      await page.goto(studio ? '/activity/' : '/fixtures/viewport-sdk.html?sections&insert-blocks')
      const overlay = page.locator('.sigil-canvas-overlay')
      const heading = canvas(page).locator(
        `[data-sigil-id="${studio ? 'activity-title' : 'heading'}"]`,
      )
      const layers = page.locator(studio ? '.sigil-layers-box' : '.sigil-sdk-layers')
      const properties = studio
        ? page.locator('.sigil-inspector [role="tab"][aria-selected="true"]')
        : page.getByRole('heading', { name: 'Properties', exact: true })
      await expect(heading).toBeVisible()
      await expect(heading).not.toHaveAttribute('data-sigil-selected', '1')
      await overlay.evaluate((el) => (el as HTMLElement).focus())
      await page.keyboard.press('F6')
      await expect(layers.locator(':focus')).toHaveCount(1)
      await page.keyboard.press('F6')
      await expect(overlay).toBeFocused()

      const rect = (await heading.boundingBox())!
      await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2)
      await expect(heading).toHaveAttribute('data-sigil-selected', '1')
      const scroll = () => heading.evaluate((el) => el.ownerDocument.defaultView!.scrollY)
      const initialScroll = await scroll()
      await page.keyboard.press('F6')
      await expect(layers.locator(':focus')).toHaveCount(1)
      if (width > 320) {
        const search = layers.getByRole('searchbox', {
          name: studio ? '搜尋圖層' : 'Search layers',
        })
        await search.fill('agenda')
        await search.dispatchEvent('compositionstart')
        const handled = await search.evaluate((el) => {
          const key = new KeyboardEvent('keydown', {
            key: 'F6',
            bubbles: true,
            cancelable: true,
            isComposing: true,
          })
          el.dispatchEvent(key)
          return key.defaultPrevented
        })
        expect(handled).toBe(true)
        await expect(search).toBeFocused()
        await search.dispatchEvent('compositionend')
      }
      await page.keyboard.press('F6')
      await expect(properties).toBeFocused()
      await expect(properties).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('workspace-focus.png'),
          animations: 'disabled',
        })
      }
      await page.keyboard.press('F6')
      await expect(overlay).toBeFocused()
      await expect(heading).toHaveAttribute('data-sigil-selected', '1')
      await expect.poll(scroll).toBeCloseTo(initialScroll, 0)
      await page.keyboard.press('Shift+F6')
      await expect(properties).toBeFocused()
      await page.keyboard.press('Shift+F6')
      await expect(layers.locator(':focus')).toHaveCount(1)
      if (width > 320) await expect(layers.getByRole('searchbox')).toHaveValue('agenda')
      await page.keyboard.press('Shift+F6')
      await expect(overlay).toBeFocused()
      expect(errors).toEqual([])
    })
  }
}

test('Studio 專注畫布仍可直接編輯並復原文字，預覽返回後可還原面板', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const heading = canvas(page).locator('[data-sigil-id="activity-title"]')
  await expect(heading).toBeVisible()
  const original = await heading.innerText()
  const initialWidth = (await viewport(page).boundingBox())!.width
  const panels = page.locator('.sigil-workspace-rail, .sigil-sidebar, .sigil-inspector-wrap')
  const focus = button(page, '專注畫布')
  const restore = button(page, '顯示編輯面板')
  const save = button(page, '存檔')
  await expect(save).toBeDisabled()
  await chooseCommand(page, '搜尋指令', '切換專注畫布')
  await expect(restore).toBeFocused()
  for (const panel of await panels.all()) await expect(panel).toBeHidden()
  expect((await viewport(page).boundingBox())!.width).toBeGreaterThan(initialWidth + 250)
  await expect(save).toBeDisabled()

  const title = (await heading.boundingBox())!
  await page.mouse.click(title.x + title.width / 2, title.y + title.height / 2)
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await button(page, '編輯文字').press('Enter')
  await expect(heading).toBeFocused()
  await page.keyboard.insertText('展覽開幕工作坊')
  await button(page, '完成編輯').press('Enter')
  await expect(heading).toHaveText('展覽開幕工作坊')
  await expect(save).toBeEnabled()
  await button(page, '復原').press('Enter')
  await expect(heading).toHaveText(original)

  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('studio-canvas-focus.png') })
  await button(page, '預覽').press('Enter')
  await expect(restore).toBeHidden()
  await button(page, '編輯').press('Enter')
  await expect(restore).toBeVisible()
  await restore.press('Enter')
  await expect(focus).toBeFocused()
  await expect(panels.nth(1)).toBeVisible()
  await expect(panels.nth(2)).toBeVisible()
  expect((await viewport(page).boundingBox())!.width).toBeCloseTo(initialWidth, 0)

  await page.locator('.sigil-viewport-width-trigger').press('Enter')
  const width = page.getByRole('spinbutton', { name: '寬度（px）', exact: true })
  await width.fill('600')
  await width.press('Enter')
  const pageWidth = () =>
    canvas(page)
      .locator('html')
      .evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
  await expect.poll(pageWidth).toBe(600)
  await focus.press('Enter')
  await expect(restore).toBeVisible()
  await expect.poll(pageWidth).toBe(600)
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await restore.press('Enter')
  await expect.poll(pageWidth).toBe(600)
  expect(errors).toEqual([])
})

test.describe('320 px touch viewport', () => {
  test.use({ viewport: { width: 320, height: 700 }, hasTouch: true })

  test('Studio 可觸控進出專注畫布並再次開啟圖層', async ({ page }) => {
    const errors = await prepareDemo(page)
    await page.goto('/activity/')
    const focus = button(page, '專注畫布')
    const restore = button(page, '顯示編輯面板')
    const settings = button(page, '圖層／設定')
    const more = button(page, '更多工具')
    await expect(settings).toBeVisible()
    await more.tap()
    await focus.tap()
    await expect(settings).toBeHidden()
    await expect(restore).toBeInViewport({ ratio: 1 })
    expect((await restore.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await restore.tap()
    await expect(more).toBeFocused()
    await settings.tap()
    await expect(page.getByRole('tree', { name: '圖層', exact: true })).toBeVisible()
    expect(errors).toEqual([])
  })

  test('SDK enlarges the compact canvas and opens properties on demand', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks')
    const heading = canvas(page).getByRole('heading', { name: 'Workshop agenda', exact: true })
    await expect(heading).toBeVisible()
    const settings = page.locator('.sigil-sdk-settings')
    const blocks = page.locator('.sigil-sdk-blocks')
    const focus = button(page, 'Focus canvas')
    const restore = button(page, 'Show editing panels')
    const commands = button(page, 'Search commands')
    const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
    async function enterCanvasFocus() {
      await commands.tap()
      await palette.getByRole('combobox').fill('Toggle canvas focus')
      await palette.getByRole('option', { name: 'Toggle canvas focus', exact: true }).tap()
    }
    const initialHeight = (await viewport(page).boundingBox())!.height
    await expect(settings).toBeVisible()
    await expect(blocks).toBeVisible()
    await expect(focus).toBeHidden()
    await enterCanvasFocus()
    await expect(settings).toBeHidden()
    await expect(blocks).toBeHidden()
    await expect(restore).toBeInViewport({ ratio: 1 })
    const height = async () => (await viewport(page).boundingBox())!.height
    await expect.poll(height).toBeGreaterThan(initialHeight + 70)
    const rect = (await heading.boundingBox())!
    await page.touchscreen.tap(rect.x + rect.width / 2, rect.y + rect.height / 2)
    await expect(heading).toHaveAttribute('data-sigil-selected', '1')
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('sdk-canvas-focus-320.png') })
    await chooseCommand(page, 'Search commands', 'Open component properties')
    await expect(settings).toBeVisible()
    await expect(settings.getByRole('heading', { name: 'Properties', exact: true })).toBeFocused()
    await expect(restore).toBeHidden()
    await expect(heading).toHaveAttribute('data-sigil-selected', '1')
    await enterCanvasFocus()
    await restore.tap()
    await expect(commands).toBeFocused()
    await expect(settings).toBeVisible()
    await expect(heading).toHaveAttribute('data-sigil-selected', '1')
    expect(errors).toEqual([])
  })

  test('SDK enters canvas focus from the space selector and keeps actions in one row', async ({
    page,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks&theme=dark')
    const editor = page.locator('.sigil-sdk')
    const space = editor.getByRole('combobox', { name: 'Workspace space', exact: true })
    const divider = editor.getByRole('separator', { name: 'Resize canvas and panels' })
    const heading = canvas(page).getByRole('heading', { name: 'Workshop agenda', exact: true })
    const toolbar = editor.getByRole('toolbar', { name: 'Component actions', exact: true })
    const more = button(toolbar, 'More component actions')
    const primary = button(toolbar, 'Edit text')
    const panels = button(editor, 'Show editing panels')
    const snapshot = () =>
      page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        return { document: engine.toJSON(), selection: engine.getSelection() }
      })
    await expect(heading).toBeVisible()
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('heading'),
    )
    await expect(heading).toHaveAttribute('data-sigil-selected', '1')
    await divider.press('Shift+ArrowUp')
    await expect(space).toHaveValue('custom')
    const initialRatio = await divider.getAttribute('aria-valuenow')
    await expect(toolbar).toBeVisible()
    const initialToolHeight = (await toolbar.boundingBox())!.height
    const before = await snapshot()

    await space.selectOption({ label: 'Focus canvas' })
    await expect(editor).toHaveAttribute('data-canvas-focus', '')
    await expect(panels).toBeFocused()
    await expect(space).toBeHidden()
    await expect(divider).toBeHidden()
    await expect(toolbar).toHaveAttribute('data-canvas-priority', '')
    await expect(primary).toBeVisible()
    await expect(more).toBeVisible()
    const toolHeight = (await toolbar.boundingBox())!.height
    expect(toolHeight).toBeLessThan(initialToolHeight)
    expect(toolHeight).toBeLessThanOrEqual(56)
    expect(await toolbar.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    expect((await more.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await expect(toolbar).toHaveCSS('background-color', 'rgb(30, 41, 59)')
    await expect(heading).toBeInViewport()
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('sdk-focused-actions-320.png') })

    await more.press('Enter')
    const search = toolbar.getByRole('searchbox', { name: 'Search component actions' })
    await expect(search).toBeFocused()
    await search.fill('opacity')
    await expect(button(toolbar, 'Adjust opacity')).toBeVisible()
    await search.press('Escape')
    await expect(more).toBeFocused()
    await expect(search).toBeHidden()
    await panels.tap()

    await expect(space).toBeFocused()
    await expect(space).toHaveValue('custom')
    await expect(divider).toHaveAttribute('aria-valuenow', initialRatio!)
    await expect(toolbar).not.toHaveAttribute('data-canvas-priority')
    await expect(heading).toHaveAttribute('data-sigil-selected', '1')
    expect(await snapshot()).toEqual(before)
    expect(errors).toEqual([])
  })

  test('SDK gives inline typing more room and restores the previous panels', async ({
    page,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&insert-blocks&theme=dark')
    const settings = page.locator('.sigil-sdk-settings')
    const library = page.locator('.sigil-sdk-blocks')
    const space = page.locator('.sigil-sdk-workspace-space')
    const search = settings.getByRole('searchbox', { name: 'Search layers' })
    const heading = canvas(page).locator('[data-sigil-id="heading"]')
    const editor = page.getByRole('group', { name: 'Editing text', exact: true })
    const edit = button(page, 'Edit text')
    const frameWidth = () => heading.evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
    const height = async () => (await viewport(page).boundingBox())!.height
    const selectHeading = () =>
      page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('heading'),
      )

    await expect(heading).toBeVisible()
    await selectHeading()
    await expect(settings).toBeVisible()
    await expect(library).toBeVisible()
    await space.selectOption('panels')
    const initialHeight = await height()
    const initialWidth = await frameWidth()
    await edit.tap()
    await expect(heading).toBeFocused()
    await expect(settings).toBeHidden()
    await expect(library).toBeHidden()
    await expect(space).toBeHidden()
    await expect.poll(height).toBeGreaterThan(initialHeight + 70)
    const writingHeight = await height()
    await expect.poll(frameWidth).toBe(initialWidth)
    await page.keyboard.insertText('Printmaking registration opens this Friday')
    await page.keyboard.press('F6')
    await expect(heading).toBeFocused()
    await page.setViewportSize({ width: 320, height: 510 })
    await expect(heading).toBeFocused()
    await expect(heading).toBeInViewport({ ratio: 0.95 })
    await expect(heading).toHaveText('Printmaking registration opens this Friday')
    if (info.project.name === 'chromium')
      await info.attach('sdk-inline-writing-320', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await editor.getByRole('button', { name: 'Cancel editing', exact: true }).tap()
    await expect(editor).toBeHidden()
    await expect(settings).toBeVisible()
    await expect(library).toBeVisible()
    await expect(space).toHaveValue('panels')
    await expect(space).toBeVisible()
    await expect(heading).toHaveText('Workshop agenda')
    await expect(edit).toBeFocused()

    await search.fill('Workshop')
    await chooseCommand(page, 'Search commands', 'Open component properties')
    const props = settings.getByRole('heading', { name: 'Properties', exact: true })
    await expect(props).toBeVisible()
    await edit.tap()
    await expect(settings).toBeHidden()
    await page.keyboard.insertText('Workshop registration')
    await editor.getByRole('button', { name: 'Done editing', exact: true }).tap()
    await expect(heading).toHaveText('Workshop registration')
    await expect(edit).toBeFocused()
    await expect(props).toBeVisible()
    await settings.getByRole('button', { name: 'Back to layers', exact: true }).tap()
    await expect(search).toHaveValue('Workshop')
    await info.attach('sdk-inline-writing-height', {
      body: JSON.stringify({ initialHeight, writingHeight }),
      contentType: 'application/json',
    })
    expect(errors).toEqual([])
  })
})
