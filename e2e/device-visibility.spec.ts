import { pathToFileURL } from 'node:url'
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { HistoryEngine } from '@cluion/sigil-core'
import { layerSearchActions, prepareDemo } from './demo-fixture'

const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const hero = (page: Page) => canvas(page).locator('[data-sigil-id="activity-hero"]')
const heroLayer = (page: Page) =>
  page.getByRole('tree').getByRole('treeitem', { name: '主視覺', exact: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const styleTab = (page: Page) =>
  page.locator('.sigil-inspector').getByRole('tab', { name: '樣式', exact: true })
const visibility = (page: Page) => page.getByRole('group', { name: '裝置顯示', exact: true })
const deviceBox = (group: Locator, name: string) =>
  group.getByRole('checkbox', { name, exact: true })

test('Studio 從比較欄直達所選元件的手機顯示設定並回到原預覽', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await prepareDemo(page)
  await page.goto('/activity/')
  await heroLayer(page).press('Enter')
  await styleTab(page).press('Enter')
  const mobile = deviceBox(visibility(page), '手機')
  await mobile.press('Space')
  await expect(mobile).not.toBeChecked()
  await button(page, '預覽').press('Enter')
  await button(page, '比較裝置').press('Enter')
  const comparison = page.getByRole('dialog', { name: '比較裝置', exact: true })
  await comparison.getByRole('button', { name: '定位選取元件', exact: true }).press('Enter')
  const edit = comparison.getByRole('button', { name: '編輯「主視覺」的手機顯示' })
  await edit.press('Enter')
  await expect(comparison).toBeHidden()
  await expect(mobile).toBeFocused()
  await expect(hero(page)).toHaveAttribute('data-sigil-selected', '1')
  await mobile.press('Space')
  await expect(mobile).toBeChecked()
  await button(page, '返回裝置比較').press('Enter')
  const mobilePage = comparison.frameLocator('iframe[title*="手機"]')
  await expect(mobilePage.locator('[data-sigil-id="activity-hero"]')).toBeVisible()
  await expect(edit).toBeHidden()
})

async function screenshot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('device-visibility-' + name, {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
}

test('Studio 可從畫布元件操作調整裝置顯示，取消後回到原操作', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await prepareDemo(page)
  await page.goto('/activity/')
  await heroLayer(page).press('Enter')
  const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
  const action = toolbar.getByRole('button', { name: '裝置顯示', exact: true })
  await expect(toolbar).toBeVisible()
  if (!(await action.isVisible()))
    await toolbar.getByRole('button', { name: '更多元件操作' }).press('Enter')
  await action.press('Enter')
  const dialog = page.getByRole('dialog', { name: '裝置顯示', exact: true })
  const desktop = dialog.getByRole('combobox', { name: '桌面', exact: true })
  const tablet = dialog.getByRole('combobox', { name: '平板', exact: true })
  const mobile = dialog.getByRole('combobox', { name: '手機', exact: true })
  const preset = dialog.getByRole('combobox', { name: '顯示預設', exact: true })
  const preview = dialog.getByRole('button', { name: '預覽版面', exact: true })
  await expect(desktop).toBeFocused()
  await expect(desktop).toHaveAccessibleDescription('會顯示 · 目前畫布')
  await expect(dialog.getByText('主視覺', { exact: true })).toBeVisible()
  await expect(preview).toBeDisabled()
  await preset.selectOption({ label: '僅限手機' })
  await expect(desktop).toHaveValue('hide')
  await expect(tablet).toHaveValue('hide')
  await expect(mobile).toHaveValue('show')
  await preview.press('Enter')
  await expect(dialog.getByRole('combobox', { name: '裝置', exact: true })).toHaveValue('mobile')
  await page.keyboard.press('Escape')
  await expect(preset).toHaveValue('mobile')
  await preset.selectOption({ label: '所有裝置' })
  await expect(preview).toBeDisabled()
  await mobile.selectOption('hide')
  await expect(preset).toHaveValue('custom')
  await expect(dialog.getByRole('button', { name: '套用', exact: true })).toBeEnabled()
  await preview.press('Enter')
  await expect(dialog.getByRole('combobox', { name: '裝置', exact: true })).toHaveValue('mobile')
  await expect(dialog.getByRole('button', { name: '套用前', exact: true })).toBeFocused()
  await dialog.getByRole('button', { name: '同時對照', exact: true }).press('Enter')
  await expect(dialog.locator('iframe[title="套用前"]')).toBeVisible()
  await expect(dialog.locator('iframe[title="套用後"]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(preview).toBeFocused()
  await expect(mobile).toHaveValue('hide')
  await dialog.getByRole('button', { name: '取消', exact: true }).press('Enter')
  await expect(action).toBeFocused()
  await action.press('Enter')
  await expect(mobile).toHaveValue('show')
  await mobile.selectOption('hide')
  await dialog.getByRole('button', { name: '套用', exact: true }).press('Enter')
  await expect(dialog).toBeHidden()
  await expect(heroLayer(page)).toHaveAccessibleDescription('隱藏於手機')
  await expect(hero(page)).toBeVisible()
})

test.describe('320 px 畫布裝置顯示', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })

  test('按裝置定位不同的上層隱藏來源，有草稿時保留變更', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.locator('button[data-device="mobile"]').tap()
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
      engine.insert(engine.getTree().id, {
        id: 'registration-section',
        type: 'section',
        name: 'Registration section',
        hiddenOn: ['desktop'],
        children: [
          {
            id: 'registration-card',
            type: 'section',
            name: 'Morning registration card',
            responsiveStyles: { tablet: { visibility: 'hidden' } },
            children: [
              {
                id: 'register-now',
                type: 'button',
                content: 'Register now',
                responsiveStyles: {
                  mobile: { visibility: 'visible' },
                },
              },
            ],
          },
        ],
      })
      engine.select('register-now')
    })
    const read = () =>
      page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        return { selection: engine.getSelection(), step: engine.getHistory().currentId }
      })
    const before = await read()
    const commands = async (name: string) => {
      await button(page, 'Search commands').tap()
      await page.getByRole('combobox', { name: 'Search commands' }).fill(name)
      await page.getByRole('option', { name, exact: true }).tap()
    }
    const dialog = page.getByRole('dialog', { name: 'Device visibility', exact: true })
    const desktopSource = dialog.getByRole('button', {
      name: 'Locate the Desktop visibility source',
    })
    const tabletSource = dialog.getByRole('button', { name: 'Locate the Tablet visibility source' })
    const mobile = dialog.getByRole('combobox', { name: 'Mobile', exact: true })
    await commands('Device visibility')
    await expect(desktopSource).toHaveAccessibleDescription('Hidden by “Registration section”.')
    await expect(tabletSource).toHaveAccessibleDescription('Hidden by “Morning registration card”.')
    await expect(mobile).toHaveAccessibleDescription('Visible · Current canvas')
    await expect(
      dialog.getByRole('button', { name: 'Locate the Mobile visibility source' }),
    ).toHaveCount(0)
    await screenshot(page, info, 'source-from-dialog-320')
    await mobile.selectOption('hide')
    await expect(tabletSource).toBeDisabled()
    await expect(dialog.getByRole('status')).toContainText('Apply or revert your changes')
    expect(await read()).toEqual(before)
    await mobile.selectOption('show')
    await expect(tabletSource).toBeEnabled()
    await tabletSource.tap()
    await expect(dialog).toBeHidden()
    const row = page.getByRole('treeitem', { name: 'Morning registration card', exact: true })
    await expect(row).toBeFocused()
    expect(await read()).toEqual({ selection: 'registration-card', step: before.step })
    await commands('Previous selection')
    expect(await read()).toEqual(before)
    await commands('Device visibility')
    await desktopSource.tap()
    await expect(
      page.getByRole('treeitem', { name: 'Registration section', exact: true }),
    ).toBeFocused()
    expect(await read()).toEqual({ selection: 'registration-section', step: before.step })
    expect(errors).toEqual([])
  })

  test('按裝置一次套用，可從指令恢復隱藏的元件並逐次復原', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.locator('button[data-device="mobile"]').tap()
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
      engine.insert(engine.getTree().id, {
        id: 'visibility-parent',
        type: 'section',
        name: 'Registration section',
        hiddenOn: ['desktop'],
        children: [
          { id: 'book-now', type: 'button', content: 'Book now', hiddenOn: ['tablet'] },
          { id: 'booking-hours', type: 'text', tagName: 'p', content: 'Doors open at 9' },
        ],
      })
      engine.select('book-now')
    })
    const card = canvas(page).locator('[data-sigil-id="book-now"]')
    const toolbar = page.getByRole('toolbar', { name: 'Component actions', exact: true })
    await expect(card).toBeVisible()
    await toolbar.getByRole('button', { name: 'More component actions' }).tap()
    const search = toolbar.getByRole('searchbox', { name: 'Search component actions' })
    await search.fill('Device visibility')
    await toolbar.getByRole('button', { name: 'Device visibility', exact: true }).tap()
    const dialog = page.getByRole('dialog', { name: 'Device visibility', exact: true })
    const device = (name: string) => dialog.getByRole('combobox', { name, exact: true })
    const desktop = device('Desktop')
    const tablet = device('Tablet')
    const mobile = device('Mobile')
    const overall = device('Overall visibility')
    const apply = dialog.getByRole('button', { name: 'Apply', exact: true })
    await expect(mobile).toBeFocused()
    await expect(mobile).toHaveAccessibleDescription('Visible · Current canvas')
    await expect(desktop).toHaveAccessibleDescription('Hidden by “Registration section”.')
    await expect(tablet).toHaveValue('hide')
    await expect(apply).toBeDisabled()
    const hostDevice = (device: string) =>
      page.locator(`button[data-device="${device}"]`).evaluate((control: HTMLButtonElement) => {
        control.click()
      })
    await hostDevice('tablet')
    await expect(tablet).toHaveAccessibleDescription('Hidden · Current canvas')
    await expect(mobile).toBeFocused()
    await hostDevice('mobile')
    await expect(mobile).toHaveAccessibleDescription('Visible · Current canvas')
    const applyBounds = (await apply.boundingBox())!
    expect(applyBounds.height).toBeGreaterThanOrEqual(44)
    expect(applyBounds.y + applyBounds.height).toBeLessThanOrEqual(568)
    await screenshot(page, info, 'single-device-320')
    const read = () =>
      page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        const parent = engine.getTree().children?.find((node) => node.id === 'visibility-parent')
        const node = parent?.children?.[0]
        return {
          active: engine.getSelection(),
          hidden: !!node?.hidden,
          hiddenOn: node?.hiddenOn ?? [],
          history: engine.getHistory().entries.length,
          currentId: engine.getHistory().currentId,
        }
      })
    const before = await read()
    await tablet.selectOption('show')
    const preview = dialog.getByRole('button', { name: 'Preview layout', exact: true })
    const previewDevice = device('Device')
    const compareBoth = dialog.getByRole('button', { name: 'Compare both', exact: true })
    const back = dialog.getByRole('button', { name: 'Back to settings', exact: true })
    const layout = (view: string) =>
      dialog.locator(`iframe[title="${view}"]`).evaluate((iframe: HTMLIFrameElement) => {
        const doc = iframe.contentDocument!
        const hours = doc.querySelector('[data-sigil-id="booking-hours"]')!.getBoundingClientRect()
        return {
          button: !!doc.querySelector('[data-sigil-id="book-now"]')?.getClientRects().length,
          hours: hours.top + iframe.contentWindow!.scrollY,
          hoursInView: hours.bottom > 0 && hours.top < iframe.clientHeight,
        }
      })
    await preview.tap()
    await expect(previewDevice).toHaveValue('tablet')
    await compareBoth.tap()
    await expect.poll(() => layout('Before')).toMatchObject({ button: false })
    await expect.poll(() => layout('After')).toMatchObject({ button: true })
    await back.tap()
    await expect(preview).toBeFocused()
    await expect(tablet).toHaveValue('show')
    await mobile.selectOption('hide')
    await preview.tap()
    await expect(compareBoth).toHaveAttribute('aria-pressed', 'true')
    await previewDevice.selectOption('desktop')
    await expect(
      dialog.getByText('This component is not visible at this size.', { exact: true }),
    ).toBeVisible()
    await expect.poll(() => layout('Before')).toMatchObject({ button: false })
    await expect.poll(() => layout('After')).toMatchObject({ button: false })
    await previewDevice.selectOption('mobile')
    await expect.poll(() => layout('Before')).toMatchObject({ button: true, hoursInView: true })
    await expect.poll(() => layout('After')).toMatchObject({ button: false, hoursInView: true })
    expect((await layout('After')).hours).toBeLessThan((await layout('Before')).hours)
    for (const pane of await dialog.locator('.sigil-style-preview-pane').all())
      await expect(pane).toBeInViewport({ ratio: 0.9 })
    await expect(apply).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('single-visibility-layout-320.png') })
    expect(await read()).toEqual(before)
    await expect(card).not.toHaveAttribute('data-sigil-hidden', '1')
    await apply.tap()
    await expect(card).toHaveAttribute('data-sigil-hidden', '1')
    expect(await read()).toMatchObject({
      active: 'book-now',
      hidden: false,
      hiddenOn: ['mobile'],
      history: before.history + 1,
    })
    await button(page, 'Preview').tap()
    await expect(card).toBeHidden()
    await button(page, 'Back to editing').tap()
    await expect(card).toHaveAttribute('data-sigil-selected', '1')
    async function openFromCommands() {
      await button(page, 'Search commands').tap()
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Device visibility')
      await page.getByRole('option', { name: 'Device visibility', exact: true }).tap()
      await expect(dialog).toBeVisible()
    }
    await openFromCommands()
    await overall.selectOption('hide')
    await expect(mobile).toBeDisabled()
    await apply.tap()
    expect(await read()).toMatchObject({ hidden: true, hiddenOn: ['mobile'] })
    await openFromCommands()
    await expect(overall).toBeFocused()
    const preset = device('Visibility preset')
    await expect(preset).toHaveValue('custom')
    await preset.selectOption({ label: 'All devices' })
    await expect(overall).toHaveValue('show')
    await expect(mobile).toHaveValue('show')
    await apply.tap()
    await expect(card).not.toHaveAttribute('data-sigil-hidden', '1')
    const undo = () =>
      page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
    await undo()
    await expect(card).toHaveAttribute('data-sigil-hidden', '1')
    expect(await read()).toMatchObject({ hidden: true, hiddenOn: ['mobile'] })
    await undo()
    await undo()
    expect(await read()).toMatchObject({
      active: before.active,
      hidden: before.hidden,
      hiddenOn: before.hiddenOn,
      currentId: before.currentId,
    })
    await expect(card).not.toHaveAttribute('data-sigil-hidden', '1')
    const sandboxDenial =
      "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
    expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
  })
})

