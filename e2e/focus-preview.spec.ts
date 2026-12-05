import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { prepareDemo } from './demo-fixture'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const content = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const widthControl = (page: Page) => page.locator('.sigil-viewport-width-trigger')
const widthDialog = (page: Page) => page.getByRole('dialog', { name: /^(畫布寬度|Canvas width)$/ })

async function canvasWidth(page: Page) {
  return content(page)
    .locator('html')
    .evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
}

async function selectOnCanvas(page: Page, item: Locator) {
  const box = (await item.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(item).toHaveAttribute('data-sigil-selected', '1')
}

test('embedded preview can return from a page-top link and clears the previous position after a width change', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = content(page)
  await expect(frame.getByRole('heading', { name: 'Morning session' })).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const root = engine.getTree().id
    engine.insert(root, {
      id: 'preview-spacer',
      type: 'section',
      style: { 'min-height': '1200px' },
    })
    engine.insert(root, {
      id: 'missing-jump',
      type: 'text',
      tagName: 'a',
      content: 'Missing destination',
      attributes: { href: '#missing' },
    })
    engine.insert(root, {
      id: 'top-jump',
      type: 'text',
      tagName: 'a',
      content: 'Back to top',
      attributes: { href: '#top' },
    })
    engine.insert(root, {
      id: 'group-jump',
      type: 'text',
      tagName: 'a',
      content: 'See registration information',
      attributes: { href: '#registration-note' },
    })
    for (const [id, title] of [
      ['times-panel', 'Opening times'],
      ['registration-panel', 'Registration'],
    ] as const) {
      engine.insert(root, {
        id,
        type: 'section',
        tagName: 'details',
        attributes: { id, name: 'workshop-faq', ...(id === 'times-panel' && { open: '' }) },
        children: [
          { id: `${id}-summary`, type: 'text', tagName: 'summary', content: title },
          {
            id: `${id}-notes`,
            type: 'text',
            tagName: 'p',
            content: 'Workshop information',
            attributes: { id: id === 'times-panel' ? 'times-note' : 'registration-note' },
          },
        ],
      })
    }
  })
  await button(page, 'Preview').press('Enter')
  const previous = button(page, 'Back to previous position')
  const scrollY = () =>
    frame.locator('html').evaluate((el) => el.ownerDocument.defaultView!.scrollY)
  const source = frame.getByRole('link', { name: 'Back to top' })
  const unresolved = frame.getByRole('link', { name: 'Missing destination' })
  await unresolved.press('Enter')
  await expect(previous).toBeDisabled()
  await source.scrollIntoViewIfNeeded()
  await source.focus()
  const readingPosition = await scrollY()
  expect(readingPosition).toBeGreaterThan(500)
  await source.press('Enter')
  await expect.poll(scrollY).toBe(0)
  await expect(frame.locator('html')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(
    frame.getByRole('button', { name: 'Reserve a place', exact: true }).first(),
  ).toBeFocused()
  await expect(frame.locator('html')).not.toHaveAttribute('tabindex')
  await expect(previous).toBeInViewport({ ratio: 1 })
  await previous.press('Enter')
  await expect.poll(scrollY).toBe(readingPosition)
  await expect(source).toBeFocused()
  await expect(previous).toBeDisabled()
  const guide = frame.getByRole('link', { name: 'See registration information' })
  const times = frame.locator('#times-panel')
  const registration = frame.locator('#registration-panel')
  await expect(times).toHaveAttribute('open')
  await guide.press('Enter')
  await expect(registration).toHaveAttribute('open')
  await expect(times).not.toHaveAttribute('open')
  await previous.press('Enter')
  await expect(registration).not.toHaveAttribute('open')
  await expect(times).toHaveAttribute('open')
  await expect(guide).toBeFocused()
  await source.press('Enter')
  await expect(previous).toBeEnabled()
  await widthControl(page).press('Enter')
  const field = widthDialog(page).getByRole('spinbutton')
  await field.fill('500')
  await field.press('Enter')
  await expect(previous).toBeDisabled()
  await expect(previous).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(errors).toEqual([])
})

