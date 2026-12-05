import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilApp } from '@cluion/sigil-app'
import { registrationCardPage } from './copy-destination'
import { prepareDemo } from './demo-fixture'

const pricing = 'Pricing 方案價格'
function button(page: Page | Locator, name: string) {
  return page.getByRole('button', { name, exact: true })
}
function canvas(page: Page) {
  return page.frameLocator('iframe[title="編輯畫布"]')
}
async function activate(control: Locator, touch = false) {
  if (touch) await control.tap()
  else await control.press('Enter')
}
async function selectCard(page: Page, touch = false) {
  const card = canvas(page).locator('article#workshop-card')
  await card.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const box = (await card.boundingBox())!
  if (touch) await page.touchscreen.tap(box.x + 6, box.y + 6)
  else await page.mouse.click(box.x + 6, box.y + 6)
  await expect(card).toHaveAttribute('data-sigil-selected', '1')
}
async function planPositions(list: Locator) {
  return list.locator(':scope > [role="listitem"]').evaluateAll((cards) =>
    cards.map((card) => {
      const rect = card.getBoundingClientRect()
      return {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        bottom: Math.round(rect.bottom),
        name: card.getAttribute('aria-label'),
      }
    }),
  )
}

async function checkPrices(dialog: Locator, mobile: boolean) {
  const frame = dialog.locator('iframe')
  const prices = mobile ? ['免費'] : ['免費', 'NT$990', '聯絡我們']
  await expect(dialog.frameLocator('iframe').getByText('免費', { exact: true })).toBeVisible()
  const measured = await frame.evaluate((iframe: HTMLIFrameElement, prices) => {
    const inner = iframe.contentDocument!
    const host = iframe.getBoundingClientRect()
    const scale = host.width / iframe.offsetWidth
    let clip = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
    for (let el: HTMLElement | null = iframe; el; el = el.parentElement) {
      const style = getComputedStyle(el)
      if (el !== iframe && !/auto|hidden|scroll|clip/.test(style.overflow)) continue
      const rect = el.getBoundingClientRect()
      clip = {
        left: Math.max(clip.left, rect.left),
        top: Math.max(clip.top, rect.top),
        right: Math.min(clip.right, rect.right),
        bottom: Math.min(clip.bottom, rect.bottom),
      }
    }
    return {
      clip,
      scroll: inner.scrollingElement!.scrollTop,
      prices: prices.map((label) => {
        const price = Array.from(inner.querySelectorAll('strong')).find(
          (el) => el.textContent === label,
        )!
        const range = inner.createRange()
        range.selectNodeContents(price)
        const r = range.getBoundingClientRect()
        return {
          label,
          top: host.top + r.top * scale,
          bottom: host.top + r.bottom * scale,
          left: host.left + r.left * scale,
          right: host.left + r.right * scale,
        }
      }),
    }
  }, prices)
  expect(measured.scroll).toBe(0)
  for (const bounds of measured.prices) {
    expect(bounds.top, bounds.label).toBeGreaterThanOrEqual(measured.clip.top)
    expect(bounds.left, bounds.label).toBeGreaterThanOrEqual(measured.clip.left)
    expect(bounds.bottom, bounds.label).toBeLessThanOrEqual(measured.clip.bottom)
    expect(bounds.right, bounds.label).toBeLessThanOrEqual(measured.clip.right)
  }
  await expect(button(dialog, '關閉')).toBeInViewport({ ratio: 1 })
  return measured
}