async function downloadHtml(page: Page, info: TestInfo) {
  await button(page, '匯出').press('Enter')
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html' }).press('Enter')
  const file = info.outputPath('workshop.html')
  await (await downloading).saveAs(file)
  return pathToFileURL(file).href
}

async function measureDeviceOptions(group: Locator) {
  const sizes = await group.locator('label').evaluateAll((labels) =>
    labels.map((label) => {
      const rect = label.getBoundingClientRect()
      const text = [...label.childNodes].find((node) => node.nodeType === Node.TEXT_NODE)!
      const range = label.ownerDocument.createRange()
      range.selectNodeContents(text)
      return {
        device: text.textContent!,
        width: rect.width,
        height: rect.height,
        lines: range.getClientRects().length,
        overflow: label.scrollWidth - label.clientWidth,
      }
    }),
  )
  expect(sizes).toHaveLength(3)
  const widths = sizes.map((item) => item.width)
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1)
  for (const size of sizes) {
    expect(size.width).toBeGreaterThanOrEqual(44)
    expect(size.height).toBeGreaterThanOrEqual(44)
    expect(size.lines).toBe(1)
    expect(size.overflow).toBe(0)
  }
  expect(await group.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  return sizes
}

async function addHostStyles(head: Locator, css: string) {
  await head.evaluate((el, text) => {
    const sheet = el.ownerDocument.createElement('style')
    sheet.textContent = text
    el.appendChild(sheet)
  }, css)
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 多選顯示' : '桌面鍵盤多選顯示', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 760 }, hasTouch: touch })

    test('從搜尋調整跨容器可見性，預覽會反映上層與樣式的影響', async ({ page }, info) => {
      if (touch) await page.setViewportSize({ width: 320, height: 568 })
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const baseline = await page.evaluate(() => {
        const editor = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        const { engine } = editor
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'morning',
              type: 'section',
              name: 'Promo morning room',
              hiddenOn: ['mobile'],
              children: [
                {
                  id: 'morning-link',
                  type: 'button',
                  name: 'Promo morning booking',
                  hiddenOn: ['tablet', 'mobile'],
                  content: 'Book a place',
                },
              ],
            },
            {
              id: 'evening',
              type: 'section',
              name: 'Evening room',
              hidden: true,
              children: [
                {
                  id: 'evening-link',
                  type: 'button',
                  name: 'Promo evening booking',
                  hiddenOn: ['mobile'],
                  content: 'Book a place',
                },
              ],
            },
            {
              id: 'guest',
              type: 'section',
              name: 'Guest room',
              children: [
                {
                  id: 'guest-link',
                  type: 'button',
                  name: 'Promo guest booking',
                  content: 'Book a place',
                },
                {
                  id: 'style-muted',
                  type: 'text',
                  name: 'Promo private note',
                  hiddenOn: ['mobile'],
                  style: { display: 'none' },
                },
              ],
            },
            {
              id: 'archive',
              type: 'section',
              name: 'Archive room',
              locked: true,
              children: [
                { id: 'locked', type: 'text', name: 'Promo archive note', hiddenOn: ['mobile'] },
              ],
            },
          ],
        })
        return editor.toJSON()
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const read = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
      const panel = page.locator('.sigil-layer-search')
      const query = panel.getByRole('searchbox', { name: 'Search layers' })
      const actions = layerSearchActions(page, panel, use)
      await query.fill('Promo')
      await expect(panel.locator('[data-layer-result]')).toHaveCount(6)
      await actions.choose('Set visibility for matches (5)')
      const dialog = page.getByRole('dialog', { name: 'Visibility of matching layers' })
      const overall = dialog.getByRole('combobox', { name: 'Overall visibility' })
      const mobile = dialog.getByRole('combobox', { name: 'Mobile', exact: true })
      const apply = dialog.getByRole('button', { name: 'Apply', exact: true })
      await expect(dialog.getByText(/Skipped locked layers: 1/)).toBeVisible()
      await expect(overall).toBeFocused()
      await expect(mobile).toHaveAccessibleDescription('1 shown · 4 hidden')
      await use(dialog.getByText('View layers (5)', { exact: true }))
      const targets = dialog.getByRole('list').getByRole('listitem')
      await expect(targets).toHaveCount(5)
      await expect(targets.filter({ hasText: 'Promo evening booking' })).toContainText(
        'Evening room',
      )
      await use(dialog.getByText('View layers (5)', { exact: true }))
      await mobile.selectOption('show')
      await expect(mobile).toHaveAccessibleDescription(
        '3 shown · 2 hidden 2 still hidden by a parent or style.',
      )
      await expect(
        dialog.getByRole('combobox', { name: 'Desktop', exact: true }),
      ).toHaveAccessibleDescription('3 shown · 2 hidden')
      await expect(dialog.getByRole('status')).toHaveText('4 layers will change')
      expect(await read()).toEqual(baseline)
      if (touch) {
        await mobile.scrollIntoViewIfNeeded()
        await expect(dialog.getByRole('heading')).toBeInViewport({ ratio: 1 })
        await expect(apply).toBeInViewport({ ratio: 1 })
        await expect(dialog.getByRole('status')).toBeInViewport({ ratio: 1 })
        if (info.project.name === 'chromium')
          await page.screenshot({ path: info.outputPath('visibility-matches-320.png') })
      }
      const checkLayout = dialog.getByRole('button', { name: 'Preview layout', exact: true })
      const editingWidth = () =>
        page
          .locator('.sigil-canvas-iframe')
          .evaluate((iframe: HTMLIFrameElement) => iframe.contentWindow!.innerWidth)
      const sourceWidth = await editingWidth()
      await use(checkLayout)
      const device = dialog.getByRole('combobox', { name: 'Device', exact: true })
      const width = dialog.getByRole('button', { name: /^Preview width \(/ })
      const widthSettings = page.getByRole('dialog', { name: 'Preview width', exact: true })
      const widthField = widthSettings.getByRole('spinbutton', { name: 'Width (px)', exact: true })
      await expect(device).toHaveValue('mobile')
      await expect(dialog.getByRole('button', { name: 'Before', exact: true })).toBeFocused()
      await use(dialog.getByRole('button', { name: 'Compare both', exact: true }))
      function layout(title: string) {
        return dialog.locator(`iframe[title="${title}"]`).evaluate((iframe: HTMLIFrameElement) => {
          const doc = iframe.contentDocument!
          function shown(id: string) {
            return !!doc.querySelector(`[data-sigil-id="${id}"]`)?.getClientRects().length
          }
          return {
            width: iframe.contentWindow!.innerWidth,
            morning: shown('morning-link'),
            evening: shown('evening-link'),
            muted: shown('style-muted'),
            guest: doc.querySelector('[data-sigil-id="guest-link"]')!.getBoundingClientRect().top,
          }
        })
      }
      await expect
        .poll(() => layout('Before'))
        .toMatchObject({
          width: 375,
          morning: false,
          evening: false,
          muted: false,
        })
      await expect
        .poll(() => layout('After'))
        .toMatchObject({
          width: 375,
          morning: true,
          evening: false,
          muted: false,
        })
      expect((await layout('After')).guest).toBeGreaterThan((await layout('Before')).guest)
      expect(await read()).toEqual(baseline)
      await use(width)
      await expect(widthField).toBeFocused()
      await use(
        widthSettings.getByRole('button', {
          name: `Use canvas width ${sourceWidth} px`,
          exact: true,
        }),
      )
      await expect(widthSettings).toBeHidden()
      await expect(width).toBeFocused()
      await expect.poll(() => layout('Before')).toMatchObject({ width: sourceWidth })
      await expect.poll(() => layout('After')).toMatchObject({ width: sourceWidth })

      await use(width)
      await widthField.fill('700')
      await expect(widthSettings.getByRole('region', { name: 'Recently used widths' })).toBeHidden()
      if (touch) {
        const cancel = widthSettings.getByRole('button', { name: 'Cancel', exact: true })
        await expect(cancel).toBeInViewport({ ratio: 1 })
        if (info.project.name === 'chromium')
          await page.screenshot({ path: info.outputPath('set-visibility-width-320.png') })
        await use(cancel)
      } else {
        await widthField.press('Escape')
      }
      await expect(widthSettings).toBeHidden()
      await expect(width).toBeFocused()
      await expect(width).toHaveAccessibleName(`Preview width (${sourceWidth} px)`)
      await use(width)
      await widthField.fill('428')
      await use(widthSettings.getByRole('button', { name: 'Apply', exact: true }))
      await expect(device).toHaveValue('mobile')
      await expect(width).toHaveAccessibleName('Preview width (428 px)')
      await expect.poll(() => layout('Before')).toMatchObject({ width: 428, morning: false })
      await expect.poll(() => layout('After')).toMatchObject({ width: 428, morning: true })

      if (touch) {
        const panes = dialog.locator('.sigil-style-preview-pane')
        for (const pane of await panes.all()) await expect(pane).toBeInViewport({ ratio: 0.9 })
        await expect(apply).toBeInViewport({ ratio: 1 })
        if (info.project.name === 'chromium')
          await page.screenshot({ path: info.outputPath('visibility-layout-320.png') })
      }
      for (const [edge, name, active, morning] of [
        [480, 'Mobile', 'mobile', true],
        [481, 'Tablet', 'tablet', false],
      ] as const) {
        await use(width)
        await expect(
          widthSettings
            .getByRole('region', { name: 'Recently used widths' })
            .getByRole('button', { name: '428 px · Mobile', exact: true }),
        ).toBeVisible()
        await use(widthSettings.getByRole('button', { name: `${edge} px · ${name}`, exact: true }))
        await expect(device).toHaveValue(active)
        await expect.poll(() => layout('Before')).toMatchObject({ width: edge, morning: false })
        await expect.poll(() => layout('After')).toMatchObject({ width: edge, morning })
      }
      expect(await editingWidth()).toBe(sourceWidth)
      expect(await read()).toEqual(baseline)
      await use(dialog.getByRole('button', { name: 'Back to settings', exact: true }))
      await expect(checkLayout).toBeFocused()
      await expect(mobile).toHaveValue('show')
      await use(checkLayout)
      await expect(device).toHaveValue('tablet')
      await expect(width).toHaveAccessibleName('Preview width (481 px)')
      await expect.poll(() => layout('After')).toMatchObject({ width: 481, morning: false })
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(query).toHaveValue('Promo')
      await expect(actions.trigger).toBeFocused()
      await expect(panel.getByRole('status')).toContainText('Updated visibility for 4 layers')
      const [morning, evening, guest, archive] = (await read()).root.children!
      expect(morning?.hiddenOn).toBeUndefined()
      expect(morning?.children?.[0]?.hiddenOn).toEqual(['tablet'])
      expect(evening?.hidden).toBe(true)
      expect(evening?.children?.[0]?.hiddenOn).toBeUndefined()
      expect(guest?.children?.[1]?.style?.display).toBe('none')
      expect(archive?.children?.[0]?.hiddenOn).toEqual(['mobile'])
      await use(button(page, 'Mobile'))
      await use(button(page, 'Preview'))
      for (const id of ['morning', 'morning-link', 'guest-link'])
        await expect(canvas(page).locator(`[data-sigil-id="${id}"]`)).toBeVisible()
      for (const id of ['evening-link', 'style-muted'])
        await expect(canvas(page).locator(`[data-sigil-id="${id}"]`)).toBeHidden()
      await use(button(page, 'Back to editing'))
      await page.evaluate(() => {
        ;(window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo()
      })
      expect(await read()).toEqual(baseline)
      await actions.choose('Set visibility for matches (5)')
      const preset = dialog.getByRole('combobox', { name: 'Visibility preset', exact: true })
      await preset.selectOption({ label: 'Mobile only' })
      await expect(overall).toHaveValue('show')
      await expect(dialog.getByRole('status')).toHaveText('5 layers will change')
      await expect(mobile).toHaveAccessibleDescription(
        '3 shown · 2 hidden 2 still hidden by a parent or style.',
      )
      if (touch) {
        await preset.focus()
        await expect(preset).toBeInViewport({ ratio: 1 })
        await expect(apply).toBeInViewport({ ratio: 1 })
        if (info.project.name === 'chromium')
          await page.screenshot({ path: info.outputPath('visibility-preset-320.png') })
      }
      await use(apply)
      await expect(dialog).toBeHidden()
      const [presetMorning, presetEvening, presetGuest, presetArchive] = (await read()).root
        .children!
      for (const node of [
        presetMorning,
        presetMorning?.children?.[0],
        presetEvening?.children?.[0],
        ...(presetGuest?.children ?? []),
      ])
        expect(node?.hiddenOn).toEqual(['desktop', 'tablet'])
      expect(presetEvening?.hidden).toBe(true)
      expect(presetArchive?.children?.[0]?.hiddenOn).toEqual(['mobile'])
      await page.evaluate(() => {
        ;(window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo()
      })
      expect(await read()).toEqual(baseline)
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('暫時隱藏所選圖層，恢復時保留桌面、平板與手機設定', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const ids = ['reserve-0', 'reserve-1'] as const
      await page.evaluate(([morning, evening]) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.update(morning, { hiddenOn: ['tablet'] })
        engine.update(evening, { hiddenOn: ['mobile'] })
      }, ids)
      const state = () =>
        page.evaluate((selectedIds) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          const nodes = engine
            .getTree()
            .children!.filter((node) => selectedIds.some((id) => id === node.id))
          return {
            visibility: nodes.map((node) => ({
              hidden: !!node.hidden,
              devices: node.hiddenOn,
            })),
            entries: engine.getHistory().entries.length,
          }
        }, ids)
      const original = await state()
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const settings = page.locator('.sigil-sdk-settings')
      const actions = settings.getByRole('button', { name: 'More layer actions', exact: true })
      const dialog = page.getByRole('dialog', { name: 'Device visibility', exact: true })
      const overall = dialog.getByRole('combobox', { name: 'Overall visibility' })
      const apply = dialog.getByRole('button', { name: 'Apply', exact: true })
      const layer = (id: string) => settings.locator(`.sigil-layer-row[data-layer-id="${id}"]`)
      async function open() {
        await use(actions)
        await use(page.getByRole('menuitem', { name: 'Device visibility', exact: true }))
        await expect(overall).toBeFocused()
      }
      await use(settings.getByRole('button', { name: 'Select multiple layers', exact: true }))
      for (const id of ids) {
        if (touch) await layer(id).tap()
        else await layer(id).press('Space')
      }
      await open()
      await overall.selectOption('hide')
      await expect(dialog.getByRole('status')).toHaveText('2 layers will change')
      await expect(
        dialog.getByRole('combobox', { name: 'Mobile', exact: true }),
      ).toHaveAccessibleDescription('0 shown · 2 hidden')
      if (touch) {
        for (const field of [
          overall,
          dialog.getByRole('combobox', { name: 'Mobile', exact: true }),
        ]) {
          const size = (await field.boundingBox())!
          expect(size.width).toBeGreaterThanOrEqual(200)
          expect(Number(size.height.toFixed(2))).toBeGreaterThanOrEqual(44)
        }
        await expect(apply).toBeInViewport({ ratio: 1 })
      }
      await screenshot(page, info, touch ? 'batch-overall-320' : 'batch-overall-desktop')
      await use(apply)
      await expect(dialog).toBeHidden()
      await expect(actions).toBeFocused()
      const hidden = await state()
      expect(hidden.visibility).toEqual(
        original.visibility.map((item) => ({ ...item, hidden: true })),
      )
      expect(hidden.entries).toBe(original.entries + 1)
      await expect(
        settings.getByRole('status').filter({ hasText: 'Updated visibility for 2 layers' }),
      ).toBeVisible()

      await open()
      await overall.selectOption('show')
      await expect(
        dialog.getByRole('combobox', { name: 'Desktop', exact: true }),
      ).toHaveAccessibleDescription('2 shown · 0 hidden')
      await expect(
        dialog.getByRole('combobox', { name: 'Tablet', exact: true }),
      ).toHaveAccessibleDescription('1 shown · 1 hidden')
      await expect(
        dialog.getByRole('combobox', { name: 'Mobile', exact: true }),
      ).toHaveAccessibleDescription('1 shown · 1 hidden')
      await use(apply)
      await expect(dialog).toBeHidden()
      expect((await state()).visibility).toEqual(original.visibility)
      expect((await state()).entries).toBe(original.entries + 2)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.undo()
      })
      expect((await state()).visibility).toEqual(hidden.visibility)
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.redo()
      })
      expect((await state()).visibility).toEqual(original.visibility)

      const restored = await state()
      await open()
      const preset = dialog.getByRole('combobox', { name: 'Visibility preset', exact: true })
      await preset.selectOption({ label: 'Tablet only' })
      for (const [name, value] of [
        ['Desktop', 'hide'],
        ['Tablet', 'show'],
        ['Mobile', 'hide'],
      ] as const)
        await expect(dialog.getByRole('combobox', { name, exact: true })).toHaveValue(value)
      await use(dialog.getByRole('button', { name: 'Preview layout', exact: true }))
      await expect(dialog.getByRole('combobox', { name: 'Device', exact: true })).toHaveValue(
        'tablet',
      )
      expect(await state()).toEqual(restored)
      await use(apply)
      await expect(dialog).toBeHidden()
      expect(await state()).toEqual({
        visibility: ids.map(() => ({ hidden: false, devices: ['desktop', 'mobile'] })),
        entries: restored.entries + 1,
      })
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.undo()
      })
      expect((await state()).visibility).toEqual(original.visibility)
      if (!touch) {
        await open()
        await preset.selectOption({ label: 'Desktop only' })
        await page.evaluate(() => {
          const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
          engine.update('heading', { name: 'Edited while reviewing visibility' })
        })
        await expect(apply).toBeDisabled()
        await expect(preset).toBeDisabled()
        await expect(dialog.getByRole('status')).toContainText('The page or selection changed')
        await use(dialog.getByRole('button', { name: 'Cancel', exact: true }))
        expect((await state()).visibility).toEqual(original.visibility)
      }
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })
  })
}

