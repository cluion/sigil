import { expect, test } from '@playwright/test'
import type { HistoryEngine, SigilDoc } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

const previewMarker = 'data-sigil-interaction-preview'
const feedbackAttribute = 'data-interaction-feedback'
const focusRingAttribute = 'data-keyboard-focus-ring'

test('嵌入版在畫布模擬按鈕與連結，匯出保留原生互動', async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate((ringAttribute) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'reserve',
          type: 'button',
          attributes: { type: 'button' },
          content: 'Reserve a seat',
        },
        {
          id: 'program',
          type: 'text',
          tagName: 'a',
          content: 'Read the program',
          attributes: { href: '#program' },
          style: { 'text-decoration': 'none' },
        },
        {
          id: 'email',
          type: 'element',
          tagName: 'input',
          attributes: { type: 'email', 'aria-label': 'Email', [ringAttribute]: 'blue' },
        },
        {
          id: 'sold-out',
          type: 'button',
          content: 'Sold out',
          attributes: { type: 'button', disabled: '', 'data-interaction-feedback': 'tone' },
        },
      ],
    })
    engine.select('reserve')
  }, focusRingAttribute)
  const iframe = page.frameLocator('.sigil-canvas-iframe')
  const register = iframe.getByRole('button', { name: 'Reserve a seat' })
  const program = iframe.getByRole('link', { name: 'Read the program' })
  const preset = page.getByRole('combobox', { name: 'Interaction feedback', exact: true })
  const outline = page.getByRole('combobox', { name: 'Keyboard focus outline', exact: true })
  const state = page.getByRole('combobox', { name: 'Preview interaction state', exact: true })
  const history = () =>
    page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
      return engine.getHistory().currentId
    })

  await expect(state).toBeDisabled()
  await outline.selectOption('yellow')
  const focusedOutlineId = await history()
  await state.focus()
  await state.selectOption('focus')
  await expect(register).toHaveCSS('outline-color', 'rgb(253, 224, 71)')
  await expect(register).toHaveCSS('outline-width', '3px')
  await expect(register).toHaveCSS('outline-offset', '3px')
  await expect(state).toBeFocused()
  expect(await history()).toBe(focusedOutlineId)
  await outline.selectOption('dark')
  await expect(state).toHaveValue('focus')
  await expect(register).toHaveCSS('outline-color', 'rgb(23, 32, 51)')
  await preset.selectOption('lift')
  const authoredId = await history()
  await state.selectOption('hover')
  await expect(register).toHaveCSS('translate', '0px -2px')
  await state.selectOption('pressed')
  await expect(register).toHaveCSS('translate', '0px 1px')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(register).toHaveCSS('translate', 'none')
  await expect(register).toHaveCSS('filter', 'brightness(0.85)')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  expect(await history()).toBe(authoredId)

  await page.getByRole('button', { name: 'Preview', exact: true }).press('Enter')
  await expect(register).not.toHaveAttribute(previewMarker)
  await expect(register).toHaveCSS('translate', 'none')
  await register.hover()
  await expect(register).toHaveCSS('translate', '0px -2px')
  await page.getByRole('button', { name: 'Back to editing', exact: true }).press('Enter')
  await page.evaluate(() => {
    ;(window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('program')
  })
  await expect(register).not.toHaveAttribute(previewMarker)
  await expect(program).toHaveCSS('text-decoration-line', 'none')
  await preset.selectOption('underline')
  await state.selectOption('hover')
  await expect(program).toHaveCSS('text-decoration-line', 'underline')
  await state.selectOption('focus')
  await expect(program).toHaveCSS('text-decoration-line', 'underline')

  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('email'),
  )
  await expect(program).not.toHaveAttribute(previewMarker)
  await expect(preset).toHaveCount(0)
  await state.selectOption('focus')
  const email = iframe.getByRole('textbox', { name: 'Email', exact: true })
  await expect(email).toHaveCSS('outline-color', 'rgb(29, 78, 216)')
  await expect(email).toHaveCSS('outline-offset', '3px')

  const html = await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.toHTML('static'),
  )
  expect(html.match(/<style data-sigil-interaction-feedback>/g)).toHaveLength(1)
  expect(html).not.toContain(previewMarker)
  const reader = await context.newPage()
  try {
    await reader.setContent(html)
    const button = reader.getByRole('button', { name: 'Reserve a seat' })
    await reader.keyboard.press('Tab')
    await expect(button).toBeFocused()
    await expect(button).toHaveCSS('outline-color', 'rgb(23, 32, 51)')
    await expect(button).toHaveCSS('outline-offset', '3px')
    await button.hover()
    await expect(button).toHaveCSS('translate', '0px -2px')
    await reader.mouse.down()
    await expect(button).toHaveCSS('translate', '0px 1px')
    await reader.mouse.up()
    const link = reader.getByRole('link', { name: 'Read the program' })
    await link.hover()
    await expect(link).toHaveCSS('text-decoration-line', 'underline')
    const disabled = reader.getByRole('button', { name: 'Sold out' })
    await disabled.hover()
    await expect(disabled).toHaveCSS('filter', 'none')
  } finally {
    await reader.close()
  }

  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('program'),
  )
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(preset).toHaveValue('inherit')
  await expect(state).toBeDisabled()
  await expect(program).not.toHaveAttribute(feedbackAttribute)
  await expect(program).not.toHaveAttribute(previewMarker)
  expect(errors).toEqual([])
})

