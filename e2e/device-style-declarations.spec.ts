import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { findNode, type HistoryEngine } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { createActivityDocument } from '../examples/laravel/resources/js/activity-template'
import { prepareDemo } from './demo-fixture'

test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

for (const touch of [false, true]) {
  test.describe(touch ? '320 px CSS 宣告' : '桌面 CSS 宣告', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 810 }, hasTouch: touch })

    test('finds layers from a CSS declaration and returns to the original viewport and control', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(`/fixtures/viewport-sdk.html?sections&theme=${touch ? 'dark' : 'light'}`)
      const before = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          responsiveStyles: { mobile: { 'padding-inline': '12px 24px' } },
        })
        engine.update('reserve-0', { style: { 'padding-inline': '18px' } })
        engine.update('reserve-1', { style: { 'padding-inline': '12px 24px' } })
        engine.select('heading')
        return engine.toJSON()
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const query = page.getByRole('searchbox', { name: 'Search layers', exact: true })
      await query.fill('Workshop agenda')
      if (touch) {
        await use(button('Search commands'))
        const commands = page.getByRole('combobox', { name: 'Search commands' })
        await commands.fill('Open component properties')
        await use(page.getByRole('option', { name: /^Open component properties/ }))
      }
      await use(page.locator('.sigil-viewport-width-trigger'))
      const width = page
        .getByRole('dialog', { name: 'Canvas width' })
        .getByRole('spinbutton', { name: 'Width (px)' })
      await width.fill('412')
      await width.press('Enter')
      await expect(width).toBeHidden()

      const declarations = page.locator('.sigil-sdk-props .sigil-device-declarations')
      const summary = declarations.locator(':scope > summary')
      await use(summary)
      const find = declarations.getByRole('button', {
        name: 'Find layers declaring padding-inline',
      })
      await expect(find).toBeVisible()
      expect((await find.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await use(find)
      await expect(query).toBeFocused()
      await expect(query).toHaveValue('style:padding-inline')
      const results = page.locator('.sigil-layer-search [data-layer-result]')
      await expect(results).toHaveCount(3)
      const next = page.locator('.sigil-layer-search [data-layer-result="reserve-0"]')
      await expect(next).toContainText('Desktop · padding-inline: 18px')
      const sameValue = button('Same value')
      const back = button('Back to CSS declaration')
      await use(sameValue)
      await expect(sameValue).toHaveAttribute('aria-pressed', 'true')
      if (touch) {
        const sameRow = await Promise.all([back.boundingBox(), sameValue.boundingBox()])
        expect(sameRow[0]?.y).toBe(sameRow[1]?.y)
      } else await expect(sameValue).toBeFocused()
      await expect(query).toHaveValue('style:padding-inline="12px 24px"')
      await expect(results).toHaveCount(2)
      await expect(next).toHaveCount(0)
      await expect(results.first()).toContainText('Mobile · padding-inline: 12px 24px')
      await expect(results.last()).toContainText('Desktop · padding-inline: 12px 24px')
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('same-style-value-320.png'),
          animations: 'disabled',
        })
      await use(sameValue)
      await expect(sameValue).toHaveAttribute('aria-pressed', 'false')
      await expect(results).toHaveCount(3)
      await expect(back).toBeVisible()
      await use(button('Desktop'))
      await use(next)
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator('[data-sigil-id="reserve-0"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await use(back)
      await expect(canvas.locator('[data-sigil-id="heading"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await expect(button('Mobile')).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('.sigil-viewport-width-trigger')).toContainText('412')
      await expect(find).toBeFocused()
      await expect(find).toBeInViewport()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('find-declarations-320.png'),
          animations: 'disabled',
        })
      if (touch) await use(button('Back to layers'))
      await expect(query).toHaveValue('Workshop agenda')
      const after = await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON(),
      )
      expect(after).toEqual(before)
      expect(errors).toEqual([])
    })

    test('filters declarations and reviews selections from different searches before removing them', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(`/fixtures/viewport-sdk.html?sections&theme=${touch ? 'dark' : 'light'}`)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          responsiveStyles: {
            mobile: {
              padding: '18px',
              'padding-bottom': '22px',
              'margin-top': '12px',
              'margin-bottom': '12px',
              'border-radius': '9px',
            },
          },
        })
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const check = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      const panel = page.locator('.sigil-sdk-settings')
      await use(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      await use(page.getByRole('button', { name: 'Mobile', exact: true }))
      const declarations = panel.locator('.sigil-device-declarations')
      await use(declarations.locator('summary'))
      await use(declarations.getByRole('button', { name: 'Remove several', exact: true }))
      const dialog = page.getByRole('dialog', { name: 'Remove style declarations' })
      const search = dialog.getByRole('searchbox', { name: 'Search declarations' })
      const all = dialog.getByRole('checkbox', { name: 'Select all results', exact: true })
      const summary = dialog.getByRole('status')
      const list = dialog.getByRole('list')
      const rows = list.getByRole('checkbox')
      const selected = dialog.getByRole('button', { name: 'Show selected', exact: true })
      const backToSearch = dialog.getByRole('button', { name: 'Back to search', exact: true })
      const apply = dialog.getByRole('button', { name: 'Remove selected', exact: true })
      await search.fill('padding')
      await expect(rows).toHaveCount(2)
      await check(all)
      await expect(summary).toHaveText('2 matches · 2 selected')
      await search.press('Enter')
      await expect(dialog).toBeVisible()
      await search.fill('no such declaration')
      await expect(dialog.getByText('No matching declarations.', { exact: true })).toBeVisible()
      await expect(all).toBeDisabled()
      await expect(summary).toHaveText('0 matches · 2 selected · 2 outside the filter')
      await use(dialog.getByRole('button', { name: 'Clear search', exact: true }))
      await expect(search).toBeFocused()
      await expect(search).toHaveValue('')

      await search.fill('MARGIN 12px')
      await expect(rows).toHaveCount(2)
      await check(all)
      await expect(summary).toHaveText('2 matches · 4 selected · 2 outside the filter')
      await search.fill('padding')
      await expect(all).toBeChecked()
      await check(all)
      await expect(summary).toHaveText('2 matches · 2 selected · 2 outside the filter')
      await search.fill('padding-bottom')
      await check(all)
      await expect(summary).toHaveText('1 match · 3 selected · 2 outside the filter')
      await use(selected)
      await expect(backToSearch).toBeVisible()
      await expect(search).toBeHidden()
      await expect(rows).toHaveCount(3)
      if (touch) {
        expect((await backToSearch.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        await capture(page, info, 'filtered-declarations-selected')
      }
      await check(list.getByRole('checkbox', { name: /^margin-top / }))
      await expect(rows).toHaveCount(2)
      await expect(list.getByRole('checkbox', { name: /^margin-bottom / })).toBeChecked()
      if (touch) await use(backToSearch)
      else await page.keyboard.press('Escape')
      await expect(backToSearch).toBeHidden()
      await expect(search).toBeVisible()
      await expect(search).toHaveValue('padding-bottom')
      await expect(summary).toHaveText('1 match · 2 selected · 1 outside the filter')

      const getStyles = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          return engine.getTree().children!.find(({ id }) => id === 'heading')!.responsiveStyles
            ?.mobile
        })
      const before = await getStyles()
      await use(dialog.getByRole('button', { name: 'Preview layout', exact: true }))
      await expect(dialog.locator('iframe[title="Style preview"]')).toBeVisible()
      expect(await getStyles()).toEqual(before)
      await use(dialog.getByRole('button', { name: 'Back to declarations', exact: true }))
      await expect(search).toHaveValue('padding-bottom')
      await expect(summary).toHaveText('1 match · 2 selected · 1 outside the filter')
      await use(apply)
      await expect(dialog).toBeHidden()
      expect(await getStyles()).toEqual({
        'font-size': '16px',
        padding: '18px',
        'margin-top': '12px',
        'border-radius': '9px',
      })
      expect(
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
        ),
      ).toBe(true)
      expect(await getStyles()).toEqual(before)
      expect(errors).toEqual([])
    })

    test('貼上 CSS 可定位錯誤、預覽修改並一次套用至目前裝置', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.insert(engine.getTree().id, {
          id: 'preview-scroll-tail',
          type: 'section',
          style: { 'min-height': '900px' },
        })
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-sdk-settings')
      await use(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      await use(page.getByRole('button', { name: 'Mobile', exact: true }))
      const declarations = panel.locator('.sigil-device-declarations')
      await use(declarations.locator('summary'))
      await use(declarations.getByRole('button', { name: 'Paste CSS declarations', exact: true }))

      const dialog = page.getByRole('dialog', { name: 'Paste CSS declarations' })
      const source = dialog.getByRole('textbox', { name: 'CSS declarations' })
      const review = dialog.getByRole('button', { name: 'Review declarations' })
      const apply = dialog.getByRole('button', { name: 'Apply declarations' })
      const title = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 })
      const read = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          const heading = engine.getTree().children?.find(({ id }) => id === 'heading')
          return {
            title: {
              base: heading?.style,
              tablet: heading?.responsiveStyles?.tablet,
              mobile: heading?.responsiveStyles?.mobile,
            },
            history: (engine as HistoryEngine).getHistory().entries.length,
          }
        })

      const invalid = 'padding: 12px 16px;\nfont-size: jumbo;'
      await source.fill(invalid)
      await use(review)
      await expect(dialog.getByRole('alert')).toHaveText(
        'Line 2 has an invalid font-size declaration.',
      )
      await expect(source).toBeFocused()
      expect(
        await source.evaluate((el: HTMLTextAreaElement) =>
          el.value.slice(el.selectionStart, el.selectionEnd),
        ),
      ).toBe('font-size: jumbo;')
      const css = 'font-size: 37px;\npadding: 12px 16px;\npadding-bottom: 31px;'
      await source.fill(css)
      await use(review)
      await expect(
        dialog.getByRole('list', { name: 'Review declarations' }).getByRole('listitem'),
      ).toHaveCount(3)
      await expect(title).toHaveCSS('font-size', '16px')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', { responsiveStyles: { mobile: { 'font-size': '21px' } } })
      })
      await expect(source).toHaveValue(css)
      await expect(dialog.getByRole('alert')).toContainText('The page changed.')
      await expect(apply).toBeHidden()
      const before = await read()
      await use(review)
      const font = dialog.getByRole('listitem').filter({ hasText: 'font-size' })
      await expect(font).toContainText('21px')
      await expect(font).toContainText('37px')
      await capture(page, info, touch ? 'css-paste-review-320' : 'css-paste-review')
      await use(dialog.getByRole('button', { name: 'Preview layout' }))
      const preview = dialog.locator('iframe[title="Style preview"]')
      const previewDevice = dialog.getByRole('combobox', { name: 'Preview device', exact: true })
      await expect(previewDevice).toHaveValue('mobile')
      await expect.poll(() => readHeadingStyle(preview, 'font-size')).toBe('37px')
      await expect.poll(() => readHeadingStyle(preview, 'padding-bottom')).toBe('31px')
      await previewDevice.selectOption('tablet')
      await expect(previewDevice).toHaveAccessibleDescription('Applying saves Mobile styles.')
      await expect.poll(() => readHeadingStyle(preview, 'font-size')).toBe('24px')
      await previewDevice.selectOption('mobile')
      await expect.poll(() => readHeadingStyle(preview, 'font-size')).toBe('37px')
      await use(dialog.getByRole('button', { name: 'Before', exact: true }))
      await expect.poll(() => readHeadingStyle(preview, 'font-size')).toBe('21px')
      await use(dialog.getByRole('button', { name: 'Compare both', exact: true }))
      const computedStyles = dialog.getByRole('button', { name: 'Style differences', exact: true })
      await expect(computedStyles).toBeEnabled()
      await use(computedStyles)
      const differences = dialog.getByRole('region', { name: 'Style differences', exact: true })
      await expect(
        differences.getByRole('row', { name: /^font-size/ }).getByRole('cell'),
      ).toHaveText(['21px', '37px'])
      await expect(
        differences.getByRole('row', { name: /^padding-bottom/ }).getByRole('cell'),
      ).toHaveText(['0px', '31px'])
      await use(differences.getByRole('button', { name: 'Close style differences', exact: true }))

      const beforeFrame = dialog.locator('iframe[title="Before"]')
      const afterFrame = dialog.locator('iframe[title="After"]')
      const overlay = dialog.getByRole('button', { name: 'Overlay comparison', exact: true })
      const divider = dialog.getByRole('slider', { name: 'Overlay divider position' })
      const panes = dialog.locator('.sigil-style-preview-panes')
      await use(overlay)
      await expect(overlay).toHaveAttribute('aria-pressed', 'true')
      await expect(divider).toHaveValue('50')
      await expect(divider).toHaveAttribute('aria-valuetext', '50% before, 50% after')
      await expect(dialog.getByRole('button', { name: 'Sync scrolling', exact: true })).toBeHidden()
      await expect
        .poll(async () => {
          const boxes = await Promise.all([beforeFrame.boundingBox(), afterFrame.boundingBox()])
          return (
            boxes.every((box) => box && box.width > 0 && box.height > 0) &&
            JSON.stringify(boxes[0]) === JSON.stringify(boxes[1])
          )
        })
        .toBe(true)
      await capture(page, info, touch ? 'css-overlay-comparison-320' : 'css-overlay-comparison')
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('style-overlay-320.png'),
          animations: 'disabled',
        })
      }
      const rangeBox = (await divider.boundingBox())!
      if (touch) {
        await divider.tap({ position: { x: rangeBox.width * 0.72, y: rangeBox.height / 2 } })
      } else {
        await page.mouse.move(rangeBox.x + rangeBox.width / 2, rangeBox.y + rangeBox.height / 2)
        await page.mouse.down()
        await page.mouse.move(rangeBox.x + rangeBox.width * 0.72, rangeBox.y + rangeBox.height / 2)
        await page.mouse.up()
      }
      await expect
        .poll(() => divider.evaluate((element: HTMLInputElement) => element.valueAsNumber))
        .toBeGreaterThan(55)
      await divider.press('Home')
      await expect(divider).toHaveValue('0')
      await expect(panes).toHaveAttribute('data-overlay-end', '')
      await divider.press('End')
      await expect(divider).toHaveValue('100')
      await divider.press('ArrowLeft')
      await expect(divider).toHaveValue('99')
      await expect(panes).not.toHaveAttribute('data-overlay-end')
      await expect(panes).toHaveCSS('--st-overlay-reveal', '99%')
      await expect.poll(() => readHeadingStyle(beforeFrame, 'font-size')).toBe('21px')
      await expect.poll(() => readHeadingStyle(afterFrame, 'font-size')).toBe('37px')
      const afterViewport = panes
        .locator('.sigil-style-preview-pane')
        .last()
        .locator('[role=region]')
      await afterViewport.evaluate((node) => {
        node.scrollTop = 90
      })
      const scrollY = (node: HTMLIFrameElement) => node.contentWindow!.scrollY
      await expect
        .poll(async () => {
          const [original, changed] = await Promise.all([
            beforeFrame.evaluate(scrollY),
            afterFrame.evaluate(scrollY),
          ])
          return changed > 20 && Math.abs(original - changed) <= 1
        })
        .toBe(true)
      const scrollBoundary = dialog.getByText('One preview has reached its scroll limit.', {
        exact: true,
      })
      await afterViewport.evaluate((node) => {
        node.scrollTop = node.scrollHeight
      })
      await expect(scrollBoundary).toBeVisible()
      await afterViewport.evaluate((node) => {
        node.scrollTop = 0
      })
      await expect(scrollBoundary).toBeHidden()
      await use(dialog.getByRole('button', { name: 'Before', exact: true }))
      await expect(panes).not.toHaveAttribute('data-comparing')
      await expect(divider).toBeHidden()
      await use(overlay)
      await expect(divider).toHaveValue('99')
      await expect(panes).toHaveAttribute('data-overlay', '')

      const widthButton = dialog.getByRole('button', { name: /^Preview width \(/ })
      const widthDialog = page.getByRole('dialog', { name: 'Preview width', exact: true })
      const widthInput = widthDialog.getByRole('spinbutton', { name: 'Width (px)', exact: true })
      const applyWidth = widthDialog.getByRole('button', { name: 'Apply', exact: true })
      const initialWidth = await afterFrame.evaluate((frame) => getComputedStyle(frame).width)
      await use(widthButton)
      await expect(widthInput).toBeFocused()
      await widthInput.fill('0')
      await use(applyWidth)
      await expect(widthDialog.getByRole('alert')).toContainText('Enter a whole number')
      await expect(afterFrame).toHaveCSS('width', initialWidth)
      await widthInput.fill('480')
      await capture(page, info, 'css-preview-breakpoint-picker')
      await use(widthDialog.getByRole('button', { name: '480 px · Mobile', exact: true }))
      await expect(widthButton).toBeFocused()
      await expect(previewDevice).toHaveValue('mobile')
      await expect(beforeFrame).toHaveCSS('width', '480px')
      await expect(afterFrame).toHaveCSS('width', '480px')
      await expect.poll(() => readHeadingStyle(beforeFrame, 'font-size')).toBe('21px')
      await expect.poll(() => readHeadingStyle(afterFrame, 'font-size')).toBe('37px')

      await use(widthButton)
      await widthInput.fill('481')
      await use(applyWidth)
      await expect(previewDevice).toHaveValue('tablet')
      await expect(previewDevice).toHaveAccessibleDescription('Applying saves Mobile styles.')
      await expect(beforeFrame).toHaveCSS('width', '481px')
      await expect(afterFrame).toHaveCSS('width', '481px')
      await expect.poll(() => readHeadingStyle(beforeFrame, 'font-size')).toBe('24px')
      await expect.poll(() => readHeadingStyle(afterFrame, 'font-size')).toBe('24px')
      await capture(page, info, 'css-preview-breakpoint-comparison')

      await use(dialog.getByRole('button', { name: 'Back to review', exact: true }))
      await use(dialog.getByRole('button', { name: 'Preview layout', exact: true }))
      await expect(overlay).toHaveAttribute('aria-pressed', 'true')
      await expect(divider).toHaveValue('99')
      await use(dialog.getByRole('button', { name: 'Compare both', exact: true }))
      await expect(overlay).toHaveAttribute('aria-pressed', 'false')
      await expect(divider).toBeHidden()
      await expect(
        dialog.getByRole('button', { name: 'Sync scrolling', exact: true }),
      ).toBeVisible()
      await expect(previewDevice).toHaveValue('tablet')
      await expect(afterFrame).toHaveCSS('width', '481px')
      await previewDevice.selectOption('mobile')
      await expect(afterFrame).toHaveCSS('width', '480px')
      await use(widthButton)
      await use(widthDialog.getByRole('button', { name: 'Use device preset', exact: true }))
      await expect(afterFrame).toHaveCSS('width', '375px')
      await expect(title).toHaveCSS('font-size', '21px')
      expect(await read()).toEqual(before)
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(title).toHaveCSS('font-size', '37px')
      await expect(title).toHaveCSS('padding-bottom', '31px')
      const applied = await read()
      expect(applied.history).toBe(before.history + 1)
      expect(applied.title).toEqual({
        ...before.title,
        mobile: {
          ...before.title.mobile,
          'font-size': '37px',
          padding: '12px 16px',
          'padding-bottom': '31px',
        },
      })
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect(title).toHaveCSS('font-size', '21px')
      expect(errors).toEqual([])
    })

    test('批次貼上 CSS 可搜尋、逐項核對與套用勾選的宣告', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const toggle = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          responsiveStyles: { mobile: { padding: '10px', 'padding-left': '12px' } },
        })
      })
      const panel = page.locator('.sigil-sdk-settings')
      await use(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      await use(page.getByRole('button', { name: 'Mobile', exact: true }))
      const declarations = panel.locator('.sigil-device-declarations')
      await use(declarations.locator('summary'))
      await use(declarations.getByRole('button', { name: 'Paste CSS declarations', exact: true }))
      const dialog = page.getByRole('dialog', { name: 'Paste CSS declarations' })
      const source = dialog.getByRole('textbox', { name: 'CSS declarations' })
      const review = dialog.getByRole('button', { name: 'Review declarations', exact: true })
      const previewAction = dialog.getByRole('button', { name: 'Preview layout', exact: true })
      const apply = dialog.getByRole('button', { name: 'Apply declarations', exact: true })
      const select = (name: string) => dialog.getByRole('checkbox', { name, exact: true })
      const all = select('Select all declarations')
      const allResults = select('Select all results')
      const search = dialog.getByRole('searchbox', { name: 'Search CSS properties or values' })
      const clear = dialog.getByRole('button', { name: 'Clear search', exact: true })
      const selected = dialog.getByRole('button', { name: 'Show selected', exact: true })
      const backToSearch = dialog.getByRole('button', { name: 'Back to search', exact: true })
      const rows = dialog.getByRole('listitem')
      const status = dialog.getByRole('status', { name: '' }).filter({ hasText: /selected/ })
      await source.fill('padding-left: 31px;\npadding: 18px;\noutline-offset: 5px;')
      await use(review)
      await expect(all).toBeChecked()
      await expect(status).toHaveText('3 of 3 selected')
      await toggle(all)
      await expect(status).toHaveText('Nothing is selected.')
      await expect(previewAction).toBeDisabled()
      await expect(apply).toBeDisabled()
      await expect(selected).toBeDisabled()
      await toggle(all)
      await search.fill('31px')
      await expect(rows).toHaveCount(1)
      await use(selected)
      await expect(search).toBeHidden()
      await expect(rows).toHaveCount(3)
      await expect(select('padding-left')).toHaveAccessibleDescription(
        'Later shorthand padding expands to 18px for this property.',
      )
      await capture(page, info, 'css-paste-review-all-selected')
      await toggle(select('padding'))
      await expect(rows).toHaveCount(2)
      await expect(select('outline-offset')).toBeFocused()
      await expect(select('padding-left')).toHaveAccessibleDescription('')
      await toggle(select('outline-offset'))
      await expect(select('padding-left')).toBeFocused()
      await toggle(select('padding-left'))
      await expect(rows).toHaveCount(0)
      await expect(backToSearch).toBeFocused()
      await expect(status).toHaveText('Nothing is selected.')
      await expect(apply).toBeDisabled()
      await use(backToSearch)
      await expect(search).toBeFocused()
      await expect(search).toHaveValue('31px')
      await search.fill('ＰＡＤＤＩＮＧ-left 12PX')
      await expect(rows).toHaveCount(1)
      await expect(select('padding-left')).toBeVisible()
      await toggle(allResults)
      await expect(status).toHaveText('1 of 3 selected')
      await search.fill('5px')
      await expect(rows).toHaveCount(1)
      await expect(select('outline-offset')).toBeVisible()
      await toggle(allResults)
      await expect(status).toHaveText('2 of 3 selected · 1 outside search')
      await search.fill('no results')
      await expect(rows).toHaveCount(0)
      await expect(allResults).toBeDisabled()
      await expect(status).toHaveText(
        'No matching declarations · 2 of 3 selected · 2 outside search',
      )
      if (touch) await use(clear)
      else await search.press('Escape')
      await expect(search).toBeFocused()
      await expect(search).toHaveValue('')
      await expect(all).toBeChecked({ indeterminate: true })
      await expect(select('padding')).not.toBeChecked()
      await expect(status).toHaveText('2 of 3 selected')
      await search.fill('31px')
      await expect(status).toHaveText('2 of 3 selected · 1 outside search')
      await use(selected)
      await expect(rows).toHaveCount(2)

      const preview = dialog.locator('iframe[title="Style preview"]')
      await use(previewAction)
      await expect.poll(() => readHeadingStyle(preview, 'padding-left')).toBe('31px')
      await expect.poll(() => readHeadingStyle(preview, 'padding-right')).toBe('10px')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          responsiveStyles: { mobile: { padding: '14px' } },
        })
      })
      await expect(dialog.getByRole('alert')).toContainText('The page changed.')
      await expect(apply).toBeHidden()
      await use(review)
      await expect(search).toBeHidden()
      await expect(rows).toHaveCount(2)
      await expect(status).toHaveText('2 of 3 selected')
      await use(previewAction)
      await expect.poll(() => readHeadingStyle(preview, 'padding-left')).toBe('31px')
      await expect.poll(() => readHeadingStyle(preview, 'padding-right')).toBe('14px')
      await use(dialog.getByRole('button', { name: 'Back to review', exact: true }))
      await expect(backToSearch).toBeVisible()
      await use(backToSearch)
      await expect(search).toHaveValue('31px')
      await use(clear)
      await expect(select('padding')).not.toBeChecked()

      const read = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          const node = engine.getTree().children!.find(({ id }) => id === 'heading')!
          return {
            desktop: node.style,
            tablet: node.responsiveStyles?.tablet,
            mobile: Object.entries(node.responsiveStyles?.mobile ?? {}),
          }
        })
      const before = await read()
      await use(apply)
      await expect(dialog).toBeHidden()
      expect(await read()).toEqual({
        ...before,
        mobile: [
          ...before.mobile.filter(([name]) => name !== 'padding-left'),
          ['padding-left', '31px'],
          ['outline-offset', '5px'],
        ],
      })
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await read()).toEqual(before)
      expect(errors).toEqual([])
    })

    test('批次貼上 CSS 可調整所選順序，依新順序預覽與套用', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const toggle = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      const device = touch ? 'Mobile' : 'Desktop'
      await page.evaluate((target) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const style = { 'padding-left': '31px', 'outline-offset': '5px', padding: '18px' }
        engine.update(
          'heading',
          target === 'Desktop' ? { style } : { responsiveStyles: { mobile: style } },
        )
      }, device)
      const panel = page.locator('.sigil-sdk-settings')
      await use(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      await use(page.getByRole('button', { name: device, exact: true }))
      const declarations = panel.locator('.sigil-device-declarations')
      await use(declarations.locator('summary'))
      await use(declarations.getByRole('button', { name: 'Paste CSS declarations', exact: true }))
      const dialog = page.getByRole('dialog', { name: 'Paste CSS declarations', exact: true })
      const button = (name: string) => dialog.getByRole('button', { name, exact: true })
      const rows = dialog.getByRole('listitem')
      const properties = rows.locator('strong code')
      const left = dialog.getByRole('checkbox', { name: 'padding-left', exact: true })
      const source = 'padding-left: 31px;\noutline-offset: 5px;\npadding: 18px;'
      await dialog.getByRole('textbox', { name: 'CSS declarations' }).fill(source)
      await use(button('Review declarations'))
      await expect(button('Apply declarations')).toBeDisabled()
      await toggle(dialog.getByRole('checkbox', { name: 'outline-offset', exact: true }))
      await use(button('Show selected'))
      await expect(properties).toHaveText(['padding-left', 'padding'])
      await expect(left).toHaveAccessibleDescription(
        'Later shorthand padding expands to 18px for this property.',
      )
      const up = button('Move up · padding-left')
      const down = button('Move down · padding-left')
      await expect(up).toBeDisabled()
      await use(down)
      await expect(properties).toHaveText(['padding', 'padding-left'])
      await expect(left).toHaveAccessibleDescription('')
      await expect(up).toBeFocused()
      await expect(down).toBeDisabled()
      await expect(dialog.getByRole('status')).toHaveText(
        '2 of 3 selected · padding-left moved to position 2',
      )
      await capture(page, info, 'css-paste-reordered-selection')

      await use(button('Back to search'))
      await expect(properties).toHaveText(['padding', 'outline-offset', 'padding-left'])
      await use(button('Show selected'))
      await use(button('Preview layout'))
      const preview = dialog.locator('iframe[title="Style preview"]')
      await expect.poll(() => readHeadingStyle(preview, 'padding-left')).toBe('31px')
      await expect.poll(() => readHeadingStyle(preview, 'padding-right')).toBe('18px')

      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', { style: { 'font-size': '33px' } })
      })
      await expect(dialog.getByRole('alert')).toContainText('The page changed.')
      await expect(dialog.getByRole('textbox', { name: 'CSS declarations' })).toHaveValue(source)
      await use(button('Review declarations'))
      await expect(properties).toHaveText(['padding', 'padding-left'])

      const read = () =>
        page.evaluate((target) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          const node = engine.getTree().children!.find(({ id }) => id === 'heading')!
          return Object.entries(
            (target === 'Desktop' ? node.style : node.responsiveStyles?.mobile) ?? {},
          )
        }, device)
      const before = await read()
      await use(button('Apply declarations'))
      await expect(dialog).toBeHidden()
      expect(await read()).toEqual([
        ...before.filter(([key]) => key !== 'padding' && key !== 'padding-left'),
        ['padding', '18px'],
        ['padding-left', '31px'],
      ])
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await read()).toEqual(before)
      expect(errors).toEqual([])
    })

    test('previews editing a declaration in place or moving it after a shorthand', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(`/fixtures/viewport-sdk.html?sections&theme=${touch ? 'dark' : 'light'}`)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          responsiveStyles: {
            mobile: { 'outline-offset': '6px', 'padding-left': '13px', padding: '16px' },
          },
        })
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-sdk-settings')
      await use(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      await use(page.getByRole('button', { name: 'Mobile', exact: true }))
      const declarations = panel.locator('.sigil-device-declarations')
      await use(declarations.locator('summary'))
      const edit = (property: string) =>
        declarations.getByRole('button', {
          name: 'Edit ' + property + ' declaration',
          exact: true,
        })
      const dialog = page.getByRole('dialog', { name: 'Edit CSS declaration' })
      const input = dialog.getByRole('textbox', { name: 'CSS value' })
      const review = dialog.getByRole('button', { name: 'Review declarations' })
      const preview = dialog.getByRole('button', { name: 'Preview layout' })
      const apply = dialog.getByRole('button', { name: 'Apply declarations' })
      const frame = dialog.locator('iframe[title="Style preview"]')
      const title = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 })
      await use(edit('outline-offset'))
      await expect(input).toHaveValue('6px')
      await input.fill('9px')
      await use(review)
      await use(preview)
      await expect.poll(() => readHeadingStyle(frame, 'outline-offset')).toBe('9px')
      await expect(title).toHaveCSS('outline-offset', '6px')
      await use(dialog.getByRole('button', { name: 'Cancel', exact: true }))
      await expect(edit('outline-offset')).toBeFocused()

      await use(edit('padding-left'))
      await expect(input).toHaveValue('13px')
      await input.fill('31px; color: red;')
      await use(review)
      await expect(dialog.getByRole('alert')).toHaveText('Enter only the value for padding-left.')
      await expect(apply).toBeHidden()
      await input.fill('31px')
      await use(review)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', { responsiveStyles: { mobile: { padding: '22px' } } })
      })
      await expect(input).toHaveValue('31px')
      await expect(dialog.getByRole('alert')).toContainText('The page changed.')
      await use(review)
      if (touch) await capture(page, info, 'edit-css-declaration-320')
      await use(preview)
      await expect.poll(() => readHeadingStyle(frame, 'padding-left')).toBe('22px')
      await expect(title).toHaveCSS('padding-left', '22px')

      const read = () =>
        page.evaluate(() => {
          const engine = (window as unknown as { __sigil: SigilEditor }).__sigil.engine
          const node = engine.getTree().children?.find(({ id }) => id === 'heading')
          if (!node) throw new Error('The fixture is missing its heading.')
          return {
            desktop: node.style,
            tablet: node.responsiveStyles?.tablet,
            mobile: Object.entries(node.responsiveStyles?.mobile ?? {}),
            history: (engine as HistoryEngine).getHistory().currentId,
          }
        })
      const before = await read()
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(edit('padding-left')).toBeFocused()
      await expect(edit('padding-left')).toHaveText('31px')
      await expect(title).toHaveCSS('padding-left', '22px')
      const after = await read()
      expect(after.desktop).toEqual(before.desktop)
      expect(after.tablet).toEqual(before.tablet)
      expect(after.mobile).toEqual(
        before.mobile.map(([key, value]) => [key, key === 'padding-left' ? '31px' : value]),
      )
      expect(after.history).not.toBe(before.history)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await read()).toEqual(before)

      await use(edit('padding-left'))
      const moveLast = dialog.getByRole('checkbox', { name: 'Move to end of device declarations' })
      await expect(moveLast).not.toBeChecked()
      await expect(moveLast).toHaveAccessibleDescription(
        'Later shorthand padding also sets this property.',
      )
      await expect(input).toHaveValue('13px')
      await moveLast.check()
      await use(review)
      await expect(
        dialog.getByText('This declaration will be applied last on this device.'),
      ).toBeVisible()
      await use(preview)
      await expect.poll(() => readHeadingStyle(frame, 'padding-left')).toBe('13px')
      await expect.poll(() => readHeadingStyle(frame, 'padding-right')).toBe('22px')
      await expect(title).toHaveCSS('padding-left', '22px')
      if (touch) await capture(page, info, 'move-css-declaration-preview-320')
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(edit('padding-left')).toBeFocused()
      await expect(title).toHaveCSS('padding-left', '13px')
      await expect(title).toHaveCSS('padding-right', '22px')
      const moved = await read()
      expect(moved.mobile).toEqual([
        ...before.mobile.filter(([key]) => key !== 'padding-left'),
        ['padding-left', '13px'],
      ])
      expect(moved.desktop).toEqual(before.desktop)
      expect(moved.tablet).toEqual(before.tablet)
      expect(moved.history).not.toBe(before.history)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await read()).toEqual(before)
      await expect(title).toHaveCSS('padding-left', '22px')
      expect(errors).toEqual([])
    })

    test('複製目前裝置宣告並下載可在三個寬度使用的響應式 CSS', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.addInitScript((deny) => {
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            async writeText(value: string) {
              if (deny) throw new DOMException('Blocked for this test', 'NotAllowedError')
              document.documentElement.dataset.copiedCss = value
            },
          },
        })
      }, touch)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          attributes: { id: 'agenda:css' },
          style: { color: '#50248c !important', padding: '20px' },
          responsiveStyles: {
            tablet: { color: '#137044', 'font-size': '20px' },
            mobile: { 'font-size': '15px', 'padding-bottom': '7px' },
          },
        })
      })
      const save = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
      const before = await save()
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-sdk-settings')
      const declarations = panel.locator('.sigil-device-declarations')
      await use(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      await use(page.getByRole('button', { name: 'Mobile', exact: true }))
      await use(declarations.locator('summary'))
      const open = declarations.getByRole('button', { name: 'Copy CSS', exact: true })
      await use(open)
      const dialog = page.getByRole('dialog', { name: 'Copy component CSS' })
      const output = dialog.getByRole('textbox', { name: 'CSS text' })
      const format = dialog.getByRole('combobox', { name: 'CSS format' })
      const copy = dialog.getByRole('button', { name: 'Copy CSS', exact: true })
      const download = dialog.getByRole('button', { name: 'Download .css' })
      const portableDeclarations = 'font-size: 15px;\npadding-bottom: 7px;'
      await expect(format).toHaveValue('declarations')
      await expect(output).toHaveValue(portableDeclarations)
      await expect(download).toBeHidden()
      await use(copy)
      if (touch) {
        await expect(output).toBeFocused()
        await expect(dialog.getByRole('status')).toContainText('CSS text selected.')
        expect(
          await output.evaluate(
            (field: HTMLTextAreaElement) => field.selectionEnd - field.selectionStart,
          ),
        ).toBe(portableDeclarations.length)
      } else {
        await expect(dialog.getByRole('status')).toHaveText('CSS copied.')
        await expect(page.locator('html')).toHaveAttribute('data-copied-css', portableDeclarations)
      }

      await format.selectOption('responsive')
      const selector = dialog.getByRole('textbox', { name: 'CSS selector' })
      await expect(selector).toHaveValue('#agenda\\:css')
      await selector.fill('.workshop {')
      await expect(dialog.getByRole('alert')).toHaveText('Enter a valid CSS selector.')
      await expect(copy).toBeDisabled()
      await expect(download).toBeDisabled()
      await selector.fill('.workshop')
      await expect(output).toHaveValue(/@media \(width > 768px\).*\.workshop/s)
      await expect(download).toBeEnabled()
      await expect(download).toBeInViewport({ ratio: 1 })
      await expect(copy).toBeInViewport({ ratio: 1 })
      expect((await download.boundingBox())?.y).toBe((await copy.boundingBox())?.y)
      expect(await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0)
      await capture(page, info, touch ? 'component-css-320' : 'component-css-desktop')
      const saved = page.waitForEvent('download')
      await use(download)
      const file = await saved
      expect(file.suggestedFilename()).toBe('sigil-Workshop agenda.css')
      const path = info.outputPath('component.css')
      await file.saveAs(path)
      const css = await readFile(path, 'utf8')
      expect(css).toBe((await output.inputValue()) + '\n')
      const reader = await page.context().newPage()
      try {
        await reader.evaluate(() => {
          const title = document.createElement('h1')
          title.className = 'workshop'
          title.textContent = 'Preview stylesheet'
          document.body.append(title)
        })
        await reader.addStyleTag({ content: css })
        const title = reader.getByRole('heading')
        for (const [width, color, padding] of [
          [1024, 'rgb(80, 36, 140)', '20px'],
          [768, 'rgb(19, 112, 68)', '20px'],
          [480, 'rgb(19, 112, 68)', '7px'],
        ] as const) {
          await reader.setViewportSize({ width, height: 450 })
          await expect(title).toHaveCSS('color', color)
          await expect(title).toHaveCSS('padding-bottom', padding)
        }
      } finally {
        await reader.close()
      }
      await use(dialog.getByRole('button', { name: 'Close', exact: true }))
      await expect(open).toBeFocused()
      expect(await save()).toEqual(before)

      await use(panel.getByRole('treeitem', { name: 'Morning session', exact: true }))
      if ((await declarations.getAttribute('open')) === null)
        await use(declarations.locator('summary'))
      await use(declarations.getByRole('button', { name: 'Paste CSS declarations', exact: true }))
      const paste = page.getByRole('dialog', { name: 'Paste CSS declarations' })
      await paste.getByRole('textbox', { name: 'CSS declarations' }).fill(portableDeclarations)
      await use(paste.getByRole('button', { name: 'Review declarations' }))
      await use(paste.getByRole('button', { name: 'Apply declarations' }))
      const destination = page
        .frameLocator('.sigil-canvas-iframe')
        .getByRole('heading', { name: 'Morning session', exact: true })
      await expect(destination).toHaveCSS('font-size', '15px')
      await expect(destination).toHaveCSS('padding-bottom', '7px')
      const after = await save()
      expect(findNode(after.root, 'heading')).toEqual(findNode(before.root, 'heading'))
      expect(errors).toEqual([])
    })
  })
}

