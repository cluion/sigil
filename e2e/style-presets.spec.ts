import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { ComponentNode, HistoryEngine, SigilDoc } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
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

function previewBackground(dialog: Locator, id: string) {
  return expect.poll(() =>
    dialog.locator('iframe').evaluate((frame: HTMLIFrameElement, id) => {
      const target = frame.contentDocument?.querySelector('[data-sigil-id="' + id + '"]')
      return target && frame.contentWindow!.getComputedStyle(target).backgroundColor
    }, id),
  )
}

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
  const inspect = button(page, '預覽套用效果')
  await inspect.press('Enter')
  const preview = page.getByRole('dialog', { name: '預覽套用樣式', exact: true })
  await previewBackground(preview, id).toBe(background)
  await button(preview, '套用前').press('Enter')
  await previewBackground(preview, id).toBe(original)
  await expect(early).toHaveCSS('background-color', original)
  await capture(info, page, 'single-preview')
  await page.keyboard.press('Escape')
  await expect(preview).toBeHidden()
  await expect(inspect).toBeFocused()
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

for (const touch of [false, true]) {
  test.describe(touch ? '320px 宣告選擇' : '桌面宣告選擇', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 850 }, hasTouch: touch })
    test('可從載入的預設略過圓角，預覽和批次套用使用相同的宣告', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      async function use(control: Locator) {
        await expect(control).toBeEnabled()
        if (touch) await control.tap()
        else await control.press('Enter')
      }
      await openDraft(page, brand)
      await selectStyle(page, '秋季工作坊', '秋季入場證', touch)
      await use(button(page, '複製樣式'))
      const toggle = button(page, '套用範圍')
      if ((await toggle.getAttribute('aria-expanded')) === 'false') await use(toggle)
      await page.getByRole('checkbox', { name: '文字排版', exact: true }).uncheck()
      await page.getByRole('checkbox', { name: '內外距', exact: true }).uncheck()
      await openLibrary(page)
      await use(button(page, '儲存為預設'))
      await page.getByRole('textbox', { name: '預設名稱', exact: true }).fill('入場證外觀')
      await use(button(page, '儲存預設'))
      await expect(
        page.getByRole('combobox', { name: '已儲存的預設' }).locator('option:checked'),
      ).toHaveText('入場證外觀')
      const destination = structuredClone(spring)
      const morningRadius = touch ? '3px' : '20px'
      destination.root.children![0]!.style!['border-radius'] = '20px'
      destination.root.children![1]!.style = { 'border-radius': '5px' }
      await openDraft(page, destination)
      await selectStyle(page, '春季工作坊', '上午入場證', touch)
      await openLibrary(page)
      await page
        .getByRole('combobox', { name: '已儲存的預設' })
        .selectOption({ label: '入場證外觀' })
      await use(button(page, '載入預設'))
      if ((await toggle.getAttribute('aria-expanded')) === 'false') await use(toggle)
      const declarations = page.locator('.sigil-style-transfer-declarations')
      await use(declarations.locator('summary'))
      const radius = declarations.getByRole('checkbox', { name: 'border-radius', exact: true })
      await expect(radius).toHaveAccessibleDescription(
        new RegExp(`目前 ${morningRadius}.*來源 14px`),
      )
      await radius.uncheck()
      await expect(page.getByRole('checkbox', { name: '外觀', exact: true })).toHaveJSProperty(
        'indeterminate',
        true,
      )
      await expect(declarations.locator('summary')).toContainText('（2）')
      await capture(info, page, 'selected-declarations')
      const canvas = frame(page)
      const morning = canvas.locator('[data-sigil-id=admission]')
      const evening = canvas.locator('[data-sigil-id=evening]')
      await use(button(page, '預覽套用效果'))
      const preview = page.getByRole('dialog', { name: '預覽套用樣式' })
      await previewBackground(preview, 'admission').toBe(background)
      await expect
        .poll(() =>
          preview.locator('iframe').evaluate((frame: HTMLIFrameElement) => {
            const target = frame.contentDocument?.querySelector('[data-sigil-id="admission"]')
            return target && frame.contentWindow?.getComputedStyle(target).borderRadius
          }),
        )
        .toBe(morningRadius)
      await expect(morning).toHaveCSS('background-color', original)
      await page.keyboard.press('Escape')
      await expect(preview).toBeHidden()
      await use(button(page, '套用至多個元件'))
      const picker = page.getByRole('dialog', { name: '批次套用樣式', exact: true })
      await picker.getByRole('searchbox').fill('入場證')
      await use(button(picker, '勾選相符元件（2）'))
      await use(button(picker, '套用至 2 個元件'))
      await expect(morning).toHaveCSS('background-color', background)
      await expect(evening).toHaveCSS('background-color', background)
      await expect(morning).toHaveCSS('border-radius', morningRadius)
      await expect(evening).toHaveCSS('border-radius', '5px')
      expect(errors).toEqual([])
    })
  })
}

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

