import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

function reviewDocument(src: string): SigilDoc {
  return {
    version: 1,
    root: {
      id: 'workshop',
      type: 'section',
      tagName: 'main',
      children: [
        { id: 'title', type: 'text', tagName: 'h1', content: 'Weekend workshop' },
        {
          id: 'check-in',
          type: 'text',
          tagName: 'h3',
          content: 'Check-in instructions',
          attributes: { id: 'check-in' },
          style: { display: 'none' },
          responsiveStyles: { mobile: { display: 'block' } },
        },
        { id: 'poster', type: 'image', attributes: { src, id: 'poster' } },
        {
          id: 'schedule-link',
          type: 'text',
          tagName: 'a',
          attributes: { href: '#retired-schedule' },
          content: 'View schedule',
        },
        {
          id: 'schedule',
          type: 'section',
          name: 'Schedule',
          attributes: { id: 'schedule' },
          children: [{ id: 'schedule-heading', type: 'text', tagName: 'h2', content: 'Schedule' }],
        },
      ],
    },
  }
}

const button = (scope: Locator, name: string) => scope.getByRole('button', { name, exact: true })

const chapterDocument: SigilDoc = {
  version: 1,
  meta: { title: 'Workshop outline' },
  root: {
    id: 'program',
    type: 'section',
    children: [
      { id: 'title', type: 'text', tagName: 'h1', content: 'Workshop outline' },
      { id: 'bridge', type: 'text', tagName: 'h2', content: 'Welcome', hiddenOn: ['mobile'] },
      { id: 'session', type: 'text', tagName: 'h2', content: 'Printmaking session' },
      { id: 'intro', type: 'text', tagName: 'p', content: 'Bring your own apron.' },
      {
        id: 'registration',
        type: 'text',
        tagName: 'h3',
        attributes: { id: 'register' },
        children: [{ id: 'emphasis', type: 'text', tagName: 'em', content: 'Registration' }],
      },
      {
        id: 'notes',
        type: 'section',
        tagName: 'details',
        children: [
          { id: 'summary', type: 'text', tagName: 'summary', content: 'About the materials' },
        ],
      },
      { id: 'next', type: 'text', tagName: 'h2', content: 'Afternoon session' },
    ],
  },
}

test('整節調整標題層級前預覽裝置跳級，套用後可一次復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.addInitScript((doc) => {
    const key = 'sigil-demo-activity-v1'
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(doc))
  }, chapterDocument)
  await page.goto('/activity/')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const node = (id: string) => frame.locator(`[data-sigil-id="${id}"]`)
  const note = node('intro')
  await note.scrollIntoViewIfNeeded()
  const box = (await note.boundingBox())!
  await node('notes').evaluate((el) => {
    ;(el as HTMLDetailsElement).open = true
  })
  await page.mouse.click(box.x + 12, box.y + box.height / 2, { button: 'right' })
  await expect(note).toHaveAttribute('data-sigil-selected', '1')
  await page.getByRole('menuitem', { name: '調整章節層級', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '調整章節層級', exact: true })
  const level = dialog.getByRole('combobox', { name: '章節的新層級' })
  await expect(level).toBeFocused()
  await expect(level.locator('option[value="6"]')).toHaveJSProperty('disabled', true)
  await level.selectOption('3')
  await expect(dialog.locator('[data-section-level-row]')).toHaveText([
    'Printmaking sessionH2 → H3',
    'RegistrationH3 → H4',
  ])
  await expect(dialog.locator('[data-heading-review-impact]')).toContainText(
    'Printmaking session · 手機',
  )
  await expect(frame.locator('h2[data-sigil-id="session"]')).toHaveCount(1)
  if (info.project.name === 'chromium')
    await info.attach('section-levels-studio', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
  await button(dialog, '套用章節層級').press('Enter')
  await expect(dialog).toBeHidden()
  await expect(frame.locator('h3[data-sigil-id="session"]')).toHaveCount(1)
  await expect(frame.locator('h4#register > em')).toHaveText('Registration')
  await expect(node('notes')).toHaveAttribute('open', '')
  await expect(note).toHaveAttribute('data-sigil-selected', '1')
  await expect(frame.locator('h2[data-sigil-id="next"]')).toHaveCount(1)
  const undo = page.getByRole('button', { name: '復原', exact: true })
  await undo.press('Enter')
  await expect(frame.locator('h2[data-sigil-id="session"]')).toHaveCount(1)
  await expect(frame.locator('h3#register > em')).toHaveText('Registration')
  await expect(node('notes')).toHaveAttribute('open', '')
  await expect(undo).toBeDisabled()
  await page.getByRole('button', { name: '重做', exact: true }).press('Enter')
  await page.getByRole('button', { name: '存檔', exact: true }).press('Enter')
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await page.reload()
  await expect(frame.locator('h3[data-sigil-id="session"]')).toHaveCount(1)
  await expect(frame.locator('h4#register > em')).toHaveText('Registration')
  expect(errors).toEqual([])
})

