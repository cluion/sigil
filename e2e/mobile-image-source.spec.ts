import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import { pathToFileURL } from 'node:url'
import { prepareDemo } from './demo-fixture'
import { enforcedPolicy } from './security-policy'

// Query the scriptless comparison frames through their hosting document.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

function button(root: Page | Locator, name: string) {
  return root.getByRole('button', { name, exact: true })
}

async function imagePoint(frame: Locator, img: Locator): Promise<[number, number]> {
  await img.scrollIntoViewIfNeeded()
  const image = (await img.boundingBox())!
  const view = (await frame.boundingBox())!
  return [
    (Math.max(image.x, view.x) + Math.min(image.x + image.width, view.x + view.width)) / 2,
    (Math.max(image.y, view.y) + Math.min(image.y + image.height, view.y + view.height)) / 2,
  ]
}

function snapshot(page: Page) {
  return page.evaluate(() => {
    const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
    return {
      doc: editor.toJSON(),
      selected: editor.engine.getSelection(),
      undo: editor.engine.canUndo(),
    }
  })
}

function paintedImage(frame: Locator, id: string) {
  return frame.evaluate((iframe: HTMLIFrameElement, id) => {
    const img = iframe.contentDocument?.querySelector<HTMLImageElement>(
      'img[data-sigil-id="' + id + '"]',
    )
    if (!img?.complete || !img.naturalWidth) return null
    const source = img.closest('picture')?.querySelector('source')
    return {
      viewport: iframe.contentWindow!.innerWidth,
      url: img.currentSrc,
      width: img.naturalWidth,
      height: img.naturalHeight,
      alt: img.alt,
      fallback: img.getAttribute('src'),
      media: source?.media ?? null,
      sourceBoxes: source?.getClientRects().length ?? null,
    }
  }, id)
}

async function shot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('mobile-image-' + name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

test('SDK locates the exact authored use from the image picker without replacing the source', async ({
  page,
}) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/fixtures/viewport-sdk.html?image-width&mobile-image')
  const frame = page.locator('.sigil-canvas-iframe')
  const old = frame.contentFrame().locator('[data-sigil-id="cover-photo"]')
  const src = (await old.getAttribute('src'))!
  await page.evaluate((url) => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.insert(engine.getTree().id, {
      id: 'detail-gallery',
      name: 'Photo location proof',
      type: 'section',
      style: { 'margin-top': '900px' },
      children: [
        {
          id: 'detail-photo',
          type: 'image',
          name: 'Workshop detail',
          attributes: { src: url, alt: 'Ink detail' },
          style: { width: '160px' },
        },
      ],
    })
  }, src)
  await page.mouse.click(...(await imagePoint(frame, old)))
  const tool = page.getByRole('toolbar', { name: 'Component actions', exact: true })
  await button(tool, 'Replace image').press('Enter')
  const media = page.getByRole('dialog', { name: 'Media library', exact: true })
  await media.getByRole('tab', { name: 'Page images', exact: true }).press('Enter')
  await media.getByRole('searchbox').fill('Photo location proof')
  await media.getByRole('button', { name: /^View full image / }).press('Enter')
  await button(media, 'View 2 image locations').press('Enter')
  const entry = media.getByRole('listitem').filter({ hasText: 'Workshop detail' })
  const locate = button(entry, 'Show on Desktop canvas')
  const before = await snapshot(page)
  await expect(locate).toHaveAccessibleDescription('Workshop detail · Photo location proof')
  await locate.press('Enter')
  await expect(media).toBeHidden()
  await expect(tool).toBeFocused()
  await expect(frame.contentFrame().locator('[data-sigil-id="detail-photo"]')).toBeInViewport()
  expect(await snapshot(page)).toEqual({ ...before, selected: 'detail-photo' })
  expect(errors).toEqual([])
})

