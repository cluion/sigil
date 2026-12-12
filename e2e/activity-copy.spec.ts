import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { prepareDemo } from './demo-fixture'
import { enforcedPolicy } from './security-policy'

test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const defaultDraft = 'sigil-demo-activity-v1'
const draftKey = (name: string) => 'sigil-demo-activity-page-v1:' + name
const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })
const canvas = (page: Page) => page.frameLocator('iframe[title="編輯畫布"]')
const stored = (page: Page, key: string) => page.evaluate((key) => localStorage.getItem(key), key)

async function openCopy(page: Page) {
  const menu = page.locator('.host-options')
  if (
    !(await menu.locator('summary').evaluate((el) => (el.parentElement as HTMLDetailsElement).open))
  )
    await menu.locator('summary').click()
  await button(menu, '另存副本').click()
  const dialog = page.getByRole('dialog', { name: /另存/ })
  await expect(dialog).toBeVisible()
  return dialog
}

async function editTitle(page: Page, text: string) {
  await page.getByRole('treeitem', { name: '活動標題', exact: true }).click()
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(text)
  await expect(canvas(page).getByRole('heading', { level: 1 })).toHaveText(text)
}

async function screenshot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('activity-copy-' + name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

test('原稿與另一分頁發生存檔衝突時，可從目前修改另存並在新分頁開啟獨立副本', async ({
  page,
  context,
}, info) => {
  const errors = await prepareDemo(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const response = await page.goto('/activity/')
  expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
  const sourceTitle = '早場原稿'
  await editTitle(page, sourceTitle)
  await button(page, '存檔').click()
  await expect(page.locator('#workspace-title')).toHaveText(sourceTitle)

  const other = await context.newPage()
  const otherErrors = await prepareDemo(other)
  await other.setViewportSize({ width: 1440, height: 900 })
  await other.goto(page.url())
  const existing = '已存在的晚場'
  const menu = other.locator('.host-options')
  await menu.locator('summary').click()
  await menu.getByRole('textbox', { name: '新草稿名稱' }).fill(existing)
  await button(menu, '建立並開啟').click()
  await expect(other.locator('#workspace-title')).toHaveText(existing)
  const existingDraft = await stored(other, draftKey(existing))
  expect(existingDraft).toBeTruthy()
  await other.goto('/activity/')
  await expect(canvas(other).getByRole('heading', { level: 1 })).toHaveText(sourceTitle)
  const pending = '本分頁正在編輯的頁面標題'
  const winner = '另一分頁先儲存的標題'
  await editTitle(page, pending)
  await editTitle(other, winner)
  await button(other, '存檔').click()
  await expect(other.locator('#workspace-title')).toHaveText(winner)
  const winningDraft = await stored(other, defaultDraft)
  expect(winningDraft).toContain(winner)
  await button(page, '存檔').click()
  await expect(page.locator('#page-status')).toContainText('本機草稿已變更')

  const recover = button(page, '另存目前修改')
  await recover.click()
  const dialog = page.getByRole('dialog', { name: '另存副本' })
  const name = dialog.getByRole('textbox', { name: '副本名稱' })
  const save = button(dialog, '儲存副本')
  await name.fill(existing)
  await save.press('Enter')
  await expect(dialog).toContainText(/同名|已經有|已存在/)
  expect(await stored(page, draftKey(existing))).toBe(existingDraft)
  expect(await stored(page, defaultDraft)).toBe(winningDraft)
  const title = '晚場工作副本'
  await name.fill(title)
  await save.press('Enter')
  const link = dialog.getByRole('link', { name: '開啟副本（新分頁）' })
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('target', '_blank')
  await screenshot(page, info, 'desktop-success')
  const popup = page.waitForEvent('popup')
  await link.click()
  const copy = await popup
  const copyErrors = await prepareDemo(copy)
  await copy.setViewportSize({ width: 1440, height: 900 })
  await expect(copy.locator('#workspace-title')).toHaveText(title)
  await expect(canvas(copy).getByRole('heading', { level: 1 })).toHaveText(pending)
  expect(new URL(copy.url()).searchParams.get('draft')).toBe(title)
  const independent = '副本才有的文案'
  await editTitle(copy, independent)
  await button(copy, '存檔').click()
  await expect.poll(() => stored(copy, draftKey(title))).toContain(independent)
  await copy.reload()
  await expect(canvas(copy).getByRole('heading', { level: 1 })).toHaveText(independent)
  await expect(copy.locator('#workspace-title')).toHaveText(title)
  await button(dialog, '返回原稿').click()
  await expect(dialog).toHaveCount(0)
  await expect(recover).toBeFocused()
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
  await expect(canvas(page).getByRole('heading', { level: 1 })).toHaveText(pending)
  await button(page, '復原').click()
  await expect(canvas(page).getByRole('heading', { level: 1 })).toHaveText(sourceTitle)
  expect(await stored(page, defaultDraft)).toBe(winningDraft)
  expect(await stored(page, draftKey(existing))).toBe(existingDraft)
  expect([...errors, ...otherErrors, ...copyErrors]).toEqual([])
  await info.attach('conflicting-draft-copy', {
    contentType: 'application/json',
    body: JSON.stringify({
      copyName: title,
      originalWinner: winner,
      capturedHeading: pending,
      independent,
      originalUndo: sourceTitle,
      sameNamePreserved: true,
    }),
  })
})

test.describe('320 px 觸控工作坊', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })
  test('另存未儲存的手機圖片與頁內連結，可獨立重開並下載離線活動頁', async ({
    page,
    browser,
  }, info) => {
    const errors = await prepareDemo(page)
    const response = await page.goto('/activity/')
    expect(await response?.headerValue('content-security-policy')).toBe(enforcedPolicy)
    const image = canvas(page).locator('[data-sigil-id="activity-image"]')
    await expect(image).toHaveJSProperty('naturalWidth', 1200)
    const portrait = await image.evaluate((el: HTMLImageElement) => {
      const c = document.createElement('canvas')
      c.width = 128
      c.height = 192
      c.getContext('2d')!.drawImage(el, 320, 0, 520, 780, 0, 0, c.width, c.height)
      return c.toDataURL('image/png')
    })
    await image.scrollIntoViewIfNeeded()
    const rect = (await image.boundingBox())!
    const frame = (await page.locator('.sigil-canvas-iframe').boundingBox())!
    await page.touchscreen.tap(
      (Math.max(frame.x, rect.x) + Math.min(rect.x + rect.width, frame.x + frame.width)) / 2,
      (Math.max(frame.y, rect.y) + Math.min(rect.y + rect.height, frame.y + frame.height)) / 2,
    )
    await expect(image).toHaveAttribute('data-sigil-selected', '1')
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
      name: '週末直幅版畫.png',
      mimeType: 'image/png',
      buffer: Buffer.from(portrait.split(',')[1]!, 'base64'),
    })
    await expect(image).toHaveJSProperty('currentSrc', portrait)
    const alt = '直幅與桌面共用的版畫封面說明'
    const field = settings.getByRole('textbox', { name: '替代文字', exact: true })
    await field.fill(alt)
    await field.press('Tab')
    await expect(image).toHaveAttribute('alt', alt)
    await button(settings, '關閉面板').tap()
    expect(await stored(page, defaultDraft)).toBeNull()
    const sourceHeading = await canvas(page).getByRole('heading', { level: 1 }).innerText()
    const title = '第二場／親子版畫'
    const dialog = await openCopy(page)
    const name = dialog.getByRole('textbox', { name: '副本名稱' })
    await name.fill(title)
    const save = button(dialog, '儲存副本')
    const geometry = await dialog.evaluate((d) => ({
      x: d.getBoundingClientRect().x,
      right: d.getBoundingClientRect().right,
      overflow: d.scrollWidth - d.clientWidth,
    }))
    expect(geometry.x).toBeGreaterThanOrEqual(0)
    expect(geometry.right).toBeLessThanOrEqual(320)
    expect(geometry.overflow).toBeLessThanOrEqual(1)
    expect((await save.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await screenshot(page, info, 'touch-form')
    await save.tap()
    const link = dialog.getByRole('link', { name: '開啟副本（新分頁）' })
    await expect(link).toBeVisible()
    await screenshot(page, info, 'touch-success')
    const popup = page.waitForEvent('popup')
    await link.tap()
    const copy = await popup
    await copy.setViewportSize({ width: 320, height: 740 })
    await expect(copy.locator('#workspace-title')).toHaveText(title)
    const originalCopy = await stored(copy, draftKey(title))
    expect(originalCopy).toContain('workshop-photos-v2')
    expect(originalCopy).not.toContain('data:image/')
    await copy.reload()
    const copyImage = canvas(copy).locator('picture > img')
    await expect(copyImage).toHaveAttribute('data-sigil-id', 'activity-image')
    await expect(copyImage).toHaveAttribute('alt', alt)
    await expect(copyImage).toHaveJSProperty('currentSrc', portrait)
    await expect(canvas(copy).getByRole('heading', { level: 1 })).toHaveText(sourceHeading)
    await expect(canvas(copy).locator('a[href="#event-info"]')).toHaveCount(1)
    await expect(canvas(copy).locator('#event-info')).toHaveCount(1)
    if (!(await button(copy, '匯出').isVisible())) await button(copy, '更多工具').tap()
    await button(copy, '匯出').tap()
    const downloading = copy.waitForEvent('download')
    await button(copy.getByRole('dialog', { name: '匯出 HTML' }), '下載 .html').tap()
    const file = info.outputPath('workshop-copy.html')
    await (await downloading).saveAs(file)
    const readerContext = await browser.newContext({
      javaScriptEnabled: false,
      serviceWorkers: 'block',
      viewport: { width: 480, height: 800 },
    })
    try {
      const external: string[] = []
      await readerContext.route(/^https?:/, (route) => {
        external.push(route.request().url())
        return route.abort()
      })
      const reader = await readerContext.newPage()
      await reader.goto(pathToFileURL(file).href)
      await expect(reader.getByRole('heading', { level: 1 })).toHaveText(sourceHeading)
      await expect(reader.locator('a[href="#event-info"]')).toHaveCount(1)
      await expect(reader.locator('#event-info')).toHaveCount(1)
      const photo = reader.locator('picture > img')
      await expect(photo).toHaveAttribute('alt', alt)
      await expect(reader.locator('picture > source')).toHaveAttribute('srcset', portrait)
      const dimensions = () =>
        photo.evaluateAll((images: HTMLImageElement[]) =>
          images.map((img) => [img.naturalWidth, img.naturalHeight]),
        )
      await expect.poll(dimensions).toEqual([[128, 192]])
      await reader.setViewportSize({ width: 481, height: 800 })
      await expect.poll(dimensions).toEqual([[1200, 800]])
      expect(external).toEqual([])
    } finally {
      await readerContext.close()
    }
    expect(await stored(page, defaultDraft)).toBeNull()
    expect(errors).toEqual([])
    await info.attach('mobile-copy', {
      contentType: 'application/json',
      body: JSON.stringify({
        geometry,
        copyName: title,
        sourceHeading,
        unsavedSourceKey: null,
        photoReferenceFormat: 'workshop-photos-v2',
        at480: [128, 192],
        at481: [1200, 800],
        offlineRequests: 0,
      }),
    })
  })
})