test('嵌入版預覽跳到巢狀區段時沿用捲動留白，返回還原兩層閱讀位置', async ({ page }, info) => {
  await page.setViewportSize({ width: 680, height: 680 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = content(page)
  await expect(frame.getByRole('heading', { name: 'Workshop agenda' })).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const root = engine.getTree().id
    engine.insert(root, { id: 'before-slot', type: 'section', style: { height: '550px' } })
    engine.insert(root, {
      id: 'notice-board',
      type: 'section',
      style: { height: '180px', 'overflow-y': 'auto', 'scroll-padding-top': '16px' },
      children: [
        {
          id: 'jump-to-room',
          type: 'text',
          tagName: 'a',
          content: 'See room details',
          attributes: { href: '#room-details' },
        },
        { id: 'before-room', type: 'section', style: { height: '260px' } },
        {
          id: 'room-details',
          type: 'text',
          tagName: 'h2',
          content: 'Room details',
          attributes: { id: 'room-details' },
          style: { 'scroll-margin-top': '8px' },
        },
        { id: 'reserve-room', type: 'button', content: 'Reserve this room' },
        { id: 'after-room', type: 'section', style: { height: '360px' } },
      ],
    })
    engine.insert(root, { id: 'after-slot', type: 'section', style: { height: '800px' } })
    const mount = document.querySelector('main')!
    const guard = document.createElement('div')
    guard.style.height = '160px'
    mount.before(guard)
    mount.after(guard.cloneNode())
    window.scrollTo(0, 160)
  })
  await button(page, 'Preview').press('Enter')
  const previous = button(page, 'Back to previous position')
  const source = frame.getByRole('link', { name: 'See room details', exact: true })
  const target = frame.getByRole('heading', { name: 'Room details', exact: true })
  const position = () =>
    target.evaluate((el) => {
      const port = el.parentElement!
      const win = el.ownerDocument.defaultView!
      const outside = port.getBoundingClientRect()
      const top = el.getBoundingClientRect().top
      return {
        frame: win.scrollY,
        nested: port.scrollTop,
        host: win.parent.scrollY,
        titleTop: top,
        innerInset: top - outside.top - port.clientTop,
      }
    })
  await source.scrollIntoViewIfNeeded()
  await source.focus()
  const before = await position()
  expect(before.frame).toBeGreaterThan(0)
  expect(before.nested).toBe(0)
  const url = page.url()
  await source.press('Enter')
  await expect(target).toBeInViewport({ ratio: 1 })
  await expect(target).toBeFocused()
  await expect(target).toHaveAttribute('tabindex', '-1')
  const after = await position()
  expect(after.frame).toBeGreaterThan(before.frame)
  expect(after.nested).toBeGreaterThan(0)
  expect(after.host).toBe(before.host)
  // Each scrolling surface can round its own scroll offset to a whole pixel.
  expect(Math.abs(after.titleTop - 8)).toBeLessThanOrEqual(2)
  expect(Math.abs(after.innerInset - 24)).toBeLessThanOrEqual(1)
  expect(page.url()).toBe(url)
  if (info.project.name === 'chromium')
    await info.attach('preview-fragment-keyboard-focus', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await page.keyboard.press('Tab')
  await expect(frame.getByRole('button', { name: 'Reserve this room', exact: true })).toBeFocused()
  await expect(target).not.toHaveAttribute('tabindex')
  await target.evaluate((el) => el.parentElement!.scrollBy({ top: 35, behavior: 'instant' }))
  const afterReading = await position()
  expect(afterReading.nested).toBeGreaterThan(after.nested)
  await previous.press('Enter')
  await expect(source).toBeFocused()
  await expect.poll(position).toEqual(before)
  await expect(previous).toBeDisabled()

  const next = button(page, 'Forward to next position')
  await expect(next).toBeEnabled()
  await next.press('Enter')
  await expect(target).toBeFocused()
  await expect.poll(position).toEqual(afterReading)
  await expect(next).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Preview')).toBeFocused()
  await expect(target).not.toHaveAttribute('tabindex')
  expect(errors).toEqual([])
})

test('Studio 可沿預覽歷程返回與前進，新跳轉會取代原有的前進路徑', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const doc: SigilDoc = {
    version: 1,
    root: {
      id: 'program',
      type: 'section',
      style: { padding: '20px' },
      children: [
        { id: 'title', type: 'text', tagName: 'h1', content: '工作坊' },
        {
          id: 'start',
          type: 'text',
          tagName: 'a',
          content: '查看場地',
          attributes: { href: '#setup' },
        },
        { id: 'gap-a', type: 'section', style: { height: '720px' } },
        {
          id: 'setup',
          type: 'text',
          tagName: 'h2',
          content: '場地準備',
          attributes: { id: 'setup' },
        },
        {
          id: 'missing',
          type: 'text',
          tagName: 'a',
          content: '連結不存在',
          attributes: { href: '#missing' },
        },
        {
          id: 'handout-link',
          type: 'text',
          tagName: 'a',
          content: '下載位置',
          attributes: { href: '#handout' },
        },
        { id: 'gap-b', type: 'section', style: { height: '720px' } },
        { id: 'check-in', type: 'text', tagName: 'h2', content: '簽到資訊' },
        { id: 'gap-c', type: 'section', style: { height: '720px' } },
        {
          id: 'handout',
          type: 'text',
          tagName: 'h2',
          content: '列印講義',
          attributes: { id: 'handout' },
        },
        { id: 'tail', type: 'section', style: { height: '100vh' } },
      ],
    },
  }
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    doc,
  )
  await page.goto('/activity/')
  const frame = content(page)
  await expect(frame.getByRole('heading', { name: '工作坊', exact: true })).toBeVisible()
  await button(page, '預覽').press('Enter')
  const back = button(page, '返回預覽上一處')
  const forward = button(page, '前往預覽下一處')
  const start = frame.getByRole('link', { name: '查看場地', exact: true })
  const setup = frame.getByRole('heading', { name: '場地準備', exact: true })
  const checkIn = frame.getByRole('heading', { name: '簽到資訊', exact: true })
  const scrollY = () =>
    frame.locator('html').evaluate((el) => el.ownerDocument.defaultView!.scrollY)
  await expect(back).toBeDisabled()
  await expect(forward).toBeDisabled()

  await start.press('Enter')
  await expect(setup).toBeFocused()
  const atSetup = await scrollY()
  await button(page, '跳至章節').press('Enter')
  const chooser = page.getByRole('dialog', { name: '跳至章節' })
  await chooser.getByRole('searchbox').fill('簽到')
  await chooser.getByRole('button', { name: /^H2 簽到資訊/ }).press('Enter')
  await expect(checkIn).toBeFocused()
  const atCheckIn = await scrollY()
  expect(atCheckIn).toBeGreaterThan(atSetup)

  await back.press('Enter')
  await expect.poll(scrollY).toBe(atSetup)
  await back.press('Enter')
  await expect(start).toBeFocused()
  await expect(back).toBeDisabled()
  await forward.press('Enter')
  await expect.poll(scrollY).toBe(atSetup)
  await forward.press('Enter')
  await expect(checkIn).toBeFocused()
  await expect.poll(scrollY).toBe(atCheckIn)
  await expect(forward).toBeDisabled()

  await back.press('Enter')
  await expect(forward).toBeEnabled()
  if (info.project.name === 'chromium')
    await info.attach('preview-forward-studio', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
  await frame.getByRole('link', { name: '連結不存在', exact: true }).press('Enter')
  await expect(forward).toBeEnabled()
  await frame.getByRole('link', { name: '下載位置', exact: true }).press('Enter')
  await expect(frame.getByRole('heading', { name: '列印講義' })).toBeFocused()
  await expect(forward).toBeDisabled()
  await expect(back).toBeEnabled()
  expect(errors).toEqual([])
})