test('SDK 更新預設時會重新核對另一個分頁的新版本', async ({ page }) => {
  const other = await page.context().newPage()
  const errors = await Promise.all([prepareDemo(page), prepareDemo(other)])
  try {
    const [first, second] = await Promise.all([prepareSdkLibrary(page), prepareSdkLibrary(other)])
    await saveSdkPreset(first, 'Workshop card')
    const library = (scope: Locator) => scope.locator('.sigil-preset-library')
    const choose = (scope: Locator) =>
      library(scope).getByRole('combobox', { name: 'Saved presets' })
    for (const scope of [first, second]) {
      await expect(choose(scope).locator('option:checked')).toHaveText('Workshop card')
    }
    await button(first, 'Pin preset').press('Enter')
    await expect(button(second, 'Load “Workshop card”')).toBeEnabled()
    for (const [tab, scope, size] of [
      [page, first, '38px'],
      [other, second, '42px'],
    ] as const) {
      await tab.evaluate((size) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('heading', { style: { 'font-size': size } })
      }, size)
      await button(scope, 'Copy styles').press('Enter')
      await openLibrary(tab, 'Style presets')
      await button(scope, 'Update preset').press('Enter')
      await expect(library(scope).locator('.sigil-preset-update-versions dd')).toHaveText([
        '32px',
        size,
      ])
    }
    await button(second, 'Save update').press('Enter')
    await expect(
      library(second).getByText('Updated “Workshop card”.', { exact: true }),
    ).toBeVisible()
    await expect(
      library(first).getByText(/This preset changed\. Review the latest version/),
    ).toBeVisible()
    await expect(button(first, 'Save update')).toBeHidden()
    await expect(choose(first).locator('option:checked')).toHaveText('Workshop card')
    await expect(button(first, 'Load “Workshop card”')).toBeEnabled()
    await button(first, 'Update preset').press('Enter')
    await expect(library(first).locator('.sigil-preset-update-versions dd')).toHaveText([
      '42px',
      '38px',
    ])
    await button(first, 'Cancel').press('Enter')
    await expect(button(first, 'Update preset')).toBeFocused()
    const id = await choose(first).inputValue()
    await button(first, 'Update preset').press('Enter')
    // Simulate a completed write whose cross-tab notification has not arrived.
    await page.evaluate(async (id) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('sigil-style-presets', 1)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('presets', 'readwrite')
          const request = tx.objectStore('presets').openCursor()
          request.onsuccess = () => {
            const cursor = request.result
            if (!cursor) return tx.abort()
            const value = cursor.value
            if (value.id !== id) return cursor.continue()
            cursor.update({ ...value, values: { ...value.values, 'font-size': '44px' } })
          }
          tx.oncomplete = () => resolve()
          tx.onabort = () => reject(tx.error ?? new Error('Test preset no longer exists'))
        })
      } finally {
        db.close()
      }
    }, id)
    await expect(library(first).locator('.sigil-preset-update-versions dd')).toHaveText([
      '42px',
      '38px',
    ])
    await button(first, 'Save update').press('Enter')
    await expect(
      library(first).getByText(/This preset changed\. Review the latest version/),
    ).toBeVisible()
    await button(first, 'Update preset').press('Enter')
    await expect(library(first).locator('.sigil-preset-update-versions dd')).toHaveText([
      '44px',
      '38px',
    ])
    await button(first, 'Cancel').press('Enter')
    await expect(frame(page).getByRole('heading', { name: 'Workshop agenda' })).toHaveCSS(
      'font-size',
      '38px',
    )
    await expect(frame(other).getByRole('heading', { name: 'Workshop agenda' })).toHaveCSS(
      'font-size',
      '42px',
    )
    expect(errors.flat()).toEqual([])
  } finally {
    await other.close()
  }
})

