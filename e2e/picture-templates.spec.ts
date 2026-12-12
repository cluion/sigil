import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import type { SigilEditor } from '@cluion/sigil'
import type { HistoryEngine } from '@cluion/sigil-core'
import { storedActivityTemplates } from './activity-template-store'
import { prepareDemo } from './demo-fixture'
import { enforcedPolicy } from './security-policy'

test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

function button(root: Page | Locator, name: string) {
  return root.getByRole('button', { name, exact: true })
}

async function selectPhoto(page: Page, frame: Locator, image: Locator, touch = false) {
  await image.scrollIntoViewIfNeeded()
  const box = (await image.boundingBox())!
  const view = (await frame.boundingBox())!
  const x = (Math.max(box.x, view.x) + Math.min(box.x + box.width, view.x + view.width)) / 2
  const y = (Math.max(box.y, view.y) + Math.min(box.y + box.height, view.y + view.height)) / 2
  if (touch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  await expect(image).toHaveAttribute('data-sigil-selected', '1')
}

async function attach(info: TestInfo, name: string, value: unknown) {
  await info.attach(name, { body: JSON.stringify(value), contentType: 'application/json' })
}

function sizes(images: Locator) {
  return images.evaluateAll((items) =>
    items.map((el) => {
      const img = el as HTMLImageElement
      return [img.naturalWidth, img.naturalHeight]
    }),
  )
}

async function shot(page: Page, info: TestInfo, label: string) {
  if (info.project.name === 'chromium')
    await info.attach('picture-templates-' + label, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

test('SDK 從圖片存下完整封面範本，插入後可獨立換圖與比較更新', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const response = await page.goto(
    '/fixtures/viewport-sdk.html?image-width&mobile-image&insert-blocks&templates&shared-link',
  )
  expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
  const frame = page.locator('.sigil-canvas-iframe')
  const canvas = frame.contentFrame()
  const source = canvas.locator('img[data-sigil-id="cover-photo"]')
  await selectPhoto(page, frame, source)
  const group = page.getByRole('group', { name: 'Mobile image', exact: true })
  await button(group, 'Choose mobile image').press('Enter')
  const media = page.getByRole('dialog', { name: 'Media library' })
  await button(media, 'Mountain illustration').press('Enter')
  const snapshot = () =>
    page.evaluate(() => {
      const editor = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
      return {
        doc: editor.toJSON(),
        selection: editor.engine.getSelection(),
        history: editor.engine.getHistory(),
      }
    })
  const before = await snapshot()
  await button(page, 'Save as Template').press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Save as template', exact: true })
  const name = 'Print workshop cover'
  await dialog.getByRole('textbox', { name: 'Template name' }).fill(name)
  const preview = dialog.frameLocator('iframe').locator('img')
  const devices = dialog.getByRole('group', { name: 'Preview device', exact: true })
  await dialog.locator('summary').filter({ hasText: 'Preview template' }).press('Enter')
  await button(devices, 'Desktop').press('Enter')
  await expect.poll(() => sizes(preview)).toEqual([[1200, 800]])
  await button(devices, 'Mobile').press('Enter')
  await expect.poll(() => sizes(preview)).toEqual([[1200, 600]])
  await expect(preview).toHaveAttribute('alt', 'People arranging printed papers')
  await shot(page, info, 'new-mobile')
  expect(await snapshot()).toEqual(before)
  await button(dialog, 'Save template').press('Enter')
  await button(dialog, 'Show in block library').press('Enter')
  const insert = button(page, 'Insert ' + name)
  await insert.press('Enter')
  const images = canvas.getByRole('img', { name: 'People arranging printed papers' })
  await expect(images).toHaveCount(2)
  const shape = () =>
    images.evaluateAll((els) =>
      els.map((el) => ({
        href: el.closest('a')?.getAttribute('href') ?? null,
        mobile: !!el.parentElement?.querySelector(':scope > source[data-mobile-image]'),
        selected: el.hasAttribute('data-sigil-selected'),
      })),
    )
  const inserted = await shape()
  await attach(info, 'inserted-template', inserted)
  expect(inserted).toEqual([
    { href: '/registration', mobile: true, selected: false },
    { href: '/registration', mobile: true, selected: true },
  ])
  const ids = () => images.evaluateAll((els) => els.map((el) => el.getAttribute('data-sigil-id')))
  const firstIds = await ids()
  expect(new Set(firstIds).size).toBe(2)
  expect(await snapshot()).not.toEqual(before)
  await button(page, 'Mobile').press('Enter')
  await expect
    .poll(() => sizes(images))
    .toEqual([
      [1200, 600],
      [1200, 600],
    ])
  const toolbar = page.getByRole('toolbar', { name: 'Component actions' })
  await button(toolbar, 'Change mobile image').press('Enter')
  await media.getByRole('tab', { name: 'Page images' }).press('Enter')
  await button(media, 'Workshop cover').press('Enter')
  await expect
    .poll(() => sizes(images))
    .toEqual([
      [1200, 600],
      [1200, 800],
    ])
  await button(page, 'Desktop').press('Enter')
  await expect
    .poll(() => sizes(images))
    .toEqual([
      [1200, 800],
      [1200, 800],
    ])
  const independent = await snapshot()
  await button(page, 'Save as Template').press('Enter')
  await dialog.getByRole('radio', { name: 'Update existing template' }).check()
  const target = dialog.getByRole('combobox', { name: 'Template to update' })
  const choice = target.getByRole('option', { name: new RegExp(name) })
  await target.selectOption((await choice.getAttribute('value'))!)
  const compare = dialog.locator('summary').filter({ hasText: 'Compare versions' })
  await compare.press('Enter')
  await expect(button(devices, 'Mobile')).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.getByText('The mobile image has changed.', { exact: true })).toBeVisible()
  const current = button(dialog, 'Current template')
  const revised = button(dialog, 'After update')
  await current.press('Enter')
  await expect.poll(() => sizes(preview)).toEqual([[1200, 600]])
  await revised.press('Enter')
  await expect.poll(() => sizes(preview)).toEqual([[1200, 800]])
  await button(devices, 'Desktop').press('Enter')
  await expect.poll(() => sizes(preview)).toEqual([[1200, 800]])
  await current.press('Enter')
  await expect.poll(() => sizes(preview)).toEqual([[1200, 800]])
  await button(devices, 'Mobile').press('Enter')
  await expect.poll(() => sizes(preview)).toEqual([[1200, 600]])
  await shot(page, info, 'compare-current')
  await revised.press('Enter')
  await expect.poll(() => sizes(preview)).toEqual([[1200, 800]])
  await shot(page, info, 'compare-revised')
  expect(await snapshot()).toEqual(independent)
  await button(dialog, 'Update template').press('Enter')
  await button(dialog, 'Show in block library').press('Enter')
  expect(await snapshot()).toEqual(independent)
  await expect(insert).toBeFocused()
  await insert.press('Enter')
  await button(page, 'Mobile').press('Enter')
  const latest = images.nth(2)
  await expect(latest).toHaveAttribute('data-sigil-selected', '1')
  await expect
    .poll(() => sizes(images))
    .toEqual([
      [1200, 600],
      [1200, 800],
      [1200, 800],
    ])
  expect(new Set(await ids()).size).toBe(3)
  expect((await ids()).slice(0, 2)).toEqual(firstIds)
  expect((await shape()).every((item) => item.href === '/registration' && item.mobile)).toBe(true)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(images).toHaveCount(2)
  expect((await snapshot()).doc).toEqual(independent.doc)
  await attach(info, 'updated-template', {
    originalIds: firstIds,
    device: 'mobile',
    after: await sizes(images),
  })
  await button(page, 'Desktop').press('Enter')
  const beforeDrag = await snapshot()
  const title = canvas.getByRole('heading', { name: 'Season exhibitions' })
  async function dragCoverTo(target: Locator) {
    await target.scrollIntoViewIfNeeded()
    const box = (await insert.boundingBox())!
    const dest = (await target.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(dest.x + dest.width / 2, dest.y + dest.height / 2, { steps: 15 })
  }
  const alert = page
    .getByRole('alert')
    .filter({ hasText: 'Insert this block before or after the existing link.' })
  await dragCoverTo(title)
  await expect(page.locator('body')).toHaveCSS('cursor', 'not-allowed')
  await expect(alert).toBeVisible()
  await page.mouse.up()
  expect(await snapshot()).toEqual(beforeDrag)
  await dragCoverTo(canvas.locator('[data-sigil-id="break"]'))
  await expect(page.locator('body')).toHaveCSS('cursor', 'copy')
  await expect(alert).toBeHidden()
  await page.mouse.up()
  const insertedInBreak = canvas.locator(
    '[data-sigil-id="break"] > a[href="/registration"] > picture > img',
  )
  await expect(insertedInBreak).toHaveAttribute('data-sigil-selected', '1')
  await expect(images).toHaveCount(3)
  await expect(canvas.locator('a a')).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+z')
  expect((await snapshot()).doc).toEqual(beforeDrag.doc)
  await attach(info, 'link-placement', {
    rejectedCursor: 'not-allowed',
    allowedCursor: 'copy',
    preservedSelectionAndHistory: true,
  })
  expect(errors).toEqual([])
})

test.describe('320 px 觸控工作坊', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

  test('將已上傳的手機封面存為範本，在另一份草稿重用並下載離線成品', async ({
    page,
    browser,
  }, info) => {
    const errors = await prepareDemo(page)
    const response = await page.goto('/activity/')
    expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
    const frame = page.locator('.sigil-canvas-iframe')
    const original = frame.contentFrame().locator('img[data-sigil-id="activity-image"]')
    await expect(original).toHaveJSProperty('naturalWidth', 1200)
    const portrait = await original.evaluate((img: HTMLImageElement) => {
      const crop = document.createElement('canvas')
      crop.width = 160
      crop.height = 240
      crop.getContext('2d')!.drawImage(img, 340, 0, 520, 780, 0, 0, 160, 240)
      return crop.toDataURL('image/png')
    })
    await selectPhoto(page, frame, original, true)
    await button(page, '圖層／設定').tap()
    const settings = page.locator('[data-compact-panel="settings"]')
    await button(settings, '元件設定').tap()
    await button(
      settings.getByRole('group', { name: '手機版圖片', exact: true }),
      '選擇手機圖片',
    ).tap()
    const chooser = page.waitForEvent('filechooser')
    await button(page.getByRole('dialog', { name: '媒體庫' }), '加入裝置照片').tap()
    await (
      await chooser
    ).setFiles({
      name: '海報直式封面.png',
      mimeType: 'image/png',
      buffer: Buffer.from(portrait.split(',')[1]!, 'base64'),
    })
    await expect(original).toHaveJSProperty('currentSrc', portrait)
    await button(settings, '關閉面板').tap()
    async function tool(host: Page, name: string) {
      const control = button(host, name)
      if (!(await control.isVisible())) await button(host, '更多工具').tap()
      await control.tap()
    }
    await tool(page, '存檔')
    await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
      '活動頁已儲存到此瀏覽器。',
    )
    const draftKey = 'sigil-demo-activity-v1'
    const sourceDraft = await page.evaluate((key) => localStorage.getItem(key), draftKey)
    expect(sourceDraft).toBeTruthy()
    const saveDialog = page.getByRole('dialog', { name: '存為範本', exact: true })
    await tool(page, '存為範本')
    const label = '版畫雙尺寸封面'
    await saveDialog.getByRole('textbox', { name: '範本名稱' }).fill(label)
    await saveDialog.locator('summary').filter({ hasText: '預覽範本' }).tap()
    const devices = saveDialog.getByRole('group', { name: '預覽裝置', exact: true })
    await button(devices, '手機').tap()
    const preview = saveDialog.frameLocator('iframe').locator('img')
    await expect.poll(() => sizes(preview)).toEqual([[160, 240]])
    const geometry = await saveDialog.evaluate((dialog) => {
      const box = dialog.getBoundingClientRect()
      return {
        x: box.x,
        right: box.right,
        width: box.width,
        overflow: dialog.scrollWidth - dialog.clientWidth,
      }
    })
    expect(geometry.x).toBeGreaterThanOrEqual(0)
    expect(geometry.right).toBeLessThanOrEqual(320)
    expect(geometry.overflow).toBeLessThanOrEqual(1)
    for (const control of [
      button(devices, '桌面'),
      button(devices, '手機'),
      button(saveDialog, '儲存範本'),
    ])
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await shot(page, info, 'touch-preview')
    await button(saveDialog, '儲存範本').tap()
    await expect(button(saveDialog, '完成')).toBeVisible()
    const records = await storedActivityTemplates(page)
    expect(Object.keys(records)).toHaveLength(1)
    const template = Object.values(records)[0]!
    expect(template.label).toBe(label)
    const stored = JSON.parse(template.document)
    expect(stored.format).toBe('workshop-photos-v2')
    expect(stored.doc.root.tagName).toBe('picture')
    expect(stored.photoRefs).toHaveLength(1)
    expect(stored.doc.root.children[0].id).toBe(stored.photoRefs[0][0])
    expect(stored.doc.root.children[0].attributes.srcset).toBe('/placeholder.svg')
    expect(stored.doc.root.children[1].type).toBe('image')
    expect(template.document).not.toContain('data:image/')
    expect(await page.evaluate((key) => localStorage.getItem(key), draftKey)).toBe(sourceDraft)
    await button(saveDialog, '完成').tap()

    const originalAlt = await original.getAttribute('alt')
    const newAlt = '僅原頁使用的封面說明'
    await button(page, '圖層／設定').tap()
    await button(settings, '元件設定').tap()
    const alt = settings.getByRole('textbox', { name: '替代文字', exact: true })
    await alt.fill(newAlt)
    await alt.press('Tab')
    await expect(original).toHaveAttribute('alt', newAlt)
    await button(settings, '關閉面板').tap()
    expect(await page.evaluate((key) => localStorage.getItem(key), draftKey)).toBe(sourceDraft)
    const target = '冬季版畫作品展'
    const projects = page.locator('.host-options')
    const switcher = projects.locator('summary')
    await switcher.tap()
    await projects.getByRole('textbox', { name: '新草稿名稱' }).fill(target)
    await button(projects, '建立並開啟').tap()
    await expect.poll(() => new URL(page.url()).searchParams.get('draft')).toBe(target)
    const destFrame = page.frameLocator('iframe[title="編輯畫布"]')
    await expect(page.locator('#workspace-title')).toHaveText(target)
    const savedOnSwitch = await page.evaluate((key) => localStorage.getItem(key), draftKey)
    expect(savedOnSwitch).toContain(newAlt)
    await expect(destFrame.getByRole('heading', { name: target })).toBeVisible()
    await expect(destFrame.locator('picture')).toHaveCount(0)
    await button(page, '區塊').tap()
    await page.getByRole('searchbox', { name: '搜尋區塊' }).fill(label)
    await button(page, '插入 ' + label).tap()
    const blocks = page.locator('[data-compact-panel="blocks"]')
    if (await blocks.isVisible()) await button(blocks, '關閉面板').tap()
    const copy = destFrame.locator('picture > img')
    await expect(copy).toHaveAttribute('data-sigil-selected', '1')
    await expect(copy).toHaveAttribute('alt', originalAlt!)
    const id = await copy.getAttribute('data-sigil-id')
    expect(id).toBeTruthy()
    expect(id).not.toBe('activity-image')
    await expect(copy).toHaveJSProperty('currentSrc', portrait)
    await tool(page, '存檔')
    await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
      '活動頁已儲存到此瀏覽器。',
    )
    await page.reload()
    await expect(destFrame.getByRole('heading', { name: target })).toBeVisible()
    await expect(copy).toHaveJSProperty('currentSrc', portrait)
    await expect(copy).toHaveAttribute('data-sigil-id', id!)
    expect(await storedActivityTemplates(page)).toEqual(records)
    await tool(page, '匯出')
    const downloading = page.waitForEvent('download')
    await button(page.getByRole('dialog', { name: '匯出 HTML' }), '下載 .html').tap()
    const file = info.outputPath('winter-showcase.html')
    await (await downloading).saveAs(file)
    const offline = await browser.newContext({
      javaScriptEnabled: false,
      serviceWorkers: 'block',
      viewport: { width: 480, height: 800 },
    })
    try {
      const requests: string[] = []
      await offline.route(/^https?:/, (route) => {
        requests.push(route.request().url())
        return route.abort()
      })
      const reader = await offline.newPage()
      await reader.goto(pathToFileURL(file).href)
      await expect(reader.getByRole('heading', { name: target })).toBeVisible()
      const image = reader.locator('picture > img')
      await expect(reader.locator('picture > source')).toHaveAttribute('srcset', portrait)
      await expect.poll(() => sizes(image)).toEqual([[160, 240]])
      await reader.setViewportSize({ width: 481, height: 800 })
      await expect.poll(() => sizes(image)).toEqual([[1200, 800]])
      expect(requests).toEqual([])
      await attach(info, 'cross-document', {
        target,
        copyId: id,
        geometry,
        templateRefs: stored.photoRefs.length,
        at480: [160, 240],
        at481: [1200, 800],
        requests,
      })
    } finally {
      await offline.close()
    }
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await switcher.tap()
    const defaultDraft = projects.getByRole('link', { name: '預設草稿', exact: true })
    await expect(projects.locator('[aria-current="page"]')).toHaveText(target)
    await expect(defaultDraft).toBeInViewport()
    await shot(page, info, 'touch-drafts')
    await defaultDraft.tap()
    await expect.poll(() => new URL(page.url()).searchParams.has('draft')).toBe(false)
    await expect(original).toHaveJSProperty('currentSrc', portrait)
    await expect(frame.contentFrame().locator('picture')).toHaveCount(1)
    await expect(original).toHaveAttribute('alt', newAlt)
    expect(await page.evaluate((key) => localStorage.getItem(key), draftKey)).toBe(savedOnSwitch)
    await switcher.tap()
    await projects.getByRole('link', { name: target, exact: true }).tap()
    await expect(page.locator('#workspace-title')).toHaveText(target)
    await expect(copy).toHaveAttribute('data-sigil-id', id!)
    expect(errors).toEqual([])
  })
})