test.describe('320px 預覽前進', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('窄版返回再前進可恢復最後閱讀的摺疊區，切換寬度會清除歷程', async ({
    page,
    browserName,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      const panels = (
        [
          ['times', 'Opening times'],
          ['registration', 'Registration'],
          ['contacts', 'Contact details'],
        ] as const
      ).map(([id, title]) => ({
        id,
        type: 'section',
        tagName: 'details',
        attributes: { id, name: 'workshop', ...(id === 'times' && { open: '' }) },
        children: [
          { id: id + '-summary', type: 'text', tagName: 'summary', content: title },
          {
            id: id + '-note',
            type: 'text',
            tagName: 'p',
            content: title + ' information',
            attributes: { id: id + '-note' },
          },
        ],
      }))
      engine.update(engine.getTree().id, {
        children: [
          { id: 'title', type: 'text', tagName: 'h1', content: 'Workshop agenda' },
          {
            id: 'guide',
            type: 'text',
            tagName: 'a',
            content: 'View registration',
            attributes: { href: '#registration-note' },
          },
          { id: 'gap', type: 'section', style: { height: '600px' } },
          ...panels,
          { id: 'tail', type: 'section', style: { height: '450px' } },
        ],
      })
    })
    await button(page, 'Preview').tap()
    const back = button(page, 'Back to previous position')
    const forward = button(page, 'Forward to next position')
    const frame = content(page)
    const guide = frame.getByRole('link', { name: 'View registration' })
    const times = frame.locator('#times')
    const registration = frame.locator('#registration')
    const contacts = frame.locator('#contacts')
    // Firefox touch emulation sends touchend without click on the toolbar after an iframe tap.
    const activateToolbar = (control: typeof back) =>
      browserName === 'firefox' ? control.press('Enter') : control.tap()
    const scrollY = () =>
      frame.locator('html').evaluate((el) => el.ownerDocument.defaultView!.scrollY)
    await guide.tap()
    await expect(registration).toHaveAttribute('open')
    await frame.getByText('Contact details', { exact: true }).tap()
    await expect(contacts).toHaveAttribute('open')
    await expect(registration).not.toHaveAttribute('open')
    const reading = await scrollY()
    expect(reading).toBeGreaterThan(300)
    await activateToolbar(back)
    await expect(guide).toBeFocused()
    await expect(times).toHaveAttribute('open')
    await expect(contacts).not.toHaveAttribute('open')
    await expect(forward).toBeEnabled()
    for (const control of [back, forward]) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const size = (await control.boundingBox())!
      expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44)
    }
    if (info.project.name === 'chromium')
      await info.attach('preview-forward-sdk', {
        body: await page.screenshot(),
        contentType: 'image/png',
      })
    await activateToolbar(forward)
    await expect(times).not.toHaveAttribute('open')
    await expect(contacts).toHaveAttribute('open')
    await expect.poll(scrollY).toBe(reading)
    await expect(forward).toBeDisabled()
    await activateToolbar(back)
    await expect(forward).toBeEnabled()
    await activateToolbar(widthControl(page))
    const field = widthDialog(page).getByRole('spinbutton')
    await field.fill('500')
    await field.press('Enter')
    await expect(back).toBeDisabled()
    await expect(forward).toBeDisabled()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
})