test.describe('320px 樣式預設更新', () => {
  test.use({ viewport: { width: 320, height: 812 }, hasTouch: true })

  test('合併宣告或預覽取代後，可沿用釘選捷徑載入新版', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await openDraft(page, brand)
    await selectStyle(page, '秋季工作坊', '秋季入場證', true)
    await button(page, '複製樣式').tap()
    const range = button(page, '套用範圍')
    if ((await range.getAttribute('aria-expanded')) === 'false') await range.tap()
    const declarations = page.locator('.sigil-style-transfer-declarations')
    await declarations.locator('summary').tap()
    for (const property of ['color', 'border-radius', 'font-size', 'padding'])
      await declarations.getByRole('checkbox', { name: property, exact: true }).uncheck()
    await openLibrary(page)
    const library = page.locator('.sigil-preset-library')
    await library.locator('input[type="file"]').setInputFiles({
      name: 'card.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          format: 'sigil-style-preset',
          version: 1,
          name: presetName,
          device: 'desktop',
          values: { 'background-color': '#667777', 'border-radius': '5px', padding: '12px' },
        }),
      ),
    })
    await button(library, '核對後儲存').tap()
    const stored = library.getByRole('combobox', { name: '已儲存的預設', exact: true })
    await expect(stored.locator('option:checked')).toHaveText(presetName)
    const originalId = await stored.inputValue()
    await button(library, '釘選預設').tap()
    await expect(button(library, '取消釘選')).toBeEnabled()
    await button(library, '更新預設').tap()
    const mode = library.getByRole('combobox', { name: '更新方式', exact: true })
    const before = library.locator('.sigil-preset-update-versions details').first()
    const after = library.locator('.sigil-preset-update-versions details').last()
    await expect(mode).toBeFocused()
    await expect(before.locator('dd')).toHaveText(['#667777', '5px', '12px'])
    await expect(after.locator('dd')).toHaveText(['5px', '12px', '#234e52'])
    await mode.selectOption('replace')
    await expect(after.locator('dd')).toHaveText(['#234e52'])
    await expect(after.locator('summary')).toHaveText('更新後 · 手機')
    await expect(library.getByText(/移除 2 項/)).toBeVisible()
    if (info.project.name === 'chromium') {
      await mode.scrollIntoViewIfNeeded()
      await page.screenshot({
        path: info.outputPath('preset-update-review-320.png'),
        animations: 'disabled',
      })
    }
    await button(library, '取消').tap()
    await expect(button(library, '更新預設')).toBeFocused()
    await button(library, '更新預設').tap()
    await expect(mode).toHaveValue('merge')
    await expect(before.locator('dd').first()).toHaveText('#667777')
    await button(library, '儲存更新').tap()
    await expect(library.getByText(`已更新「${presetName}」。`, { exact: true })).toBeVisible()
    await expect(stored).toHaveValue(originalId)
    await expect(button(library, `載入「${presetName}」`)).toBeEnabled()
    await expect(frame(page).locator('[data-sigil-id="admission"]')).toHaveCSS(
      'border-radius',
      '14px',
    )

    await openDraft(page, spring)
    await selectStyle(page, '春季工作坊', '上午入場證', true)
    await openLibrary(page)
    await button(library, `載入「${presetName}」`).tap()
    const target = frame(page).locator('[data-sigil-id="admission"]')
    await expect(target).toHaveCSS('background-color', original)
    await button(page, '套用樣式').tap()
    await expect(target).toHaveCSS('background-color', background)
    await expect(target).toHaveCSS('border-radius', '5px')
    await expect(target).toHaveCSS('padding-top', '12px')
    expect(errors).toEqual([])
  })
})