test.describe('320 px 互動效果', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

  test('Studio 以觸控模擬狀態，草稿只儲存選定效果', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    const draft: SigilDoc = {
      version: 1,
      root: {
        id: 'workshop',
        type: 'section',
        children: [
          {
            id: 'register',
            name: '報名按鈕',
            type: 'button',
            attributes: { type: 'button' },
            content: '立即報名',
          },
        ],
      },
    }
    await page.addInitScript(
      (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
      draft,
    )
    await page.goto('/activity/')
    await page.getByRole('button', { name: '圖層／設定', exact: true }).tap()
    await page.getByRole('treeitem', { name: '報名按鈕', exact: true }).tap()
    const settings = page.locator('[data-compact-panel="settings"]')
    const preset = settings.getByRole('combobox', { name: '互動效果', exact: true })
    const state = settings.getByRole('combobox', { name: '互動狀態預覽', exact: true })
    const outline = settings.getByRole('combobox', { name: '鍵盤焦點外框', exact: true })
    await preset.selectOption('tone')
    await state.selectOption('hover')
    const target = page
      .frameLocator('.sigil-canvas-iframe')
      .getByRole('button', { name: '立即報名' })
    await expect(target).toHaveCSS('filter', 'brightness(0.94)')
    await state.selectOption('pressed')
    await expect(target).toHaveCSS('filter', 'brightness(0.85)')
    await outline.selectOption('yellow')
    await state.selectOption('focus')
    await expect(target).toHaveCSS('outline-color', 'rgb(253, 224, 71)')
    await state.scrollIntoViewIfNeeded()
    await expect(state).toBeInViewport({ ratio: 1 })
    const bounds = (await state.boundingBox())!
    expect(bounds.height).toBeGreaterThanOrEqual(44)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(320)
    if (info.project.name === 'chromium') {
      await info.attach('interaction-feedback-320', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    }
    await settings.getByRole('button', { name: '關閉面板', exact: true }).tap()
    await expect(target).toBeInViewport()
    await expect(target).toHaveCSS('outline-color', 'rgb(253, 224, 71)')
    await page.getByRole('button', { name: '存檔', exact: true }).tap()
    await expect
      .poll(() =>
        page.evaluate(() => {
          const saved: SigilDoc = JSON.parse(localStorage.getItem('sigil-demo-activity-v1')!)
          return saved.root.children?.find((item) => item.id === 'register')?.attributes
        }),
      )
      .toEqual({ type: 'button', [feedbackAttribute]: 'tone', [focusRingAttribute]: 'yellow' })
    await page.getByRole('button', { name: '預覽', exact: true }).tap()
    await expect(target).not.toHaveAttribute(previewMarker)
    await expect(target).toHaveCSS('filter', 'none')
    expect(errors).toEqual([])
  })
})
