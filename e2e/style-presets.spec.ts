import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

// Inspect the sandboxed preview through its parent document.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const draftKey = 'sigil-demo-activity-v1'
const presetName = '秋季工作坊・入口配色'
const appearance = { 'background-color': '#234e52', color: '#ffffff', 'border-radius': '14px' }
const background = 'rgb(35, 78, 82)'
const original = 'rgb(250, 237, 211)'
const frame = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const button = (host: Page | Locator, name: string) =>
  host.getByRole('button', { name, exact: true })

function workshop(name: string, children: ComponentNode[]): SigilDoc {
  return { version: 1, root: { id: 'workshop', name, type: 'section', children } }
}
const brand = workshop('秋季工作坊', [
  {
    id: 'admission',
    name: '秋季入場證',
    type: 'text',
    tagName: 'h1',
    content: '秋季版畫市集',
    style: { ...appearance, 'font-size': '36px', padding: '32px' },
  },
])
const spring = workshop('春季工作坊', [
  {
    id: 'admission',
    name: '上午入場證',
    type: 'text',
    content: '初學者場次',
    style: { 'background-color': '#faedd3', 'font-size': '19px', padding: '8px' },
    responsiveStyles: { mobile: { 'border-radius': '3px' } },
  },
  {
    id: 'evening',
    name: '晚間入場證',
    type: 'text',
    content: '進階場次',
  },
])

async function openDraft(page: Page, draft: SigilDoc) {
  await page.goto('/activity/')
  await page.evaluate(({ key, doc }) => localStorage.setItem(key, JSON.stringify(doc)), {
    key: draftKey,
    doc: draft,
  })
  await page.reload()
  const first = draft.root.children![0]!
  await expect(frame(page).locator('[data-sigil-id="' + first.id + '"]')).toHaveText(first.content!)
}

async function selectStyle(page: Page, parents: string | string[], name: string, touch = false) {
  async function activate(control: Locator) {
    if (touch) await control.tap()
    else await control.click()
  }
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  if (touch) {
    const drawer = page.locator('[data-compact-panel="settings"]')
    if ((await drawer.getAttribute('data-open')) !== 'true')
      await activate(button(page, '圖層／設定'))
    if (!(await tree.isVisible())) await activate(button(drawer, '圖層'))
  }
  for (const parent of typeof parents === 'string' ? [parents] : parents) {
    const row = tree.getByRole('treeitem', { name: parent, exact: true })
    if ((await row.getAttribute('aria-expanded')) === 'false') await row.press('ArrowRight')
  }
  const selected = tree.getByRole('treeitem', { name, exact: true })
  await activate(selected)
  await activate(page.getByRole('tab', { name: '樣式', exact: true }))
  return selected
}

async function openLibrary(page: Page, name = '樣式預設') {
  const toggle = button(page, name)
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  return toggle
}

