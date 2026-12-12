import { expect, test, type Locator } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

// Trace actions without injecting snapshot scripts into the scriptless preview frames.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const jumpPage: SigilDoc = {
  version: 1,
  root: {
    id: 'quick-layer-page',
    type: 'section',
    children: [
      {
        id: 'morning',
        type: 'section',
        name: '上午場',
        style: { 'min-height': '1100px' },
        children: [
          {
            id: 'morning-register',
            type: 'text',
            tagName: 'p',
            name: '報名資訊',
            content: '預約早場',
          },
        ],
      },
      {
        id: 'afternoon',
        type: 'section',
        name: '下午場',
        children: [
          {
            id: 'afternoon-register',
            type: 'text',
            tagName: 'p',
            name: '報名資訊',
            attributes: { id: 'afternoon-signup' },
            content: '預約晚場',
          },
        ],
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? 'SDK workspace swatches at 320 px' : 'Studio workspace swatches', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 760 }, hasTouch: touch })

    test('manages workspace swatches from an empty page', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.addInitScript((sdk) => {
        if (!sdk) {
          localStorage.setItem(
            'sigil-demo-activity-v1',
            JSON.stringify({ version: 1, root: { id: 'swatch-workshop', type: 'section' } }),
          )
        }
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: async (value: string) => {
              if (sdk) throw new Error('Clipboard unavailable')
              sessionStorage.setItem('workspace-swatch-copy', value)
            },
          },
        })
      }, touch)
      await page.goto(
        touch ? '/fixtures/viewport-sdk.html?sections&color-pin-scope=manager-test' : '/activity/',
      )
      const prepareBlank = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children: [] })
          engine.select(null)
        })
      if (touch) await prepareBlank()
      const lang = (en: string, zh: string) => (touch ? en : zh)
      const entry = page.getByRole('button', {
        name: lang('Search commands', '搜尋指令'),
        exact: true,
      })
      const commands = page.getByRole('dialog', {
        name: lang('Command palette', '指令面板'),
        exact: true,
      })
      const manager = page.getByRole('dialog', {
        name: lang('Workspace swatches', '工作區色票'),
        exact: true,
      })
      const use = (control: Locator) =>
        touch ? control.tap({ timeout: 10_000 }) : control.press('Enter', { timeout: 10_000 })
      const button = (en: string, zh: string) =>
        manager.getByRole('button', { name: lang(en, zh), exact: true })
      const guide = page.getByRole('region', { name: lang('Start your page', '開始編排頁面') })
      async function openManager() {
        await use(entry)
        const name = lang('Manage workspace swatches', '管理工作區色票')
        await commands.getByRole('combobox').fill(name)
        const command = commands.getByRole('option', { name, exact: true })
        await expect(command).toBeEnabled()
        await use(command)
        await expect(manager).toBeVisible()
      }
      await expect(guide).toBeVisible()
      await openManager()
      const newColor = manager.getByRole('textbox', {
        name: lang('New CSS color', '新增 CSS 色值'),
        exact: true,
      })
      await expect(newColor).toBeFocused()
      await expect(
        manager.getByText(lang('No pinned swatches yet.', '尚未釘選色彩。')),
      ).toBeVisible()
      const pin = button('Pin current color', '釘選目前色彩')
      await newColor.fill('var(--brand)')
      await expect(pin).toBeDisabled()
      await newColor.fill('#245c6f')
      if (touch) await use(pin)
      else await newColor.press('Enter')
      await expect(button('Copy color #245c6f', '複製色值 #245c6f')).toBeFocused()
      await use(button('Name swatch #245c6f', '命名色票 #245c6f'))
      const nameField = manager.getByRole('textbox', {
        name: lang('Swatch name for #245c6f', '#245c6f 的色票名稱'),
        exact: true,
      })
      await nameField.fill('Tide Blue')
      await use(button('Save name', '儲存名稱'))
      const transfer = button('Import or copy swatches', '匯入或複製色票')
      await use(transfer)
      const paste = manager.getByRole('textbox', {
        name: lang('Paste swatches', '貼上色票'),
        exact: true,
      })
      await paste.fill('珊瑚\t#d46145')
      await use(button('Import swatches', '匯入色票'))
      await use(transfer)

      const search = manager.getByRole('searchbox', {
        name: lang('Search pinned swatches', '搜尋已釘選色彩'),
        exact: true,
      })
      await search.fill('no match')
      await expect(
        manager.getByText(lang('No swatch names or colors match.', '找不到相符的色票名稱或色值。')),
      ).toBeVisible()
      await search.fill('tide 245')
      const chosen = button('Copy color Tide Blue · #245c6f', '複製色值 Tide Blue · #245c6f')
      const accent = button('Copy color 珊瑚 · #d46145', '複製色值 珊瑚 · #d46145')
      await expect(chosen).toBeVisible()
      await expect(accent).toBeHidden()
      await expect(manager.getByText(lang('1 of 2 swatches', '顯示 1 / 2 色'))).toBeVisible()
      await search.fill('')
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('workspace-swatches-320.png') })
      await use(chosen)
      if (touch) {
        const manual = manager.getByRole('textbox', { name: 'Color value', exact: true })
        await expect(manual).toBeFocused()
        await expect(manual).toHaveValue('#245c6f')
        expect(await manual.evaluate((input: HTMLInputElement) => input.selectionEnd)).toBe(7)
      } else {
        await expect(manager.getByText('已複製 #245c6f。')).toBeVisible()
        expect(await page.evaluate(() => sessionStorage.getItem('workspace-swatch-copy'))).toBe(
          '#245c6f',
        )
      }
      await use(button('Unpin 珊瑚 · #d46145', '取消釘選 珊瑚 · #d46145'))
      await expect(accent).toHaveCount(0)
      if (touch) await use(button('Close', '關閉'))
      else await page.keyboard.press('Escape')
      await expect(manager).toBeHidden()
      await expect(entry).toBeFocused()
      await expect(guide).toBeVisible()

      await page.reload()
      if (touch) await prepareBlank()
      await expect(guide).toBeVisible()
      await openManager()
      await expect(search).toBeFocused()
      await expect(chosen).toBeVisible()
      await expect(accent).toHaveCount(0)
      await use(button('Close', '關閉'))
      expect(errors).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px swatch contrast' : 'Desktop swatch contrast', () => {
    test.use({ viewport: { width: touch ? 320 : 1280, height: 760 }, hasTouch: touch })

    test('checks workspace color contrast and pins a passing color', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?color-pin-scope=contrast-pair')
      const use = (target: Locator) => (touch ? target.tap() : target.press('Enter'))
      await use(page.getByRole('button', { name: 'Search commands', exact: true }))
      const commands = page.getByRole('dialog', { name: 'Command palette', exact: true })
      await commands.getByRole('combobox').fill('Manage workspace swatches')
      await use(commands.getByRole('option', { name: 'Manage workspace swatches', exact: true }))
      const manager = page.getByRole('dialog', { name: 'Workspace swatches', exact: true })
      await use(manager.getByRole('button', { name: 'Import or copy swatches', exact: true }))
      await manager
        .getByRole('textbox', { name: 'Paste swatches', exact: true })
        .fill('Fog\t#777777\nPorcelain\t#ffffff\nGlass\trgba(255, 255, 255, 0.5)')
      await use(manager.getByRole('button', { name: 'Import swatches', exact: true }))
      const open = manager.getByRole('button', { name: 'Check color contrast', exact: true })
      await use(open)
      const comparison = manager.getByRole('region', { name: 'Check color contrast', exact: true })
      const text = comparison.getByRole('combobox', { name: 'Text color', exact: true })
      const fill = comparison.getByRole('combobox', { name: 'Background color', exact: true })
      await expect(text).toBeFocused()
      await expect(comparison.getByText('21:1', { exact: true })).toBeVisible()
      await text.selectOption({ label: 'Fog · #777777' })
      await expect(comparison.getByText('4.47:1', { exact: true })).toBeVisible()
      await expect(comparison.getByText('Body text falls short of 4.5:1')).toBeVisible()
      await expect(comparison.getByText('Large text passes (minimum 3:1)')).toBeVisible()
      const swap = comparison.getByRole('button', { name: 'Swap colors', exact: true })
      await use(swap)
      await expect(text).toHaveValue('#ffffff')
      await expect(fill).toHaveValue('#777777')
      await use(swap)
      const tryFill = comparison.getByRole('button', {
        name: 'Try background color #060606',
        exact: true,
      })
      const restore = comparison.getByRole('button', {
        name: 'Restore colors before trial',
        exact: true,
      })
      if (touch && info.project.name === 'chromium') {
        await tryFill.scrollIntoViewIfNeeded()
        await page.screenshot({ path: info.outputPath('swatch-contrast-320.png') })
      }
      await use(tryFill)
      await expect(restore).toBeFocused()
      await expect(text).toHaveValue('#777777')
      await expect(
        comparison.getByRole('textbox', { name: 'Custom background color' }),
      ).toHaveValue('#060606')
      await expect(comparison.getByText('4.52:1', { exact: true })).toBeVisible()
      await expect(comparison.getByText('Body text passes (minimum 4.5:1)')).toBeVisible()
      await use(restore)
      await expect(tryFill).toBeFocused()
      await expect(fill).toHaveValue('#ffffff')
      await expect(comparison.getByText('4.47:1', { exact: true })).toBeVisible()
      await use(comparison.getByRole('button', { name: 'Try text color #767676', exact: true }))
      await expect(comparison.getByText('4.54:1', { exact: true })).toBeVisible()
      await expect(comparison.getByText('Body text passes (minimum 4.5:1)')).toBeVisible()
      await use(comparison.getByRole('button', { name: 'Pin text color', exact: true }))
      await expect(comparison.getByText('Pinned text color #767676.')).toBeVisible()

      const custom = comparison.getByRole('textbox', { name: 'Custom text color', exact: true })
      await custom.fill('var(--theme-text)')
      await expect(comparison.getByText('Enter two valid fixed CSS colors.')).toBeVisible()
      await expect(comparison.getByText('4.54:1', { exact: true })).toHaveCount(0)
      await custom.fill('black')
      const glass = 'Glass · rgba(255, 255, 255, 0.5)'
      await fill.selectOption({ label: glass })
      const backdrop = comparison.getByRole('combobox', { name: 'Backdrop', exact: true })
      await expect(backdrop).toHaveValue('white')
      await expect(comparison.getByText('21:1', { exact: true })).toBeVisible()
      await backdrop.selectOption('black')
      await expect(comparison.getByText('5.28:1', { exact: true })).toBeVisible()
      await custom.fill('rgba(0, 0, 0, 0.5)')
      await expect(comparison.getByText('2.61:1', { exact: true })).toBeVisible()
      await expect(comparison.getByText('Body text falls short of 4.5:1')).toBeVisible()
      await expect(comparison.getByText('Large text falls short of 3:1')).toBeVisible()

      await expect(
        comparison.getByRole('button', { name: /^Try (?:opaque )?background color/ }),
      ).toHaveCount(0)
      await use(comparison.getByRole('button', { name: 'Back to swatches', exact: true }))
      await expect(open).toBeFocused()
      await expect(
        manager.getByRole('button', { name: 'Copy color #767676', exact: true }),
      ).toBeVisible()
      await use(open)
      await expect(backdrop).toHaveValue('black')
      await expect(fill.locator('option:checked')).toHaveText(glass)

      await custom.fill('black')
      await fill.selectOption('')
      const customFill = comparison.getByRole('textbox', { name: 'Custom background color' })
      await customFill.fill('rgba(0, 0, 0, 0.6)')
      await backdrop.selectOption('white')
      await use(
        comparison.getByRole('button', {
          name: 'Try background color rgb(24 24 24 / 0.6)',
          exact: true,
        }),
      )
      await expect(customFill).toHaveValue('rgb(24 24 24 / 0.6)')
      await expect(custom).toHaveValue('black')
      await expect(backdrop).toHaveValue('white')
      await expect(comparison.getByText('Body text passes (minimum 4.5:1)')).toBeVisible()
      await use(restore)
      await expect(customFill).toHaveValue('rgba(0, 0, 0, 0.6)')

      await custom.fill('#eeeeee')
      await customFill.fill('rgba(255, 255, 255, 0.1)')
      await use(
        comparison.getByRole('button', {
          name: 'Try opaque background color #6c6c6c',
          exact: true,
        }),
      )
      await expect(custom).toHaveValue('#eeeeee')
      await expect(customFill).toHaveValue('#6c6c6c')
      await expect(backdrop).toBeHidden()
      await use(restore)
      await expect(customFill).toHaveValue('rgba(255, 255, 255, 0.1)')
      await expect(backdrop).toHaveValue('white')
      await use(manager.getByRole('button', { name: 'Close', exact: true }))
      expect(errors).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px swatch application' : 'Desktop swatch application', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 800 }, hasTouch: touch })

    test('previews and applies a color pair on one device with one undo', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const device = touch ? 'Mobile' : 'Tablet'
      const layer = touch ? 'mobile' : 'tablet'
      const otherLayer = touch ? 'tablet' : 'mobile'
      const use = (control: Locator) =>
        touch ? control.tap({ timeout: 10_000 }) : control.press('Enter', { timeout: 10_000 })
      const selectHeading = () =>
        page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('heading'),
        )
      const readDoc = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          style: { color: '#183048', 'background-color': '#f3efe8' },
          responsiveStyles: {
            tablet: { color: '#777777', 'background-color': '#eeeeee', 'font-size': '22px' },
            mobile: { color: '#777777', 'background-color': '#eeeeee', 'font-size': '20px' },
          },
        })
      })
      await use(page.getByRole('button', { name: device, exact: true }))
      await selectHeading()
      const before = await readDoc()
      const heading = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
      await expect(heading).toHaveCSS('color', 'rgb(119, 119, 119)')
      const entry = page.getByRole('button', { name: 'Search commands', exact: true })
      await use(entry)
      const commands = page.getByRole('dialog', { name: 'Command palette', exact: true })
      await commands.getByRole('combobox').fill('Manage workspace swatches')
      await use(commands.getByRole('option', { name: 'Manage workspace swatches', exact: true }))
      const swatches = page.getByRole('dialog', { name: 'Workspace swatches', exact: true })
      await use(swatches.getByRole('button', { name: 'Check color contrast', exact: true }))
      const contrast = swatches.getByRole('region', { name: 'Check color contrast', exact: true })
      await contrast.getByRole('combobox', { name: 'Text color', exact: true }).selectOption('')
      await contrast
        .getByRole('textbox', { name: 'Custom text color', exact: true })
        .fill('#245c6f')
      await contrast
        .getByRole('combobox', { name: 'Background color', exact: true })
        .selectOption('')
      await contrast
        .getByRole('textbox', { name: 'Custom background color', exact: true })
        .fill('#ffe4cf')
      const previewEntry = contrast.getByRole('button', {
        name: 'Preview on selected component',
        exact: true,
      })
      await use(previewEntry)
      const preview = swatches.getByRole('region', {
        name: 'Preview color application',
        exact: true,
      })
      const sample = preview.frameLocator('iframe').locator('[data-sigil-id="heading"]')
      const apply = preview.getByRole('button', { name: 'Apply colors', exact: true })
      await expect(preview.getByText(`Workshop agenda · ${device}`, { exact: true })).toBeVisible()
      if (!touch)
        await expect(
          preview.getByText('Mobile inherits tablet colors it does not override.'),
        ).toBeVisible()
      await expect(apply).toBeEnabled()
      await expect(sample).toHaveCSS('color', 'rgb(36, 92, 111)')
      await expect(sample).toHaveCSS('background-color', 'rgb(255, 228, 207)')
      await expect(heading).toHaveCSS('color', 'rgb(119, 119, 119)')
      expect(await readDoc()).toEqual(before)
      await use(preview.getByRole('button', { name: 'Before', exact: true }))
      await expect(sample).toHaveCSS('color', 'rgb(119, 119, 119)')
      await expect(apply).toBeDisabled()
      await use(preview.getByRole('button', { name: 'After', exact: true }))
      const background = preview.getByRole('checkbox', { name: 'Background color · #ffe4cf' })
      if (touch) await background.tap()
      else await background.press('Space')
      await expect(sample).toHaveCSS('background-color', 'rgb(238, 238, 238)')
      if (touch) await background.tap()
      else await background.press('Space')
      await expect(sample).toHaveCSS('background-color', 'rgb(255, 228, 207)')
      if (touch && info.project.name === 'chromium') {
        await apply.scrollIntoViewIfNeeded()
        await page.screenshot({ path: info.outputPath('apply-color-pair-320.png') })
      }
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select(null),
      )
      await expect(apply).toBeDisabled()
      await expect(
        preview.getByText('The component or device changed.', { exact: false }),
      ).toBeVisible()
      expect(await readDoc()).toEqual(before)
      await use(preview.getByRole('button', { name: 'Back to contrast check', exact: true }))
      await selectHeading()
      await use(previewEntry)
      await expect(apply).toBeEnabled()
      await use(apply)
      await expect(swatches).toBeHidden()
      await expect(entry).toBeFocused()
      await expect(heading).toHaveCSS('color', 'rgb(36, 92, 111)')
      await expect(heading).toHaveCSS('background-color', 'rgb(255, 228, 207)')
      const after = await readDoc()
      const updated = after.root.children!.find(({ id }) => id === 'heading')!
      const original = before.root.children!.find(({ id }) => id === 'heading')!
      expect(updated.style).toEqual(original.style)
      expect(updated.responsiveStyles?.[otherLayer]).toEqual(
        original.responsiveStyles?.[otherLayer],
      )
      expect(updated.responsiveStyles?.[layer]).toEqual({
        ...original.responsiveStyles?.[layer],
        color: '#245c6f',
        'background-color': '#ffe4cf',
      })
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await readDoc()).toEqual(before)
      await expect(heading).toHaveCSS('color', 'rgb(119, 119, 119)')
      expect(errors).toEqual([])
    })
  })
}

