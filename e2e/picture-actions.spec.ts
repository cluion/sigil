import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'
import { enforcedPolicy } from './security-policy'

const picture = 'picture[data-mobile-picture="v1"]'
const source = 'source[data-mobile-image="v1"]'

function button(root: Page | Locator, name: string) {
  return root.getByRole('button', { name, exact: true })
}

async function selectPhoto(page: Page, frame: Locator, img: Locator, touch = false) {
  await img.scrollIntoViewIfNeeded()
  const image = (await img.boundingBox())!
  const view = (await frame.boundingBox())!
  const x = (Math.max(image.x, view.x) + Math.min(image.x + image.width, view.x + view.width)) / 2
  const y = (Math.max(image.y, view.y) + Math.min(image.y + image.height, view.y + view.height)) / 2
  if (touch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  await expect(img).toHaveAttribute('data-sigil-selected', '1')
}

function imageSizes(images: Locator) {
  return images.evaluateAll((nodes) =>
    nodes.map((node) => {
      const img = node as HTMLImageElement
      return [img.naturalWidth, img.naturalHeight]
    }),
  )
}

async function attach(info: TestInfo, label: string, data: unknown) {
  await info.attach(label, { contentType: 'application/json', body: JSON.stringify(data) })
}

async function screenshot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('picture-actions-' + name, {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
}

test('SDK 從畫布複製有連結的響應式圖片，保留兩組圖源、獨立換圖並一步刪除', async ({
  page,
}, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const response = await page.goto(
    '/fixtures/viewport-sdk.html?image-width&mobile-image&insert-blocks',
  )
  expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
  const frame = page.locator('.sigil-canvas-iframe')
  const canvas = frame.contentFrame()
  const original = canvas.locator('img[data-sigil-id="cover-photo"]')
  await selectPhoto(page, frame, original)
  const group = page.getByRole('group', { name: 'Mobile image', exact: true })
  await button(group, 'Choose mobile image').press('Enter')
  const media = page.getByRole('dialog', { name: 'Media library' })
  await button(media, 'Mountain illustration').press('Enter')
  await expect(media).toHaveCount(0)
  const toolbar = page.getByRole('toolbar', { name: 'Component actions' })
  const document = () =>
    page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
  const before = await document()
  await button(toolbar, 'Duplicate component').press('Enter')
  const links = canvas.locator('a[href="/registration"]')
  const images = canvas.getByRole('img', { name: 'People arranging printed papers' })
  const selected = canvas.locator('img[data-sigil-selected="1"]')
  await expect(images).toHaveCount(2)
  const copies = await links.evaluateAll((nodes) =>
    nodes.map((node) => ({
      href: node.getAttribute('href'),
      pictures: node.querySelectorAll('picture').length,
      sources: node.querySelectorAll('source').length,
      images: node.querySelectorAll('img').length,
      selected: node.querySelector('img[data-sigil-selected]')?.getAttribute('data-sigil-id'),
    })),
  )
  await attach(info, 'after-duplicate', copies)
  expect(copies).toEqual([
    { href: '/registration', pictures: 1, sources: 1, images: 1 },
    { href: '/registration', pictures: 1, sources: 1, images: 1, selected: expect.any(String) },
  ])
  await expect(links.nth(1).locator('img')).toHaveAttribute('data-sigil-selected', '1')
  const cloneId = (await selected.getAttribute('data-sigil-id'))!
  expect(cloneId).not.toBe('cover-photo')
  const afterDuplicate = await document()
  await page.keyboard.press('ControlOrMeta+z')
  expect(await document()).toEqual(before)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  expect(await document()).toEqual(afterDuplicate)
  await selectPhoto(page, frame, links.nth(1).locator('img'))
  await button(page, 'Mobile').press('Enter')
  await expect
    .poll(() => imageSizes(images))
    .toEqual([
      [1200, 600],
      [1200, 600],
    ])
  await button(toolbar, 'Change mobile image').press('Enter')
  await media.getByRole('tab', { name: 'Page images' }).press('Enter')
  await button(media, 'Workshop cover').press('Enter')
  await expect
    .poll(() => imageSizes(images))
    .toEqual([
      [1200, 600],
      [1200, 800],
    ])
  await screenshot(page, info, 'independent-copies')
  const properties = page.locator('.sigil-sdk-settings')
  const preview = properties.locator('.sigil-img-preview')
  const picker = button(properties, 'Choose image')
  const bounds = (await properties.boundingBox())!
  const thumb = (await preview.boundingBox())!
  const pick = (await picker.boundingBox())!
  await attach(info, 'sdk-image-field', { panel: bounds, preview: thumb, pick })
  for (const box of [thumb, pick]) {
    expect(box.x).toBeGreaterThanOrEqual(bounds.x - 1)
    expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width + 1)
  }
  expect(thumb.height).toBeLessThanOrEqual(120)
  await picker.click()
  await expect(media).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(picker).toBeFocused()
  const changed = await document()
  await button(toolbar, 'Delete component').press('Enter')
  await expect(links).toHaveCount(1)
  await expect(canvas.locator(picture)).toHaveCount(1)
  await expect(canvas.locator(source)).toHaveCount(1)
  await expect(original).toHaveJSProperty('naturalHeight', 600)
  await page.keyboard.press('ControlOrMeta+z')
  expect(await document()).toEqual(changed)
  await button(page, 'Desktop').press('Enter')
  await expect
    .poll(() => imageSizes(images))
    .toEqual([
      [1200, 800],
      [1200, 800],
    ])
  await selectPhoto(page, frame, links.nth(1).locator('img'))
  await button(toolbar, 'Add block here').press('Enter')
  const position = page.getByRole('combobox', { name: 'Insertion position' })
  await expect(position).toHaveValue('after')
  await button(page, 'Insert Note').press('Enter')
  const note = links.nth(1).locator('+ [data-sigil-id]')
  await expect(note).toHaveText('Bring a notebook')
  await expect(note).toHaveAttribute('data-sigil-selected', '1')
  await page.keyboard.press('ControlOrMeta+z')
  expect(await document()).toEqual(changed)

  const clone = links.nth(1).locator('img')
  const destination = canvas.locator('[data-sigil-id="break"]')
  await selectPhoto(page, frame, clone)
  const from = (await clone.boundingBox())!
  const to = (await destination.boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 18 })
  await page.mouse.up()
  const dragged = destination.locator('a[href="/registration"] > picture > img')
  await expect(dragged).toHaveAttribute('data-sigil-id', cloneId)
  await expect(dragged).toHaveAttribute('data-sigil-selected', '1')
  await expect(destination.locator('picture > source')).toHaveCount(1)
  await page.keyboard.press('ControlOrMeta+z')
  expect(await document()).toEqual(changed)

  await selectPhoto(page, frame, clone)
  await button(toolbar, 'Duplicate component').focus()
  await page.keyboard.press('ControlOrMeta+c')
  await page.keyboard.press('ControlOrMeta+v')
  await expect(links).toHaveCount(3)
  const pasted = links.nth(2).locator('picture > img')
  await expect(pasted).toHaveAttribute('data-sigil-selected', '1')
  await expect(links.nth(2).locator('picture > source')).toHaveAttribute(
    'srcset',
    (await clone.getAttribute('src')) as string,
  )
  await page.keyboard.press('ControlOrMeta+z')
  expect(await document()).toEqual(changed)
  expect(errors).toEqual([])
})

