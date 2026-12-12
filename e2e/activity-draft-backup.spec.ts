import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { prepareDemo } from './demo-fixture'
import { enforcedPolicy } from './security-policy'

const defaultKey = 'sigil-demo-activity-v1'
const namedKey = (name: string) => 'sigil-demo-activity-page-v1:' + name
const canvas = (page: Page) => page.frameLocator('iframe[title="編輯畫布"]')
const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })
const menu = (page: Page) => page.locator('.host-options')
const stored = (page: Page, key: string) => page.evaluate((key) => localStorage.getItem(key), key)

async function pictureData(page: Page, width: number, height: number, color: string) {
  return page.evaluate(
    ([width, height, color]) => {
      const picture = document.createElement('canvas')
      picture.width = width
      picture.height = height
      const ctx = picture.getContext('2d')!
      ctx.fillStyle = color
      ctx.fillRect(0, 0, width, height)
      return picture.toDataURL('image/png')
    },
    [width, height, color] as const,
  )
}

async function uploadPhoto(page: Page, opener: Locator, name: string, url: string) {
  await opener.click()
  const dialog = page.getByRole('dialog', { name: '媒體庫' })
  const chooser = page.waitForEvent('filechooser')
  await button(dialog, '加入裝置照片').click()
  await (
    await chooser
  ).setFiles({
    name,
    mimeType: 'image/png',
    buffer: Buffer.from(url.split(',')[1]!, 'base64'),
  })
  await expect(dialog).toBeHidden()
}

async function photoCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('sigil-workshop-photos', 2)
        open.onupgradeneeded = () => {
          const photos = open.result.createObjectStore('photos', { keyPath: 'id' })
          photos.createIndex('size', 'size')
        }
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const count = db.transaction('photos').objectStore('photos').count()
          count.onsuccess = () => resolve(count.result)
          count.onerror = () => reject(count.error)
          db.close()
        }
      }),
  )
}

