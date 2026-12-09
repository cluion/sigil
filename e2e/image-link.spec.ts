import { expect, test, type Locator, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'
import { readWorkshopPhoto } from './workshop-photo'

const frame = (page: Page) => page.frameLocator('iframe[title="編輯畫布"]')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const photo = (page: Page) => frame(page).locator('img[data-sigil-id="activity-image"]')
const linkedPhoto = (page: Page) =>
  frame(page).locator('a:has(> img[data-sigil-id="activity-image"])')

async function selectPhoto(page: Page, touch: boolean) {
  const image = photo(page)
  await image.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const rect = (await image.boundingBox())!
  const ibox = (await page.locator('iframe[title="編輯畫布"]').boundingBox())!
  const x = (Math.max(rect.x, ibox.x) + Math.min(rect.x + rect.width, ibox.x + ibox.width)) / 2
  const y = (Math.max(rect.y, ibox.y) + Math.min(rect.y + rect.height, ibox.y + ibox.height)) / 2
  if (touch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  await expect(image).toHaveAttribute('data-sigil-selected', '1')
}

async function photoGeometry(image: Locator) {
  return image.evaluate((el) => {
    const doc = el.ownerDocument
    const origin = doc.querySelector('[data-sigil-id="activity-root"]')!.getBoundingClientRect()
    function bounds(target: Element) {
      const box = target.getBoundingClientRect()
      return {
        width: box.width,
        height: box.height,
        left: box.left - origin.left,
        top: box.top - origin.top,
      }
    }
    return {
      image: bounds(el),
      intro: bounds(doc.querySelector('[data-sigil-id="activity-title"]')!.parentElement!),
      next: bounds(doc.querySelector('[data-sigil-id="activity-info"]')!),
    }
  })
}

function expectSameLayout(
  before: Awaited<ReturnType<typeof photoGeometry>>,
  after: Awaited<ReturnType<typeof photoGeometry>>,
) {
  for (const node of ['image', 'intro', 'next'] as const) {
    for (const key of ['width', 'height', 'left', 'top'] as const) {
      expect(Math.abs(after[node][key] - before[node][key]), node + '.' + key).toBeLessThanOrEqual(
        1,
      )
    }
  }
}

for (const touch of [false, true]) {
  test.describe(touch ? 'SDK 320 px 圖片批次連結' : 'Studio 鍵盤圖片批次連結', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 800 }, hasTouch: touch })

    test('從圖片前往同網址的連結，保留圖片版面與未套用的草稿', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.route('**/batch-poster.webp', (route) =>
        route.fulfill({ path: 'examples/laravel/public/workshop-printmaking.webp' }),
      )
      await page.goto(touch ? '/fixtures/viewport-sdk.html?sections&theme=dark' : '/')
      const old = 'https://bookings.example/register'
      const next = 'https://bookings.example/summer'
      await page.evaluate((href) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'batch-poster',
              type: 'image',
              attributes: { src: '/batch-poster.webp', alt: 'Workshop poster' },
              style: { display: 'block', width: '190px' },
            },
            {
              id: 'booking',
              type: 'text',
              tagName: 'a',
              content: 'Reserve a seat',
              attributes: { href },
            },
            {
              id: 'archive',
              type: 'text',
              tagName: 'a',
              content: 'Archive',
              locked: true,
              attributes: { href },
            },
          ],
        })
        engine.select('batch-poster')
      }, old)
      const run = (id: string) =>
        page.evaluate(
          (command) => (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(command),
          id,
        )
      if (touch) await run('open-component-properties')
      const t = (zh: string, en: string) => (touch ? en : zh)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const address = page.getByRole('textbox', { name: t('圖片連結', 'Image link'), exact: true })
      const shortcut = button(page, t('更換相同網址', 'Replace matching addresses'))
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const poster = canvas.getByRole('img', { name: 'Workshop poster', exact: true })
      const wrapper = canvas.locator('a:has(> [data-sigil-id="batch-poster"])')
      await expect(shortcut).toBeHidden()
      await address.fill(old)
      await address.press('Enter')
      await expect(wrapper).toHaveAttribute('href', old)
      const linkId = (await wrapper.getAttribute('data-sigil-id'))!
      const layout = (await wrapper.getAttribute('style'))!
      expect(linkId).toBeTruthy()
      await expect(poster).toHaveCSS('width', '190px')
      await address.fill(next)
      await use(shortcut)
      const batch = page.getByRole('dialog', {
        name: t('批次更換連結網址', 'Replace link addresses'),
        exact: true,
      })
      const check = (name: string) => batch.getByRole('checkbox', { name, exact: true })
      await expect(check('Workshop poster')).toBeChecked()
      await expect(check('Reserve a seat')).toBeChecked()
      await expect(check('Archive')).toBeDisabled()
      const previewButton = batch.getByRole('button', {
        name: t('預覽「Workshop poster」的位置', 'Preview “Workshop poster” location'),
      })
      await use(previewButton)
      const sourcePreview = page.getByRole('dialog', {
        name: t('預覽連結來源', 'Preview link source'),
        exact: true,
      })
      const devices = sourcePreview.getByRole('combobox', { name: t('預覽裝置', 'Preview device') })
      await devices.selectOption('mobile')
      const previewFrame = sourcePreview.locator('iframe')
      await expect(previewFrame).toHaveAttribute('sandbox', 'allow-same-origin')
      await expect
        .poll(() =>
          previewFrame.evaluate((iframe: HTMLIFrameElement) => {
            const source = iframe.contentDocument?.querySelector('[data-repair-source-location]')
            const image = source?.querySelector('img')
            return {
              sourceId: source?.getAttribute('data-sigil-id'),
              visiblePoster:
                image?.getAttribute('alt') === 'Workshop poster' &&
                image.getClientRects().length > 0,
            }
          }),
        )
        .toEqual({ sourceId: linkId, visiblePoster: true })
      const include = sourcePreview.getByRole('checkbox', {
        name: t('納入本次更新', 'Include in this update'),
      })
      if (touch) await include.uncheck()
      await use(
        sourcePreview.getByRole('button', {
          name: t('返回連結位置', 'Back to link locations'),
          exact: true,
        }),
      )
      await expect(previewButton).toBeFocused()
      await expect(check('Workshop poster')).toBeChecked({ checked: !touch })
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('shared-image-link-320.png'),
          animations: 'disabled',
        })
      await use(
        batch.getByRole('button', { name: t('設定新目的地', 'Set new destination'), exact: true }),
      )
      const change = page.getByRole('dialog', {
        name: t('批次修改連結', 'Change link destinations'),
      })
      await expect(change.getByRole('textbox', { name: t('網站網址', 'Web address') })).toHaveValue(
        next,
      )
      await use(
        change.getByRole('button', { name: t('套用目的地', 'Apply destination'), exact: true }),
      )
      await expect(batch).toBeHidden()
      await expect(address).toBeFocused()
      await expect(address).toHaveValue(next)
      await expect(wrapper).toHaveAttribute('href', touch ? old : next)
      await expect(wrapper).toHaveAttribute('data-sigil-id', linkId)
      await expect(wrapper).toHaveAttribute('style', layout)
      await expect(poster).toHaveAttribute('src', '/batch-poster.webp')
      await expect(canvas.getByRole('link', { name: 'Reserve a seat' })).toHaveAttribute(
        'href',
        next,
      )
      await expect(canvas.getByRole('link', { name: 'Archive' })).toHaveAttribute('href', old)
      expect(await run('undo')).toBe(true)
      await expect(wrapper).toHaveAttribute('href', old)
      await expect(canvas.getByRole('link', { name: 'Reserve a seat' })).toHaveAttribute(
        'href',
        old,
      )
      const sandboxDenial =
        "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
      expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
    })
  })
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 820, height: 1180 },
  { width: 375, height: 812 },
]) {
  const touch = viewport.width < 1000
  test.describe(`${viewport.width}px 圖片連結`, () => {
    test.use({ viewport, hasTouch: touch })
    test('為封面加上連結、修改或移除，復原保留原圖與區段目的地', async ({
      page,
      browser,
    }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const image = photo(page)
      await image.evaluate((el) => (el as HTMLImageElement).decode())
      const src = await image.getAttribute('src')
      const alt = (await image.getAttribute('alt'))!
      const wrapper = linkedPhoto(page)
      const settings = page.locator('.sigil-inspector')
      const address = settings.getByRole('textbox', { name: '圖片連結', exact: true })
      const target = settings.getByRole('combobox', { name: '連到頁內區段', exact: true })
      const remove = settings.getByRole('button', { name: '移除圖片連結', exact: true })
      const save = button(page, '存檔')
      const undo = button(page, '復原')
      const redo = button(page, '重做')
      const more = button(page, '更多工具')
      const compact = await more.isVisible()
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      if (touch) {
        if (compact) await more.tap()
        await activate(button(page, viewport.width === 375 ? '手機' : '平板'))
        if (compact) await more.tap()
      }
      async function openSettings(captureToolbar = false) {
        await selectPhoto(page, touch)
        const action = page
          .getByRole('toolbar', { name: '元件操作', exact: true })
          .getByRole('button', { name: '圖片連結', exact: true })
        if (touch) {
          await expect(action).toBeInViewport({ ratio: 1 })
          const hitTarget = await action.evaluate((el) => {
            const box = el.getBoundingClientRect()
            const hit = el.ownerDocument.elementFromPoint(
              box.x + box.width / 2,
              box.y + box.height / 2,
            )
            return { width: box.width, height: box.height, receivesTouch: el.contains(hit) }
          })
          expect(Math.min(hitTarget.width, hitTarget.height)).toBeGreaterThanOrEqual(44)
          expect(hitTarget.receivesTouch).toBe(true)
        }
        if (captureToolbar && info.project.name === 'chromium')
          await info.attach('studio-820-photo-toolbar', {
            body: await page.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          })
        await activate(action)
        await expect(address).toBeFocused()
      }
      async function closeSettings() {
        if (!compact) return
        await button(page, '關閉面板').tap()
        await expect(page.locator('[data-compact-panel="settings"]')).toBeHidden()
      }
      await openSettings(viewport.width === 820)
      const before = await photoGeometry(image)
      await expect(address).toHaveValue('')
      await expect(wrapper).toHaveCount(0)
      await address.fill('https://')
      await address.press('Enter')
      await expect(address).toHaveAttribute('aria-invalid', 'true')
      await expect(save).toBeDisabled()
      await expect(wrapper).toHaveCount(0)
      const external = 'https://example.test/workshop'
      await address.fill(external)
      await expect(wrapper).toHaveCount(0)
      await expect(save).toBeDisabled()
      await address.press('Escape')
      await expect(address).toHaveValue('')
      await expect(wrapper).toHaveCount(0)
      await address.fill(external)
      await activate(
        settings
          .locator('.sigil-image-link-field')
          .getByRole('button', { name: '套用', exact: true }),
      )
      await expect(wrapper).toHaveAttribute('href', external)
      const wrapperId = await wrapper.getAttribute('data-sigil-id')
      expect(wrapperId).toBeTruthy()
      await expect(image).toHaveAttribute('alt', alt)
      await expect(image).toHaveAttribute('src', src!)
      const after = await photoGeometry(image)
      await info.attach('cover-layout', {
        body: JSON.stringify({ viewport, before, after }),
        contentType: 'application/json',
      })
      expectSameLayout(before, after)
      await closeSettings()
      if (compact) await more.tap()
      await activate(undo)
      await expect(wrapper).toHaveCount(0)
      await expect(image).toHaveCount(1)
      await expect(undo).toBeDisabled()
      await activate(redo)
      await expect(wrapper).toHaveAttribute('data-sigil-id', wrapperId!)
      if (compact) await more.tap()
      await openSettings()
      await expect(address).toHaveValue(external)
      if (!touch) {
        await settings.getByRole('checkbox', { name: '在新分頁開啟', exact: true }).check()
        await expect(wrapper).toHaveAttribute('target', '_blank')
        await expect(wrapper).toHaveAttribute('rel', /\bnoopener\b/)
      }
      const heading = frame(page).getByRole('heading', { name: '活動資訊', exact: true })
      const headingId = (await heading.getAttribute('data-sigil-id'))!
      await expect(heading).not.toHaveAttribute('id')
      await target.selectOption(headingId)
      await expect(wrapper).toHaveAttribute('href', '#' + encodeURIComponent('活動資訊'))
      await expect(heading).toHaveAttribute('id', '活動資訊')
      const reveal = settings.getByRole('button', { name: '在畫布定位區段', exact: true })
      await activate(reveal)
      await expect(heading).toHaveAttribute('data-sigil-selected', '1')
      await expect(heading).toBeInViewport()
      await activate(button(page, '返回連結來源'))
      await expect(image).toHaveAttribute('data-sigil-selected', '1')
      await expect(reveal).toBeFocused()
      await expect(target).toHaveValue(headingId)
      await closeSettings()
      if (compact) await more.tap()
      await activate(undo)
      await expect(wrapper).toHaveAttribute('href', external)
      await expect(heading).not.toHaveAttribute('id')
      if (compact) await more.tap()
      await openSettings()
      await target.selectOption('activity-info')
      await expect(wrapper).toHaveAttribute('href', '#event-info')
      await expect(wrapper).not.toHaveAttribute('target', '_blank')
      await expect(wrapper).toHaveAttribute('data-sigil-id', wrapperId!)
      await expect(address).toHaveValue('#event-info')
      const naming = settings.locator('.sigil-image-link-field .sigil-link-name-field')
      const name = naming.getByRole('textbox', { name: '自訂連結名稱', exact: true })
      const applyName = naming.getByRole('button', { name: '套用名稱', exact: true })
      const linkName = '查看秋日工作坊活動資訊'
      await activate(naming.locator('summary'))
      await expect(naming.getByRole('status')).toContainText(alt)
      await name.fill(linkName)
      await activate(applyName)
      await expect(frame(page).getByRole('link', { name: linkName, exact: true })).toHaveAttribute(
        'href',
        '#event-info',
      )
      await expect(image).toHaveAttribute('alt', alt)
      await name.clear()
      await activate(applyName)
      await expect(wrapper).not.toHaveAttribute('aria-label')
      await expect(frame(page).getByRole('link', { name: alt, exact: true })).toBeVisible()
      await name.fill(linkName)
      await name.press('Enter')
      await expect(wrapper).toHaveAttribute('aria-label', linkName)
      if (info.project.name === 'chromium') {
        await address.scrollIntoViewIfNeeded()
        if (compact) {
          await page.locator('[data-compact-panel="settings"]').evaluate(async (panel) => {
            await Promise.all(panel.getAnimations().map((animation) => animation.finished))
            await new Promise<void>((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
            )
          })
        }
        await page.screenshot({
          path: info.outputPath(`image-link-${viewport.width}.png`),
          animations: 'disabled',
        })
      }
      await activate(remove)
      await expect(wrapper).toHaveCount(0)
      await expect(image).toHaveAttribute('alt', alt)
      const removed = await photoGeometry(image)
      expectSameLayout(before, removed)
      await closeSettings()
      if (compact) await more.tap()
      await activate(undo)
      await expect(wrapper).toHaveAttribute('href', '#event-info')
      await expect(wrapper).toHaveAttribute('data-sigil-id', wrapperId!)
      await expect(wrapper).toHaveAttribute('aria-label', linkName)
      await activate(save)
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      await expect(wrapper).toHaveAttribute('href', '#event-info')
      await expect(image).toHaveAttribute('src', src!)
      await expect(image).toHaveAttribute('alt', alt)
      await expect(image).toHaveJSProperty('naturalWidth', 1200)
      const outerUrl = page.url()
      await activate(button(page, '預覽'))
      await image.scrollIntoViewIfNeeded()
      const section = frame(page).locator('#event-info')
      const destinationScroll = await section.evaluate((el) => {
        const win = el.ownerDocument.defaultView!
        const scroll = el.ownerDocument.scrollingElement!
        return Math.min(
          scroll.scrollHeight - scroll.clientHeight,
          win.scrollY + el.getBoundingClientRect().top,
        )
      })
      if (touch) await image.tap()
      else await image.click()
      await expect(section).toBeInViewport()
      await expect
        .poll(() =>
          section.evaluate(
            (el, expected) => Math.abs(el.ownerDocument.defaultView!.scrollY - expected),
            destinationScroll,
          ),
        )
        .toBeLessThanOrEqual(1)
      expect(page.url()).toBe(outerUrl)
      expect(page.context().pages()).toHaveLength(1)
      await activate(button(page, '編輯'))
      if (!touch) {
        await activate(button(page, '匯出'))
        const downloading = page.waitForEvent('download')
        await page
          .getByRole('dialog')
          .getByRole('button', { name: '下載 .html', exact: true })
          .click()
        const file = info.outputPath('linked-cover.html')
        await (await downloading).saveAs(file)
        const reader = await browser.newContext({
          javaScriptEnabled: false,
          serviceWorkers: 'block',
        })
        try {
          await reader.route(/^https?:/, (route) => route.abort())
          const offline = await reader.newPage()
          await offline.goto(pathToFileURL(file).href)
          const link = offline.getByRole('link', { name: linkName, exact: true })
          await expect(link).toHaveAttribute('href', '#event-info')
          const decoded = await readWorkshopPhoto(link.getByRole('img', { name: alt, exact: true }))
          await offline.getByRole('link', { name: '查看活動資訊', exact: true }).focus()
          await offline.keyboard.press(
            info.project.name === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab',
          )
          await expect(link).toBeFocused()
          expect(await link.evaluate((el) => el.matches(':focus-visible'))).toBe(true)
          const box = (await link.boundingBox())!
          expect(Math.min(box.width, box.height)).toBeGreaterThan(0)
          const focus = await link.evaluate((el) => {
            const style = getComputedStyle(el)
            return {
              style: style.outlineStyle,
              width: parseFloat(style.outlineWidth),
              color: style.outlineColor,
            }
          })
          expect(focus.style).not.toBe('none')
          expect(focus.width).toBeGreaterThan(0)
          await info.attach('keyboard-focus', {
            body: JSON.stringify({ box, focus, decoded }),
            contentType: 'application/json',
          })
          if (info.project.name === 'chromium')
            await offline.screenshot({
              path: info.outputPath('image-link-keyboard.png'),
              animations: 'disabled',
            })
          await offline.keyboard.press('Enter')
          await expect(offline).toHaveURL(pathToFileURL(file).href + '#event-info')
          await expect(offline.locator('#event-info')).toBeInViewport()
        } finally {
          await reader.close()
        }
      }
      expect(errors).toEqual([])
      await info.attach('linked-photo', {
        body: JSON.stringify({
          viewport,
          alt,
          src,
          wrapperId,
          before,
          after,
          removed,
          finalHref: await wrapper.getAttribute('href'),
        }),
        contentType: 'application/json',
      })
    })
  })
}