test('兩個分頁儲存同一份草稿時，切換會保留未存編輯與目的頁', async ({ page, context }, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const initial = await page.goto('/activity/')
  expect(await initial?.headerValue('content-security-policy')).toBe(enforcedPolicy)
  const menu = page.locator('.host-options')
  const toggle = menu.locator('summary')
  const target = '晚場展覽'
  await toggle.click()
  await menu.getByRole('textbox', { name: '新草稿名稱' }).fill(target)
  await button(menu, '建立並開啟').click()
  await expect(page.locator('#workspace-title')).toHaveText(target)
  const key = 'sigil-demo-activity-page-v1:' + target
  const savedTarget = await page.evaluate((key) => localStorage.getItem(key), key)
  expect(savedTarget).toBeTruthy()
  await toggle.click()
  await menu.getByRole('link', { name: '預設草稿', exact: true }).click()
  await expect.poll(() => new URL(page.url()).searchParams.has('draft')).toBe(false)
  const other = await context.newPage()
  const otherErrors = await prepareDemo(other)
  await other.setViewportSize({ width: 1440, height: 900 })
  const response = await other.goto('/activity/')
  expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
  async function editTitle(editor: Page, text: string) {
    const frame = editor.locator('.sigil-canvas-iframe')
    const heading = frame.contentFrame().locator('[data-sigil-id="activity-title"]')
    await selectPhoto(editor, frame, heading)
    await editor
      .locator('.sigil-inspector')
      .getByRole('textbox', { name: '內容', exact: true })
      .fill(text)
    await expect(heading).toHaveText(text)
  }
  const pendingTitle = '尚未儲存的展覽主題'
  const savedTitle = '另一位編輯儲存的展覽主題'
  await editTitle(page, pendingTitle)
  await editTitle(other, savedTitle)
  await button(other, '存檔').click()
  await expect(other.locator('#workspace-title')).toHaveText(savedTitle)
  await toggle.click()
  await menu.getByRole('link', { name: target, exact: true }).click()
  await expect(
    menu.getByRole('navigation', { name: '本機草稿' }).getByRole('status'),
  ).toContainText('目前草稿未能儲存')
  await expect(page.locator('#page-status')).toContainText('本機草稿已變更')
  expect(new URL(page.url()).searchParams.has('draft')).toBe(false)
  await expect(
    page.frameLocator('iframe[title="編輯畫布"]').getByRole('heading', { name: pendingTitle }),
  ).toBeVisible()
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(savedTarget)
  const persisted = await page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))
  expect(persisted).toContain(savedTitle)
  expect(persisted).not.toContain(pendingTitle)
  await attach(info, 'draft-conflict', {
    pendingTitle,
    savedTitle,
    target,
    stayedOnSource: true,
    destinationUnmodified: true,
  })
  expect([...errors, ...otherErrors]).toEqual([])
})

