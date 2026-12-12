import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilApp } from '@cluion/sigil-app'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode, HistoryEngine, SigilDoc } from '@cluion/sigil-core'
import { layerSearchActions, openLayerResultOptions, prepareDemo } from './demo-fixture'

// Trace snapshots would inject JavaScript into the scriptless preview.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const button = (host: Page | Locator, name: string) =>
  host.getByRole('button', { name, exact: true })
const batch = (page: Page) => button(page, '套用至多個元件')
const modal = (page: Page) => page.getByRole('dialog', { name: '批次套用樣式', exact: true })
const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const activityKey = 'sigil-demo-activity-v1'
const pigment = { 'background-color': '#254d63', color: '#ffffff', 'border-radius': '18px' }
const beforeColors = ['rgb(250, 238, 214)', 'rgb(231, 240, 237)'] as const
const brushed = 'rgb(37, 77, 99)'

test('SDK 從圖層搜尋套用已複製樣式，文件變動後可重新核對', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        {
          id: 'sample',
          type: 'section',
          name: 'Sample',
          style: { opacity: '0.8', padding: '8px 18px 14px 6px' },
        },
        ...['morning', 'evening', 'weekend'].map((id) => ({
          id,
          type: 'section',
          children: [
            {
              id: id + '-card',
              type: 'section',
              name: 'Example card',
              content: id,
              style: { padding: '4px 6px' },
            },
          ],
        })),
      ],
    })
    engine.select('sample')
  })
  const read = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
  const panel = page.locator('.sigil-layer-search')
  const query = panel.getByRole('searchbox', { name: 'Search layers' })
  const batch = layerSearchActions(page, panel, (control) => control.press('Enter'))
  await query.fill('Example card')
  await batch.trigger.press('ArrowDown')
  await expect(batch.item('Apply copied styles (3)')).toHaveCount(0)
  await batch.menu.getByRole('menuitem').first().press('Escape')
  await button(page, 'Copy styles').press('Enter')
  await batch.choose('Apply copied styles (3)')
  const dialog = page.getByRole('dialog', { name: 'Apply styles to search matches', exact: true })
  await expect(dialog.getByRole('checkbox', { name: 'Example card' })).toHaveCount(3)
  await expect(button(dialog, 'Apply to 3 components')).toBeEnabled()
  await button(dialog, 'Preview changes').press('Enter')
  await expect(dialog.locator('iframe')).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('evening-card', { locked: true })
  })
  await expect(dialog).toBeHidden()
  await expect(canvas(page).locator('[data-sigil-id="morning-card"]')).toHaveCSS('opacity', '1')
  const updated = await read()
  await batch.choose('Apply copied styles (2)')
  await expect(dialog.getByRole('checkbox', { name: 'Example card', checked: true })).toHaveCount(2)
  await dialog.getByRole('combobox', { name: 'Apply on devices' }).selectOption('mobile')
  await button(dialog, 'Preview changes').press('Enter')
  await button(dialog, 'Compare both').press('Enter')
  const styles = button(dialog, 'Style differences')
  await expect(styles).toBeEnabled()
  await styles.press('Enter')
  const differences = dialog.getByRole('region', { name: 'Style differences', exact: true })
  await expect(differences.getByRole('row', { name: /^padding-top/ }).getByRole('cell')).toHaveText(
    ['4px', '8px'],
  )
  await expect(differences.getByRole('row', { name: /^padding-left/ })).toHaveCount(0)
  const previewDevice = dialog.getByRole('combobox', { name: 'Preview device' })
  await previewDevice.selectOption('desktop')
  await expect(differences.getByRole('status')).toHaveText('Style values match at this width.')
  expect(await read()).toEqual(updated)
  await button(dialog, 'Apply to 2 components').press('Enter')
  await expect(dialog).toBeHidden()
  await expect(query).toHaveValue('Example card')
  await expect(batch.trigger).toBeFocused()
  await expect(panel.getByRole('status')).toContainText('Updated styles: 2')
  const expected = structuredClone(updated)
  for (const index of [1, 3]) {
    expected.root.children![index]!.children![0]!.responsiveStyles = {
      mobile: { opacity: '0.8', padding: '8px 18px 14px 6px' },
    }
  }
  expect(await read()).toEqual(expected)
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  expect(await read()).toEqual(updated)
  expect(errors).toEqual([])
})

test('SDK previews copied styles on the same component and refreshes after a live edit', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const panel = page.locator('.sigil-sdk-settings')
  const heading = canvas(page).getByRole('heading', { name: 'Workshop agenda', exact: true })
  await panel.getByRole('treeitem', { name: 'Workshop agenda', exact: true }).press('Enter')
  await page.locator('.sigil-viewport-width-trigger').press('Enter')
  const width = page.getByRole('dialog', { name: 'Canvas width', exact: true })
  await width.getByRole('spinbutton').fill('420')
  await width.getByRole('spinbutton').press('Enter')
  await expect(width).toBeHidden()
  const transfer = panel.locator('.sigil-style-transfer')
  await button(transfer, 'Copy styles').press('Enter')
  const update = (size: string) =>
    page.evaluate((size) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
      engine.update('heading', { responsiveStyles: { mobile: { 'font-size': size } } })
    }, size)
  await update('28px')
  await expect(heading).toHaveCSS('font-size', '28px')
  const inspect = button(transfer, 'Preview styles')
  await inspect.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Preview style application', exact: true })
  const iframe = dialog.locator('iframe[title="Style preview"]')
  const projectedSize = () =>
    expect.poll(() =>
      iframe.evaluate((node: HTMLIFrameElement) => {
        const title = node.contentDocument?.querySelector('[data-sigil-id="heading"]')
        return title && node.contentWindow!.getComputedStyle(title).fontSize
      }),
    )
  await projectedSize().toBe('16px')
  await expect(iframe).toHaveCSS('width', '420px')
  await expect(heading).toHaveCSS('font-size', '28px')
  await update('26px')
  await expect(dialog.getByRole('status')).toHaveText(
    'The page changed. Preview again to see the latest styles.',
  )
  await expect(iframe).toHaveCount(0)
  const apply = button(dialog, 'Apply styles')
  await expect(apply).toBeDisabled()
  const preview = button(dialog, 'Preview changes')
  await expect(preview).toBeFocused()
  await preview.press('Enter')
  await button(dialog, 'Before').press('Enter')
  await projectedSize().toBe('26px')
  await button(dialog, 'After').press('Enter')
  await projectedSize().toBe('16px')
  await apply.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(heading).toHaveCSS('font-size', '16px')
  await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
  await expect(heading).toHaveCSS('font-size', '26px')
  expect(errors).toEqual([])
})