async function holdDraftWrites(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('sigil-demo-draft-locks', 1)
        open.onupgradeneeded = () => open.result.createObjectStore('writes')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const transaction = db.transaction('writes', 'readwrite')
          let held = true
          window.addEventListener(
            'release-draft-writes',
            () => {
              held = false
            },
            { once: true },
          )
          function keepOpen() {
            transaction.objectStore('writes').count().onsuccess = () => {
              resolve()
              if (held) keepOpen()
            }
          }
          keepOpen()
          db.close()
        }
      }),
  )
}

test('沒有 Web Locks 時，兩個分頁同時另存及儲存原稿都只接受第一筆寫入', async ({
  page,
  context,
}) => {
  await context.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }))
  const other = await context.newPage()
  const pages = [page, other]
  const titles = ['場次 A 草稿', '場次 B 草稿']
  await Promise.all(
    pages.map(async (tab, i) => {
      await tab.goto('/activity/')
      await editTitle(tab, titles[i]!)
    }),
  )
  const copyName = '同時另存的場次'
  const dialogs = await Promise.all(pages.map(openCopy))
  await Promise.all(dialogs.map((dialog) => dialog.getByLabel('副本名稱').fill(copyName)))
  await holdDraftWrites(page)
  await Promise.all(dialogs.map((dialog) => button(dialog, '儲存副本').click()))
  for (const dialog of dialogs)
    await expect(dialog.locator('form')).toHaveAttribute('aria-busy', 'true')
  expect(await stored(page, draftKey(copyName))).toBeNull()
  await page.evaluate(() => dispatchEvent(new Event('release-draft-writes')))
  for (const dialog of dialogs)
    await expect(dialog.locator('form')).not.toHaveAttribute('aria-busy')
  const saved = await Promise.all(dialogs.map((dialog) => dialog.getByRole('link').isVisible()))
  expect(saved.filter(Boolean)).toHaveLength(1)
  expect(await stored(page, draftKey(copyName))).toContain(titles[saved.indexOf(true)])
  await expect(dialogs[saved.indexOf(false)]!).toContainText('已有同名草稿')
  for (const dialog of dialogs) await dialog.locator('[data-copy-close]').click()
  for (const tab of pages) await tab.locator('.host-options > summary').click()
  expect(await stored(page, defaultDraft)).toBeNull()

  await holdDraftWrites(page)
  await Promise.all(pages.map((tab) => button(tab, '存檔').click()))
  expect(await stored(page, defaultDraft)).toBeNull()
  await page.evaluate(() => dispatchEvent(new Event('release-draft-writes')))
  const conflicts = () => Promise.all(pages.map((tab) => tab.locator('#copy-conflict').isVisible()))
  await expect.poll(async () => (await conflicts()).filter(Boolean).length).toBe(1)
  const rejected = await conflicts()
  await expect(pages[rejected.indexOf(true)]!.locator('#page-status')).toContainText(
    '本機草稿已變更',
  )
  expect(await stored(page, defaultDraft)).toContain(titles[rejected.indexOf(false)])
})

test('無法取得跨分頁寫入鎖時，副本與原稿保持原樣', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'locks', { value: undefined })
    Object.defineProperty(window, 'indexedDB', { value: undefined })
  })
  await page.goto('/activity/')
  await editTitle(page, '仍在畫布的標題')
  await button(page, '存檔').click()
  await expect(page.locator('#page-status')).toContainText('無法安全地儲存')
  expect(await stored(page, defaultDraft)).toBeNull()
  const dialog = await openCopy(page)
  await dialog.getByLabel('副本名稱').fill('不能寫入的副本')
  await button(dialog, '儲存副本').click()
  await expect(dialog.getByRole('status')).toContainText('無法安全地儲存')
  expect(await stored(page, draftKey('不能寫入的副本'))).toBeNull()
  await expect(canvas(page).getByRole('heading', { level: 1 })).toHaveText('仍在畫布的標題')
})