test('swatch application preserves a higher priority color declaration', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('heading', { style: { 'background-color': '#eeeeee' } })
    engine.select('heading')
  })
  const heading = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
  await heading.evaluate((el) => {
    const style = el.ownerDocument.createElement('style')
    style.textContent = '[data-sigil-id="heading"] { color: #442255 !important; }'
    el.ownerDocument.head.append(style)
  })
  await expect(heading).toHaveCSS('color', 'rgb(68, 34, 85)')
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const commands = page.getByRole('dialog', { name: 'Command palette', exact: true })
  await commands.getByRole('combobox').fill('Manage workspace swatches')
  await commands
    .getByRole('option', { name: 'Manage workspace swatches', exact: true })
    .press('Enter')
  const swatches = page.getByRole('dialog', { name: 'Workspace swatches', exact: true })
  await swatches.getByRole('button', { name: 'Check color contrast', exact: true }).press('Enter')
  await swatches
    .getByRole('button', { name: 'Preview on selected component', exact: true })
    .press('Enter')
  const preview = swatches.getByRole('region', { name: 'Preview color application', exact: true })
  const foreground = preview.getByRole('checkbox', {
    name: 'Text color · #000000 · Color cannot be applied',
  })
  await expect(foreground).toBeDisabled()
  await expect(foreground).not.toBeChecked()
  const sample = preview.frameLocator('iframe').locator('[data-sigil-id="heading"]')
  await expect(sample).toHaveCSS('color', 'rgb(68, 34, 85)')
  await expect(sample).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await preview.getByRole('button', { name: 'Apply colors', exact: true }).press('Enter')
  await expect(swatches).toBeHidden()
  await expect(heading).toHaveCSS('color', 'rgb(68, 34, 85)')
  await expect(heading).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px saved color pairs' : 'Desktop saved color pairs', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 800 }, hasTouch: touch })

    test('saves and restores named color pairs with their backdrop', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&color-pin-scope=saved-pair-test')
      const use = (control: Locator) =>
        touch ? control.tap({ timeout: 10_000 }) : control.press('Enter', { timeout: 10_000 })
      const entry = page.getByRole('button', { name: 'Search commands', exact: true })
      const commands = page.getByRole('dialog', { name: 'Command palette', exact: true })
      const swatches = page.getByRole('dialog', { name: 'Workspace swatches', exact: true })
      const contrast = swatches.getByRole('region', { name: 'Check color contrast', exact: true })
      const library = swatches.getByRole('region', { name: 'Saved color pairs', exact: true })
      const text = contrast.getByRole('combobox', { name: 'Text color', exact: true })
      const fill = contrast.getByRole('combobox', { name: 'Background color', exact: true })
      const foreground = contrast.getByRole('textbox', { name: 'Custom text color', exact: true })
      const background = contrast.getByRole('textbox', {
        name: 'Custom background color',
        exact: true,
      })
      const backdrop = contrast.getByRole('combobox', { name: 'Backdrop', exact: true })
      const pairs = contrast.getByRole('button', { name: 'Color pairs', exact: true })
      const goBack = library.getByRole('button', { name: 'Back', exact: true })
      const name = library.getByRole('textbox', { name: 'Color pair name', exact: true })
      const save = library.getByRole('button', { name: 'Save color pair', exact: true })
      const readDoc = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
      const before = await readDoc()

      async function openSwatches() {
        await use(entry)
        await commands.getByRole('combobox').fill('Manage workspace swatches')
        await use(commands.getByRole('option', { name: 'Manage workspace swatches', exact: true }))
      }
      await openSwatches()
      await use(swatches.getByRole('button', { name: 'Check color contrast', exact: true }))
      await text.selectOption('')
      await foreground.fill('#173b54')
      await fill.selectOption('')
      await background.fill('rgba(255, 255, 255, 0.45)')
      await backdrop.selectOption('black')
      const ratio = contrast.locator('.sigil-swatch-contrast-ratio')
      await expect(ratio).toHaveText(/^\d+(?:\.\d+)?:1$/)
      const expectedRatio = await ratio.textContent()
      await use(pairs)
      await expect(name).toBeFocused()
      await expect(save).toBeDisabled()
      await name.fill('Tide notes')
      await use(save)
      await expect(library.getByText('This pair is saved as Tide notes.')).toBeVisible()
      await expect(save).toBeHidden()
      await use(goBack)
      await expect(pairs).toBeFocused()
      await expect(backdrop).toHaveValue('black')
      await foreground.fill('#492214')
      await background.fill('#f6dcab')
      await use(pairs)
      await name.fill('Sandstone')
      await use(save)
      await expect(library.getByText('This pair is saved as Sandstone.')).toBeVisible()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('saved-color-pairs-320.png') })
      await use(swatches.getByRole('button', { name: 'Close', exact: true }))

      await page.reload()
      await openSwatches()
      await use(swatches.getByRole('button', { name: 'Saved color pairs', exact: true }))
      const oldName = library.getByRole('button', { name: /^Rename Tide notes/ })
      await use(oldName)
      const rename = library.getByRole('textbox', { name: 'New color pair name', exact: true })
      await expect(rename).toBeFocused()
      await rename.fill('Coastal ink')
      await use(library.getByRole('button', { name: 'Save name', exact: true }))
      await expect(library.getByRole('button', { name: /^Rename Coastal ink/ })).toBeFocused()
      const remove = library.getByRole('button', { name: /^Remove Sandstone/ })
      await use(remove)
      await use(library.getByRole('button', { name: 'Cancel', exact: true }))
      await expect(remove).toBeFocused()
      await use(remove)
      await use(library.getByRole('button', { name: 'Remove color pair', exact: true }))
      await expect(remove).toHaveCount(0)
      await use(library.getByRole('button', { name: /^Open Coastal ink/ }))
      await expect(foreground).toHaveValue('#173b54')
      await expect(background).toHaveValue('rgba(255, 255, 255, 0.45)')
      await expect(backdrop).toHaveValue('black')
      await expect(ratio).toHaveText(expectedRatio!)
      await expect(contrast.getByText('Opened color pair Coastal ink.')).toBeVisible()
      await use(pairs)
      await expect(library.getByText('This pair is saved as Coastal ink.')).toBeVisible()
      await expect(library.getByRole('button', { name: /^Open Sandstone/ })).toHaveCount(0)
      expect(await readDoc()).toEqual(before)
      expect(errors).toEqual([])
    })
  })
}