test('帶著未儲存的編輯與三種裝置照片在另一個瀏覽器還原草稿', async ({ page, browser }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const response = await page.goto('/activity/')
  expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
  const landscape = await pictureData(page, 96, 64, '#8a2e51')
  const square = await pictureData(page, 64, 64, '#646520')
  const portrait = await pictureData(page, 48, 72, '#184f67')
  await page.getByRole('treeitem', { name: '活動圖片', exact: true }).click()
  await uploadPhoto(
    page,
    button(page.getByRole('toolbar', { name: '元件操作' }), '更換圖片'),
    '活動橫幅.png',
    landscape,
  )
  const image = canvas(page).locator('[data-sigil-id="activity-image"]')
  await expect(image).toHaveJSProperty('currentSrc', landscape)
  const mobile = page
    .locator('.sigil-inspector')
    .getByRole('group', { name: '手機版圖片', exact: true })
  const tablet = page.locator('.sigil-inspector').getByRole('group', { name: '平板版圖片' })
  await uploadPhoto(page, button(tablet, '選擇平板圖片'), '活動平板.png', square)
  await expect(button(tablet, '更換平板圖片')).toBeFocused()
  await page.locator('button[data-device="tablet"]').click()
  await expect(image).toHaveJSProperty('currentSrc', square)
  await page.locator('button[data-device="mobile"]').click()
  await expect(image).toHaveJSProperty('currentSrc', square)
  await expect(
    button(page.getByRole('toolbar', { name: '元件操作' }), '更換平板圖片'),
  ).toBeVisible()
  await expect(mobile.getByText('480 px 以下沿用平板圖片。')).toBeVisible()
  await uploadPhoto(page, button(mobile, '選擇手機圖片'), '活動直幅.png', portrait)
  await expect(image).toHaveJSProperty('currentSrc', portrait)
  await expect(canvas(page).locator('picture > source').first()).toHaveAttribute('srcset', portrait)
  await expect(canvas(page).locator('picture > source').last()).toHaveAttribute('srcset', square)
  await page.locator('button[data-device="desktop"]').click()
  const pendingTitle = '跨瀏覽器的版畫工作坊'
  await page.getByRole('treeitem', { name: '活動標題', exact: true }).click()
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(pendingTitle)
  await menu(page).locator('summary').click()
  const downloading = page.waitForEvent('download')
  await button(menu(page), '下載草稿備份').press('Enter')
  const file = info.outputPath('activity-draft-backup.json')
  await (await downloading).saveAs(file)
  const exported = JSON.parse(await readFile(file, 'utf8'))
  expect(exported.format).toBe('sigil-workshop-backup-v1')
  expect(exported.draft.format).toBe('workshop-photos-v2')
  expect(exported.photos.map((photo: { url: string }) => photo.url).sort()).toEqual(
    [landscape, square, portrait].sort(),
  )
  expect(Object.keys(exported.photos[0]).sort()).toEqual(['id', 'mimeType', 'name', 'size', 'url'])
  expect(await stored(page, defaultKey)).toBeNull()
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')

  const clean = await browser.newContext({ viewport: { width: 320, height: 740 }, hasTouch: true })
  try {
    const target = await clean.newPage()
    const targetErrors = await prepareDemo(target)
    const existingName = '已存在的草稿'
    const original = JSON.stringify({
      version: 1,
      root: { id: 'existing', type: 'text', content: '保留這份草稿' },
    })
    await target.addInitScript(({ key, original }) => localStorage.setItem(key, original), {
      key: namedKey(existingName),
      original,
    })
    await target.goto('/activity/')
    expect(await photoCount(target)).toBe(0)
    await menu(target).locator('summary').tap()
    await button(menu(target), '從備份還原').tap()
    const dialog = target.getByRole('dialog', { name: '從備份還原' })
    await expect(menu(target)).toHaveJSProperty('open', false)
    const input = dialog.getByLabel('JSON 備份檔')
    const submit = button(dialog, '還原為新草稿')
    const name = dialog.getByRole('textbox', { name: '還原後的草稿名稱' })
    await input.setInputFiles({
      name: '缺照片的備份.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ ...exported, photos: [] })),
    })
    await expect(dialog.getByRole('status')).toContainText('裝置照片與草稿參照不符')
    await expect(submit).toBeDisabled()
    expect(await photoCount(target)).toBe(0)
    await input.setInputFiles(file)
    await expect(dialog.getByText(pendingTitle, { exact: true })).toBeVisible()
    await expect(name).toHaveValue(`${pendingTitle}（還原）`)
    await expect(dialog.getByText(/3 張內嵌裝置照片/)).toBeVisible()
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    if (info.project.name === 'chromium')
      await target.screenshot({
        path: info.outputPath('draft-restore-320.png'),
        animations: 'disabled',
      })
    await name.fill(existingName)
    await submit.tap()
    await expect(dialog.getByRole('status')).toContainText('已有同名草稿')
    await expect(name).toBeFocused()
    expect(await stored(target, namedKey(existingName))).toBe(original)
    expect(await photoCount(target)).toBe(0)

    const restoredName = '還原的版畫工作坊'
    await target.evaluate((key) => {
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (name, value) {
        if (name === key) throw new DOMException('Test quota exceeded', 'QuotaExceededError')
        return setItem.call(this, name, value)
      }
      window.addEventListener(
        'restore-storage-write',
        () => {
          Storage.prototype.setItem = setItem
        },
        { once: true },
      )
    }, namedKey(restoredName))
    await name.fill(restoredName)
    await submit.tap()
    await expect(dialog.getByRole('status')).toContainText('無法建立還原草稿')
    expect(await stored(target, namedKey(restoredName))).toBeNull()
    await target.evaluate(() => window.dispatchEvent(new Event('restore-storage-write')))
    await submit.tap()
    const open = dialog.getByRole('link', { name: '開啟還原草稿（新分頁）' })
    await expect(open).toBeFocused()
    expect(await photoCount(target)).toBe(3)
    const raw = (await stored(target, namedKey(restoredName)))!
    expect(raw).toContain('workshop-photos-v2')
    expect(raw).not.toContain('data:image/')
    const newPage = target.waitForEvent('popup')
    await open.tap()
    const restored = await newPage
    await restored.setViewportSize({ width: 1440, height: 900 })
    await expect(restored.locator('#workspace-title')).toHaveText(restoredName)
    await expect(canvas(restored).getByRole('heading', { level: 1 })).toHaveText(pendingTitle)
    const restoredPhoto = canvas(restored).locator('[data-sigil-id="activity-image"]')
    await expect(restoredPhoto).toHaveJSProperty('currentSrc', landscape)
    await restored.locator('button[data-device="tablet"]').click()
    await expect(restoredPhoto).toHaveJSProperty('currentSrc', square)
    await restored.locator('button[data-device="mobile"]').click()
    await expect(restoredPhoto).toHaveJSProperty('currentSrc', portrait)
    await restored.reload()
    await expect(restoredPhoto).toHaveJSProperty('currentSrc', portrait)
    await expect(canvas(restored).locator('a[href="#event-info"]')).toHaveCount(1)
    await restored.getByRole('treeitem', { name: '活動圖片', exact: true }).click()
    await button(restored.getByRole('toolbar', { name: '元件操作' }), '更換手機圖片').click()
    const library = restored.getByRole('dialog', { name: '媒體庫' })
    await library.getByRole('combobox', { name: '圖片方向' }).selectOption('portrait')
    await expect(button(library, '活動直幅.png')).toHaveAccessibleDescription(
      /48 × 72 px.*本頁使用 1 次/,
    )
    await expect(library.locator('.sigil-media-card')).toHaveCount(1)
    await button(library, '關閉').click()
    await button(restored.locator('.sigil-topbar'), '匯出').click()
    const downloadingHtml = restored.waitForEvent('download')
    await button(restored.getByRole('dialog', { name: '匯出 HTML' }), '下載 .html').click()
    const html = info.outputPath('responsive-activity.html')
    await (await downloadingHtml).saveAs(html)
    const offline = await browser.newContext({ serviceWorkers: 'block' })
    try {
      await offline.route(/^https?:/, (route) => route.abort())
      const reader = await offline.newPage()
      await reader.goto(pathToFileURL(html).href)
      const exportedPhoto = reader.locator('picture > img').first()
      for (const [width, source] of [
        [480, portrait],
        [481, square],
        [768, square],
        [769, landscape],
      ] as const) {
        await reader.setViewportSize({ width, height: 800 })
        await expect(exportedPhoto).toHaveJSProperty('currentSrc', source)
      }
    } finally {
      await offline.close()
    }
    expect(await stored(target, defaultKey)).toBeNull()
    expect([...errors, ...targetErrors]).toEqual([])
  } finally {
    await clean.close()
  }
})