async function readHeadingStyle(frame: Locator, property: string) {
  return frame.evaluate((element: HTMLIFrameElement, property) => {
    const heading = element.contentDocument?.querySelector('h1')
    return heading && element.contentWindow?.getComputedStyle(heading).getPropertyValue(property)
  }, property)
}

async function openActivity(page: Page): Promise<string[]> {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const photo = page
    .frameLocator('.sigil-canvas-iframe')
    .locator('[data-sigil-id="activity-image"]')
  const url = (await photo.getAttribute('src'))!
  const draft = createActivityDocument('秋日設計工作坊', url)
  const title = findNode(draft.root, 'activity-title')!
  title.style = { ...title.style, padding: '12px 20px', 'min-height': '36px' }
  title.responsiveStyles = {
    tablet: { padding: '16px', 'min-height': '50px' },
    mobile: {
      'padding-bottom': '31px',
      'min-height': '70px',
      'border-radius': '14px',
    },
  }
  await page.evaluate(
    (value) => localStorage.setItem('sigil-demo-activity-v1', value),
    JSON.stringify(draft),
  )
  await page.reload()
  return errors
}

async function activityTitle(page: Page) {
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  for (const name of ['活動頁', '主視覺', '活動簡介']) {
    const parent = tree.getByRole('treeitem', { name, exact: true })
    if ((await parent.getAttribute('aria-expanded')) === 'false') await parent.press('ArrowRight')
  }
  return tree.getByRole('treeitem', { name: '活動標題', exact: true })
}