test('匯出單一外觀預設，在另一個瀏覽器工作區核對、改名後套用', async ({ page, browser }, info) => {
  await page.setViewportSize({ width: 1420, height: 878 })
  const errors = await prepareDemo(page)
  await openDraft(page, brand)
  await selectStyle(page, '秋季工作坊', '秋季入場證')
  await button(page, '複製樣式').click()
  await button(page, '套用範圍').click()
  for (const group of ['文字排版', '內外距'])
    await page.getByRole('checkbox', { name: group, exact: true }).uncheck()
  await openLibrary(page)
  const source = page.locator('.sigil-preset-library')
  await button(source, '儲存為預設').click()
  await source.getByRole('textbox', { name: '預設名稱' }).fill(presetName)
  await button(source, '儲存預設').click()
  const ready = button(source, '匯出預設')
  await expect(ready).toBeEnabled()
  const pending = page.waitForEvent('download')
  await ready.click()
  const download = await pending
  expect(download.suggestedFilename()).toBe(`sigil-${presetName}.json`)
  const file = info.outputPath('style-preset.json')
  await download.saveAs(file)
  const exported = JSON.parse(await readFile(file, 'utf8'))
  expect(exported).toEqual({
    format: 'sigil-style-preset',
    version: 1,
    name: presetName,
    device: 'desktop',
    values: appearance,
  })

  const context = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    viewport: { width: 320, height: 812 },
    hasTouch: true,
  })
  try {
    const target = await context.newPage()
    const destinationErrors = await prepareDemo(target)
    await openDraft(target, spring)
    await selectStyle(target, '春季工作坊', '上午入場證', true)
    await openLibrary(target)
    const library = target.locator('.sigil-preset-library')
    const color = frame(target).locator('[data-sigil-id="admission"]')
    const importButton = button(library, '匯入預設')
    const save = button(library, '核對後儲存')
    const name = library.getByRole('textbox', { name: '預設名稱' })
    const stored = library.getByRole('combobox', { name: '已儲存的預設' })
    const form = library.locator('.sigil-preset-editor')
    async function choose(input: Parameters<Locator['setInputFiles']>[0]) {
      const chooser = target.waitForEvent('filechooser')
      await importButton.tap()
      await (await chooser).setFiles(input)
    }
    await choose({
      name: 'unsupported.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ ...exported, version: 2 })),
    })
    await expect(library.getByRole('status')).toContainText('此檔案的樣式預設版本不受支援。')
    await expect(save).toBeHidden()
    await expect(stored).toBeHidden()
    await choose({
      name: 'invalid.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({ ...exported, values: { color: 'red; background: blue' } }),
      ),
    })
    await expect(library.getByRole('status')).toContainText('無法讀取此預設')
    await expect(save).toBeHidden()
    await choose(file)
    await expect(name).toHaveValue(presetName)
    await expect(form.getByText('桌面 · 外觀', { exact: true })).toBeVisible()
    await expect(form.locator('dt')).toHaveText(Object.keys(appearance))
    await expect(form.locator('dd')).toHaveText(Object.values(appearance))
    await expect(color).toHaveCSS('background-color', original)
    await button(form, '取消').tap()
    await expect(stored).toBeHidden()

    await choose(file)
    await expect(name).toHaveValue(presetName)
    await capture(info, target, 'preset-import-review-320')
    await save.tap()
    await expect(stored.locator('option:checked')).toHaveText(presetName)
    await expect(library.getByRole('status')).toContainText(`已匯入預設「${presetName}」`)
    await expect(color).toHaveCSS('background-color', original)
    await choose(file)
    await save.tap()
    await expect(library.getByRole('status')).toContainText('已有相同名稱')
    await expect(form.locator('dd')).toHaveText(Object.values(appearance))
    const renamed = '讀者入場配色'
    await name.fill(renamed)
    await save.tap()
    await expect(stored.locator('option:checked')).toHaveText(renamed)
    await expect(stored.getByRole('option', { name: presetName, exact: true })).toHaveCount(1)
    await expect(stored.locator('option')).toHaveCount(2)
    await button(library, '載入預設').tap()
    await expect(color).toHaveCSS('background-color', original)
    await button(target, '套用樣式').tap()
    await expect(color).toHaveCSS('background-color', background)
    await expect(color).toHaveCSS('font-size', '19px')
    await expect(color).toHaveText('初學者場次')
    expect(destinationErrors).toEqual([])
  } finally {
    await context.close()
  }
  expect(errors).toEqual([])
})