function studioDoc(): SigilDoc {
  function card(id: string, content: string, color: string): ComponentNode {
    return {
      id,
      name: '報名卡',
      type: 'text',
      tagName: 'p',
      content,
      style: { 'background-color': color, color: '#202732', padding: '12px', 'font-size': '18px' },
      responsiveStyles: { mobile: { padding: '21px' } },
    }
  }
  return {
    version: 1,
    root: {
      id: 'workshop',
      type: 'section',
      name: '工作坊',
      children: [
        {
          id: 'brand',
          type: 'text',
          tagName: 'h1',
          name: '主視覺',
          content: '秋日版畫工作坊',
          style: { ...pigment, padding: '42px', 'font-size': '28px', 'font-weight': '700' },
        },
        {
          id: 'morning',
          type: 'section',
          name: '上午場',
          children: [card('paper', '描繪草圖', '#faeed6')],
        },
        {
          id: 'evening',
          type: 'section',
          name: '晚間場',
          children: [card('ink', '版面套印', '#e7f0ed')],
        },
        {
          id: 'staff',
          type: 'section',
          name: '內部場次',
          locked: true,
          children: [card('staff-pass', '工作人員入場', '#eeeeee')],
        },
        {
          id: 'venue',
          type: 'section',
          tagName: 'details',
          name: '場地說明',
          children: [
            { id: 'arrival', type: 'text', tagName: 'summary', content: '如何抵達？' },
            { id: 'route', type: 'text', tagName: 'p', content: '沿著側門指標入場。' },
          ],
        },
        {
          id: 'matched',
          type: 'text',
          tagName: 'p',
          name: '已套用的卡片',
          content: '現場報到',
          style: pigment,
        },
      ],
    },
  }
}

async function openStudio(page: Page, publicHost = false, initial = studioDoc()) {
  if (publicHost) {
    await page.goto('/')
    await page.evaluate((data) => localStorage.setItem('sigil-demo', JSON.stringify(data)), initial)
    await button(page, '讀 localStorage').click()
  } else {
    await page.addInitScript(
      ({ key, doc }) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(doc))
      },
      { key: activityKey, doc: initial },
    )
    await page.goto('/activity/')
  }
  await expect(canvas(page).locator('[data-sigil-id="brand"]')).toHaveText('秋日版畫工作坊')
}

async function colors(page: Page, targets = ['paper', 'ink']) {
  return Promise.all(
    targets.map((id) =>
      canvas(page)
        .locator('[data-sigil-id="' + id + '"]')
        .evaluate((node) => getComputedStyle(node).backgroundColor),
    ),
  )
}

// Read the sandboxed preview from its parent without executing code in the frame.
function readPreview(frame: Locator, selector = '[data-sigil-style-preview-target]') {
  return frame.evaluate((el: HTMLIFrameElement, selector) => {
    const win = el.contentWindow!
    const node = el.contentDocument?.querySelector(selector)
    if (!node) return null
    const rect = node.getBoundingClientRect()
    const style = getComputedStyle(node)
    return {
      width: win.innerWidth,
      id: node.getAttribute('data-sigil-id'),
      visible: rect.height > 0 && rect.bottom > 0 && rect.top < win.innerHeight,
      text: node.textContent,
      background: style.backgroundColor,
      size: style.fontSize,
      display: style.display,
      fit: style.objectFit,
      imageWidth: node.tagName === 'IMG' ? (node as HTMLImageElement).naturalWidth : 0,
    }
  }, selector)
}

async function setCanvasWidth(page: Page, value: number) {
  const control = page.locator('.sigil-viewport-width-trigger')
  if (!(await control.isVisible())) await button(page, '更多工具').click()
  await control.click()
  const field = page.getByRole('spinbutton', { name: /^(寬度（px）|Width \(px\))$/ })
  await field.fill(String(value))
  await field.press('Enter')
  await expect
    .poll(() =>
      canvas(page)
        .locator('html')
        .evaluate((el) => el.ownerDocument.defaultView!.innerWidth),
    )
    .toBe(value)
}

async function copyBrand(page: Page, touch = false) {
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  const use = async (row: Locator) => {
    if (touch) await row.tap()
    else await row.click()
  }
  if (touch) {
    await use(button(page, '圖層／設定'))
    const panel = page.locator('[data-compact-panel="settings"]')
    if (!(await tree.isVisible())) await use(button(panel, '圖層'))
  }
  const root = tree.getByRole('treeitem', { name: '工作坊', exact: true })
  if ((await root.getAttribute('aria-expanded')) === 'false') await root.press('ArrowRight')
  await use(tree.getByRole('treeitem', { name: '主視覺', exact: true }))
  await use(page.getByRole('tab', { name: '樣式', exact: true }))
  await use(button(page, '複製樣式'))
  await use(button(page, '套用範圍'))
  for (const name of ['文字排版', '內外距']) {
    const checkbox = page.getByRole('checkbox', { name, exact: true })
    if (touch) await checkbox.tap()
    else await checkbox.uncheck()
  }
}