async function capture(page: Page, info: TestInfo, name: string): Promise<void> {
  if (info.project.name === 'chromium')
    await info.attach(name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

test('Studio 可從手機樣式宣告查找圖層並回到原控制項', async ({ page }) => {
  const errors = await openActivity(page)
  await (await activityTitle(page)).press('Enter')
  const mobile = page.getByRole('button', { name: '手機', exact: true })
  await mobile.press('Enter')
  const panel = page.locator('.sigil-inspector')
  await panel.getByRole('tab', { name: '樣式', exact: true }).press('Enter')
  const declarations = panel.locator('.sigil-device-declarations')
  await declarations.locator('summary').press('Enter')
  const find = declarations.getByRole('button', { name: '查找宣告 min-height 的圖層' })
  await find.press('Enter')
  const query = page.getByRole('searchbox', { name: '搜尋圖層', exact: true })
  await expect(query).toBeFocused()
  await expect(query).toHaveValue('style:min-height')
  const result = page.locator('[data-layer-result="activity-title"]')
  await expect(result).toContainText('手機 · min-height: 70px')
  await page.getByRole('button', { name: '只看相同值', exact: true }).press('Enter')
  await expect(query).toHaveValue('style:min-height=70px')
  await expect(result).not.toContainText('桌面 · min-height: 36px')
  await page.getByRole('button', { name: '桌面', exact: true }).press('Enter')
  await page.getByRole('button', { name: '返回 CSS 宣告', exact: true }).press('Enter')
  await expect(mobile).toHaveAttribute('aria-pressed', 'true')
  await expect(find).toBeFocused()
  await expect(query).toHaveValue('')
  const filters = page.getByRole('button', { name: '篩選', exact: true })
  if ((await filters.getAttribute('aria-expanded')) === 'false') await filters.press('Enter')
  await page.getByRole('button', { name: '新增 CSS 篩選', exact: true }).press('Enter')
  const picker = page.getByRole('dialog', { name: '依 CSS 篩選圖層', exact: true })
  await picker.getByRole('searchbox', { name: '搜尋 CSS 屬性' }).fill('min-height')
  await picker.getByRole('button', { name: /^min-height\s+/ }).press('Enter')
  await picker.getByRole('searchbox', { name: '搜尋 CSS 值' }).fill('70px')
  await picker.getByRole('button', { name: /^70px\s+/ }).press('Enter')
  await expect(query).toHaveValue('style:min-height=70px')
  await expect(result).toContainText('手機 · min-height: 70px')
  expect(errors).toEqual([])
})

test('Studio 貼上 CSS 時遵守活動草稿的樣式限制，修正後可儲存', async ({ page }) => {
  const errors = await openActivity(page)
  const layer = await activityTitle(page)
  await layer.press('Enter')
  const panel = page.locator('.sigil-inspector')
  await panel.getByRole('tab', { name: '樣式', exact: true }).press('Enter')
  const declarations = panel.locator('.sigil-device-declarations')
  await declarations.locator('summary').press('Enter')
  await declarations.getByRole('button', { name: '貼上 CSS 宣告', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '貼上 CSS 宣告' })
  const css = dialog.getByRole('textbox', { name: 'CSS 宣告' })
  const review = dialog.getByRole('button', { name: '核對宣告' })
  await css.fill('font-size: 31px;\n--card-gap: 1rem;')
  await review.press('Enter')
  await expect(dialog.getByRole('alert')).toHaveText('目前工作區不接受第 2 行的 --card-gap。')
  await expect(dialog.getByRole('button', { name: '套用宣告' })).toBeHidden()
  await css.fill('font-size: 31px;\npadding-bottom: 22px;')
  await review.press('Enter')
  await dialog.getByRole('button', { name: '套用宣告' }).press('Enter')
  await expect(dialog).toBeHidden()
  await page.getByRole('button', { name: '存檔', exact: true }).press('Enter')
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await page.reload()
  const title = page
    .frameLocator('.sigil-canvas-iframe')
    .locator('[data-sigil-id="activity-title"]')
  await expect(title).toHaveCSS('font-size', '31px')
  await expect(title).toHaveCSS('padding-bottom', '22px')
  expect(errors).toEqual([])
})

test('Studio 核對手機的單邊內距與匯入宣告，逐項移除可復原', async ({ page }, info) => {
  const errors = await openActivity(page)
  const title = page
    .frameLocator('.sigil-canvas-iframe')
    .locator('[data-sigil-id="activity-title"]')
  await page.getByRole('button', { name: '手機', exact: true }).press('Enter')
  const layer = await activityTitle(page)
  await layer.press('Enter')
  const panel = page.locator('.sigil-inspector')
  await panel.getByRole('tab', { name: '樣式', exact: true }).press('Enter')

  const declarations = panel.locator('.sigil-device-declarations')
  const summary = declarations.locator('summary')
  await expect(summary).toHaveText(/手機覆寫\s*3/)
  await summary.press('Enter')
  const list = declarations.getByRole('list', { name: '手機覆寫', exact: true })
  await expect(list.getByRole('listitem')).toHaveCount(3)
  const height = list.getByRole('listitem').filter({ hasText: 'min-height' })
  await expect(height).toContainText('70px')
  await capture(page, info, 'studio-device-declarations')
  await height.getByRole('button', { name: '最小高度 min-height', exact: true }).press('Enter')
  const minimumHeight = panel.getByLabel('最小高度', { exact: true })
  await expect(minimumHeight).toBeFocused()
  await expect(minimumHeight).toHaveValue('70px')

  await list.getByRole('button', { name: /下方內距.*padding-bottom/ }).press('Enter')
  await expect(panel.getByLabel('下方內距', { exact: true })).toBeFocused()
  await expect(title).toHaveCSS('padding-bottom', '31px')
  const undo = page.getByRole('button', { name: '復原', exact: true })
  await expect(undo).toBeDisabled()
  const copy = declarations.getByRole('button', { name: '複製到其他裝置', exact: true })
  await copy.press('Enter')
  const review = page.getByRole('dialog', { name: '複製樣式宣告', exact: true })
  await review.getByRole('checkbox', { name: /^min-height / }).press('Space')
  await review.getByRole('button', { name: '預覽版面', exact: true }).press('Enter')
  const previewFrame = review.locator('iframe[title="樣式預覽"]')
  await expect.poll(() => readHeadingStyle(previewFrame, 'min-height')).toBe('70px')
  await review.getByRole('button', { name: '套用前', exact: true }).press('Enter')
  await expect.poll(() => readHeadingStyle(previewFrame, 'min-height')).toBe('50px')
  await expect(review.getByRole('button', { name: '複製所選', exact: true })).toBeInViewport({
    ratio: 1,
  })
  await capture(page, info, 'studio-declaration-layout-preview')
  await review.getByRole('button', { name: '取消', exact: true }).press('Enter')
  await expect(copy).toBeFocused()
  await expect(undo).toBeDisabled()
  await list.getByRole('button', { name: '移除 padding-bottom 宣告' }).press('Enter')
  await expect(summary).toBeFocused()
  await expect(summary).toHaveText(/手機覆寫\s*2/)
  await expect(title).toHaveCSS('padding-bottom', '16px')
  await expect(title).toHaveCSS('min-height', '70px')
  await list.getByRole('button', { name: '移除 min-height 宣告' }).press('Enter')
  await expect(title).toHaveCSS('min-height', '50px')
  await expect(title).toHaveCSS('border-radius', '14px')
  await expect(summary).toHaveText(/手機覆寫\s*1/)
  await undo.press('Enter')
  await expect(title).toHaveCSS('min-height', '70px')
  await expect(title).toHaveCSS('padding-bottom', '16px')
  await expect(list.getByRole('listitem')).toHaveCount(2)
  await undo.press('Enter')
  await expect(title).toHaveCSS('padding-bottom', '31px')
  await expect(list.getByRole('listitem')).toHaveCount(3)

  await page.getByRole('button', { name: '平板', exact: true }).press('Enter')
  const tablet = declarations.getByRole('list', { name: '平板覆寫', exact: true })
  await expect(tablet.getByRole('listitem')).toHaveCount(2)
  await expect(tablet).toContainText('16px')
  await expect(tablet).not.toContainText('padding-bottom')
  await layer.getByRole('button', { name: '鎖定', exact: true }).press('Enter')
  await expect(tablet.getByRole('button', { name: '移除 padding 宣告' })).toBeDisabled()
  await expect(title).toHaveCSS('padding-bottom', '16px')
  await page.getByRole('button', { name: '桌面', exact: true }).press('Enter')
  const desktop = declarations.getByRole('list', { name: '桌面樣式宣告', exact: true })
  await expect(desktop).toContainText('36px')
  await expect(desktop).toContainText('12px 20px')
  await expect(desktop).not.toContainText('50px')
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px Studio 指令' : '桌面 Studio 指令', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 820 }, hasTouch: touch })

    test('可從搜尋指令直接開啟並返回裝置宣告對照', async ({ page }, info) => {
      const errors = await openActivity(page)
      const activate = (element: Locator) => (touch ? element.tap() : element.press('Enter'))
      const paletteButton = page.getByRole('button', { name: '搜尋指令', exact: true })
      const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
      const command = palette.getByRole('combobox', { name: '搜尋指令', exact: true })
      const option = palette.getByRole('option', { name: '裝置宣告對照', exact: true })
      async function searchCommand() {
        await activate(paletteButton)
        await command.fill('裝置宣告對照')
      }
      await searchCommand()
      await expect(option).toHaveCount(0)
      await command.press('Escape')
      const openPanel = page.getByRole('button', { name: '圖層／設定', exact: true })
      const closePanel = page
        .locator('[data-compact-panel="settings"]')
        .getByRole('button', { name: '關閉面板', exact: true })
      if (touch) await openPanel.tap()
      await activate(await activityTitle(page))
      if (touch) await closePanel.tap()
      await searchCommand()
      await expect(option).toBeVisible()
      await (touch ? option.tap() : command.press('Enter'))

      const dialog = page.getByRole('dialog', { name: '裝置宣告對照', exact: true })
      const search = dialog.getByRole('searchbox', { name: '搜尋屬性或宣告值' })
      const differences = dialog.getByRole('combobox', { name: '裝置值差異' })
      const mobile = dialog.getByRole('button', { name: '70px · 定位手機的 min-height' })
      await expect(palette).toBeHidden()
      await expect(touch ? dialog.getByRole('heading', { level: 2 }) : search).toBeFocused()
      await differences.selectOption('tablet_mobile')
      await search.fill('min-height')
      await activate(mobile)
      const field = page.locator('.sigil-inspector').getByLabel('最小高度', { exact: true })
      await expect(field).toBeFocused()
      await searchCommand()
      await (touch ? option.tap() : command.press('Enter'))
      await expect(differences).toHaveValue('tablet_mobile')
      await expect(search).toHaveValue('min-height')
      await expect(mobile).toBeFocused()
      await capture(
        page,
        info,
        touch ? 'studio-declaration-command-320' : 'studio-declaration-command',
      )
      await activate(dialog.getByRole('button', { name: '關閉', exact: true }))
      await expect(paletteButton).toBeFocused()
      expect(errors).toEqual([])
    })
  })
}

test('Studio 可先預覽清除平板宣告後的繼承，再選擇要移除的欄位', async ({ page }, info) => {
  const errors = await openActivity(page)
  const title = page
    .frameLocator('.sigil-canvas-iframe')
    .locator('[data-sigil-id="activity-title"]')
  const device = (name: string) => page.getByRole('button', { name, exact: true })
  await device('平板').press('Enter')
  await (await activityTitle(page)).press('Enter')
  const panel = page.locator('.sigil-inspector')
  await panel.getByRole('tab', { name: '樣式', exact: true }).press('Enter')
  const clear = panel.getByRole('button', { name: /清除\s*平板\s*覆寫/ })
  await expect(title).toHaveCSS('padding-top', '16px')
  await clear.press('Enter')
  const dialog = page.getByRole('dialog', { name: '批次移除樣式宣告', exact: true })
  const all = dialog.getByRole('checkbox', { name: '全選宣告', exact: true })
  const minHeight = dialog.getByRole('checkbox', { name: /^min-height / })
  await expect(all).toBeFocused()
  await expect(all).toBeChecked()
  await expect(dialog.getByRole('status')).toHaveText('已選 2 項')
  await dialog.getByRole('button', { name: '預覽版面', exact: true }).press('Enter')
  const preview = dialog.locator('iframe[title="樣式預覽"]')
  const style = (property: string) => expect.poll(() => readHeadingStyle(preview, property))
  const viewport = dialog.getByRole('combobox', { name: '預覽裝置', exact: true })
  await expect(viewport).toHaveValue('tablet')
  await style('min-height').toBe('36px')
  await style('padding-top').toBe('12px')
  await viewport.selectOption('mobile')
  await style('min-height').toBe('70px')
  await style('padding-top').toBe('12px')
  await style('padding-bottom').toBe('31px')
  await dialog.getByRole('button', { name: '移除前', exact: true }).press('Enter')
  await style('padding-top').toBe('16px')
  await dialog.getByRole('button', { name: '移除後', exact: true }).press('Enter')
  await style('padding-top').toBe('12px')
  await capture(page, info, 'studio-preview-remove-overrides')
  await expect(title).toHaveCSS('min-height', '50px')
  await expect(title).toHaveCSS('padding-top', '16px')
  await dialog.getByRole('button', { name: '取消', exact: true }).press('Enter')
  await expect(clear).toBeFocused()
  await expect(device('復原')).toBeDisabled()

  await clear.press('Enter')
  await minHeight.press('Space')
  await dialog.getByRole('button', { name: '移除所選', exact: true }).press('Enter')
  await expect(dialog).toBeHidden()
  await expect(title).toHaveCSS('min-height', '50px')
  await expect(title).toHaveCSS('padding-top', '12px')
  await device('手機').press('Enter')
  await expect(title).toHaveCSS('padding-top', '12px')
  await expect(title).toHaveCSS('padding-bottom', '31px')
  await device('復原').press('Enter')
  await expect(title).toHaveCSS('padding-top', '16px')
  await expect(title).toHaveCSS('padding-bottom', '31px')
  expect(errors).toEqual([])
})

test('SDK copies selected declarations in source order after reviewing a changed destination', async ({
  page,
}, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('heading', {
      responsiveStyles: {
        tablet: { 'padding-bottom': '31px', padding: '20px' },
        mobile: { padding: '20px', 'padding-bottom': '31px', 'border-radius': '14px' },
      },
    })
  })
  const panel = page.locator('.sigil-sdk-settings')
  await panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  const declarations = panel.locator('.sigil-device-declarations')
  const summary = declarations.locator('summary')
  await summary.press('Enter')
  const copy = declarations.getByRole('button', { name: 'Copy to other devices', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Copy style declarations', exact: true })
  const destination = dialog.getByRole('combobox', { name: 'Destination', exact: true })
  const padding = dialog.getByRole('checkbox', { name: /^padding / })
  const bottom = dialog.getByRole('checkbox', { name: /^padding-bottom / })
  const apply = dialog.getByRole('button', { name: 'Copy selected', exact: true })
  const title = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 })
  const openPreview = dialog.getByRole('button', { name: 'Preview layout', exact: true })
  const previewFrame = dialog.locator('iframe[title="Style preview"]')
  const previewStyle = (property: string) =>
    expect.poll(() => readHeadingStyle(previewFrame, property))

  await copy.press('Enter')
  await expect(destination).toBeFocused()
  await expect(destination).toHaveValue('tablet')
  await expect(destination.locator('option')).toHaveText([
    'Desktop',
    'Tablet',
    'Desktop and Tablet',
  ])
  await expect(apply).toBeDisabled()
  await expect(openPreview).toBeDisabled()
  await bottom.press('Space')
  await padding.press('Space')
  await expect(bottom).toHaveAccessibleName(/31px.*31px/)
  await destination.selectOption('desktop')
  await expect(bottom).toHaveAccessibleName(/Unset.*31px/)
  await expect(bottom).toBeChecked()
  await destination.selectOption('tablet')
  await openPreview.press('Enter')
  await expect(
    dialog.getByRole('button', { name: 'Preview width (768 px)', exact: true }),
  ).toBeVisible()
  await previewStyle('padding-bottom').toBe('31px')
  await dialog.getByRole('button', { name: 'Before', exact: true }).press('Enter')
  await previewStyle('padding-bottom').toBe('20px')
  await expect(title).toHaveCSS('padding-bottom', '31px')

  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('heading', {
      responsiveStyles: { tablet: { 'font-size': '26px', 'padding-bottom': '29px' } },
    })
  })
  await expect(apply).toBeDisabled()
  await expect(dialog.locator('iframe')).toHaveCount(0)
  await expect(destination).toBeDisabled()
  await expect(dialog.getByRole('alert')).toContainText('Declarations changed')
  await dialog.getByRole('button', { name: 'Reload declarations', exact: true }).press('Enter')
  await expect(padding).toBeChecked()
  await expect(bottom).toBeChecked()
  await expect(bottom).toHaveAccessibleName(/29px.*31px/)
  await expect(dialog.getByRole('status')).toHaveText('2 selected')
  await openPreview.press('Enter')
  await previewStyle('font-size').toBe('26px')
  await previewStyle('padding-bottom').toBe('31px')
  await page.keyboard.press('Escape')
  await expect(openPreview).toBeFocused()
  await expect(bottom).toBeChecked()
  await capture(page, info, 'sdk-copy-device-declarations')
  await apply.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(copy).toBeFocused()
  await expect(declarations.getByRole('status')).toHaveText('Copied declarations to Tablet.')
  await expect(title).toHaveCSS('font-size', '16px')
  await expect(title).toHaveCSS('border-radius', '14px')

  await copy.press('Enter')
  await bottom.press('Space')
  await padding.press('Space')
  await expect(apply).toBeDisabled()
  await expect(dialog.getByRole('status')).toHaveText(
    'The destination already has these declarations.',
  )
  await page.keyboard.press('Escape')
  await expect(copy).toBeFocused()

  await page.getByRole('button', { name: 'Tablet', exact: true }).press('Enter')
  await expect(title).toHaveCSS('font-size', '26px')
  await expect(title).toHaveCSS('padding-bottom', '31px')
  await expect(title).toHaveCSS('border-radius', '0px')
  await summary.press('Control+z')
  await expect(title).toHaveCSS('padding-bottom', '20px')
  await expect(title).toHaveCSS('font-size', '26px')
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  await expect(title).toHaveCSS('padding-bottom', '31px')
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控複製宣告' : '桌面鍵盤複製宣告', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 810 }, hasTouch: touch })

    test('moves selected declarations in one undo step after previewing the source and destination', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(`/fixtures/viewport-sdk.html?sections&theme=${touch ? 'dark' : 'light'}`)
      await page.evaluate(
        (desktopRadius) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update('heading', {
            style: { 'border-radius': desktopRadius, padding: '6px' },
            responsiveStyles: {
              tablet: { 'margin-bottom': '12px', 'border-radius': '7px' },
              mobile: {
                color: '#252525',
                'border-radius': desktopRadius === '7px' ? '7px' : '14px',
              },
            },
          })
        },
        touch ? '7px' : '3px',
      )
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const choose = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      const source = touch ? 'Desktop' : 'Tablet'
      const target = touch ? 'Tablet' : 'Mobile'
      const panel = page.locator('.sigil-sdk-settings')
      await use(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      if (!touch)
        await use(
          page
            .getByRole('group', { name: 'Canvas controls' })
            .getByRole('button', { name: source }),
        )
      const declarations = panel.locator('.sigil-device-declarations')
      await use(declarations.locator('summary'))
      const copy = declarations.getByRole('button', { name: 'Copy to other devices' })
      await use(copy)
      const dialog = page.locator('dialog.sigil-device-declarations-dialog')
      const destination = dialog.getByRole('combobox', { name: 'Destination', exact: true })
      const radius = dialog.getByRole('checkbox', { name: /^border-radius / })
      const move = dialog.getByRole('checkbox', {
        name: `Remove selected declarations from ${source} after copying`,
      })
      await expect(destination).toHaveValue(target.toLowerCase())
      await expect(move).not.toBeChecked()
      if (touch) await destination.selectOption('both')
      const search = dialog.getByRole('searchbox', { name: 'Search declarations' })
      const query = touch ? 'border 7px' : 'border 14px'
      await search.fill(query)
      await expect(dialog.getByRole('list').getByRole('checkbox')).toHaveCount(1)
      await choose(radius)
      if (touch) await expect(dialog.getByRole('button', { name: 'Copy selected' })).toBeDisabled()
      await choose(move)
      await expect(dialog).toHaveAccessibleName('Move style declarations')
      const apply = dialog.getByRole('button', { name: 'Move selected' })
      const preview = dialog.getByRole('button', { name: 'Preview layout' })
      await expect(apply).toBeEnabled()
      if (touch) {
        const targetHeight = await move.evaluate(
          (input) => input.parentElement!.getBoundingClientRect().height,
        )
        expect(targetHeight).toBeGreaterThanOrEqual(44)
        await capture(page, info, 'mobile-move-declarations')
      }
      const canvasHeading = page
        .frameLocator('.sigil-canvas-iframe')
        .getByRole('heading', { level: 1 })
      const frame = dialog.locator('iframe[title="Style preview"]')
      const previewRadius = () => expect.poll(() => readHeadingStyle(frame, 'border-radius'))
      const selectedDevice = dialog.getByRole('combobox', { name: 'Preview device' })
      await use(preview)
      await expect(selectedDevice).toHaveValue(source.toLowerCase())
      await expect(
        dialog.getByText(`Move from ${source} to ${touch ? 'Tablet / Mobile' : target}`, {
          exact: true,
        }),
      ).toBeVisible()
      await previewRadius().toBe(touch ? '0px' : '3px')
      await expect(canvasHeading).toHaveCSS('border-radius', '7px')
      await use(dialog.getByRole('button', { name: 'Before move', exact: true }))
      await previewRadius().toBe('7px')
      await selectedDevice.selectOption(target.toLowerCase())
      await previewRadius().toBe(touch ? '7px' : '14px')
      await use(dialog.getByRole('button', { name: 'After move', exact: true }))
      await previewRadius().toBe('7px')

      if (touch) {
        await use(dialog.getByRole('button', { name: 'Back to declarations', exact: true }))
      } else {
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update('heading', { responsiveStyles: { tablet: { 'margin-bottom': '19px' } } })
        })
        await expect(dialog.getByRole('alert')).toContainText('Declarations changed')
        await expect(apply).toBeDisabled()
        await expect(frame).toHaveCount(0)
        await use(dialog.getByRole('button', { name: 'Reload declarations', exact: true }))
        await expect(apply).toBeEnabled()
      }
      await expect(move).toBeChecked()
      await expect(radius).toBeChecked()
      await expect(search).toHaveValue(query)
      const snapshot = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          const node = engine.getTree().children!.find((item) => item.id === 'heading')!
          return {
            styles: [node.style, node.responsiveStyles?.tablet, node.responsiveStyles?.mobile],
            historyLength: engine.getHistory().entries.length,
          }
        })
      const before = await snapshot()
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(copy).toBeFocused()
      await expect(declarations.getByRole('status')).toHaveText(
        `Moved declarations from ${source} to ${touch ? 'Tablet and Mobile' : target}.`,
      )
      const moved = await snapshot()
      const sourceIndex = touch ? 0 : 1
      expect(moved.styles[sourceIndex]).not.toHaveProperty('border-radius')
      expect(moved.styles[sourceIndex + 1]?.['border-radius']).toBe('7px')
      if (touch) expect(moved.styles.slice(1)).toEqual(before.styles.slice(1))
      expect(moved.styles[sourceIndex]?.[touch ? 'padding' : 'margin-bottom']).toBe(
        touch ? '6px' : '19px',
      )
      expect(moved.historyLength).toBe(before.historyLength + 1)
      await expect(canvasHeading).toHaveCSS('border-radius', touch ? '0px' : '3px')
      expect(
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
        ),
      ).toBe(true)
      expect((await snapshot()).styles).toEqual(before.styles)
      await expect(canvasHeading).toHaveCSS('border-radius', '7px')
      expect(errors).toEqual([])
    })

    test('核對兩個目標的目前值，複製宣告後一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          style: { 'border-radius': '3px', width: '50vw' },
          responsiveStyles: {
            tablet: { 'border-radius': '7px' },
            mobile: { 'border-radius': '14px' },
          },
        })
      })
      const state = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          const heading = engine.getTree().children?.find((node) => node.id === 'heading')
          const history = engine.getHistory()
          const styles = [
            heading?.style,
            heading?.responsiveStyles?.tablet,
            heading?.responsiveStyles?.mobile,
          ]
          return { styles, currentId: history.currentId, historyLength: history.entries.length }
        })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-sdk-settings')
      const devices = page.getByRole('group', { name: 'Canvas controls' })
      const source = touch ? 'Desktop' : 'Mobile'
      const targets = touch ? ['Tablet', 'Mobile'] : ['Desktop', 'Tablet']
      const pair = targets.join(' and ')
      const radius = touch ? '3px' : '14px'
      const title = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 })
      await use(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      if (!touch) await use(devices.getByRole('button', { name: source, exact: true }))
      const declarations = panel.locator('.sigil-device-declarations')
      await use(declarations.locator('summary'))
      const copy = declarations.getByRole('button', { name: 'Copy to other devices', exact: true })
      const dialog = page.getByRole('dialog', { name: 'Copy style declarations' })
      const destination = dialog.getByRole('combobox', { name: 'Destination', exact: true })
      const corners = dialog.getByRole('checkbox', { name: /^border-radius / })
      const apply = dialog.getByRole('button', { name: 'Copy selected', exact: true })
      await use(copy)
      await destination.selectOption({ label: pair })
      if (touch) await corners.tap()
      else await corners.press('Space')
      const firstValue = touch ? '7px' : '3px'
      const secondValue = touch ? '14px' : '7px'
      await expect(corners).toHaveAccessibleName(
        new RegExp(targets[0] + '.*' + firstValue + '.*' + targets[1] + '.*' + secondValue),
      )

      if (!touch) {
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update('heading', { style: { 'border-radius': '6px' } })
        })
        await expect(apply).toBeDisabled()
        await expect(dialog.getByRole('alert')).toContainText('Declarations changed')
        await use(dialog.getByRole('button', { name: 'Reload declarations' }))
        await expect(corners).toBeChecked()
        await expect(corners).toHaveAccessibleName(/Desktop.*6px.*Tablet.*7px/)
      } else {
        await expect(apply).toHaveCSS('min-height', '44px')
        await expect(apply).toBeInViewport({ ratio: 1 })
      }
      const before = await state()
      const preview = dialog.getByRole('button', { name: 'Preview layout', exact: true })
      await use(preview)
      const reviewDevice = dialog.getByRole('combobox', { name: 'Preview device', exact: true })
      const iframe = dialog.locator('iframe[title="Style preview"]')
      const previewRadius = () => expect.poll(() => readHeadingStyle(iframe, 'border-radius'))
      const prior = dialog.getByRole('button', { name: 'Before', exact: true })
      const after = dialog.getByRole('button', { name: 'After', exact: true })
      await expect(after).toBeFocused()
      await previewRadius().toBe(radius)
      await use(prior)
      await previewRadius().toBe(touch ? '7px' : '6px')
      await reviewDevice.selectOption(targets[1]!.toLowerCase())
      await expect(iframe).toHaveCSS('width', touch ? '375px' : '768px')
      await expect(prior).toHaveAttribute('aria-pressed', 'true')
      await previewRadius().toBe(secondValue)
      const widthButton = dialog.getByRole('button', { name: /^Preview width \(/ })
      const widthDialog = page.getByRole('dialog', { name: 'Preview width', exact: true })
      const width = widthDialog.getByRole('spinbutton', { name: 'Width (px)', exact: true })
      const applyWidth = widthDialog.getByRole('button', { name: 'Apply', exact: true })
      const narrow = touch ? 412 : 620
      await use(widthButton)
      await width.fill('0')
      await use(applyWidth)
      await expect(widthDialog.getByRole('alert')).toContainText('Enter a whole number')
      await expect(iframe).toHaveCSS('width', touch ? '375px' : '768px')
      await width.fill(String(narrow))
      if (touch) await capture(page, info, 'copy-width-picker-320')
      await use(applyWidth)
      await expect(widthDialog).toBeHidden()
      await expect(widthButton).toBeFocused()
      await expect(iframe).toHaveCSS('width', `${narrow}px`)
      await expect.poll(() => readHeadingStyle(iframe, 'width')).toBe(`${narrow / 2}px`)
      await expect(prior).toHaveAttribute('aria-pressed', 'true')

      await use(widthButton)
      await use(
        widthDialog.getByRole('button', { name: touch ? '769 px · Desktop' : '480 px · Mobile' }),
      )
      await expect(reviewDevice).toHaveValue(touch ? 'desktop' : 'mobile')
      await expect(dialog.getByText(`Applying saves ${targets.join(' / ')} styles.`)).toBeVisible()
      await expect(iframe).toHaveCSS('width', touch ? '769px' : '480px')
      await reviewDevice.selectOption(targets[1]!.toLowerCase())
      await expect(iframe).toHaveCSS('width', `${narrow}px`)
      await use(after)
      await previewRadius().toBe(radius)
      expect(await state()).toEqual(before)
      await expect(apply).toBeInViewport({ ratio: 1 })
      await capture(page, info, touch ? 'copy-preview-target-320' : 'copy-preview-target-desktop')
      await use(dialog.getByRole('button', { name: 'Back to declarations', exact: true }))
      await expect(preview).toBeFocused()
      await expect(destination).toHaveValue('both')
      await expect(corners).toBeChecked()
      await use(preview)
      await reviewDevice.selectOption(targets[1]!.toLowerCase())
      await expect(iframe).toHaveCSS('width', `${narrow}px`)
      await use(widthButton)
      await use(widthDialog.getByRole('button', { name: 'Use device preset', exact: true }))
      await expect(iframe).toHaveCSS('width', touch ? '375px' : '768px')
      expect(await state()).toEqual(before)
      await use(dialog.getByRole('button', { name: 'Back to declarations', exact: true }))
      await capture(page, info, touch ? 'copy-both-devices-320' : 'copy-both-devices-desktop')
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(copy).toBeFocused()
      await expect(declarations.getByRole('status')).toHaveText(
        'Copied declarations to ' + pair + '.',
      )
      await expect(devices.getByRole('button', { name: source, exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      const applied = await state()
      expect(applied.historyLength).toBe(before.historyLength + 1)
      expect(applied.styles).toEqual(
        before.styles.map((style) => ({ ...style, 'border-radius': radius })),
      )

      for (const target of targets) {
        await use(devices.getByRole('button', { name: target, exact: true }))
        await expect(title).toHaveCSS('border-radius', radius)
      }
      await use(devices.getByRole('button', { name: source, exact: true }))
      await use(copy)
      await destination.selectOption('both')
      if (touch) await corners.tap()
      else await corners.press('Space')
      await expect(apply).toBeDisabled()
      await expect(dialog.getByRole('status')).toHaveText(
        'Both destinations already have these declarations.',
      )
      await use(dialog.getByRole('button', { name: 'Cancel', exact: true }))
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.undo()
      })
      const undone = await state()
      expect(undone.styles).toEqual(before.styles)
      expect(undone.currentId).toBe(before.currentId)
      expect(errors).toEqual([])
    })
  })
}