test('Studio 從匯出檢查頁面，修正替代文字和失效連結後保留最新匯出內容', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const canvas = page.frameLocator('iframe[title="編輯畫布"]')
  const src = (await canvas.locator('[data-sigil-id="activity-image"]').getAttribute('src'))!
  await page.evaluate(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    reviewDocument(src),
  )
  await page.reload()

  await page.getByRole('button', { name: '匯出', exact: true }).press('Enter')
  const exportDialog = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
  const trigger = button(exportDialog, '檢查頁面')
  await trigger.press('Enter')
  const review = page.getByRole('dialog', { name: '檢查頁面', exact: true })
  const images = button(review, '圖片替代文字')
  const headings = button(review, '標題層級')
  const links = button(review, '頁內連結')
  await expect(images).toHaveAccessibleDescription('1 張圖片待補描述')
  await expect(headings).toHaveAccessibleDescription(/桌面 0 · 平板 0 · 手機 1/)
  await expect(links).toHaveAccessibleDescription('1 處可修復的失效連結')
  await expect(review.getByRole('heading', { name: '檢查頁面' })).toBeFocused()
  if (info.project.name === 'chromium') {
    await info.attach('studio-page-review', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  }

  await page.keyboard.press('Tab')
  await expect(button(review, '關閉')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(images).toBeFocused()
  await page.keyboard.press('Enter')
  const imageDialog = page.getByRole('dialog', { name: '圖片替代文字', exact: true })
  await expect(imageDialog.getByRole('combobox', { name: '圖片狀態' })).toHaveValue('missing')
  await imageDialog.getByRole('textbox', { name: '替代文字', exact: true }).fill('工作坊海報')
  await button(imageDialog, '套用描述').press('Enter')
  await button(imageDialog, '完成').press('Enter')
  await expect(images).toBeFocused()
  await expect(images).toHaveAccessibleDescription('0 張圖片待補描述')

  await links.press('Enter')
  const repair = page.getByRole('dialog', { name: '修復頁內連結', exact: true })
  await repair.locator('[data-repair-fragment=retired-schedule]').press('Enter')
  await repair.locator('[data-repair-target=schedule]').press('Enter')
  await button(repair, '套用修復').press('Enter')
  await button(repair, '關閉').press('Enter')
  await expect(links).toBeFocused()
  await expect(links).toHaveAccessibleDescription('0 處可修復的失效連結')

  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  const html = await exportDialog.locator('textarea').inputValue()
  expect(html).toContain('alt="工作坊海報"')
  expect(html).toContain('href="#schedule"')
  expect(html).not.toContain('href="#retired-schedule"')
  expect(errors).toEqual([])
})

test.describe('320px 英文 SDK', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })

  test('觸控預覽整節層級，鎖定與宿主更新都能阻止套用舊範圍', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections=1')
    await page.evaluate((children) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, { children })
      engine.update('registration', { locked: true, hiddenOn: ['desktop'] })
      engine.select('session')
    }, chapterDocument.root.children)
    const frame = page.frameLocator('.sigil-canvas-iframe')
    const dialog = page.getByRole('dialog', { name: 'Change section heading levels', exact: true })
    expect(
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('adjust-section-levels'),
      ),
    ).toBe(false)
    await expect(dialog).toBeHidden()
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('registration', {
        locked: false,
      }),
    )
    const apply = button(dialog, 'Apply section levels')
    async function openPreview() {
      await page.getByRole('button', { name: 'Search commands', exact: true }).tap()
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      await palette.getByRole('combobox').fill('Change section heading levels')
      await palette
        .getByRole('option', { name: 'Change section heading levels', exact: true })
        .tap()
      await dialog.getByRole('combobox', { name: 'New section level' }).selectOption('3')
      await expect(apply).toBeEnabled()
      const box = (await apply.boundingBox())!
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
      expect(box.y + box.height).toBeLessThanOrEqual(568)
    }
    await openPreview()
    if (info.project.name === 'chromium')
      await info.attach('section-levels-sdk', {
        body: await page.screenshot(),
        contentType: 'image/png',
      })
    await page.evaluate(() =>
      (window as unknown as { __sigil: SigilEditor }).__sigil.engine.update('intro', {
        content: 'No apron required.',
      }),
    )
    await expect(dialog.getByRole('alert')).toHaveText(
      'The section or selection changed. Close and reopen to review it.',
    )
    await expect(apply).toBeDisabled()
    await button(dialog, 'Cancel').tap()
    await expect(frame.locator('h2[data-sigil-id="session"]')).toHaveCount(1)
    await openPreview()
    await apply.tap()
    await expect(dialog).toBeHidden()
    await expect(frame.locator('h3[data-sigil-id="session"]')).toHaveCount(1)
    await expect(frame.locator('h4#register')).toHaveCount(1)
    await expect(frame.locator('[data-sigil-id="intro"]')).toHaveText('No apron required.')
    expect(errors).toEqual([])
  })

  test('以觸控修正手機標題層級，返回總覽並接收宿主更新', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const initial = reviewDocument('https://placehold.co/200x120.svg')
    await page.evaluate((root) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, { children: root.children })
      engine.select('title')
    }, initial.root)
    const commands = page.getByRole('button', { name: 'Search commands', exact: true })
    await commands.tap()
    await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
    await page.getByRole('option', { name: 'Review page', exact: true }).tap()
    const review = page.getByRole('dialog', { name: 'Review page', exact: true })
    const headings = button(review, 'Heading levels')
    await expect(headings).toHaveAccessibleDescription(/Desktop 0 · Tablet 0 · Mobile 1/)
    const bounds = await review.getByRole('button').evaluateAll((buttons) =>
      buttons.map((item) => {
        const { width, height, left, right, top, bottom } = item.getBoundingClientRect()
        return { width, height, left, right, top, bottom }
      }),
    )
    expect(bounds).toHaveLength(4)
    for (const { width, height, left, top, right, bottom } of bounds) {
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44)
      expect(left).toBeGreaterThanOrEqual(0)
      expect(top).toBeGreaterThanOrEqual(0)
      expect(right).toBeLessThanOrEqual(320)
      expect(bottom).toBeLessThanOrEqual(568)
    }
    if (info.project.name === 'chromium') {
      await info.attach('sdk-page-review-320', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    }
    await headings.tap()
    const headingReview = page.getByRole('dialog', { name: 'Review heading levels' })
    await expect(headingReview.getByRole('combobox', { name: 'Review device' })).toHaveValue(
      'mobile',
    )
    await headingReview.locator('[data-heading-review-id=check-in]').tap()
    await button(headingReview, 'Apply level').tap()
    await button(headingReview, 'Close').tap()
    await expect(headings).toBeFocused()
    await expect(headings).toHaveAccessibleDescription(/Desktop 0 · Tablet 0 · Mobile 0/)

    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('poster', {
        attributes: { src: 'https://placehold.co/200x120.svg', alt: 'Poster' },
      })
    })
    await expect(button(review, 'Image alternative text')).toHaveAccessibleDescription(
      'Images that need a description: 0',
    )
    await button(review, 'Close').tap()
    await expect(commands).toBeFocused()
    const edited = await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      return {
        selected: engine.getSelection(),
        heading: engine.getTree().children?.find((node) => node.id === 'check-in')?.tagName,
      }
    })
    expect(edited).toEqual({ selected: 'title', heading: 'h2' })

    await commands.tap()
    await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
    await page.getByRole('option', { name: 'Review page', exact: true }).tap()
    await button(review, 'Image alternative text').tap()
    const imageReview = page.getByRole('dialog', { name: 'Image alternative text' })
    await expect(imageReview.getByRole('combobox', { name: 'Image status' })).toHaveValue('all')
    await button(imageReview, 'Show on canvas').tap()
    await expect(review).toBeHidden()
    await expect(imageReview).toBeHidden()
    await expect(
      page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id=poster]'),
    ).toHaveAttribute('data-sigil-selected', '1')
    expect(errors).toEqual([])
  })
})
