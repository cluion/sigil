import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })
const sandboxDenial =
  "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."

test.use({ viewport: { width: 320, height: 780 }, hasTouch: true })

test('SDK 可在畫布從頁面色票試色並只移除手機文字顏色覆寫', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  const target: ComponentNode = {
    id: 'foreground',
    name: 'Workshop title',
    type: 'text',
    tagName: 'h2',
    content: 'Autumn workshop',
    style: { color: '#123456' },
    responsiveStyles: {
      tablet: { color: '#352040' },
      mobile: { color: '#777777', 'background-color': '#f6ede3' },
    },
  }
  await page.goto('/fixtures/viewport-sdk.html?sections&plain-colors')
  await page.evaluate((target) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        target,
        {
          id: 'palette-sample',
          type: 'text',
          content: 'Palette sample',
          style: { color: '#227744' },
        },
      ],
    })
    engine.select(target.id)
  }, target)
  await button(page, 'Mobile').tap()
  await page.getByRole('combobox', { name: 'Editing zoom', exact: true }).selectOption('fit')
  await button(page, 'Search commands').tap()
  const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
  await palette.getByRole('combobox').fill('Adjust text color')
  await palette.getByRole('option', { name: 'Adjust text color', exact: true }).tap()
  const tool = page.getByRole('group', { name: 'Adjust text color', exact: true })
  const contrast = tool.locator('.sigil-appearance-contrast')
  const field = tool.getByRole('textbox', { name: 'Text color', exact: true })
  const apply = button(tool, 'Apply text color')
  const text = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="foreground"]')
  await expect(field).toBeFocused()
  await expect(contrast).toContainText(/Original contrast \d/)
  const measurementFrame = page.locator('.sigil-appearance-contrast-source iframe')
  await expect(measurementFrame).toHaveAttribute('sandbox', 'allow-same-origin')
  await expect(apply).toBeDisabled()
  await field.fill('var(--brand-ink)')
  await expect(
    tool.getByRole('status').filter({ hasText: 'This text color cannot be saved.' }),
  ).toBeVisible()
  await expect(text).toHaveCSS('color', 'rgb(119, 119, 119)')
  await expect(apply).toBeDisabled()

  await button(tool, 'Page colors').tap()
  await button(tool.getByRole('group', { name: 'Page colors', exact: true }), '#227744').tap()
  await expect(text).toHaveCSS('color', 'rgb(34, 119, 68)')
  await expect(text).toHaveCSS('background-color', 'rgb(246, 237, 227)')
  await expect(field).toHaveValue('#227744')
  await expect(contrast).toContainText(/Preview contrast \d/)
  await button(tool, 'Show original text color').tap()
  await expect(text).toHaveCSS('color', 'rgb(119, 119, 119)')
  await expect(contrast).toContainText(/Original contrast \d/)
  await button(tool, 'Return to preview').tap()
  await expect(text).toHaveCSS('color', 'rgb(34, 119, 68)')
  await expect(contrast).toContainText(/Preview contrast \d/)
  await expect(measurementFrame).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  if (info.project.name === 'chromium')
    await page.screenshot({ path: info.outputPath('canvas-text-color-320.png') })

  await button(tool, 'Preview without text color override').tap()
  await expect(text).toHaveCSS('color', 'rgb(53, 32, 64)')
  await expect(contrast).toContainText(/Inherited contrast \d/)
  await apply.tap()
  await expect(tool).toBeHidden()
  await expect(page.locator('.sigil-appearance-contrast-source')).toHaveCount(0)
  await expect(text).toHaveCSS('background-color', 'rgb(246, 237, 227)')
  const saved = await page.evaluate(async () => {
    const { engine, runCommand } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const result = engine.toJSON().root.children?.[0]?.responsiveStyles
    await runCommand('undo')
    return result
  })
  expect(saved).toEqual({
    tablet: { color: '#352040' },
    mobile: { 'background-color': '#f6ede3' },
  })
  await expect(text).toHaveCSS('color', 'rgb(119, 119, 119)')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
})

test('畫布試色量測成品背景並標示需要人工核對的漸層', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'plain-container',
          type: 'container',
          tagName: 'div',
          children: [
            {
              id: 'plain-ink',
              type: 'text',
              tagName: 'p',
              content: 'Plain text',
              style: { color: '#000' },
            },
          ],
        },
        {
          id: 'complex-container',
          type: 'container',
          tagName: 'div',
          style: { 'background-image': 'linear-gradient(white, #aabbcc)' },
          children: [
            {
              id: 'gradient-ink',
              type: 'text',
              tagName: 'p',
              content: 'Gradient text',
              style: { color: '#000' },
            },
          ],
        },
      ],
    })
    engine.select('plain-ink')
  })
  const panel = page.getByRole('group', { name: 'Adjust text color', exact: true })
  const contrast = panel.locator('.sigil-appearance-contrast')
  async function editColor() {
    await button(page, 'Search commands').tap()
    const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
    await palette.getByRole('combobox').fill('Adjust text color')
    await palette.getByRole('option', { name: 'Adjust text color', exact: true }).tap()
  }
  await editColor()
  await expect(contrast).toHaveText('Original contrast 21:1 · Minimum 4.5:1 · Meets target')
  const field = panel.getByRole('textbox', { name: 'Text color', exact: true })
  await field.fill('#000000')
  await field.fill('#aaaaaa')
  await expect(contrast).toHaveText('Preview contrast 2.32:1 · Minimum 4.5:1 · Needs adjustment')
  const suggestion = button(panel, 'Preview passing color #767676')
  await suggestion.tap()
  await expect(contrast).toContainText('Preview contrast 4.54:1')
  await expect(suggestion).toBeHidden()
  await button(panel, 'Cancel').tap()
  await expect(page.locator('.sigil-appearance-contrast-source')).toHaveCount(0)
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.select('gradient-ink')
  })
  await editColor()
  await expect(contrast).toHaveText('Manual review · Image or gradient background')
  await panel.getByRole('textbox', { name: 'Text color', exact: true }).fill('#444')
  await expect(contrast).toHaveText('Manual review · Image or gradient background')
  await expect(panel.getByRole('button', { name: /Preview passing color/ })).toHaveCount(0)
  await button(panel, 'Cancel').tap()
  await expect(page.locator('.sigil-appearance-contrast-source')).toHaveCount(0)
  expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
})