test('Studio 從工作區配色檢查按 Esc 返回色票與指令入口', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const entry = page.getByRole('button', { name: '搜尋指令', exact: true })
  await entry.press('Enter')
  const commands = page.getByRole('dialog', { name: '指令面板', exact: true })
  await commands.getByRole('combobox').fill('管理工作區色票')
  await commands.getByRole('option', { name: '管理工作區色票', exact: true }).press('Enter')
  const manager = page.getByRole('dialog', { name: '工作區色票', exact: true })
  const open = manager.getByRole('button', { name: '檢查配色對比', exact: true })
  await open.press('Enter')
  const panel = manager.getByRole('region', { name: '檢查配色對比', exact: true })
  await expect(panel.getByText('21:1', { exact: true })).toBeVisible()
  await expect(panel.getByText('一般文字達標（最低 4.5:1）')).toBeVisible()
  await panel.getByRole('button', { name: '返回色票', exact: true }).focus()
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await expect(open).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(manager).toBeHidden()
  await expect(entry).toBeFocused()
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? 'SDK 窄版指令提示' : 'Studio 指令提示', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 740 }, hasTouch: touch })
    test('搜尋貼上會說明剪貼簿條件，複製後即可執行', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      if (touch) {
        await page.goto('/fixtures/viewport-sdk.html?sections')
        await page.evaluate((doc) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children: doc.root.children })
        }, jumpPage)
      } else {
        await page.addInitScript((doc) => {
          localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
        }, jumpPage)
        await page.goto('/activity/')
      }
      const use = (target: Locator) => (touch ? target.tap() : target.click())
      const entry = page.getByRole('button', {
        name: touch ? 'Search commands' : '搜尋指令',
        exact: true,
      })
      const dialog = page.getByRole('dialog', { name: touch ? 'Command palette' : '指令面板' })
      const input = dialog.getByRole('combobox')
      const paste = dialog.getByRole('option', { name: touch ? 'Paste' : '貼上', exact: true })
      const hint = touch ? 'Copy a component in the editor first.' : '先在編輯器複製一個元件。'
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const copies = canvas.getByText('預約晚場', { exact: true })
      await use(entry)
      await expect(paste).toHaveCount(0)
      await input.fill('paste')
      await expect(paste).toBeDisabled()
      await expect(paste).toHaveAccessibleDescription(new RegExp(hint))
      await expect(dialog.getByRole('status')).toContainText(hint)
      await input.press('Enter')
      await expect(dialog).toBeVisible()
      await expect(copies).toHaveCount(1)
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('command-prerequisite-320.png') })

      await input.fill('@#afternoon-signup')
      await use(dialog.getByRole('option', { name: '報名資訊', exact: true }))
      await expect(canvas.locator('[data-sigil-id="afternoon-register"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await use(entry)
      await input.fill('copy')
      await use(dialog.getByRole('option', { name: touch ? 'Copy' : '複製', exact: true }))
      await use(entry)
      await input.fill('paste')
      await expect(paste).toBeEnabled()
      await expect(paste).not.toHaveAccessibleDescription(new RegExp(hint))
      if (touch) await paste.tap()
      else await input.press('Enter')
      await expect(dialog).toBeHidden()
      await expect(copies).toHaveCount(2)

      await use(entry)
      const helpTitle = touch ? 'Keyboard shortcuts' : '快捷鍵'
      const help = page.getByRole('dialog', { name: helpTitle, exact: true })
      await input.fill(helpTitle)
      await use(dialog.getByRole('option', { name: helpTitle, exact: true }))
      await use(help.getByRole('button', { name: touch ? 'Customize shortcuts' : '自訂快捷鍵' }))
      await help.getByRole('searchbox').fill(touch ? 'Paste' : '貼上')
      await use(
        help.getByRole('button', {
          name: touch ? 'Add shortcut for Paste' : '新增「貼上」的快捷鍵',
          exact: true,
        }),
      )
      await help.getByRole('textbox').press('ControlOrMeta+Alt+y')
      await use(
        help.getByRole('button', { name: touch ? 'Save shortcut' : '儲存快捷鍵', exact: true }),
      )
      await use(help.getByRole('button', { name: touch ? 'Close' : '關閉', exact: true }))
      await page.locator('.sigil-canvas-overlay').press('ControlOrMeta+Alt+y')
      await expect(copies).toHaveCount(3)
      expect(errors).toEqual([])
    })
  })
}

test('Studio 從指令面板暫覽並確認同名圖層', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 820 })
  const errors = await prepareDemo(page)
  await page.addInitScript((doc) => {
    localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
  }, jumpPage)
  await page.goto('/activity/')
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const target = canvas.locator('#afternoon-signup')
  const marker = canvas.locator('[data-sigil-layer-preview]')
  const selected = canvas.locator('[data-sigil-selected="1"]')
  const scrollY = () => target.evaluate((el) => el.ownerDocument.defaultView!.scrollY)
  await expect(target).toBeAttached()
  await target.evaluate((el) => el.ownerDocument.defaultView!.scrollTo(0, 110))
  await expect.poll(scrollY).toBe(110)
  await expect(target).not.toBeInViewport()
  const before = await scrollY()
  await page.getByRole('button', { name: '搜尋指令', exact: true }).focus()
  await page.keyboard.press('Control+k')
  const dialog = page.getByRole('dialog', { name: '指令面板' })
  await expect(dialog).toBeVisible()
  const input = dialog.locator('input[role="combobox"]')
  await input.fill('@報名資訊')
  await expect(dialog.getByRole('button', { name: '圖層', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(input).toHaveAccessibleName('搜尋圖層')
  const results = dialog.getByRole('option', { name: '報名資訊', exact: true })
  await expect(results).toHaveCount(2)
  await expect(results.nth(0)).toHaveAccessibleDescription('上午場')
  await expect(results.nth(1)).toHaveAccessibleDescription('下午場 · #afternoon-signup')
  await input.press('ArrowDown')
  await expect(results.nth(1)).toHaveAttribute('aria-selected', 'true')
  const preview = page.getByRole('dialog', { name: '報名資訊', exact: true })
  await input.press('Alt+Enter')
  await expect(preview.getByRole('button', { name: '返回結果' })).toBeFocused()
  await expect(marker).toHaveAttribute('data-sigil-id', 'afternoon-register')
  await expect(selected).toHaveCount(0)
  await expect(target).toBeInViewport()
  await expect.poll(scrollY).toBeGreaterThan(before)
  const navigation = preview.getByRole('group', { name: '預覽結果' })
  await expect(navigation).toContainText('第 2／2 個')
  await expect(navigation.getByRole('button', { name: '下一個' })).toBeDisabled()
  await page.keyboard.press('ArrowUp')
  await expect(marker).toHaveAttribute('data-sigil-id', 'morning-register')
  await expect(navigation).toContainText('第 1／2 個')
  await expect(navigation.getByRole('button', { name: '上一個' })).toBeDisabled()
  await expect(selected).toHaveCount(0)
  await page.keyboard.press('ArrowDown')
  await expect(marker).toHaveAttribute('data-sigil-id', 'afternoon-register')
  await page.keyboard.press('Escape')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('報名資訊')
  await expect(results.nth(1)).toHaveAttribute('aria-selected', 'true')
  await expect(marker).toHaveCount(0)
  await expect.poll(scrollY).toBe(before)
  await input.press('Alt+Enter')
  await preview.getByRole('button', { name: '選取圖層' }).press('Enter')
  await expect(dialog).toBeHidden()
  await expect(preview).toBeHidden()
  await expect(marker).toHaveCount(0)
  await expect(target).toHaveAttribute('data-sigil-selected', '1')
  await expect(target).toBeInViewport()
  await page.getByRole('button', { name: '搜尋指令', exact: true }).click()
  await dialog.getByRole('button', { name: '最近搜尋', exact: true }).click()
  await dialog.getByRole('button', { name: '報名資訊 圖層', exact: true }).click()
  await expect(input).toHaveAccessibleName('搜尋圖層')
  await expect(input).toHaveValue('報名資訊')
  await expect(results.nth(1)).toHaveAttribute('aria-selected', 'true')
  await input.press('Escape')
  await expect(dialog).toBeHidden()
  expect(errors).toEqual([])
})

test.describe('320 px 圖層快速定位', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })
  test('SDK 以觸控暫覽同名結果並確認選取', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate((doc) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, { children: doc.root.children })
    }, jumpPage)
    const entry = page.getByRole('button', { name: 'Search commands', exact: true })
    await entry.tap()
    const dialog = page.getByRole('dialog', { name: 'Command palette', exact: true })
    await dialog.getByRole('button', { name: 'Layers', exact: true }).tap()
    await expect(dialog.getByRole('status')).toHaveText('Search by layer name, text, or #anchor')
    const input = dialog.getByRole('combobox', { name: 'Search layers', exact: true })
    await expect(input).toBeFocused()
    await input.fill('預約晚場')
    const result = dialog.getByRole('option', { name: '報名資訊', exact: true })
    await expect(result).toHaveAccessibleDescription('下午場 · #afternoon-signup')
    await input.fill('#afternoon-signup')
    await expect(dialog.getByRole('status')).toHaveText('1 layer')
    await expect(result).toBeVisible()
    await input.fill('報名資訊')
    await expect(result).toHaveCount(2)
    await dialog.getByRole('button', { name: 'Preview location' }).tap()
    await result.nth(0).tap()
    const preview = page.getByRole('dialog', { name: '報名資訊', exact: true })
    const target = page.frameLocator('.sigil-canvas-iframe').locator('#afternoon-signup')
    const navigation = preview.getByRole('group', { name: 'Preview results' })
    await expect(navigation.getByRole('button', { name: 'Previous' })).toBeDisabled()
    await navigation.getByRole('button', { name: 'Next' }).tap()
    await expect(navigation).toContainText('2 of 2')
    await expect(navigation.getByRole('button', { name: 'Next' })).toBeDisabled()
    await expect(preview).toHaveAccessibleDescription('下午場 · #afternoon-signup')
    await expect(target).toHaveAttribute('data-sigil-layer-preview', '')
    await expect(target).not.toHaveAttribute('data-sigil-selected', '1')
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('palette-layer-preview-browse-320.png') })
    await preview.getByRole('button', { name: 'Back to results' }).tap()
    await expect(input).toHaveValue('報名資訊')
    await expect(result.nth(1)).toHaveAttribute('aria-selected', 'true')
    await expect(target).not.toHaveAttribute('data-sigil-layer-preview')
    await result.nth(1).tap()
    await preview.getByRole('button', { name: 'Select layer' }).tap()
    await expect(dialog).toBeHidden()
    await expect(preview).toBeHidden()
    await expect(target).toHaveAttribute('data-sigil-selected', '1')
    await expect(target).toBeInViewport()
    expect(errors).toEqual([])
  })
})

test('searches for a block from the canvas, previews it, then inserts from batch review', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/fixtures/viewport-sdk.html?sections&batch-blocks')
  const canvas = page.frameLocator('iframe[title="Canvas"]')
  const heading = canvas.getByRole('heading', { name: 'Morning session', exact: true })
  await expect(heading).toBeVisible()
  await page.evaluate(() => {
    const sdk = (window as unknown as { __sigil: SigilEditor }).__sigil
    sdk.engine.select('session-0')
    return sdk.runCommand('canvas-focus')
  })
  const library = page.locator('.sigil-sdk-blocks')
  await expect(library).toBeHidden()
  const toolbar = page.getByRole('button', { name: 'Search commands', exact: true })
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  const query = palette.getByRole('combobox', { name: 'Search commands' })
  const result = palette.getByRole('option', { name: 'Preview Note', exact: true })
  const preview = page.getByRole('dialog', { name: 'Block preview' })
  const batch = page.locator('.sigil-block-batch-dialog')
  const snapshot = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.getTree())
  const before = await snapshot()
  await toolbar.press('Enter')
  await expect(result).toHaveCount(0)
  const purpose = palette.getByRole('button', { name: 'Filter by purpose', exact: true })
  await purpose.press('Enter')
  await palette.getByRole('button', { name: /^Blocks and media \(/ }).press('Enter')
  await expect(query).toHaveValue('')
  await expect(result).toBeVisible()
  await query.fill('block')
  await expect(result).toBeVisible()
  await result.click()
  await expect(preview.getByText('Insert after Morning session', { exact: true })).toBeVisible()
  const position = preview.getByRole('combobox', { name: 'Insertion position' })
  await position.selectOption('before')
  await preview.getByRole('button', { name: 'Tablet', exact: true }).press('Enter')
  await preview.getByRole('button', { name: 'Next result', exact: true }).press('Enter')
  await expect(preview).toHaveAccessibleDescription(/^Reminder/)
  await expect(preview.getByText('Insert before Morning session', { exact: true })).toBeVisible()
  await expect(position).toHaveValue('before')
  await expect(preview.locator('iframe')).toHaveCSS('width', '768px')
  expect(await snapshot()).toEqual(before)
  await preview.getByRole('button', { name: 'Back to search results', exact: true }).press('Enter')
  const reminder = palette.getByRole('option', { name: 'Preview Reminder', exact: true })
  await expect(query).toBeFocused()
  await expect(query).toHaveValue('block')
  await expect(purpose).toHaveText('Blocks and media')
  await expect(reminder).toHaveAttribute('aria-selected', 'true')
  await expect(reminder).toBeInViewport({ ratio: 1 })
  if (info.project.name === 'chromium')
    await page.screenshot({
      path: info.outputPath('block-search-restored-320.png'),
      animations: 'disabled',
    })
  await query.press('Enter')
  await expect(preview).toHaveAccessibleDescription(/^Reminder/)
  await preview.press('Escape')
  await expect(query).toHaveValue('block')
  await expect(reminder).toHaveAttribute('aria-selected', 'true')
  await query.press('Escape')
  await expect(toolbar).toBeFocused()

  await toolbar.press('Enter')
  await query.fill('Note')
  await expect(result).toHaveAttribute('aria-selected', 'true')
  await query.press('Enter')
  await expect(preview).toBeVisible()
  await expect(preview.getByText('Insert after Morning session', { exact: true })).toBeVisible()
  await expect(library).toBeHidden()
  await preview.getByRole('button', { name: 'Add to batch', exact: true }).press('Enter')
  await preview.getByRole('button', { name: 'Review batch (1)', exact: true }).press('Enter')
  await expect(preview).toBeHidden()
  await expect(batch).toHaveAccessibleName('Review block order')
  await expect(batch.getByRole('combobox', { name: 'Insertion position' })).toHaveValue('after')
  await expect(
    batch.getByText('After Morning session · Before Reserve a place', { exact: true }),
  ).toBeVisible()
  if (info.project.name === 'chromium')
    await page.screenshot({
      path: info.outputPath('block-command-batch-320.png'),
      animations: 'disabled',
    })
  await batch.getByRole('button', { name: 'Insert together', exact: true }).press('Enter')
  await expect(batch).toBeHidden()
  await expect(heading.locator('xpath=following-sibling::*[1]')).toContainText('Bring a notebook')
  await expect(library).toBeHidden()
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect(await snapshot()).toEqual(before)
})