test.describe('320px 觸控', () => {
  test.use({ viewport: { width: 320, height: 812 }, hasTouch: true })
  test('移除一筆手機樣式後，存檔重開保留同層其他值', async ({ page }, info) => {
    const errors = await openActivity(page)
    const drawer = page.getByRole('button', { name: '圖層／設定', exact: true })
    const panel = page.locator('[data-compact-panel="settings"]')
    const touchStyles = async () => {
      await drawer.tap()
      await (await activityTitle(page)).tap()
      await panel.getByRole('tab', { name: '樣式', exact: true }).tap()
      await panel.locator('.sigil-device-declarations summary').tap()
    }
    await touchStyles()
    const list = panel.getByRole('list', { name: '手機覆寫', exact: true })
    const remove = list.getByRole('button', { name: '移除 min-height 宣告' })
    await expect(remove).toBeInViewport()
    const box = (await remove.boundingBox())!
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    expect(box.x + box.width).toBeLessThanOrEqual(320)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await capture(page, info, 'compact-device-declarations')
    await remove.tap()
    await expect(list.getByRole('listitem')).toHaveCount(2)
    await panel.getByRole('button', { name: '關閉面板', exact: true }).tap()
    await page.getByRole('button', { name: '存檔', exact: true }).tap()
    await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
      '活動頁已儲存到此瀏覽器。',
    )
    await page.reload()
    await touchStyles()
    await expect(list.getByRole('listitem')).toHaveCount(2)
    await expect(list).not.toContainText('min-height')
    await expect(list).toContainText('31px')
    await expect(list).toContainText('14px')
    expect(errors).toEqual([])
  })
})