test('只在平板隱藏主視覺，鍵盤復原、重做、重開及離線輸出保留原有網格', async ({
  page,
  browser,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const card = hero(page)
  const layer = heroLayer(page)
  const group = visibility(page)
  const tablet = deviceBox(group, '平板')
  await layer.press('Enter')
  await styleTab(page).press('Enter')
  await expect(tablet).toBeChecked()
  await button(page, '平板').press('Enter')
  await tablet.press('Space')
  await expect(tablet).not.toBeChecked()
  await expect(tablet).toBeFocused()
  await expect(deviceBox(group, '桌面')).toBeChecked()
  await expect(deviceBox(group, '手機')).toBeChecked()
  await expect(card).toBeVisible()
  await expect(card).toHaveCSS('display', 'grid')
  await expect
    .poll(() => card.evaluate((el) => Number(getComputedStyle(el).opacity)))
    .toBeLessThan(1)
  await expect(layer).toContainText('平板')
  await expect(layer).toHaveAccessibleDescription(/隱藏於平板/)
  await screenshot(page, info, 'desktop')
  await button(page, '復原').press('Enter')
  await expect(tablet).toBeChecked()
  await expect(card).toHaveCSS('opacity', '1')
  await button(page, '重做').press('Enter')
  await expect(tablet).not.toBeChecked()
  const search = page.getByRole('searchbox', { name: '搜尋圖層' })
  await search.fill('活動標題')
  await search.press('Enter')
  await expect(deviceBox(group, '平板')).toBeChecked()
  await expect(group.getByRole('status')).toContainText(/上層.*平板/)
  await button(page, '預覽').press('Enter')
  await expect(card).toBeHidden()
  for (const device of ['手機', '桌面']) {
    await button(page, device).press('Enter')
    await expect(card).toHaveCSS('display', 'grid')
    await expect(card.getByRole('link', { name: '查看活動資訊' })).toBeVisible()
  }
  await button(page, '編輯').press('Enter')
  await button(page, '存檔').press('Enter')
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await page.reload()
  await layer.press('Enter')
  await styleTab(page).press('Enter')
  await expect(tablet).not.toBeChecked()
  await expect(deviceBox(group, '手機')).toBeChecked()

  const url = await downloadHtml(page, info)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const offline = await reader.newPage()
    await offline.goto(url)
    const exported = offline
      .locator('h1')
      .filter({ hasText: '秋日設計工作坊' })
      .locator('xpath=../..')
    const original = exported.getByRole('link', { name: '查看活動資訊' })
    const samples = []
    for (const [width, display] of [
      [480, 'grid'],
      [481, 'none'],
      [768, 'none'],
      [769, 'grid'],
    ] as const) {
      await offline.setViewportSize({ width, height: 812 })
      await expect(exported).toHaveCSS('display', display)
      await expect(offline.locator('#event-info')).toBeVisible()
      if (display === 'grid') {
        await expect(original).toHaveAttribute('href', '#event-info')
        await expect(original).toBeVisible()
      } else await expect(original).toBeHidden()
      const dimensions = await exported.evaluate((el) => ({
        width: el.getBoundingClientRect().width,
        columns: getComputedStyle(el).gridTemplateColumns,
      }))
      if (display === 'grid') {
        expect(dimensions.width).toBeGreaterThan(0)
        expect(dimensions.columns.split(' ')).toHaveLength(width === 480 ? 1 : 2)
      } else expect(dimensions.width).toBe(0)
      samples.push({ width, display, cardWidth: dimensions.width, columns: dimensions.columns })
    }
    const nested = await offline.evaluateHandle((src) => {
      const frame = document.createElement('iframe')
      frame.title = '分數寬度預覽'
      frame.style.cssText = 'height:1600px;border:0;'
      frame.src = src
      document.body.append(frame)
      return frame
    }, url)
    const content = offline.frameLocator('iframe[title="分數寬度預覽"]')
    const fractional = []
    for (const requested of [480.5, 768.5]) {
      await nested.evaluate((frame, width) => {
        frame.style.width = width + 'px'
      }, requested)
      expect(await nested.evaluate((frame) => frame.getBoundingClientRect().width)).toBe(requested)
      const measured = await content.locator('html').evaluate((el, width) => {
        const view = el.ownerDocument.defaultView!
        const matches = [Math.floor(width), width, Math.ceil(width)].filter(
          (candidate) => view.matchMedia('(width: ' + candidate + 'px)').matches,
        )
        return { matches, innerWidth: view.innerWidth }
      }, requested)
      expect(measured.matches).toHaveLength(1)
      const actual = measured.matches[0]!
      const display = actual > 480 && actual <= 768 ? 'none' : 'grid'
      await expect(content.locator('h1').locator('xpath=../..')).toHaveCSS('display', display)
      fractional.push({ requested, actual, display, innerWidth: measured.innerWidth })
    }
    await info.attach('offline-device-widths', {
      body: JSON.stringify({ integer: samples, fractional }),
      contentType: 'application/json',
    })
  } finally {
    await reader.close()
  }
  expect(errors).toEqual([])
})