test('Studio 從搜尋指令預覽並插入區塊，無選取時預設頁尾', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(() => {
    if (window === window.top) localStorage.setItem('sigil:pin:"sigil-block-pins":divider', '1')
  })
  await page.goto('/activity/')
  const trigger = page.getByRole('button', { name: '搜尋指令', exact: true })
  const palette = page.getByRole('dialog', { name: '指令面板' })
  const search = palette.getByRole('combobox', { name: '搜尋指令' })
  const library = page.locator('.sigil-blocks-panel')
  await expect(library).toBeHidden()
  await trigger.press('Enter')
  const pins = palette.getByRole('button', { name: '釘選區塊', exact: true })
  await pins.press('Enter')
  const pinnedSearch = palette.getByRole('combobox', { name: '搜尋釘選區塊' })
  await pinnedSearch.fill('分隔線')
  await pinnedSearch.press('Enter')
  const preview = page.getByRole('dialog', { name: '區塊預覽' })
  await preview.getByRole('button', { name: '返回搜尋結果', exact: true }).press('Enter')
  await expect(pins).toHaveAttribute('aria-pressed', 'true')
  await expect(pinnedSearch).toHaveValue('分隔線')
  await palette.getByRole('button', { name: '所有指令', exact: true }).press('Enter')
  await expect(search).toHaveValue('分隔線')
  await search.fill('分隔線')
  const result = palette.getByRole('option', { name: '預覽 分隔線', exact: true })
  await expect(result).toBeVisible()
  await search.press('Enter')
  await preview.getByRole('button', { name: '返回搜尋結果', exact: true }).press('Enter')
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('分隔線')
  await expect(result).toHaveAttribute('aria-selected', 'true')
  await search.press('Enter')
  const position = preview.getByRole('combobox', { name: '插入位置' })
  await expect(position).toHaveValue('last')
  const divider = page.frameLocator('.sigil-canvas-iframe').getByRole('separator')
  await expect(divider).toHaveCount(0)
  await preview.getByRole('button', { name: '插入區塊', exact: true }).press('Enter')
  await expect(divider).toHaveCount(1)
  expect(await divider.evaluate((el) => el.nextElementSibling === null)).toBe(true)
  await expect(library).toBeHidden()
})

