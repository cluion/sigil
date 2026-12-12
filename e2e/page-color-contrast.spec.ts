import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilApp } from '@cluion/sigil-app'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

// Inspect the read-only canvas from its parent. Trace snapshot scripts cannot run in it.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const button = (host: Page | Locator, name: string) =>
  host.getByRole('button', { name, exact: true })
const canvasNode = (page: Page, id: string) =>
  page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="' + id + '"]')
const bodyText = '請在開始前十五分鐘到服務台報到。'
const creditText = '協辦單位｜城南印刷所'
const largeText = '春季展覽開放日'
const gradientText = '海報設計工作坊'
const isolateText = '固定底色的交通說明'
const outsideText = '同頁其他展覽'
const card = (node: Partial<ComponentNode> & Pick<ComponentNode, 'id'>): ComponentNode => ({
  type: 'text',
  tagName: 'p',
  ...node,
  style: { margin: '0', ...node.style },
})
function exhibit(extra = 0): SigilDoc {
  return {
    version: 1,
    root: {
      id: 'booklet',
      type: 'section',
      name: '春季展覽簡章',
      style: { 'max-width': '680px', padding: '16px', margin: '0 auto', background: '#e9edf0' },
      children: [
        {
          id: 'info',
          type: 'section',
          name: '展覽入場須知',
          style: {
            background: '#ffffff',
            transition: 'background-color 4s linear',
            color: '#666666',
            display: 'flex',
            'flex-direction': 'column',
            gap: '12px',
            padding: '20px',
            'font-size': '16px',
            'font-weight': '400',
          },
          children: [
            card({
              id: 'large',
              tagName: 'h2',
              name: '開放日標題',
              content: largeText,
              style: { 'font-size': '24px', 'font-weight': '400' },
            }),
            card({ id: 'intro', name: '報到說明', content: bodyText }),
            card({
              id: 'gradient',
              name: '工作坊標籤',
              content: gradientText,
              style: {
                background: 'linear-gradient(105deg, rgba(32, 69, 84, 0.2), transparent)',
                padding: '6px',
              },
            }),
            card({
              id: 'isolate',
              name: '交通說明',
              content: isolateText,
              style: { background: '#f4ecd9', color: '#343434' },
            }),
            card({ id: 'locked', name: '協辦名單', content: creditText, locked: true }),
            ...Array.from({ length: extra }, (_, n) =>
              card({ id: 'visitor-' + n, name: '觀展備註 ' + n, content: '依序入場 ' + n }),
            ),
          ],
        },
        card({
          id: 'outside',
          name: '其他展覽',
          content: outsideText,
          style: { color: '#aaa', background: '#eee' },
        }),
      ],
    },
  }
}
function state(page: Page) {
  return page.evaluate(() => {
    const app = (window as unknown as { __sigil: SigilApp }).__sigil
    return {
      doc: app.toJSON(),
      selection: app.engine.getSelection(),
      undo: app.engine.canUndo(),
      redo: app.engine.canRedo(),
      dirty: app.isDirty(),
    }
  })
}
async function studio(page: Page, doc = exhibit()) {
  const errors = await prepareDemo(page)
  await page.goto('/')
  await page.evaluate((doc) => localStorage.setItem('sigil-demo', JSON.stringify(doc)), doc)
  await button(page, '讀 localStorage').click()
  await expect(canvasNode(page, 'intro')).toHaveText(bodyText)
  return errors
}
async function preview(page: Page, source: string, replacement: string, en = false) {
  const command = en ? 'Replace page color' : '全頁換色'
  const launch = en ? 'Search commands' : '搜尋指令'
  await button(page, launch).press('Enter')
  const q = page.getByRole('combobox', { name: launch, exact: true })
  await q.fill(command)
  await q.press('Enter')
  const modal = page.getByRole('dialog', { name: command, exact: true })
  await modal.getByRole('combobox', { name: en ? 'Source color' : '來源顏色' }).selectOption(source)
  await modal
    .getByRole('textbox', { name: en ? 'New color' : '新顏色', exact: true })
    .fill(replacement)
  await button(modal, en ? 'Preview colors' : '預覽配色').press('Enter')
  return modal
}
const contrast = (modal: Locator, en = false) =>
  modal.getByRole('region', { name: en ? 'Text contrast' : '文字對比', exact: true })
