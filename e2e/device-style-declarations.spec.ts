import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { findNode } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { createActivityDocument } from '../examples/laravel/resources/js/activity-template'
import { prepareDemo } from './demo-fixture'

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
  await expect(height.getByRole('button')).toHaveCount(1)
  await capture(page, info, 'studio-device-declarations')

  await list.getByRole('button', { name: /下方內距.*padding-bottom/ }).press('Enter')
  await expect(panel.getByLabel('下方內距', { exact: true })).toBeFocused()
  await expect(title).toHaveCSS('padding-bottom', '31px')
  const undo = page.getByRole('button', { name: '復原', exact: true })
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
  const copy = declarations.getByRole('button', { name: 'Copy to another device', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Copy style declarations', exact: true })
  const destination = dialog.getByRole('combobox', { name: 'Destination device' })
  const padding = dialog.getByRole('checkbox', { name: /^padding / })
  const bottom = dialog.getByRole('checkbox', { name: /^padding-bottom / })
  const apply = dialog.getByRole('button', { name: 'Copy selected', exact: true })
  const title = page.frameLocator('.sigil-canvas-iframe').getByRole('heading', { level: 1 })

  await copy.press('Enter')
  await expect(destination).toBeFocused()
  await expect(destination).toHaveValue('tablet')
  await expect(destination.locator('option')).toHaveText(['Desktop', 'Tablet'])
  await expect(apply).toBeDisabled()
  await bottom.press('Space')
  await padding.press('Space')
  await expect(bottom).toHaveAccessibleName(/31px.*31px/)
  await destination.selectOption('desktop')
  await expect(bottom).toHaveAccessibleName(/Unset.*31px/)
  await expect(bottom).toBeChecked()
  await destination.selectOption('tablet')

  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('heading', {
      responsiveStyles: { tablet: { 'font-size': '26px', 'padding-bottom': '29px' } },
    })
  })
  await expect(apply).toBeDisabled()
  await expect(destination).toBeDisabled()
  await expect(dialog.getByRole('alert')).toContainText('Declarations changed')
  await dialog.getByRole('button', { name: 'Reload declarations', exact: true }).press('Enter')
  await expect(padding).toBeChecked()
  await expect(bottom).toBeChecked()
  await expect(bottom).toHaveAccessibleName(/29px.*31px/)
  await expect(dialog.getByRole('status')).toHaveText('2 selected')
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

  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('heading', { responsiveStyles: { tablet: { 'font-size': '26px' } } })
  })
  await expect(dialog.getByRole('alert')).toHaveText(
    'Overrides changed. Review the updated selection.',
  )
  await expect(dialog.getByRole('status')).toHaveText('1 selected')
  await expect(mobileRadius).toBeChecked()
  await search.fill('font-size')
  await expect(tabletSize).toHaveAccessibleName(/26px/)
  await expect(tabletSize).not.toBeChecked()
  await tabletSize.press('Space')
  await review.press('Enter')
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Tablet' })).toContainText('26px')
  await capture(page, info, 'sdk-review-device-override-removal')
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