test('桌面預覽騰出側欄空間，從活動連結按 Esc 回到原選取與樣式分頁', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const app = page.locator('.sigil-app')
  const heading = content(page).getByRole('heading', { level: 1, name: '秋日設計工作坊' })
  await expect(heading).toBeVisible()
  const original = await heading.elementHandle()
  const inspector = app.locator('.sigil-inspector-wrap')
  const sidebar = app.locator('.sigil-sidebar')
  await expect(sidebar).toBeVisible()
  await expect(inspector).toBeVisible()
  await selectOnCanvas(page, heading)
  const styles = inspector.getByRole('tab', { name: '樣式', exact: true })
  await styles.click()
  const editWidth = await canvasWidth(page)
  await expect(widthControl(page)).toHaveText(`${editWidth} px`)
  await button(page, '預覽').click()
  await expect(sidebar).toBeHidden()
  await expect(inspector).toBeHidden()
  await expect(app.locator('.sigil-workspace-rail')).toBeHidden()
  await expect.poll(() => canvasWidth(page)).toBeGreaterThan(editWidth + 400)
  const previewWidth = await canvasWidth(page)
  await expect(widthControl(page)).toHaveText(`${previewWidth} px`)
  expect(previewWidth).toBeGreaterThan(1440 * 0.95)
  expect(await heading.evaluate((node, initial) => node === initial, original)).toBe(true)
  if (info.project.name === 'chromium') {
    await content(page)
      .locator('img')
      .first()
      .evaluate((image: HTMLImageElement) => image.decode())
    await page.mouse.move(1, 1)
    await info.attach('activity-focus-preview', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
  }
  const link = content(page).getByRole('link', { name: '查看活動資訊' })
  await link.press('Enter')
  await expect(content(page).locator('#event-info')).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(inspector).toBeVisible()
  await expect(sidebar).toBeVisible()
  await expect(button(page, '預覽')).toBeFocused()
  await expect(styles).toHaveAttribute('aria-selected', 'true')
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  await expect(heading).toBeInViewport()
  await expect.poll(() => canvasWidth(page)).toBe(editWidth)
  await expect(widthControl(page)).toHaveText(`${editWidth} px`)
  await expect(button(page, '存檔')).toBeDisabled()
  expect(await heading.evaluate((node, initial) => node === initial, original)).toBe(true)
  if (info.project.name === 'chromium') {
    await info.attach('activity-edit-return', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
    await info.attach('activity-widths', {
      body: JSON.stringify({ editWidth, previewWidth, returnedWidth: await canvasWidth(page) }),
      contentType: 'application/json',
    })
  }
  await original?.dispose()
  expect(errors).toEqual([])
})

test('手機專注預覽可直接指定寬度，關閉數值視窗與離開頁面預覽各用一次 Esc', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  const errors = await prepareDemo(page)
  const faq: SigilDoc = {
    version: 1,
    root: {
      id: 'workshop',
      type: 'section',
      children: [
        { id: 'heading', type: 'text', tagName: 'h1', content: '工作坊' },
        {
          id: 'jump',
          type: 'text',
          tagName: 'a',
          content: '查看報名辦法',
          attributes: { href: '#registration' },
        },
        {
          id: 'faq',
          type: 'section',
          tagName: 'details',
          style: { 'margin-top': '1400px' },
          children: [
            { id: 'summary', type: 'text', tagName: 'summary', content: '如何報名？' },
            {
              id: 'answer',
              type: 'text',
              tagName: 'a',
              content: '報名連結',
              attributes: { id: 'registration', href: '/register' },
            },
          ],
        },
      ],
    },
  }
  await page.addInitScript((doc) => {
    localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
  }, faq)
  await page.goto('/activity/')
  const heading = content(page).getByRole('heading', { name: '工作坊' })
  await expect(heading).toBeVisible()
  await selectOnCanvas(page, heading)
  await button(page, '預覽').click()
  const width = widthControl(page)
  await expect(width).toBeInViewport({ ratio: 1 })
  await width.click()
  const field = widthDialog(page).getByRole('spinbutton')
  await field.fill('481')
  await field.press('Enter')
  await expect.poll(() => canvasWidth(page)).toBe(481)
  await width.click()
  await field.fill('900')
  await field.press('Escape')
  await expect(widthDialog(page)).toBeHidden()
  await expect(width).toBeFocused()
  await expect(button(page, '編輯')).toBeVisible()
  expect(await canvasWidth(page)).toBe(481)
  const details = content(page).locator('details')
  await content(page).getByRole('link', { name: '查看報名辦法' }).press('Enter')
  await expect(details).toHaveJSProperty('open', true)
  await expect(content(page).getByRole('link', { name: '報名連結' })).toBeFocused()
  await expect
    .poll(() => details.evaluate((el) => el.ownerDocument.defaultView!.scrollY))
    .toBeGreaterThan(600)
  await page.keyboard.press('Escape')
  await expect(button(page, '預覽')).toBeFocused()
  await expect(heading).toBeInViewport()
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  expect(await canvasWidth(page)).toBe(481)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(errors).toEqual([])
})

