import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })
const canvas = (page: Page) => page.frameLocator('.sigil-canvas-iframe')
const preview = (dialog: Locator) => dialog.locator('.sigil-move-layout-viewport iframe')
const sandboxDenial =
  "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."

// Read the scriptless frame from its parent document.
function projectedPlacement(dialog: Locator) {
  return preview(dialog).evaluate((iframe: HTMLIFrameElement) => {
    const doc = iframe.contentDocument
    const view = iframe.contentWindow
    const text = (selector: string) =>
      Array.from(doc?.querySelectorAll(selector) ?? [], (el) => el.textContent)
    const copy = doc?.querySelector('#arrival > #workshop-guide-copy')
    return {
      width: view?.innerWidth,
      items: text('#arrival > *'),
      outlined: text('#arrival > [data-sigil-preview-focus="outlined"]'),
      source: text('#registration > #workshop-guide'),
      copyColor: copy && view?.getComputedStyle(copy).backgroundColor,
      scripts: doc?.querySelectorAll('script').length,
    }
  })
}

async function capture(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach(name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

const sources: ComponentNode[] = [
  {
    id: 'transfer-guide',
    type: 'text',
    tagName: 'h2',
    attributes: { id: 'workshop-guide' },
    name: '報到須知',
    content: '報到須知',
    style: { 'background-color': '#d7ece6', padding: '12px' },
    responsiveStyles: { mobile: { 'background-color': '#f4dfb7' } },
  },
  {
    id: 'transfer-link',
    type: 'text',
    tagName: 'a',
    attributes: { href: '#workshop-guide' },
    name: '查看報到',
    content: '查看報到',
    style: { display: 'inline-block', padding: '12px' },
  },
]
const destination: ComponentNode = {
  id: 'transfer-target',
  type: 'section',
  name: '活動資訊',
  attributes: { id: 'arrival' },
  style: { 'background-color': '#f3f5f7', padding: '16px' },
  children: [
    { id: 'station', type: 'text', tagName: 'h3', name: '會場入口', content: '會場入口' },
    { id: 'fees', type: 'text', tagName: 'p', name: '費用說明', content: '費用說明' },
  ],
}

async function openMobileTransfer(page: Page, clipboard = false) {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections' + (clipboard ? '&layer-clipboard' : ''))
  await page.evaluate(
    ({ sources, destination }) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'transfer-source',
            type: 'section',
            name: 'Registration',
            attributes: { id: 'registration' },
            children: sources,
          },
          { ...destination, name: 'Arrival' },
        ],
      })
      engine.select('transfer-guide')
    },
    { sources, destination },
  )
  await button(page, 'Mobile').tap()
  return errors
}

async function openStudioTransfer(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const doc: SigilDoc = {
    version: 1,
    meta: { title: '週末版畫工作坊' },
    root: {
      id: 'transfer-page',
      type: 'section',
      children: [
        {
          id: 'transfer-source',
          type: 'section',
          name: '報名資料',
          attributes: { id: 'registration' },
          children: sources,
        },
        destination,
      ],
    },
  }
  await page.addInitScript(
    (value) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(value)),
    doc,
  )
  await page.goto('/activity/')
  return errors
}