test.describe('320 px 釘選區塊', () => {
  test.use({
    viewport: { width: 320, height: 740 },
    hasTouch: true,
  })

  test('SDK 從指令面板依釘選順序預覽，返回後保留範圍與查詢', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.addInitScript(() => {
      if (window !== window.top) return
      const ids = ['batch-reminder', 'batch-note', 'batch-protected']
      for (const id of ids) localStorage.setItem(`sigil:pin:"sigil-block-pins":${id}`, '1')
      localStorage.setItem('sigil:block-pin-order:"sigil-block-pins"', JSON.stringify(ids))
    })
    await page.goto('/fixtures/viewport-sdk.html?sections&batch-blocks')
    const heading = page
      .frameLocator('iframe[title="Canvas"]')
      .getByRole('heading', { name: 'Morning session', exact: true })
    await expect(heading).toBeVisible()
    await page.evaluate(() => {
      const sdk = (window as unknown as { __sigil: SigilEditor }).__sigil
      sdk.engine.select('session-0')
      return sdk.runCommand('canvas-focus')
    })
    const library = page.locator('.sigil-sdk-blocks')
    await expect(library).toBeHidden()
    await page.getByRole('button', { name: 'Search commands', exact: true }).tap()
    const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
    const scope = palette.getByRole('button', { name: 'Pinned blocks', exact: true })
    await scope.tap()
    const scopeButtons = palette.getByRole('group', { name: 'Command scope' }).getByRole('button')
    await expect
      .poll(() =>
        scopeButtons.evaluateAll(
          (buttons) => new Set(buttons.map((button) => button.getBoundingClientRect().top)).size,
        ),
      )
      .toBe(1)
    expect(
      await scopeButtons.evaluateAll((buttons) =>
        buttons.every((button) => {
          const { width, height } = button.getBoundingClientRect()
          return width >= 44 && height >= 44
        }),
      ),
    ).toBe(true)
    const lookup = palette.getByRole('combobox', { name: 'Search pinned blocks' })
    const rows = palette.getByRole('listbox').getByRole('option')
    await expect
      .poll(() => rows.evaluateAll((items) => items.map((item) => item.getAttribute('aria-label'))))
      .toEqual(['Preview Reminder', 'Preview Note'])
    if (info.project.name === 'chromium') {
      await page.screenshot({ path: info.outputPath('pinned-block-palette-320.png') })
    }
    await lookup.fill('Note')
    const note = palette.getByRole('option', { name: 'Preview Note', exact: true })
    await note.tap()
    const preview = page.getByRole('dialog', { name: 'Block preview', exact: true })
    await expect(preview).toHaveAccessibleDescription(/^Note/)
    await expect(preview.getByText('Insert after Morning session', { exact: true })).toBeVisible()
    const inserted = heading.locator('xpath=following-sibling::*[1]')
    await expect(inserted).not.toContainText('Bring a notebook')
    await preview.getByRole('button', { name: 'Back to search results', exact: true }).tap()
    await expect(scope).toHaveAttribute('aria-pressed', 'true')
    await expect(lookup).toHaveValue('Note')
    await expect(note).toHaveAttribute('aria-selected', 'true')
    await note.tap()
    await preview.getByRole('button', { name: 'Add to batch', exact: true }).tap()
    await preview.getByRole('button', { name: 'Review batch (1)', exact: true }).tap()
    const batch = page.locator('dialog.sigil-block-batch-dialog')
    await batch.getByRole('button', { name: 'Edit selection', exact: true }).tap()
    await expect(batch.getByRole('combobox', { name: 'Block source', exact: true })).toHaveValue(
      'pinned',
    )
    await expect(batch.getByRole('searchbox', { name: 'Search blocks to add' })).toHaveValue('Note')
    await expect(batch.locator('li input[data-block-id="batch-note"]')).toBeChecked()
    await batch.getByRole('button', { name: 'Review block order', exact: true }).tap()
    await batch.getByRole('button', { name: 'Insert together', exact: true }).tap()
    await expect(inserted).toContainText('Bring a notebook')
    await expect(inserted.getByRole('link', { name: 'Back to note' })).toBeVisible()
    await expect(library).toBeHidden()
    expect(errors).toEqual([])
  })
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 最近指令' : '桌面鍵盤最近指令', () => {
    test.use({
      viewport: { width: touch ? 320 : 1360, height: touch ? 680 : 810 },
      hasTouch: touch,
    })

    test('最近使用會記錄工具列與快捷鍵執行的指令，重新整理後可重用', async ({ page }) => {
      const errors = await prepareDemo(page)
      await page.goto(
        '/fixtures/viewport-sdk.html?custom-shortcut&command-palette-scope=workspace-recents',
      )
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const trigger = button('Search commands')
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      const recent = palette.getByRole('button', { name: 'Recently used', exact: true })
      const find = page.getByRole('dialog', { name: 'Find and replace', exact: true })
      await use(button('Find and replace'))
      await expect(find).toBeVisible()
      await use(find.getByRole('button', { name: 'Cancel', exact: true }))
      await trigger.press('Alt+F8')
      await expect(page.locator('html')).toHaveAttribute('data-custom-shortcut', 'ran')
      await trigger.press('Control+k')
      await expect(palette).toBeVisible()
      await use(recent)
      const results = palette.getByRole('listbox').getByRole('option')
      await expect(results).toHaveCount(2)
      await expect(results.nth(0)).toHaveAccessibleName('Replay from host')
      await expect(results.nth(1)).toHaveAccessibleName('Find and replace')

      await page.reload()
      await use(trigger)
      await use(recent)
      await expect(results).toHaveCount(2)
      const repeat = palette.getByRole('option', { name: 'Find and replace', exact: true })
      if (touch) await repeat.tap()
      else {
        const search = palette.getByRole('combobox', { name: 'Search commands' })
        await search.press('ArrowDown')
        await expect(repeat).toHaveAttribute('aria-selected', 'true')
        await search.press('Enter')
      }
      await expect(find).toBeVisible()
      expect(errors).toEqual([])
    })

    test('可儲存指令搜尋條件並在同一工作區重新使用', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections&command-palette-scope=palette-searches')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const trigger = page.getByRole('button', { name: 'Search commands', exact: true })
      const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
      const input = palette.getByRole('combobox')
      const saved = palette.getByRole('button', { name: 'Saved searches', exact: true })
      const library = palette.getByRole('region', { name: 'Saved searches', exact: true })
      const save = library.getByRole('button', { name: 'Save current search', exact: true })
      const back = library.getByRole('button', { name: 'Back to search', exact: true })
      const contentSearch = library.getByRole('button', {
        name: 'replace All commands · Content and links',
        exact: true,
      })
      const layerSearch = library.getByRole('button', { name: 'agenda Layers', exact: true })
      const purpose = palette.getByRole('button', { name: 'Filter by purpose', exact: true })

      await use(trigger)
      await expect(saved).toBeHidden()
      await input.fill('replace')
      await use(purpose)
      await use(
        palette
          .getByRole('region', { name: 'Filter by purpose' })
          .getByRole('button', { name: /^Content and links \(/ }),
      )
      await use(saved)
      await expect(save).toBeFocused()
      await expect(library.getByRole('status')).toHaveText('No saved searches yet.')
      await use(save)
      await expect(contentSearch).toBeFocused()
      await expect(library.getByRole('status')).toHaveText('Search saved.')
      await expect(save).toBeHidden()
      await use(back)
      await expect(input).toBeFocused()
      await expect(input).toHaveValue('replace')
      await use(palette.getByRole('button', { name: 'Layers', exact: true }))
      await input.fill('agenda')
      await use(saved)
      await use(save)
      await expect(layerSearch).toBeFocused()
      await expect(library.getByRole('listitem')).toHaveCount(2)
      expect(await library.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      if (info.project.name === 'chromium') {
        await palette.screenshot({
          path: info.outputPath('saved-palette-searches.png'),
          animations: 'disabled',
        })
      }

      await page.reload()
      await use(trigger)
      await expect(
        palette.getByRole('button', { name: 'Recent searches', exact: true }),
      ).toBeHidden()
      const inlineSearch = palette.getByRole('option', {
        name: 'Saved search “agenda”',
        exact: true,
      })
      const returnSearch = palette.getByRole('button', {
        name: 'Back to previous search',
        exact: true,
      })
      await input.fill('saved search age')
      await expect(inlineSearch).toHaveAttribute('aria-selected', 'true')
      await expect(inlineSearch).toHaveAccessibleDescription('Layers')
      if (info.project.name === 'chromium') {
        await palette.screenshot({
          path: info.outputPath('saved-palette-search-inline.png'),
          animations: 'disabled',
        })
      }
      if (touch) await inlineSearch.tap()
      else await input.press('Enter')
      await expect(palette).toBeVisible()
      await expect(input).toHaveValue('agenda')
      await expect(palette.getByRole('button', { name: 'Layers', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect(inlineSearch).toBeHidden()
      if (touch) await returnSearch.tap()
      else await input.press('Escape')
      await expect(input).toBeFocused()
      await expect(input).toHaveValue('saved search age')
      await expect(inlineSearch).toHaveAttribute('aria-selected', 'true')
      await expect(returnSearch).toBeHidden()

      await use(saved)
      await use(contentSearch)
      await expect(input).toBeFocused()
      await expect(input).toHaveValue('replace')
      await expect(purpose).toHaveText('Content and links')
      await expect(
        palette.getByRole('option', { name: 'Find and replace', exact: true }),
      ).toBeVisible()
      await use(saved)
      await use(layerSearch)
      await expect(input).toHaveValue('agenda')
      await expect(palette.getByRole('button', { name: 'Layers', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect(palette.getByRole('option').first()).toBeVisible()

      await use(saved)
      await use(
        library.getByRole('button', { name: 'Remove saved search “agenda · Layers”', exact: true }),
      )
      await expect(contentSearch).toBeFocused()
      await expect(library.getByRole('status')).toHaveText('Saved search removed.')
      await page.reload()
      await use(trigger)
      await use(saved)
      await expect(library.getByRole('listitem')).toHaveCount(1)
      await expect(contentSearch).toBeVisible()
      await page.goto('/fixtures/viewport-sdk.html?sections&command-palette-scope=another-palette')
      await use(trigger)
      await expect(saved).toBeHidden()
      expect(errors).toEqual([])
    })

    test('最近搜尋可重開原查詢、返回或清除工作階段紀錄', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const trigger = page.getByRole('button', { name: 'Search commands', exact: true })
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      const input = palette.getByRole('combobox', { name: 'Search commands' })
      const openHistory = palette.getByRole('button', { name: 'Recent searches', exact: true })
      await use(trigger)
      await expect(openHistory).toBeHidden()
      const purpose = palette.getByRole('button', { name: 'Filter by purpose', exact: true })
      const choosePurpose = async (name: RegExp) => {
        await use(purpose)
        const menu = palette.getByRole('region', { name: 'Filter by purpose', exact: true })
        await use(menu.getByRole('button', { name }))
      }
      await choosePurpose(/^Content and links \(/)
      await expect(purpose).toBeFocused()
      await expect(
        palette.getByRole('option', { name: 'Find and replace', exact: true }),
      ).toBeVisible()
      await expect(
        palette.getByRole('option', { name: 'Keyboard shortcuts', exact: true }),
      ).toHaveCount(0)
      await input.fill('replace')
      await choosePurpose(/^Workspace \(/)
      await expect(input).toHaveValue('replace')
      await expect(palette.getByRole('status')).toHaveText('No commands match in this category.')
      await choosePurpose(/^Content and links \(/)
      if (touch && info.project.name === 'chromium') {
        const path = info.outputPath('command-purpose-320.png')
        await palette.screenshot({ path, animations: 'disabled' })
        await info.attach('command-purpose-320', { path, contentType: 'image/png' })
      }
      await input.press('Escape')
      await use(trigger)
      await input.fill('export')
      await input.press('Escape')
      await use(trigger)
      await expect(openHistory).toBeInViewport({ ratio: 1 })
      await use(openHistory)
      const history = palette.getByRole('region', { name: 'Recent searches', exact: true })
      const newer = history.getByRole('button', { name: 'export All commands', exact: true })
      const older = history.getByRole('button', {
        name: 'replace All commands · Content and links',
        exact: true,
      })
      await expect(newer).toBeFocused()
      if (touch && info.project.name === 'chromium') {
        const path = info.outputPath('command-search-history-320.png')
        await palette.screenshot({ path, animations: 'disabled' })
        await info.attach('command-search-history-320', { path, contentType: 'image/png' })
      }
      await newer.press('Escape')
      await expect(history).toBeHidden()
      await expect(input).toBeFocused()
      await expect(input).toHaveValue('')
      await use(openHistory)
      if (touch) await older.tap()
      else {
        await newer.press('ArrowDown')
        await expect(older).toBeFocused()
        await older.press('Enter')
      }
      await expect(input).toBeFocused()
      await expect(input).toHaveValue('replace')
      await expect(purpose).toHaveText('Content and links')
      await expect(
        palette.getByRole('option', { name: 'Find and replace', exact: true }),
      ).toBeVisible()
      await input.press('Escape')
      await use(trigger)
      await use(openHistory)
      await expect(older).toBeFocused()
      await use(history.getByRole('button', { name: 'Clear recent searches', exact: true }))
      await expect(input).toBeFocused()
      await expect(openHistory).toBeHidden()
      await expect(palette.getByRole('status')).toHaveText('Recent searches cleared.')
      await input.fill('replace')
      await input.press('Escape')
      await page.reload()
      await use(trigger)
      await expect(openHistory).toBeHidden()
      expect(errors).toEqual([])
    })

    test('可從空白清單直接重用最近指令', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const toolbar = page.getByRole('button', { name: 'Search commands', exact: true })
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      const entry = palette.getByRole('combobox', { name: 'Search commands' })
      const recent = palette.getByRole('button', { name: 'Recently used' })
      const all = palette.getByRole('button', { name: 'All commands' })
      const options = palette.getByRole('listbox').getByRole('option')
      const result = palette.getByRole('option', { name: 'Find and replace', exact: true })
      const find = page.getByRole('dialog', { name: 'Find and replace' })

      await use(toolbar)
      await expect(recent).toBeHidden()
      await entry.fill('Find and replace')
      if (touch) await result.tap()
      else await entry.press('Enter')
      await expect(find).toBeVisible()
      await use(find.getByRole('button', { name: 'Cancel' }))
      await use(toolbar)
      await expect(entry).toBeFocused()
      await expect(entry).toHaveValue('')
      await expect(all).toHaveAttribute('aria-pressed', 'true')
      await expect(recent).toBeInViewport({ ratio: 1 })
      await expect(options.first()).toHaveAccessibleName('Find and replace')
      await expect(options.first()).toHaveAccessibleDescription(/Recently used/)
      await expect(options.first()).toHaveAttribute('aria-selected', 'true')
      await expect(options.first()).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'recent-command-320' : 'recent-command-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await use(recent)
      await expect(entry).toBeFocused()
      await expect(options).toHaveCount(1)
      await expect(result).toBeVisible()
      await use(all)
      if (touch) await options.first().tap()
      else await entry.press('Enter')
      await expect(find).toBeVisible()
      expect(errors).toEqual([])
    })
  })
}

test('Studio 從工具列執行的指令可從最近使用重開', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('尋找與取代').click()
  const find = page.getByRole('dialog', { name: '尋找與取代', exact: true })
  await expect(find).toBeVisible()
  await find.getByRole('button', { name: '取消', exact: true }).click()
  await button('搜尋指令').click()
  const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
  await palette.getByRole('button', { name: '最近使用', exact: true }).click()
  const recent = palette.getByRole('option', { name: '尋找與取代', exact: true })
  await expect(recent).toBeVisible()
  await recent.click()
  await expect(find).toBeVisible()
  expect(errors).toEqual([])
})

test('Studio 可保存本次編輯階段的搜尋，重開面板後接續操作', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/')
  const trigger = page.getByRole('button', { name: '搜尋指令', exact: true })
  const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
  const search = palette.getByRole('combobox', { name: '搜尋指令' })
  const saved = palette.getByRole('button', { name: '已儲存搜尋', exact: true })
  const library = palette.getByRole('region', { name: '已儲存搜尋', exact: true })
  const find = page.getByRole('dialog', { name: '尋找與取代', exact: true })
  await trigger.press('Enter')
  await search.fill('尋找與取代')
  await saved.press('Enter')
  await library.getByRole('button', { name: '儲存目前搜尋', exact: true }).press('Enter')
  await expect(library.getByRole('status')).toHaveText('這筆搜尋已保留在目前的編輯階段。')
  await library.getByRole('button', { name: '返回搜尋', exact: true }).press('Enter')
  await search.press('Escape')
  await trigger.press('Enter')
  await saved.press('Enter')
  await library.getByRole('button', { name: /^尋找與取代/ }).press('Enter')
  await expect(search).toHaveValue('尋找與取代')
  await expect(find).toBeHidden()
  await search.press('Enter')
  await expect(find).toBeVisible()
  await page.reload()
  await trigger.press('Enter')
  await expect(saved).toBeHidden()
  expect(errors).toEqual([])
})

test('Studio 從鍵盤固定指令，離開管理後可直接執行', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const trigger = page.getByRole('button', { name: '搜尋指令', exact: true })
  const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
  const search = palette.getByRole('combobox', { name: '搜尋指令' })
  const find = page.getByRole('dialog', { name: '尋找與取代', exact: true })

  await trigger.press('Enter')
  await palette.getByRole('button', { name: '管理固定指令', exact: true }).press('Enter')
  await expect(search).toBeFocused()
  await search.fill('尋找與取代')
  await search.press('Enter')
  await expect(palette.getByRole('option', { name: '尋找與取代' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(find).toBeHidden()
  await search.press('Escape')
  await expect(palette).toBeVisible()
  await expect(search).toHaveValue('尋找與取代')
  const quickPin = palette.getByRole('button', { name: '固定所選指令', exact: true })
  const quickUnpin = palette.getByRole('button', { name: '取消固定所選指令', exact: true })
  await expect(quickUnpin).toBeVisible()
  await search.press('Alt+Enter')
  await expect(quickPin).toBeVisible()
  await expect(search).toHaveValue('尋找與取代')
  await expect(search).toBeFocused()
  await expect(find).toBeHidden()
  await search.press('Alt+Enter')
  await expect(quickUnpin).toBeVisible()
  await search.fill('')
  await expect(palette.getByRole('listbox').getByRole('option').first()).toHaveAccessibleName(
    '尋找與取代',
  )
  await search.press('Enter')
  await expect(find).toBeVisible()
  await find.getByRole('button', { name: '取消', exact: true }).press('Enter')
  await expect(page.getByRole('button', { name: '尋找與取代', exact: true })).toBeFocused()
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 縮寫搜尋' : '桌面相近拼字搜尋', () => {
    test.use({
      viewport: { width: touch ? 320 : 1360, height: touch ? 680 : 810 },
      hasTouch: touch,
    })

    test('找到有比對標示的指令並執行', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(touch ? '/fixtures/viewport-sdk.html' : '/activity/')
      const searchLabel = touch ? 'Search commands' : '搜尋指令'
      const trigger = page.getByRole('button', { name: searchLabel, exact: true })
      if (touch) await trigger.tap()
      else await trigger.press('Enter')
      const palette = page.getByRole('dialog', { name: touch ? 'Command palette' : '指令面板' })
      const query = palette.getByRole('combobox', { name: searchLabel })
      const commandLabel = touch ? 'Find and replace' : '尋找與取代'
      await query.fill(touch ? 'far' : 'find replcae')
      const command = palette.getByRole('option', { name: commandLabel, exact: true })
      await expect(command).toHaveAccessibleDescription(touch ? /Initials/ : /相近拼字/)
      await expect(command).toHaveAttribute('aria-selected', 'true')
      await expect(command).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'command-initials-320' : 'command-spelling-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      if (touch) await command.tap()
      else await query.press('Enter')
      await expect(palette).toBeHidden()
      await expect(page.getByRole('dialog', { name: commandLabel, exact: true })).toBeVisible()
      expect(errors).toEqual([])
    })
  })
}

test.describe('320 px 固定指令', () => {
  test.use({ viewport: { width: 320, height: 620 }, hasTouch: true })

  test('以觸控固定常用指令，重開後依工作區與目前選取列出', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    const workspace = '/fixtures/viewport-sdk.html?command-palette-scope=workshop'
    await page.goto(workspace)
    const trigger = page.getByRole('button', { name: 'Search commands', exact: true })
    const palette = page.getByRole('dialog', { name: 'Command palette' })
    const search = palette.getByRole('combobox', { name: 'Search commands' })
    const pins = palette.getByRole('button', { name: 'Pinned', exact: true })
    const manage = palette.getByRole('button', { name: 'Manage pins', exact: true })
    const done = palette.getByRole('button', { name: 'Done pinning', exact: true })
    const find = page.getByRole('dialog', { name: 'Find and replace' })
    const results = palette.getByRole('listbox').getByRole('option')
    const heading = page
      .frameLocator('.sigil-canvas-iframe')
      .getByRole('heading', { name: 'Workshop agenda' })
    async function chooseHeading() {
      const rect = (await heading.boundingBox())!
      await page.touchscreen.tap(rect.x + rect.width / 2, rect.y + rect.height / 2)
      await expect(heading).toHaveAttribute('data-sigil-selected', '1')
    }

    await chooseHeading()
    await trigger.tap()
    await expect(pins).toBeHidden()
    await search.fill('Find and replace')
    const quickPin = palette.getByRole('button', { name: 'Pin selected command', exact: true })
    const quickUnpin = palette.getByRole('button', { name: 'Unpin selected command', exact: true })
    await expect(quickPin).toBeInViewport({ ratio: 1 })
    expect(Math.round((await quickPin.boundingBox())!.height)).toBeGreaterThanOrEqual(44)
    await quickPin.tap()
    await expect(quickUnpin).toBeInViewport({ ratio: 1 })
    await quickUnpin.tap()
    await expect(quickPin).toBeVisible()
    await quickPin.tap()
    await expect(search).toHaveValue('Find and replace')
    await expect(find).toBeHidden()
    await manage.tap()
    const label = 'Open component properties'
    await search.fill(label)
    const item = palette.getByRole('option', { name: label, exact: true })
    await item.tap()
    await expect(item).toHaveAttribute('aria-checked', 'true')
    await expect(palette).toBeVisible()
    await expect(find).toBeHidden()
    await expect(palette.getByRole('status')).toHaveText(`Pinned ${label}.`)
    await search.fill('')
    await done.tap()
    await pins.tap()
    await expect(results).toHaveCount(2)
    for (const control of [pins, manage, results.first(), results.last()]) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const bounds = (await control.boundingBox())!
      expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44 - 0.001)
    }
    if (info.project.name === 'chromium') {
      await info.attach('sdk-320-pinned-commands', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    }

    await page.reload()
    await trigger.tap()
    await pins.tap()
    await expect(results).toHaveCount(1)
    await expect(results).toHaveAccessibleName('Find and replace')
    await results.tap()
    await expect(find).toBeVisible()
    await find.getByRole('button', { name: 'Cancel' }).tap()
    await chooseHeading()
    await trigger.tap()
    await pins.tap()
    await expect(results).toHaveCount(2)
    await manage.tap()
    await palette.getByRole('option', { name: 'Open component properties' }).tap()
    await expect(results).toHaveCount(1)
    await expect(palette.getByRole('status')).toHaveText('Unpinned Open component properties.')

    await page.goto('/fixtures/viewport-sdk.html?command-palette-scope=separate-workshop')
    await trigger.tap()
    await expect(pins).toBeHidden()
    await page.goto(workspace)
    await chooseHeading()
    await trigger.tap()
    await pins.tap()
    await expect(results).toHaveCount(1)
    await expect(results).toHaveAccessibleName('Find and replace')
    expect(errors).toEqual([])
  })
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 固定排序' : '桌面固定排序', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 720 }, hasTouch: touch })

    test('重排固定指令後可直接從搜尋清單開頭使用', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?command-palette-scope=pin-order')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const trigger = page.getByRole('button', { name: 'Search commands', exact: true })
      const pinnedShortcut = page.getByRole('button', { name: 'Pinned commands', exact: true })
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      const button = (name: string) => palette.getByRole('button', { name, exact: true })
      const commands = palette.getByRole('listbox').getByRole('option')
      const search = palette.getByRole('combobox', { name: 'Search commands' })
      const ordering = palette.getByRole('combobox', { name: 'Select a command to move' })
      const heading = page
        .frameLocator('.sigil-canvas-iframe')
        .getByRole('heading', { name: 'Workshop agenda' })
      async function selectHeading() {
        const box = (await heading.boundingBox())!
        const x = box.x + box.width / 2
        const y = box.y + box.height / 2
        if (touch) await page.touchscreen.tap(x, y)
        else await page.mouse.click(x, y)
        await expect(heading).toHaveAttribute('data-sigil-selected', '1')
      }

      await selectHeading()
      await expect(pinnedShortcut).toBeHidden()
      await use(trigger)
      await use(button('Manage pins'))
      for (const name of ['Find and replace', 'Open component properties']) {
        await search.fill(name)
        const option = palette.getByRole('option', { name, exact: true })
        if (touch) await option.tap()
        else await search.press('Enter')
        await expect(option).toHaveAttribute('aria-checked', 'true')
      }
      await search.fill('')
      await use(button('Done pinning'))
      await use(button('Pinned'))
      await expect(commands).toHaveCount(2)
      const formerFirst = (await commands.first().getAttribute('aria-label'))!
      const preferred = (await commands.last().getAttribute('aria-label'))!
      await use(button('Arrange pins'))
      await expect(ordering).toBeFocused()
      const up = button('Move up')
      const down = button('Move down')
      await expect(up).toBeDisabled()
      if (touch) await commands.last().tap()
      else await ordering.press('ArrowDown')
      await expect(commands.last()).toHaveAttribute('aria-selected', 'true')
      if (touch) await up.tap()
      else await ordering.press('Alt+ArrowUp')
      await expect(commands.first()).toHaveAccessibleName(preferred)
      await expect(commands.first()).toHaveAttribute('aria-selected', 'true')
      await expect(palette.getByRole('status')).toHaveText(`${preferred} moved to position 1.`)
      await expect(up).toBeDisabled()
      expect((await down.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      expect(await palette.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'pin-order-320' : 'pin-order-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      if (touch) await down.tap()
      else await ordering.press('Alt+ArrowDown')
      await expect(commands.first()).toHaveAccessibleName(formerFirst)
      await expect(commands.last()).toHaveAccessibleName(preferred)
      if (touch) await up.tap()
      else await ordering.press('Alt+ArrowUp')
      if (touch) await use(button('Done arranging'))
      else await ordering.press('Escape')
      await expect(search).toBeFocused()
      await expect(commands.first()).toHaveAccessibleName(preferred)
      await page.reload()
      await use(pinnedShortcut)
      await expect(commands).toHaveCount(1)
      await expect(commands.first()).toHaveAccessibleName('Find and replace')
      await expect(commands.first()).toHaveAttribute('aria-keyshortcuts', 'Alt+2')
      if (!touch) {
        await search.press('Alt+Digit1')
        await expect(palette.getByRole('status')).toHaveText('This command is no longer available.')
      }
      await use(button('Arrange pins'))
      const unavailable = palette.getByRole('option', { name: preferred, exact: true })
      await expect(commands).toHaveCount(2)
      await expect(unavailable).toHaveAccessibleDescription(/Unavailable here/)
      await expect(unavailable).toBeInViewport({ ratio: 1 })
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('unavailable-command-order-320.png') })
      if (touch) await unavailable.tap()
      else await ordering.press('ArrowUp')
      if (touch) await down.tap()
      else await ordering.press('Alt+ArrowDown')
      await expect(commands.last()).toHaveAccessibleName(preferred)
      await use(button('Done arranging'))
      await expect(commands).toHaveCount(1)
      await expect(commands.first()).toHaveAttribute('aria-keyshortcuts', 'Alt+1')
      await use(button('Arrange pins'))
      if (touch) await unavailable.tap()
      else await ordering.press('ArrowDown')
      if (touch) await up.tap()
      else await ordering.press('Alt+ArrowUp')
      await use(button('Done arranging'))
      await expect(commands.first()).toHaveAttribute('aria-keyshortcuts', 'Alt+2')
      await use(button('Close'))
      await selectHeading()
      if (touch) await use(pinnedShortcut)
      else {
        const layerSearch = page.getByRole('searchbox', { name: 'Search layers', exact: true })
        await layerSearch.press('Control+Alt+K')
        await expect(palette).toBeHidden()
        await expect(layerSearch).toBeFocused()
        const canvas = page.locator('.sigil-canvas-overlay')
        await canvas.press('Control+Alt+K')
        await expect(search).toBeFocused()
        await expect(button('Pinned')).toHaveAttribute('aria-pressed', 'true')
        await search.press('Escape')
        await expect(canvas).toBeFocused()
        await heading.dispatchEvent('keydown', {
          key: '˚',
          code: 'KeyK',
          metaKey: true,
          altKey: true,
          bubbles: true,
          cancelable: true,
        })
      }
      await expect(button('Pinned')).toHaveAttribute('aria-pressed', 'true')
      await expect(commands).toHaveCount(2)
      await expect(commands.first()).toHaveAccessibleName(preferred)
      await expect(commands.first()).toHaveAttribute('aria-keyshortcuts', 'Alt+1')
      await expect(commands.nth(1)).toHaveAccessibleName(formerFirst)
      await expect(commands.nth(1)).toHaveAttribute('aria-keyshortcuts', 'Alt+2')
      if (!touch && info.project.name === 'chromium')
        await info.attach('pinned-command-number-keys', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      if (touch) await commands.first().tap()
      else await search.press('Alt+Digit1')
      await expect(palette).toBeHidden()
      expect(errors).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px Studio 固定入口' : '桌面 Studio 固定入口', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 810 }, hasTouch: touch })

    test('從工具列直接打開固定指令，取消最後一個固定後回到搜尋', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const trigger = page.getByRole('button', { name: '搜尋指令', exact: true })
      const pinned = page.getByRole('button', { name: '固定指令', exact: true })
      const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
      const button = (name: string) => palette.getByRole('button', { name, exact: true })
      const search = palette.getByRole('combobox', { name: '搜尋指令' })
      const command = palette.getByRole('option', { name: '尋找與取代', exact: true })
      await expect(pinned).toBeHidden()
      if (!touch) {
        await trigger.press('ControlOrMeta+Alt+K')
        await expect(palette).toBeHidden()
      }
      await use(trigger)
      await use(button('管理固定指令'))
      await search.fill('尋找與取代')
      if (touch) await command.tap()
      else await search.press('Enter')
      await expect(command).toHaveAttribute('aria-checked', 'true')
      await use(button('關閉'))

      if (touch) await use(page.getByRole('button', { name: '更多工具', exact: true }))
      else {
        await trigger.press('ControlOrMeta+Alt+K')
        await expect(button('已固定')).toHaveAttribute('aria-pressed', 'true')
        await search.press('Escape')
        await expect(trigger).toBeFocused()
      }
      await use(pinned)
      await expect(pinned).toHaveAttribute('aria-keyshortcuts', 'Control+Alt+K Meta+Alt+K')
      await expect(button('已固定')).toHaveAttribute('aria-pressed', 'true')
      await expect(command).toBeVisible()
      await expect(palette.getByRole('listbox').getByRole('option')).toHaveCount(1)
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'studio-pinned-shortcut-320' : 'studio-pinned-shortcut-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(button('管理固定指令'))
      if (touch) await command.tap()
      else await search.press('Enter')
      await expect(command).toHaveCount(0)
      await use(button('關閉'))
      await expect(pinned).toBeHidden()
      await expect(trigger).toBeFocused()
      expect(errors).toEqual([])
    })
  })
}

for (const touch of [false, true]) {
  const viewport = touch ? { width: 375, height: 812 } : { width: 1440, height: 900 }
  test.describe(`${viewport.width}px 搜尋指令`, () => {
    test.use({ viewport, hasTouch: touch })
    test('依選取搜尋可執行指令，保留焦點，並開啟內距與歷程', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const section = page.frameLocator('iframe[title="編輯畫布"]').locator('#event-info')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const entry = button('搜尋指令')
      const dialog = page.getByRole('dialog', { name: '指令面板', exact: true })
      const query = dialog.getByRole('combobox', { name: '搜尋指令', exact: true })
      const list = dialog.getByRole('listbox')
      const option = (id: string) => list.locator(`[role="option"][data-command-id="${id}"]`)
      const activate = (item: Locator) => (touch ? item.tap() : item.press('Enter'))
      async function open() {
        if (touch) await entry.tap()
        else await page.keyboard.press('Control+k')
        await expect(query).toBeFocused()
      }
      async function run(id: string) {
        await expect(option(id)).toHaveAttribute('aria-selected', 'true')
        if (touch) await option(id).tap()
        else await query.press('Enter')
        await expect(dialog).toBeHidden()
      }
      await expect(section).toHaveCSS('padding', '24px')
      await expect(entry).toBeInViewport()
      const entryBox = await entry.boundingBox()
      const thumbnail = entry.locator('svg')
      await expect(thumbnail).toHaveCSS('fill', 'none')
      expect((await thumbnail.boundingBox())!.height).toBeLessThanOrEqual(24)
      expect((await page.locator('.sigil-topbar').boundingBox())!.height).toBeLessThanOrEqual(64)
      const preview = button('預覽')
      if (touch) {
        await entry.tap()
      } else {
        await preview.focus()
        await page.keyboard.press('Meta+k')
      }
      await expect(query).toBeFocused()
      await query.fill('內距')
      await expect(list.getByRole('option')).toHaveCount(0)
      await query.press('Enter')
      await expect(query).toBeFocused()
      await query.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(touch ? entry : preview).toBeFocused()

      await section.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      const target = (await section.boundingBox())!
      if (touch) await page.touchscreen.tap(target.x + 12, target.y + 12)
      else await page.mouse.click(target.x + 12, target.y + 12)
      await expect(section).toHaveAttribute('data-sigil-selected', '1')
      if (!touch) {
        const canvasFocus = page.locator('.sigil-canvas-overlay')
        await expect(canvasFocus).toBeFocused()
        await open()
        await query.press('Escape')
        await expect(canvasFocus).toBeFocused()
      }
      await open()
      const choices = list.getByRole('option')
      await expect(choices.nth(1)).toBeVisible()
      if (!touch) {
        const first = await query.getAttribute('aria-activedescendant')
        await query.press('ArrowDown')
        await expect(query).not.toHaveAttribute('aria-activedescendant', first!)
        await query.press('ArrowUp')
        await expect(query).toHaveAttribute('aria-activedescendant', first!)
      }
      const controls = [entryBox, await query.boundingBox(), await choices.first().boundingBox()]
      if (touch) {
        for (const box of controls) {
          expect(box).not.toBeNull()
          expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44)
          expect(box!.x).toBeGreaterThanOrEqual(0)
          expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width)
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width)
      }
      if (info.project.name === 'chromium') {
        // Wait for the native touch highlight on the toolbar button behind the dialog.
        if (touch) await page.waitForTimeout(350)
        await page.screenshot({
          path: info.outputPath(`commands-${viewport.width}.png`),
          animations: 'disabled',
        })
      }
      await query.fill('內距')
      await run('adjust-padding')
      const padding = page.getByRole('group', { name: '調整內距', exact: true })
      await expect(padding.getByRole('combobox', { name: '方向', exact: true })).toBeFocused()
      await padding.getByRole('spinbutton', { name: '內距（px）' }).fill('41')
      await activate(padding.getByRole('button', { name: '套用內距', exact: true }))
      await expect(section).toHaveCSS('padding-top', '41px')

      await open()
      await query.fill('歷程')
      await run('edit-history')
      const history = page.getByRole('dialog', { name: '編輯歷程', exact: true })
      const steps = history.getByRole('listbox', { name: '歷程步驟', exact: true })
      await expect(steps).toBeFocused()
      await expect(steps.getByRole('option')).toHaveCount(2)
      const opened = steps.getByRole('option', { name: /開啟文件/ })
      if (touch) await opened.tap()
      else await steps.press('Home')
      await activate(history.getByRole('button', { name: '回到這一步', exact: true }))
      await expect(section).toHaveCSS('padding-top', '24px')
      if (touch) await button('更多工具').tap()
      await expect(button('編輯歷程')).toBeVisible()
      await activate(button('快捷鍵'))
      const help = page.getByRole('dialog', { name: '快捷鍵', exact: true })
      await help.getByRole('combobox', { name: '按鍵顯示方式' }).selectOption('pc')
      await help.getByRole('searchbox', { name: '搜尋指令或快捷鍵' }).fill('存檔')
      await expect(help.getByRole('region', { name: '快捷鍵清單' })).toContainText('Ctrl+S')
      await activate(help.getByRole('button', { name: '關閉', exact: true }))
      await expect(button('快捷鍵')).toBeFocused()
      if (touch) await button('更多工具').tap()
      await entry.press('Control+Shift+f')
      await expect(page.getByRole('dialog', { name: '尋找與取代', exact: true })).toBeVisible()
      expect(errors).toEqual([])
      await info.attach('command-palette', {
        contentType: 'application/json',
        body: JSON.stringify({
          viewport,
          choiceTargets: controls,
          unavailableBeforeSelection: 'adjust-padding',
          executed: ['adjust-padding', 'edit-history'],
          beforeTop: '24px',
          appliedTop: '41px',
          restoredTop: '24px',
          escapeReturnedTo: touch ? '搜尋指令' : '預覽',
        }),
      })
    })
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '320px 快捷鍵查詢' : '1440px 快捷鍵查詢', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 680 : 900 },
      hasTouch: touch,
    })

    test('查找目前的宿主快捷鍵，切換平台並保留原操作焦點', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      await page.goto('/fixtures/viewport-sdk.html?custom-shortcut')
      const entry = page.getByRole('button', { name: 'Search commands', exact: true })
      await use(entry)
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      await palette
        .getByRole('combobox', { name: 'Search commands', exact: true })
        .fill('keyboard shortcuts')
      await use(palette.getByRole('option', { name: 'Keyboard shortcuts', exact: true }))

      const help = page.getByRole('dialog', { name: 'Keyboard shortcuts', exact: true })
      const search = help.getByRole('searchbox', { name: 'Search commands or keys' })
      const platform = help.getByRole('combobox', { name: 'Key labels' })
      const list = help.getByRole('region', { name: 'Shortcut list' })
      const bindings = list.locator('.sigil-shortcut-bindings')
      const record = help.getByRole('button', { name: 'Find by keystroke', exact: true })
      const download = help.getByRole('button', { name: 'Download shortcut list', exact: true })
      await expect(search).toBeFocused()
      await platform.selectOption('pc')
      await use(record)
      await record.press('Shift+F6')
      await expect(list.locator('dt')).toHaveText(['Focus the previous editor pane'])
      await expect(bindings).toHaveText(['Shift+F6'])
      await search.fill('zoom editing canvas')
      await expect(list.locator('dt')).toHaveText([
        'Zoom in on the editing canvas',
        'Zoom out on the editing canvas',
        'Reset editing canvas zoom to 100%',
      ])
      await expect(bindings).toHaveText(['=', '-', '0'])
      await use(record)
      await record.press('Equal')
      await expect(list.locator('dt')).toHaveText(['Zoom in on the editing canvas'])
      await expect(bindings).toHaveText(['='])
      await search.fill('ctrl+k')
      await expect(list.locator('dt')).toHaveText([
        'Search commands',
        'Pinned commands',
        'Edit link for selected text',
      ])
      await search.fill('Ctrl+Alt+K')
      await expect(list.locator('dt')).toHaveText(['Pinned commands'])
      await expect(bindings).toHaveText(['Ctrl+Alt+K'])
      await search.fill('ctrl+k')
      await use(help.getByRole('button', { name: 'Inline text', exact: true }))
      await expect(list.locator('dt')).toHaveText(['Edit link for selected text'])
      await use(help.getByRole('button', { name: 'All', exact: true }))
      await search.fill('Ctrl + Y')
      await expect(list).toContainText('No matching shortcuts.')
      await expect(download).toBeDisabled()
      await use(record)
      await expect(record).toHaveAttribute('aria-pressed', 'true')
      await record.press('Escape')
      await expect(record).toBeFocused()
      await expect(record).toHaveAttribute('aria-pressed', 'false')
      await use(record)
      await expect(record).toHaveAttribute('aria-pressed', 'true')
      await record.press('Alt+F8')
      await expect(search).toBeFocused()
      await expect(search).toHaveValue('Alt+F8')
      await expect(list.locator('dt')).toHaveText(['Replay from host'])
      await expect(bindings).toHaveText(['Alt+F8 / Ctrl+Alt+8'])
      await expect(page.locator('html')).not.toHaveAttribute('data-custom-shortcut')
      await platform.selectOption('mac')
      await expect(search).toHaveValue('⌥F8')
      await expect(bindings).toHaveText(['⌥F8 / ⌘⌥8'])
      const pending = page.waitForEvent('download')
      await use(download)
      const file = await pending
      expect(file.suggestedFilename()).toBe('sigil-keyboard-shortcuts.txt')
      expect(await readFile(await file.path(), 'utf8')).toBe(
        'Keyboard shortcuts · macOS\n\nWorkspace\nReplay from host\t⌥F8 / ⌘⌥8\n',
      )

      await use(help.getByRole('button', { name: 'Inline text', exact: true }))
      await search.fill('Shift+F1')
      await expect(list.locator('dt')).toHaveText(['Edit the previous search match'])
      await expect(bindings).toHaveText(['⇧F1'])
      await use(help.getByRole('button', { name: 'Preview', exact: true }))
      await search.fill('Shift+F8')
      await expect(list.locator('dt')).toHaveText(['Toggle keyboard focus markers'])

      await search.fill('')
      await use(help.getByRole('button', { name: 'All', exact: true }))
      await expect(list).toContainText('Find text in the preview')
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'shortcuts-320' : 'shortcuts-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled', caret: 'hide' }),
        })
      }
      const dismiss = help.getByRole('button', { name: 'Close', exact: true })
      await expect(dismiss).toBeInViewport()
      if (touch) {
        const scopes = help.getByRole('group', { name: 'Shortcut scope' }).getByRole('button')
        const sizes = await scopes.evaluateAll((buttons) =>
          buttons.map((button) => {
            const { offsetWidth, offsetHeight } = button as HTMLElement
            return Math.min(offsetWidth, offsetHeight)
          }),
        )
        for (const size of sizes) expect(size).toBeGreaterThanOrEqual(44)
      }
      await expect(
        await help.evaluate((element) => element.scrollWidth - element.clientWidth),
      ).toBe(0)
      await use(dismiss)
      await expect(entry).toBeFocused()
      await entry.press('Alt+F8')
      await expect(page.locator('html')).toHaveAttribute('data-custom-shortcut', 'ran')
      expect(errors).toEqual([])
    })

    test('從快捷鍵清單執行查到的指令，按鍵查找期間不會觸發指令', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto('/fixtures/viewport-sdk.html?custom-shortcut')
      const entry = page.getByRole('button', { name: 'Search commands', exact: true })
      await use(entry)
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      await palette.getByRole('combobox', { name: 'Search commands' }).fill('keyboard shortcuts')
      await use(palette.getByRole('option', { name: 'Keyboard shortcuts', exact: true }))
      const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
      const search = help.getByRole('searchbox', { name: 'Search commands or keys' })
      await search.fill('undo')
      await expect(help.getByText('There are no edits to undo.')).toBeVisible()
      await expect(help.getByRole('button', { name: 'Run Undo', exact: true })).toHaveCount(0)

      const record = help.getByRole('button', { name: 'Find by keystroke' })
      await use(record)
      await record.press('Alt+F8')
      const html = page.locator('html')
      await expect(html).not.toHaveAttribute('data-custom-shortcut')
      const run = help.getByRole('button', { name: 'Run Replay from host' })
      await search.press('ArrowDown')
      await expect(run).toBeFocused()
      await run.press('ArrowUp')
      await expect(search).toBeFocused()
      await search.press('ArrowDown')
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(touch ? 'shortcut-run-320.png' : 'shortcut-run-desktop.png'),
          animations: 'disabled',
        })
      }
      await use(run)
      await expect(help).toBeHidden()
      await expect(html).toHaveAttribute('data-custom-shortcut', 'ran')
      await expect(entry).toBeFocused()
      expect(errors).toEqual([])
    })

    test('新增工作區自訂快捷鍵，攔截衝突並保留宿主原有按鍵', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      await page.goto(
        '/fixtures/viewport-sdk.html?custom-shortcut&command-palette-scope=custom-keys',
      )
      const entry = page.getByRole('button', { name: 'Search commands', exact: true })
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      const query = palette.getByRole('combobox', { name: 'Search commands', exact: true })
      const help = page.getByRole('dialog', { name: 'Keyboard shortcuts', exact: true })
      const search = help.getByRole('searchbox', { name: 'Search commands or keys' })
      const record = help.getByRole('textbox', { name: 'Press a new key combination' })
      const save = help.getByRole('button', { name: 'Save shortcut' })
      const close = help.getByRole('button', { name: 'Close', exact: true })
      const add = help.getByRole('button', { name: 'Add shortcut for Replay from host' })
      const edit = help.getByRole('button', { name: 'Edit shortcut for Replay from host' })
      const html = page.locator('html')

      async function openSettings() {
        await use(entry)
        await query.fill('keyboard shortcuts')
        await use(palette.getByRole('option', { name: 'Keyboard shortcuts', exact: true }))
        await help.getByRole('combobox', { name: 'Key labels' }).selectOption('pc')
        await use(help.getByRole('button', { name: 'Customize shortcuts' }))
        await search.fill('Replay from host')
      }

      await openSettings()
      await use(add)
      await expect(record).toBeFocused()
      await record.press('y')
      await expect(record).toHaveAttribute('aria-invalid', 'true')
      await expect(help.getByRole('status')).toContainText('with a letter from A–Z')
      await record.press('ControlOrMeta+Alt+k')
      await expect(help.getByRole('status')).toHaveText(
        'This shortcut is already used by Pinned commands.',
      )
      await expect(save).toBeDisabled()
      await record.press('Escape')
      await expect(add).toBeFocused()
      await expect(search).toHaveValue('Replay from host')

      await use(add)
      await record.press('ControlOrMeta+Alt+y')
      await expect(record).toHaveValue('Ctrl+Alt+Y')
      await expect(record).toHaveAttribute('aria-invalid', 'false')
      await expect(html).not.toHaveAttribute('data-custom-shortcut')
      expect(await help.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath(touch ? 'assign-shortcut-320.png' : 'assign-shortcut-desktop.png'),
          animations: 'disabled',
          caret: 'hide',
        })
      await use(save)
      await expect(edit).toBeFocused()
      await expect(help.getByRole('status')).toHaveText('Shortcut saved.')
      await expect(help.locator('dd')).toContainText('Ctrl+Alt+Y / Alt+F8 / Ctrl+Alt+8')
      await use(close)
      await page.locator('.sigil-canvas-overlay').press('ControlOrMeta+Alt+y')
      await expect(html).toHaveAttribute('data-custom-shortcut', 'ran')

      await page.reload()
      await entry.press('ControlOrMeta+Alt+y')
      await expect(html).toHaveAttribute('data-custom-shortcut', 'ran')
      await openSettings()
      await use(edit)
      await use(help.getByRole('button', { name: 'Remove custom shortcut' }))
      await expect(add).toBeFocused()
      await expect(help.locator('dd')).toContainText('Alt+F8 / Ctrl+Alt+8')
      await use(close)

      await page.reload()
      await entry.press('ControlOrMeta+Alt+y')
      await expect(html).not.toHaveAttribute('data-custom-shortcut')
      await entry.press('Alt+F8')
      await expect(html).toHaveAttribute('data-custom-shortcut', 'ran')
      expect(errors).toEqual([])
    })

    test('可直接從所選指令設定快捷鍵，並返回原搜尋與焦點', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (button: Locator) => (touch ? button.tap() : button.press('Enter'))
      await page.goto(
        '/fixtures/viewport-sdk.html?custom-shortcut&command-palette-scope=direct-shortcut',
      )
      const entry = page.getByRole('button', { name: 'Search commands', exact: true })
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      const query = palette.getByRole('combobox', { name: 'Search commands', exact: true })
      const purpose = palette.getByRole('button', { name: 'Filter by purpose' })
      const selected = palette.getByRole('option', { name: 'Replay from host', selected: true })
      const set = palette.getByRole('button', { name: 'Set shortcut', exact: true })
      const edit = palette.getByRole('button', { name: 'Edit shortcut', exact: true })
      const pin = palette.getByRole('button', { name: 'Pin selected command', exact: true })
      const assignment = page.getByRole('dialog', { name: 'Custom shortcut for Replay from host' })
      const record = assignment.getByRole('textbox', { name: 'Press a new key combination' })
      const save = assignment.getByRole('button', { name: 'Save shortcut' })
      const back = assignment.getByRole('button', { name: 'Back to commands' })
      const canvas = page.locator('.sigil-canvas-overlay')

      await use(entry)
      await query.fill('keyboard shortcuts')
      await expect(set).toBeHidden()
      await query.fill('replay')
      await use(purpose)
      await use(palette.getByRole('button', { name: /^Workspace \(/ }))
      await expect(selected).toBeVisible()
      await expect(set).toHaveAccessibleDescription(/Replay from host/)
      if (touch) {
        await expect(set).toBeInViewport({ ratio: 1 })
        expect(
          await set.evaluate((button) => button.getBoundingClientRect().height),
        ).toBeGreaterThanOrEqual(44)
        await use(set)
      } else {
        await pin.press('Tab')
        await expect(set).toBeFocused()
        await page.keyboard.press('Enter')
      }

      await expect(record).toBeFocused()
      await expect(assignment.getByRole('searchbox')).toBeHidden()
      if (!touch) {
        await record.press('Shift+Tab')
        await expect(back).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(record).toBeFocused()
      }
      expect(
        await assignment.evaluate((element) => element.scrollWidth - element.clientWidth),
      ).toBe(0)
      if (info.project.name === 'chromium') {
        const path = info.outputPath(
          touch ? 'shortcut-editor-320.png' : 'shortcut-editor-desktop.png',
        )
        await assignment.screenshot({ path, animations: 'disabled', caret: 'hide' })
        await info.attach('shortcut-editor', { path, contentType: 'image/png' })
      }
      await record.press('ControlOrMeta+Alt+k')
      await expect(save).toBeDisabled()
      await expect(assignment.getByRole('status')).toContainText('Pinned commands')
      if (touch) await use(back)
      else await record.press('Escape')
      await expect(query).toBeFocused()
      await expect(query).toHaveValue('replay')
      await expect(purpose).toHaveAccessibleDescription('Workspace')
      await expect(selected).toHaveAccessibleDescription(/F8/i)

      await use(set)
      await record.press('ControlOrMeta+Alt+y')
      await use(save)
      await expect(query).toBeFocused()
      await expect(query).toHaveValue('replay')
      await expect(purpose).toHaveAccessibleDescription('Workspace')
      await expect(palette.getByRole('status')).toHaveText('Shortcut saved.')
      await expect(selected).toHaveAccessibleDescription(/(?:⌥|Alt\+)Y/i)
      await expect(edit).toBeVisible()
      if (info.project.name === 'chromium') {
        const path = info.outputPath(
          touch ? 'shortcut-palette-320.png' : 'shortcut-palette-desktop.png',
        )
        await palette.screenshot({ path, animations: 'disabled', caret: 'hide' })
        await info.attach('shortcut-palette', { path, contentType: 'image/png' })
      }
      await query.press('Escape')
      await expect(entry).toBeFocused()
      await canvas.press('ControlOrMeta+Alt+y')
      await expect(page.locator('html')).toHaveAttribute('data-custom-shortcut', 'ran')

      await use(entry)
      await query.fill('replay')
      await use(pin)
      const pinned = palette.getByRole('button', { name: 'Pinned', exact: true })
      await use(pinned)
      await use(edit)
      await use(assignment.getByRole('button', { name: 'Remove custom shortcut' }))
      await expect(pinned).toHaveAttribute('aria-pressed', 'true')
      await expect(query).toBeFocused()
      await expect(query).toHaveValue('replay')
      await expect(palette.getByRole('status')).toHaveText('Custom shortcut removed.')
      await expect(selected).toHaveAccessibleDescription(/F8/i)
      await expect(set).toBeVisible()
      expect(errors).toEqual([])
    })
  })
}