test('英文 SDK 可移除手機字級覆寫、檢查空狀態並復原', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html')
  const panel = page.locator('.sigil-sdk-settings')
  await panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  const declarations = panel.locator('.sigil-device-declarations')
  const summary = declarations.locator('summary')
  await expect(summary).toHaveText(/Mobile overrides\s*1/)
  await summary.press('Enter')
  const list = declarations.getByRole('list', { name: 'Mobile overrides', exact: true })
  await expect(list).toContainText('16px')
  await summary.scrollIntoViewIfNeeded()
  await capture(page, info, 'sdk-device-declarations')
  await list.getByRole('button', { name: /Font size.*font-size/ }).press('Enter')
  await expect(panel.getByLabel('Font size', { exact: true })).toBeFocused()
  await list.getByRole('button', { name: 'Remove font-size declaration' }).press('Enter')
  const title = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 })
  await expect(title).toHaveCSS('font-size', '24px')
  await expect(
    declarations.getByText('No declarations are stored at this level for this component.'),
  ).toBeVisible()
  await summary.press('Control+z')
  await expect(title).toHaveCSS('font-size', '16px')
  await expect(list).toContainText('16px')
  expect(errors).toEqual([])
})

test('英文 SDK 批次移除時可重新載入變更，保留相同的勾選值', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const setLetterSpacing = (value: string) =>
    page.evaluate((spacing) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('heading', {
        responsiveStyles: { mobile: { 'border-radius': '14px', 'letter-spacing': spacing } },
      })
    }, value)
  await setLetterSpacing('1px')
  const panel = page.locator('.sigil-sdk-settings')
  await panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  const declarations = panel.locator('.sigil-device-declarations')
  const summary = declarations.locator('summary')
  await summary.press('Enter')
  const edit = declarations.getByRole('button', { name: 'Remove several', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Remove style declarations' })
  const apply = dialog.getByRole('button', { name: 'Remove selected', exact: true })
  const checkbox = (property: string) =>
    dialog.getByRole('checkbox', { name: new RegExp(property) })
  const title = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 })

  await edit.press('Enter')
  const all = dialog.getByRole('checkbox', { name: 'Select all declarations', exact: true })
  await expect(all).toBeFocused()
  await all.press('Space')
  await expect(dialog.getByRole('status')).toHaveText('3 selected')
  await page.keyboard.press('Escape')
  await expect(edit).toBeFocused()
  await expect(title).toHaveCSS('font-size', '16px')

  await edit.press('Enter')
  await all.press('Space')
  await setLetterSpacing('2px')
  await expect(apply).toBeDisabled()
  await expect(dialog.getByRole('alert')).toContainText('Declarations changed')
  await dialog.getByRole('button', { name: 'Reload declarations', exact: true }).press('Enter')
  await expect(all).toBeFocused()
  await expect(all).toHaveJSProperty('indeterminate', true)
  await expect(checkbox('font-size')).toBeChecked()
  await expect(checkbox('border-radius')).toBeChecked()
  await expect(checkbox('letter-spacing')).not.toBeChecked()
  await expect(checkbox('letter-spacing')).toHaveAccessibleName(/2px/)
  await expect(dialog.getByRole('status')).toHaveText('2 selected')
  const openPreview = dialog.getByRole('button', { name: 'Preview layout', exact: true })
  await openPreview.press('Enter')
  const preview = dialog.locator('iframe[title="Style preview"]')
  const style = (property: string) => expect.poll(() => readHeadingStyle(preview, property))
  await style('font-size').toBe('24px')
  await style('border-radius').toBe('0px')
  await style('letter-spacing').toBe('2px')
  await dialog.getByRole('button', { name: 'Before removal', exact: true }).press('Enter')
  await style('font-size').toBe('16px')
  await expect(title).toHaveCSS('font-size', '16px')
  await page.keyboard.press('Escape')
  await expect(openPreview).toBeFocused()
  await capture(page, info, 'sdk-remove-selected-declarations')
  await apply.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(summary).toBeFocused()
  await expect(title).toHaveCSS('font-size', '24px')
  await expect(title).toHaveCSS('border-radius', '0px')
  await expect(title).toHaveCSS('letter-spacing', '2px')
  await summary.press('Control+z')
  await expect(title).toHaveCSS('font-size', '16px')
  await expect(title).toHaveCSS('border-radius', '14px')
  await expect(title).toHaveCSS('letter-spacing', '2px')
  expect(errors).toEqual([])
})

