import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilApp } from '@cluion/sigil-app'
import type { SigilDoc } from '@cluion/sigil-core'
import { fileURLToPath } from 'node:url'
import { prepareDemo } from './demo-fixture'
import { enforcedPolicy } from './security-policy'

// Playwright trace snapshots would execute scripts inside the read-only frame.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const ink = '#315d68'
const clay = '#a34034'
const inkRgb = 'rgb(49, 93, 104)'
const clayRgb = 'rgb(163, 64, 52)'
const activityDraft = 'sigil-demo-activity-v1'
const demoDraft = 'sigil-demo'
const poster: SigilDoc = {
  version: 1,
  root: {
    id: 'poster',
    type: 'section',
    name: '城市版畫工作室',
    style: {
      display: 'flex',
      'flex-direction': 'column',
      gap: '16px',
      padding: '32px',
      background: '#f8f4ea',
      'max-width': '720px',
      margin: '0 auto',
    },
    children: [
      {
        id: 'title',
        type: 'text',
        tagName: 'h1',
        name: '展覽主標',
        content: '城市的形狀',
        style: { color: ink, 'font-size': '36px', margin: '0', padding: '12px' },
      },
      {
        id: 'edition',
        type: 'text',
        name: '展覽場次',
        content: '週末限定　｜　版畫工作坊',
        style: { color: '#fff', 'background-color': ink, padding: '12px' },
        responsiveStyles: {
          tablet: { 'background-color': '#214539' },
          mobile: { 'background-color': ink },
        },
      },
      {
        id: 'register',
        type: 'text',
        tagName: 'a',
        name: '報名連結',
        content: '預約入場',
        attributes: { href: '#reservation' },
        style: { color: ink },
      },
      {
        id: 'credits',
        type: 'section',
        name: '合作夥伴',
        locked: true,
        children: [
          {
            id: 'credit',
            type: 'text',
            name: '協辦單位',
            content: '城南印刷所',
            style: { color: ink },
          },
        ],
      },
    ],
  },
}
function printPoster(): SigilDoc {
  const doc = structuredClone(poster)
  const heading = doc.root.children![0]!
  heading.style = {
    ...heading.style,
    color: inkRgb,
    border: '2px solid ' + ink,
    'border-left-color': '#d7a364',
  }
  doc.root.children![1]!.style!.background =
    'linear-gradient(115deg, ' + ink + ' 10%, #425363 55%, ' + ink + ' 95%)'
  return doc
}

const button = (host: Page | Locator, name: string) =>
  host.getByRole('button', { name, exact: true })
const dialog = (page: Page, en = false) =>
  page.getByRole('dialog', { name: en ? 'Replace page color' : '全頁換色', exact: true })
const node = (page: Page, id: string) =>
  page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="' + id + '"]')
const use = (panel: Locator, id: string, property: string) =>
  panel.locator(
    'input[data-color-use][data-node-id="' + id + '"][data-property="' + property + '"]',
  )
const target = (panel: Locator, en = false) =>
  panel.getByRole('textbox', { name: en ? 'New color' : '新顏色', exact: true })
const source = (panel: Locator, en = false) =>
  panel.getByRole('combobox', { name: en ? 'Source color' : '來源顏色', exact: true })

async function load(page: Page, doc: SigilDoc, activity = false) {
  const errors = await prepareDemo(page)
  await page.goto(activity ? '/activity/' : '/')
  await page.evaluate(({ key, doc }) => localStorage.setItem(key, JSON.stringify(doc)), {
    key: activity ? activityDraft : demoDraft,
    doc,
  })
  if (activity) await page.reload()
  else await button(page, '讀 localStorage').click()
  await expect(node(page, doc.root.id)).toBeVisible()
  return errors
}

async function openCommand(page: Page, en = false) {
  const label = en ? 'Search commands' : '搜尋指令'
  const command = en ? 'Replace page color' : '全頁換色'
  await button(page, label).press('Enter')
  const query = page.getByRole('combobox', { name: label, exact: true })
  await query.fill(command)
  await expect(page.getByRole('option', { name: new RegExp(command) })).toHaveCount(1)
  await query.press('Enter')
  const panel = dialog(page, en)
  await expect(panel).toBeVisible()
  return panel
}

