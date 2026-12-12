import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const section: ComponentNode = {
  id: 'measured-card',
  type: 'section',
  name: 'Registration card',
  style: {
    width: '224px',
    height: '112px',
    'box-sizing': 'border-box',
    padding: '8px 12px 16px 20px',
    margin: '-4px 7px 13px 5px',
    border: '2px solid #374151',
    'border-left': '6px solid #374151',
  },
  responsiveStyles: { mobile: { 'padding-bottom': '21px' } },
  children: [{ id: 'card-copy', type: 'text', content: 'Open for registration' }],
}

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio box model' : '320 px SDK box model', () => {
    test.use({
      viewport: { width: studio ? 1360 : 320, height: studio ? 860 : 740 },
      hasTouch: !studio,
    })

    test('reads computed edges and opens each existing tool on the chosen side', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&theme=dark')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator('[data-sigil-id]').first()).toBeVisible()
      await page.evaluate((node) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children: [node] })
        engine.select(node.id)
      }, section)
      const card = canvas.locator('[data-sigil-id="measured-card"]')
      await expect(card).toBeVisible()
      const readDocument = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
      const before = await readDocument()
      const t = (zh: string, en: string) => (studio ? zh : en)
      const button = (root: Page | Locator, zh: string, en: string) =>
        root.getByRole('button', { name: t(zh, en), exact: true })
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const search = button(page, '搜尋指令', 'Search commands')
      const title = t('檢查盒模型', 'Inspect box model')
      const dialog = page.getByRole('dialog', { name: title, exact: true })
      const close = button(dialog, '關閉', 'Close')

      async function openBoxModel() {
        await use(search)
        const palette = page.getByRole('dialog', { name: t('指令面板', 'Command palette') })
        const input = palette.getByRole('combobox')
        await input.fill(title)
        const command = palette.getByRole('option', { name: title, exact: true })
        if (studio) {
          await expect(command).toHaveAttribute('aria-selected', 'true')
          await input.press('Enter')
        } else await use(command)
        await expect(close).toBeFocused()
      }

      await openBoxModel()
      await expect(dialog.getByText('Registration card', { exact: true })).toBeVisible()
      await expect(dialog).toContainText(t('桌面 ·', 'Desktop ·'))
      await expect(dialog).toContainText('224px × 112px')
      await expect(dialog).toContainText(t('以邊框盒計算', 'Border-box sizing'))
      const edges = (row: string) =>
        dialog.locator(`tbody tr[data-band="${row}"]`).getByRole('cell')
      await expect(edges('margin').getByRole('button')).toHaveText(['-4px', '7px', '13px', '5px'])
      const cell = await edges('margin').getByRole('button').first().boundingBox()
      expect(cell!.width).toBeGreaterThanOrEqual(44)
      expect(cell!.height).toBeGreaterThanOrEqual(44)
      expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await expect(button(dialog, '調整左側邊框（6px）', 'Adjust Left Border (6px)')).toBeVisible()
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('canvas-box-model.png'),
          animations: 'disabled',
        })
      }
      await use(button(dialog, '調整右側外距（7px）', 'Adjust Right Margin (7px)'))
      const margin = page.getByRole('group', { name: t('調整外距', 'Adjust margin'), exact: true })
      await expect(margin.getByRole('combobox', { name: t('方向', 'Side') })).toHaveValue('right')
      const marginValue = margin.getByRole('spinbutton', { name: t('外距（px）', 'Margin (px)') })
      await expect(marginValue).toHaveValue('7')
      await marginValue.fill('10')
      await expect(card).toHaveCSS('margin-right', '10px')
      await use(button(margin, '取消', 'Cancel'))
      await expect(card).toHaveCSS('margin-right', '7px')
      expect(await readDocument()).toEqual(before)

      if (studio) {
        await page
          .getByRole('treeitem', { name: 'Registration card', exact: true })
          .press('Shift+F10')
        await use(page.getByRole('menuitem', { name: title, exact: true }))
        await expect(close).toBeFocused()
      } else await openBoxModel()
      await use(button(dialog, '調整左側邊框（6px）', 'Adjust Left Border (6px)'))
      const border = page.getByRole('group', { name: t('調整邊框', 'Adjust border'), exact: true })
      await expect(
        border.getByRole('combobox', { name: t('邊框範圍', 'Border sides') }),
      ).toHaveValue('border-left')
      await expect(
        border.getByRole('spinbutton', { name: t('線寬（px）', 'Width (px)') }),
      ).toHaveValue('6')
      await use(button(border, '取消', 'Cancel'))

      await use(button(page, '手機', 'Mobile'))
      if (studio) {
        const toolbar = page.getByRole('toolbar', { name: '元件操作' })
        await use(button(toolbar, title, title))
        await expect(close).toBeFocused()
      } else await openBoxModel()
      await expect(dialog).toContainText(t('手機 · 375 px', 'Mobile · 375 px'))
      await use(button(dialog, '調整下側內距（21px）', 'Adjust Bottom Padding (21px)'))
      const padding = page.getByRole('group', {
        name: t('調整內距', 'Adjust padding'),
        exact: true,
      })
      await expect(padding.getByRole('combobox', { name: t('方向', 'Side') })).toHaveValue('bottom')
      const value = padding.getByRole('spinbutton', { name: t('內距（px）', 'Padding (px)') })
      await expect(value).toHaveValue('21')
      await value.fill('29')
      await expect(card).toHaveCSS('padding-bottom', '29px')
      await use(button(padding, '套用內距', 'Apply padding'))
      await expect(padding).toBeHidden()
      await openBoxModel()
      await expect(
        button(dialog, '調整下側內距（29px）', 'Adjust Bottom Padding (29px)'),
      ).toBeVisible()

      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.undo()
        engine.update('measured-card', { locked: true })
      })
      await expect(edges('padding').nth(2).locator('span')).toHaveText('21px')
      await expect(dialog.getByRole('button', { name: /調整|Adjust/ })).toHaveCount(0)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('card-copy'),
      )
      await expect(dialog).toBeHidden()
      expect(errors).toEqual([])
    })

    test('searches, copies and edits computed styles with their authored device values', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            async writeText(text: string) {
              if (sessionStorage.getItem('block-copy')) throw new Error('Clipboard unavailable')
              sessionStorage.setItem('computed-style-copy', text)
            },
          },
        })
      })
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&theme=dark')
      const card = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-sigil-id="measured-card"]')
      await expect(
        page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id]').first(),
      ).toBeVisible()
      await page.evaluate(
        (node) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children: [node] })
          engine.select(node.id)
        },
        {
          ...section,
          style: {
            ...section.style,
            '--registration-ink': '#245a69',
            'background-color': 'var(--registration-ink)',
            'font-size': 'calc(10px + 5px)',
          },
          responsiveStyles: {
            mobile: { ...section.responsiveStyles?.mobile, 'font-size': 'calc(10px + 8px)' },
          },
        },
      )
      const t = (zh: string, en: string) => (studio ? zh : en)
      const button = (root: Page | Locator, zh: string, en: string) =>
        root.getByRole('button', { name: t(zh, en), exact: true })
      const use = async (control: Locator) => {
        await expect(control).toBeEnabled()
        return studio ? control.press('Enter') : control.tap()
      }
      const title = t('檢查盒模型', 'Inspect box model')
      const dialog = page.getByRole('dialog', { name: title, exact: true })
      const readDocument = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
      const readClipboard = () => page.evaluate(() => sessionStorage.getItem('computed-style-copy'))
      async function inspectStyles() {
        await use(button(page, '搜尋指令', 'Search commands'))
        const palette = page.getByRole('dialog', { name: t('指令面板', 'Command palette') })
        const input = palette.getByRole('combobox')
        await input.fill(title)
        const command = palette.getByRole('option', { name: title, exact: true })
        if (studio) {
          await expect(command).toHaveAttribute('aria-selected', 'true')
          await input.press('Enter')
        } else await use(command)
        await use(button(dialog, '生效樣式', 'Computed styles'))
      }
      const query = dialog.getByRole('searchbox', {
        name: t('搜尋 CSS 屬性或數值', 'Search CSS properties or values'),
      })
      const category = dialog.getByRole('combobox', { name: t('分類', 'Category') })
      const row = dialog.getByRole('listitem')
      const property = (name: string) => row.filter({ has: page.getByText(name, { exact: true }) })
      const before = await readDocument()
      await expect(card).toHaveCSS('font-size', '15px')
      await inspectStyles()
      await category.selectOption('layout')
      await query.fill('font size')
      await expect(row).toHaveCount(0)
      await expect(
        dialog.getByText(
          t(
            '找不到相符的樣式。試試 CSS 屬性名稱或切換分類。',
            'No matches. Try a CSS property name or switch categories.',
          ),
        ),
      ).toBeVisible()
      await category.selectOption('text')
      await expect(row).toHaveCount(1)
      await expect(dialog.getByText(t('1 個屬性', '1 property'), { exact: true })).toBeVisible()
      const fontSize = property('font-size')
      await expect(fontSize).toContainText('15px')
      await expect(fontSize).toContainText('calc(10px + 5px)')
      await expect(fontSize).toContainText(t('元件設定（桌面）', 'Component setting (Desktop)'))
      const copy = button(fontSize, '複製 font-size 的畫布值', 'Copy canvas value for font-size')
      await use(copy)
      await expect.poll(readClipboard).toBe('font-size: 15px;')
      expect(await readDocument()).toEqual(before)
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('canvas-computed-styles.png'),
          animations: 'disabled',
        })

      await query.fill('registration-ink')
      await category.selectOption('appearance')
      await expect(property('background-color')).toContainText('var(--registration-ink)')
      await expect(property('background-color')).toContainText('rgb(36, 90, 105)')
      await category.selectOption('other')
      await expect(row).toHaveCount(1)
      await expect(property('--registration-ink')).toContainText('#245a69')
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      await use(button(dialog, '盒模型', 'Box model'))
      await expect(dialog.getByText('224px × 112px', { exact: true })).toBeVisible()
      await use(button(dialog, '生效樣式', 'Computed styles'))
      await expect(query).toHaveValue('registration-ink')
      await expect(category).toHaveValue('other')
      await use(button(dialog, '關閉', 'Close'))

      await use(button(page, '手機', 'Mobile'))
      await expect(card).toHaveCSS('font-size', '18px')
      await inspectStyles()
      await query.fill('font-size')
      await expect(fontSize).toContainText('18px')
      await expect(fontSize).toContainText(t('元件設定（手機）', 'Component setting (Mobile)'))
      await copy.focus()
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('measured-card', { responsiveStyles: { mobile: { 'font-size': '20px' } } })
        sessionStorage.setItem('block-copy', 'true')
      })
      await expect(fontSize).toContainText('20px')
      await expect(copy).toBeFocused()
      await use(copy)
      await expect(
        dialog.getByText(
          t(
            '無法存取剪貼簿。可直接選取數值複製。',
            'Clipboard unavailable. Select the value to copy it.',
          ),
        ),
      ).toBeVisible()
      await query.fill('padding-bottom')
      await category.selectOption('spacing')
      const bottom = property('padding-bottom')
      await expect(bottom).toContainText(t('元件設定（手機）', 'Component setting (Mobile)'))
      await expect(bottom).toContainText('21px')
      const editPadding = button(bottom, '調整 padding-bottom', 'Edit padding-bottom')
      const padding = page.getByRole('group', {
        name: t('調整內距', 'Adjust padding'),
        exact: true,
      })
      const value = padding.getByRole('spinbutton', { name: t('內距（px）', 'Padding (px)') })
      const beforeEdit = await readDocument()
      await use(editPadding)
      await expect(dialog).toBeHidden()
      await expect(padding.getByRole('combobox', { name: t('方向', 'Side') })).toHaveValue('bottom')
      await expect(value).toHaveValue('21')
      await value.fill('29')
      await expect(card).toHaveCSS('padding-bottom', '29px')
      expect(await readDocument()).toEqual(beforeEdit)
      await use(button(padding, '取消', 'Cancel'))
      await expect(editPadding).toBeFocused()
      await expect(card).toHaveCSS('padding-bottom', '21px')
      expect(await readDocument()).toEqual(beforeEdit)
      await use(editPadding)
      await value.fill('33')
      await use(button(padding, '套用內距', 'Apply padding'))
      await expect(editPadding).toBeFocused()
      await expect(bottom).toContainText('33px')
      await expect(query).toHaveValue('padding-bottom')
      await expect(category).toHaveValue('spacing')
      await expect(card).toHaveCSS('padding-bottom', '33px')
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('computed-style-edit.png'),
          animations: 'disabled',
        })
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect(bottom).toContainText('21px')
      await expect(editPadding).toBeFocused()
      expect(await readDocument()).toEqual(beforeEdit)

      await category.selectOption('appearance')
      await query.fill('background-color')
      const editFill = button(
        property('background-color'),
        '調整 background-color',
        'Edit background-color',
      )
      await use(editFill)
      const fill = page.getByRole('group', {
        name: t('調整背景顏色', 'Adjust background color'),
        exact: true,
      })
      await use(button(fill, '透明度', 'Opacity'))
      const opacity = page.getByRole('group', {
        name: t('調整不透明度', 'Adjust opacity'),
        exact: true,
      })
      await expect(dialog).toBeHidden()
      await use(button(opacity, '取消', 'Cancel'))
      await expect(editFill).toBeFocused()
      expect(await readDocument()).toEqual(beforeEdit)

      await use(editFill)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('card-copy'),
      )
      await expect(fill).toBeHidden()
      await expect(dialog).toBeHidden()
      expect(await readDocument()).toEqual(beforeEdit)
      expect(errors).toEqual([])
    })
  })
}