test('SDK compares stored declarations and jumps to either a field or an imported property', async ({
  page,
}, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const update = (size: string) =>
    page.evaluate((value) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('heading', {
        style: { 'letter-spacing': '1px' },
        responsiveStyles: {
          tablet: { 'font-size': value },
          mobile: { 'outline-offset': '6px' },
        },
      })
    }, size)
  await update('24px')
  const panel = page.locator('.sigil-sdk-settings')
  await panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }).press('Enter')
  const declarations = panel.locator('.sigil-device-declarations')
  await declarations.locator('summary').press('Enter')
  const compare = declarations.getByRole('button', { name: 'Compare devices', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Compare device declarations', exact: true })
  const search = dialog.getByRole('searchbox', { name: 'Search properties or values' })
  const status = dialog.getByRole('status')
  const list = dialog.getByRole('list', { name: 'Compare device declarations' })
  const resume = panel.getByRole('button', { name: 'Return to declaration comparison' })
  const onlyOverrides = dialog.getByRole('checkbox', { name: 'Tablet or mobile overrides only' })
  const viewport = (name: string) => page.getByRole('button', { name, exact: true })
  const heading = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 })
  await compare.press('Enter')
  await expect(search).toBeFocused()
  await expect(status).toHaveText('3 properties')
  await expect(viewport('Desktop')).toHaveAttribute('aria-pressed', 'true')
  await capture(page, info, 'sdk-device-declaration-comparison')
  await page.keyboard.press('Escape')
  await expect(compare).toBeFocused()
  await compare.press('Enter')
  await onlyOverrides.press('Space')
  await expect(status).toHaveText('2 properties')
  await search.fill('letter-spacing')
  await expect(status).toHaveText('No matching declarations.')
  await search.fill('Font size')
  await expect(list.getByRole('listitem')).toHaveCount(1)
  const tablet = list.getByRole('button', { name: /Go to font-size on Tablet/ })
  await tablet.focus()
  await update('28px')
  await expect(tablet).toHaveText('28px')
  await expect(tablet).toBeFocused()
  await tablet.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(viewport('Tablet')).toHaveAttribute('aria-pressed', 'true')
  await expect(heading).toHaveCSS('font-size', '28px')
  const size = panel.getByLabel('Font size', { exact: true })
  await expect(size).toBeFocused()
  await size.fill('30px')
  await size.press('Enter')
  await expect(heading).toHaveCSS('font-size', '30px')
  await resume.press('Enter')
  await expect(search).toHaveValue('Font size')
  await expect(onlyOverrides).toBeChecked()
  await expect(tablet).toBeFocused()
  await expect(tablet).toHaveText('30px')
  await expect(list.getByText('Tablet changed from 28px to 30px')).toBeVisible()
  await capture(page, info, 'sdk-return-to-declaration-comparison')
  await search.fill('6px')
  await expect(list.getByRole('listitem').filter({ hasText: 'outline-offset' })).toContainText(
    'Unset',
  )
  await list.getByRole('button', { name: /6px.*Go to outline-offset on Mobile/ }).press('Enter')
  const row = declarations.locator('li[data-declaration="outline-offset"]')
  await expect(row).toBeFocused()
  await expect(row).toContainText('6px')
  await expect(heading).toHaveCSS('font-size', '16px')
  await expect(viewport('Mobile')).toHaveAttribute('aria-pressed', 'true')

  await row.getByRole('button', { name: 'Remove outline-offset declaration' }).press('Enter')
  await resume.press('Enter')
  const removed = list.getByRole('listitem').filter({ hasText: 'outline-offset' })
  await expect(search).toHaveValue('6px')
  await expect(removed).toBeFocused()
  await expect(removed.getByText('Mobile changed from 6px to Unset')).toBeVisible()
  await search.fill('outline-offset')
  await expect(status).toHaveText('No matching declarations.')
  await page.keyboard.press('Escape')
  await expect(search).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(resume).toBeFocused()

  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.select(null)
    engine.select('heading')
  })
  await expect(resume).toBeHidden()
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 宣告差異' : '桌面宣告差異', () => {
    test.use({
      viewport: { width: touch ? 320 : 1360, height: touch ? 568 : 810 },
      hasTouch: touch,
    })

    test('creates a raw CSS override from the inherited value without overwriting a concurrent override', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(`/fixtures/viewport-sdk.html?sections&theme=${touch ? 'dark' : 'light'}`)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          style: { 'outline-offset': '1px' },
          responsiveStyles: { tablet: { 'outline-offset': '4px' } },
        })
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-sdk-settings')
      await use(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      const declarations = panel.locator('.sigil-device-declarations')
      await use(declarations.locator('summary'))
      const comparison = page.getByRole('dialog', { name: 'Compare device declarations' })
      const search = comparison.getByRole('searchbox')
      const fallbacks = comparison.getByRole('checkbox', { name: 'Show fallback declarations' })
      async function showOutlineOffset() {
        await use(declarations.getByRole('button', { name: 'Compare devices', exact: true }))
        await search.fill('outline-offset')
        if (touch) await fallbacks.tap()
        else await fallbacks.press('Space')
      }
      await showOutlineOffset()
      const create = comparison.getByRole('button', {
        name: 'Set outline-offset override on Mobile',
      })
      const edit = comparison.getByRole('button', { name: 'Edit outline-offset on Mobile' })
      await use(create)
      const dialog = page.getByRole('dialog', { name: 'Create CSS override', exact: true })
      const value = dialog.getByRole('textbox', { name: 'CSS value' })
      const review = dialog.getByRole('button', { name: 'Review declarations', exact: true })
      const apply = dialog.getByRole('button', { name: 'Apply declarations', exact: true })
      await expect(value).toHaveValue('4px')
      await expect(dialog.getByText('Inheriting 4px from Tablet')).toBeVisible()
      await value.fill('10px')
      await use(review)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', { responsiveStyles: { tablet: { 'outline-offset': '5px' } } })
      })
      await expect(dialog.getByRole('alert')).toContainText('The page changed.')
      await expect(value).toHaveValue('10px')
      await expect(dialog.getByText('Inheriting 5px from Tablet')).toBeVisible()
      await use(review)
      await expect(
        dialog.getByRole('listitem').getByText('From Tablet', { exact: true }),
      ).toBeVisible()
      await expect(dialog.getByRole('listitem').getByText('5px', { exact: true })).toBeVisible()
      if (touch) await capture(page, info, 'create-css-override-320')
      await use(dialog.getByRole('button', { name: 'Preview layout', exact: true }))
      const frame = dialog.locator('iframe[title="Style preview"]')
      await expect.poll(() => readHeadingStyle(frame, 'outline-offset')).toBe('10px')
      await use(dialog.getByRole('button', { name: 'Before', exact: true }))
      await expect.poll(() => readHeadingStyle(frame, 'outline-offset')).toBe('5px')

      const current = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          const heading = engine.getTree().children!.find(({ id }) => id === 'heading')!
          return [
            heading.style?.['outline-offset'],
            heading.responsiveStyles?.tablet?.['outline-offset'],
            heading.responsiveStyles?.mobile?.['outline-offset'],
          ]
        })
      expect(await current()).toEqual(['1px', '5px', undefined])
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(edit).toBeFocused()
      await expect(search).toHaveValue('outline-offset')
      await expect(fallbacks).toBeChecked()
      expect(await current()).toEqual(['1px', '5px', '10px'])
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await current()).toEqual(['1px', '5px', undefined])

      await expect(comparison).toBeHidden()
      await showOutlineOffset()
      await use(create)
      await expect(value).toHaveValue('5px')
      await value.fill('14px')
      await use(review)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', { responsiveStyles: { mobile: { 'outline-offset': '12px' } } })
      })
      await expect(dialog.getByRole('alert')).toContainText('This device now has an override.')
      await expect(review).toBeDisabled()
      await expect(apply).toBeHidden()
      await expect(value).toHaveValue('14px')
      await use(dialog.getByRole('button', { name: 'Cancel', exact: true }))
      await expect(edit).toBeFocused()
      expect(await current()).toEqual(['1px', '5px', '12px'])
      expect(errors).toEqual([])
    })

    test('shares a responsive declaration using the chosen draft and restores earlier inputs', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(`/fixtures/viewport-sdk.html?sections&theme=${touch ? 'dark' : 'light'}`)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          style: { 'font-size': '16px' },
          responsiveStyles: {
            tablet: { 'font-size': '22px', 'letter-spacing': '2px' },
            mobile: { 'font-size': '28px', 'padding-bottom': '7px' },
          },
        })
      })
      const snapshot = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          const child = engine.getTree().children!.find(({ id }) => id === 'heading')!
          return {
            style: child.style,
            layers: child.responsiveStyles,
            step: engine.getHistory().currentId,
          }
        })
      const before = await snapshot()
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-sdk-settings')
      await use(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      const declarations = panel.locator('.sigil-device-declarations')
      await use(declarations.locator('summary'))
      await use(declarations.getByRole('button', { name: 'Compare devices', exact: true }))
      const comparison = page.getByRole('dialog', { name: 'Compare device declarations' })
      await comparison.getByRole('searchbox').fill('font-size')
      const edit = comparison.getByRole('button', {
        name: 'Edit device values for font-size',
        exact: true,
      })
      await use(edit)

      const editor = page.getByRole('dialog', { name: 'Edit values across devices' })
      const desktop = editor.getByRole('textbox', { name: 'Desktop', exact: true })
      const tablet = editor.getByRole('textbox', { name: 'Tablet', exact: true })
      const mobile = editor.getByRole('textbox', { name: 'Mobile', exact: true })
      await desktop.fill('18px')
      await tablet.fill('26px')
      await mobile.fill('invalid px')
      await use(editor.getByText('Share one declaration', { exact: true }))
      const source = editor.getByRole('combobox', { name: 'Shared value source', exact: true })
      await expect(source.locator('option[value="mobile"]')).toHaveJSProperty('disabled', true)
      await mobile.fill('31px')
      const stage = editor.getByRole('button', { name: 'Use as shared draft', exact: true })
      const restore = editor.getByRole('button', { name: 'Restore previous inputs', exact: true })
      await source.selectOption({ label: 'Mobile · 31px' })
      if (touch && info.project.name === 'chromium') {
        await stage.scrollIntoViewIfNeeded()
        await page.screenshot({ path: info.outputPath('share-declaration-320.png') })
      }
      await use(stage)
      await expect(restore).toBeFocused()
      await expect(desktop).toHaveValue('31px')
      await expect(tablet).toHaveValue('')
      await expect(mobile).toHaveValue('')
      await expect(mobile).toHaveAccessibleDescription(/Wider declaration · Desktop · 31px/)
      expect(await snapshot()).toEqual(before)

      await use(restore)
      await expect(source).toBeFocused()
      await expect(source).toHaveValue('mobile')
      await expect(desktop).toHaveValue('18px')
      await expect(tablet).toHaveValue('26px')
      await expect(mobile).toHaveValue('31px')
      await use(stage)
      await use(editor.getByRole('button', { name: 'Preview layout', exact: true }))
      const preview = editor.locator('iframe[title="Style preview"]')
      const device = editor.getByRole('combobox', { name: 'Preview device', exact: true })
      for (const item of ['desktop', 'tablet', 'mobile']) {
        await device.selectOption(item)
        await expect.poll(() => readHeadingStyle(preview, 'font-size')).toBe('31px')
      }
      await use(editor.getByRole('button', { name: 'Before', exact: true }))
      await expect.poll(() => readHeadingStyle(preview, 'font-size')).toBe('28px')
      expect(await snapshot()).toEqual(before)
      await use(editor.getByRole('button', { name: 'Apply device values', exact: true }))
      await expect(editor).toBeHidden()
      await expect(edit).toBeFocused()
      const after = await snapshot()
      expect(after.style).toMatchObject({ 'font-size': '31px' })
      expect(after.layers?.tablet).toEqual({ 'letter-spacing': '2px' })
      expect(after.layers?.mobile).toEqual({ 'padding-bottom': '7px' })
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await snapshot()).toEqual(before)
      expect(errors).toEqual([])
    })

    test('edits one CSS property across devices, previews inheritance and undoes the batch', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(`/fixtures/viewport-sdk.html?sections&theme=${touch ? 'dark' : 'light'}`)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          style: { 'padding-left': '16px', padding: '12px' },
          responsiveStyles: {
            tablet: { 'padding-left': '24px', 'letter-spacing': '2px' },
            mobile: { 'padding-left': '40px', 'padding-bottom': '7px' },
          },
        })
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-sdk-settings')
      await use(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      const declarations = panel.locator('.sigil-device-declarations')
      await use(declarations.locator('summary'))
      await use(declarations.getByRole('button', { name: 'Compare devices', exact: true }))
      const comparison = page.getByRole('dialog', { name: 'Compare device declarations' })
      const search = comparison.getByRole('searchbox')
      const pairs = comparison.getByRole('combobox', { name: 'Differences between devices' })
      await pairs.selectOption('tablet_mobile')
      await search.fill('40px')
      const edit = comparison.getByRole('button', {
        name: 'Edit device values for padding-left',
        exact: true,
      })
      await use(edit)
      const editor = page.getByRole('dialog', { name: 'Edit values across devices', exact: true })
      const desktop = editor.getByRole('textbox', { name: 'Desktop', exact: true })
      const tablet = editor.getByRole('textbox', { name: 'Tablet', exact: true })
      const mobile = editor.getByRole('textbox', { name: 'Mobile', exact: true })
      const previewButton = editor.getByRole('button', { name: 'Preview layout', exact: true })
      const apply = editor.getByRole('button', { name: 'Apply device values', exact: true })
      const inheritTablet = editor.getByRole('button', { name: 'Use inheritance on Tablet' })
      const inheritMobile = editor.getByRole('button', { name: 'Use inheritance on Mobile' })
      const copyTablet = editor.getByRole('button', { name: 'Use wider value on Tablet' })
      const copyMobile = editor.getByRole('button', { name: 'Use wider value on Mobile' })
      await expect(desktop).toHaveValue('16px')
      await expect(tablet).toHaveValue('24px')
      await expect(mobile).toHaveValue('40px')
      await expect(mobile).toHaveAccessibleDescription(/Wider declaration · Tablet · 24px/)
      await expect(apply).toBeDisabled()
      await desktop.fill('unset px')
      await expect(tablet).toHaveAccessibleDescription(
        /Correct the CSS value on the wider device first/,
      )
      await use(previewButton)
      await expect(desktop).toHaveAttribute('aria-invalid', 'true')
      await expect(desktop).toBeFocused()

      await desktop.fill('20px')
      await use(inheritTablet)
      await expect(tablet).toHaveValue('')
      await expect(mobile).toHaveAccessibleDescription(/Wider declaration · Desktop · 20px/)
      await use(copyTablet)
      await expect(tablet).toBeFocused()
      await expect(tablet).toHaveValue('20px')
      await tablet.fill('34px')
      await use(inheritMobile)
      await expect(mobile).toBeFocused()
      await expect(mobile).toHaveValue('')
      await expect(mobile).toHaveAccessibleDescription(/Wider declaration · Tablet · 34px/)
      if (touch) expect((await copyMobile.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await use(copyMobile)
      await expect(mobile).toBeFocused()
      await expect(mobile).toHaveValue('34px')
      await use(inheritMobile)
      await expect(mobile).toHaveValue('')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', { responsiveStyles: { tablet: { 'padding-left': '31px' } } })
      })
      await expect(apply).toBeDisabled()
      await expect(copyMobile).toBeDisabled()
      await expect(tablet).toHaveValue('34px')
      await use(editor.getByRole('button', { name: 'Reload current values', exact: true }))
      await expect(desktop).toHaveValue('20px')
      await expect(mobile).toHaveValue('')
      await expect(tablet).toHaveValue('31px')
      await tablet.fill('32px')
      await expect(mobile).toHaveAccessibleDescription(/Wider declaration · Tablet · 32px/)
      if (touch) {
        await expect(
          editor.getByRole('heading', { name: 'Edit values across devices' }),
        ).toBeInViewport({ ratio: 1 })
        if (info.project.name === 'chromium') {
          await page.screenshot({ path: info.outputPath('responsive-inheritance-320.png') })
        }
      }
      if (touch) await capture(page, info, 'responsive-declaration-values-320')
      const read = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          const node = engine.getTree().children!.find(({ id }) => id === 'heading')!
          return {
            style: Object.entries(node.style ?? {}),
            layers: node.responsiveStyles,
            history: (engine as HistoryEngine).getHistory().currentId,
          }
        })
      const before = await read()
      await use(previewButton)
      const preview = editor.locator('iframe[title="Style preview"]')
      const device = editor.getByRole('combobox', { name: 'Preview device', exact: true })
      await device.selectOption('mobile')
      await expect.poll(() => readHeadingStyle(preview, 'padding-left')).toBe('32px')
      await use(editor.getByRole('button', { name: 'Before', exact: true }))
      await expect.poll(() => readHeadingStyle(preview, 'padding-left')).toBe('40px')
      await use(editor.getByRole('button', { name: 'After', exact: true }))
      await device.selectOption('desktop')
      await expect.poll(() => readHeadingStyle(preview, 'padding-left')).toBe('12px')
      expect(await read()).toEqual(before)
      await use(apply)
      await expect(editor).toBeHidden()
      await expect(edit).toBeFocused()
      await expect(search).toHaveValue('40px')
      await expect(pairs).toHaveValue('tablet_mobile')
      const after = await read()
      expect(after.style).toEqual(
        before.style.map(([property, value]) => [
          property,
          property === 'padding-left' ? '20px' : value,
        ]),
      )
      expect(after.layers?.tablet).toMatchObject({
        'padding-left': '32px',
        'letter-spacing': '2px',
      })
      expect(after.layers?.mobile).not.toHaveProperty('padding-left')
      expect(after.layers?.mobile?.['padding-bottom']).toBe('7px')
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await read()).toEqual(before)
      expect(errors).toEqual([])
    })

    test('edits a device comparison cell in place and keeps the row when the value stops matching', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(`/fixtures/viewport-sdk.html?sections&theme=${touch ? 'dark' : 'light'}`)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          style: { 'outline-offset': '1px' },
          responsiveStyles: {
            tablet: { 'outline-offset': '4px' },
            mobile: { 'outline-offset': '9px' },
          },
        })
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-sdk-settings')
      await use(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      const declarations = panel.locator('.sigil-device-declarations')
      await use(declarations.locator('summary'))
      await use(declarations.getByRole('button', { name: 'Compare devices', exact: true }))
      const comparison = page.getByRole('dialog', { name: 'Compare device declarations' })
      const search = comparison.getByRole('searchbox')
      const pairs = comparison.getByRole('combobox', { name: 'Differences between devices' })
      await pairs.selectOption('tablet_mobile')
      await search.fill('9px')
      const edit = comparison.getByRole('button', {
        name: 'Edit outline-offset on Mobile',
        exact: true,
      })
      await use(edit)
      const dialog = page.getByRole('dialog', { name: 'Edit CSS declaration', exact: true })
      const input = dialog.getByRole('textbox', { name: 'CSS value' })
      await expect(input).toHaveValue('9px')
      await use(dialog.getByRole('button', { name: 'Cancel', exact: true }))
      await expect(edit).toBeFocused()
      await expect(search).toHaveValue('9px')
      await use(edit)
      await input.fill('4px')
      await use(dialog.getByRole('button', { name: 'Review declarations', exact: true }))
      await use(dialog.getByRole('button', { name: 'Preview layout', exact: true }))
      const preview = dialog.locator('iframe[title="Style preview"]')
      await expect
        .poll(() => preview.evaluate((frame: HTMLIFrameElement) => frame.contentWindow?.innerWidth))
        .toBe(375)
      await expect.poll(() => readHeadingStyle(preview, 'outline-offset')).toBe('4px')
      const canvas = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 })
      await expect(canvas).toHaveCSS('outline-offset', '1px')

      const read = () =>
        page.evaluate(() => {
          const engine = (window as unknown as { __sigil: SigilEditor }).__sigil.engine
          return {
            node: engine.getTree().children!.find(({ id }) => id === 'heading')!,
            history: (engine as HistoryEngine).getHistory().currentId,
          }
        })
      const before = await read()
      await use(dialog.getByRole('button', { name: 'Apply declarations', exact: true }))
      await expect(dialog).toBeHidden()
      await expect(edit).toBeFocused()
      const changed = comparison.getByText('Mobile changed from 9px to 4px')
      await expect(changed).toBeInViewport({ ratio: 1 })
      await expect(edit).toBeInViewport({ ratio: 1 })
      await expect(search).toHaveValue('9px')
      await expect(pairs).toHaveValue('tablet_mobile')
      await expect(
        page.getByRole('button', { name: 'Desktop', exact: true, includeHidden: true }),
      ).toHaveAttribute('aria-pressed', 'true')
      if (touch) await capture(page, info, 'edit-device-comparison-cell-320')
      const after = await read()
      expect(after.node).toEqual({
        ...before.node,
        responsiveStyles: {
          ...before.node.responsiveStyles,
          mobile: { ...before.node.responsiveStyles?.mobile, 'outline-offset': '4px' },
        },
      })
      expect(after.history).not.toBe(before.history)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await read()).toEqual(before)
      expect(errors).toEqual([])
    })

    test('copies matching declarations from a device pair and returns to the comparison', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(`/fixtures/viewport-sdk.html?sections&theme=${touch ? 'dark' : 'light'}`)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          style: { 'font-size': '32px', 'font-style': 'italic', 'font-weight': '600' },
          responsiveStyles: {
            tablet: { 'font-size': '24px', 'font-weight': '500', 'font-family': 'serif' },
            mobile: { 'font-size': '', 'font-style': 'oblique', 'letter-spacing': '2px' },
          },
        })
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-sdk-settings')
      await use(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      const declarations = panel.locator('.sigil-device-declarations')
      await use(declarations.locator('summary'))
      await use(declarations.getByRole('button', { name: 'Compare devices', exact: true }))
      const comparison = page.getByRole('dialog', { name: 'Compare device declarations' })
      const search = comparison.getByRole('searchbox')
      const pairs = comparison.getByRole('combobox', { name: 'Differences between devices' })
      const copy = comparison.getByRole('button', { name: 'Copy matching declarations' })
      await expect(copy).toBeHidden()
      await search.fill('font')
      await pairs.selectOption('desktop_mobile')
      await expect(comparison.getByText('font-family', { exact: true })).toBeVisible()
      await use(copy)
      const review = page.getByRole('dialog', { name: 'Copy style declarations' })
      await expect(review.getByText(/Desktop → Mobile/)).toBeVisible()
      const rows = review.getByRole('list').getByRole('checkbox')
      await expect(rows).toHaveCount(3)
      await expect(review.getByText('font-family', { exact: true })).toHaveCount(0)
      await use(review.getByRole('button', { name: 'Cancel', exact: true }))
      await expect(copy).toBeFocused()
      await expect(search).toHaveValue('font')
      await use(copy)

      const size = review.getByRole('listitem').filter({ hasText: 'font-size' })
      await expect(size).toContainText('24px')
      await expect(size).toContainText('From Tablet')
      await expect(size).toContainText('32px')
      const style = review.getByRole('checkbox', { name: /^font-style / })
      if (touch) await style.tap()
      else await style.press('Space')
      await expect(style).not.toBeChecked()
      const apply = review.getByRole('button', { name: 'Copy selected', exact: true })
      await apply.focus()
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', { responsiveStyles: { tablet: { 'font-weight': '600' } } })
      })
      await expect(apply).toBeDisabled()
      const reload = review.getByRole('button', { name: 'Reload declarations' })
      await expect(reload).toBeFocused()
      await use(reload)
      await expect(rows).toHaveCount(2)
      await expect(size.getByRole('checkbox')).toBeChecked()
      await expect(style).not.toBeChecked()
      if (touch && info.project.name === 'chromium')
        await capture(page, info, 'copy-device-differences-320')

      const read = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          return {
            node: engine.getTree().children!.find(({ id }) => id === 'heading')!,
            history: (engine as HistoryEngine).getHistory().currentId,
          }
        })
      const before = await read()
      await use(review.getByRole('button', { name: 'Preview layout' }))
      const frame = review.locator('iframe[title="Style preview"]')
      await expect.poll(() => readHeadingStyle(frame, 'font-size')).toBe('32px')
      await expect.poll(() => readHeadingStyle(frame, 'font-style')).toBe('oblique')
      expect(await read()).toEqual(before)
      await use(apply)
      await expect(review).toBeHidden()
      await expect(comparison.getByRole('status')).toContainText('Copied declarations to Mobile')
      await expect(search).toHaveValue('font')
      await expect(pairs).toHaveValue('desktop_mobile')
      const after = await read()
      expect(after.node).toEqual({
        ...before.node,
        responsiveStyles: {
          ...before.node.responsiveStyles,
          mobile: { ...before.node.responsiveStyles?.mobile, 'font-size': '32px' },
        },
      })
      expect(after.history).not.toBe(before.history)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      expect(await read()).toEqual(before)
      expect(errors).toEqual([])
    })

    test('依裝置篩選不同宣告值，編輯後保留篩選和原欄位', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          style: { 'font-size': '32px', 'line-height': '1.4', 'letter-spacing': '1px' },
          responsiveStyles: {
            tablet: { 'font-size': '24px', 'line-height': '1.2', 'letter-spacing': '2px' },
            mobile: { 'font-size': '24px', 'line-height': '1.4', 'letter-spacing': '' },
          },
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-sdk-settings')
      await activate(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      const paletteButton = page.getByRole('button', { name: 'Search commands', exact: true })
      const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
      const paletteSearch = palette.getByRole('combobox', { name: 'Search commands', exact: true })
      async function compareFromCommand() {
        await activate(paletteButton)
        await paletteSearch.fill('Compare device declarations')
        const option = palette.getByRole('option', {
          name: 'Compare device declarations',
          exact: true,
        })
        await expect(option).toBeVisible()
        if (touch) await option.tap()
        else await paletteSearch.press('Enter')
        await expect(palette).toBeHidden()
      }
      await compareFromCommand()
      const dialog = page.getByRole('dialog', { name: 'Compare device declarations', exact: true })
      const differences = dialog.getByRole('combobox', { name: 'Differences between devices' })
      const search = dialog.getByRole('searchbox', { name: 'Search properties or values' })
      const fallbacks = dialog.getByRole('checkbox', { name: 'Show fallback declarations' })
      const rows = dialog.getByRole('listitem')
      const rowFor = (property: string) =>
        rows.filter({ has: page.getByRole('heading', { name: new RegExp('^' + property) }) })

      await differences.selectOption('tablet_mobile')
      await expect(rowFor('font-size')).toHaveCount(0)
      await expect(rowFor('letter-spacing')).toHaveCount(0)
      await expect(rowFor('line-height').getByText('Value differs')).toBeVisible()
      await expect(fallbacks).toBeHidden()
      await differences.selectOption('desktop_mobile')
      await expect(rowFor('line-height')).toHaveCount(0)
      const inherited = rowFor('letter-spacing').getByRole('button', {
        name: /Mobile.*2px.*From Tablet/,
      })
      await expect(inherited).toBeVisible()
      await expect(inherited).toHaveAccessibleDescription('Value differs')
      await expect(rowFor('letter-spacing').getByText('Value differs')).toBeVisible()
      await differences.selectOption('any_difference')
      await expect(rowFor('line-height').getByText('Value differs')).toHaveCount(2)

      await differences.selectOption('desktop_tablet')
      await search.fill('font-size')
      await expect(rows).toHaveCount(1)
      expect(await dialog.evaluate((el) => el.scrollWidth === el.clientWidth)).toBe(true)
      await capture(
        page,
        info,
        touch ? 'device-declaration-differences-320' : 'device-declaration-differences-desktop',
      )
      const go = dialog.getByRole('button', {
        name: '24px · Go to font-size on Tablet',
        exact: true,
      })
      const mobile = dialog.getByRole('button', { name: '24px · Go to font-size on Mobile' })
      expect((await go.boundingBox())?.y).toBe((await mobile.boundingBox())?.y)
      await activate(go)
      const fontSize = panel.getByLabel('Font size', { exact: true })
      await expect(fontSize).toBeFocused()
      await fontSize.fill('32px')
      await fontSize.press('Enter')
      await compareFromCommand()
      const edited = dialog.getByRole('button', {
        name: '32px · Go to font-size on Tablet',
        exact: true,
      })
      await expect(edited).toBeFocused()
      await expect(differences).toHaveValue('desktop_tablet')
      await expect(search).toHaveValue('font-size')
      await expect(rowFor('font-size')).toContainText('Tablet changed from 24px to 32px')
      await expect(dialog.getByText('Value differs')).toHaveCount(0)
      await search.fill('font-siz')
      await expect(dialog.getByText('No matching declarations.')).toBeVisible()
      await differences.selectOption('all_declarations')
      await expect(fallbacks).toBeVisible()
      await expect(fallbacks).not.toBeChecked()
      await expect(rowFor('font-size')).toBeVisible()
      await activate(dialog.getByRole('button', { name: 'Close', exact: true }))
      await expect(paletteButton).toBeFocused()
      expect(errors).toEqual([])
    })
  })
}