test.describe('375px 觸控', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

  test('在手機關閉顯示後，從圖層找回主視覺、重新顯示並預覽', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/activity/')
    const opener = button(page, '圖層／設定')
    const drawer = page.locator('[data-compact-panel="settings"]')
    const close = drawer.getByRole('button', { name: '關閉面板' })
    const card = hero(page)
    const group = visibility(page)
    const mobile = deviceBox(group, '手機')
    await opener.tap()
    await heroLayer(page).tap()
    await styleTab(page).tap()
    const targets375 = await measureDeviceOptions(group)
    await mobile.locator('xpath=ancestor::label[1]').tap()
    await expect(mobile).not.toBeChecked()
    await expect(card).toBeVisible()
    await screenshot(page, info, 'mobile')
    await page.setViewportSize({ width: 320, height: 812 })
    await expect(drawer).toBeVisible()
    const targets320 = await measureDeviceOptions(group)
    expect(await drawer.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBe(320)
    await screenshot(page, info, 'mobile-320')
    await page.setViewportSize({ width: 375, height: 812 })
    await info.attach('touch-target-sizes', {
      body: JSON.stringify({ targets375, targets320 }),
      contentType: 'application/json',
    })
    await close.tap()
    await button(page, '預覽').tap()
    await expect(card).toBeHidden()
    await expect(canvas(page).locator('#event-info')).toBeVisible()
    await button(page, '編輯').tap()
    await opener.tap()
    const search = drawer.getByRole('searchbox', { name: '搜尋圖層' })
    await search.fill('手機 隱藏')
    await drawer.locator('[data-layer-result="activity-hero"]').tap()
    await expect(card).toHaveAttribute('data-sigil-selected', '1')
    await styleTab(page).tap()
    await mobile.tap()
    await expect(mobile).toBeChecked()
    await close.tap()
    await button(page, '預覽').tap()
    await expect(card).toHaveCSS('display', 'grid')
    await expect(card.getByRole('link', { name: '查看活動資訊' })).toBeVisible()
    expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBe(375)
    expect(errors).toEqual([])
  })
})