test('有區塊庫的嵌入版在預覽與調整宿主大小期間沿用同一畫布，離開後恢復窄版側欄', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?insert-blocks=1')
  const sdk = page.locator('.sigil-sdk')
  const heading = content(page).getByRole('heading', { name: 'Workshop agenda' })
  await expect(heading).toBeVisible()
  const settings = sdk.locator('.sigil-sdk-settings')
  const blocks = sdk.locator('.sigil-sdk-blocks')
  await expect(settings).toBeVisible()
  await expect(blocks).toBeVisible()
  await selectOnCanvas(page, heading)
  const original = await heading.elementHandle()
  const editWidth = await canvasWidth(page)
  const toggle = sdk.locator('.sigil-canvas-mode-btn')
  await expect(toggle).toHaveAccessibleName('Preview')
  await toggle.click()
  await expect(toggle).toHaveAccessibleName('Back to editing')
  await expect(settings).toBeHidden()
  await expect(blocks).toBeHidden()
  await expect.poll(() => canvasWidth(page)).toBeGreaterThan(editWidth + 350)
  await widthControl(page).click()
  const field = widthDialog(page).getByRole('spinbutton')
  await field.fill('600')
  await field.press('Enter')
  await expect.poll(() => canvasWidth(page)).toBe(600)
  await page.setViewportSize({ width: 320, height: 700 })
  await expect(sdk.locator('.sigil-sdk-panels')).toHaveAttribute('data-compact', '')
  await expect(settings).toBeHidden()
  await expect(blocks).toBeHidden()
  await expect(toggle).toBeInViewport({ ratio: 1 })
  await expect(widthControl(page)).toBeInViewport({ ratio: 1 })
  await expect(sdk.locator('.sigil-canvas-iframe')).toBeInViewport()
  const previewHeight = await content(page)
    .locator('html')
    .evaluate((el) => el.ownerDocument.defaultView!.innerHeight)
  if (info.project.name === 'chromium') {
    await info.attach('sdk-320-preview', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
  }
  const frame = (await sdk.locator('.sigil-canvas-iframe').boundingBox())!
  await page.mouse.click(frame.x + 100, frame.y + 190)
  await page.keyboard.press('Escape')
  await expect(settings).toBeVisible()
  await expect(blocks).toBeVisible()
  await expect(toggle).toBeFocused()
  await expect(toggle).toHaveAccessibleName('Preview')
  await expect(heading).toHaveAttribute('data-sigil-selected', '1')
  expect(await heading.evaluate((node, initial) => node === initial, original)).toBe(true)
  expect(await canvasWidth(page)).toBe(600)
  const editHeight = await content(page)
    .locator('html')
    .evaluate((el) => el.ownerDocument.defaultView!.innerHeight)
  expect(previewHeight).toBeGreaterThan(editHeight + 100)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await original?.dispose()
  expect(errors).toEqual([])
})

