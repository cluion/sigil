import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const layout: ComponentNode = {
  id: 'space-row',
  type: 'section',
  style: { display: 'flex', gap: '12px' },
  responsiveStyles: { mobile: { gap: '20px' } },
  children: ['Alpha', 'Bravo', 'Charlie', 'Delta'].map((content, index) => ({
    id: 'space-card-' + index,
    type: 'button',
    content,
    style: {
      flex: '0 0 50px',
      height: '44px',
      margin: '0',
      'box-sizing': 'border-box',
      ...(index === 1 && { 'margin-inline-end': '6px' }),
      ...(index === 2 && { 'margin-inline-end': '-20px' }),
    },
  })),
}

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio spacing overview' : '320 px SDK spacing overview', () => {
    test.use({
      viewport: { width: studio ? 1360 : 320, height: studio ? 860 : 650 },
      hasTouch: !studio,
    })

    test('adjusts a filtered pair on the canvas and returns to freshly measured spacing', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&theme=dark')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator('[data-sigil-id]').first()).toBeVisible()
      await page.evaluate((node) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children: [node] })
      }, layout)
      await expect(canvas.locator('[data-sigil-id="space-card-0"]')).toBeVisible()
      const readDocument = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
      const before = await readDocument()
      const t = (zh: string, en: string) => (studio ? zh : en)
      const button = (owner: Page | Locator, zh: string, en: string) =>
        owner.getByRole('button', { name: t(zh, en), exact: true })
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      await use(button(page, '桌面', 'Desktop'))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.select('space-card-0'),
      )
      await use(button(page, '搜尋指令', 'Search commands'))
      const palette = page.getByRole('dialog', { name: t('指令面板', 'Command palette') })
      const command = t('選取同類圖層', 'Select matching layers')
      await palette.getByRole('combobox').fill(command)
      await use(palette.getByRole('option', { name: command, exact: true }))
      const group = page.getByRole('group', {
        name: t('畫布多選', 'Canvas selection'),
        exact: true,
      })
      await expect(group.getByRole('status')).toContainText('4')
      await use(button(group, '量測距離', 'Measure spacing'))
      const overview = button(group, '距離總覽', 'Spacing overview')
      const dialog = page.getByRole('dialog', {
        name: t('距離總覽', 'Spacing overview'),
        exact: true,
      })
      const filter = dialog.getByRole('combobox', { name: t('篩選距離', 'Filter spacing') })
      const rows = dialog.getByRole('listitem')
      const bounds = canvas.locator('[data-sigil-measured-bounds]')
      const readout = group.locator('.sigil-canvas-layer-selection-measurement')

      await use(overview)
      await expect(filter).toBeFocused()
      await expect(rows).toHaveCount(3)
      await expect(rows.nth(0)).toContainText(t('水平 12 px', 'Horizontal 12 px'))
      await expect(rows.nth(1)).toContainText(t('水平 18 px', 'Horizontal 18 px'))
      await expect(rows.nth(2)).toContainText(t('外框重疊 8 × 44 px', 'Bounds overlap 8 × 44 px'))
      await expect(rows.nth(0).getByRole('button', { name: /^Alpha ↔ Bravo/ })).toHaveAttribute(
        'aria-current',
        'true',
      )
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('spacing-overview.png'),
          animations: 'disabled',
        })
      await filter.selectOption('overlap')
      await expect(rows).toHaveCount(1)
      const adjust = button(
        dialog,
        '調整容器間距 · Charlie ↔ Delta',
        'Adjust container gaps · Charlie ↔ Delta',
      )
      const gapForm = page.getByRole('form', { name: t('調整間距', 'Adjust gaps'), exact: true })
      const column = gapForm.getByRole('textbox', { name: t('欄間距', 'Column gap'), exact: true })
      const container = canvas.locator('[data-sigil-id="space-row"]')
      await use(adjust)
      await expect(dialog).toBeHidden()
      await expect(bounds).toHaveText(['Charlie', 'Delta'])
      await expect(column).toBeFocused()
      await column.fill('16px')
      await expect(container).toHaveCSS('column-gap', '16px')
      expect(await readDocument()).toEqual(before)
      await use(button(gapForm, '取消', 'Cancel'))
      await expect(dialog).toBeVisible()
      await expect(filter).toHaveValue('overlap')
      await expect(adjust).toBeFocused()
      await expect(rows).toContainText(t('外框重疊 8 × 44 px', 'Bounds overlap 8 × 44 px'))
      await expect(container).toHaveCSS('column-gap', '12px')

      await use(adjust)
      await column.fill('28px')
      await use(button(gapForm, '套用間距', 'Apply gaps'))
      await expect(dialog).toBeVisible()
      await expect(filter).toHaveValue('overlap')
      await expect(filter).toBeFocused()
      await expect(rows).toHaveCount(0)
      await filter.selectOption('all')
      await expect(rows.nth(2)).toContainText(t('水平 8 px', 'Horizontal 8 px'))
      await expect(container).toHaveCSS('column-gap', '28px')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await readDocument()).toEqual(before)
      await filter.selectOption('overlap')
      await use(rows.getByRole('button', { name: /^Charlie ↔ Delta/ }))
      await expect(dialog).toBeHidden()
      await expect(overview).toBeFocused()
      await expect(bounds).toHaveText(['Charlie', 'Delta'])
      await expect(readout).toHaveText(t('外框重疊 8 × 44 px', 'Bounds overlap 8 × 44 px'))
      await expect(
        canvas.locator('[data-sigil-selected], [data-sigil-batch-selected]'),
      ).toHaveCount(4)
      expect(await readDocument()).toEqual(before)

      await use(button(page, '手機', 'Mobile'))
      await use(overview)
      await expect(rows.nth(0)).toContainText(t('水平 20 px', 'Horizontal 20 px'))
      await expect(rows.nth(1)).toContainText(t('水平 26 px', 'Horizontal 26 px'))
      await expect(rows.nth(2)).toContainText(t('外框相接 · 0 px', 'Bounds touch · 0 px'))
      await expect(rows.nth(2).getByRole('button', { name: /^Charlie ↔ Delta/ })).toHaveAttribute(
        'aria-current',
        'true',
      )
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('space-card-1', {
          responsiveStyles: { mobile: { 'margin-inline-end': '14px' } },
        }),
      )
      await expect(rows.nth(1)).toContainText(t('水平 34 px', 'Horizontal 34 px'))
      await use(button(dialog, '關閉', 'Close'))
      await expect(bounds).toHaveText(['Charlie', 'Delta'])

      await use(overview)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.remove('space-card-2'),
      )
      await expect(dialog.getByRole('status')).toContainText(
        t('選取已變更', 'The selection changed'),
      )
      await expect(rows).toHaveCount(0)
      await use(button(dialog, '關閉', 'Close'))
      expect(errors).toEqual([])
    })
  })
}