test('Studio 可從快捷鍵清單直接開啟尋找與取代', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const trigger = page.getByRole('button', { name: '快捷鍵', exact: true })
  await trigger.press('Enter')
  const help = page.getByRole('dialog', { name: '快捷鍵', exact: true })
  await help.getByRole('searchbox').fill('尋找與取代')
  await help.getByRole('button', { name: '執行「尋找與取代」', exact: true }).press('Enter')
  await expect(help).toBeHidden()
  const find = page.getByRole('dialog', { name: '尋找與取代', exact: true })
  await expect(find).toBeVisible()
  await find.getByRole('button', { name: '取消', exact: true }).press('Enter')
  await expect(page.locator('.sigil-workspace-rail [data-command-id="find-replace"]')).toBeFocused()
  expect(errors).toEqual([])
})

test('Studio 自訂快捷鍵可從畫布開啟尋找與取代', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/activity/')
  await page.getByRole('button', { name: '快捷鍵', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '快捷鍵', exact: true })
  await dialog.getByRole('button', { name: '自訂快捷鍵', exact: true }).click()
  await dialog.getByRole('searchbox').fill('尋找與取代')
  await dialog.getByRole('button', { name: '新增「尋找與取代」的快捷鍵' }).click()
  await dialog.getByRole('textbox', { name: '按下新的組合鍵' }).press('ControlOrMeta+Alt+y')
  await dialog.getByRole('button', { name: '儲存快捷鍵', exact: true }).click()
  await dialog.getByRole('button', { name: '關閉', exact: true }).click()
  await page.locator('.sigil-canvas-overlay').press('ControlOrMeta+Alt+y')
  await expect(page.getByRole('dialog', { name: '尋找與取代', exact: true })).toBeVisible()
  expect(errors).toEqual([])
})