async function ready(modal: Locator, en = false) {
  const report = contrast(modal, en)
  await expect(report).toBeVisible()
  await expect(report).toHaveAttribute('aria-busy', 'false')
  return report
}
function reading(frame: Locator, id: string) {
  return frame.evaluate((f: HTMLIFrameElement, id) => {
    const node = f.contentDocument?.querySelector('[data-sigil-id="' + id + '"]')
    const rect = node?.getBoundingClientRect()
    return node && rect
      ? {
          color: getComputedStyle(node).color,
          background: getComputedStyle(node).backgroundColor,
          visible: rect.bottom > 0 && rect.top < f.contentWindow!.innerHeight,
          marked:
            f.contentDocument
              ?.querySelector('[data-sigil-style-preview-target]')
              ?.closest('[data-sigil-id]') === node,
        }
      : null
  }, id)
}
async function capture(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('page-color-contrast-' + name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}
async function expectRatio(row: Locator, side: 'before' | 'after', expected: number) {
  const value = (await row.locator('[data-contrast-side="' + side + '"]').innerText()).match(
    /(\d+(?:[.,]\d+)?)\s*:\s*1/,
  )
  expect(value?.[1]).toBeTruthy()
  expect(Math.abs(Number(value![1]!.replace(',', '.')) - expected)).toBeLessThan(0.0101)
}

test('改卡片背景時檢查內文、大字、漸層及鎖定子元件，跳到實際位置後可放棄換色', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const doc = exhibit()
  const directions = doc.root.children![0]!.children!.find((node) => node.id === 'isolate')!
  directions.tagName = 'aside'
  directions.type = 'section'
  directions.children = Array.from({ length: 64 }, (_, n) =>
    card({ id: 'stop-' + n, content: '第 ' + (n + 1) + ' 站｜參觀路線及交通指引' }),
  )
  const errors = await studio(page, doc)
  const original = await state(page)
  await expect(canvasNode(page, 'info')).toHaveCSS('transition-duration', '4s')
  const modal = await preview(page, '#ffffff', '#cccccc')
  const check = button(modal, '檢查文字對比')
  const frame = modal.locator('iframe[title="配色預覽"]')
  await button(modal, '套用前').click()
  await expect
    .poll(() => reading(frame, 'info'))
    .toMatchObject({ background: 'rgb(255, 255, 255)' })
  await expect.poll(() => reading(frame, 'locked')).toMatchObject({ visible: false })
  await check.press('Enter')
  const report = await ready(modal)
  const adjustment = report.getByRole('button', { name: /需調整.*2/ })
  await expect(adjustment).toHaveAttribute('aria-pressed', 'true')
  const items = report.getByRole('list', { name: '檢查結果' })
  await expect(items.getByRole('listitem')).toHaveCount(2)
  const body = items.getByRole('listitem').filter({ hasText: bodyText })
  await expect(body).toContainText('展覽入場須知')
  await expect(body.locator('[data-contrast-minimum]')).toContainText('4.5')
  await expectRatio(body, 'before', 5.7418)
  await expectRatio(body, 'after', 3.5751)
  await capture(page, info, 'studio')
  await report.getByRole('button', { name: /需人工確認/ }).click()
  await expect(items.getByRole('listitem')).toHaveCount(1)
  const hand = items.getByRole('listitem').filter({ hasText: gradientText })
  await expect(hand).toContainText(/漸層|圖片|背景/)
  await capture(page, info, 'manual')
  await report.getByRole('button', { name: /達標.*1/ }).click()
  const heading = items.getByRole('listitem').filter({ hasText: largeText })
  await expect(heading.locator('[data-contrast-minimum]')).toContainText('3')
  await expectRatio(heading, 'after', 3.5751)
  await expect(items).not.toContainText(isolateText)
  await expect(items).not.toContainText(outsideText)
  await adjustment.click()
  const locked = items.getByRole('listitem').filter({ hasText: creditText })
  await button(locked, '在預覽中查看').click()
  await expect(report).toBeHidden()
  await expect.poll(() => reading(frame, 'locked')).toMatchObject({ visible: true, marked: true })
  await expect(canvasNode(page, 'info')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect
    .poll(() => reading(frame, 'info'))
    .toMatchObject({ background: 'rgb(204, 204, 204)' })
  await expect(button(modal, '套用後')).toHaveAttribute('aria-pressed', 'true')
  await capture(page, info, 'reveal')
  await button(modal, '返回使用位置').click()
  await expect(modal.getByRole('checkbox', { name: /展覽入場須知.*background/ })).toBeChecked()
  await button(modal, '取消').click()
  expect(await state(page)).toEqual(original)
  await expect(canvasNode(page, 'info')).toHaveCSS('transition-duration', '4s')
  expect(errors).toEqual([])
})

test.describe('窄螢幕上的對比檢查', () => {
  test.use({ viewport: { width: 320, height: 720 }, hasTouch: true })
  test('觸控可切換檢查結果、返回預覽、套用並一次復原', async ({ page }, info) => {
    const errors = await studio(page)
    const original = await state(page)
    const modal = await preview(page, '#ffffff', '#cccccc')
    const check = button(modal, '檢查文字對比')
    await check.tap()
    const report = await ready(modal)
    await report.getByRole('button', { name: /需人工確認.*1/ }).tap()
    await expect(report.getByRole('listitem')).toContainText(gradientText)
    const back = button(report, '返回配色預覽')
    await expect(back).toBeInViewport({ ratio: 0.99 })
    expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    expect(await report.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    await capture(page, info, 'compact')
    await back.tap()
    await expect(check).toBeFocused()
    await button(modal, '套用至 1 處').tap()
    await expect(canvasNode(page, 'info')).toHaveCSS('background-color', 'rgb(204, 204, 204)')
    await button(page, '更多工具').tap()
    await button(page, '復原').tap()
    await expect(canvasNode(page, 'info')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    expect((await state(page)).doc).toEqual(original.doc)
    expect(errors).toEqual([])
  })
})

function wordLocation(frame: Locator, id: string, word: string) {
  return frame.evaluate(
    (iframe: HTMLIFrameElement, { id, word }) => {
      const doc = iframe.contentDocument!
      const run = doc.querySelector('[data-sigil-id="' + id + '"]')!.firstChild as Text
      const start = run.data.indexOf(word)
      const range = doc.createRange()
      range.setStart(run, start)
      range.setEnd(run, start + word.length)
      const lines = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0)
      const scaled = iframe.getBoundingClientRect()
      const scale = scaled.width / iframe.offsetWidth
      const rings = [
        ...iframe.parentElement!.querySelectorAll<HTMLElement>(
          '[data-sigil-style-preview-fragment]',
        ),
      ]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0)
      return {
        inView: lines.every(
          (line) => line.top >= 0 && line.bottom <= iframe.contentWindow!.innerHeight,
        ),
        lines: lines.length,
        aligned:
          rings.length === lines.length &&
          lines.every((box) =>
            rings.some(
              (ring) =>
                Math.abs(
                  ring.left + ring.width / 2 - (scaled.left + (box.left + box.width / 2) * scale),
                ) < 2 &&
                Math.abs(
                  ring.top + ring.height / 2 - (scaled.top + (box.top + box.height / 2) * scale),
                ) < 2 &&
                Math.abs(ring.width - box.width * scale) <= 8 &&
                Math.abs(ring.height - box.height * scale) <= 8,
            ),
          ),
        markedNode: doc
          .querySelector('[data-sigil-style-preview-target]')
          ?.closest('[data-sigil-id]')
          ?.getAttribute('data-sigil-id'),
      }
    },
    { id, word },
  )
}

test('搜尋文字對比可從清單末端長文定位命中字詞，返回仍保留查詢與結果', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const doc = exhibit(120)
  const last = doc.root.children![0]!.children!.at(-1)!
  const longPhrase = '預約午場導覽的觀眾請先在東側服務台出示入場憑證'
  last.content =
    '參觀前請確認票面上標示的入場時間。'.repeat(90) +
    '\n    ＶＩＰ 專屬午場梯次。' +
    longPhrase +
    '。' +
    '依工作人員指示入場。'.repeat(60)
  last.style!['max-width'] = '240px'
  const errors = await studio(page, doc)
  const original = await state(page)
  const modal = await preview(page, '#ffffff', '#cccccc')
  const check = button(modal, '檢查文字對比')
  await check.press('Enter')
  const report = await ready(modal)
  const input = report.getByRole('searchbox', { name: '搜尋文字或元件路徑' })
  const items = report.getByRole('listitem')
  const frame = modal.locator('iframe[title="配色預覽"]')
  await expect(items).toHaveCount(24)
  await expect(items).not.toContainText(['觀展備註 119'])
  await button(report, '顯示更多文字').click()
  await expect(items).toHaveCount(48)
  await items.nth(35).getByRole('button').focus()
  const listScroll = report.locator('.sigil-pc-contrast-scroll')
  const previousTop = await listScroll.evaluate((el) => el.scrollTop)
  expect(previousTop).toBeGreaterThan(0)
  await page.keyboard.press('Control+f')
  await expect(input).toBeFocused()
  await input.fill('119 vip')
  await expect(items).toHaveCount(1)
  await expect(items.locator('strong mark')).toHaveText('ＶＩＰ')
  await expect(items.locator('.sigil-pc-contrast-path mark')).toHaveText('119')
  await expect(report.getByRole('button', { name: '需調整 1', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await capture(page, info, 'search-studio')
  await input.dispatchEvent('compositionstart')
  await input.evaluate((field: HTMLInputElement) => {
    field.value = '暫未選字'
    field.dispatchEvent(
      new InputEvent('input', { bubbles: true, data: '暫未選字', isComposing: true }),
    )
  })
  await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  await input.dispatchEvent('keydown', { key: 'Escape', isComposing: true })
  await expect(report).toBeVisible()
  await expect(input).toHaveValue('暫未選字')
  await expect(items.locator('strong mark')).toHaveText('ＶＩＰ')
  await input.evaluate((field: HTMLInputElement) => {
    field.value = '119 vip'
    field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'vip' }))
    field.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'vip' }))
  })
  await input.press('Enter')
  await expect(report).toBeHidden()
  await expect
    .poll(() => wordLocation(frame, 'visitor-119', 'ＶＩＰ'))
    .toMatchObject({ inView: true, aligned: true, markedNode: 'visitor-119' })
  await capture(page, info, 'search-match')
  await check.press('Enter')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('119 vip')
  await expect(items.locator('strong mark')).toHaveText('ＶＩＰ')
  await input.fill(longPhrase)
  await input.press('Enter')
  await expect
    .poll(() => wordLocation(frame, 'visitor-119', longPhrase))
    .toMatchObject({ aligned: true, inView: true })
  expect((await wordLocation(frame, 'visitor-119', longPhrase)).lines).toBeGreaterThan(1)
  await check.press('Enter')
  await input.fill('工作坊')
  await expect(report.getByRole('button', { name: '需人工確認 1', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(items).toHaveCount(1)
  await expect(items).toContainText(gradientText)
  await input.fill('展覽')
  await button(report, '達標 1').click()
  await expect(items).toContainText(largeText)
  await input.fill('不存在的報名證明')
  await expect(items).toHaveCount(0)
  await expect(input).toHaveValue('不存在的報名證明')
  await input.press('Escape')
  await expect(input).toHaveValue('')
  await expect(report).toBeVisible()
  await expect(button(report, '需調整 122')).toBeVisible()
  await expect(items).toHaveCount(48)
  await expect.poll(() => listScroll.evaluate((el) => el.scrollTop)).toBe(previousTop)
  await input.press('Escape')
  await expect(check).toBeFocused()
  await button(modal, '返回使用位置').click()
  await button(modal, '取消').click()
  expect(await state(page)).toEqual(original)
  expect(errors).toEqual([])
})

test.describe('窄螢幕搜尋文字對比', () => {
  test.use({ viewport: { width: 320, height: 720 }, hasTouch: true })
  test('觸控可搜尋路徑、定位文字、回到命中結果並清除搜尋', async ({ page }, info) => {
    const doc = exhibit(60)
    const copy = '逾時入場請至服務台辦理。'
    doc.root.children![0]!.children!.at(-1)!.content = copy
    const errors = await studio(page, doc)
    const original = await state(page)
    const modal = await preview(page, '#ffffff', '#cccccc')
    const check = button(modal, '檢查文字對比')
    await check.tap()
    const report = await ready(modal)
    const input = report.getByRole('searchbox', { name: '搜尋文字或元件路徑' })
    await input.tap()
    await input.fill('觀展備註 59')
    const hit = report.getByRole('listitem')
    await expect(hit).toHaveCount(1)
    await expect(hit).toContainText(copy)
    const clear = button(report, '清除搜尋')
    await expect(clear).toBeInViewport({ ratio: 0.99 })
    expect(await report.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    await capture(page, info, 'search-compact')
    await button(hit, '在預覽中查看').tap()
    await expect
      .poll(() => reading(modal.locator('iframe[title="配色預覽"]'), 'visitor-59'))
      .toMatchObject({ visible: true, marked: true })
    await expect(modal.locator('[data-sigil-style-preview-fragment]:visible')).toHaveCount(0)
    await check.tap()
    await expect(input).toHaveValue('觀展備註 59')
    await expect(button(hit, '在預覽中查看')).toBeFocused()
    await clear.tap()
    await expect(input).toBeFocused()
    await expect(input).toHaveValue('')
    await expect(hit).toHaveCount(24)
    await button(report, '返回配色預覽').tap()
    await button(modal, '返回使用位置').tap()
    await button(modal, '取消').tap()
    expect(await state(page)).toEqual(original)
    expect(errors).toEqual([])
  })
})

test('接近門檻的文字可直接調整新色，重新檢查後達標', async ({ page }) => {
  const doc = exhibit()
  const cardNode = doc.root.children![0]!
  cardNode.style!.background = '#333333'
  cardNode.children = [
    card({ id: 'intro', name: '報到說明', content: bodyText, style: { color: '#777777' } }),
    card({ id: 'admit', content: '持票入場', style: { color: '#767676' } }),
    card({
      id: 'bold',
      content: '票券資訊',
      style: { color: '#777777', 'font-size': '19px', 'font-weight': '700' },
    }),
  ]
  const errors = await studio(page, doc)
  const original = await state(page)
  const modal = await preview(page, '#333333', '#ffffff')
  const check = button(modal, '檢查文字對比')
  await check.click()
  const report = await ready(modal)
  const normal = report.getByRole('listitem').filter({ hasText: bodyText })
  await expect(normal.locator('[data-contrast-side=after]')).toContainText('4.47:1')
  await report.getByRole('button', { name: /達標.*2/ }).click()
  const admit = report.getByRole('listitem').filter({ hasText: '持票入場' })
  await expectRatio(admit, 'after', 4.5422)
  const bold = report.getByRole('listitem').filter({ hasText: '票券資訊' })
  await expect(bold.locator('[data-contrast-minimum]')).toContainText('3')
  await button(report, '調整新顏色').click()
  const color = modal.getByRole('textbox', { name: '新顏色', exact: true })
  await expect(color).toBeFocused()
  await expect(modal.getByRole('checkbox', { name: /展覽入場須知.*background/ })).toBeChecked()
  await color.fill('#000000')
  await button(modal, '預覽配色').click()
  await check.click()
  await ready(modal)
  await expect(report.getByRole('button', { name: /達標.*3/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expectRatio(normal, 'after', 4.6895)
  await expect(button(report, '調整新顏色')).toBeHidden()
  await button(report, '返回配色預覽').click()
  await button(modal, '返回使用位置').click()
  await button(modal, '取消').click()
  expect(await state(page)).toEqual(original)
  expect(errors).toEqual([])
})

test('英文 SDK 深色介面可用鍵盤檢查前景色與大字門檻', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections=1')
  const head = canvasNode(page, 'heading')
  const bounds = (await head.boundingBox())!
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
  const field = page
    .locator('.sigil-sdk-settings [data-color-property="color"]')
    .getByRole('textbox', { name: 'Text color', exact: true })
  await field.fill('#222222')
  await field.press('Enter')
  await expect(head).toHaveCSS('color', 'rgb(34, 34, 34)')
  const modal = await preview(page, '#222222', '#aaaaaa', true)
  const check = button(modal, 'Check text contrast')
  await check.press('Enter')
  const report = await ready(modal, true)
  const row = report.getByRole('listitem').filter({ hasText: 'Workshop agenda' })
  await expectRatio(row, 'before', 15.91)
  await expectRatio(row, 'after', 2.3231)
  await expect(row.locator('[data-contrast-minimum]')).toContainText('3')
  await capture(page, info, 'sdk')
  const search = report.getByRole('searchbox', { name: 'Search text or component path' })
  await page.keyboard.press('Meta+f')
  await expect(search).toBeFocused()
  await search.fill('ＷＯＲＫＳＨＯＰ')
  await expect(row.locator('strong mark')).toHaveText('Workshop')
  await capture(page, info, 'search-sdk')
  await search.press('Enter')
  const frame = modal.locator('iframe[title="Color preview"]')
  await expect
    .poll(() => wordLocation(frame, 'heading', 'Workshop'))
    .toEqual({ inView: true, aligned: true, lines: 1, markedNode: 'heading' })
  await check.press('Enter')
  await expect(search).toHaveValue('ＷＯＲＫＳＨＯＰ')
  await button(report, 'Clear search').press('Enter')
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(check).toBeFocused()
  await expect(modal.locator('iframe[title="Color preview"]')).toBeVisible()
  await button(modal, 'Back to color uses').press('Enter')
  await button(modal, 'Cancel').press('Enter')
  await expect(head).toHaveCSS('color', 'rgb(34, 34, 34)')
  expect(errors).toEqual([])
})

test('宿主在對比檢查啟動時更新頁面，舊報告關閉且草稿不會覆蓋新資料', async ({ page }) => {
  const errors = await studio(page, exhibit(600))
  const modal = await preview(page, '#ffffff', '#cccccc')
  const start = button(modal, '檢查文字對比')
  const started = await start.evaluate((b: HTMLButtonElement) => {
    const modal = b.closest('dialog')
    b.click()
    const active = !!modal?.querySelector('[aria-busy=true]')
    const app = (window as unknown as { __sigil: SigilApp }).__sigil
    app.engine.update('info', { style: { background: '#f1f2f3' } })
    return active
  })
  expect(started).toBe(true)
  await expect(contrast(modal)).toBeHidden()
  await expect(modal.locator('iframe[title="配色預覽"]')).toHaveCount(0)
  await expect(canvasNode(page, 'info')).toHaveCSS('background-color', 'rgb(241, 242, 243)')
  await button(modal, '取消').click()
  const latest = await state(page)
  expect(latest.doc.root.children![0]!.style!.background).toBe('#f1f2f3')
  expect(errors).toEqual([])
})