test('a mobile fallback opens the tablet source and restores the original comparison cell', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 812 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('heading', {
      style: { '--heading-token': 'navy' },
      responsiveStyles: { mobile: { 'font-size': '' } },
    })
  })
  const panel = page.locator('.sigil-sdk-settings')
  await panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }).press('Enter')
  const device = (name: string) => page.getByRole('button', { name, exact: true })
  await device('Mobile').press('Enter')
  const heading = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 })
  await expect(heading).toHaveCSS('font-size', '24px')
  const declarations = panel.locator('.sigil-device-declarations')
  await declarations.locator('summary').press('Enter')
  await declarations.getByRole('button', { name: 'Compare devices', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Compare device declarations', exact: true })
  const search = dialog.getByRole('searchbox', { name: 'Search properties or values' })
  const showFallbacks = dialog.getByRole('checkbox', { name: 'Show fallback declarations' })
  const overridesOnly = dialog.getByRole('checkbox', { name: 'Tablet or mobile overrides only' })
  const mobileCell = dialog.getByRole('listitem').locator('dl > div').last()
  await search.fill('24px')
  await expect(mobileCell.locator('dd')).toHaveText('Unset')
  await showFallbacks.press('Space')
  await overridesOnly.press('Space')
  const source = mobileCell.getByRole('button', {
    name: /Mobile.*From Tablet.*Go to font-size on Tablet/,
  })
  await expect(source).toContainText('24px')
  expect(await dialog.evaluate((el) => el.scrollWidth === el.clientWidth)).toBe(true)
  await capture(page, info, 'declaration-fallback-390')
  await source.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(device('Tablet')).toHaveAttribute('aria-pressed', 'true')
  const fontSize = panel.getByLabel('Font size', { exact: true })
  await expect(fontSize).toBeFocused()
  await fontSize.fill('27px')
  await fontSize.press('Enter')
  await expect(heading).toHaveCSS('font-size', '27px')

  const resume = panel.getByRole('button', { name: 'Return to declaration comparison' })
  await resume.press('Enter')
  await expect(showFallbacks).toBeChecked()
  await expect(overridesOnly).toBeChecked()
  await expect(search).toHaveValue('24px')
  await expect(source).toBeFocused()
  await expect(source).toContainText('27px')
  await expect(dialog.getByText('Tablet changed from 24px to 27px')).toBeVisible()

  await overridesOnly.press('Space')
  await search.fill('--heading-token')
  await mobileCell
    .getByRole('button', { name: /Mobile.*From Desktop.*Go to --heading-token on Desktop/ })
    .press('Enter')
  await expect(device('Desktop')).toHaveAttribute('aria-pressed', 'true')
  await expect(declarations.locator('li[data-declaration="--heading-token"]')).toBeFocused()
  await device('Mobile').press('Enter')
  await expect(heading).toHaveCSS('font-size', '27px')
  expect(errors).toEqual([])
})

test('setting a mobile override from a fallback keeps tablet intact and returns to the new value', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 812 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('heading', {
      style: { display: 'flex', gap: '12px' },
      responsiveStyles: { mobile: { display: 'block', 'font-size': '' } },
    })
  })
  const panel = page.locator('.sigil-sdk-settings')
  const declarations = panel.locator('.sigil-device-declarations')
  const device = (name: string) => page.getByRole('button', { name, exact: true })
  const heading = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 })
  await panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }).press('Enter')
  await device('Tablet').press('Enter')
  await declarations.locator('summary').press('Enter')
  await declarations.getByRole('button', { name: 'Compare devices', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Compare device declarations', exact: true })
  const showFallbacks = dialog.getByRole('checkbox', { name: 'Show fallback declarations' })
  const search = dialog.getByRole('searchbox', { name: 'Search properties or values' })
  const override = dialog.getByRole('button', {
    name: 'Set font-size override on Mobile',
    exact: true,
  })
  await showFallbacks.press('Space')
  await search.fill('gap')
  await expect(
    dialog.getByRole('button', { name: /Mobile.*From Desktop.*Go to gap on Desktop/ }),
  ).toBeVisible()
  await expect(
    dialog.getByRole('button', { name: 'Set gap override on Mobile', exact: true }),
  ).toHaveCount(0)
  await search.fill('24px')
  await expect(override).toBeVisible()
  expect(await dialog.evaluate((el) => el.scrollWidth === el.clientWidth)).toBe(true)
  if (info.project.name === 'chromium')
    await page.screenshot({
      path: info.outputPath('mobile-override-390.png'),
      animations: 'disabled',
    })
  await override.press('Enter')
  await expect(device('Mobile')).toHaveAttribute('aria-pressed', 'true')
  const fontSize = panel.getByLabel('Font size', { exact: true })
  await expect(fontSize).toBeFocused()
  await expect(fontSize).toHaveValue('')
  await expect(heading).toHaveCSS('font-size', '24px')

  const resume = panel.getByRole('button', { name: 'Return to declaration comparison' })
  await resume.press('Enter')
  await expect(override).toBeFocused()
  await override.press('Enter')
  await fontSize.fill('19px')
  await fontSize.press('Enter')
  await expect(heading).toHaveCSS('font-size', '19px')
  await resume.press('Enter')
  await expect(showFallbacks).toBeChecked()
  await expect(search).toHaveValue('24px')
  const mobileValue = dialog.getByRole('button', {
    name: '19px · Go to font-size on Mobile',
    exact: true,
  })
  await expect(mobileValue).toBeFocused()
  await expect(dialog.getByText('Mobile changed from Unset to 19px')).toBeVisible()
  await expect(
    dialog.getByRole('button', { name: '24px · Go to font-size on Tablet', exact: true }),
  ).toBeVisible()

  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(dialog).toBeHidden()
  await expect(heading).toHaveCSS('font-size', '24px')
  await resume.press('Enter')
  await expect(override).toBeFocused()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { locked: true })
  })
  await expect(
    dialog.getByRole('button', { name: /Mobile.*From Tablet.*Go to font-size on Tablet/ }),
  ).toBeVisible()
  await expect(override).toHaveCount(0)
  expect(errors).toEqual([])
})

