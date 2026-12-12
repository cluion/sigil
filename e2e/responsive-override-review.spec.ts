import { expect, test, type Locator, type Page } from '@playwright/test'
import type { Engine } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

async function seedOverrides(page: Page, extraRows: boolean) {
  await page.evaluate((includePages) => {
    const { engine } = (window as unknown as { __sigil: { engine: Engine } }).__sigil
    const root = engine.getTree().id
    engine.insert(root, {
      id: 'review-agenda',
      type: 'section',
      name: 'Review agenda',
      children: [
        {
          id: 'review-heading',
          type: 'text',
          tagName: 'h2',
          content: 'Review heading',
          style: { 'font-size': '31px' },
          responsiveStyles: {
            tablet: { 'font-size': '25px' },
            mobile: { 'font-size': '19px', '--review-marker': 'narrow' },
          },
        },
      ],
    })
    engine.insert(root, {
      id: 'review-other',
      type: 'text',
      tagName: 'p',
      content: 'Outside the agenda',
      responsiveStyles: { mobile: { 'font-size': '19px' } },
    })
    engine.select('review-agenda')
    if (!includePages) return
    engine.update('review-other', {
      responsiveStyles: {
        tablet: Object.fromEntries(
          Array.from({ length: 34 }, (_, index) => [`--review-paged-${index}`, '1px']),
        ),
      },
    })
  }, extraRows)
}

async function openReview(
  page: Page,
  studio: boolean,
  activate: (button: Locator) => Promise<void>,
) {
  const name = studio ? '搜尋指令' : 'Search commands'
  await activate(page.getByRole('button', { name, exact: true }))
  const palette = page.getByRole('dialog', { name: studio ? '指令面板' : 'Command palette' })
  const command = studio ? '檢查頁面裝置覆寫' : 'Review page device overrides'
  await palette.getByRole('combobox', { name }).fill(command)
  await activate(palette.locator('[data-command-id="review-responsive-overrides"]'))
  const dialog = page.getByRole('dialog', { name: command })
  await expect(dialog).toBeVisible()
  return dialog
}