async function capture(info: TestInfo, page: Page, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('style-presets-' + name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

async function findPresetCommand(page: Page, name: string, locale: 'zh' | 'en', touch = false) {
  const searchName = locale === 'zh' ? '搜尋指令' : 'Search commands'
  const trigger = button(page, searchName)
  if (touch) await trigger.tap()
  else await trigger.press('Enter')
  const palette = page.getByRole('dialog', {
    name: locale === 'zh' ? '指令面板' : 'Command palette',
  })
  const query = palette.getByRole('combobox', { name: searchName })
  const preset = palette.getByRole('option').filter({ hasText: name })
  await expect(preset).toHaveCount(0)
  await query.fill(name)
  await expect(preset).toBeVisible()
  return { palette, query, preset }
}

test('在另一份活動稿重用外觀預設，預覽後一次套用至兩個元件', async ({ page }, info) => {
  await page.setViewportSize({ width: 1420, height: 878 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const source = await selectStyle(page, ['活動頁', '主視覺', '活動簡介'], '主要行動')
  const id = (await source.getAttribute('data-layer-id'))!
  const cta = frame(page).getByRole('link', { name: '查看活動資訊', exact: true })
  const background = await cta.evaluate((el) => getComputedStyle(el).backgroundColor)
  await button(page, '複製樣式').click()
  await button(page, '套用範圍').click()
  for (const group of ['文字排版', '內外距', '版面配置'])
    await page.getByRole('checkbox', { name: group, exact: true }).uncheck()
  await openLibrary(page)
  await button(page, '儲存為預設').click()
  await page.getByRole('textbox', { name: '預設名稱', exact: true }).fill(presetName)
  await button(page, '儲存預設').click()
  const presets = page.getByRole('combobox', { name: '已儲存的預設', exact: true })
  await expect(presets.locator('option:checked')).toHaveText(presetName)
  await button(page.locator('.sigil-preset-library'), '刪除').press('Delete')
  await expect(cta).toBeVisible()
  await expect(presets.locator('option:checked')).toHaveText(presetName)
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  const details = page.locator('.sigil-preset-details')
  await details.getByText('查看 3 項樣式', { exact: true }).click()
  await expect(details.locator('dt')).toHaveText(['border-radius', 'background', 'color'])
  await expect(details.locator('dd')).toHaveText(['0.375rem', '#243e83', '#ffffff'])
  await details.scrollIntoViewIfNeeded()
  await capture(info, page, 'studio')

  const destination = structuredClone(spring)
  destination.root.children![0]!.id = id
  await openDraft(page, destination)
  await selectStyle(page, '春季工作坊', '上午入場證')
  await expect(button(page, '套用樣式')).toBeDisabled()
  await page.getByRole('tab', { name: '內容', exact: true }).press('Enter')
  const command = await findPresetCommand(page, presetName, 'zh')
  await expect(command.preset).toHaveAccessibleName('載入預設「' + presetName + '」 · 桌面')
  await capture(info, page, 'command')
  await command.query.press('Enter')
  await expect(command.palette).toBeHidden()
  await expect(button(page, '套用樣式')).toBeFocused()
  const early = frame(page).locator('[data-sigil-id="' + id + '"]')
  const late = frame(page).locator('[data-sigil-id="evening"]')
  await expect(early).toHaveCSS('background-color', original)
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  await button(page, '套用樣式').click()
  await expect(early).toHaveCSS('background-color', background)
  await expect(early).toHaveCSS('font-size', '19px')
  await expect(early).toHaveCSS('padding-top', '8px')
  await expect(early).toHaveText('初學者場次')
  await button(page, '復原').click()
  await expect(early).toHaveCSS('background-color', original)

  await button(page, '套用至多個元件').click()
  const picker = page.getByRole('dialog', { name: '批次套用樣式', exact: true })
  await picker.getByRole('searchbox').fill('入場證')
  await button(picker, '勾選相符元件（2）').click()
  await button(picker, '預覽變更').click()
  await expect
    .poll(() =>
      picker.locator('iframe').evaluate(
        (frame: HTMLIFrameElement, first) =>
          [first, 'evening'].map((id) => {
            const target = frame.contentDocument?.querySelector('[data-sigil-id="' + id + '"]')
            return target && frame.contentWindow!.getComputedStyle(target).backgroundColor
          }),
        id,
      ),
    )
    .toEqual([background, background])
  await expect(early).toHaveCSS('background-color', original)
  await expect(late).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await button(picker, '套用至 2 個元件').click()
  await expect(early).toHaveCSS('background-color', background)
  await expect(late).toHaveCSS('background-color', background)
  await button(page, '復原').click()
  await expect(early).toHaveCSS('background-color', original)
  await expect(late).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(button(page, '存檔')).toBeDisabled()
  await button(page, '重做').click()
  await button(page, '存檔').click()
  const expected = structuredClone(destination)
  for (const target of expected.root.children!)
    target.style = {
      ...target.style,
      'border-radius': '0.375rem',
      background: '#243e83',
      color: '#ffffff',
    }
  await expect
    .poll(() =>
      page.evaluate((key) => (JSON.parse(localStorage.getItem(key)!) as SigilDoc).root, draftKey),
    )
    .toEqual(expected.root)
  expect(errors).toEqual([])
})

async function prepareSdkLibrary(tab: Page, reload = false) {
  await tab.setViewportSize({ width: 1320, height: 850 })
  if (reload) await tab.reload()
  else await tab.goto('/fixtures/viewport-sdk.html?sections=1')
  const title = frame(tab).getByRole('heading', { name: 'Workshop agenda', exact: true })
  const box = (await title.boundingBox())!
  await tab.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  const settings = tab.locator('.sigil-sdk-settings')
  await button(settings, 'Copy styles').press('Enter')
  await openLibrary(tab, 'Style presets')
  return settings
}

async function saveSdkPreset(panel: Locator, name: string) {
  const add = button(panel, 'Save as preset')
  await expect(add).toBeEnabled()
  await add.press('Enter')
  await panel.getByRole('textbox', { name: 'Preset name', exact: true }).fill(name)
  await button(panel, 'Save preset').press('Enter')
}

test('英文 SDK 同步兩個已開啟分頁的新增、釘選、重新命名和刪除', async ({ page }, info) => {
  const other = await page.context().newPage()
  const errors = await Promise.all([prepareDemo(page), prepareDemo(other)])
  const [first, second] = await Promise.all([prepareSdkLibrary(page), prepareSdkLibrary(other)])
  await Promise.all([
    saveSdkPreset(first, 'Weekend heading'),
    saveSdkPreset(second, 'Evening headline'),
  ])
  const choices = (panel: Locator) =>
    panel.getByRole('combobox', { name: 'Saved presets', exact: true })
  for (const panel of [first, second]) {
    await expect(
      choices(panel).getByRole('option', { name: 'Weekend heading', exact: true }),
    ).toHaveCount(1)
    await expect(
      choices(panel).getByRole('option', { name: 'Evening headline', exact: true }),
    ).toHaveCount(1)
  }
  await choices(first).selectOption({ label: 'Weekend heading' })
  await button(first, 'Pin preset').press('Enter')
  await expect(button(first, 'Unpin preset')).toBeFocused()
  const pinned = (panel: Locator, name: string) =>
    button(panel.getByRole('group', { name: 'Pinned presets' }), 'Load “' + name + '”')
  await expect(pinned(second, 'Weekend heading')).toBeEnabled()
  await choices(second).selectOption({ label: 'Evening headline' })
  await pinned(second, 'Weekend heading').press('Enter')
  await expect(second.locator('.sigil-style-transfer-source')).toContainText('“Weekend heading”')
  await openLibrary(other, 'Style presets')
  await button(first, 'Rename').press('Delete')
  await expect(frame(page).getByRole('heading', { name: 'Workshop agenda' })).toBeVisible()
  await expect(choices(first).locator('option:checked')).toHaveText('Weekend heading')
  await button(first, 'Rename').press('Enter')
  const rename = first.getByRole('textbox', { name: 'New name', exact: true })
  await rename.fill('Evening headline')
  await button(first, 'Save name').press('Enter')
  await expect(rename).toBeFocused()
  await expect(rename).toHaveValue('Evening headline')
  await expect(
    choices(second).getByRole('option', { name: 'Weekend heading', exact: true }),
  ).toHaveCount(1)
  await rename.fill('Workshop title')
  await button(first, 'Save name').press('Enter')
  await expect(pinned(second, 'Workshop title')).toBeEnabled()
  await expect(pinned(second, 'Weekend heading')).toHaveCount(0)
  await choices(second).selectOption({ label: 'Workshop title' })
  await button(second, 'Delete').press('Enter')
  await button(second, 'Cancel').press('Enter')
  await expect(choices(second).locator('option:checked')).toHaveText('Workshop title')
  const palette = await choices(second).evaluate((select: HTMLSelectElement) => {
    function luminance(rgb: string) {
      const [r, g, b] = rgb
        .match(/[\d.]+/g)!
        .slice(0, 3)
        .map((n) => {
          const x = Number(n) / 255
          return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
        })
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
    }
    let background = 'rgb(255, 255, 255)'
    for (let el: HTMLElement | null = select; el; el = el.parentElement) {
      const value = getComputedStyle(el).backgroundColor
      if (value !== 'rgba(0, 0, 0, 0)' && value !== 'transparent') {
        background = value
        break
      }
    }
    const foreground = getComputedStyle(select).color
    const dark = luminance(background)
    return { background, foreground, dark, ratio: (luminance(foreground) + 0.05) / (dark + 0.05) }
  })
  expect(palette.dark).toBeLessThan(0.2)
  expect(palette.ratio).toBeGreaterThanOrEqual(4.5)
  await info.attach('sdk-colors', {
    body: JSON.stringify(palette),
    contentType: 'application/json',
  })
  await capture(info, other, 'sdk')
  const stale = await findPresetCommand(page, 'Workshop title', 'en')
  await button(second, 'Delete').press('Enter')
  await button(second, 'Confirm delete').press('Enter')
  await expect(stale.preset).toHaveCount(0)
  await stale.query.press('Enter')
  await expect(stale.palette).toBeVisible()
  await stale.query.press('Escape')
  await expect(
    choices(first).getByRole('option', { name: 'Workshop title', exact: true }),
  ).toHaveCount(0)
  await expect(pinned(first, 'Workshop title')).toHaveCount(0)
  await expect(choices(first).locator('option:checked')).toHaveText('Choose a preset')
  await expect(button(first, 'Load preset')).toBeDisabled()
  const refreshed = await prepareSdkLibrary(page, true)
  await expect(
    choices(refreshed).getByRole('option', { name: 'Evening headline', exact: true }),
  ).toHaveCount(1)
  await expect(
    choices(refreshed).getByRole('option', { name: 'Weekend heading', exact: true }),
  ).toHaveCount(0)
  await expect(
    choices(refreshed).getByRole('option', { name: 'Workshop title', exact: true }),
  ).toHaveCount(0)
  await other.close()
  expect(errors.flat()).toEqual([])
})

test('瀏覽器拒用資料庫時明示只保留本次，當下仍可使用預設', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      configurable: true,
      get() {
        throw new DOMException('Storage unavailable', 'SecurityError')
      },
    })
  })
  const settings = await prepareSdkLibrary(page)
  await saveSdkPreset(settings, 'Session lettering')
  await expect(settings.getByText(/this editing session/i).first()).toBeVisible()
  await expect(
    settings.getByRole('combobox', { name: 'Saved presets' }).locator('option:checked'),
  ).toHaveText('Session lettering')
  const command = await findPresetCommand(page, 'Session lettering', 'en')
  await command.query.press('Enter')
  await expect(command.palette).toBeHidden()
  await expect(button(settings, 'Apply styles')).toBeFocused()
  const clean = await prepareSdkLibrary(page, true)
  await expect(clean.getByText('No saved presets yet.', { exact: true })).toBeVisible()
  await expect(clean.getByRole('option', { name: 'Session lettering' })).toHaveCount(0)
  expect(errors).toEqual([])
})