test.describe('320 px 觸控工作坊', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })

  test('把活動圖的副本搬到資訊區，重開及離線下載保留兩組裝置照片', async ({
    page,
    browser,
  }, info) => {
    const errors = await prepareDemo(page)
    const response = await page.goto('/activity/')
    expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
    const frame = page.locator('.sigil-canvas-iframe')
    const canvas = frame.contentFrame()
    const hero = canvas.locator('[data-sigil-id="activity-hero"]')
    const details = canvas.locator('#event-info')
    const original = hero.locator('img[data-sigil-id="activity-image"]')
    await expect(original).toHaveJSProperty('naturalWidth', 1200)
    const portrait = await original.evaluate((img: HTMLImageElement) => {
      const output = document.createElement('canvas')
      output.width = 160
      output.height = 240
      output.getContext('2d')!.drawImage(img, 340, 0, 520, 780, 0, 0, 160, 240)
      return output.toDataURL('image/png').split(',')[1]!
    })
    await selectPhoto(page, frame, original, true)
    await button(page, '圖層／設定').tap()
    const settings = page.locator('[data-compact-panel="settings"]')
    await button(settings, '元件設定').tap()
    const group = settings.getByRole('group', { name: '手機版圖片', exact: true })
    await button(group, '選擇手機圖片').tap()
    const chooser = page.waitForEvent('filechooser')
    await button(page.getByRole('dialog', { name: '媒體庫' }), '加入裝置照片').tap()
    await (
      await chooser
    ).setFiles({
      name: '直式工作坊封面.png',
      mimeType: 'image/png',
      buffer: Buffer.from(portrait, 'base64'),
    })
    await expect(original).toHaveJSProperty('naturalWidth', 160)
    await button(settings, '關閉面板').tap()

    const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
    async function action(name: string) {
      const control = button(toolbar, name)
      if (!(await control.isVisible())) await button(toolbar, '更多元件操作').tap()
      await control.tap()
    }
    await action('複製元件')
    await expect(hero.locator(picture)).toHaveCount(2)
    await expect(hero.locator(source)).toHaveCount(2)
    const clone = hero.locator('img[data-sigil-selected="1"]')
    const cloneId = (await clone.getAttribute('data-sigil-id'))!
    expect(cloneId).toBeTruthy()
    expect(cloneId).not.toBe('activity-image')
    await expect(clone).toHaveJSProperty('naturalWidth', 160)
    await action('移動元件')
    const move = page.getByRole('dialog', { name: '移動元件', exact: true })
    await move.getByRole('combobox', { name: '目的地', exact: true }).selectOption('activity-info')
    await move.getByRole('combobox', { name: '插入位置', exact: true }).selectOption('last')
    const confirm = button(move, '移動')
    await expect(confirm).toBeEnabled()
    await screenshot(page, info, 'touch-move')
    await confirm.tap()
    const moved = details.locator('img[data-sigil-selected="1"]')
    await expect(moved).toHaveAttribute('data-sigil-id', cloneId)
    await expect(hero.locator(picture)).toHaveCount(1)
    await expect(details.locator(':scope > picture:last-child > source')).toHaveCount(1)
    await expect(moved).toHaveJSProperty('naturalWidth', 160)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(hero.locator(picture)).toHaveCount(2)
    await expect(details.locator(picture)).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(details.locator(picture)).toHaveCount(1)

    await button(page, '更多工具').tap()
    await button(page, '存檔').tap()
    await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
      '活動頁已儲存到此瀏覽器。',
    )
    const draft = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('sigil-demo-activity-v1')!),
    )
    expect(draft.format).toBe('workshop-photos-v2')
    const refs: [string, string][] = draft.photoRefs
    expect(refs).toHaveLength(2)
    expect(new Set(refs.map(([slot]) => slot)).size).toBe(2)
    expect(new Set(refs.map(([, file]) => file)).size).toBe(1)
    const liveSources = await canvas
      .locator(source)
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute('srcset')?.startsWith('data:image/png;base64,')),
      )
    expect(liveSources).toEqual([true, true])
    await page.reload()
    await expect(original).toHaveJSProperty('naturalHeight', 240)
    const reloaded = details.locator('picture:last-child img')
    await expect(reloaded).toHaveAttribute('data-sigil-id', cloneId)
    await expect(reloaded).toHaveJSProperty('naturalHeight', 240)
    await button(page, '更多工具').tap()
    await button(page, '匯出').tap()
    const download = page.waitForEvent('download')
    await button(page.getByRole('dialog', { name: '匯出 HTML' }), '下載 .html').tap()
    const file = info.outputPath('workshop-picture-copies.html')
    await (await download).saveAs(file)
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
      const images = reader.locator('picture > img')
      await expect(reader.locator('#event-info > picture:last-child > img')).toHaveCount(1)
      const at480 = [
        [160, 240],
        [160, 240],
      ]
      const at481 = [
        [1200, 800],
        [1200, 800],
      ]
      await expect.poll(() => imageSizes(images)).toEqual(at480)
      await reader.setViewportSize({ width: 481, height: 800 })
      await expect.poll(() => imageSizes(images)).toEqual(at481)
      expect(requests).toEqual([])
      await attach(info, 'saved-pictures', {
        sources: refs.length,
        storedPhotos: new Set(refs.map(([, photo]) => photo)).size,
        at480,
        at481,
        httpRequests: requests.length,
      })
    } finally {
      await offline.close()
    }
    expect(errors).toEqual([])
  })
})