test('匯出預設組合，跨工作區核對並處理同名預設', async ({ page, browser }, info) => {
  const sourceErrors = await prepareDemo(page)
  await openDraft(page, brand)
  await selectStyle(page, '秋季工作坊', '秋季入場證')
  await openLibrary(page)
  type Preset = {
    name: string
    device: 'desktop' | 'tablet' | 'mobile'
    values: Record<string, string>
  }
  const color: Preset = { name: 'A 入口色票', device: 'desktop', values: appearance }
  const radius: Preset = {
    name: 'B 入口圓角',
    device: 'desktop',
    values: { 'border-radius': '18px' },
  }
  const padding: Preset = { name: 'C 入口留白', device: 'tablet', values: { padding: '20px' } }
  const footer: Preset = {
    name: 'D 頁尾背景',
    device: 'desktop',
    values: { 'background-color': '#443366' },
  }
  const library = (current: Page) => current.locator('.sigil-preset-library')
  const fileField = (current: Page) => library(current).locator('input[type="file"]')
  const stored = (current: Page) => library(current).getByRole('combobox', { name: '已儲存的預設' })
  async function savePreset(current: Page, preset: Preset, touch = false) {
    await fileField(current).setInputFiles({
      name: 'preset.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ format: 'sigil-style-preset', version: 1, ...preset })),
    })
    const save = button(library(current), '核對後儲存')
    if (touch) await save.tap()
    else await save.click()
    await expect(stored(current).locator('option:checked')).toHaveText(preset.name)
  }
  for (const preset of [color, radius, padding, footer]) await savePreset(page, preset)
  async function downloadCollection(label: string, filename: string, presets: Preset[]) {
    const pending = page.waitForEvent('download')
    await button(library(page), label).click()
    const download = await pending
    expect(download.suggestedFilename()).toBe('sigil-style-presets.json')
    const path = info.outputPath(filename)
    await download.saveAs(path)
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({
      format: 'sigil-style-preset-collection',
      version: 1,
      presets,
    })
    return path
  }
  await downloadCollection('匯出全部預設', 'all.json', [color, radius, padding, footer])
  await library(page).getByRole('searchbox', { name: '搜尋預設' }).fill('入口')
  const path = await downloadCollection('匯出搜尋結果', 'entrance.json', [color, radius, padding])

  const context = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    viewport: { width: 320, height: 812 },
    hasTouch: true,
  })
  try {
    const target = await context.newPage()
    const errors = await prepareDemo(target)
    await openDraft(target, spring)
    await selectStyle(target, '春季工作坊', '上午入場證', true)
    await button(target, '樣式預設').tap()
    await savePreset(target, { ...color, values: { color: 'navy' } }, true)
    await fileField(target).setInputFiles(path)
    const review = library(target).locator('.sigil-preset-collection')
    const check = (name: string) => review.getByRole('checkbox', { name, exact: true })
    const confirm = button(library(target), '匯入所選預設')
    await expect(library(target).getByText('核對預設組合', { exact: true })).toBeFocused()
    await expect(check(color.name)).toBeDisabled()
    await expect(check(radius.name)).toBeChecked()
    await check(padding.name).uncheck()
    await expect(review.getByText('已選 1 個，全部 3 個 · 略過 1 個同名預設')).toBeVisible()
    await check('選取所有可匯入的預設').check()
    await expect(check(padding.name)).toBeChecked()
    await expect(confirm).toBeEnabled()
    if (info.project.name === 'chromium') {
      await confirm.scrollIntoViewIfNeeded()
      await target.screenshot({ path: info.outputPath('preset-collection-320.png') })
    }
    expect(await target.evaluate(() => document.documentElement.scrollWidth)).toBe(320)

    // A storage writer commits the second selection before this panel receives an update.
    await target.evaluate(
      ({ name, device }) =>
        new Promise<void>((resolve, reject) => {
          const request = indexedDB.open('sigil-style-presets')
          request.onerror = () => reject(request.error)
          request.onsuccess = () => {
            const db = request.result
            const transaction = db.transaction('presets', 'readwrite')
            transaction.oncomplete = () => {
              db.close()
              resolve()
            }
            transaction.onabort = () => {
              db.close()
              reject(transaction.error)
            }
            const store = transaction.objectStore('presets')
            const existing = store.getAll()
            existing.onsuccess = () => {
              const scope = existing.result[0]?.scope
              if (typeof scope !== 'string') return transaction.abort()
              store.add({
                id: 'concurrent-preset',
                scope,
                name,
                nameKey: name.normalize('NFKC').toLowerCase(),
                device,
                values: { padding: '44px' },
              })
            }
          }
        }),
      padding,
    )
    await confirm.tap()
    await expect(library(target).getByRole('status')).toContainText('請重新核對要匯入的項目')
    await expect(check(padding.name)).toBeDisabled()
    await expect(check(radius.name)).toBeChecked()
    await expect(review.getByText('已選 1 個，全部 3 個 · 略過 2 個同名預設')).toBeVisible()
    await confirm.tap()
    await expect(library(target).getByRole('status')).toContainText('已匯入 1 個預設')
    await expect(stored(target).locator('option')).toHaveText([
      color.name,
      radius.name,
      padding.name,
    ])
    await expect(stored(target).locator('option:checked')).toHaveText(radius.name)
    const morning = frame(target).locator('[data-sigil-id="admission"]')
    await expect(morning).toHaveCSS('background-color', original)
    await expect(morning).toHaveCSS('border-radius', '3px')
    await button(library(target), '載入預設').tap()
    await button(target, '套用樣式').tap()
    await expect(morning).toHaveCSS('border-radius', '18px')
    await expect(morning).toHaveCSS('background-color', original)
    expect(errors).toEqual([])
    expect(sourceErrors).toEqual([])
  } finally {
    await context.close()
  }
})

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

