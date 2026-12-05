import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { HistoryEngine } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'
import { enforcedPolicy } from './security-policy'

test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

function button(root: Page | Locator, name: string) {
  return root.getByRole('button', { name, exact: true })
}

function snapshot(page: Page) {
  return page.evaluate(() => {
    const editor = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
    return {
      document: editor.toJSON(),
      selection: editor.engine.getSelection(),
      history: editor.engine.getHistory(),
    }
  })
}

async function photoPixels(photo: Locator) {
  return photo.evaluate((el: HTMLCanvasElement | HTMLImageElement) => {
    const canvas = document.createElement('canvas')
    canvas.width = 'naturalWidth' in el ? el.naturalWidth : el.width
    canvas.height = 'naturalHeight' in el ? el.naturalHeight : el.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height)
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    const regions = Array.from({ length: 16 }, () => [0, 0, 0, 0])
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const region =
          regions[Math.floor((y * 4) / canvas.height) * 4 + Math.floor((x * 4) / canvas.width)]!
        const index = (y * canvas.width + x) * 4
        for (let channel = 0; channel < 3; channel++) region[channel]! += pixels[index + channel]!
        region[3]!++
      }
    }
    return regions.flatMap(([r, g, b, count]) => [r! / count!, g! / count!, b! / count!])
  })
}

function difference(a: number[], b: number[]) {
  return a.reduce((sum, n, i) => sum + Math.abs(n - b[i]!), 0) / a.length
}