test('Studio 在目前畫布寬度核對移動前後，返回設定後可確認套用', async ({ page }, info) => {
  const errors = await openStudioTransfer(page)
  const original = canvas(page).locator('#registration > #workshop-guide')
  await expect(original).toHaveText('報到須知')
  const width = await page
    .locator('.sigil-canvas-iframe')
    .evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth)
  const row = page.getByRole('treeitem', { name: '報到須知', exact: true })
  await row.press('Shift+F10')
  await page.getByRole('menuitem', { name: '移動元件', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '移動元件', exact: true })
  const search = dialog.getByRole('searchbox', { name: '搜尋目的地', exact: true })
  await search.fill('活動資訊')
  const target = dialog.getByRole('combobox', { name: '目的地', exact: true })
  await target.selectOption('transfer-target')
  const position = dialog.getByRole('combobox', { name: '插入位置', exact: true })
  await position.selectOption('before')
  const anchor = dialog.getByRole('combobox', { name: '放在這個元件之前', exact: true })
  await anchor.selectOption('fees')
  const open = button(dialog, '預覽版面')
  await open.press('Enter')
  const back = button(dialog, '返回放置設定')
  await expect(back).toBeFocused()
  await expect(search).toBeHidden()
  await expect
    .poll(() => projectedPlacement(dialog))
    .toMatchObject({
      items: ['會場入口', '報到須知', '費用說明'],
      outlined: ['報到須知'],
      source: [],
      width,
      scripts: 0,
    })
  await expect(preview(dialog)).toHaveAttribute('sandbox', 'allow-same-origin')
  await capture(page, info, 'move-layout-desktop')
  await button(dialog, '放置前').press('Enter')
  await expect
    .poll(() => projectedPlacement(dialog))
    .toMatchObject({
      items: ['會場入口', '費用說明'],
      outlined: [],
      source: ['報到須知'],
    })
  await expect(original).toHaveText('報到須知')
  await expect(button(page, '復原')).toBeDisabled()

  await page.keyboard.press('Escape')
  await expect(open).toBeFocused()
  await expect(search).toHaveValue('活動資訊')
  await expect(anchor).toHaveValue('fees')
  await open.press('Enter')
  await expect
    .poll(() => projectedPlacement(dialog))
    .toMatchObject({
      items: ['會場入口', '報到須知', '費用說明'],
      outlined: ['報到須知'],
    })
  await button(dialog, '移動').press('Enter')
  await expect(dialog).toBeHidden()
  const committed = canvas(page).locator('#arrival > #workshop-guide')
  await expect(committed).toHaveAttribute('data-sigil-id', 'transfer-guide')
  await expect(original).toHaveCount(0)
  await button(page, '復原').press('Enter')
  await expect(original).toHaveText('報到須知')
  await expect(canvas(page).locator('#arrival > h3')).toHaveText('會場入口')
  expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
})

test('Studio 可在單一副本設定中取消、還原文案及直接建立副本', async ({ page }) => {
  const errors = await openStudioTransfer(page)
  const original = canvas(page).locator('#registration > #workshop-guide')
  await expect(original).toHaveText('報到須知')
  const row = page.getByRole('treeitem', { name: '報到須知', exact: true })
  const dialog = page.getByRole('dialog', { name: '複製到指定位置', exact: true })
  const heading = dialog.getByRole('textbox', { name: '報到須知', exact: true })
  async function openCopy() {
    await row.press('Shift+F10')
    await page.getByRole('menuitem', { name: '複製到指定位置', exact: true }).press('Enter')
    await button(dialog, '編輯副本文案').press('Enter')
    await expect(heading).toBeFocused()
  }
  await openCopy()
  await heading.fill('暫存草稿')
  await button(dialog, '取消').press('Enter')
  await expect(dialog).toBeHidden()
  await expect(original).toHaveText('報到須知')
  await expect(button(page, '復原')).toBeDisabled()

  await openCopy()
  await expect(heading).toHaveValue('報到須知')
  await heading.fill('還原測試')
  await button(dialog, '還原原始文案').press('Enter')
  await expect(heading).toHaveValue('報到須知')
  await heading.fill('第二場報到')
  await dialog
    .getByRole('combobox', { name: '目的地', exact: true })
    .selectOption('transfer-target')
  await expect(heading).toHaveValue('第二場報到')
  await button(dialog, '建立副本').press('Enter')
  const copy = canvas(page).locator('#arrival > #workshop-guide-copy')
  await expect(copy).toHaveText('第二場報到')
  await expect(original).toHaveText('報到須知')
  await button(page, '復原').press('Enter')
  await expect(copy).toHaveCount(0)
  expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
})