test('比較舊圖片範本時不載入未顯示的網址，仍可查看目前的封面', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  const requested: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.includes('unopened-exhibition-'))
      requested.push(request.url())
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  const response = await page.goto(
    '/fixtures/viewport-sdk.html?image-width&mobile-image&templates&archived-picture',
  )
  expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
  const frame = page.locator('.sigil-canvas-iframe')
  const selected = frame.contentFrame().locator('[data-sigil-id="cover-photo"]')
  await selectPhoto(page, frame, selected)
  await button(page, 'Save as Template').press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Save as template', exact: true })
  await dialog.getByRole('radio', { name: 'Update existing template' }).check()
  await dialog.getByRole('combobox', { name: 'Template to update' }).selectOption('archive-photo')
  await dialog.locator('summary').filter({ hasText: 'Compare versions' }).press('Enter')
  const devices = dialog.getByRole('group', { name: 'Preview device', exact: true })
  await button(dialog, 'Current template').press('Enter')
  const preview = dialog.frameLocator('iframe')
  for (const size of ['Mobile', 'Desktop']) {
    await button(devices, size).press('Enter')
    await expect(
      preview.getByRole('img', { name: 'Archived printmaking exhibition' }),
    ).toBeVisible()
    await expect(preview.locator('img')).toHaveCount(0)
    await expect(
      dialog.getByText('The image for this device is unavailable in the preview.'),
    ).toBeVisible()
  }
  await button(dialog, 'After update').press('Enter')
  await expect.poll(() => sizes(preview.locator('img'))).toEqual([[1200, 800]])
  await button(dialog, 'Cancel').press('Enter')
  await expect(selected).toHaveAttribute('data-sigil-selected', '1')
  expect(requested).toEqual([])
  expect(errors).toEqual([])
  await attach(info, 'unloaded-template-images', {
    requests: requested,
    revisedDesktop: [1200, 800],
  })
})