test('英文嵌入版可同時隱藏桌面與手機，平板保留標題及其字級', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html')
  const query = page.getByRole('searchbox', { name: 'Search layers' })
  await query.fill('Workshop agenda')
  await query.press('Enter')
  const heading = canvas(page).locator('h1')
  const group = page.getByRole('group', { name: 'Device visibility', exact: true })
  await deviceBox(group, 'Desktop').press('Space')
  await deviceBox(group, 'Mobile').press('Space')
  await expect(deviceBox(group, 'Tablet')).toBeChecked()
  await expect(heading).toBeVisible()
  await expect(
    page.getByRole('treeitem', { name: 'Workshop agenda', exact: true }),
  ).toHaveAccessibleDescription('Hidden on Desktop, Mobile')
  await screenshot(page, info, 'english')
  await button(page, 'Preview').press('Enter')
  const device = (name: string) => page.locator('button[data-device="' + name + '"]')
  for (const name of ['desktop', 'mobile', 'tablet']) {
    await device(name).press('Enter')
    if (name === 'tablet') {
      await expect(heading).toBeVisible()
      await expect(heading).toHaveCSS('font-size', '24px')
    } else await expect(heading).toBeHidden()
  }
  await button(page, 'Back to editing').press('Enter')
  await expect(deviceBox(group, 'Desktop')).not.toBeChecked()
  await expect(deviceBox(group, 'Mobile')).not.toBeChecked()
  await page.setViewportSize({ width: 320, height: 812 })
  await expect(page.locator('.sigil-sdk-panels')).toHaveAttribute('data-compact', '')
  await page.getByRole('treeitem', { name: 'Page', exact: true }).press('Enter')
  const viewport = page.locator('.sigil-canvas-viewport')
  await viewport.scrollIntoViewIfNeeded()
  const bounds = (await viewport.boundingBox())!
  const pointer = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
  await page.mouse.move(pointer.x, pointer.y)
  await page.mouse.wheel(1200, 0)
  await expect.poll(() => viewport.evaluate((el) => el.scrollLeft + el.clientWidth)).toBe(770)
  const scroll = await viewport.evaluate((el) => {
    const frame = el.querySelector('iframe')!
    const overlay = el.querySelector('.sigil-canvas-overlay')!
    const edge = el.getBoundingClientRect()
    return {
      viewport: el.clientWidth,
      scrollWidth: el.scrollWidth,
      offset: el.scrollLeft,
      frameWidth: frame.clientWidth,
      frameRight: frame.getBoundingClientRect().right,
      overlayRight: overlay.getBoundingClientRect().right,
      hitsOverlay: overlay.contains(
        el.ownerDocument.elementFromPoint(edge.right - 10, edge.top + edge.height / 2),
      ),
    }
  })
  expect(scroll.viewport).toBe(320)
  expect(scroll.frameWidth).toBe(768)
  expect(scroll.offset).toBeGreaterThan(0)
  expect(scroll.scrollWidth).toBe(770)
  expect(scroll.overlayRight).toBeGreaterThanOrEqual(scroll.frameRight)
  expect(scroll.hitsOverlay).toBe(true)
  await viewport.press('ArrowLeft')
  await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBe(scroll.offset - 40)
  await viewport.press('ArrowRight')
  await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBe(scroll.offset)
  const headingRect = (await heading.boundingBox())!
  const point = await viewport.evaluate((el, heading) => {
    const overlay = el.querySelector('.sigil-canvas-overlay')!
    const edge = el.getBoundingClientRect()
    const x = Math.min(edge.right, heading.x + heading.width) - 6
    const top = Math.ceil(Math.max(edge.top, heading.y)) + 2
    const bottom = Math.floor(Math.min(edge.bottom, heading.y + heading.height)) - 2
    // Locate the heading's exposed edge below or above the fixed preview controls.
    for (let y = bottom; y >= top; y--) {
      if (overlay.contains(el.ownerDocument.elementFromPoint(x, y))) return { x, y }
    }
    return null
  }, headingRect)
  expect(point).not.toBeNull()
  await page.mouse.click(point!.x, point!.y)
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await page.mouse.wheel(-1200, 0)
  await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBe(0)
  await group.scrollIntoViewIfNeeded()
  const options = await measureDeviceOptions(group)
  await expect.poll(() => page.locator('html').evaluate((el) => el.scrollWidth)).toBe(320)
  await info.attach('english-compact-width', {
    body: JSON.stringify({ options, scroll }),
    contentType: 'application/json',
  })
  await screenshot(page, info, 'english-320')
  expect(errors).toEqual([])
})