test('returning to a long comparison restores its scroll and focused declaration', async ({
  page,
}) => {
  await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const style = Object.fromEntries(
      Array.from({ length: 22 }, (_, index) => [`--review-${index}`, `${index}px`]),
    )
    engine.update('heading', { style })
  })
  const panel = page.locator('.sigil-sdk-settings')
  await panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }).press('Enter')
  await panel.locator('.sigil-device-declarations summary').press('Enter')
  await panel.getByRole('button', { name: 'Compare devices', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Compare device declarations', exact: true })
  const list = dialog.getByRole('list', { name: 'Compare device declarations' })
  const value = list.getByRole('button', { name: /Go to --review-9 on Desktop$/ })
  await value.scrollIntoViewIfNeeded()
  const scrollTop = await list.evaluate((element) => element.scrollTop)
  expect(scrollTop).toBeGreaterThan(300)
  await value.press('Enter')
  await expect(panel.locator('li[data-declaration="--review-9"]')).toBeFocused()
  await panel.getByRole('button', { name: 'Return to declaration comparison' }).press('Enter')
  await expect(value).toBeFocused()
  expect(Math.abs((await list.evaluate((element) => element.scrollTop)) - scrollTop)).toBeLessThan(
    2,
  )
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 差異覆寫核對' : '桌面差異覆寫核對', () => {
    test.use({
      viewport: { width: touch ? 320 : 1360, height: touch ? 620 : 810 },
      hasTouch: touch,
    })

    test('跨裝置找出後續簡寫，顯示來源和展開值', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          style: { 'padding-left': '12px', 'outline-offset': '1px' },
          responsiveStyles: {
            tablet: { padding: '22px 32px', 'outline-offset': '4px' },
            mobile: { 'padding-left': '19px' },
          },
        })
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-sdk-settings')
      await use(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      const declarations = panel.locator('.sigil-device-declarations')
      await use(declarations.locator('summary'))
      const compare = declarations.getByRole('button', { name: 'Compare devices', exact: true })
      await use(compare)
      const dialog = page.getByRole('dialog', { name: 'Compare device declarations' })
      const differences = dialog.getByRole('combobox', { name: 'Differences between devices' })
      const search = dialog.getByRole('searchbox', { name: 'Search properties or values' })
      await differences.selectOption({ label: 'Declarations with later shorthands' })
      const rows = dialog.getByRole('listitem')
      await expect(rows).toHaveCount(1)
      await expect(rows.first().getByRole('heading')).toContainText('padding-left')
      const desktop = rows.first().locator('dl > div').nth(0)
      const tablet = rows.first().locator('dl > div').nth(1)
      const mobile = rows.first().locator('dl > div').nth(2)
      await expect(desktop).toContainText('12px')
      await expect(tablet).toContainText('From Desktop')
      await expect(
        tablet.getByRole('button', { name: /12px.*Go to padding-left/ }),
      ).toHaveAccessibleDescription('padding (Tablet) → 32px')
      await expect(mobile).toContainText('19px')
      await expect(mobile).not.toContainText('padding (Tablet)')
      await search.fill('32px')
      await expect(rows).toHaveCount(1)
      await expect(tablet.getByText('padding (Tablet) → 32px', { exact: true })).toBeInViewport({
        ratio: 1,
      })
      await capture(page, info, 'comparison-later-shorthand')
      await search.fill('22px')
      await expect(rows).toHaveCount(0)
      await search.fill('')
      await expect(rows).toHaveCount(1)

      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', { responsiveStyles: { tablet: { 'padding-left': '15px' } } })
      })
      await expect(rows).toHaveCount(0)
      await use(dialog.getByRole('button', { name: 'Close', exact: true }))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await use(compare)
      await differences.selectOption({ label: 'Declarations with later shorthands' })
      await expect(rows).toHaveCount(1)
      await expect(tablet).toContainText('padding (Tablet) → 32px')
      expect(errors).toEqual([])
    })

    test('從手機欄編輯平板簡寫，可切換裝置預覽並回到原欄位', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          style: { 'padding-left': '12px' },
          responsiveStyles: { tablet: { padding: '22px 32px' } },
        })
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-sdk-settings')
      await use(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      const declarations = panel.locator('.sigil-device-declarations')
      await use(declarations.locator('summary'))
      await use(declarations.getByRole('button', { name: 'Compare devices', exact: true }))
      const comparison = page.getByRole('dialog', { name: 'Compare device declarations' })
      const differences = comparison.getByRole('combobox', { name: 'Differences between devices' })
      const search = comparison.getByRole('searchbox', { name: 'Search properties or values' })
      await differences.selectOption('later_shorthands')
      await search.fill('32px')
      const mobile = comparison.getByRole('listitem').locator('dl > div').nth(2)
      const editShorthand = (expanded: string) =>
        mobile.getByRole('button', {
          name: `padding (Tablet) → ${expanded} · Edit padding on Tablet`,
          exact: true,
        })
      const editor = page.getByRole('dialog', { name: 'Edit CSS declaration', exact: true })
      const value = editor.getByRole('textbox', { name: 'CSS value' })
      await use(editShorthand('32px'))
      await expect(editor).toHaveAccessibleDescription('Workshop agenda · Tablet · padding')
      await expect(value).toHaveValue('22px 32px')
      await use(editor.getByRole('button', { name: 'Cancel', exact: true }))
      await expect(editShorthand('32px')).toBeFocused()

      await use(editShorthand('32px'))
      await value.fill('22px 40px')
      await use(editor.getByRole('button', { name: 'Review declarations', exact: true }))
      const openPreview = editor.getByRole('button', { name: 'Preview layout', exact: true })
      await use(openPreview)
      const preview = editor.locator('iframe[title="Style preview"]')
      const device = editor.getByRole('combobox', { name: 'Preview device', exact: true })
      const padding = () => expect.poll(() => readHeadingStyle(preview, 'padding-left'))
      const width = (frame: Locator) =>
        frame.evaluate((el: HTMLIFrameElement) => el.contentWindow?.innerWidth)
      await expect(device).toHaveValue('mobile')
      await expect(device).toHaveAccessibleDescription('Applying saves Tablet styles.')
      await expect.poll(() => width(preview)).toBe(375)
      await padding().toBe('40px')
      await capture(page, info, 'comparison-shorthand-device-preview')
      await use(editor.getByRole('button', { name: 'Before', exact: true }))
      await padding().toBe('32px')
      await device.selectOption('tablet')
      await expect.poll(() => width(preview)).toBe(768)
      await padding().toBe('32px')
      await use(editor.getByRole('button', { name: 'After', exact: true }))
      await padding().toBe('40px')
      await device.selectOption('desktop')
      const canvas = page.locator('.sigil-canvas-iframe')
      await expect.poll(() => width(preview)).toBe(touch ? 1024 : await width(canvas))
      await expect
        .poll(() =>
          preview.evaluate(
            (el: HTMLIFrameElement) => el.contentWindow?.matchMedia('(max-width: 768px)').matches,
          ),
        )
        .toBe(false)
      await padding().toBe('12px')
      await expect(device).toHaveAccessibleDescription('Applying saves Tablet styles.')
      await use(editor.getByRole('button', { name: 'Back to review', exact: true }))
      await use(openPreview)
      await expect(device).toHaveValue('desktop')
      await padding().toBe('12px')

      const compareBoth = editor.getByRole('button', { name: 'Compare both', exact: true })
      const computedStyles = editor.getByRole('button', { name: 'Style differences', exact: true })
      const details = editor.getByRole('region', { name: 'Style differences', exact: true })
      await use(compareBoth)
      await expect(computedStyles).toBeEnabled()
      await use(computedStyles)
      await expect(details.getByRole('status')).toHaveText('Style values match at this width.')
      await device.selectOption('mobile')
      await expect(
        details.getByRole('row', { name: /^padding-left/ }).getByRole('cell'),
      ).toHaveText(['32px', '40px'])
      await expect(details.getByRole('row', { name: /^padding / }).getByRole('cell')).toHaveText([
        '22px 32px',
        '22px 40px',
      ])
      await use(details.getByRole('button', { name: 'Close style differences', exact: true }))
      await expect(computedStyles).toBeFocused()
      const beforeFrame = editor.locator('iframe[title="Before"]')
      const afterFrame = editor.locator('iframe[title="After"]')
      await expect.poll(() => width(beforeFrame)).toBe(375)
      await expect.poll(() => width(afterFrame)).toBe(375)
      await expect.poll(() => readHeadingStyle(beforeFrame, 'padding-left')).toBe('32px')
      await expect.poll(() => readHeadingStyle(afterFrame, 'padding-left')).toBe('40px')
      const beforePane = (await editor
        .getByRole('region', { name: 'Before', exact: true })
        .boundingBox())!
      const afterPane = (await editor
        .getByRole('region', { name: 'After', exact: true })
        .boundingBox())!
      if (touch) expect(afterPane.y).toBeGreaterThanOrEqual(beforePane.y + beforePane.height)
      else expect(afterPane.x).toBeGreaterThanOrEqual(beforePane.x + beforePane.width)
      expect(Math.min(beforePane.height, afterPane.height)).toBeGreaterThanOrEqual(95)
      await capture(page, info, 'comparison-shorthand-before-after')

      const syncScroll = editor.getByRole('button', { name: 'Sync scrolling', exact: true })
      await use(syncScroll)
      await use(editor.getByRole('button', { name: 'Back to review', exact: true }))
      await use(openPreview)
      await expect(device).toHaveValue('mobile')
      await expect(compareBoth).toBeFocused()
      await expect(compareBoth).toHaveAttribute('aria-pressed', 'true')
      await expect(syncScroll).toHaveAttribute('aria-pressed', 'true')
      await expect.poll(() => readHeadingStyle(beforeFrame, 'padding-left')).toBe('32px')
      await expect.poll(() => readHeadingStyle(afterFrame, 'padding-left')).toBe('40px')
      await use(editor.getByRole('button', { name: 'Apply declarations', exact: true }))
      await expect(editor).toBeHidden()
      await expect(search).toHaveValue('32px')
      await expect(differences).toHaveValue('later_shorthands')
      await expect(editShorthand('40px')).toBeFocused()
      await expect(
        comparison.getByText('padding on Tablet changed from 22px 32px to 22px 40px'),
      ).toBeVisible()
      await capture(page, info, 'comparison-edited-shorthand')
      await search.fill('40px')
      await expect(editShorthand('40px')).toBeVisible()

      const styles = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const heading = engine.getTree().children!.find(({ id }) => id === 'heading')!
        engine.update(engine.getTree().id, { locked: true })
        return [
          heading.style?.['padding-left'],
          heading.responsiveStyles?.tablet?.padding,
          heading.responsiveStyles?.mobile?.padding,
        ]
      })
      expect(styles).toEqual(['12px', '22px 40px', undefined])
      await expect(editShorthand('40px')).toHaveCount(0)
      await expect(mobile.getByText('padding (Tablet) → 40px', { exact: true })).toBeVisible()
      expect(errors).toEqual([])
    })

    test('可找出與上層儲存同值的覆寫，預覽簡寫影響後再移除', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          style: { 'font-size': '26px', 'padding-left': '12px', color: 'navy' },
          responsiveStyles: {
            tablet: { 'font-size': '26px', padding: '24px', 'letter-spacing': '2px' },
            mobile: { 'font-size': '19px', 'padding-left': '12px', 'letter-spacing': '2px' },
          },
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const button = (scope: Page | Locator, name: string) =>
        scope.getByRole('button', { name, exact: true })
      const panel = page.locator('.sigil-sdk-settings')
      await activate(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      await activate(button(page, 'Mobile'))
      const declarations = panel.locator('.sigil-device-declarations')
      await activate(declarations.locator('summary'))
      await activate(button(declarations, 'Compare devices'))
      const dialog = page.locator('dialog.sigil-declaration-comparison')
      const differences = dialog.getByRole('combobox', { name: 'Differences between devices' })
      const search = dialog.getByRole('searchbox', { name: 'Search properties or values' })
      await differences.selectOption({ label: 'Overrides matching their fallback' })
      const rows = dialog.getByRole('listitem')
      const row = (property: string) =>
        rows.filter({ has: page.getByRole('heading', { name: new RegExp(`^${property}(?: |$)`) }) })
      await expect(rows).toHaveCount(3)
      await expect(row('font-size').locator('dl > div').nth(1)).toContainText(
        'Same value as Desktop',
      )
      await expect(row('font-size').locator('dl > div').nth(2)).not.toContainText('Same value')
      await expect(row('letter-spacing').locator('dl > div').nth(2)).toContainText(
        'Same value as Tablet',
      )
      const padding = row('padding-left')
      await expect(padding.locator('dl > div').nth(2)).toContainText('Same value as Desktop')
      await expect(padding.locator('dl > div').nth(1)).toContainText('From Desktop')
      await expect(button(dialog, 'Copy matching declarations')).toBeHidden()
      const reviewMatches = button(dialog, 'Review matching overrides')
      await expect(reviewMatches).toBeInViewport({ ratio: 1 })
      await expect(
        dialog.getByRole('checkbox', { name: 'Tablet or mobile overrides only' }),
      ).toBeHidden()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('same-fallback-override-320.png'),
          animations: 'disabled',
        })

      await search.fill('padding-left')
      await expect(rows).toHaveCount(1)
      await activate(reviewMatches)
      const mobilePadding = dialog.getByRole('checkbox', { name: /padding-left.*Mobile.*12px/ })
      await expect(dialog.getByRole('checkbox')).toHaveCount(1)
      const checkPadding = () => (touch ? mobilePadding.tap() : mobilePadding.press('Space'))
      const review = button(dialog, 'Review overrides to remove')
      const showPreview = button(dialog, 'Preview layout')
      const preview = dialog.locator('iframe[title="Style preview"]')
      const heading = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="heading"]')
      await checkPadding()
      await activate(review)
      await activate(showPreview)
      await expect.poll(() => readHeadingStyle(preview, 'padding-left')).toBe('24px')
      await activate(button(dialog, 'Before removal'))
      await expect.poll(() => readHeadingStyle(preview, 'padding-left')).toBe('12px')
      await expect(heading).toHaveCSS('padding-left', '12px')

      const updateSource = (value: string) =>
        page.evaluate((value) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update('heading', { style: { 'padding-left': value } })
        }, value)
      await updateSource('14px')
      await expect(preview).toHaveCount(0)
      await expect(mobilePadding).toHaveCount(0)
      await expect(review).toBeDisabled()
      await updateSource('12px')
      await expect(mobilePadding).not.toBeChecked()
      await checkPadding()
      await activate(review)
      await activate(button(dialog, 'Remove selected'))
      await expect(differences).toHaveValue('same_fallback_overrides')
      await expect(search).toHaveValue('padding-left')
      await expect(rows).toHaveCount(0)
      await expect(heading).toHaveCSS('padding-left', '24px')
      await expect(heading).toHaveCSS('font-size', '19px')
      await expect(heading).toHaveCSS('letter-spacing', '2px')
      await activate(button(dialog, 'Close'))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect(heading).toHaveCSS('padding-left', '12px')
      expect(errors).toEqual([])
    })

    test('只核對目標裝置的相符覆寫，上層宣告變動後重新勾選', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', {
          responsiveStyles: {
            tablet: { 'letter-spacing': '2px' },
            mobile: { 'border-radius': '14px' },
          },
        })
      })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const panel = page.locator('.sigil-sdk-settings')
      await activate(panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }))
      await activate(page.getByRole('button', { name: 'Mobile', exact: true }))
      const declarations = panel.locator('.sigil-device-declarations')
      const summary = declarations.locator('summary')
      await activate(summary)
      await activate(declarations.getByRole('button', { name: 'Compare devices', exact: true }))

      const dialog = page.locator('dialog.sigil-declaration-comparison')
      const start = dialog.getByRole('button', { name: 'Review matching overrides', exact: true })
      const differences = dialog.getByRole('combobox', { name: 'Differences between devices' })
      const comparisonSearch = dialog.getByRole('searchbox', {
        name: 'Search properties or values',
      })
      const showPreview = dialog.getByRole('button', { name: 'Preview layout' })
      const review = dialog.getByRole('button', { name: 'Review overrides to remove' })
      const viewport = dialog.getByRole('combobox', { name: 'Preview device' })
      await differences.selectOption('desktop_tablet')
      await comparisonSearch.fill('letter-spacing')
      await activate(start)
      const tablet = dialog.getByRole('checkbox', { name: /letter-spacing.*Tablet.*2px/ })
      await (touch ? tablet.tap() : tablet.press('Space'))
      await activate(review)
      await activate(showPreview)
      await expect(viewport).toHaveValue('tablet')
      await activate(dialog.getByRole('button', { name: 'Back to review', exact: true }))
      await activate(dialog.getByRole('button', { name: 'Edit selection', exact: true }))
      await activate(dialog.getByRole('button', { name: 'Back to comparison' }))

      await differences.selectOption('desktop_mobile')
      await comparisonSearch.fill('letter-spacing')
      await expect(dialog.getByRole('button', { name: /Mobile.*2px.*From Tablet/ })).toBeVisible()
      await activate(start)
      await expect(
        dialog.getByText('No stored overrides to remove in this comparison.'),
      ).toBeVisible()
      await expect(review).toBeDisabled()
      await activate(dialog.getByRole('button', { name: 'Back to comparison' }))

      await differences.selectOption('tablet_mobile')
      await comparisonSearch.fill('24px')
      await activate(start)
      expect(await dialog.evaluate((el) => el.scrollWidth === el.clientWidth)).toBe(true)
      await expect(dialog.getByText(/Tablet → Mobile.*Matching overrides/)).toBeVisible()
      await expect(dialog.getByRole('searchbox', { name: 'Search overrides' })).toHaveValue('')
      const mobile = dialog.getByRole('checkbox', { name: /font-size.*Mobile.*16px/ })
      const select = () => (touch ? mobile.tap() : mobile.press('Space'))
      await expect(dialog.getByRole('checkbox')).toHaveCount(1)
      await select()
      await activate(review)
      await expect(dialog.getByRole('listitem')).toHaveCount(1)
      const preview = dialog.locator('iframe[title="Style preview"]')
      await activate(showPreview)
      await expect(viewport).toHaveValue('mobile')
      await expect.poll(() => readHeadingStyle(preview, 'font-size')).toBe('24px')
      await activate(dialog.getByRole('button', { name: 'Before removal', exact: true }))
      await expect.poll(() => readHeadingStyle(preview, 'font-size')).toBe('16px')

      const updateTablet = (value: string) =>
        page.evaluate((fontSize) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update('heading', { responsiveStyles: { tablet: { 'font-size': fontSize } } })
        }, value)
      await updateTablet('16px')
      await expect(preview).toHaveCount(0)
      await expect(dialog.getByRole('alert')).toHaveText(
        'Overrides changed. Review the updated selection.',
      )
      await expect(review).toBeDisabled()
      await expect(mobile).toHaveCount(0)
      await updateTablet('24px')
      await expect(mobile).not.toBeChecked()
      await capture(
        page,
        info,
        touch ? 'compare-scope-override-removal-320' : 'compare-scope-override-removal',
      )
      await select()
      await activate(review)
      await activate(dialog.getByRole('button', { name: 'Remove selected', exact: true }))
      await expect(dialog.getByRole('status')).toHaveText(
        'Removed 1 override. You can undo the change.',
      )
      await expect(differences).toHaveValue('tablet_mobile')
      await expect(comparisonSearch).toHaveValue('24px')
      const authored = () =>
        page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          const styles = engine
            .getTree()
            .children?.find((node) => node.id === 'heading')?.responsiveStyles
          return [styles?.tablet, styles?.mobile]
        })
      await expect
        .poll(authored)
        .toEqual([{ 'font-size': '24px', 'letter-spacing': '2px' }, { 'border-radius': '14px' }])
      await activate(dialog.getByRole('button', { name: 'Close', exact: true }))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect.poll(authored).toEqual([
        { 'font-size': '24px', 'letter-spacing': '2px' },
        { 'font-size': '16px', 'border-radius': '14px' },
      ])
      expect(errors).toEqual([])
    })
  })
}

test('reviewing removal across tablet and mobile keeps current choices and undoes the batch', async ({
  page,
}, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('heading', { responsiveStyles: { mobile: { 'border-radius': '14px' } } })
  })
  const panel = page.locator('.sigil-sdk-settings')
  await panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  const declarations = panel.locator('.sigil-device-declarations')
  const summary = declarations.locator('summary')
  await summary.press('Enter')
  const compare = declarations.getByRole('button', { name: 'Compare devices', exact: true })
  await compare.press('Enter')
  const dialog = page.locator('dialog.sigil-declaration-comparison')
  const start = dialog.getByRole('button', { name: 'Remove overrides', exact: true })
  await dialog.getByRole('searchbox', { name: 'Search properties or values' }).fill('font-size')
  await start.press('Enter')
  const search = dialog.getByRole('searchbox', { name: 'Search overrides' })
  const review = dialog.getByRole('button', { name: 'Review overrides to remove' })
  const remove = dialog.getByRole('button', { name: 'Remove selected', exact: true })
  const tabletSize = dialog.getByRole('checkbox', { name: /font-size.*Tablet/ })
  const mobileRadius = dialog.getByRole('checkbox', { name: /border-radius.*Mobile/ })
  const heading = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 })
  const openPreview = dialog.getByRole('button', { name: 'Preview layout', exact: true })
  const viewport = dialog.getByRole('combobox', { name: 'Preview device', exact: true })
  const preview = dialog.locator('iframe[title="Style preview"]')
  const style = (property: string) => expect.poll(() => readHeadingStyle(preview, property))
  await expect(search).toHaveValue('font-size')
  await expect(review).toBeDisabled()
  await tabletSize.press('Space')
  await search.fill('border-radius')
  await mobileRadius.press('Space')
  await expect(dialog.getByRole('status')).toHaveText('2 selected')
  await review.press('Enter')
  await expect(dialog).toHaveAccessibleName('Review overrides to remove')
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Tablet' })).toContainText('24px')
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Mobile' })).toContainText('14px')
  await expect(heading).toHaveCSS('border-radius', '14px')
  await openPreview.press('Enter')
  await expect(viewport).toHaveValue('mobile')
  await style('border-radius').toBe('0px')
  await style('font-size').toBe('16px')
  await viewport.selectOption('tablet')
  await style('font-size').toBe('32px')
  await dialog.getByRole('button', { name: 'Preview width (768 px)', exact: true }).press('Enter')
  const widthDialog = page.getByRole('dialog', { name: 'Preview width', exact: true })
  await widthDialog.getByRole('spinbutton', { name: 'Width (px)', exact: true }).fill('600')
  await widthDialog.getByRole('button', { name: 'Apply', exact: true }).press('Enter')
  await expect(preview).toHaveCSS('width', '600px')
  await dialog.getByRole('button', { name: 'Before removal', exact: true }).press('Enter')
  await style('font-size').toBe('24px')
  await expect(heading).toHaveCSS('border-radius', '14px')

  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('heading', { responsiveStyles: { tablet: { 'font-size': '26px' } } })
  })
  await expect(dialog.getByRole('alert')).toHaveText(
    'Overrides changed. Review the updated selection.',
  )
  await expect(preview).toHaveCount(0)
  await expect(dialog.getByRole('status')).toHaveText('1 selected')
  await expect(mobileRadius).toBeChecked()
  await search.fill('font-size')
  await expect(tabletSize).toHaveAccessibleName(/26px/)
  await expect(tabletSize).not.toBeChecked()
  await tabletSize.press('Space')
  await review.press('Enter')
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Tablet' })).toContainText('26px')
  await capture(page, info, 'sdk-review-device-override-removal')
  await openPreview.press('Enter')
  await viewport.selectOption('tablet')
  await expect(preview).toHaveCSS('width', '600px')
  await style('font-size').toBe('32px')
  await dialog.getByRole('button', { name: 'Before removal', exact: true }).press('Enter')
  await style('font-size').toBe('26px')
  await viewport.selectOption('mobile')
  await style('border-radius').toBe('14px')
  await dialog.getByRole('button', { name: 'After removal', exact: true }).press('Enter')
  await style('border-radius').toBe('0px')
  await capture(page, info, 'sdk-preview-device-override-removal')
  await page.keyboard.press('Escape')
  await expect(openPreview).toBeFocused()
  await expect(dialog.getByRole('listitem')).toHaveCount(2)
  await expect(heading).toHaveCSS('border-radius', '14px')
  await remove.hover()
  await expect(remove).toHaveCSS('background-color', 'rgb(153, 27, 27)')
  await remove.press('Enter')
  await expect(dialog).toHaveAccessibleName('Compare device declarations')
  await expect(dialog.getByRole('status')).toHaveText(
    'Removed 2 overrides. Undo restores them in one step.',
  )
  await expect(dialog.getByRole('searchbox', { name: 'Search properties or values' })).toHaveValue(
    'font-size',
  )
  await expect(heading).toHaveCSS('border-radius', '0px')
  await expect(heading).toHaveCSS('font-size', '16px')
  await dialog.getByRole('button', { name: 'Close', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Tablet', exact: true }).press('Enter')
  await expect(heading).toHaveCSS('font-size', '32px')
  await summary.press('Control+z')
  await expect(heading).toHaveCSS('font-size', '26px')
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  await expect(heading).toHaveCSS('border-radius', '14px')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { locked: true })
  })
  await compare.press('Enter')
  await expect(start).toBeDisabled()
  expect(errors).toEqual([])
})