test('Studio 可指定整張卡片的副本份數、預覽各份錨點並一次復原', async ({ page }) => {
  const errors = await openStudioTransfer(page)
  const row = page.getByRole('treeitem', { name: '報名資料', exact: true })
  await row.press('Shift+F10')
  await page.getByRole('menuitem', { name: '複製到指定位置', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '複製到指定位置', exact: true })
  const copies = dialog.getByRole('spinbutton', { name: '副本份數' })
  await expect(copies).toHaveValue('1')
  await dialog
    .getByRole('combobox', { name: '目的地', exact: true })
    .selectOption('transfer-target')
  for (const invalid of ['0', '2.5', '21', '']) {
    await copies.fill(invalid)
    await expect(copies).toHaveAttribute('aria-invalid', 'true')
    await expect(copies).toHaveAccessibleDescription('請輸入 1 到 20 的整數。')
    await expect(button(dialog, '建立副本')).toBeDisabled()
    await expect(button(dialog, '預覽版面')).toBeHidden()
  }
  await copies.fill('2')
  await expect(copies).toHaveAttribute('aria-invalid', 'false')
  await dialog.getByRole('radio', { name: '移動', exact: true }).check()
  const move = page.getByRole('dialog', { name: '移動元件', exact: true })
  await expect(move.getByRole('spinbutton', { name: '副本份數' })).toBeHidden()
  await move.getByRole('radio', { name: '建立副本', exact: true }).check()
  await expect(copies).toHaveValue('2')
  await button(dialog, '預覽版面').press('Enter')

  const read = () =>
    preview(dialog).evaluate((frame: HTMLIFrameElement) =>
      Array.from(frame.contentDocument?.querySelectorAll('#arrival > section') ?? [], (card) => ({
        anchor: card.querySelector('h2')?.id,
        link: card.querySelector('[data-preview-link]')?.textContent,
      })),
    )
  await expect.poll(read).toEqual([
    { anchor: 'workshop-guide-copy', link: '查看報到' },
    { anchor: 'workshop-guide-copy-2', link: '查看報到' },
  ])
  await expect(canvas(page).locator('#arrival > section')).toHaveCount(0)
  await expect(button(dialog, '返回放置設定')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(copies).toHaveValue('2')
  await button(dialog, '建立 2 份副本').press('Enter')
  await expect(dialog).toBeHidden()
  const cards = canvas(page).locator('#arrival > section')
  await expect(cards).toHaveCount(2)
  await expect(cards.nth(0).locator('a')).toHaveAttribute('href', '#workshop-guide-copy')
  await expect(cards.nth(1).locator('a')).toHaveAttribute('href', '#workshop-guide-copy-2')
  await expect(canvas(page).locator('#registration > a')).toHaveAttribute('href', '#workshop-guide')
  await button(page, '復原').press('Enter')
  await expect(cards).toHaveCount(0)
  await expect(button(page, '復原')).toBeDisabled()
  expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
})

test.describe('320 px placement preview', () => {
  test.use({ viewport: { width: 320, height: 780 }, hasTouch: true })

  test('SDK previews edited copies of two siblings and keeps their local link together', async ({
    page,
  }, info) => {
    const errors = await openMobileTransfer(page)
    await button(page, 'Search commands').tap()
    const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
    await palette.getByRole('combobox').fill('Copy to')
    await palette.getByRole('option', { name: 'Copy to', exact: true }).tap()
    const dialog = page.getByRole('dialog', { name: 'Copy to', exact: true })
    await button(dialog, 'Select siblings').tap()
    await dialog.getByRole('checkbox', { name: /查看報到/ }).check()
    const editText = button(dialog, 'Edit copy text')
    await editText.tap()
    const copyText = dialog.getByRole('region', { name: 'Text for this copy', exact: true })
    const heading = copyText.getByRole('textbox', { name: '報到須知', exact: true })
    const link = copyText.getByRole('textbox', { name: '查看報到', exact: true })
    await expect(heading).toBeFocused()
    await heading.fill('午後場報到須知')
    await link.fill('查看午後場報到')
    await expect(dialog.getByText('2 text fields edited', { exact: true })).toBeVisible()
    await link.press('Escape')
    await expect(editText).toBeFocused()
    await expect(copyText).toBeHidden()
    await editText.tap()
    await expect(heading).toHaveValue('午後場報到須知')
    await expect(link).toHaveValue('查看午後場報到')
    await expect(heading).toBeInViewport({ ratio: 1 })
    await expect(link).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium') {
      await page.screenshot({
        path: info.outputPath('edit-copy-text-320.png'),
        animations: 'disabled',
      })
    }
    await editText.tap()
    await dialog
      .getByRole('combobox', { name: 'Destination', exact: true })
      .selectOption('transfer-target')
    await dialog.getByRole('combobox', { name: 'Placement', exact: true }).selectOption('first')
    const open = button(dialog, 'Preview layout')
    await open.tap()
    await expect
      .poll(() => projectedPlacement(dialog))
      .toMatchObject({
        outlined: ['午後場報到須知', '查看午後場報到'],
        source: ['報到須知'],
        copyColor: 'rgb(244, 223, 183)',
        scripts: 0,
      })
    await expect(canvas(page).locator('#workshop-guide-copy')).toHaveCount(0)
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('station', {
        content: 'Use the side entrance',
      }),
    )
    await expect(button(dialog, 'Back to placement settings')).toBeHidden()
    await expect(
      dialog.getByText('The page changed. Review the placement and preview again.'),
    ).toBeVisible()
    await expect(open).toBeFocused()
    await expect(dialog.getByRole('checkbox', { name: /查看報到/ })).toBeChecked()
    await expect(dialog.getByText('2 text fields edited', { exact: true })).toBeVisible()
    await open.tap()
    await expect
      .poll(() => projectedPlacement(dialog))
      .toMatchObject({
        items: ['午後場報到須知', '查看午後場報到', 'Use the side entrance', '費用說明'],
        outlined: ['午後場報到須知', '查看午後場報到'],
      })
    const action = button(dialog, 'Create copy')
    await expect(action).toBeInViewport({ ratio: 0.99 })
    const bounds = (await action.boundingBox())!
    expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
    await capture(page, info, 'copy-layout-320')
    if (info.project.name === 'chromium') {
      await page.screenshot({
        path: info.outputPath('edited-copy-preview-320.png'),
        animations: 'disabled',
      })
    }
    await action.tap()
    await expect(dialog).toBeHidden()
    const copy = canvas(page).locator('#arrival > #workshop-guide-copy')
    await expect(copy).toHaveText('午後場報到須知')
    await expect(copy.locator('+ a')).toHaveAttribute('href', '#workshop-guide-copy')
    await expect(copy.locator('+ a')).toHaveText('查看午後場報到')
    await expect(canvas(page).locator('#registration > #workshop-guide')).toHaveText('報到須知')
    await expect(canvas(page).locator('#registration > a')).toHaveText('查看報到')
    await expect(canvas(page).locator('#registration > a')).toHaveAttribute(
      'href',
      '#workshop-guide',
    )
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
    )
    await expect(copy).toHaveCount(0)
    await expect(canvas(page).locator('#arrival > a')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
  })

  test('SDK repeats a sibling group with distinct anchors and commits the whole preview in one step', async ({
    page,
  }, info) => {
    const errors = await openMobileTransfer(page)
    await expect(canvas(page).locator('#workshop-guide')).toBeVisible()
    await page.evaluate(() => {
      const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
      editor.engine.update('station', { attributes: { id: 'workshop-guide-copy' } })
    })
    const before = await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON(),
    )
    await button(page, 'Search commands').tap()
    const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
    await palette.getByRole('combobox').fill('Copy to')
    await palette.getByRole('option', { name: 'Copy to', exact: true }).tap()
    const dialog = page.getByRole('dialog', { name: 'Copy to', exact: true })
    await button(dialog, 'Select siblings').tap()
    await dialog.getByRole('checkbox', { name: /查看報到/ }).check()
    await button(dialog, 'Select siblings').tap()
    await button(dialog, 'Edit copy text').tap()
    await dialog.getByRole('textbox', { name: '報到須知', exact: true }).fill('Afternoon check-in')
    await button(dialog, 'Edit copy text').tap()
    const copies = dialog.getByRole('spinbutton', { name: 'Number of copies' })
    await copies.fill('3')
    await expect(copies).toHaveAccessibleDescription(/2 per copy · 6 new components/)
    await dialog
      .getByRole('combobox', { name: 'Destination', exact: true })
      .selectOption('transfer-target')
    await dialog.getByRole('combobox', { name: 'Placement', exact: true }).selectOption('first')
    await expect(dialog.getByRole('region', { name: 'Placement preview' })).toContainText(
      'Insert copies (6)',
    )
    const action = button(dialog, 'Create 3 copies')
    if (info.project.name === 'chromium') {
      await copies.scrollIntoViewIfNeeded()
      await page.screenshot({
        path: info.outputPath('repeated-copy-settings.png'),
        animations: 'disabled',
      })
    }
    await button(dialog, 'Preview layout').tap()
    const result = ['workshop-guide-copy-2', 'workshop-guide-copy-3', 'workshop-guide-copy-4']
    await expect
      .poll(() =>
        preview(dialog).evaluate((frame: HTMLIFrameElement) =>
          Array.from(frame.contentDocument?.querySelectorAll('#arrival > h2') ?? [], (heading) => [
            heading.id,
            heading.textContent,
            heading.nextElementSibling?.matches('[data-preview-link]'),
          ]),
        ),
      )
      .toEqual(result.map((id) => [id, 'Afternoon check-in', true]))
    await expect(canvas(page).locator('#arrival > h2')).toHaveCount(0)
    await expect(action).toBeInViewport({ ratio: 0.99 })
    await action.tap()
    await expect(dialog).toBeHidden()
    await expect(canvas(page).locator('#arrival > h2')).toHaveText(
      result.map(() => 'Afternoon check-in'),
    )
    for (const id of result)
      await expect(canvas(page).locator(`#arrival > #${id} + a`)).toHaveAttribute('href', '#' + id)
    await expect(canvas(page).locator('#arrival > h3')).toHaveAttribute('id', 'workshop-guide-copy')
    await expect(canvas(page).locator('#registration > a')).toHaveAttribute(
      'href',
      '#workshop-guide',
    )
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
    )
    await expect(canvas(page).locator('#arrival > h2')).toHaveCount(0)
    expect(
      await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON()),
    ).toEqual(before)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
  })

  test('跨頁貼上前可一次替換同一錨點的連結', async ({ page }, info) => {
    const errors = await openMobileTransfer(page, true)
    const reviewStarted = await page.evaluate(async () => {
      const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
      const { engine } = editor
      const pageId = engine.getTree().id
      engine.update(pageId, {
        children: [
          {
            id: 'copied-card',
            type: 'section',
            name: 'Registration card',
            children: [
              {
                id: 'valid-label',
                type: 'text',
                tagName: 'h2',
                attributes: { id: 'information' },
                content: 'Event information',
              },
              {
                id: 'internal-link',
                type: 'text',
                tagName: 'a',
                attributes: { href: '#information' },
                content: 'Inside the card',
              },
              {
                id: 'registration-link',
                type: 'text',
                tagName: 'a',
                attributes: { href: '#previous-location' },
                content: 'Where to check in',
              },
              {
                id: 'footer-link',
                type: 'text',
                tagName: 'a',
                attributes: { href: '#previous-location' },
                content: 'Find the entrance',
              },
            ],
          },
          {
            id: 'previous',
            type: 'text',
            attributes: { id: 'previous-location' },
            content: 'Old venue',
          },
        ],
      })
      engine.select('copied-card')
      const copied = await editor.runCommand('copy-layer-to-clipboard')
      engine.update(pageId, {
        children: [
          {
            id: 'new-page-content',
            type: 'section',
            name: 'New venue',
            children: [
              {
                id: 'station',
                type: 'text',
                tagName: 'h2',
                attributes: { id: 'arrival-sign' },
                content: 'Arrival desk',
              },
              {
                id: 'existing-info',
                type: 'text',
                attributes: { id: 'information' },
                content: 'Visitor information',
              },
              {
                id: 'desktop-only',
                type: 'text',
                attributes: { id: 'parking' },
                hiddenOn: ['mobile'],
                content: 'Desktop directions',
              },
            ],
          },
        ],
      })
      engine.select('station')
      return [copied, await editor.runCommand('paste-layer-from-clipboard')]
    })
    expect(reviewStarted).toEqual([true, true])
    const dialog = page.getByRole('dialog', { name: 'Paste copied layers', exact: true })
    const review = dialog.locator('.sigil-layer-paste-links')
    const summary = review.locator('summary')
    const choice = review.getByRole('combobox', {
      name: 'Replace destination for #previous-location',
    })
    const open = button(dialog, 'Preview layout')
    await expect(summary).toHaveText('2 pasted links to review')
    await expect(summary).toBeFocused()
    await summary.tap()
    await expect(
      review.getByText(/Anchor missing on this page.*Where to check in.*Find the entrance/),
    ).toBeVisible()
    await expect(review.getByText('#information', { exact: true })).toHaveCount(0)
    await expect(choice.locator('option[value="desktop-only"]')).toHaveCount(0)
    await choice.selectOption('station')
    await expect(summary).toHaveText('2 pasted links will be retargeted')
    await choice.focus()
    await expect(choice).toBeInViewport({ ratio: 0.99 })
    await expect(button(dialog, 'Paste')).toBeInViewport({ ratio: 0.99 })
    await capture(page, info, 'cross-page-link-review-320')
    await open.tap()
    await expect(
      dialog.locator('.sigil-move-layout-preview').getByText('2 pasted links will be retargeted'),
    ).toBeVisible()
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('station', { attributes: { id: 'new-arrival-sign' } })
    })
    await expect(preview(dialog)).toHaveCount(0)
    await expect(choice).toHaveValue('')
    await expect(summary).toHaveText('2 pasted links to review')
    await choice.selectOption('station')
    await expect(choice.locator('option:checked')).toContainText('#new-arrival-sign')
    const document = () =>
      page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
    const before = await document()
    await open.tap()
    expect(await document()).toEqual(before)
    await button(dialog, 'Paste').tap()
    await expect(dialog).toBeHidden()
    const pageContent = canvas(page).locator('[data-sigil-id="new-page-content"]')
    await expect(pageContent.getByRole('link', { name: 'Where to check in' })).toHaveAttribute(
      'href',
      '#new-arrival-sign',
    )
    await expect(pageContent.getByRole('link', { name: 'Find the entrance' })).toHaveAttribute(
      'href',
      '#new-arrival-sign',
    )
    await expect(pageContent.getByRole('link', { name: 'Inside the card' })).toHaveAttribute(
      'href',
      '#information-copy',
    )
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
    )
    expect(await document()).toEqual(before)
    expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
  })

  test('跨頁貼上前可替換標籤與描述參照，並一起預覽、貼上和復原', async ({ page }, info) => {
    const errors = await openMobileTransfer(page, true)
    const started = await page.evaluate(async () => {
      const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
      const { engine } = editor
      const root = engine.getTree().id
      engine.update(root, {
        children: [
          {
            id: 'registration-card',
            type: 'section',
            name: 'Registration card',
            attributes: { id: 'copied-registration' },
            children: [
              {
                id: 'card-title',
                type: 'text',
                tagName: 'h2',
                content: 'Registration',
                attributes: { id: 'registration-title' },
              },
              {
                id: 'email-label',
                type: 'text',
                tagName: 'label',
                content: 'Ticket email',
                attributes: { for: 'old-email' },
              },
              {
                id: 'register',
                type: 'button',
                name: 'Register button',
                content: 'Register',
                attributes: {
                  'aria-labelledby': 'registration-title old-title',
                  'aria-describedby': 'old-note',
                },
              },
            ],
          },
          { id: 'old-field', type: 'input', tagName: 'input', attributes: { id: 'old-email' } },
          { id: 'old-heading', type: 'text', content: 'Online', attributes: { id: 'old-title' } },
          {
            id: 'old-tip',
            type: 'text',
            content: 'Bring a ticket',
            attributes: { id: 'old-note' },
          },
        ],
      })
      engine.select('registration-card')
      const copied = await editor.runCommand('copy-layer-to-clipboard')
      engine.update(root, {
        children: [
          {
            id: 'new-workshop',
            type: 'section',
            name: 'New workshop',
            children: [
              {
                id: 'workshop-email',
                type: 'input',
                tagName: 'input',
                attributes: { id: 'ticket-email' },
              },
              {
                id: 'workshop-title',
                type: 'text',
                content: 'at the desk',
                attributes: { id: 'arrival-title' },
              },
              {
                id: 'workshop-note',
                type: 'text',
                content: 'Bring your pass',
                attributes: { id: 'arrival-note', hidden: '' },
              },
              {
                id: 'owned-title',
                type: 'text',
                content: 'Earlier registration',
                attributes: { id: 'registration-title' },
              },
              { id: 'unrelated', type: 'text', tagName: 'label', attributes: { for: 'other' } },
            ],
          },
        ],
      })
      engine.select('new-workshop')
      return [copied, await editor.runCommand('paste-layer-from-clipboard')]
    })
    expect(started).toEqual([true, true])

    const paste = page.getByRole('dialog', { name: 'Paste copied layers', exact: true })
    const entry = button(paste, 'Review labels and descriptions')
    const review = page.getByRole('dialog', { name: 'Review pasted labels and descriptions' })
    const target = review.getByRole('combobox', { name: 'Replacement target' })
    const search = review.getByRole('searchbox', { name: 'Search replacement targets' })
    const snapshot = () =>
      page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
    async function stage(name: RegExp, destination: string) {
      await review.getByRole('button', { name }).tap()
      await expect(search).toBeFocused()
      await search.fill(destination)
      await target.selectOption(destination)
      if (info.project.name === 'chromium' && destination === 'ticket-email')
        await page.screenshot({ path: info.outputPath('paste-label-repair-320.png') })
      await button(review, 'Stage replacement').tap()
    }

    await expect(entry).toHaveAccessibleDescription('3 pasted references to review')
    await entry.tap()
    await stage(/Ticket email.*old-email/, 'ticket-email')
    await button(review, 'Close').tap()
    await expect(entry).toBeFocused()
    await expect(entry).toHaveAccessibleDescription(/1 pasted reference will be replaced/)
    await paste
      .getByRole('combobox', { name: 'Destination', exact: true })
      .selectOption('new-workshop')
    await paste.getByRole('combobox', { name: 'Position', exact: true }).selectOption('end')
    await expect(entry).toHaveAccessibleDescription(/1 pasted reference will be replaced/)
    await button(paste, 'Reset reference replacements').tap()
    await expect(entry).toHaveAccessibleDescription('3 pasted references to review')

    await entry.tap()
    await stage(/Ticket email.*old-email/, 'ticket-email')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('workshop-email', { attributes: { id: 'workshop-email' } })
    })
    await expect(review).toBeHidden()
    await expect(paste.getByRole('status')).toHaveText(
      'The destination changed. Review the staged reference replacements again.',
    )
    await expect(entry).toHaveAccessibleDescription('3 pasted references to review')

    const before = await snapshot()
    await entry.tap()
    await stage(/Ticket email.*old-email/, 'workshop-email')
    await stage(/Register button.*old-title/, 'arrival-title')
    await stage(/Register button.*old-note/, 'arrival-note')
    await button(review, 'Close').tap()
    await expect(entry).toHaveAccessibleDescription('3 pasted references will be replaced')
    await expect(button(paste, 'Reset reference replacements')).toBeVisible()
    await button(paste, 'Preview layout').tap()
    await expect(
      paste.locator('.sigil-move-layout-preview').getByText('3 pasted references will be replaced'),
    ).toBeVisible()
    await expect
      .poll(() =>
        preview(paste).evaluate(
          (frame: HTMLIFrameElement) =>
            frame.contentDocument?.getElementById('copied-registration')?.textContent,
        ),
      )
      .toContain('Ticket email')
    expect(await snapshot()).toEqual(before)

    await button(paste, 'Paste').tap()
    await expect(paste).toBeHidden()
    await button(page, 'Preview').tap()
    const card = canvas(page).locator('#copied-registration')
    await expect(card.locator('button')).toHaveAttribute(
      'aria-labelledby',
      'registration-title-copy arrival-title',
    )
    await card.getByText('Ticket email', { exact: true }).tap()
    await expect(canvas(page).locator('#workshop-email')).toBeFocused()
    await expect(
      card.getByRole('button', { name: 'Registration at the desk' }),
    ).toHaveAccessibleDescription('Bring your pass')
    await button(page, 'Back to editing').tap()
    expect(
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      ),
    ).toBe(true)
    expect(await snapshot()).toEqual(before)
    expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
  })

  test('貼上暫存圖層前可比對版面，目的地更新時重新核對，整批貼上可復原', async ({ page }, info) => {
    const errors = await openMobileTransfer(page, true)
    expect(
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand(
          'select-section-content',
        ),
      ),
    ).toBe(true)
    const selection = page.getByRole('group', { name: 'Canvas selection', exact: true })
    const actions = button(selection, 'Layer actions')
    await actions.tap()
    await page.getByRole('menuitem', { name: 'Copy layers', exact: true }).tap()
    await expect(selection.getByRole('status')).toContainText('Layers copied.')
    await actions.tap()
    await page.getByRole('menuitem', { name: 'Paste copied layers', exact: true }).tap()
    const dialog = page.getByRole('dialog', { name: 'Paste copied layers', exact: true })
    const target = dialog.getByRole('combobox', { name: 'Destination', exact: true })
    const position = dialog.getByRole('combobox', { name: 'Position', exact: true })
    const anchor = dialog.getByRole('combobox', { name: 'Insertion anchor', exact: true })
    await target.selectOption('transfer-target')
    await position.selectOption('before')
    await anchor.selectOption('fees')
    const snapshot = () =>
      page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
    const before = await snapshot()
    const open = button(dialog, 'Preview layout')
    await open.tap()
    await expect
      .poll(() => projectedPlacement(dialog))
      .toMatchObject({
        items: ['會場入口', '報到須知', '查看報到', '費用說明'],
        outlined: ['報到須知', '查看報到'],
        copyColor: 'rgb(244, 223, 183)',
        scripts: 0,
      })
    await expect(preview(dialog)).toHaveAttribute('sandbox', 'allow-same-origin')
    await button(dialog, 'Before placement').tap()
    await expect
      .poll(() => projectedPlacement(dialog))
      .toMatchObject({ items: ['會場入口', '費用說明'], outlined: [] })
    expect(await snapshot()).toEqual(before)
    await page.keyboard.press('Escape')
    await expect(open).toBeFocused()
    await expect(position).toHaveValue('before')
    await expect(anchor).toHaveValue('fees')
    await open.tap()
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('station', {
        content: 'Use the side entrance',
      }),
    )
    await expect(preview(dialog)).toHaveCount(0)
    await expect(
      dialog.getByText('The page changed. Review the placement and preview again.'),
    ).toBeVisible()
    await expect(open).toBeFocused()
    const current = await snapshot()
    await open.tap()
    await expect
      .poll(() => projectedPlacement(dialog))
      .toMatchObject({ items: ['Use the side entrance', '報到須知', '查看報到', '費用說明'] })
    expect(await snapshot()).toEqual(current)
    const paste = button(dialog, 'Paste')
    await expect(paste).toBeInViewport({ ratio: 1 })
    await expect(paste).toHaveCSS('background-color', 'rgb(165, 180, 252)')
    await expect(paste).toHaveCSS('color', 'rgb(17, 24, 39)')
    await capture(page, info, 'paste-layout-320')
    await paste.tap()
    await expect(dialog).toBeHidden()
    const copy = canvas(page).locator('#arrival > #workshop-guide-copy')
    await expect(copy).toHaveText('報到須知')
    await expect(copy.locator('+ a')).toHaveAttribute('href', '#workshop-guide-copy')
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
    )
    expect(await snapshot()).toEqual(current)
    expect(errors.filter((error) => error !== sandboxDenial)).toEqual([])
  })
})