async function saved(page: Page, key: string) {
  return page.evaluate((key) => (JSON.parse(localStorage.getItem(key)!) as SigilDoc).root, key)
}

async function capture(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('page-color-replace-' + name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

const previewFrame = (panel: Locator, en = false) =>
  panel.locator(en ? 'iframe[title="Color preview"]' : 'iframe[title="配色預覽"]')

// Inspect the preview from its parent so the frame stays scriptless in every engine.
function previewStyles(frame: Locator, id: string) {
  return frame.evaluate((el: HTMLIFrameElement, id) => {
    const node = el.contentDocument?.querySelector('[data-sigil-id="' + id + '"]')
    if (!node) return null
    const style = getComputedStyle(node)
    const rect = node.getBoundingClientRect()
    return {
      color: style.color,
      background: style.backgroundColor,
      gradient: style.backgroundImage,
      border: style.borderTopColor,
      left: style.borderLeftColor,
      width: el.contentWindow!.innerWidth,
      marked: node.hasAttribute('data-sigil-style-preview-target'),
      visible: rect.width > 0 && rect.bottom > 0 && rect.top < el.contentWindow!.innerHeight,
    }
  }, id)
}

function model(page: Page) {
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

async function capturePreview(page: Page, info: TestInfo, label: string) {
  if (info.project.name === 'chromium')
    await info.attach('page-color-preview-' + label, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

test.describe('共用圖片預覽', () => {
  test.use({ deviceScaleFactor: 1 })

  // Read the painted page at the coordinates of the native image in the scaled, scriptless frame.
  async function partnerPixels(page: Page, frame: Locator) {
    const clip = await frame.evaluate((f: HTMLIFrameElement) => {
      const photo = f.contentDocument!.querySelector<HTMLImageElement>('img[alt="合作夥伴照片"]')!
      const rect = photo.getBoundingClientRect()
      const viewport = f.getBoundingClientRect()
      const scale = viewport.width / f.offsetWidth
      return {
        x: Math.round(viewport.left + rect.left * scale),
        y: Math.round(viewport.top + rect.top * scale),
        width: Math.round(rect.width * scale) + 8,
        height: Math.round(rect.height * scale),
      }
    })
    const capture = await page.screenshot({ clip, scale: 'css', animations: 'disabled' })
    const colors = await page.evaluate(async (data) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + data
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0)
      const w = canvas.width - 8
      const h = canvas.height
      const points: [number, number][] = [
        [0.25 * w, 0.25 * h],
        [0.75 * w, 0.25 * h],
        [0.25 * w, 0.75 * h],
        [0.75 * w, 0.75 * h],
        [w + 4, 0.5 * h],
      ]
      return points.map(([x, y]) =>
        Array.from(ctx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data).slice(0, 3),
      )
    }, capture.toString('base64'))
    return { clip, colors }
  }

  test('配色預覽依自訂畫布寬度選圖，保留合作夥伴照片而不重抓外站來源', async ({ page }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const response = page.waitForResponse(
      (r) => r.request().isNavigationRequest() && new URL(r.url()).pathname === '/',
    )
    const errors = await load(page, poster)
    expect(await (await response).headerValue('content-security-policy')).toBe(enforcedPolicy)
    const small = '/printmaking/small.svg'
    const wide = '/printmaking/large.webp'
    const partner = 'https://placehold.co/workshop-partner'
    const unused = 'https://placehold.co/large-poster'
    const sizes = '(max-width: 480px) 320px, 820px'
    const outside: string[] = []
    await page.route('https://placehold.co/**', (route) => {
      outside.push(route.request().url())
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120">
          <rect width="200" height="120" fill="#008080"/>
          <rect x="100" width="100" height="60" fill="#c75c32"/>
          <rect y="60" width="100" height="60" fill="#3564a0"/>
          <rect x="100" y="60" width="100" height="60" fill="#ead068"/>
        </svg>`,
      })
    })
    await page.route('**' + small, (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="375" height="250"><circle cx="180" cy="120" r="110" fill="indigo"/></svg>',
      }),
    )
    await page.route('**' + wide, (route) =>
      route.fulfill({
        contentType: 'image/webp',
        path: fileURLToPath(
          new URL('../examples/laravel/public/workshop-printmaking.webp', import.meta.url),
        ),
      }),
    )
    async function width(px: number) {
      await page.locator('.sigil-viewport-width-trigger').click()
      const field = page
        .getByRole('dialog', { name: '畫布寬度', exact: true })
        .getByRole('spinbutton')
      await field.fill(String(px))
      await field.press('Enter')
      await expect
        .poll(() =>
          page
            .locator('.sigil-canvas-iframe')
            .evaluate((f: HTMLIFrameElement) => f.contentWindow!.innerWidth),
        )
        .toBe(px)
    }
    await width(360)
    await page.evaluate(
      ({ small, wide, unused, partner, sizes }) => {
        const { engine } = (window as unknown as { __sigil: SigilApp }).__sigil
        engine.insert('poster', {
          id: 'print-photo',
          type: 'image',
          attributes: {
            alt: '版畫作品',
            src: wide,
            srcset: small + ' 375w, ' + wide + ' 1200w, ' + unused + ' 2800w',
            sizes,
          },
          style: { width: '100%', height: '90px', 'object-fit': 'cover' },
        })
        engine.insert(
          'poster',
          {
            id: 'partner-photo',
            type: 'image',
            attributes: { src: partner, alt: '合作夥伴照片' },
            style: { width: '160px', height: '96px' },
          },
          1,
        )
      },
      { small, wide, unused, partner, sizes },
    )
    await expect(node(page, 'partner-photo')).toHaveJSProperty('naturalWidth', 200)
    await button(page, '存檔').click()
    await expect(button(page, '存檔')).toBeDisabled()
    const initialRequests = outside.slice()
    expect(initialRequests).toContain(partner)
    const observations = []
    for (const [px, expectedSrc] of [
      [360, small],
      [860, wide],
    ] as const) {
      if (px === 860) await width(px)
      const url = new URL(expectedSrc, page.url()).href
      await expect(node(page, 'print-photo')).toHaveJSProperty('currentSrc', url)
      const original = await model(page)
      const panel = await openCommand(page)
      await source(panel).selectOption(ink)
      await target(panel).fill(clay)
      await button(panel, '預覽配色').click()
      const frame = previewFrame(panel)
      await expect(frame).toHaveAttribute('sandbox', 'allow-same-origin')
      const read = () =>
        frame.evaluate((f: HTMLIFrameElement) => {
          const doc = f.contentDocument!
          const photo = doc.querySelector<HTMLImageElement>('img[alt="版畫作品"]')
          const partner = doc.querySelector<HTMLImageElement>('img[alt="合作夥伴照片"]')
          const box = partner?.getBoundingClientRect()
          return {
            width: f.contentWindow!.innerWidth,
            src: photo?.currentSrc,
            decoded: !!photo?.naturalWidth,
            naturalSize: photo && [photo.naturalWidth, photo.naturalHeight],
            sizes: photo?.sizes,
            candidates: photo?.srcset,
            partnerId: partner?.getAttribute('data-sigil-id'),
            partnerSize: box && [box.width, box.height],
          }
        })
      await expect.poll(read).toMatchObject({
        width: px,
        src: url,
        decoded: true,
        sizes,
        partnerId: 'partner-photo',
        partnerSize: [160, 96],
      })
      const state = await read()
      expect(state.candidates).toContain('375w')
      expect(state.candidates).toContain('1200w')
      expect(state.candidates).not.toContain('placehold.co')
      for (const [caption, color] of [
        ['套用前', inkRgb],
        ['套用後', clayRgb],
      ] as const) {
        await button(panel, caption).click()
        await expect.poll(() => previewStyles(frame, 'title')).toMatchObject({ color })
        expect(await read()).toEqual(state)
      }
      const expectedColors = [
        [0, 128, 128],
        [199, 92, 50],
        [53, 100, 160],
        [234, 208, 104],
        [248, 244, 234],
      ]
      let partnerPaint: Awaited<ReturnType<typeof partnerPixels>> | undefined
      await expect
        .poll(async () => {
          partnerPaint = await partnerPixels(page, frame)
          return partnerPaint.colors
        })
        .toEqual(expectedColors)
      observations.push({ ...state, partnerPaint })
      await button(panel, '返回使用位置').click()
      await button(panel, '取消').click()
      expect(await model(page)).toEqual(original)
    }
    expect(outside).toEqual(initialRequests)
    expect(errors).toEqual([])
    await info.attach('responsive-color-preview', {
      contentType: 'application/json',
      body: JSON.stringify({
        observations,
        externalRequests: outside.length,
        additionalExternalRequests: outside.length - initialRequests.length,
      }),
    })
  })
})

test('畫布配色預覽：工作室逐一勾選同色宣告，保留漸層其他色標、鎖定內容與邊框覆寫，取消及復原皆保留原稿', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const doc = printPoster()
  const errors = await load(page, doc)
  const heading = node(page, 'title')
  const edition = node(page, 'edition')
  const initialGradient = await edition.evaluate((el) => getComputedStyle(el).backgroundImage)
  expect(initialGradient.split(inkRgb)).toHaveLength(3)
  const panel = await openCommand(page)
  async function chooseDeclarations() {
    await source(panel).selectOption(ink)
    await expect(use(panel, 'credit', 'color')).toBeDisabled()
    await expect(use(panel, 'edition', 'background')).toHaveAccessibleName(/此屬性含 2 個相同色值/)
    await expect(use(panel, 'title', 'color')).toBeChecked()
    await button(panel, '清除勾選').click()
    for (const [id, property] of [
      ['title', 'border'],
      ['edition', 'background'],
    ] as const)
      await use(panel, id, property).check()
    await target(panel).fill(clay)
    await panel.getByRole('checkbox', { name: '顯示 CSS 值', exact: true }).check()
    await expect(
      panel.getByText('2px solid ' + ink + ' → 2px solid ' + clay, { exact: true }),
    ).toBeVisible()
    await expect(button(panel, '套用至 2 處')).toBeEnabled()
  }
  await chooseDeclarations()
  const gradientPreview = panel.locator('code').filter({ hasText: /linear-gradient.*→/ })
  await gradientPreview.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }))
  await expect(gradientPreview).toBeInViewport({ ratio: 0.99 })
  await capture(page, info, 'studio')
  const draft = await model(page)
  const beforeStorage = await saved(page, demoDraft)
  const search = panel.getByRole('searchbox', { name: '搜尋使用位置', exact: true })
  await search.fill('展覽主標')
  const preview = button(panel, '預覽配色')
  await preview.press('Enter')
  const frame = previewFrame(panel)
  await expect(frame).toHaveAttribute('sandbox', 'allow-same-origin')
  await expect
    .poll(() => previewStyles(frame, 'title'))
    .toMatchObject({
      color: inkRgb,
      border: clayRgb,
      left: 'rgb(215, 163, 100)',
      marked: true,
      visible: true,
    })
  await expect
    .poll(() => previewStyles(frame, 'edition'))
    .toMatchObject({
      gradient: initialGradient.replaceAll(inkRgb, clayRgb),
    })
  await expect.poll(() => previewStyles(frame, 'credit')).toMatchObject({ color: inkRgb })
  await expect.poll(() => previewStyles(frame, 'register')).toMatchObject({ color: inkRgb })
  await button(panel, '下一個元件').press('Enter')
  await expect
    .poll(() => previewStyles(frame, 'edition'))
    .toMatchObject({ marked: true, visible: true })
  const path = panel.locator('.sigil-style-preview-location')
  await expect(path).toContainText('2 / 2')
  await expect(path).toContainText('城市版畫工作室 › 展覽場次')
  await expect(button(panel, '套用後')).toHaveAttribute('aria-pressed', 'true')
  await capturePreview(page, info, 'studio-after')
  await button(panel, '套用前').press('Enter')
  await expect
    .poll(() => previewStyles(frame, 'edition'))
    .toMatchObject({ gradient: initialGradient, marked: true })
  await expect.poll(() => previewStyles(frame, 'title')).toMatchObject({ border: inkRgb })
  await expect(button(panel, '套用前')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(panel, '套用後')).toHaveAttribute('aria-pressed', 'false')
  await expect(path).toContainText('展覽場次')
  await capturePreview(page, info, 'studio-before')
  await expect(edition).toHaveCSS('background-image', initialGradient)
  expect(await model(page)).toEqual(draft)
  expect(await saved(page, demoDraft)).toEqual(beforeStorage)
  await page.keyboard.press('Escape')
  await expect(frame).toHaveCount(0)
  await expect(preview).toBeFocused()
  await expect(search).toHaveValue('展覽主標')
  await expect(use(panel, 'title', 'border')).toBeChecked()
  await expect(use(panel, 'title', 'color')).not.toBeChecked()
  await expect(target(panel)).toHaveValue(clay)
  await expect(heading).toHaveCSS('border-top-color', inkRgb)
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await expect(button(page, '搜尋指令')).toBeFocused()
  await expect(button(page, '復原')).toBeDisabled()
  await expect(button(page, '存檔')).toBeDisabled()
  await openCommand(page)
  await chooseDeclarations()
  await preview.press('Enter')
  await expect(previewFrame(panel)).toBeVisible()
  await button(panel, '套用至 2 處').click()
  await expect(panel).toBeHidden()
  await expect(heading).toHaveCSS('color', inkRgb)
  await expect(heading).toHaveCSS('border-bottom-color', clayRgb)
  await expect(heading).toHaveCSS('border-left-color', 'rgb(215, 163, 100)')
  await expect(edition).toHaveCSS('background-image', initialGradient.replaceAll(inkRgb, clayRgb))
  await expect(node(page, 'credit')).toHaveCSS('color', inkRgb)
  await expect(node(page, 'register')).toHaveAttribute('href', '#reservation')
  await button(page, '復原').click()
  await expect(edition).toHaveCSS('background-image', initialGradient)
  await expect(heading).toHaveCSS('border-bottom-color', inkRgb)
  await expect(button(page, '復原')).toBeDisabled()
  await button(page, '重做').click()
  await button(page, '存檔').click()
  const expected = structuredClone(doc.root)
  expected.children![0]!.style!.border = '2px solid ' + clay
  expected.children![1]!.style!.background = doc.root.children![1]!.style!.background!.replaceAll(
    ink,
    clay,
  )
  await expect.poll(() => saved(page, demoDraft)).toEqual(expected)
  expect(errors).toEqual([])
})

test.describe('320px 手機色票', () => {
  test.use({ viewport: { width: 320, height: 812 }, hasTouch: true })
  test('畫布配色預覽：從所選元件的色票打開，觸控只替換手機的繼承值與現有覆寫，存檔後可重開', async ({
    page,
  }, info) => {
    const errors = await load(page, poster, true)
    await button(page, '圖層／設定').tap()
    const tree = page.getByRole('tree', { name: '圖層', exact: true })
    const root = tree.getByRole('treeitem', { name: '城市版畫工作室', exact: true })
    if ((await root.getAttribute('aria-expanded')) === 'false') await root.press('ArrowRight')
    await tree.getByRole('treeitem', { name: '展覽主標', exact: true }).tap()
    await page.getByRole('tab', { name: '樣式', exact: true }).tap()
    await button(page, '文字').tap()
    const field = page.locator('.sigil-inspector [data-color-property="color"]')
    await button(field, '頁面色票').tap()
    const entry = button(field, '全頁換色')
    await entry.tap()
    const panel = dialog(page)
    await expect(source(panel)).toHaveValue(ink)
    await use(panel, 'register', 'color').tap()
    await expect(use(panel, 'register', 'color')).not.toBeChecked()
    await target(panel).fill(clay)
    const apply = button(panel, '套用至 2 處')
    const cancel = button(panel, '取消')
    for (const control of [apply, cancel]) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const box = (await control.boundingBox())!
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(320)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await capture(page, info, 'compact')
    const canvasWidth = await page
      .locator('.sigil-canvas-iframe')
      .evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth)
    const preview = button(panel, '預覽配色')
    await preview.tap()
    const frame = previewFrame(panel)
    const back = button(panel, '返回使用位置')
    await expect
      .poll(() => previewStyles(frame, 'title'))
      .toMatchObject({
        color: clayRgb,
        width: canvasWidth,
        marked: true,
      })
    await button(panel, '下一個元件').tap()
    await expect
      .poll(() => previewStyles(frame, 'edition'))
      .toMatchObject({
        background: clayRgb,
        marked: true,
        visible: true,
      })
    await button(panel, '套用前').tap()
    await expect.poll(() => previewStyles(frame, 'edition')).toMatchObject({ background: inkRgb })
    await button(panel, '套用後').tap()
    await button(panel, '原尺寸').tap()
    await expect(button(panel, '原尺寸')).toHaveAttribute('aria-pressed', 'true')
    await expect(apply).toBeInViewport({ ratio: 0.99 })
    await expect(back).toBeInViewport({ ratio: 0.99 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await expect(panel.locator('.sigil-style-preview-location')).toContainText('展覽場次')
    await expect(button(panel, '套用後')).toHaveAttribute('aria-pressed', 'true')
    await capturePreview(page, info, 'compact')
    await back.tap()
    await expect(preview).toBeFocused()
    await expect(use(panel, 'register', 'color')).not.toBeChecked()
    await expect(node(page, 'edition')).toHaveCSS('background-color', inkRgb)
    await apply.tap()
    await expect(panel).toBeHidden()
    await expect(node(page, 'title')).toHaveCSS('color', clayRgb)
    await expect(node(page, 'edition')).toHaveCSS('background-color', clayRgb)
    await expect(node(page, 'register')).toHaveCSS('color', inkRgb)
    await expect(node(page, 'credit')).toHaveCSS('color', inkRgb)
    await button(page, '存檔').tap()
    const expected = structuredClone(poster.root)
    expected.children![0]!.responsiveStyles = { mobile: { color: clay } }
    expected.children![1]!.responsiveStyles!.mobile!['background-color'] = clay
    await expect.poll(() => saved(page, activityDraft)).toEqual(expected)
    await page.reload()
    await expect(node(page, 'title')).toHaveCSS('color', clayRgb)
    await page.setViewportSize({ width: 1440, height: 900 })
    await button(page, '桌面').click()
    await expect(node(page, 'title')).toHaveCSS('color', inkRgb)
    await expect(node(page, 'edition')).toHaveCSS('background-color', inkRgb)
    await button(page, '平板').click()
    await expect(node(page, 'edition')).toHaveCSS('background-color', 'rgb(33, 69, 57)')
    expect(errors).toEqual([])
  })
})

test.describe('橫向觸控視窗', () => {
  test.use({ viewport: { width: 667, height: 320 }, hasTouch: true })
  test('畫布配色預覽：可看到目前目標並從預覽畫布按 Escape 返回原來的使用位置', async ({
    page,
  }, info) => {
    const errors = await load(page, poster)
    const original = await model(page)
    const panel = await openCommand(page)
    await source(panel).selectOption(ink)
    await target(panel).fill(clay)
    const search = panel.getByRole('searchbox', { name: '搜尋使用位置', exact: true })
    await search.fill('展覽主標')
    const preview = button(panel, '預覽配色')
    await preview.tap()
    const frame = previewFrame(panel)
    await expect
      .poll(() => previewStyles(frame, 'title'))
      .toMatchObject({
        color: clayRgb,
        marked: true,
        visible: true,
      })
    const viewport = panel.locator('.sigil-style-preview-viewport')
    await expect(viewport).toBeInViewport({ ratio: 0.99 })
    expect((await viewport.boundingBox())!.height).toBeGreaterThan(64)
    await expect(button(panel, '返回使用位置')).toBeInViewport({ ratio: 0.99 })
    await capturePreview(page, info, 'landscape')
    const readingSurface = panel.getByRole('region', { name: '配色預覽', exact: true })
    await readingSurface.press('Escape')
    await expect(frame).toHaveCount(0)
    await expect(preview).toBeFocused()
    await expect(search).toHaveValue('展覽主標')
    await expect(node(page, 'title')).toHaveCSS('color', inkRgb)
    await button(panel, '取消').tap()
    expect(await model(page)).toEqual(original)
    expect(errors).toEqual([])
  })
})

test('畫布配色預覽：英文 SDK 可用鍵盤搜尋使用位置、個別勾選、套用與復原', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections=1')
  for (const id of ['heading', 'session-0']) {
    const el = node(page, id)
    const box = (await el.boundingBox())!
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    const text = page
      .locator('.sigil-sdk-settings [data-color-property="color"]')
      .getByRole('textbox', { name: 'Text color', exact: true })
    await text.fill(ink)
    await text.press('Enter')
    await expect(el).toHaveCSS('color', inkRgb)
  }
  const panel = await openCommand(page, true)
  await expect(source(panel, true)).toBeFocused()
  await source(panel, true).press('Shift+Tab')
  await expect(button(panel, 'Cancel')).toBeFocused()
  await button(panel, 'Cancel').press('Tab')
  await expect(source(panel, true)).toBeFocused()
  await source(panel, true).selectOption(ink)
  await target(panel, true).fill('invalid-color')
  await expect(button(panel, 'Replace 2 uses')).toBeDisabled()
  await panel.getByLabel('Pick new color', { exact: true }).fill(clay)
  await expect(target(panel, true)).toHaveValue(clay)
  const search = panel.getByRole('searchbox', { name: 'Search color uses', exact: true })
  await search.fill('Workshop agenda')
  await expect(use(panel, 'session-0', 'color')).toBeHidden()
  await use(panel, 'heading', 'color').press('Space')
  await search.fill('')
  await expect(use(panel, 'session-0', 'color')).toBeChecked()
  await expect(use(panel, 'heading', 'color')).not.toBeChecked()
  const confirm = button(panel, 'Replace 1 use')
  await expect(confirm).toBeEnabled()
  await capture(page, info, 'sdk')
  const preview = button(panel, 'Preview colors')
  await preview.press('Enter')
  const frame = previewFrame(panel, true)
  await expect
    .poll(() => previewStyles(frame, 'session-0'))
    .toMatchObject({
      color: clayRgb,
      marked: true,
    })
  await expect.poll(() => previewStyles(frame, 'heading')).toMatchObject({ color: inkRgb })
  await expect(button(panel, 'After')).toBeFocused()
  await expect(button(panel, 'Next component')).toBeHidden()
  await button(panel, 'Before').press('Enter')
  await expect.poll(() => previewStyles(frame, 'session-0')).toMatchObject({ color: inkRgb })
  await button(panel, 'After').press('Enter')
  await capturePreview(page, info, 'sdk')
  await button(panel, 'Back to color uses').press('Enter')
  await expect(preview).toBeFocused()
  await expect(use(panel, 'heading', 'color')).not.toBeChecked()
  await preview.press('Enter')
  await confirm.press('Enter')
  await expect(panel).toBeHidden()
  await expect(node(page, 'heading')).toHaveCSS('color', inkRgb)
  await expect(node(page, 'session-0')).toHaveCSS('color', clayRgb)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(node(page, 'session-0')).toHaveCSS('color', inkRgb)
  expect(errors).toEqual([])
})

test('畫布配色預覽：搜尋清單外的位置仍可勾選，套用前重查已變更的宣告', async ({ page }, info) => {
  const doc = structuredClone(poster)
  doc.root.children = Array.from({ length: 65 }, (_, index) => ({
    id: 'print-' + index,
    type: 'text',
    tagName: 'p',
    name: '版次 ' + index,
    content: '版次 ' + index,
    style: { color: ink },
  }))
  const errors = await load(page, doc)
  const panel = await openCommand(page)
  await source(panel).selectOption(ink)
  await target(panel).fill(clay)
  await expect(panel.getByRole('button', { name: '顯示更多位置' })).toBeVisible()
  await expect(use(panel, 'print-64', 'color')).toHaveCount(0)
  const showPreview = button(panel, '預覽配色')
  await showPreview.click()
  const allPreview = previewFrame(panel)
  await expect.poll(() => previewStyles(allPreview, 'print-0')).toMatchObject({ marked: true })
  await expect.poll(() => previewStyles(allPreview, 'print-64')).toMatchObject({ visible: false })
  const jump = button(panel, '跳至元件')
  await jump.press('Enter')
  const findTarget = panel.getByRole('searchbox', { name: '搜尋已選元件', exact: true })
  await expect(findTarget).toBeFocused()
  await button(panel, '顯示更多元件').click()
  await expect(button(panel, '城市版畫工作室 › 版次 20')).toBeVisible()
  await findTarget.fill('版次 ６')
  await findTarget.press('ArrowDown')
  const sixth = button(panel, '城市版畫工作室 › 版次 6')
  const sixteenth = button(panel, '城市版畫工作室 › 版次 16')
  await expect(sixth).toBeFocused()
  await sixth.press('ArrowDown')
  await expect(sixteenth).toBeFocused()
  await sixteenth.press('ArrowUp')
  await expect(sixth).toBeFocused()
  await capturePreview(page, info, 'jump')
  await findTarget.fill('版次 64')
  await expect(button(panel, '城市版畫工作室 › 版次 64')).toBeVisible()
  await findTarget.press('Escape')
  await expect(findTarget).toBeHidden()
  await expect(jump).toBeFocused()
  await expect(allPreview).toBeVisible()
  await jump.press('Enter')
  await findTarget.fill('版次 64')
  await findTarget.press('Enter')
  await expect(jump).toBeFocused()
  await expect
    .poll(() => previewStyles(allPreview, 'print-64'))
    .toMatchObject({ marked: true, visible: true, color: clayRgb })
  await expect(panel.locator('.sigil-style-preview-location')).toContainText('65 / 65')
  await expect(node(page, 'print-64')).toHaveCSS('color', inkRgb)
  await button(panel, '返回使用位置').click()
  await expect(showPreview).toBeFocused()
  await button(panel, '清除勾選').click()
  const search = panel.getByRole('searchbox', { name: '搜尋使用位置', exact: true })
  await search.fill('版次 64')
  await use(panel, 'print-64', 'color').check()
  await search.fill('版次 63')
  await use(panel, 'print-63', 'color').check()
  const apply = button(panel, '套用至 2 處')
  await expect(apply).toBeEnabled()
  await button(panel, '預覽配色').click()
  const frame = previewFrame(panel)
  await expect.poll(() => previewStyles(frame, 'print-63')).toMatchObject({ color: clayRgb })
  await expect.poll(() => previewStyles(frame, 'print-64')).toMatchObject({ color: clayRgb })
  await page.evaluate(() => {
    const app = (window as unknown as { __sigil: SigilApp }).__sigil
    app.engine.update('print-63', { style: { color: '#334633' } })
  })
  await expect(frame).toHaveCount(0)
  await expect(search).toHaveValue('版次 63')
  await expect(apply).toBeHidden()
  await expect(node(page, 'print-64')).toHaveCSS('color', inkRgb)
  await button(panel, '確認更新後的範圍').click()
  await button(panel, '套用至 1 處').click()
  await expect(node(page, 'print-63')).toHaveCSS('color', 'rgb(51, 70, 51)')
  await expect(node(page, 'print-64')).toHaveCSS('color', clayRgb)
  await expect(node(page, 'print-0')).toHaveCSS('color', inkRgb)
  expect(errors).toEqual([])
})