async function capture(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('batch-styles-' + name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

for (const touch of [false, true]) {
  test.describe(touch ? '批次樣式宣告 320 px 觸控' : '批次樣式宣告鍵盤操作', () => {
    test.use({ viewport: { width: touch ? 320 : 1380, height: 812 }, hasTouch: touch })

    test('在批次視窗縮小宣告範圍並保留目標，預覽與套用使用相同宣告', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const initial = studioDoc()
      initial.root.children![1]!.children![0]!.style!.color = pigment.color
      await openStudio(page, true, initial)
      await copyBrand(page, touch)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const toggle = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      const read = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilApp }).__sigil.engine.toJSON())
      const before = await read()
      await use(batch(page))
      const dialog = modal(page)
      const search = dialog.getByRole('searchbox')
      await dialog.getByRole('combobox', { name: '套用裝置', exact: true }).selectOption('desktop')
      await search.fill('報名卡')
      await use(button(dialog, '勾選相符元件（2）'))
      await use(dialog.getByText('CSS 宣告（3/3）', { exact: true }))
      const property = (name: string) => dialog.getByRole('checkbox', { name, exact: true })
      const chosen = (id: string) =>
        dialog.locator(`[data-style-target="${id}"]`).getByRole('checkbox')
      const two = button(dialog, '套用至 2 個元件')
      const one = button(dialog, '套用至 1 個元件')
      await toggle(property('background-color'))
      await toggle(property('border-radius'))
      await expect(dialog.getByText('CSS 宣告（1/3）', { exact: true })).toBeVisible()
      await expect(chosen('paper')).toBeChecked()
      await expect(chosen('paper')).toBeDisabled()
      await expect(one).toBeEnabled()
      if (touch && info.project.name === 'chromium')
        await page.screenshot({ path: info.outputPath('batch-declarations-320.png') })

      const preview = button(dialog, '預覽變更')
      await use(preview)
      const frame = dialog.locator('iframe')
      await expect
        .poll(() => readPreview(frame))
        .toMatchObject({ id: 'ink', background: beforeColors[1] })
      await use(button(dialog, '同時對照'))
      const differences = button(dialog, '樣式差異')
      await expect(differences).toBeEnabled()
      await use(differences)
      const table = dialog.getByRole('region', { name: '樣式差異', exact: true })
      await expect(table.getByRole('row', { name: /^color/ }).getByRole('cell')).toHaveText([
        'rgb(32, 39, 50)',
        'rgb(255, 255, 255)',
      ])
      await expect(table.getByRole('row', { name: /^background-color/ })).toHaveCount(0)
      expect(await read()).toEqual(before)
      await use(button(dialog, '返回選取'))
      await expect(search).toHaveValue('報名卡')
      await expect(property('background-color')).not.toBeChecked()
      await toggle(property('border-radius'))
      await expect(two).toBeEnabled()
      await toggle(property('border-radius'))
      await toggle(property('color'))
      await expect(preview).toBeDisabled()
      await expect(dialog.getByText('CSS 宣告（0/3）', { exact: true })).toBeVisible()
      await toggle(property('color'))
      await use(button(dialog, '查看已選（2）'))
      await dialog.getByRole('searchbox', { name: '搜尋已選元件' }).fill('上午場')
      await use(button(dialog, '取消勾選相符元件（1）'))
      await dialog.getByRole('searchbox', { name: '搜尋已選元件' }).fill('')
      await toggle(property('border-radius'))
      await expect(chosen('paper')).toHaveCount(0)
      await expect(one).toBeEnabled()
      await use(one)
      await expect(dialog).toBeHidden()
      const expected = structuredClone(before)
      Object.assign(expected.root.children![2]!.children![0]!.style!, {
        color: pigment.color,
        'border-radius': pigment['border-radius'],
      })
      expect(await read()).toEqual(expected)
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilApp<HistoryEngine> }).__sigil.engine.undo(),
      )
      expect(await read()).toEqual(before)
      await use(batch(page))
      await expect(dialog.getByText('CSS 宣告（3/3）', { exact: true })).toBeVisible()
      await use(button(dialog, '取消'))
      if (touch) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
      expect(errors).toEqual([])
    })
  })
}

test('Studio 依路徑挑選兩張同名卡，以手機外觀一次套用、復原並儲存', async ({ page }, info) => {
  await page.setViewportSize({ width: 1420, height: 880 })
  const errors = await prepareDemo(page)
  await openStudio(page)
  await copyBrand(page)
  await button(page, '手機').click()
  await button(page, '預覽').click()
  const disclosure = canvas(page).locator('details[data-sigil-id="venue"]')
  await disclosure.locator('summary').click()
  await expect(disclosure).toHaveJSProperty('open', true)
  await button(page, '編輯').click()
  const cardElement = await canvas(page).locator('[data-sigil-id="paper"]').elementHandle()
  const disclosureElement = await disclosure.elementHandle()
  async function expectSameCanvasElements() {
    expect(
      await cardElement!.evaluate(
        (el) => el.isConnected && el === el.ownerDocument.querySelector('[data-sigil-id="paper"]'),
      ),
    ).toBe(true)
    expect(
      await disclosureElement!.evaluate(
        (el) =>
          el.isConnected && el === el.ownerDocument.querySelector('details[data-sigil-id="venue"]'),
      ),
    ).toBe(true)
    await expect(disclosure).toHaveJSProperty('open', true)
  }
  await expectSameCanvasElements()
  const open = batch(page)
  await open.press('Enter')
  const dialog = modal(page),
    search = dialog.getByRole('searchbox')
  const row = (path: string) =>
    dialog
      .locator('[data-style-target]')
      .filter({ hasText: path })
      .getByRole('checkbox', { name: '報名卡', exact: true })
  await expect(search).toBeFocused()
  await expect(dialog.getByRole('checkbox', { name: '主視覺', exact: true })).toBeDisabled()
  await expect(row('內部場次')).toBeDisabled()
  await expect(dialog.getByRole('checkbox', { name: '已套用的卡片', exact: true })).toBeDisabled()
  await search.fill('上午場')
  await row('上午場').check()
  await search.fill('晚間場')
  await row('晚間場').press('Space')
  await expect(row('晚間場')).toBeChecked()
  await button(dialog, '查看已選（2）').press('Enter')
  await expect(dialog.getByRole('searchbox', { name: '搜尋已選元件' })).toBeFocused()
  await expect(dialog.getByRole('checkbox', { name: '報名卡', exact: true })).toHaveCount(2)
  await expect(row('上午場')).toBeChecked()
  await expect(row('晚間場')).toBeChecked()
  await capture(page, info, 'studio')
  await button(dialog, '查看已選（2）').click()
  await expect(search).toHaveValue('晚間場')
  await expect(search).toBeFocused()
  await button(dialog, '預覽變更').click()
  await expect
    .poll(() => readPreview(dialog.locator('iframe'), '[data-sigil-id="paper"]'))
    .toMatchObject({ background: brushed })
  await expectSameCanvasElements()
  await button(dialog, '套用至 2 個元件').press('Enter')
  await expect(dialog).toBeHidden()
  const focusAfterApply = await page.evaluate(() => {
    const el = document.activeElement
    return {
      tag: el?.localName,
      role: el?.getAttribute('role'),
      label: el?.getAttribute('aria-label'),
      className: el?.className,
    }
  })
  await expect(open, JSON.stringify(focusAfterApply)).toBeFocused()
  await expectSameCanvasElements()
  expect(await colors(page)).toEqual([brushed, brushed])
  for (const [id, title] of [
    ['paper', '描繪草圖'],
    ['ink', '版面套印'],
  ]) {
    const item = canvas(page).locator('[data-sigil-id="' + id + '"]')
    await expect(item).toHaveCSS('padding-top', '21px')
    await expect(item).toHaveCSS('font-size', '18px')
    await expect(item).toHaveText(title!)
  }
  await button(page, '復原').click()
  await expectSameCanvasElements()
  expect(await colors(page)).toEqual(beforeColors)
  await expect(button(page, '復原')).toBeDisabled()
  await button(page, '重做').click()
  await expectSameCanvasElements()
  expect(await colors(page)).toEqual([brushed, brushed])
  await button(page, '桌面').click()
  expect(await colors(page)).toEqual(beforeColors)
  await button(page, '手機').click()
  await button(page, '預覽').click()
  expect(await colors(page)).toEqual([brushed, brushed])
  await button(page, '編輯').click()
  await button(page, '存檔').click()
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!) as SigilDoc,
    activityKey,
  )
  const expected = studioDoc()
  for (const parent of expected.root.children!.filter((child) =>
    ['morning', 'evening'].includes(child.id),
  )) {
    parent.children![0]!.responsiveStyles = { mobile: { padding: '21px', ...pigment } }
  }
  expect(stored.root).toEqual(expected.root)
  await page.reload()
  await button(page, '手機').click()
  expect(await colors(page)).toEqual([brushed, brushed])
  expect(errors).toEqual([])
  await info.attach('mobile-transfers', {
    body: JSON.stringify(
      stored.root
        .children!.filter((child) => child.id === 'morning' || child.id === 'evening')
        .map((parent) => parent.children![0]),
    ),
    contentType: 'application/json',
  })
})