test('可還原原生 Sigil 文件並拒絕不受支援的備份格式', async ({ page }) => {
  await prepareDemo(page)
  await page.goto('/activity/')
  await menu(page).locator('summary').press('Enter')
  await button(menu(page), '從備份還原').press('Enter')
  const dialog = page.getByRole('dialog', { name: '從備份還原' })
  const file = dialog.getByLabel('JSON 備份檔')
  const submit = button(dialog, '還原為新草稿')
  const upload = (value: unknown) =>
    file.setInputFiles({
      name: 'backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(value)),
    })
  await upload({ format: 'sigil-workshop-backup-v2', photos: [] })
  await expect(dialog.getByRole('status')).toContainText('備份格式或版本無法還原')
  await expect(submit).toBeDisabled()
  await upload({
    version: 1,
    root: { id: 'raw-doc', type: 'text', tagName: 'h1', content: '純文件備份' },
  })
  const name = '純文件備份（還原）'
  await expect(dialog.getByRole('textbox', { name: '還原後的草稿名稱' })).toHaveValue(name)
  await submit.press('Enter')
  await expect(dialog.getByRole('link', { name: '開啟還原草稿（新分頁）' })).toBeVisible()
  expect(await stored(page, namedKey(name))).toContain('純文件備份')
  await button(dialog, '返回原稿').press('Enter')
  await expect(button(menu(page), '從備份還原')).toBeFocused()
  await expect(menu(page).getByRole('link', { name, exact: true })).toBeVisible()
})