for (const width of [1440, 375]) {
  const touch = width === 375
  test.describe(width + 'px 區塊預覽', () => {
    test.use({ viewport: { width, height: touch ? 812 : 900 }, hasTouch: touch })

    test('活動流程可搜尋並預覽寬窄版面，確認後插入三個場次', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      await activate(button(page, touch ? '區塊' : '新增區塊'), touch)
      const library = page.locator('.sigil-blocks-panel')
      await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('event schedule')
      await activate(button(library, '預覽 活動流程'), touch)
      const dialog = page.getByRole('dialog', { name: '區塊預覽', exact: true })
      for (const [mode, stacked] of [
        ['桌面', false],
        ['手機', true],
      ] as const) {
        await activate(button(dialog, mode), touch)
        const preview = dialog.locator(`iframe[title="${mode}版面預覽"]`)
        await expect(preview).toHaveAttribute('sandbox', 'allow-same-origin')
        const position = await preview.evaluate((frame: HTMLIFrameElement) => {
          const sessions = frame.contentDocument!.querySelectorAll('ul[role=list] > li')
          const item = sessions.item(0)
          const time = item.querySelector('span')!.getBoundingClientRect()
          const title = item.querySelector('h3')!.getBoundingClientRect()
          return {
            count: sessions.length,
            stacked: title.top >= time.bottom,
            timeLeft: time.left,
            titleLeft: title.left,
          }
        })
        expect(position.count).toBe(3)
        expect(position.stacked).toBe(stacked)
        if (stacked) expect(position.titleLeft).toBe(position.timeLeft)
        else expect(position.titleLeft).toBeGreaterThan(position.timeLeft)
        if (info.project.name === 'chromium' && stacked === touch)
          await info.attach('agenda-preview-' + width, {
            body: await page.screenshot({ animations: 'disabled', caret: 'hide' }),
            contentType: 'image/png',
          })
      }
      const heading = canvas(page).getByRole('heading', { name: '活動流程', exact: true })
      await expect(heading).toHaveCount(0)
      await activate(button(dialog, '插入區塊'), touch)
      await expect(dialog).toBeHidden()
      await expect(heading).toBeVisible()
      const inserted = heading.locator('..')
      await expect(inserted.getByRole('listitem')).toHaveCount(3)
      // Playwright can attempt to initialize its script in the script-free preview frame.
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((message) => message !== sandboxDenial)).toEqual([])
    })

    test('預覽定價的兩種版面，關閉後保留文件、搜尋、釘選和焦點', async ({ page }, info) => {
      await page.goto('/activity/')
      const root = canvas(page).locator('[data-sigil-id="activity-root"]')
      const before = await root.innerHTML()
      await activate(button(page, touch ? '區塊' : '新增區塊'), touch)
      const library = page.locator('.sigil-blocks-panel')
      const search = library.getByRole('searchbox', { name: '搜尋區塊' })
      await search.fill('方案')
      const pinned = button(library, '只看已釘選')
      await activate(button(library, '釘選 ' + pricing), touch)
      await activate(pinned, touch)
      const trigger = button(library, '預覽 ' + pricing)
      await activate(trigger, touch)
      const dialog = page.getByRole('dialog', { name: '區塊預覽', exact: true })
      await expect(dialog).toBeVisible()
      const initialDevice = button(dialog, touch ? '手機' : '桌面')
      await expect(initialDevice).toBeFocused()
      await expect(initialDevice).toHaveAttribute('aria-pressed', 'true')
      await info.attach('initial-prices', {
        body: JSON.stringify(await checkPrices(dialog, touch)),
        contentType: 'application/json',
      })
      const measurements = []
      for (const [mode, pixels, columns] of [
        ['桌面', 960, 3],
        ['手機', 375, 1],
      ] as const) {
        const modeButton = button(dialog, mode)
        await activate(modeButton, touch)
        await expect(modeButton).toHaveAttribute('aria-pressed', 'true')
        const body = dialog.frameLocator('iframe[title="' + mode + '版面預覽"]').locator('body')
        await expect(body.getByRole('heading', { name: '選擇適合你的成長方案' })).toBeVisible()
        const plans = body.getByRole('list', { name: '方案列表' })
        await expect(plans.locator(':scope > [role="listitem"]')).toHaveCount(3)
        const cards = await planPositions(plans)
        expect(new Set(cards.map((c) => c.x)).size).toBe(columns)
        if (columns === 1) {
          expect(cards[1]!.y).toBeGreaterThan(cards[0]!.bottom)
          expect(cards[2]!.y).toBeGreaterThan(cards[1]!.bottom)
        } else {
          expect(Math.min(...cards.map((card) => card.bottom))).toBeGreaterThan(
            Math.max(...cards.map((card) => card.y)),
          )
        }
        const logicalWidth = await body.evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
        expect(logicalWidth).toBe(pixels)
        measurements.push({ mode, logicalWidth, cards })
        if (
          info.project.name === 'chromium' &&
          ((touch && mode === '手機') || (!touch && mode === '桌面'))
        ) {
          // The native tap highlight outlives the device switch on Chromium.
          if (touch) await page.waitForTimeout(350)
          await info.attach('pricing-preview-' + width, {
            body: await page.screenshot({ animations: 'disabled', caret: 'hide' }),
            contentType: 'image/png',
          })
        }
      }
      if (touch) {
        for (const control of [
          button(dialog, '手機'),
          button(dialog, '桌面'),
          button(dialog, '插入區塊'),
          button(dialog, '關閉'),
        ]) {
          const r = (await control.boundingBox())!
          expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(44)
          expect(r.x).toBeGreaterThanOrEqual(0)
          expect(r.x + r.width).toBeLessThanOrEqual(width)
        }
        await button(dialog, '關閉').tap()
      } else {
        await page.keyboard.press('Tab')
        await expect(dialog.getByRole('region', { name: '捲動預覽內容' })).toBeFocused()
        const preview = dialog.frameLocator('iframe[title="手機版面預覽"]')
        const scrollTop = () =>
          preview.locator('body').evaluate((body) => body.ownerDocument.scrollingElement!.scrollTop)
        await page.keyboard.press('PageDown')
        await expect.poll(scrollTop).toBeGreaterThan(0)
        await page.keyboard.press('Home')
        await expect.poll(scrollTop).toBe(0)
        await preview.getByRole('heading', { name: '選擇適合你的成長方案' }).click()
        await page.keyboard.press('Escape')
      }
      await expect(dialog).toHaveCount(0)
      await expect(trigger).toBeFocused()
      await expect(search).toHaveValue('方案')
      await expect(pinned).toHaveAttribute('aria-pressed', 'true')
      expect(await root.innerHTML()).toBe(before)
      if (touch) {
        await page
          .locator('[data-compact-panel="blocks"]')
          .getByRole('button', { name: '關閉面板' })
          .tap()
        await button(page, '更多工具').tap()
      }
      await activate(button(page, '編輯歷程'), touch)
      const history = page.getByRole('dialog', { name: '編輯歷程' })
      await expect(history.getByRole('option')).toHaveCount(1)
      await expect(history.getByRole('option')).toContainText('開啟文件')
      await info.attach('responsive-cards', {
        body: JSON.stringify(measurements),
        contentType: 'application/json',
      })
    })

    test('活動自訂範本可預覽並插在指定位置，內部連結與一次復原都正確', async ({ page }, info) => {
      await page.addInitScript((doc) => {
        if (!localStorage.getItem('sigil-demo-activity-v1'))
          localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
      }, registrationCardPage)
      await page.goto('/activity/')
      await selectCard(page, touch)
      if (touch) await button(page, '更多工具').tap()
      await activate(button(page, '存為範本'), touch)
      const form = page.getByRole('dialog', { name: '存為範本' })
      await form.getByRole('textbox', { name: '範本名稱' }).fill('活動報名卡')
      await form.getByRole('textbox', { name: '分類（選填）' }).fill('活動元件')
      await activate(button(form, '儲存範本'), touch)
      await expect(form.getByRole('status')).toHaveText('已儲存「活動報名卡」。')
      await activate(button(form, '完成'), touch)
      await page.reload()
      await selectCard(page, touch)
      await activate(button(page, '在此新增區塊'), touch)
      const library = page.locator('.sigil-blocks-panel')
      await expect(library).toContainText('插入於「報名卡」之後')
      const search = library.getByRole('searchbox', { name: '搜尋區塊' })
      await search.fill('活動報名卡')
      await activate(button(library, '預覽 活動報名卡'), touch)
      const dialog = page.getByRole('dialog', { name: '區塊預覽' })
      const rendered = dialog.frameLocator('iframe').locator('article')
      await expect(rendered.getByRole('heading', { name: '報名須知' })).toBeVisible()
      await expect(rendered.locator('a')).toHaveText('閱讀本卡須知')
      const root = canvas(page).locator('[data-sigil-id="workshops"]')
      const ids = () =>
        root
          .locator(':scope > [data-sigil-id]')
          .evaluateAll((els) => els.map((el) => el.getAttribute('data-sigil-id')))
      expect(await ids()).toEqual(['card', 'destination'])
      const position = dialog.getByRole('combobox', { name: '插入位置' })
      await expect(position).toHaveValue('after')
      await position.selectOption('before')
      await expect(button(dialog, '插入區塊')).toHaveAccessibleDescription('插入於「報名卡」之前')
      await activate(button(dialog, '插入區塊'), touch)
      const source = root.locator('#workshop-card')
      const copy = root.locator(':scope > article').first()
      await expect(copy).toHaveAttribute('data-sigil-selected', '1')
      const id = await copy.getAttribute('data-sigil-id')
      expect(await ids()).toEqual([id, 'card', 'destination'])
      const copiedHeading = await copy.locator('h2').getAttribute('id')
      expect(copiedHeading).toBeTruthy()
      expect(copiedHeading).not.toBe('terms')
      await expect(source.locator('a')).toHaveAttribute('href', '#terms')
      await expect(copy.locator('a')).toHaveAttribute('href', '#' + copiedHeading)
      const undo = button(page, '復原')
      if (touch && !(await undo.isVisible())) await button(page, '更多工具').tap()
      await activate(undo, touch)
      expect(await ids()).toEqual(['card', 'destination'])
      await expect(undo).toBeDisabled()
      await info.attach('inserted-position', {
        body: JSON.stringify({ id, copiedHeading, sourceHeading: 'terms' }),
        contentType: 'application/json',
      })
    })
  })
}