test('活動頁可依自訂手機寬度預覽套用前後，確認才改動原畫布', async ({ page }, info) => {
  await page.setViewportSize({ width: 1420, height: 880 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  for (const name of ['活動頁', '主視覺', '活動簡介']) {
    const item = tree.getByRole('treeitem', { name, exact: true })
    if ((await item.getAttribute('aria-expanded')) === 'false') await item.press('ArrowRight')
  }
  await tree.getByRole('treeitem', { name: '主要行動', exact: true }).click()
  await page.getByRole('tab', { name: '樣式', exact: true }).click()
  await button(page, '複製樣式').click()
  await button(page, '套用範圍').click()
  for (const name of ['文字排版', '內外距', '版面配置'])
    await page.getByRole('checkbox', { name, exact: true }).uncheck()
  await setCanvasWidth(page, 452)
  const photo = canvas(page).locator('[data-sigil-id="activity-image"]')
  await expect(photo).toHaveJSProperty('complete', true)
  const liveFrame = page.locator('.sigil-canvas-iframe')
  const originalPhoto = await liveFrame.evaluateHandle((el: HTMLIFrameElement) =>
    el.contentDocument!.querySelector('[data-sigil-id="activity-image"]'),
  )
  const picture = '[data-sigil-id="activity-image"]',
    card = '#event-info'
  const ids = ['activity-image', 'activity-info']
  const original = await colors(page, ids)
  const initialStore = await page.evaluate((key) => localStorage.getItem(key), activityKey)
  await batch(page).press('Enter')
  const dialog = modal(page),
    search = dialog.getByRole('searchbox')
  const preview = button(dialog, '預覽變更')
  await expect(preview).toBeDisabled()
  for (const name of ['活動圖片', '活動資訊']) {
    await search.fill(name)
    await dialog.getByRole('checkbox', { name, exact: true }).check()
  }
  await preview.press('Enter')
  const frame = dialog.locator('iframe')
  const location = dialog.locator('.sigil-style-preview-location')
  await expect(button(dialog, '套用後')).toHaveAttribute('aria-pressed', 'true')
  const updatedColor = 'rgb(36, 62, 131)'
  await expect
    .poll(() => readPreview(frame, picture))
    .toMatchObject({
      width: 452,
      background: updatedColor,
      fit: 'cover',
    })
  await expect.poll(async () => (await readPreview(frame, picture))?.imageWidth).toBeGreaterThan(0)
  await expect
    .poll(() => readPreview(frame, card))
    .toMatchObject({ background: updatedColor, display: 'grid' })
  const first = (await readPreview(frame))!.id
  await expect(location).toContainText(first === ids[0] ? '活動圖片' : '活動資訊')
  const firstElement = await frame.evaluateHandle((el: HTMLIFrameElement) =>
    el.contentDocument!.querySelector('[data-sigil-style-preview-target]')!,
  )
  await button(dialog, '套用前').press('Enter')
  await expect.poll(() => readPreview(frame, picture)).toMatchObject({ background: original[0] })
  await expect.poll(() => readPreview(frame, card)).toMatchObject({ background: original[1] })
  await button(dialog, '套用後').press('Enter')
  expect(
    await frame.evaluate(
      (el: HTMLIFrameElement, original) =>
        el.contentDocument!.querySelector('[data-sigil-style-preview-target]') === original,
      firstElement,
    ),
  ).toBe(true)
  await firstElement.dispose()
  await button(dialog, '下一個元件').press('Enter')
  const second = (await readPreview(frame))!.id
  expect(new Set([first, second])).toEqual(new Set(ids))
  await expect(location).toContainText(second === ids[0] ? '活動圖片' : '活動資訊')
  await expect.poll(() => readPreview(frame)).toMatchObject({ id: second, visible: true })
  await capture(page, info, 'preview-studio')
  if (info.project.name === 'chromium') {
    await button(dialog, '套用前').press('Enter')
    await expect.poll(() => readPreview(frame, card)).toMatchObject({ background: original[1] })
    await capture(page, info, 'preview-studio-before')
    await button(dialog, '套用後').press('Enter')
  }
  await button(dialog, '上一個元件').press('Enter')
  await expect.poll(() => readPreview(frame)).toMatchObject({ id: first, visible: true })
  expect(await colors(page, ids)).toEqual(original)
  expect(await page.evaluate((key) => localStorage.getItem(key), activityKey)).toBe(initialStore)
  await page.keyboard.press('Escape')
  await expect(dialog.locator('iframe')).toHaveCount(0)
  await expect(preview).toBeFocused()
  await expect(search).toHaveValue('活動資訊')
  await expect(dialog.getByRole('checkbox', { name: '活動資訊', exact: true })).toBeChecked()
  await expect(button(dialog, '套用至 2 個元件')).toBeEnabled()
  await preview.press('Enter')
  await button(dialog, '套用至 2 個元件').press('Enter')
  await expect(dialog).toBeHidden()
  expect(await colors(page, ids)).toEqual([updatedColor, updatedColor])
  expect(
    await liveFrame.evaluate(
      (el: HTMLIFrameElement, original) =>
        el.contentDocument!.querySelector('[data-sigil-id="activity-image"]') === original,
      originalPhoto,
    ),
  ).toBe(true)
  await originalPhoto.dispose()
  await button(page, '復原').click()
  expect(await colors(page, ids)).toEqual(original)
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  await button(page, '桌面').click()
  expect(await colors(page, ids)).toEqual(original)
  expect(errors).toEqual([])
})

test('宿主在預覽期間鎖住一組卡片，只能套用其餘可修改目標', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 820 })
  const errors = await prepareDemo(page)
  await openStudio(page, true)
  await copyBrand(page)
  await batch(page).click()
  const dialog = modal(page)
  await dialog.getByRole('searchbox').fill('報名卡')
  await button(dialog, '勾選相符元件（2）').click()
  await expect(button(dialog, '套用至 2 個元件')).toBeEnabled()
  const model = () =>
    page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilApp }).__sigil
      return {
        doc: engine.toJSON(),
        undo: engine.canUndo(),
        redo: engine.canRedo(),
        selected: engine.getSelection(),
      }
    })
  const initial = await model()
  await button(dialog, '預覽變更').click()
  const frame = dialog.locator('iframe')
  await expect
    .poll(() => readPreview(frame, '[data-sigil-id="ink"]'))
    .toMatchObject({ background: brushed })
  expect(await model()).toEqual(initial)
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilApp }).__sigil.engine.update('evening', { locked: true }),
  )
  await expect(dialog.locator('iframe')).toHaveCount(0)
  await expect(
    dialog
      .locator('[data-style-target]')
      .filter({ hasText: '晚間場' })
      .getByRole('checkbox', { name: '報名卡', exact: true }),
  ).toBeDisabled()
  await button(dialog, '套用至 1 個元件').click()
  await expect(page.locator('.sigil-style-transfer-status')).toContainText('套用至 1 個元件')
  expect(await colors(page)).toEqual([brushed, beforeColors[1]])
  await button(page, '復原').click()
  expect(await colors(page)).toEqual(beforeColors)
  const group = await page.evaluate(() =>
    (window as unknown as { __sigil: SigilApp }).__sigil.engine
      .getTree()
      .children!.find((child) => child.id === 'evening')!,
  )
  expect(group.locked).toBe(true)
  await batch(page).click()
  await expect(dialog).toBeVisible()
  const host = page.locator('.sigil-app')
  await host.evaluate((node: HTMLElement) => {
    node.hidden = true
  })
  await expect(page.locator('dialog.sigil-style-target-dialog')).toHaveCount(0)
  await host.evaluate((node: HTMLElement) => {
    node.hidden = false
  })
  await batch(page).click()
  await expect(dialog).toBeVisible()
  await button(dialog, '取消').click()
  expect(errors).toEqual([])
})