test('SDK 用鍵盤新增、改選、移除手機版圖，一次復原並保留桌面圖和圖片連結', async ({
  page,
}, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const response = await page.goto('/fixtures/viewport-sdk.html?image-width&mobile-image')
  expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
  const frame = page.locator('.sigil-canvas-iframe')
  const img = frame.contentFrame().getByRole('img', { name: 'People arranging printed papers' })
  await page.mouse.click(...(await imagePoint(frame, img)))
  await expect(img).toHaveAttribute('data-sigil-selected', '1')
  const layout = () =>
    img.evaluate((el) => {
      const { x, y, width, height } = el.getBoundingClientRect()
      return { x, y, width, height }
    })
  const originalLayout = await layout()
  const before = await snapshot(page)
  const desktop = await paintedImage(frame, 'cover-photo')
  expect(desktop).toMatchObject({ width: 1200, height: 800, media: null })
  const group = page.getByRole('group', { name: 'Mobile image', exact: true })
  const choose = button(group, 'Choose mobile image')
  const change = button(group, 'Change mobile image')
  const reset = button(group, 'Use default image')
  await expect(page.getByRole('textbox', { name: 'Image', exact: true })).toBeVisible()
  await choose.press('Enter')
  const media = page.getByRole('dialog', { name: 'Media library' })
  await expect(button(media, 'Close')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(choose).toBeFocused()
  expect(await snapshot(page)).toEqual(before)

  await choose.press('Enter')
  await button(media, 'Mountain illustration').press('Enter')
  await expect(media).toHaveCount(0)
  await expect(change).toBeFocused()
  await expect(page.getByRole('textbox', { name: 'Default image', exact: true })).toBeVisible()
  const added = await snapshot(page)
  expect(added.selected).toBe('cover-photo')
  expect(added.undo).toBe(true)
  const mobile = {
    url: expect.stringContaining('placeholder'),
    width: 1200,
    height: 600,
    alt: desktop!.alt,
    fallback: desktop!.fallback,
  }
  const unchanged = {
    url: desktop!.url,
    width: desktop!.width,
    height: desktop!.height,
    alt: desktop!.alt,
    fallback: desktop!.fallback,
  }
  await expect.poll(() => paintedImage(frame, 'cover-photo')).toMatchObject(unchanged)
  expect(await layout()).toEqual(originalLayout)
  await expect(img.locator('xpath=ancestor::a')).toHaveAttribute('href', '/registration')
  await page.keyboard.press('ControlOrMeta+z')
  expect((await snapshot(page)).doc).toEqual(before.doc)
  await expect(choose).toBeVisible()
  await page.keyboard.press('ControlOrMeta+Shift+z')
  expect((await snapshot(page)).doc).toEqual(added.doc)

  await button(page, 'Preview').press('Enter')
  await button(page, 'Compare devices').press('Enter')
  const compare = page.getByRole('dialog', { name: 'Compare devices' })
  const pair = () =>
    Promise.all(
      [compare.locator('iframe').first(), compare.locator('iframe').last()].map((f) =>
        paintedImage(f, 'cover-photo'),
      ),
    )
  await expect.poll(pair).toMatchObject([
    { ...unchanged, viewport: 1024, sourceBoxes: 0 },
    { ...mobile, viewport: 375, sourceBoxes: 0 },
  ])
  const panes = await pair()
  await expect(
    compare.getByText('The selected component is not visible at this size.', { exact: true }),
  ).toHaveCount(0)
  await shot(page, info, 'compare')
  await button(compare, 'Close').press('Enter')
  await button(page, 'Back to editing').press('Enter')
  await button(page, 'Mobile').press('Enter')
  await expect.poll(() => paintedImage(frame, 'cover-photo')).toMatchObject(mobile)

  const tool = button(
    page.getByRole('toolbar', { name: 'Component actions' }),
    'Change mobile image',
  )
  await tool.press('Enter')
  await expect(button(media, 'Mountain illustration')).toHaveAttribute('aria-current', 'true')
  await page.keyboard.press('Escape')
  await expect(tool).toBeFocused()
  expect((await snapshot(page)).doc).toEqual(added.doc)
  await page.mouse.dblclick(...(await imagePoint(frame, img)))
  await expect(button(media, 'Mountain illustration')).toHaveAttribute('aria-current', 'true')
  await media.getByRole('tab', { name: 'Page images' }).press('Enter')
  await expect(media.locator('button[aria-current="true"]')).toHaveAccessibleName(/placeholder/)
  await media.getByRole('tab', { name: 'Image URL' }).press('Enter')
  const address = media.getByRole('textbox', { name: 'Image URL', exact: true })
  const stamp = 'https://placehold.co/200x120?text=Stamp'
  await address.fill(stamp)
  await address.press('Enter')
  const use = media.getByRole('button', { name: 'Use image', exact: true })
  await expect(use).toBeEnabled()
  await use.press('Enter')
  await expect
    .poll(() => paintedImage(frame, 'cover-photo'))
    .toMatchObject({ ...mobile, url: stamp, width: 200, height: 120 })
  const changed = await snapshot(page)
  await reset.press('Enter')
  await expect(choose).toBeFocused()
  await expect(page.getByRole('textbox', { name: 'Image', exact: true })).toBeVisible()
  expect((await snapshot(page)).doc).toEqual(before.doc)
  await expect
    .poll(() => paintedImage(frame, 'cover-photo'))
    .toMatchObject({ ...unchanged, media: null })
  await page.keyboard.press('ControlOrMeta+z')
  expect((await snapshot(page)).doc).toEqual(changed.doc)
  await page.keyboard.press('ControlOrMeta+z')
  expect((await snapshot(page)).doc).toEqual(added.doc)
  await page.keyboard.press('ControlOrMeta+z')
  expect((await snapshot(page)).doc).toEqual(before.doc)
  expect(errors).toEqual([])
  await info.attach('authoring', {
    body: JSON.stringify({
      panes,
      originalLayout,
      changedPhoto: stamp,
      selected: changed.selected,
    }),
    contentType: 'application/json',
  })
})

const uploaded = {
  name: '手機用印刷色票.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGO4oxEKQQxwFgBUGggXKr8ekwAAAABJRU5ErkJggg==',
    'base64',
  ),
}