test.describe('320px 觸控', () => {
  test.use({ viewport: { width: 320, height: 812 }, hasTouch: true })
  test('用釘選捷徑跨頁載入樣式，保留目標元件原有內容', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await openDraft(page, brand)
    await selectStyle(page, '秋季工作坊', '秋季入場證', true)
    await button(page, '複製樣式').tap()
    await button(page, '樣式預設').tap()
    await button(page, '儲存為預設').tap()
    const name = page.getByRole('textbox', { name: '預設名稱', exact: true })
    await name.fill('手機工作坊卡片')
    const save = button(page, '儲存預設')
    for (const control of [name, save]) {
      await control.scrollIntoViewIfNeeded()
      const bounds = (await control.boundingBox())!
      expect(bounds.x).toBeGreaterThanOrEqual(0)
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(321)
      expect(await control.evaluate((el: HTMLElement) => el.offsetHeight)).toBeGreaterThanOrEqual(
        44,
      )
    }
    await save.tap()
    await expect(
      page.getByRole('combobox', { name: '已儲存的預設' }).locator('option:checked'),
    ).toHaveText('手機工作坊卡片')
    await button(page, '釘選預設').tap()
    const shortcut = button(page.getByRole('group', { name: '已釘選' }), '載入「手機工作坊卡片」')
    await expect(shortcut).toBeEnabled()
    await shortcut.scrollIntoViewIfNeeded()
    await capture(info, page, 'pinned-compact')
    await openDraft(page, spring)
    await selectStyle(page, '春季工作坊', '晚間入場證', true)
    await expect(button(page, '複製樣式')).toBeDisabled()
    await button(page, '樣式預設').tap()
    await shortcut.tap()
    await expect(button(page, '套用樣式')).toBeEnabled()
    await expect(button(page, '存檔')).toBeDisabled()
    await button(page, '套用樣式').tap()
    const styled = frame(page).locator('[data-sigil-id="evening"]')
    await expect(styled).toHaveText('進階場次')
    await expect(styled).toHaveCSS('background-color', background)
    await expect(styled).toHaveCSS('font-size', '36px')
    const drawer = page.locator('[data-compact-panel="settings"]')
    await expect(drawer).toBeVisible()
    await selectStyle(page, '春季工作坊', '上午入場證', true)
    await button(drawer, '關閉面板').tap()
    const command = await findPresetCommand(page, '手機工作坊卡片', 'zh', true)
    await capture(info, page, 'command-compact')
    await command.preset.tap()
    await expect(command.palette).toBeHidden()
    await expect(drawer).toBeVisible()
    await expect(button(drawer, '套用樣式')).toBeFocused()
    const morning = frame(page).locator('[data-sigil-id="admission"]')
    await expect(morning).toHaveCSS('background-color', original)
    await button(drawer, '套用樣式').tap()
    await expect(morning).toHaveCSS('background-color', background)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
})