test('切換大幅改變版面的樣式時仍可看到選取的場次，隱藏元件會說明原因', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await prepareDemo(page)
  const agenda: ComponentNode = {
    id: 'agenda',
    type: 'section',
    name: '活動日程',
    children: [
      {
        id: 'brand',
        type: 'text',
        tagName: 'h1',
        name: '示範標題',
        content: '秋日雙色版畫',
        style: { padding: '160px 16px', 'font-size': '48px' },
      },
      ...Array.from({ length: 9 }, (_, i) => ({
        id: 'station-' + i,
        type: 'text',
        tagName: 'p',
        name: '教學場次 ' + (i + 1),
        content: '第 ' + (i + 1) + ' 場的操作說明',
        style: { padding: '4px', 'font-size': '16px' },
        ...(i === 8 && { hiddenOn: ['mobile' as const] }),
      })),
    ],
  }
  await page.addInitScript(
    ({ key, root }) => localStorage.setItem(key, JSON.stringify({ version: 1, root })),
    { key: activityKey, root: agenda },
  )
  await page.goto('/activity/')
  await setCanvasWidth(page, 452)
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  const root = tree.getByRole('treeitem', { name: '活動日程', exact: true })
  if ((await root.getAttribute('aria-expanded')) === 'false') await root.press('ArrowRight')
  await tree.getByRole('treeitem', { name: '示範標題', exact: true }).click()
  await page.getByRole('tab', { name: '樣式', exact: true }).click()
  await button(page, '複製樣式').click()
  await batch(page).click()
  const dialog = modal(page)
  await dialog.getByRole('searchbox').fill('教學場次')
  await button(dialog, '勾選相符元件（9）').click()
  await button(dialog, '預覽變更').click()
  const frame = dialog.locator('iframe')
  await button(dialog, '套用前').click()
  for (let i = 0; i < 7; i++) await button(dialog, '下一個元件').click()
  await expect
    .poll(() => readPreview(frame))
    .toMatchObject({ id: 'station-7', size: '16px', visible: true })
  await button(dialog, '套用後').click()
  await expect
    .poll(() => readPreview(frame))
    .toMatchObject({ id: 'station-7', size: '48px', visible: true })
  await button(dialog, '套用前').click()
  await expect
    .poll(() => readPreview(frame))
    .toMatchObject({ id: 'station-7', size: '16px', visible: true })
  await button(dialog, '下一個元件').click()
  await expect(dialog.locator('.sigil-style-preview-notice')).toBeVisible()
  await expect(dialog.locator('.sigil-style-preview-location')).toContainText('教學場次 9')
  await expect.poll(() => readPreview(frame)).toBeNull()
  await button(dialog, '上一個元件').click()
  await expect(dialog.locator('.sigil-style-preview-notice')).toBeHidden()
  await expect.poll(() => readPreview(frame)).toMatchObject({ id: 'station-7', visible: true })
  await button(dialog, '取消').click()
  await expect(dialog).toBeHidden()
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test('英文 SDK 可鍵盤預覽並批次套用字級，取消保留原稿與焦點', async ({ page }, info) => {
  await page.setViewportSize({ width: 1250, height: 840 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections=1')
  await setCanvasWidth(page, 612)
  const title = canvas(page).getByRole('heading', { name: 'Workshop agenda', exact: true })
  await expect(title).toHaveCSS('font-size', '24px')
  const box = (await title.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  const settings = page.locator('.sigil-sdk-settings')
  await button(settings, 'Copy styles').press('Enter')
  const open = button(settings, 'Apply to multiple components')
  const dialog = page.getByRole('dialog', {
    name: 'Apply styles to multiple components',
    exact: true,
  })
  const search = dialog.getByRole('searchbox', { name: 'Search components' })
  const reserve = canvas(page).getByText('Reserve a place', { exact: true })
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
    engine.update('reserve-0', {
      responsiveStyles: { mobile: { 'font-size': '18px', color: '#b91c1c' } },
    })
  })
  const root = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON().root)
  const baseline = await root()
  const original = await reserve.evaluateAll((items) =>
    items.map((el) => getComputedStyle(el).fontSize),
  )
  await open.press('Enter')
  await search.fill('Reserve a place')
  await button(dialog, 'Select matches (2)').press('Enter')
  const preview = button(dialog, 'Preview changes')
  await preview.press('Enter')
  const frame = dialog.locator('iframe')
  const expectedSize = await title.evaluate((el) => getComputedStyle(el).fontSize)
  const firstReserve = '[data-sigil-id="reserve-0"]'
  await expect
    .poll(() => readPreview(frame, firstReserve))
    .toMatchObject({ width: 612, size: expectedSize })
  await button(dialog, 'Before').press('Enter')
  await expect.poll(() => readPreview(frame, firstReserve)).toMatchObject({ size: original[0] })
  await button(dialog, 'After').press('Enter')
  await expect
    .poll(() => readPreview(frame, '[data-sigil-id="reserve-1"]'))
    .toMatchObject({ size: expectedSize })
  await capture(page, info, 'preview-sdk')
  await button(dialog, 'Back to selection').press('Enter')
  await expect(preview).toBeFocused()
  await expect(search).toHaveValue('Reserve a place')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(open).toBeFocused()
  expect(
    await reserve.evaluateAll((items) => items.map((el) => getComputedStyle(el).fontSize)),
  ).toEqual(original)
  await open.press('Enter')
  await expect(button(dialog, 'Apply to 0 components')).toBeDisabled()
  await search.fill('Reserve a place')
  await button(dialog, 'Select matches (2)').press('Enter')
  await dialog
    .getByRole('combobox', { name: 'Apply on devices' })
    .selectOption('desktop+tablet+mobile')
  const impact = dialog.locator('.sigil-style-target-device-impact')
  const impactToggle = impact.locator('summary')
  await expect(impactToggle).toHaveText('Changes by device')
  await impactToggle.press('Enter')
  async function expectImpact(expected: string[]) {
    await expect(impact.getByRole('definition')).toHaveText(expected)
  }
  await expectImpact([
    'Writes to 2 components',
    '2 components inherit updates',
    'Writes to 1 component · 1 component inherits updates',
  ])
  expect(await root()).toEqual(baseline)
  await expect(button(dialog, 'Apply to 2 components')).toBeEnabled()
  await preview.press('Enter')
  await expect(impactToggle).toBeVisible()
  await expect(impact).toHaveJSProperty('open', true)
  const device = dialog.getByRole('combobox', { name: 'Preview device' })
  await expect(device).toHaveValue('tablet')
  expect(Math.round((await device.boundingBox())!.height)).toBeGreaterThanOrEqual(44)
  await expect
    .poll(() => readPreview(frame, firstReserve))
    .toMatchObject({ width: 612, size: '24px' })
  await device.selectOption('mobile')
  await expect
    .poll(() => readPreview(frame, firstReserve))
    .toMatchObject({ width: 375, size: '24px' })
  await button(dialog, 'Before').press('Enter')
  await expect.poll(() => readPreview(frame, firstReserve)).toMatchObject({ size: '18px' })
  await button(dialog, 'Next component').press('Enter')
  await button(dialog, 'Actual size').press('Enter')
  await expect.poll(() => readPreview(frame)).toMatchObject({ id: 'reserve-1' })
  const firstCheck = dialog.locator('[data-style-target="reserve-0"] input')
  const secondCheck = dialog.locator('[data-style-target="reserve-1"] input')
  const back = button(dialog, 'Back to selection')
  await back.press('Enter')
  await firstCheck.uncheck()
  await expectImpact([
    'Writes to 1 component',
    '1 component inherits updates',
    '1 component inherits updates',
  ])
  await preview.press('Enter')
  await expect(device).toHaveValue('mobile')
  await expect(button(dialog, 'Before')).toBeFocused()
  await expect(button(dialog, 'Actual size')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => readPreview(frame)).toMatchObject({ id: 'reserve-1', width: 375 })
  await back.press('Enter')
  await firstCheck.check()
  await secondCheck.uncheck()
  await preview.press('Enter')
  await expect.poll(() => readPreview(frame)).toMatchObject({ id: 'reserve-0', size: '18px' })
  await back.press('Enter')
  await secondCheck.check()
  await preview.press('Enter')
  await device.selectOption('desktop')
  await button(dialog, 'After').press('Enter')
  await expect
    .poll(() => readPreview(frame, firstReserve))
    .toMatchObject({ width: 1024, size: '24px' })
  await capture(page, info, 'preview-sdk-device-scope')
  expect(await root()).toEqual(baseline)
  await button(dialog, 'Apply to 2 components').press('Enter')
  await expect(dialog).toBeHidden()
  expect(
    await reserve.evaluateAll((items) => items.map((el) => getComputedStyle(el).fontSize)),
  ).toEqual([expectedSize, expectedSize])
  const written = (await root()).children!.filter(({ id }) => id.startsWith('reserve-'))
  expect(written.map(({ style }) => style?.['font-size'])).toEqual(['24px', '24px'])
  expect(written.map(({ responsiveStyles }) => responsiveStyles?.tablet)).toEqual([
    undefined,
    undefined,
  ])
  expect(written[0]!.responsiveStyles?.mobile).toEqual({ 'font-size': '24px', color: '#b91c1c' })
  expect(written[1]!.responsiveStyles?.mobile).toBeUndefined()
  await page.keyboard.press('ControlOrMeta+z')
  expect(await root()).toEqual(baseline)
  expect(errors).toEqual([])
})

test('搜尋超過一頁的卡片時，顯示更多與勾選全部相符元件都涵蓋後頁', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 850 })
  const errors = await prepareDemo(page)
  const doc = studioDoc()
  const cards: ComponentNode[] = Array.from({ length: 87 }, (_, index) => ({
    id: 'notice-' + index,
    type: 'text',
    name: '行前通知 ' + String(index + 1).padStart(2, '0'),
    content: '留意第 ' + (index + 1) + ' 場的報到時間',
    style: { 'background-color': '#edf3f4' },
  }))
  doc.root.children!.push({
    id: 'schedule',
    name: '完整議程',
    type: 'section',
    children: [
      ...cards.slice(0, 80),
      { id: 'hold', name: '待更新', type: 'section', children: cards.slice(80) },
    ],
  })
  await page.addInitScript(({ key, doc }) => localStorage.setItem(key, JSON.stringify(doc)), {
    key: activityKey,
    doc,
  })
  await page.goto('/activity/')
  await copyBrand(page)
  await batch(page).click()
  const dialog = modal(page),
    search = dialog.getByRole('searchbox')
  await search.fill('行前通知')
  const shown = dialog.getByRole('checkbox')
  const initial = await shown.count()
  expect(initial).toBeGreaterThan(0)
  expect(initial).toBeLessThan(cards.length)
  await button(dialog, '顯示更多元件').press('Enter')
  await expect.poll(() => shown.count()).toBeGreaterThan(initial)
  await button(dialog, '勾選相符元件（87）').press('Enter')
  const list = dialog.locator('.sigil-style-target-scroll')
  const shownBefore = await shown.count()
  await list.evaluate((el) => (el.scrollTop = 180))
  const lastCard = dialog.getByRole('checkbox', { name: '行前通知 87', exact: true })
  await button(dialog, '查看已選（87）').press('Enter')
  const reviewSearch = dialog.getByRole('searchbox', { name: '搜尋已選元件', exact: true })
  await expect(reviewSearch).toBeFocused()
  await expect(reviewSearch).toHaveValue('')
  await reviewSearch.fill('待更新')
  await expect(shown).toHaveCount(7)
  await reviewSearch.press('ArrowDown')
  await expect(dialog.getByRole('checkbox', { name: '行前通知 81', exact: true })).toBeFocused()
  await button(dialog, '取消勾選相符元件（7）').press('Enter')
  await expect(shown).toHaveCount(0)
  await expect(reviewSearch).toBeFocused()
  const review = button(dialog, '查看已選（80）')
  await review.press('Enter')
  await expect(search).toHaveValue('行前通知')
  await expect(shown).toHaveCount(shownBefore)
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBe(180)
  await search.fill('行前通知 87')
  await expect(lastCard).not.toBeChecked()
  await review.press('Enter')
  await expect(reviewSearch).toHaveValue('待更新')
  const bg = () =>
    canvas(page)
      .locator('[data-sigil-id^="notice-"]')
      .evaluateAll((nodes) => nodes.map((el) => getComputedStyle(el).backgroundColor))
  await button(dialog, '套用至 80 個元件').press('Enter')
  await expect(dialog).toBeHidden()
  expect(await bg()).toEqual(cards.map((_, index) => (index < 80 ? brushed : 'rgb(237, 243, 244)')))
  await button(page, '復原').click()
  expect(await bg()).toEqual(Array.from({ length: 87 }, () => 'rgb(237, 243, 244)'))
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320px 手機', () => {
  test.use({ viewport: { width: 320, height: 812 }, hasTouch: true })
  test('將複製的 CSS 宣告套用到核對後的跨容器圖層', async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 568 })
    const errors = await prepareDemo(page)
    const initial = studioDoc()
    const source = initial.root.children![0]!
    source.attributes = { id: '報名卡來源' }
    const morning = initial.root.children![1]!.children![0]!
    morning.style!['background-color'] = pigment['background-color']
    morning.responsiveStyles!.mobile!['background-color'] = '#faeed6'
    const evening = initial.root.children![2]!.children![0]!
    evening.responsiveStyles!.mobile!['background-color'] = '#e7f0ed'
    initial.root.children!.push({
      id: 'archived',
      type: 'text',
      tagName: 'p',
      name: '報名卡 · 草稿',
      content: '稍後公開',
    })
    await openStudio(page, true, initial)
    await copyBrand(page, true)
    await page.getByText(/^逐項勾選 CSS 宣告/, { exact: false }).tap()
    for (const property of ['color', 'border-radius']) {
      await page.getByRole('checkbox', { name: property, exact: true }).tap()
    }
    const drawer = page.locator('[data-compact-panel="settings"]')
    await button(drawer, '圖層').tap()
    const panel = drawer.locator('.sigil-layer-search')
    const query = panel.getByRole('searchbox', { name: '搜尋圖層', exact: true })
    await query.fill('報名卡')
    await openLayerResultOptions(panel, (control) => control.tap())
    await button(panel, '核對相符圖層').tap()
    const review = page.getByRole('dialog', { name: '核對相符圖層', exact: true })
    await review.getByRole('checkbox', { name: '報名卡 · 草稿', exact: true }).tap()
    await button(review, '使用所選範圍').tap()
    const actions = layerSearchActions(page, panel, (control) => control.tap(), '批次操作')
    await actions.choose('套用已複製的樣式（2）')
    const dialog = page.getByRole('dialog', { name: '套用樣式至相符圖層', exact: true })
    await expect(dialog.locator('[data-style-target]')).toHaveCount(2)
    const device = dialog.getByRole('combobox', { name: '套用裝置' })
    const targetCheck = (id: string) =>
      dialog.locator('[data-style-target="' + id + '"]').getByRole('checkbox')
    await device.selectOption('desktop')
    await expect(targetCheck('paper')).toBeDisabled()
    await targetCheck('ink').tap()
    await device.selectOption('tablet+mobile')
    await expect(targetCheck('paper')).toBeChecked()
    await expect(targetCheck('ink')).not.toBeChecked()
    await targetCheck('ink').tap()
    const apply = button(dialog, '套用至 2 個元件')
    const read = () =>
      page.evaluate(() => (window as unknown as { __sigil: SigilApp }).__sigil.engine.toJSON())
    const before = await read()
    await expect(button(dialog, '預覽變更')).toBeInViewport({ ratio: 1 })
    await button(dialog, '預覽變更').tap()
    const previewDevice = dialog.getByRole('combobox', { name: '預覽裝置', exact: true })
    await previewDevice.selectOption('mobile')
    await expect
      .poll(() => readPreview(dialog.locator('iframe'), '[data-sigil-id="paper"]'))
      .toMatchObject({ background: brushed, size: '18px' })
    await button(dialog, '下一個元件').tap()
    await expect(dialog.locator('.sigil-style-preview-location')).toContainText('晚間場')
    const width = dialog.getByRole('button', { name: /^預覽寬度/ })
    await width.tap()
    const widthDialog = dialog.getByRole('dialog', { name: '預覽寬度', exact: true })
    await widthDialog.getByRole('spinbutton').fill('420')
    await button(widthDialog, '套用').tap()
    await button(dialog, '同時對照').tap()
    const beforePane = dialog.locator('iframe[title="套用前"]')
    const afterPane = dialog.locator('iframe[title="套用後"]')
    await expect
      .poll(() => readPreview(beforePane, '[data-sigil-id="ink"]'))
      .toMatchObject({ width: 420, background: beforeColors[1] })
    await expect
      .poll(() => readPreview(afterPane, '[data-sigil-id="ink"]'))
      .toMatchObject({ width: 420, background: brushed })
    const styles = button(dialog, '樣式差異')
    await expect(styles).toBeEnabled()
    await expect(beforePane).toBeInViewport({ ratio: 0.95 })
    await expect(afterPane).toBeInViewport({ ratio: 0.95 })
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('search-copied-styles-compare-320.png') })
    await styles.tap()
    const differences = dialog.getByRole('region', { name: '樣式差異', exact: true })
    await expect(
      differences.getByRole('row', { name: /^background-color/ }).getByRole('cell'),
    ).toHaveText([beforeColors[1], brushed])
    await expect(differences.getByRole('row')).toHaveCount(2)
    await expect(differences).toBeInViewport({ ratio: 1 })
    await expect(apply).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('search-copied-styles-320.png') })
    expect(await read()).toEqual(before)
    await apply.tap()
    await expect(dialog).toBeHidden()
    await expect(query).toHaveValue('報名卡')
    await expect(actions.trigger).toBeFocused()
    await expect(panel.getByRole('status')).toContainText('已更新 2 個圖層的樣式')
    const after = structuredClone(before)
    after.root.children![1]!.children![0]!.responsiveStyles!.mobile!['background-color'] =
      pigment['background-color']
    const target = after.root.children![2]!.children![0]!
    target.responsiveStyles!.tablet = { 'background-color': pigment['background-color'] }
    target.responsiveStyles!.mobile!['background-color'] = pigment['background-color']
    expect(await read()).toEqual(after)
    await page.evaluate(() => (window as unknown as { __sigil: SigilApp }).__sigil.engine.undo())
    expect(await read()).toEqual(before)
    expect(errors).toEqual([])
  })

  test('直接勾選顯示中的卡片並套用，取消時回到原設定抽屜', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await openStudio(page)
    await setCanvasWidth(page, 600)
    await copyBrand(page, true)
    await batch(page).tap()
    const dialog = modal(page),
      search = dialog.getByRole('searchbox')
    await search.fill('報名卡')
    await button(dialog, '勾選相符元件（2）').tap()
    const review = button(dialog, '查看已選（2）')
    await review.tap()
    const reviewSearch = dialog.getByRole('searchbox', { name: '搜尋已選元件', exact: true })
    await reviewSearch.tap()
    await reviewSearch.fill('上午場')
    await expect(dialog.getByRole('checkbox')).toHaveCount(1)
    await expect(dialog.getByRole('checkbox')).toBeChecked()
    await expect(reviewSearch).toBeInViewport({ ratio: 1 })
    await capture(page, info, 'compact-review')
    await review.tap()
    await expect(search).toHaveValue('報名卡')
    const submit = button(dialog, '套用至 2 個元件')
    for (const control of [search, submit, button(dialog, '取消')]) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const size = await control.boundingBox()
      expect(size!.height).toBeGreaterThanOrEqual(44)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await capture(page, info, 'compact')
    const preview = button(dialog, '預覽變更')
    await preview.tap()
    const frame = dialog.locator('iframe')
    await expect
      .poll(() => readPreview(frame, '[data-sigil-id="paper"]'))
      .toMatchObject({ background: brushed })
    for (const control of [
      button(dialog, '套用前'),
      button(dialog, '套用後'),
      button(dialog, '下一個元件'),
      button(dialog, '返回選取'),
      submit,
    ]) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const box = (await control.boundingBox())!
      expect(await control.evaluate((el: HTMLElement) => el.offsetHeight)).toBeGreaterThanOrEqual(
        44,
      )
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(320)
    }
    await button(dialog, '套用前').tap()
    await expect
      .poll(() => readPreview(frame, '[data-sigil-id="paper"]'))
      .toMatchObject({ background: beforeColors[0] })
    await button(dialog, '下一個元件').tap()
    await expect
      .poll(() => readPreview(frame))
      .toMatchObject({ id: 'ink', text: '版面套印', visible: true })
    const actual = button(dialog, '原尺寸')
    await expect(actual).toHaveAttribute('aria-pressed', 'false')
    await actual.tap()
    await expect(actual).toHaveAttribute('aria-pressed', 'true')
    const viewport = dialog.locator('.sigil-device-compare-viewport')
    await viewport.focus()
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
    await actual.tap()
    await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBe(0)
    await expect
      .poll(() => readPreview(frame))
      .toMatchObject({ id: 'ink', text: '版面套印', visible: true })
    await button(dialog, '套用後').tap()
    await capture(page, info, 'preview-compact')
    await button(dialog, '返回選取').tap()
    await expect(search).toHaveValue('報名卡')
    await button(dialog, '取消').tap()
    expect(await colors(page)).toEqual(beforeColors)
    await expect(batch(page)).toBeFocused()
    await batch(page).tap()
    await search.fill('報名卡')
    await button(dialog, '勾選相符元件（2）').tap()
    const devices = dialog.getByRole('combobox', { name: '套用裝置', exact: true })
    await devices.selectOption('desktop+tablet+mobile')
    const impact = dialog.locator('.sigil-style-target-device-impact')
    const impactToggle = impact.locator('summary')
    await impactToggle.tap()
    await expect(impact.getByRole('term')).toHaveText(['桌面', '平板', '手機'])
    await expect(submit).toBeInViewport({ ratio: 1 })
    await capture(page, info, 'compact-device-impact')
    await devices.selectOption('tablet')
    await expect(impact).toBeHidden()
    await submit.tap()
    expect(await colors(page)).toEqual([brushed, brushed])
    await expect(page.locator('[data-compact-panel="settings"]')).toBeVisible()
    expect(errors).toEqual([])
  })
})