test('匯入含 !important 的排版，預覽與離線 HTML 在顯示時保有原本的 display 與 opacity', async ({
  page,
  browser,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/')
  const doc = {
    version: 1,
    root: {
      id: 'schedule',
      type: 'section',
      children: [
        {
          id: 'room',
          type: 'text',
          content: '版畫教室',
          className: 'venue',
          attributes: { id: 'room', style: 'display: inline-grid !important; opacity: 0.75' },
          hiddenOn: ['tablet'],
        },
        {
          id: 'materials',
          type: 'text',
          content: '版畫用具',
          className: 'materials',
          attributes: { id: 'materials' },
          style: { display: 'flex' },
          hiddenOn: ['tablet'],
        },
        {
          id: 'times',
          type: 'text',
          content: '開課時間',
          attributes: { id: 'times' },
          style: { display: 'grid !important' },
          responsiveStyles: { mobile: { display: 'flex !important' } },
          hiddenOn: ['tablet'],
        },
      ],
    },
  }
  await page.evaluate((draft) => localStorage.setItem('sigil-demo', JSON.stringify(draft)), doc)
  await button(page, '讀 localStorage').click()
  const room = canvas(page).locator('#room')
  const times = canvas(page).locator('#times')
  const hostCss =
    '#room.venue.venue{display:block!important}#materials.materials.materials{display:block}'
  await addHostStyles(canvas(page).locator('head'), hostCss)
  const devices = [
    ['平板', 768, 'none', 'none'],
    ['手機', 480, 'inline-grid', 'flex'],
    ['桌面', 769, 'inline-grid', 'grid'],
  ] as const
  await button(page, '平板').press('Enter')
  await expect(room).toHaveCSS('display', 'inline-grid')
  await expect(room).toHaveCSS('opacity', '0.4')
  await expect(times).toHaveCSS('display', 'grid')
  await button(page, '預覽').press('Enter')
  for (const [device, , roomDisplay, timesDisplay] of devices) {
    await button(page, device).press('Enter')
    await expect(room).toHaveCSS('display', roomDisplay)
    await expect(times).toHaveCSS('display', timesDisplay)
    if (device !== '平板') await expect(room).toHaveCSS('opacity', '0.75')
  }
  await button(page, '編輯').press('Enter')
  const invalid = structuredClone(doc)
  invalid.root.children[0]!.hiddenOn = ['mobile', 'mobile']
  invalid.root.children[0]!.content = '重複裝置的文件'
  await page.evaluate((draft) => localStorage.setItem('sigil-demo', JSON.stringify(draft)), invalid)
  await button(page, '讀 localStorage').click()
  await expect(page.locator('#toolbar')).toContainText(/讀取失敗.*hiddenOn/)
  await expect(room).toHaveText('版畫教室')
  const url = await downloadHtml(page, info)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const offline = await reader.newPage()
    await offline.goto(url)
    await addHostStyles(offline.locator('head'), hostCss)
    for (const [, width, roomDisplay, timesDisplay] of devices) {
      await offline.setViewportSize({ width, height: 812 })
      await expect(offline.locator('#room')).toHaveCSS('display', roomDisplay)
      await expect(offline.locator('#times')).toHaveCSS('display', timesDisplay)
      await expect(offline.locator('#room')).toHaveCSS('opacity', '0.75')
      await expect(offline.locator('#materials')).toHaveCSS(
        'display',
        roomDisplay === 'none' ? 'none' : 'flex',
      )
    }
  } finally {
    await reader.close()
  }
  expect(errors).toEqual([])
})