test('桌面區塊庫搜尋在預覽縮放時保留，手機「更多」先收起再離開預覽', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  await button(page, '新增區塊').click()
  const search = page.getByRole('searchbox', { name: '搜尋區塊' })
  await search.fill('FAQ')
  await expect(button(page, '插入 折疊式 FAQ')).toBeVisible()
  await button(page, '預覽').click()
  await expect(search).toBeHidden()
  await page.setViewportSize({ width: 390, height: 844 })
  const more = button(page, '更多工具')
  await more.click()
  await expect(button(page, '匯出')).toBeVisible()
  await more.press('Escape')
  await expect(more).toBeFocused()
  await expect(more).toHaveAttribute('aria-expanded', 'false')
  await expect(button(page, '編輯')).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(more).toBeHidden()
  await expect(widthControl(page)).toBeVisible()
  await widthControl(page).press('Escape')
  await expect(button(page, '預覽')).toBeFocused()
  await expect(search).toBeVisible()
  await expect(search).toHaveValue('FAQ')
  await expect(button(page, '插入 折疊式 FAQ')).toBeVisible()
  expect(errors).toEqual([])
})

test('格線重排後仍可閱讀剛選取的場次，主動捲回頁首也能從頁首開始預覽', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 760 })
  const errors = await prepareDemo(page)
  const agenda: SigilDoc = {
    version: 1,
    root: {
      id: 'agenda',
      type: 'section',
      style: { display: 'grid', 'grid-template-columns': 'repeat(auto-fit, minmax(270px, 1fr))' },
      children: Array.from({ length: 96 }, (_, i) => ({
        id: 'session-' + i,
        type: 'text',
        content: '工作坊場次 ' + (i + 1),
        style: { 'min-height': '110px' },
      })),
    },
  }
  await page.addInitScript((doc) => {
    localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
  }, agenda)
  await page.goto('/activity/')
  const selected = content(page).getByText('工作坊場次 61', { exact: true })
  const absoluteTop = () =>
    selected.evaluate(
      (el) => el.getBoundingClientRect().top + el.ownerDocument.defaultView!.scrollY,
    )
  await selected.scrollIntoViewIfNeeded()
  await selectOnCanvas(page, selected)
  const editTop = await absoluteTop()
  const layers = page.getByRole('tree', { name: '圖層', exact: true })
  const lowerRow = layers.locator('[role="treeitem"][data-layer-id="session-80"]')
  await lowerRow.scrollIntoViewIfNeeded()
  const layerScroll = await layers.evaluate((el) => el.scrollTop)
  expect(layerScroll).toBeGreaterThan(400)
  const treeBox = (await layers.boundingBox())!
  const oldTreePoint = { x: treeBox.x + treeBox.width / 2, y: treeBox.y + treeBox.height / 2 }
  const layerElement = (await lowerRow.elementHandle())!
  await button(page, '預覽').click()
  await expect.poll(async () => editTop - (await absoluteTop())).toBeGreaterThan(600)
  await expect(selected).toBeInViewport({ ratio: 0.1 })
  await expect(layers).toHaveCount(0)
  const edit = button(page, '編輯')
  await expect(edit).toBeFocused()
  await layerElement.evaluate((el: HTMLElement) => el.focus())
  await expect(edit).toBeFocused()
  expect(
    await page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y) === document.querySelector('.sigil-canvas-iframe'),
      oldTreePoint,
    ),
  ).toBe(true)
  const previewTop = await absoluteTop()
  const selectedViewportTop = await selected.evaluate((el) => el.getBoundingClientRect().top)
  await edit.click()
  await expect(selected).toBeInViewport()
  await expect(layers).toBeVisible()
  await expect(layers).toHaveJSProperty('scrollTop', layerScroll)
  await expect(lowerRow).toBeInViewport()
  await layerElement.dispose()

  const viewport = (await page.locator('.sigil-canvas-iframe').boundingBox())!
  await page.mouse.move(viewport.x + viewport.width / 2, viewport.y + viewport.height / 2)
  await page.mouse.wheel(0, -5000)
  const first = content(page).getByText('工作坊場次 1', { exact: true })
  await expect(first).toBeInViewport()
  await expect(selected).not.toBeInViewport()
  await button(page, '預覽').click()
  await first.evaluate(
    (el) =>
      new Promise<void>((resolve) => {
        const win = el.ownerDocument.defaultView!
        win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve()))
      }),
  )
  await expect(first).toBeInViewport()
  await expect(selected).not.toBeInViewport()
  await info.attach('grid-preview-position', {
    body: JSON.stringify({
      editTop,
      previewTop,
      selectedViewportTop,
      layerScroll,
      manuallyScrolledPreviewY: await first.evaluate((el) => el.ownerDocument.defaultView!.scrollY),
    }),
    contentType: 'application/json',
  })
  expect(errors).toEqual([])
})