test('Studio 從指令面板設定快捷鍵，可返回並從畫布執行', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/activity/')
  await page.getByRole('button', { name: '搜尋指令', exact: true }).click()
  const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
  const query = palette.getByRole('combobox', { name: '搜尋指令' })
  await query.fill('尋找與取代')
  await palette.getByRole('button', { name: '設定快捷鍵', exact: true }).click()
  const assignment = page.getByRole('dialog', { name: '「尋找與取代」的自訂快捷鍵' })
  await assignment.getByRole('textbox', { name: '按下新的組合鍵' }).press('ControlOrMeta+Alt+y')
  await assignment.getByRole('button', { name: '儲存快捷鍵', exact: true }).click()
  await expect(query).toBeFocused()
  await expect(query).toHaveValue('尋找與取代')
  await expect(palette.getByRole('button', { name: '修改快捷鍵', exact: true })).toBeVisible()
  await query.press('Escape')
  await page.locator('.sigil-canvas-overlay').press('ControlOrMeta+Alt+y')
  await expect(page.getByRole('dialog', { name: '尋找與取代', exact: true })).toBeVisible()
  expect(errors).toEqual([])
})

test.describe('320px 英文搜尋指令', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('工具列可直接觸控，使用英語介面仍可搜尋中文指令', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/')
    await page.getByRole('button', { name: '中/EN', exact: true }).tap()
    const app = page.locator('.sigil-app')
    const entry = app.getByRole('button', { name: 'Search commands', exact: true })
    await expect(entry).toBeInViewport()
    const toolbar = app.locator('.sigil-topbar')
    const toolbarBounds = (await toolbar.boundingBox())!
    expect(toolbarBounds.height).toBeLessThanOrEqual(64)
    const buttons = await toolbar.locator('button:visible').evaluateAll((controls) =>
      controls.map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect()
        return {
          name: el.getAttribute('aria-label') || el.textContent,
          x,
          width,
          height,
          hittable: el.contains(el.ownerDocument.elementFromPoint(x + width / 2, y + height / 2)),
        }
      }),
    )
    for (const b of buttons) {
      expect(Math.min(b.width, b.height), b.name ?? '').toBeGreaterThanOrEqual(44)
      expect(b.x, b.name ?? '').toBeGreaterThanOrEqual(0)
      expect(b.x + b.width, b.name ?? '').toBeLessThanOrEqual(320)
      expect(b.hittable, b.name ?? '').toBe(true)
    }
    expect(await toolbar.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('commands-320-en-toolbar.png'),
        animations: 'disabled',
      })
    await entry.tap()
    const dialog = app.getByRole('dialog', { name: 'Command palette', exact: true })
    const query = dialog.getByRole('combobox', { name: 'Search commands', exact: true })
    await expect(query).toBeFocused()
    await query.fill('歷程')
    await dialog.getByRole('option', { name: 'Edit history', exact: true }).tap()
    await expect(app.getByRole('dialog', { name: 'Edit history', exact: true })).toBeVisible()
    expect(errors).toEqual([])
    await info.attach('english-toolbar', {
      contentType: 'application/json',
      body: JSON.stringify({ toolbarBounds, buttons, query: '歷程', opened: 'Edit history' }),
    })
  })
})