for (const width of [320, 375]) {
  test.describe(width + '×568 區塊預覽', () => {
    test.use({ viewport: { width, height: 568 }, hasTouch: true })
    test('短手機初次開啟即可讀到價格，關閉後回到原區塊', async ({ page }, info) => {
      await page.goto('/activity/')
      await button(page, '區塊').tap()
      const library = page.locator('.sigil-blocks-panel')
      await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('方案')
      const trigger = button(library, '預覽 ' + pricing)
      await trigger.tap()
      const dialog = page.getByRole('dialog', { name: '區塊預覽' })
      await expect(button(dialog, '手機')).toHaveAttribute('aria-pressed', 'true')
      await info.attach('initial-prices', {
        body: JSON.stringify(await checkPrices(dialog, true)),
        contentType: 'application/json',
      })
      if (info.project.name === 'chromium') {
        await page.waitForTimeout(350)
        await info.attach(width === 320 ? 'pricing-preview-320' : 'pricing-preview-375-short', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await button(dialog, '關閉').tap()
      await expect(trigger).toBeFocused()
    })
  })
}

test('預覽期間宿主改選、移動或移除原插入目標時，不會落入頁尾', async ({ page }) => {
  await prepareDemo(page)
  await page.goto('/')
  await page.evaluate(
    (doc) => localStorage.setItem('sigil-demo', JSON.stringify(doc)),
    registrationCardPage,
  )
  for (const mutation of ['select', 'move', 'remove'] as const) {
    await button(page, '讀 localStorage').click()
    await selectCard(page)
    await button(page, '在此新增區塊').click()
    const library = page.locator('.sigil-blocks-panel')
    await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('Pricing')
    await button(library, '預覽 ' + pricing).click()
    const dialog = page.getByRole('dialog', { name: '區塊預覽' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('combobox', { name: '插入位置' }).selectOption('before')
    const snapshot = await page.evaluate((mutation) => {
      const app = (window as unknown as { __sigil: SigilApp }).__sigil
      if (mutation === 'select') app.engine.select('destination')
      else if (mutation === 'move') app.engine.move('card', 'destination', 0)
      else app.engine.remove('card')
      return app.toJSON()
    }, mutation)
    if (await dialog.isVisible()) {
      const insert = button(dialog, '插入區塊')
      if (await insert.isEnabled()) await insert.press('Enter')
      if (await dialog.isVisible()) {
        await expect(insert).toBeDisabled()
        await button(dialog, '關閉').click()
      }
    }
    expect(
      await page.evaluate(() => (window as unknown as { __sigil: SigilApp }).__sigil.toJSON()),
    ).toEqual(snapshot)
    await expect(canvas(page).getByRole('list', { name: '方案列表' })).toHaveCount(0)
  }
})

async function screenshotPhotoColors(source: Locator, preview: Locator, png: Buffer) {
  const area = await preview.evaluate((el) => {
    const iframe = el.ownerDocument.defaultView!.frameElement as HTMLIFrameElement
    const host = iframe.getBoundingClientRect()
    const scale = host.width / iframe.offsetWidth
    const rect = el.getBoundingClientRect()
    return {
      x: host.x + scale * rect.x,
      y: host.y + scale * rect.y,
      width: rect.width * scale,
      height: rect.height * scale,
      right: Math.min(host.right, host.x + rect.right * scale),
      bottom: Math.min(host.bottom, host.y + rect.bottom * scale),
    }
  })
  return source.evaluate(
    async (img: HTMLImageElement, { area, png }) => {
      const bytes = Uint8Array.from(atob(png), (ch) => ch.charCodeAt(0))
      const screenshot = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const canvas = img.ownerDocument.createElement('canvas')
      canvas.width = canvas.height = 16
      const brush = canvas.getContext('2d')!
      function mean(image: CanvasImageSource, x: number, y: number, width: number, height: number) {
        brush.drawImage(image, x, y, width, height, 0, 0, 16, 16)
        const data = brush.getImageData(0, 0, 16, 16).data
        return [0, 1, 2].map((channel) => {
          let sum = 0
          for (let i = channel; i < data.length; i += 4) sum += data[i]!
          return Math.round(sum / 256)
        })
      }
      const points = []
      const size = 24
      for (const yFraction of [0.2, 0.65]) {
        for (const xFraction of [0.17, 0.51, 0.84]) {
          const x = Math.round(area.x + (area.right - area.x - size) * xFraction)
          const y = Math.round(area.y + (area.bottom - area.y - size) * yFraction)
          const sx = img.naturalWidth / area.width
          const sy = img.naturalHeight / area.height
          const original = mean(img, (x - area.x) * sx, (y - area.y) * sy, size * sx, size * sy)
          const displayed = mean(screenshot, x, y, size, size)
          points.push({ x, y, original, displayed })
        }
      }
      screenshot.close()
      return points
    },
    { area, png: png.toString('base64') },
  )
}

test('比對畫布版畫與預覽截圖的像素，兩種裝置皆正確繪出已載入的照片', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/activity/')
  const source = canvas(page).getByRole('img')
  await expect(source).toHaveJSProperty('naturalWidth', 1200)
  await expect(source).toHaveJSProperty('naturalHeight', 800)
  const knownURL = await source.evaluate((img: HTMLImageElement) => img.currentSrc)
  const requests: string[] = []
  page.on('request', (req) => {
    if (req.resourceType() === 'image' && /^https?:/.test(req.url())) requests.push(req.url())
  })
  await button(page, '新增區塊').click()
  const library = page.locator('.sigil-blocks-panel')
  await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('圖片')
  await button(library, '預覽 圖片').click()
  const dialog = page.getByRole('dialog', { name: '區塊預覽' })
  const copies = []
  for (const mode of ['桌面', '手機']) {
    await button(dialog, mode).click()
    const image = dialog.frameLocator('iframe[title="' + mode + '版面預覽"]').getByRole('img')
    await expect(image).toBeVisible()
    await expect(image).toHaveJSProperty('naturalWidth', 1200)
    await expect(image).toHaveJSProperty('naturalHeight', 800)
    const png = await page.screenshot({ animations: 'disabled', scale: 'css' })
    const displayed = await screenshotPhotoColors(source, image, png)
    const worst = Math.max(
      ...displayed.flatMap((point) =>
        point.displayed.map((value, i) => Math.abs(value - point.original[i]!)),
      ),
    )
    expect(worst, JSON.stringify(displayed)).toBeLessThanOrEqual(12)
    copies.push({ mode, displayed, worst })
    if (mode === '桌面' && info.project.name === 'chromium') {
      await info.attach('cover-preview-1440', {
        body: png,
        contentType: 'image/png',
      })
    }
  }
  expect(requests.filter((url) => url !== knownURL)).toEqual([])
  await info.attach('cover-pixels', {
    body: JSON.stringify({ sourceSize: [1200, 800], knownURL, copies, requests }),
    contentType: 'application/json',
  })
})