async function shot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('template-gallery-' + name, {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
}

test('batch catalog distinguishes same-name templates and adds a previewed version without leaving the search', async ({
  page,
}, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/fixtures/viewport-sdk.html?sections&templates&gallery-cards&shared-heading')
  const initial = await snapshot(page)
  const panel = page.locator('.sigil-blocks-panel')
  await button(panel, 'Template gallery').press('Enter')
  await panel.getByRole('searchbox').fill('Exhibition card')
  await button(panel, 'Add in batch').press('Enter')
  const dialog = page.locator('dialog.sigil-block-batch-dialog')
  const search = dialog.getByRole('searchbox', { name: 'Search blocks to add' })
  const checkbox = (clue: string) => dialog.getByRole('checkbox', { name: new RegExp(clue) })
  const previewFor = (clue: string) =>
    dialog.getByRole('button', { name: new RegExp('Preview Exhibition card.*' + clue) })
  const preview = dialog.frameLocator('iframe')
  const count = dialog.getByRole('status')
  const morning = 'Cut and ink a maple block.'
  const evening = 'Late admission for the evening exhibition.'
  await expect(search).toHaveValue('Exhibition card')
  await expect(checkbox('maple block')).toBeVisible()
  await expect(checkbox('evening exhibition')).toBeVisible()
  await shot(page, info, 'batch-same-name-picker')
  await previewFor('maple block').press('Enter')
  await expect(dialog).toHaveAccessibleName('Block preview')
  await expect(preview.getByText(morning, { exact: true })).toBeVisible()
  await button(dialog, 'Mobile').press('Enter')
  await page.keyboard.press('Escape')
  await expect(previewFor('maple block')).toBeFocused()
  await expect(search).toHaveValue('Exhibition card')
  await expect(count).toHaveText('0 selected')
  expect(await snapshot(page)).toEqual(initial)

  await search.fill('evening exhibition')
  await previewFor('evening exhibition').press('Enter')
  await expect(button(dialog, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
  await expect(preview.getByText(evening, { exact: true })).toBeVisible()
  await shot(page, info, 'batch-same-name-preview')
  await button(dialog, 'Add to batch').press('Enter')
  await expect(previewFor('evening exhibition')).toBeFocused()
  await expect(search).toHaveValue('evening exhibition')
  await expect(checkbox('evening exhibition')).toBeChecked()
  await expect(count).toHaveText('1 selected')

  await search.fill('blue proofs')
  await previewFor('maple block').press('Enter')
  await expect(preview.getByText(morning, { exact: true })).toBeVisible()
  await button(dialog, 'Add to batch').press('Enter')
  await button(dialog, 'Review block order').press('Enter')
  await expect(dialog.getByRole('listitem')).toHaveText([
    /Exhibition card.*Late admission/,
    /Exhibition card.*Cut and ink/,
  ])
  await expect(
    dialog.getByRole('button', { name: /Move Exhibition card.*maple block.*up/ }),
  ).toBeEnabled()
  expect(await snapshot(page)).toEqual(initial)
  await button(dialog, 'Insert together').press('Enter')
  await expect(dialog).toBeHidden()
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const cards = canvas
    .locator('article')
    .filter({ has: canvas.getByRole('heading', { name: 'Exhibition details' }) })
  await expect(cards).toHaveText([/Late admission/, /Cut and ink/])
  const sandboxDenial =
    "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
  expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
})

test('鍵盤依內容與圖片描述辨認同名範本，更新後可再次搜尋並插入', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  const unseen: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('unopened-exhibition-')) unseen.push(r.url())
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  const response = await page.goto(
    '/fixtures/viewport-sdk.html?templates&gallery-cards&insert-blocks&image-width&mobile-image',
  )
  expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
  const panel = page.locator('.sigil-blocks-panel')
  const canvas = page.frameLocator('.sigil-canvas-iframe')
  const original = canvas.locator('[data-sigil-id="cover-photo"]')
  await expect(original).toHaveJSProperty('naturalWidth', 1200)
  const before = await snapshot(page)
  const toggle = button(panel, 'Template gallery')
  await toggle.press('Enter')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  const row = (id: string) => panel.locator('.sigil-block-row[data-block-id="template:' + id + '"]')
  const twins = button(panel, 'Insert Exhibition card')
  await expect(twins).toHaveCount(2)
  await expect(row('carving')).toContainText('Relief printing')
  await expect(row('carving')).toContainText('Cut and ink a maple block.')
  await expect(row('evening')).toContainText('Open studio')
  await expect(row('evening')).toContainText('Late admission for the evening exhibition.')
  const painted = row('carving').locator('.sigil-gallery-photo[data-ready] :is(canvas,img)')
  await expect(painted).toBeVisible()
  const pixelError = difference(await photoPixels(original), await photoPixels(painted))
  expect(pixelError).toBeLessThan(5)
  await shot(page, info, 'sdk')
  const query = panel.getByRole('searchbox')
  await expect(query).toHaveAccessibleName('Search template names or content')
  await expect(query).toHaveAttribute('placeholder', 'Search name or content')
  await query.fill('maple block')
  await expect(twins).toHaveCount(1)
  await expect(row('carving')).toBeVisible()
  await query.fill('blue proofs')
  await expect(row('carving')).toBeVisible()
  await expect(twins).toHaveCount(1)
  const preview = button(row('carving'), 'Preview Exhibition card')
  await preview.press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('combobox', { name: 'Templates with this name' })).toHaveCount(0)
  await expect(
    dialog.frameLocator('iframe').getByRole('heading', { name: 'Relief printing' }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(preview).toBeFocused()
  await expect(query).toHaveValue('blue proofs')
  expect(await snapshot(page)).toEqual(before)
  await query.fill('archived printmaking')
  await expect(row('archive-photo')).toBeVisible()
  await expect(row('archive-photo').locator('.sigil-gallery-photo')).toHaveCount(2)
  await expect(row('archive-photo').locator('.sigil-gallery-photo[data-ready]')).toHaveCount(0)
  await expect(row('archive-photo')).toContainText('Archived printmaking exhibition')
  const filename = 'unopened-exhibition-portrait.png'
  await query.fill(filename)
  await expect(panel.locator('.sigil-block-row')).toHaveCount(1)
  const archive = row('archive-photo')
  await expect(
    archive.locator('.sigil-gallery-photo').getByText(filename, { exact: true }),
  ).toBeVisible()
  const actions = archive.getByRole('button')
  await expect(actions).toHaveCount(4)
  for (const control of await actions.all()) {
    await expect(control).toHaveAccessibleDescription(/Includes desktop and mobile images/)
    await expect(control).toHaveAccessibleDescription(/unopened-exhibition-portrait\.png/)
  }
  await expect(panel).not.toContainText('edition=proof-only')
  await expect(panel).not.toContainText('batch-14')
  await query.fill('proof-only')
  await expect(panel.locator('.sigil-block-row')).toHaveCount(0)
  expect(unseen).toEqual([])
  await query.fill('maple block')
  await query.press('ArrowDown')
  await expect(twins).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(canvas.getByRole('heading', { name: 'Relief printing' })).toHaveCount(1)
  await expect(canvas.getByRole('img', { name: 'Ink rollers beside blue proofs' })).toHaveCount(1)
  await page.keyboard.press('ControlOrMeta+z')
  expect((await snapshot(page)).document).toEqual(before.document)
  await page.getByRole('searchbox', { name: 'Search layers' }).fill('Workshop agenda')
  await page.getByRole('searchbox', { name: 'Search layers' }).press('Enter')
  await button(page, 'Save as Template').press('Enter')
  await dialog.getByRole('radio', { name: 'Update existing template' }).check()
  await dialog.getByRole('combobox', { name: 'Template to update' }).selectOption('evening')
  await button(dialog, 'Update template').press('Enter')
  await button(dialog, 'Done').press('Enter')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await query.fill('Workshop agenda')
  await expect(row('evening')).toContainText('Workshop agenda')
  await query.fill('Late admission')
  await expect(panel.locator('.sigil-block-row')).toHaveCount(0)
  await query.fill('Workshop agenda')
  await query.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(canvas.getByRole('heading', { name: 'Workshop agenda' })).toHaveCount(2)
  expect(unseen).toEqual([])
  expect(errors).toEqual([])
  await info.attach('keyboard-gallery', {
    contentType: 'application/json',
    body: JSON.stringify({
      twins: 2,
      bodyMatches: 1,
      photoMatches: 1,
      mobileFilenameMatches: 1,
      queryStringMatches: 0,
      pixelError,
      unseenRequests: unseen.length,
      updated: true,
    }),
  })
})

for (const width of [1440, 375]) {
  const touch = width === 375
  test.describe(width + ' px 同名範本預覽', () => {
    test.use({ viewport: { width, height: touch ? 812 : 900 }, hasTouch: touch })
    test('同一視窗切換同名範本，沿用裝置與位置並插入目前這份', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto(
        '/fixtures/viewport-sdk.html?templates&gallery-cards&insert-blocks&sections' +
          (touch ? '&shared-heading' : ''),
      )
      const layers = page.getByRole('searchbox', { name: 'Search layers' })
      await layers.fill('Break')
      await layers.press('Enter')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(button(page, 'Add block here'))
      const panel = page.locator('.sigil-blocks-panel')
      await use(button(panel, 'Template gallery'))
      const search = panel.getByRole('searchbox')
      const carving = touch ? 'Cut and ink a maple block.' : 'Relief printing'
      const evening = touch ? 'Late admission for the evening exhibition.' : 'Open studio'
      await search.fill('maple block')
      await expect(panel.locator('.sigil-gallery-identity')).toHaveText(carving)
      await search.fill('Exhibition card')
      await expect(button(panel, 'Preview Exhibition card')).toHaveCount(2)
      const start = button(
        panel.locator('[data-block-id="template:carving"].sigil-block-row'),
        'Preview Exhibition card',
      )
      await expect(start).toHaveAccessibleDescription(new RegExp(carving))
      if (touch) await shot(page, info, 'shared-heading-cards')
      await use(start)
      const dialog = page.getByRole('dialog', { name: 'Block preview' })
      const choice = dialog.getByRole('combobox', { name: 'Templates with this name' })
      const position = dialog.getByRole('combobox', { name: 'Insertion position' })
      await expect(choice.locator('option')).toHaveText([carving, evening])
      await expect(dialog.frameLocator('iframe').getByText(carving, { exact: true })).toBeVisible()
      await use(button(dialog, 'Mobile'))
      await position.selectOption('first')
      const before = await snapshot(page)
      await choice.selectOption('template:evening')
      await expect(dialog.locator('iframe')).toHaveCount(1)
      await expect(dialog.frameLocator('iframe').getByText(evening, { exact: true })).toBeVisible()
      await expect(dialog.getByRole('listitem').filter({ hasText: 'New' })).toContainText(evening)
      await expect(button(dialog, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
      await expect(position).toHaveValue('first')
      expect(await snapshot(page)).toEqual(before)
      if (touch) {
        await expect(choice).toBeInViewport({ ratio: 1 })
        expect((await choice.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        expect((await position.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
      await shot(page, info, 'same-name-' + width)
      await use(button(dialog, 'Close'))
      await expect(start).toBeFocused()
      await expect(search).toHaveValue('Exhibition card')

      await search.fill('')
      await use(start)
      await use(button(dialog, 'Mobile'))
      await position.selectOption('first')
      const navigation = dialog.getByRole('group', { name: 'Browse block results', exact: true })
      await expect(navigation.getByRole('note')).toContainText('1 / 3')
      await use(button(navigation, 'Next result'))
      await expect(choice).toHaveValue('template:evening')
      await use(button(navigation, 'Next result'))
      await expect(navigation.getByRole('note')).toContainText('3 / 3')
      await expect(dialog.locator('.sigil-block-preview-label strong')).toHaveText('Archive cover')
      await expect(choice).toBeHidden()
      await expect(button(dialog, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
      await expect(position).toHaveValue('first')
      await use(button(navigation, 'Previous result'))
      await expect(choice).toHaveValue('template:evening')
      await expect(dialog.frameLocator('iframe').getByText(evening, { exact: true })).toBeVisible()
      expect(await snapshot(page)).toEqual(before)
      if (touch) await shot(page, info, 'browse-gallery-' + width)
      await use(button(dialog, 'Close'))
      await expect(start).toBeFocused()
      await expect(search).toHaveValue('')

      await search.fill('Exhibition card')
      await use(start)
      await choice.selectOption('template:evening')
      await position.selectOption('first')
      await use(button(dialog, 'Insert block'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(
        canvas.locator('[data-sigil-id="break"]').getByText(evening, { exact: true }),
      ).toHaveCount(1)
      await expect(canvas.getByText(carving, { exact: true })).toHaveCount(0)
      expect(errors).toEqual([])
    })
  })
}

test('畫布照片較晚載入時，已打開的範本卡會補上縮圖並保留焦點', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const urls: string[] = []
  await page.route(/workshop-printmaking[^/]*\.webp(?:\?|$)/, async (route) => {
    urls.push(route.request().url())
    await held
    await route.continue()
  })
  try {
    const response = await page.goto(
      '/fixtures/viewport-sdk.html?templates&gallery-cards&insert-blocks&image-width',
      { waitUntil: 'domcontentloaded' },
    )
    expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
    const panel = page.locator('.sigil-blocks-panel')
    await button(panel, 'Template gallery').press('Enter')
    const card = panel.locator('.sigil-block-row[data-block-id="template:carving"]')
    const slot = card.locator('.sigil-gallery-photo')
    await expect(slot).toBeVisible()
    const fallback = slot.getByText(/workshop-printmaking[^/]*\.webp/)
    await expect(fallback).toBeVisible()
    await expect.poll(() => urls.length).toBeGreaterThan(0)
    const initialRequests = urls.length
    const search = panel.getByRole('searchbox')
    await search.fill('maple block')
    await search.press('ArrowDown')
    const insert = button(card, 'Insert Exhibition card')
    await expect(insert).toBeFocused()
    const height = (await insert.boundingBox())!.height
    release()
    const thumb = slot.locator('canvas')
    await expect(thumb).toBeVisible()
    await expect(fallback).toBeHidden()
    await expect(insert).toBeFocused()
    expect((await insert.boundingBox())!.height).toBe(height)
    expect(urls).toHaveLength(initialRequests)
    const original = page
      .frameLocator('.sigil-canvas-iframe')
      .locator('[data-sigil-id="cover-photo"]')
    const pixelError = difference(await photoPixels(original), await photoPixels(thumb))
    expect(pixelError).toBeLessThan(5)
    expect(errors).toEqual([])
    await info.attach('delayed-gallery-image', {
      contentType: 'application/json',
      body: JSON.stringify({
        requests: urls.length,
        additionalRequests: urls.length - initialRequests,
        focused: true,
        pixelError,
        height,
      }),
    })
  } finally {
    release()
  }
})

test('範本圖庫可找到未展開的卡片，返回時保留既有的釘選與搜尋', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const response = await page.goto(
    '/fixtures/viewport-sdk.html?templates&insert-blocks&mobile-image',
  )
  expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
  const panel = page.locator('.sigil-blocks-panel')
  const search = panel.getByRole('searchbox')
  await search.fill('Note')
  const note = button(panel, 'Insert Note')
  await expect(note).toBeVisible()
  await button(panel, 'Pin Note').press('Enter')
  const pinned = panel.locator('.sigil-blocks-pin-filter')
  await pinned.press('Enter')
  const toggle = button(panel, 'Template gallery')
  await toggle.press('Enter')
  await expect(search).toHaveValue('')
  const more = button(panel, 'Show more templates')
  await expect(panel.locator('.sigil-block-row')).toHaveCount(12)
  const last = panel.locator('.sigil-block-row[data-block-id="template:day-12"]')
  await expect(last).toHaveCount(0)
  await button(
    panel.locator('.sigil-block-row[data-block-id="template:day-1"]'),
    'Preview Session card',
  ).press('Enter')
  const preview = page.getByRole('dialog', { name: 'Block preview' })
  await preview
    .getByRole('combobox', { name: 'Templates with this name' })
    .selectOption('template:day-12')
  await expect(preview.frameLocator('iframe').getByText('Day 12 registration')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(last).toHaveCount(0)
  await search.fill('Day 12 registration')
  await expect(last).toBeVisible()
  await expect(panel.locator('.sigil-block-row')).toHaveCount(1)
  await toggle.press('Enter')
  await expect(search).toHaveValue('Note')
  await expect(pinned).toHaveAttribute('aria-pressed', 'true')
  await expect(note).toBeVisible()
  await toggle.press('Enter')
  await expect(search).toHaveValue('Day 12 registration')
  await search.fill('')
  await more.press('Enter')
  await expect(panel.locator('.sigil-block-row')).toHaveCount(14)
  const focus = panel.locator('.sigil-block-item:focus')
  await expect(focus).toHaveAttribute('data-block-id', 'template:day-11')
  await page.keyboard.press('ArrowDown')
  await expect(button(last, 'Insert Session card')).toBeFocused()
  const results = panel.locator('.sigil-blocks-list')
  const position = () => results.evaluate((el) => el.scrollTop)
  const galleryTop = await position()
  expect(galleryTop).toBeGreaterThan(100)
  await expect(toggle).toBeInViewport({ ratio: 1 })
  await toggle.press('Enter')
  await expect(note).toBeVisible()
  expect(await position()).toBe(0)
  await toggle.press('Enter')
  await expect(panel.locator('.sigil-block-row')).toHaveCount(14)
  await expect.poll(async () => Math.abs((await position()) - galleryTop)).toBeLessThan(2)
  await expect(toggle).toBeFocused()
  const previewMode = page.locator('.sigil-canvas-mode-btn')
  await previewMode.click()
  await expect(panel).toBeHidden()
  await previewMode.click()
  await expect(toggle).toBeInViewport({ ratio: 1 })
  await expect.poll(async () => Math.abs((await position()) - galleryTop)).toBeLessThan(2)
  if (info.project.name === 'chromium')
    await info.attach('resumed-gallery-sdk', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await toggle.press('ArrowDown')
  await expect(focus).toBeInViewport({ ratio: 1 })
  await expect(focus).not.toHaveAttribute(
    'data-block-id',
    (await results.locator('.sigil-block-item').first().getAttribute('data-block-id'))!,
  )
  await button(last, 'Insert Session card').press('Enter')
  await expect(
    page.frameLocator('.sigil-canvas-iframe').getByText('Day 12 registration'),
  ).toHaveCount(1)
  expect(errors).toEqual([])
  await info.attach('gallery-catalog-state', {
    contentType: 'application/json',
    body: JSON.stringify({
      firstPage: 12,
      totalTemplates: 14,
      previousPinnedSearch: 'Note',
      expandedFocus: 'template:day-11',
    }),
  })
})

test.describe('320 px 觸控工作坊', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

  test('儲存雙圖封面後重開工作坊，在圖庫查看兩張實際縮圖再插入', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    const response = await page.goto('/activity/')
    expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
    const frame = page.locator('.sigil-canvas-iframe')
    await button(page, '區塊').tap()
    const library = page.locator('.sigil-blocks-panel')
    await expect(button(library, '範本圖庫')).toBeHidden()
    await button(page.locator('[data-compact-panel="blocks"]'), '關閉面板').tap()
    const original = frame.contentFrame().locator('[data-sigil-id="activity-image"]')
    await expect(original).toHaveJSProperty('naturalWidth', 1200)
    const desktopPixels = await photoPixels(original)
    const portrait = await original.evaluate((img: HTMLImageElement) => {
      const crop = document.createElement('canvas')
      crop.width = 130
      crop.height = 180
      crop.getContext('2d')!.drawImage(img, 25, 160, 260, 360, 0, 0, 130, 180)
      return crop.toDataURL('image/png')
    })
    await original.scrollIntoViewIfNeeded()
    const area = (await original.boundingBox())!
    const bounds = (await frame.boundingBox())!
    await page.touchscreen.tap(
      (Math.max(area.x, bounds.x) + Math.min(area.x + area.width, bounds.x + bounds.width)) / 2,
      (Math.max(area.y, bounds.y) + Math.min(area.y + area.height, bounds.y + bounds.height)) / 2,
    )
    await expect(original).toHaveAttribute('data-sigil-selected', '1')
    await button(page, '圖層／設定').tap()
    const settings = page.locator('[data-compact-panel="settings"]')
    await button(settings, '元件設定').tap()
    await button(
      settings.getByRole('group', { name: '手機版圖片', exact: true }),
      '選擇手機圖片',
    ).tap()
    const choosing = page.waitForEvent('filechooser')
    await button(page.getByRole('dialog', { name: '媒體庫' }), '加入裝置照片').tap()
    await (
      await choosing
    ).setFiles({
      name: '版畫局部.png',
      mimeType: 'image/png',
      buffer: Buffer.from(portrait.split(',')[1]!, 'base64'),
    })
    await expect(original).toHaveJSProperty('naturalWidth', 130)
    const mobilePixels = await photoPixels(original)
    await button(settings, '關閉面板').tap()
    async function tool(name: string) {
      const control = button(page, name)
      if (!(await control.isVisible())) await button(page, '更多工具').tap()
      await control.tap()
    }
    await tool('存為範本')
    const dialog = page.getByRole('dialog', { name: '存為範本', exact: true })
    const label = '秋季版畫展封面'
    await dialog.getByRole('textbox', { name: '範本名稱' }).fill(label)
    await button(dialog, '儲存範本').tap()
    await button(dialog, '完成').tap()
    await page.locator('.host-options > summary').tap()
    const drafts = page.getByRole('navigation', { name: '本機草稿' })
    await drafts.getByRole('textbox', { name: '新草稿名稱' }).fill('週末版畫小聚')
    await button(drafts, '建立並開啟').tap()
    await expect(page.locator('#workspace-title')).toHaveText('週末版畫小聚')
    await page.reload()
    await expect(original).toHaveJSProperty('naturalWidth', 1200)
    await button(page, '區塊').tap()
    const panel = page.locator('.sigil-blocks-panel')
    const toggle = button(panel, '範本圖庫')
    await toggle.tap()
    const row = panel.locator('.sigil-block-row').filter({ has: button(page, '插入 ' + label) })
    await expect(row).toContainText('版畫紙樣')
    const photos = row.locator('.sigil-gallery-photo[data-ready] :is(canvas,img)')
    await expect(photos).toHaveCount(2)
    const errorsByDevice = [
      difference(desktopPixels, await photoPixels(photos.nth(0))),
      difference(mobilePixels, await photoPixels(photos.nth(1))),
    ]
    expect(difference(desktopPixels, mobilePixels)).toBeGreaterThan(15)
    expect(Math.max(...errorsByDevice)).toBeLessThan(5)
    const insert = button(row, '插入 ' + label)
    const box = (await insert.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(320)
    expect(box.height).toBeGreaterThanOrEqual(44)
    const overflow = await panel.evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow).toBeLessThanOrEqual(1)
    await shot(page, info, 'mobile')
    await insert.tap()
    const image = frame.contentFrame().locator('picture > img')
    await expect(image).toHaveAttribute('data-sigil-selected', '1')
    await expect(image).toHaveJSProperty('naturalWidth', 130)
    expect(errors).toEqual([])
    await info.attach('touch-gallery', {
      contentType: 'application/json',
      body: JSON.stringify({
        errorsByDevice,
        overflow,
        viewport: 320,
        insertHeight: box.height,
        selectedCopy: true,
      }),
    })
  })
})