test('SDK 在同一預覽切換候選預設，套用目前選項並保留原本複製的宣告', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  const settings = await prepareSdkLibrary(page)
  const title = frame(page).getByRole('heading', { name: 'Workshop agenda', exact: true })
  const before = await title.evaluate((node) => getComputedStyle(node).backgroundColor)
  const originalColor = await title.evaluate((node) => getComputedStyle(node).color)
  const engineState = () =>
    page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
      return { document: engine.toJSON(), history: engine.getHistory().entries.length }
    })
  const originalState = await engineState()
  const library = settings.locator('.sigil-preset-library')
  const previousCopy = settings.locator('.sigil-style-transfer-source')
  const previousCopyText = await previousCopy.textContent()
  const scope = settings.locator('[data-style-transfer="scope"]')
  if ((await scope.getAttribute('aria-expanded')) === 'false') await scope.press('Enter')
  const declarations = settings.locator('.sigil-style-transfer-declarations')
  await declarations.locator('summary').press('Enter')
  const fontSize = declarations.getByRole('checkbox', { name: 'font-size', exact: true })
  await fontSize.uncheck()
  const stored = library.getByRole('combobox', { name: 'Saved presets' })
  const candidates = [
    { name: 'Agenda highlight', values: appearance },
    { name: 'Agenda dusk', values: { 'background-color': '#71464a', 'border-radius': '26px' } },
    { name: 'Alternate card', values: { 'background-color': '#ffba90' } },
  ]
  for (const candidate of candidates) {
    await library.locator('input[type="file"]').setInputFiles({
      name: 'style-preset.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          format: 'sigil-style-preset',
          version: 1,
          device: 'desktop',
          ...candidate,
        }),
      ),
    })
    await button(library, 'Save imported preset').press('Enter')
    await expect(stored.locator('option:checked')).toHaveText(candidate.name)
  }
  const query = library.getByRole('searchbox', { name: 'Search presets', exact: true })
  await query.fill('agenda')
  await stored.selectOption({ label: 'Agenda highlight' })
  const show = button(library, 'Preview preset')
  await show.press('Enter')
  const preview = page.getByRole('dialog', { name: 'Preview style application', exact: true })
  const choose = preview.getByRole('combobox', { name: 'Switch preset', exact: true })
  const compareWith = preview.getByRole('combobox', { name: 'Compare with', exact: true })
  await expect(choose.locator('option:checked')).toHaveText(/Agenda highlight/)
  await expect(choose.getByRole('option')).toHaveCount(2)
  await expect(compareWith.locator('option:checked')).toHaveText('Current styles')
  await previewBackground(preview, 'heading').toBe(background)
  await button(preview, 'Before').press('Enter')
  await previewBackground(preview, 'heading').toBe(before)
  await expect(title).toHaveCSS('background-color', before)
  await preview.locator('.sigil-viewport-width-trigger').press('Enter')
  const width = page
    .getByRole('dialog', { name: 'Preview width', exact: true })
    .getByRole('spinbutton')
  await width.fill('420')
  await width.press('Enter')
  await expect(preview.locator('iframe')).toHaveCSS('width', '420px')
  await button(preview, 'After').press('Enter')
  await previewBackground(preview, 'heading').toBe(background)
  const both = button(preview, 'Compare both')
  await both.press('Enter')
  const originalHeading = preview
    .frameLocator('iframe')
    .first()
    .locator('[data-sigil-id="heading"]')
  const draftHeading = preview.frameLocator('iframe').last().locator('[data-sigil-id="heading"]')
  await expect(draftHeading).toHaveCSS('background-color', background)
  await choose.focus()
  await choose.selectOption({ label: 'Agenda dusk · Desktop' })
  await expect(choose).toBeFocused()
  await expect(both).toHaveAttribute('aria-pressed', 'true')
  await expect(preview.locator('iframe').first()).toHaveCSS('width', '420px')
  await expect(preview.locator('iframe').last()).toHaveCSS('width', '420px')
  await expect(preview.getByRole('combobox', { name: 'Preview device' })).toHaveValue('mobile')
  await expect(originalHeading).toHaveCSS('background-color', before)
  const dusk = 'rgb(113, 70, 74)'
  await expect(draftHeading).toHaveCSS('background-color', dusk)
  await compareWith.selectOption({ label: 'Agenda highlight · Desktop' })
  await expect(both).toHaveAttribute('aria-pressed', 'true')
  await expect(preview.locator('iframe').first()).toHaveAttribute('title', 'Agenda highlight')
  await expect(preview.locator('iframe').last()).toHaveAttribute('title', 'Agenda dusk')
  await expect(preview.locator('iframe').last()).toHaveCSS('width', '420px')
  await expect(originalHeading).toHaveCSS('background-color', background)
  await expect(draftHeading).toHaveCSS('background-color', dusk)
  await button(preview, 'Style differences').press('Enter')
  const differences = preview.getByRole('region', { name: 'Style differences' })
  await expect(differences.getByRole('columnheader', { name: 'Agenda highlight' })).toBeVisible()
  await expect(differences.getByRole('columnheader', { name: 'Agenda dusk' })).toBeVisible()
  await expect(differences.getByRole('rowheader', { name: 'color', exact: true })).toBeVisible()
  await button(preview, 'Close style differences').press('Enter')
  await button(preview, 'Overlay comparison').press('Enter')
  const divider = preview.getByRole('slider', { name: 'Overlay divider position' })
  await divider.press('ArrowRight')
  await expect(divider).toHaveAttribute('aria-valuetext', 'Agenda highlight 51%, Agenda dusk 49%')
  await choose.selectOption({ label: 'Agenda highlight · Desktop' })
  await expect(compareWith.locator('option:checked')).toHaveText(/Agenda dusk/)
  await expect(divider).toHaveAttribute('aria-valuetext', 'Agenda dusk 51%, Agenda highlight 49%')
  await expect(originalHeading).toHaveCSS('background-color', dusk)
  await expect(draftHeading).toHaveCSS('background-color', background)
  await expect(title).toHaveCSS('background-color', before)
  await capture(info, page, 'switch-preview-without-loading')
  await compareWith.selectOption('')
  await expect(divider).toHaveAttribute('aria-valuetext', '51% before, 49% after')
  await expect(originalHeading).toHaveCSS('background-color', before)
  await expect(draftHeading).toHaveCSS('background-color', background)
  expect(await engineState()).toEqual(originalState)
  await page.keyboard.press('Escape')
  await expect(preview).toBeHidden()
  await expect(show).toBeFocused()
  await expect(query).toHaveValue('agenda')
  await expect(stored.locator('option:checked')).toHaveText('Agenda highlight')
  await expect(previousCopy).toHaveText(previousCopyText!)
  await expect(fontSize).not.toBeChecked()

  await show.press('Enter')
  await expect(choose.locator('option:checked')).toHaveText(/Agenda highlight/)
  await choose.selectOption({ label: 'Agenda dusk · Desktop' })
  await previewBackground(preview, 'heading').toBe(dusk)
  await compareWith.selectOption({ label: 'Agenda highlight · Desktop' })
  await expect(originalHeading).toHaveCSS('background-color', background)
  await expect(draftHeading).toHaveCSS('background-color', dusk)
  const apply = button(preview, 'Apply “Agenda dusk”')
  await apply.focus()
  await page.keyboard.press('Tab')
  await expect(choose).toBeFocused()
  await apply.press('Enter')
  await expect(preview).toBeHidden()
  await expect(title).toHaveCSS('background-color', dusk)
  await expect(title).toHaveCSS('color', originalColor)
  await expect(title).toHaveCSS('border-top-left-radius', '26px')
  await expect(query).toHaveValue('agenda')
  await expect(stored.locator('option:checked')).toHaveText('Agenda dusk')
  await expect(previousCopy).toHaveText(previousCopyText!)
  await expect(fontSize).not.toBeChecked()
  await expect(show).toBeDisabled()
  await expect(show).toHaveAccessibleDescription(
    'The selected component already matches this preset.',
  )
  await expect(button(library, 'Load preset')).toBeFocused()
  expect((await engineState()).history).toBe(originalState.history + 1)
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(title).toHaveCSS('background-color', before)
  expect((await engineState()).document).toEqual(originalState.document)
  await expect(show).toBeEnabled()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, { locked: true })
  })
  await expect(show).toBeDisabled()
  await expect(show).toHaveAccessibleDescription(/Unlock the component or its container/)
  expect(errors).toEqual([])
})

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 搜尋預設' : '鍵盤搜尋預設', () => {
    test.use({ viewport: { width: touch ? 320 : 1420, height: 812 }, hasTouch: touch })
    test('依裝置與 CSS 屬性查找預設，核對後套用到畫布', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await openDraft(page, spring)
      await selectStyle(page, '春季工作坊', '上午入場證', touch)
      await use(button(page, '樣式預設'))
      const library = page.locator('.sigil-preset-library')
      const stored = library.getByRole('combobox', { name: '已儲存的預設' })
      const presets = [
        { name: '入口配色', device: 'desktop', values: appearance },
        { name: '入口配色（夜間）', device: 'desktop', values: { 'background-color': '#71464a' } },
        { name: '入口配色（手機）', device: 'mobile', values: { 'background-color': '#71464a' } },
        { name: '入口排版', device: 'desktop', values: { 'font-size': '40px' } },
      ]
      for (const preset of presets) {
        await library.locator('input[type="file"]').setInputFiles({
          name: 'style-preset.json',
          mimeType: 'application/json',
          buffer: Buffer.from(
            JSON.stringify({ format: 'sigil-style-preset', version: 1, ...preset }),
          ),
        })
        await use(button(library, '核對後儲存'))
        await expect(stored.locator('option:checked')).toHaveText(preset.name)
      }

      const query = library.getByRole('searchbox', { name: '搜尋預設' })
      await query.fill('入口 不存在')
      await expect(library.getByText('找不到符合的預設。請試試其他關鍵字。')).toBeVisible()
      await expect(stored).toBeHidden()
      if (touch) await use(button(library, '清除搜尋'))
      else await query.press('Escape')
      await expect(query).toBeFocused()
      await expect(query).toHaveValue('')
      await expect(stored.locator('option')).toHaveCount(4)
      await query.fill('入口 桌面 外觀 background-color')
      await expect(library.getByText('找到 2 個預設')).toBeVisible()
      await expect(stored.locator('option')).toHaveText([
        '選擇預設',
        '入口配色',
        '入口配色（夜間）',
      ])
      await expect(button(library, '載入預設')).toBeDisabled()
      const target = frame(page).locator('[data-sigil-id="admission"]')
      await expect(target).toHaveCSS('background-color', original)
      if (touch) {
        const clear = button(library, '清除搜尋')
        await expect(clear).toBeInViewport()
        expect(
          await clear.evaluate((el: HTMLElement) => Math.min(el.offsetWidth, el.offsetHeight)),
        ).toBeGreaterThanOrEqual(44)
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
      } else {
        await query.press('ArrowDown')
        await expect(stored).toBeFocused()
      }
      await stored.selectOption({ label: '入口配色' })
      await expect(library.getByText('桌面 · 外觀', { exact: true })).toBeVisible()
      if (touch && info.project.name === 'chromium') {
        await library.locator('input[type="search"]').scrollIntoViewIfNeeded()
        await page.screenshot({ path: info.outputPath('style-preset-search-320.png') })
      }
      const show = button(library, '預覽預設')
      await use(show)
      const preview = page.getByRole('dialog', { name: '預覽套用樣式', exact: true })
      await previewBackground(preview, 'admission').toBe(background)
      await expect(target).toHaveCSS('background-color', original)
      const choose = preview.getByRole('combobox', { name: '切換預設', exact: true })
      await expect(choose.getByRole('option')).toHaveCount(2)
      await expect(choose).toBeInViewport({ ratio: 1 })
      await choose.selectOption({ label: '入口配色（夜間） · 桌面' })
      await previewBackground(preview, 'admission').toBe('rgb(113, 70, 74)')
      const reference = preview.getByRole('combobox', { name: '對照預設', exact: true })
      await expect(reference).toBeInViewport({ ratio: 1 })
      await reference.selectOption({ label: '入口配色 · 桌面' })
      const sample = (index: number) =>
        preview.frameLocator('iframe').nth(index).locator('[data-sigil-id="admission"]')
      await expect(sample(0)).toHaveCSS('background-color', background)
      await expect(sample(1)).toHaveCSS('background-color', 'rgb(113, 70, 74)')
      await expect(button(preview, '套用「入口配色（夜間）」')).toBeInViewport({ ratio: 1 })
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('style-preset-candidates-320.png'),
          animations: 'disabled',
        })
      }
      await use(button(preview, '取消'))
      await expect(preview).toBeHidden()
      await expect(show).toBeFocused()
      await expect(query).toHaveValue('入口 桌面 外觀 background-color')
      await expect(stored.locator('option:checked')).toHaveText('入口配色')
      await expect(button(page, '套用樣式')).toBeDisabled()
      await use(button(library, '載入預設'))
      await expect(target).toHaveCSS('background-color', original)
      const apply = button(page, '套用樣式')
      await expect(apply).toBeEnabled()
      await use(apply)
      await expect(target).toHaveCSS('background-color', background)
      await expect(target).toHaveCSS('font-size', '19px')
      expect(errors).toEqual([])
    })
  })
}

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
    await button(page, '預覽套用效果').tap()
    const preview = page.getByRole('dialog', { name: '預覽套用樣式', exact: true })
    await previewBackground(preview, 'evening').toBe(background)
    await capture(info, page, 'single-preview-320')
    const apply = button(preview, '套用樣式')
    await expect(apply).toBeInViewport({ ratio: 1 })
    await apply.tap()
    await expect(preview).toBeHidden()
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