test.describe('320px 觸控 Studio', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })
  test('從素材庫上傳手機用圖，儲存重開及離線下載都在 480px 換圖', async ({
    page,
    browser,
  }, info) => {
    const errors = await prepareDemo(page)
    const response = await page.goto('/activity/')
    expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
    const frame = page.locator('.sigil-canvas-iframe')
    const img = frame.contentFrame().locator('img[data-sigil-id="activity-image"]')
    await expect(img).toHaveJSProperty('naturalWidth', 1200)
    const fallback = await img.getAttribute('src')
    const alt = await img.getAttribute('alt')
    await page.touchscreen.tap(...(await imagePoint(frame, img)))
    await expect(img).toHaveAttribute('data-sigil-selected', '1')
    await button(page, '圖層／設定').tap()
    const settings = page.locator('[data-compact-panel="settings"]')
    await button(settings, '元件設定').tap()
    const group = settings.getByRole('group', { name: '手機版圖片', exact: true })
    const choose = button(group, '選擇手機圖片')
    await choose.tap()
    const media = page.getByRole('dialog', { name: '媒體庫' })
    const picker = page.waitForEvent('filechooser')
    await button(media, '加入裝置照片').tap()
    await (await picker).setFiles(uploaded)
    await expect(media).toHaveCount(0)
    await expect(img).toHaveJSProperty('naturalWidth', 3)
    await expect(img).toHaveAttribute('src', fallback!)
    await expect(img).toHaveAttribute('alt', alt!)
    const touch = await group.getByRole('button').evaluateAll((buttons) =>
      buttons.map((el) => {
        const box = el.getBoundingClientRect()
        return { label: el.textContent, width: box.width, height: box.height }
      }),
    )
    expect(touch.length).toBeGreaterThanOrEqual(2)
    for (const control of touch)
      expect(Math.min(control.width, control.height)).toBeGreaterThanOrEqual(44)
    expect(await settings.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    await group.scrollIntoViewIfNeeded()
    await shot(page, info, 'settings-320')
    await button(settings, '關閉面板').tap()
    await button(page, '更多工具').tap()
    await button(page, '存檔').tap()
    await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
      '活動頁已儲存到此瀏覽器。',
    )
    const saved = await page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1')!)
    expect(saved).not.toContain('data:image/')
    const envelope = JSON.parse(saved)
    expect(envelope.format).toBe('workshop-photos-v2')
    expect(envelope.photoRefs).toHaveLength(1)
    await page.reload()
    await expect(img).toHaveJSProperty('naturalWidth', 3)
    await expect(img).toHaveAttribute('alt', alt!)
    await expect(img).toHaveAttribute('src', fallback!)
    const restored = await paintedImage(frame, 'activity-image')
    expect(restored?.url).toMatch(/^data:image\/png;base64,/)
    await button(page, '更多工具').tap()
    await button(page, '匯出').tap()
    const download = page.waitForEvent('download')
    await button(page.getByRole('dialog', { name: '匯出 HTML' }), '下載 .html').tap()
    const file = info.outputPath('workshop.html')
    await (await download).saveAs(file)
    const reader = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 480, height: 800 },
    })
    const network: string[] = []
    try {
      await reader.route(/^https?:/, (route) => {
        network.push(route.request().url())
        return route.abort()
      })
      const exported = await reader.newPage()
      await exported.goto(pathToFileURL(file).href)
      await expect(exported.locator('meta[name=viewport]')).toHaveAttribute(
        'content',
        /width=device-width/,
      )
      const image = exported.getByRole('img', { name: alt!, exact: true })
      await expect(image).toHaveJSProperty('naturalWidth', 3)
      const pixel = await image.evaluate((img: HTMLImageElement) => {
        const ctx = document.createElement('canvas').getContext('2d')!
        ctx.drawImage(img, 0, 0)
        return Array.from(ctx.getImageData(0, 0, 1, 1).data)
      })
      expect(pixel).toEqual([220, 40, 85, 255])
      await exported.setViewportSize({ width: 481, height: 800 })
      await expect(image).toHaveJSProperty('naturalWidth', 1200)
      await expect(image).toHaveJSProperty('naturalHeight', 800)
      expect(await image.evaluate((el: HTMLImageElement) => el.currentSrc.split(',')[0])).toBe(
        'data:image/webp;base64',
      )
      expect(network).toEqual([])
      await info.attach('local-draft', {
        body: JSON.stringify({
          touch,
          format: envelope.format,
          photoRefs: envelope.photoRefs.length,
          restored: [restored?.width, restored?.height],
          at480: { width: 3, height: 2, pixel },
          at481: { width: 1200, height: 800 },
          network,
        }),
        contentType: 'application/json',
      })
    } finally {
      await reader.close()
    }
    const incompatible = JSON.stringify({ ...envelope, format: 'workshop-photos-v1' })
    await page.evaluate(
      (draft) => localStorage.setItem('sigil-demo-activity-v1', draft),
      incompatible,
    )
    await page.reload()
    await expect(page.locator('#page-status')).toContainText('已保留原資料')
    expect(await page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))).toBe(
      incompatible,
    )
    expect(errors).toEqual([])
  })
})