test('Studio 可搜尋整頁覆寫、限制圖層範圍並返回相同結果', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await seedOverrides(page, true)
  const dialog = await openReview(page, true, (item) => item.click())
  const search = dialog.getByRole('searchbox', { name: '搜尋覆寫' })
  const scope = dialog.getByRole('combobox', { name: '圖層範圍' })
  const device = dialog.getByRole('combobox', { name: '裝置', exact: true })
  const rows = dialog.locator('.sigil-override-reveal')
  await expect(search).toBeFocused()

  await search.fill('review-paged')
  await expect(rows).toHaveCount(30)
  await expect(dialog.getByRole('status')).toHaveText('顯示 30 筆，共 34 筆覆寫')
  await dialog.getByRole('button', { name: '顯示更多覆寫' }).click()
  await expect(rows).toHaveCount(34)
  await expect(rows.nth(30)).toBeFocused()

  await search.fill('font-size 19px')
  await device.selectOption('mobile')
  await expect(rows).toHaveCount(2)
  await scope.selectOption('branch')
  const match = rows.filter({ hasText: 'Review heading' })
  await expect(rows).toHaveCount(1)
  await expect(match).toContainText('平板同名宣告 · 25px')

  if (info.project.name === 'chromium') {
    await page.screenshot({
      path: info.outputPath('studio-override-review.png'),
      animations: 'disabled',
    })
  }
  await search.press('ArrowDown')
  await expect(match).toBeFocused()
  const compare = dialog.getByRole('button', { name: /對照 .*Review heading 的 手機 font-size/ })
  await match.press('Tab')
  await expect(compare).toBeFocused()
  await compare.press('Enter')
  const declarations = page.getByRole('dialog', { name: '裝置宣告對照', exact: true })
  await expect(dialog).toBeHidden()
  await expect(declarations.getByRole('searchbox')).toHaveValue('font-size')
  await expect(declarations.getByRole('checkbox', { name: '顯示上層宣告' })).toBeChecked()
  const compared = declarations.locator('li[data-property="font-size"]')
  for (const value of ['31px', '25px', '19px']) await expect(compared).toContainText(value)
  await expect(declarations.getByRole('button', { name: '返回裝置覆寫檢查' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(declarations).toBeHidden()
  await expect(search).toHaveValue('font-size 19px')
  await expect(scope).toHaveValue('branch')
  await expect(device).toHaveValue('mobile')
  await expect(compare).toBeFocused()
  await expect(
    page.getByRole('button', { name: '桌面', exact: true, includeHidden: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await match.press('Enter')
  await expect(dialog).toBeHidden()
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { __sigil: { engine: Engine } }).__sigil.engine.getSelection(),
      ),
    )
    .toBe('review-heading')
  await expect(page.getByRole('button', { name: '手機', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.locator('input[data-style-effective="19px"]')).toBeFocused()

  const back = page.getByRole('button', { name: '返回裝置覆寫檢查' })
  await back.click()
  await expect(search).toHaveValue('font-size 19px')
  await expect(scope).toHaveValue('branch')
  await expect(device).toHaveValue('mobile')
  await expect(match).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(back).toBeFocused()
  expect(errors).toEqual([])
})

test('Studio 可篩選上層同值與差異，在清單直接預覽並移除覆寫', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await seedOverrides(page, false)
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: { engine: Engine } }).__sigil
    engine.update('review-heading', {
      responsiveStyles: {
        tablet: { 'letter-spacing': '2px' },
        mobile: { 'letter-spacing': '2px' },
      },
    })
    engine.insert(engine.getTree().id, {
      id: 'review-locked',
      type: 'section',
      name: 'Locked agenda',
      locked: true,
      children: [
        {
          id: 'review-locked-heading',
          type: 'text',
          tagName: 'h2',
          content: 'Locked heading',
          style: { 'letter-spacing': '2px' },
          responsiveStyles: { mobile: { 'letter-spacing': '2px' } },
        },
      ],
    })
    engine.select('review-agenda')
  })
  const snapshot = () =>
    page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: { engine: Engine } }).__sigil
      const agenda = engine.getTree().children?.find(({ id }) => id === 'review-agenda')
      const heading = agenda?.children?.[0]
      return { selection: engine.getSelection(), styles: heading?.responsiveStyles }
    })
  const before = await snapshot()
  const dialog = await openReview(page, true, (item) => item.click())
  const search = dialog.getByRole('searchbox', { name: '搜尋覆寫' })
  const device = dialog.getByRole('combobox', { name: '裝置', exact: true })
  const relation = dialog.getByRole('combobox', { name: '上層同名宣告', exact: true })
  const rows = dialog.locator('.sigil-override-reveal')
  await device.selectOption('mobile')
  await search.fill('letter-spacing')
  await relation.selectOption('same')
  await expect(rows).toHaveCount(2)
  const lockedRow = rows.filter({ hasText: 'Locked heading' })
  await expect(lockedRow).toContainText('已鎖定')
  await expect(dialog.getByRole('button', { name: /編輯 .*Locked heading/ })).toHaveCount(0)
  const editSpacing = dialog.getByRole('button', {
    name: /編輯 .*Review heading 的 手機 letter-spacing/,
  })
  await editSpacing.press('ArrowDown')
  await expect(lockedRow).toBeFocused()
  await search.fill('font-size 19px')
  await relation.selectOption('different')
  await expect(rows).toHaveCount(1)

  const edit = dialog.getByRole('button', { name: /編輯 .*Review heading 的 手機 font-size/ })
  const editor = page.getByRole('dialog', { name: '調整各裝置值' })
  const mobile = editor.getByRole('textbox', { name: '手機', exact: true })
  await edit.press('Enter')
  await expect(mobile).toBeFocused()
  await expect(mobile).toHaveValue('19px')
  await mobile.fill('40px')
  await editor.getByRole('button', { name: '取消', exact: true }).press('Enter')
  await expect(edit).toBeFocused()
  expect(await snapshot()).toEqual(before)

  await edit.press('Enter')
  await mobile.fill('')
  await editor.getByRole('button', { name: '預覽版面', exact: true }).press('Enter')
  const preview = editor.locator('.sigil-style-preview-viewport iframe')
  await expect(preview).toHaveCount(1)
  await expect(preview).toHaveAttribute('sandbox', 'allow-same-origin')
  const sample = preview.contentFrame().locator('[data-sigil-id="review-heading"]')
  await expect(sample).toHaveCSS('font-size', '25px')
  await expect(preview).toHaveJSProperty('clientWidth', 375)
  expect(await snapshot()).toEqual(before)

  await editor.getByRole('button', { name: '套用各裝置值', exact: true }).press('Enter')
  await expect(editor).toBeHidden()
  await expect(dialog.getByRole('status')).toHaveText('沒有相符的覆寫。')
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('font-size 19px')
  await expect(device).toHaveValue('mobile')
  await expect(relation).toHaveValue('different')
  expect(await snapshot()).toEqual({
    selection: 'review-agenda',
    styles: {
      tablet: { 'font-size': '25px', 'letter-spacing': '2px' },
      mobile: { '--review-marker': 'narrow', 'letter-spacing': '2px' },
    },
  })
  await expect(
    page.getByRole('button', { name: '桌面', exact: true, includeHidden: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await page.evaluate(() =>
    (window as unknown as { __sigil: { engine: Engine } }).__sigil.engine.undo(),
  )
  await expect(edit).toBeVisible()
  expect(await snapshot()).toEqual(before)
  expect(
    errors.filter(
      (message) =>
        message !==
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set.",
    ),
  ).toEqual([])
})

test.describe('320 px SDK', () => {
  test.use({ viewport: { width: 320, height: 812 }, hasTouch: true })

  test('可觸控定位自訂屬性並從對照移除覆寫', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
    await seedOverrides(page, false)
    const dialog = await openReview(page, false, (item) => item.tap())
    const search = dialog.getByRole('searchbox', { name: 'Search overrides' })
    const relation = dialog.getByRole('combobox', { name: 'Wider declaration', exact: true })
    const match = dialog.locator('.sigil-override-reveal').filter({ hasText: '--review-marker' })
    await relation.selectOption('missing')
    await search.fill('REVIEW-MARKER narrow')
    await expect(match).toContainText('No matching property on wider devices')
    expect((await match.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)

    if (info.project.name === 'chromium') {
      await page.screenshot({
        path: info.outputPath('sdk-override-review.png'),
        animations: 'disabled',
      })
    }
    const direct = dialog.getByRole('button', { name: /Edit .*Mobile --review-marker/ })
    expect((await direct.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    await direct.tap()
    const directEditor = page.getByRole('dialog', { name: 'Edit values across devices' })
    const directMobile = directEditor.getByRole('textbox', { name: 'Mobile', exact: true })
    await expect(directMobile).toBeFocused()
    await expect(directMobile).toHaveValue('narrow')
    await directEditor.getByRole('button', { name: 'Cancel', exact: true }).tap()
    await expect(direct).toBeFocused()
    await match.tap()
    await expect(dialog).toBeHidden()
    await expect(page.locator('li[data-declaration="--review-marker"]')).toBeFocused()
    const back = page.getByRole('button', { name: 'Return to device override review' })
    await back.tap()
    await expect(search).toHaveValue('REVIEW-MARKER narrow')
    await expect(relation).toHaveValue('missing')
    await expect(match).toBeFocused()
    const compare = dialog.getByRole('button', { name: /Compare .*Mobile --review-marker/ })
    expect((await compare.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    await compare.tap()
    const declarations = page.getByRole('dialog', {
      name: 'Compare device declarations',
      exact: true,
    })
    await expect(declarations.getByRole('searchbox')).toHaveValue('--review-marker')
    await declarations.getByRole('button', { name: 'Edit device values for --review-marker' }).tap()
    const editor = page.getByRole('dialog', { name: 'Edit values across devices' })
    const mobile = editor.getByRole('textbox', { name: 'Mobile', exact: true })
    await expect(mobile).toHaveValue('narrow')
    await mobile.fill('')
    await editor.getByRole('button', { name: 'Apply device values', exact: true }).tap()
    await expect(editor).toBeHidden()
    await declarations.getByRole('button', { name: 'Return to device override review' }).tap()
    await expect(dialog.getByRole('status')).toHaveText('No matching overrides.')
    await expect(search).toBeFocused()
    await expect(search).toHaveValue('REVIEW-MARKER narrow')
    await expect(relation).toHaveValue('missing')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: { engine: Engine } }).__sigil
      engine.undo()
    })
    await expect(match).toContainText('narrow')
    expect(errors).toEqual([])
  })
})
