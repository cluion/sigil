import { expect, test, type Locator, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

// DOM snapshots try to inject scripts into the scriptless contrast measurement frame.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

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

const button = (scope: Locator | Page, name: string) =>
  scope.getByRole('button', { name, exact: true })

for (const studio of [true, false]) {
  test.describe(studio ? 'Studio 問題明細' : '320 px SDK 問題明細', () => {
    test.use({
      viewport: { width: studio ? 1360 : 320, height: studio ? 860 : 650 },
      hasTouch: !studio,
    })

    test('按區段核對同名容器，定位後保留範圍，對照檔只含所選區段', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const t = (zh: string, en: string) => (studio ? zh : en)
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const src = 'https://placehold.co/200x120.svg'
      const image = (id: string, name: string): ComponentNode => ({
        id,
        name,
        type: 'image',
        attributes: { src },
      })
      const children: ComponentNode[] = [
        {
          id: 'morning',
          name: 'Workshop',
          type: 'section',
          children: [
            image('morning-poster', 'Morning poster'),
            {
              id: 'checklist',
              name: 'Checklist',
              type: 'section',
              children: [
                { ...image('checklist-poster', 'Checklist poster'), hiddenOn: ['desktop'] },
              ],
            },
          ],
        },
        {
          id: 'evening',
          name: 'Workshop',
          type: 'section',
          children: [image('evening-poster', 'Evening poster')],
        },
        image('loose-poster', 'Page poster'),
      ]
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&theme=dark')
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      await expect(canvas.locator('[data-sigil-id]').first()).toBeVisible()
      await page.evaluate((children) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children })
      }, children)
      await expect(canvas.locator('[data-sigil-id="morning-poster"]')).toBeVisible()

      const reviewName = t('檢查頁面', 'Review page')
      await use(button(page, t('搜尋指令', 'Search commands')))
      const palette = page.getByRole('dialog', { name: t('指令面板', 'Command palette') })
      await palette.getByRole('combobox').fill(reviewName)
      await use(palette.getByRole('option', { name: reviewName, exact: true }))
      const review = page.getByRole('dialog', { name: reviewName, exact: true })
      const device = review.getByRole('combobox', { name: t('檢查裝置', 'Review device') })
      await device.selectOption('mobile')
      await use(button(review, t('問題明細', 'Findings')))
      const details = review.locator('.sigil-quality-findings')
      const section = details.getByRole('combobox', { name: t('檢查區段', 'Page section') })
      const search = details.getByRole('searchbox', { name: t('搜尋問題', 'Search findings') })
      const result = (name: string) =>
        details.getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) })
      await expect(section.getByRole('option', { name: 'Workshop · morning · 2' })).toHaveCount(1)
      await expect(section.getByRole('option', { name: 'Workshop · evening · 1' })).toHaveCount(1)
      await expect(section.getByRole('option', { name: 'Workshop › Checklist · 1' })).toHaveCount(1)
      await expect(details.getByRole('listitem')).toHaveCount(4)
      await section.selectOption('checklist')
      await expect(details.getByRole('listitem')).toHaveCount(1)
      await expect(result('Checklist poster')).toBeVisible()
      await section.selectOption('morning')
      await expect(details.getByRole('listitem')).toHaveCount(2)
      await device.selectOption('desktop')
      await expect(section).toHaveValue('morning')
      await expect(details.getByRole('listitem')).toHaveCount(1)
      await device.selectOption('mobile')
      await search.fill('poster')
      await expect(result('Evening poster')).toHaveCount(0)
      await use(button(details, t('追蹤修正', 'Track fixes')))
      if (info.project.name === 'chromium') {
        expect(await review.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        await page.screenshot({
          path: info.outputPath('page-quality-section.png'),
          animations: 'disabled',
        })
      }

      await use(
        button(
          result('Morning poster'),
          t('預覽位置 · Morning poster', 'Preview location · Morning poster'),
        ),
      )
      const preview = page.getByRole('dialog', {
        name: t('預覽問題位置', 'Preview finding location'),
      })
      const next = button(preview, t('下一筆問題', 'Next finding'))
      await use(next)
      await expect(
        preview.locator('iframe').contentFrame().locator('[data-sigil-layout-issue-target]'),
      ).toHaveAttribute('data-sigil-id', 'checklist-poster')
      await expect(next).toBeDisabled()
      await use(button(preview, t('在畫布定位', 'Locate on canvas')))
      await expect(review).toBeHidden()
      await expect(canvas.locator('[data-sigil-id="checklist-poster"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await page.evaluate((src) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('checklist-poster', { attributes: { src, alt: 'Signed checklist' } })
        engine.update('evening-poster', { attributes: { src, alt: 'Evening programme' } })
      }, src)
      await use(button(page, t('返回問題明細', 'Return to findings')))
      await expect(section).toHaveValue('morning')
      await expect(search).toHaveValue('poster')
      await expect(result('Morning poster')).toBeVisible()
      await expect(details.getByRole('listitem')).toHaveCount(1)
      const changes = details.getByRole('combobox', { name: t('修正變化', 'Finding changes') })
      await changes.selectOption('resolved')
      await expect(details.getByRole('listitem')).toHaveCount(1)
      await expect(result('Checklist poster')).toBeVisible()
      const pending = page.waitForEvent('download')
      await use(button(details, t('下載對照 TSV', 'Download comparison TSV')))
      const file = await pending
      const path = info.outputPath('section-comparison.tsv')
      await file.saveAs(path)
      const [, ...rows] = (await readFile(path, 'utf8')).trim().split('\r\n')
      expect(rows.map((row) => row.split('\t').at(-1))).toEqual([
        'checklist-poster',
        'morning-poster',
      ])

      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.remove('morning'),
      )
      await expect(result('Morning poster')).toBeVisible()
      await expect(details.getByRole('listitem')).toHaveCount(2)
      await changes.selectOption('current')
      await expect(section).toHaveValue('morning')
      await expect(details.getByRole('listitem')).toHaveCount(0)
      await section.selectOption('')
      await expect(result('Page poster')).toBeVisible()
      expect(errors).toEqual([])
    })

    test('搜尋問題後在畫布修正，返回原查詢並重測', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const t = (zh: string, en: string) => (studio ? zh : en)
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      const src = 'https://placehold.co/200x120.svg'
      const doc = reviewDocument(src)
      doc.root.name = 'Workshop'
      doc.root.children!.find(({ id }) => id === 'poster')!.name = 'Workshop poster'
      doc.root.children!.push({
        id: 'archive-flyer',
        name: 'Archive flyer',
        type: 'image',
        attributes: { src },
        hiddenOn: ['mobile', 'tablet'],
      })
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&theme=dark')
      await page.evaluate((root) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { name: root.name, children: root.children })
      }, doc.root)
      const canvas = page.locator(
        studio ? '.sigil-canvas-wrap' : '.sigil-canvas-device-bar button[aria-pressed="true"]',
      )
      const poster = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="poster"]')
      await expect(poster).toBeVisible()
      const originalDevice = await canvas.getAttribute('data-device')
      const device = originalDevice === 'mobile' ? 'tablet' : 'mobile'
      const openCommands = t('搜尋指令', 'Search commands')
      const reviewName = t('檢查頁面', 'Review page')
      await use(button(page, openCommands))
      const palette = page.getByRole('dialog', { name: t('指令面板', 'Command palette') })
      await palette.getByRole('combobox').fill(reviewName)
      await use(palette.getByRole('option', { name: reviewName, exact: true }))
      const review = page.getByRole('dialog', { name: reviewName, exact: true })
      const scope = review.getByRole('combobox', { name: t('檢查裝置', 'Review device') })
      await scope.selectOption(device)
      await use(button(review, t('問題明細', 'Findings')))
      const search = review.getByRole('searchbox', { name: t('搜尋問題', 'Search findings') })
      const expectedEmpty = t('找不到符合的問題。', 'No matching findings.')
      await expect(search).toBeFocused()
      await search.fill('archive-flyer')
      await expect(review.getByRole('status')).toHaveText(expectedEmpty)
      await search.fill('workshop POSTER')
      await use(button(review, t('追蹤修正', 'Track fixes')))
      const changes = review.getByRole('combobox', { name: t('修正變化', 'Finding changes') })
      await expect(changes).toHaveValue('current')
      const finding = review.getByRole('button', { name: /^Workshop poster · / })
      await expect(finding).toBeVisible()
      await expect(finding).toContainText(t('缺少替代文字', 'Missing alternative text'))
      if (!studio && info.project.name === 'chromium') {
        expect(await review.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        await page.screenshot({
          path: info.outputPath('page-quality-findings-detail-320.png'),
          animations: 'disabled',
        })
      }
      if (studio) {
        await search.press('ArrowDown')
        await expect(finding).toBeFocused()
      }
      await use(finding)
      await expect(review).toBeHidden()
      await expect(canvas).toHaveAttribute('data-device', device)
      await expect(poster).toHaveAttribute('data-sigil-selected', '1')
      const returnToFindings = button(page, t('返回問題明細', 'Return to findings'))
      await use(returnToFindings)
      await expect(finding).toBeFocused()
      await expect(search).toHaveValue('workshop POSTER')
      await use(finding)
      await expect(review).toBeHidden()

      const toolbar = page.getByRole('toolbar', { name: t('元件操作', 'Component actions') })
      const editName = t('編輯圖片描述', 'Edit image description')
      const edit = button(toolbar, editName)
      if (!(await edit.isVisible()))
        await use(button(toolbar, t('更多元件操作', 'More component actions')))
      await use(edit)
      const description = page.getByRole('dialog', { name: editName, exact: true })
      const alt = 'Printmaking tools beside a blue poster'
      await description.getByRole('textbox', { name: t('替代文字', 'Alternative text') }).fill(alt)
      await use(button(description, t('套用描述', 'Apply description')))
      await expect(poster).toHaveAttribute('alt', alt)
      await use(button(description, t('完成', 'Done')))
      await use(returnToFindings)
      await expect(canvas).toHaveAttribute('data-device', originalDevice!)
      await expect(scope).toHaveValue(device)
      await expect(search).toHaveValue('workshop POSTER')
      await expect(search).toBeFocused()
      await expect(review.getByRole('status')).toHaveText(expectedEmpty)
      await changes.selectOption('resolved')
      await expect(changes.locator('option:checked')).toHaveText(t('已排除 · 1', 'Resolved · 1'))
      const resolved = review.getByRole('listitem').filter({ hasText: 'Workshop poster' })
      await expect(resolved).toBeVisible()
      await expect(resolved.getByRole('button')).toHaveCount(0)
      if (!studio && info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('page-quality-repair-tracking-320.png'),
          animations: 'disabled',
        })
      }
      await page.evaluate((src) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.insert(engine.getTree().id, {
          id: 'new-handout',
          type: 'image',
          name: 'New handout',
          attributes: { src },
          hiddenOn: ['desktop'],
        })
      }, src)
      await search.fill('new-handout')
      await changes.selectOption('added')
      const newFinding = review.getByRole('button', { name: /^New handout · / })
      await expect(newFinding).toBeVisible()
      await scope.selectOption('desktop')
      await expect(newFinding).toHaveCount(0)
      await scope.selectOption(device)
      await expect(newFinding).toBeVisible()
      await use(button(review, t('結束追蹤', 'Stop tracking')))
      await expect(changes).toBeHidden()
      await expect(newFinding).toBeVisible()
      await use(button(review, t('返回總覽', 'Back to overview')))
      await expect(
        button(review, t('圖片替代文字', 'Image alternative text')),
      ).toHaveAccessibleDescription(t('1 張圖片待補描述', 'Images that need a description: 1'))
      expect(errors).toEqual([])
    })

    test('跨裝置修正重複 HTML ID 並保留原參照', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const t = (zh: string, en: string) => (studio ? zh : en)
      const use = (control: Locator) => (studio ? control.press('Enter') : control.tap())
      await page.goto(studio ? '/' : '/fixtures/viewport-sdk.html?sections&theme=dark')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          name: 'Workshop',
          children: [
            {
              id: 'desktop-location',
              name: 'Desktop check-in',
              type: 'section',
              attributes: { id: 'workshop-spot' },
              hiddenOn: ['mobile'],
            },
            {
              id: 'mobile-location',
              name: 'Mobile check-in',
              type: 'section',
              attributes: { id: 'workshop-spot' },
              hiddenOn: ['desktop', 'tablet'],
            },
            {
              id: 'check-in-link',
              type: 'text',
              tagName: 'a',
              content: 'View check-in',
              attributes: { href: '#workshop-spot' },
            },
            {
              id: 'missing-alt',
              type: 'image',
              attributes: { src: 'https://placehold.co/200x120.svg' },
            },
          ],
        })
      })
      const canvas = page.locator(
        studio ? '.sigil-canvas-wrap' : '.sigil-canvas-device-bar button[aria-pressed="true"]',
      )
      const originalDevice = await canvas.getAttribute('data-device')
      const reviewName = t('檢查頁面', 'Review page')
      await use(button(page, t('搜尋指令', 'Search commands')))
      const palette = page.getByRole('dialog', { name: t('指令面板', 'Command palette') })
      await palette.getByRole('combobox').fill(reviewName)
      await use(palette.getByRole('option', { name: reviewName, exact: true }))
      const review = page.getByRole('dialog', { name: reviewName, exact: true })
      const scope = review.getByRole('combobox', { name: t('檢查裝置', 'Review device') })
      const duplicateIds = button(review, t('重複 HTML ID', 'Duplicate HTML IDs'))
      await scope.selectOption('desktop')
      await expect(duplicateIds).toHaveAccessibleDescription(
        t('2 個元件使用重複的 ID', 'Elements with duplicate IDs: 2'),
      )
      await use(duplicateIds)
      const check = review.getByRole('combobox', { name: t('檢查類型', 'Check type') })
      const search = review.getByRole('searchbox', { name: t('搜尋問題', 'Search findings') })
      await expect(check).toHaveValue('duplicateIds')
      await expect(review.getByRole('listitem')).toHaveCount(2)
      const mobileFinding = review.getByRole('button', { name: /^Mobile check-in · / })
      await expect(mobileFinding).toContainText(t('顯示於手機', 'Visible on Mobile'))
      if (!studio) {
        const body = review.locator('.sigil-quality-body')
        expect(await body.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        const [dialogBounds, filterBounds] = await Promise.all([
          review.boundingBox(),
          check.boundingBox(),
        ])
        expect(
          dialogBounds!.x + dialogBounds!.width - (filterBounds!.x + filterBounds!.width),
        ).toBeGreaterThanOrEqual(8)
      }
      if (!studio && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('duplicate-html-ids-320.png') })
      }
      const pendingDownload = page.waitForEvent('download')
      await use(button(review, t('下載明細 TSV', 'Download details TSV')))
      const file = info.outputPath('duplicate-html-ids.tsv')
      await (await pendingDownload).saveAs(file)
      const rows = (await readFile(file, 'utf8')).split('\r\n').slice(1)
      expect(rows.map((row) => row.split('\t').at(-1))).toEqual([
        'desktop-location',
        'mobile-location',
      ])

      await search.fill('workshop-spot')
      await use(mobileFinding)
      await expect(review).toBeHidden()
      await expect(canvas).toHaveAttribute('data-device', 'mobile')
      const anchor = page.getByRole('textbox', { name: t('錨點名稱', 'Anchor name'), exact: true })
      await expect(anchor).toBeFocused()
      await expect(anchor).toHaveValue('workshop-spot')
      await anchor.fill('workshop-mobile')
      await use(button(page, t('套用錨點', 'Apply anchor')))
      const frame = page.frameLocator('.sigil-canvas-iframe')
      await expect(frame.locator('[data-sigil-id="mobile-location"]')).toHaveAttribute(
        'id',
        'workshop-mobile',
      )
      await expect(frame.locator('[data-sigil-id="desktop-location"]')).toHaveAttribute(
        'id',
        'workshop-spot',
      )
      await expect(frame.locator('[data-sigil-id="check-in-link"]')).toHaveAttribute(
        'href',
        '#workshop-spot',
      )

      await use(button(page, t('返回問題明細', 'Return to findings')))
      await expect(canvas).toHaveAttribute('data-device', originalDevice!)
      await expect(scope).toHaveValue('desktop')
      await expect(check).toHaveValue('duplicateIds')
      await expect(search).toHaveValue('workshop-spot')
      await expect(review.getByRole('status')).toHaveText(
        t('找不到符合的問題。', 'No matching findings.'),
      )
      expect(errors).toEqual([])
    })
  })
}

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

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 跨裝置標題檢查' : '桌面跨裝置標題檢查', () => {
    test.use({
      viewport: touch ? { width: 320, height: 568 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })
    test('總覽可隱藏零筆結果，返回畫布前後保留篩選', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const doc = reviewDocument('https://placehold.co/200x120.svg')
      doc.root.children!.find((node) => node.id === 'poster')!.attributes!.alt = 'Workshop poster'
      doc.root.children!.find((node) => node.id === 'schedule-link')!.attributes!.href = '#schedule'
      await page.evaluate((root) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, { children: root.children })
      }, doc.root)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
      await use(page.getByRole('option', { name: 'Review page', exact: true }))
      const review = page.getByRole('dialog', { name: 'Review page', exact: true })
      const close = button(review, 'Close')
      const layout = button(review, 'Check layout')
      if (touch) {
        const initialClose = (await close.boundingBox())!
        await layout.focus()
        await expect(layout).toBeInViewport({ ratio: 1 })
        await expect(close).toBeInViewport({ ratio: 1 })
        expect((await close.boundingBox())!.y).toBe(initialClose.y)
        expect(
          await review.locator('.sigil-quality-body').evaluate((body) => body.scrollTop),
        ).toBeGreaterThan(0)
      }
      const device = review.getByRole('combobox', { name: 'Review device' })
      const hideClear = review.getByRole('checkbox', { name: 'Hide checks with no findings' })
      const headings = button(review, 'Heading levels')
      await device.selectOption('desktop')
      await expect(headings).toHaveAccessibleDescription('Headings to review: 0')
      await (touch ? hideClear.tap() : hideClear.press('Space'))
      await expect(hideClear).toBeChecked()
      await expect(headings).toBeHidden()
      await expect(review.getByRole('status')).toHaveText('No findings for this scope.')
      await expect(button(review, 'Download findings TSV')).toBeDisabled()
      await expect(button(review, 'Text contrast')).toBeVisible()
      await expect(button(review, 'Touch targets')).toBeVisible()
      await expect(layout).toBeVisible()
      await device.selectOption('mobile')
      await expect(headings).toHaveAccessibleDescription('Headings to review: 1')
      await expect(button(review, 'Image alternative text')).toBeHidden()
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('page-review-filter-320.png') })
      }

      await use(headings)
      const levels = page.getByRole('dialog', { name: 'Review heading levels' })
      await use(levels.locator('[data-heading-review-id=check-in]'))
      await use(button(levels, 'Show on canvas'))
      await expect(review).toBeHidden()
      await use(button(page, 'Back to heading review'))
      await use(button(levels, 'Apply level'))
      await use(button(levels, 'Close'))
      await expect(device).toHaveValue('mobile')
      await expect(hideClear).toBeChecked()
      await expect(hideClear).toBeFocused()
      await expect(headings).toBeHidden()
      await expect(review.getByRole('status')).toHaveText('No findings for this scope.')

      const setLink = (href: string) =>
        page.evaluate((href) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update('schedule-link', { attributes: { href } })
        }, href)
      await setLink('#retired-schedule')
      const links = button(review, 'Page links')
      await expect(links).toHaveAccessibleDescription('Broken links available to repair: 1')
      await links.focus()
      await setLink('#schedule')
      await expect(links).toBeHidden()
      await expect(hideClear).toBeFocused()
      await use(close)
      await expect(button(page, 'Search commands')).toBeFocused()
      expect(errors).toEqual([])
    })

    test('filters page review reports by device and resumes a scoped image review', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto('/fixtures/viewport-sdk.html?sections&image-width')
      const canvas = page.frameLocator('iframe[title="Canvas"]')
      const src = (await canvas.locator('[data-sigil-id="cover-photo"]').getAttribute('src'))!
      const canvasWidth = () =>
        page
          .locator('iframe[title="Canvas"]')
          .evaluate((frame: HTMLIFrameElement) => frame.contentWindow?.innerWidth)
      const initialWidth = await canvasWidth()
      await page.evaluate((src) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            { id: 'title', type: 'text', tagName: 'h1', content: 'Workshop programme' },
            {
              id: 'desktop-section',
              type: 'section',
              attributes: { id: 'desktop-programme' },
              hiddenOn: ['tablet', 'mobile'],
              children: [
                { id: 'desktop-heading', type: 'text', tagName: 'h2', content: 'Desktop details' },
                { id: 'desktop-image', name: 'Desktop flyer', type: 'image', attributes: { src } },
                {
                  id: 'desktop-link',
                  type: 'text',
                  tagName: 'a',
                  attributes: { href: '#archived-desktop' },
                  content: 'Archive',
                },
                {
                  id: 'desktop-unnamed',
                  type: 'text',
                  tagName: 'a',
                  attributes: { href: '#desktop-programme' },
                },
              ],
            },
            {
              id: 'mobile-section',
              type: 'section',
              attributes: { id: 'mobile-programme' },
              style: { display: 'none' },
              responsiveStyles: { mobile: { display: 'block' } },
              children: [
                { id: 'mobile-heading', type: 'text', tagName: 'h3', content: 'Mobile details' },
                { id: 'mobile-image', name: 'Mobile flyer', type: 'image', attributes: { src } },
                {
                  id: 'mobile-link',
                  type: 'text',
                  tagName: 'a',
                  attributes: { href: '#archived-mobile' },
                  content: 'Previous programme',
                },
                {
                  id: 'mobile-unnamed',
                  type: 'text',
                  tagName: 'a',
                  attributes: { href: '#mobile-programme' },
                },
              ],
            },
            {
              id: 'shared-link',
              type: 'text',
              tagName: 'a',
              attributes: { href: '#desktop-programme' },
              content: 'Open the programme',
            },
          ],
        })
      }, src)
      await use(page.getByRole('button', { name: 'Search commands', exact: true }))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
      await use(page.getByRole('option', { name: 'Review page', exact: true }))
      const overview = page.getByRole('dialog', { name: 'Review page', exact: true })
      const scope = overview.getByRole('combobox', { name: 'Review device', exact: true })
      const images = button(overview, 'Image alternative text')
      const headings = button(overview, 'Heading levels')
      const links = button(overview, 'Page links')
      const names = button(overview, 'Link names')
      const contrast = button(overview, 'Text contrast')
      await expect(scope).toHaveValue('all')
      await expect(images).toHaveAccessibleDescription('Images that need a description: 2')
      await scope.selectOption('desktop')
      await expect(headings).toHaveAccessibleDescription('Headings to review: 0')
      await expect(links).toHaveAccessibleDescription('Broken links available to repair: 1')
      await scope.selectOption('tablet')
      await expect(images).toHaveAccessibleDescription('Images that need a description: 0')
      await expect(names).toHaveAccessibleDescription('Links that need a name: 0')
      await scope.selectOption('mobile')
      await expect(images).toHaveAccessibleDescription('Images that need a description: 1')
      await expect(headings).toHaveAccessibleDescription('Headings to review: 1')
      await expect(links).toHaveAccessibleDescription('Broken links available to repair: 2')
      await expect(names).toHaveAccessibleDescription('Links that need a name: 1')
      await expect(contrast).toHaveAccessibleDescription('Measure visible text on Mobile (375 px)')
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'page-review-device-320' : 'page-review-device-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })

      await use(headings)
      const headingReview = page.getByRole('dialog', { name: 'Review heading levels' })
      await expect(headingReview.getByRole('combobox', { name: 'Review device' })).toHaveValue(
        'mobile',
      )
      await expect(headingReview.locator('[data-heading-review-id="mobile-heading"]')).toBeVisible()
      await use(button(headingReview, 'Close'))
      await expect(headings).toBeFocused()

      await use(links)
      const linkReview = page.getByRole('dialog', { name: 'Repair page links' })
      await expect(linkReview.getByRole('combobox', { name: 'Affected device' })).toHaveValue(
        'mobile',
      )
      await expect(linkReview.locator('[data-repair-fragment]')).toHaveCount(2)
      await expect(linkReview.locator('[data-repair-fragment="archived-desktop"]')).toHaveCount(0)
      await use(button(linkReview, 'Close'))

      await use(names)
      const nameReview = page.getByRole('dialog', { name: 'Review link names' })
      await expect(nameReview.getByRole('combobox', { name: 'Affected device' })).toHaveValue(
        'mobile',
      )
      await expect(nameReview.locator('[data-link-name-id]')).toHaveCount(1)
      await expect(nameReview.locator('[data-link-name-id="mobile-unnamed"]')).toBeVisible()
      await use(button(nameReview, 'Close'))

      await use(contrast)
      const contrastReview = page.getByRole('dialog', { name: 'Check text contrast' })
      await expect(contrastReview.getByRole('combobox', { name: 'Review device' })).toHaveValue(
        'mobile',
      )
      await expect(contrastReview.getByRole('status')).toContainText(/Visible text samples: [1-9]/)
      await use(button(contrastReview, 'Back to page review'))
      await expect(contrastReview).toBeHidden()

      await use(images)
      const imageReview = page.getByRole('dialog', { name: 'Image alternative text', exact: true })
      const imageDevice = imageReview.getByRole('combobox', { name: 'Image visibility device' })
      await expect(imageDevice).toHaveValue('mobile')
      await expect(imageReview.getByRole('option', { name: /Mobile flyer/ })).toHaveCount(1)
      await expect(imageReview.getByRole('option', { name: /Desktop flyer/ })).toHaveCount(0)
      await use(button(imageReview, 'Show on canvas'))
      await expect(page.getByRole('button', { name: 'Mobile', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect(canvas.locator('[data-sigil-id="mobile-image"]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await use(page.getByRole('button', { name: 'Back to image review', exact: true }))
      await expect(imageDevice).toHaveValue('mobile')
      await imageReview
        .getByRole('textbox', { name: 'Alternative text' })
        .fill('Mobile programme flyer')
      await use(button(imageReview, 'Apply description'))
      await use(button(imageReview, 'Done'))
      await expect(scope).toHaveValue('mobile')
      await expect(images).toHaveAccessibleDescription('Images that need a description: 0')
      await scope.selectOption('all')
      await expect(images).toHaveAccessibleDescription('Images that need a description: 1')
      await use(button(overview, 'Close'))
      await expect(page.getByRole('button', { name: 'Desktop', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect.poll(canvasWidth).toBe(initialWidth)
      expect(errors).toEqual([])
    })

    test('批次設定分頁保留不同網址與未勾選位置', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'register',
              type: 'text',
              tagName: 'a',
              content: 'Register',
              attributes: {
                href: 'https://bookings.example/register',
                target: '_self',
                rel: 'external opener',
              },
            },
            {
              id: 'faq',
              type: 'text',
              tagName: 'a',
              content: 'FAQ',
              attributes: { href: 'https://bookings.example/faq#timing' },
            },
            {
              id: 'download',
              type: 'text',
              tagName: 'a',
              content: 'Download form',
              attributes: { href: 'https://bookings.example/form.pdf', download: '' },
            },
            {
              id: 'omit',
              type: 'text',
              tagName: 'a',
              content: 'Keep current behavior',
              attributes: { href: 'https://bookings.example/optional', target: '_self' },
            },
            {
              id: 'locked',
              type: 'section',
              locked: true,
              children: [
                {
                  id: 'old',
                  type: 'text',
                  tagName: 'a',
                  content: 'Archive',
                  attributes: { href: 'https://bookings.example/archive' },
                },
              ],
            },
          ],
        })
      })
      await use(page.getByRole('button', { name: 'Search commands', exact: true }))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
      await use(page.getByRole('option', { name: 'Review page', exact: true }))
      const review = page.getByRole('dialog', { name: 'Review page', exact: true })
      await use(button(review, 'Replace link addresses'))
      const picker = page.getByRole('dialog', { name: 'Replace link addresses', exact: true })
      await picker.getByRole('combobox', { name: 'Match by' }).selectOption('origin')
      await use(button(picker, 'https://bookings.example Link locations: 5'))
      await expect(picker.getByRole('checkbox', { name: 'Archive', exact: true })).toBeDisabled()
      await picker.getByRole('checkbox', { name: 'Keep current behavior' }).uncheck()
      const open = button(picker, 'Set opening behavior')
      await use(open)
      const settings = page.getByRole('dialog', { name: 'Change how links open', exact: true })
      const mode = settings.getByRole('combobox', { name: 'Opening behavior' })
      await expect(mode).toBeFocused()
      await expect(settings.getByText('Page default · 1')).toBeVisible()
      await expect(
        settings.getByText('Selected links keeping their current setting: 1.'),
      ).toBeVisible()
      const apply = button(settings, 'Apply opening behavior')
      await expect(apply).toBeDisabled()
      await mode.selectOption('new-tab')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('omit', { locked: true })
      })
      await expect(settings.getByRole('status')).toContainText('The page or selection changed')
      await expect(apply).toBeDisabled()
      const cancel = button(settings, 'Cancel')
      await expect(cancel).toBeFocused()
      await use(cancel)
      await use(open)
      await mode.selectOption('new-tab')
      await expect(settings.getByRole('status')).toHaveText('Links to update: 2.')
      await expect(apply).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium') {
        await info.attach(touch ? 'link-opening-320' : 'link-opening-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(apply)
      await expect(picker.getByRole('status')).toContainText('Updated link opening settings: 2.')
      await expect(open).toBeFocused()
      const canvas = page.frameLocator('iframe[title="Canvas"]')
      const link = (id: string) => canvas.locator(`[data-sigil-id="${id}"]`)
      await expect(link('register')).toHaveAttribute('href', 'https://bookings.example/register')
      await expect(link('register')).toHaveAttribute('target', '_blank')
      await expect(link('register')).toHaveAttribute('rel', 'external noopener')
      await expect(link('faq')).toHaveAttribute('href', 'https://bookings.example/faq#timing')
      await expect(link('faq')).toHaveAttribute('target', '_blank')
      await expect(link('omit')).toHaveAttribute('target', '_self')
      await expect(link('download')).not.toHaveAttribute('target')
      await expect(link('old')).not.toHaveAttribute('target')
      await use(button(picker, 'Close'))
      await use(button(review, 'Close'))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect(link('register')).toHaveAttribute('target', '_self')
      await expect(link('register')).toHaveAttribute('rel', 'external opener')
      await expect(link('faq')).not.toHaveAttribute('target')
      expect(errors).toEqual([])
    })

    test('批次搬移網址路徑，預覽並保留參數、錨點和例外', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = async (control: Locator) => {
        await expect(control).toBeEnabled()
        return touch ? control.tap() : control.press('Enter')
      }
      await page.goto('/fixtures/viewport-sdk.html?sections', { waitUntil: 'domcontentloaded' })
      const canvas = page.frameLocator('iframe[title="Canvas"]')
      await expect(canvas.locator('[data-sigil-id]').first()).toBeVisible()
      const sourcePath = (touch ? '' : 'https://registration.example') + '/events/old'
      const targetPath = (touch ? '' : 'https://booking.example:8443') + '/events/current'
      const original = {
        register: sourcePath + '/register/%E6%97%A9?ref=%2F#morning',
        help: sourcePath + '?lang=zh#faq',
        retain: sourcePath + '/retained',
        locked: sourcePath + '/archive',
        similar: sourcePath + 'er/register',
        absolute: 'https://workshops.example/events/old/register',
      }
      await page.evaluate((addresses) => {
        const makeLink = (id: keyof typeof addresses, name: string, attributes = {}) => ({
          id,
          type: 'text',
          tagName: 'a',
          content: name,
          attributes: { href: addresses[id], ...attributes },
        })
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            makeLink('register', 'Workshop registration', { target: '_blank', rel: 'noopener' }),
            makeLink('help', 'Registration FAQ'),
            makeLink('retain', 'Retained link'),
            {
              id: 'archive',
              type: 'section',
              locked: true,
              children: [makeLink('locked', 'Archived link')],
            },
            makeLink('similar', 'Other folder'),
            makeLink('absolute', 'Another website'),
          ],
        })
      }, original)
      const link = (id: string) => canvas.locator(`[data-sigil-id="${id}"]`)
      await use(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
      await use(page.getByRole('option', { name: 'Review page', exact: true }))
      const overview = page.getByRole('dialog', { name: 'Review page', exact: true })
      await use(button(overview, 'Replace link addresses'))
      const picker = page.getByRole('dialog', { name: 'Replace link addresses', exact: true })
      await picker.getByRole('combobox', { name: 'Match by' }).selectOption('path')
      const source = picker.getByRole('textbox', { name: 'Original URL path prefix' })
      await expect(source).toBeFocused()
      await source.fill(sourcePath + '?lang=zh')
      await expect(source).toHaveAttribute('aria-invalid', 'true')
      await source.fill(sourcePath + '/')
      await expect(source).toHaveAttribute('aria-invalid', 'false')
      const group = button(picker, sourcePath + ' Link locations: 4')
      if (touch) await use(group)
      else {
        await expect(group).toBeVisible()
        await source.press('Enter')
      }
      await expect(picker.getByRole('checkbox', { name: 'Archived link' })).toBeDisabled()
      await expect(picker.getByRole('checkbox', { name: 'Other folder' })).toHaveCount(0)
      await expect(picker.getByRole('checkbox', { name: 'Another website' })).toHaveCount(0)
      await picker.getByRole('checkbox', { name: 'Retained link' }).uncheck()
      await use(button(picker, 'Set new path prefix'))

      const form = page.getByRole('dialog', { name: 'Change URL path prefix', exact: true })
      const target = form.getByRole('textbox', { name: 'New URL path prefix' })
      const apply = button(form, 'Apply new prefix')
      await expect(target).toBeFocused()
      await target.fill('//another.example/events')
      await expect(apply).toBeDisabled()
      await target.fill(sourcePath + '/')
      await expect(form.getByRole('status')).toContainText('already use this destination')
      await expect(apply).toBeDisabled()
      await target.fill(targetPath)
      const newRegister = targetPath + '/register/%E6%97%A9?ref=%2F#morning'
      const newHelp = targetPath + '?lang=zh#faq'
      const preview = form.getByRole('list', { name: 'Preview old and new addresses' })
      await expect(
        preview.getByRole('listitem').filter({ hasText: original.register }),
      ).toContainText(newRegister)
      await expect(preview.getByRole('listitem').filter({ hasText: original.help })).toContainText(
        newHelp,
      )
      await expect(form.getByRole('status')).toContainText('2 links will change')
      await expect(apply).toBeInViewport({ ratio: 1 })
      expect(await form.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      if (info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('link-path-preview.png'),
          animations: 'disabled',
        })
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        use(button(form, 'Download change list')),
      ])
      const report = info.outputPath('link-path-changes.tsv')
      await download.saveAs(report)
      expect(await readFile(report, 'utf8')).toContain(`${original.register}\t${newRegister}`)

      await expect(link('register')).toHaveAttribute('href', original.register)
      await use(apply)
      await expect(form).toBeHidden()
      await expect(link('register')).toHaveAttribute('href', newRegister)
      await expect(link('register')).toHaveAttribute('target', '_blank')
      await expect(link('register')).toHaveAttribute('rel', 'noopener')
      await expect(link('help')).toHaveAttribute('href', newHelp)
      for (const id of ['retain', 'locked', 'similar', 'absolute'] as const)
        await expect(link(id)).toHaveAttribute('href', original[id])
      await use(button(picker, 'Close'))
      await use(button(overview, 'Close'))
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
      )
      await expect(link('register')).toHaveAttribute('href', original.register)
      await expect(link('help')).toHaveAttribute('href', original.help)
      expect(errors).toEqual([])
    })

    test('批次更換網站來源並保留各連結的路徑、參數與錨點', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const sourceOrigin = 'https://registration.example'
      const replacement = 'https://booking.example:8443'
      const registration = sourceOrigin + '/enrol/%E6%97%A9?ref=%2F#morning'
      const help = 'https://REGISTRATION.example:443/help?session=2#faq'
      const retained = sourceOrigin + '/old'
      const retired = sourceOrigin + '/archive'
      const local = '/activities#registration'
      const otherPort = sourceOrigin + ':444/enrol'
      await page.evaluate(
        ({ registration, help, retained, retired, local, otherPort }) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, {
            children: [
              {
                id: 'enrol',
                type: 'text',
                tagName: 'a',
                content: 'Morning workshop',
                attributes: { href: registration, target: '_blank', rel: 'noopener' },
              },
              {
                id: 'help',
                type: 'text',
                tagName: 'a',
                content: 'Booking FAQ',
                attributes: { HREF: help },
              },
              {
                id: 'retained',
                type: 'text',
                tagName: 'a',
                content: 'Retained address',
                attributes: { href: retained },
              },
              {
                id: 'archive',
                type: 'section',
                locked: true,
                children: [
                  {
                    id: 'retired',
                    type: 'text',
                    tagName: 'a',
                    content: 'Archived booking',
                    attributes: { href: retired },
                  },
                ],
              },
              {
                id: 'relative',
                type: 'text',
                tagName: 'a',
                content: 'Local activities',
                attributes: { href: local },
              },
              {
                id: 'port',
                type: 'text',
                tagName: 'a',
                content: 'Test server',
                attributes: { href: otherPort },
              },
            ],
          })
        },
        { registration, help, retained, retired, local, otherPort },
      )
      await use(page.getByRole('button', { name: 'Search commands', exact: true }))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
      await use(page.getByRole('option', { name: 'Review page', exact: true }))
      const overview = page.getByRole('dialog', { name: 'Review page', exact: true })
      await use(button(overview, 'Replace link addresses'))
      const picker = page.getByRole('dialog', { name: 'Replace link addresses', exact: true })
      await picker.getByRole('combobox', { name: 'Match by' }).selectOption('origin')
      await picker.getByRole('searchbox').fill('/help')
      const group = button(picker, sourceOrigin + ' Link locations: 4')
      await use(group)
      await expect(
        picker.getByRole('checkbox', { name: 'Booking FAQ' }),
      ).toHaveAccessibleDescription(new RegExp('session=2#faq'))
      await expect(picker.getByRole('checkbox', { name: 'Archived booking' })).toBeDisabled()
      await picker.getByRole('checkbox', { name: 'Retained address' }).uncheck()
      await use(button(picker, 'Set new website origin'))
      const form = page.getByRole('dialog', { name: 'Change website origin', exact: true })
      const target = form.getByRole('textbox', { name: 'New website origin' })
      const apply = button(form, 'Apply new origin')
      const downloadList = button(form, 'Download change list')
      await expect(target).toBeFocused()
      await target.fill(replacement + '/confusing-path')
      await expect(apply).toBeDisabled()
      await expect(downloadList).toBeDisabled()
      await expect(form.getByRole('status')).toContainText('Enter an HTTP or HTTPS origin')
      await target.fill('https://registration.example:443/')
      await expect(apply).toBeDisabled()
      await expect(downloadList).toBeDisabled()
      await target.fill(replacement + '/')
      const newRegistration = replacement + '/enrol/%E6%97%A9?ref=%2F#morning'
      const newHelp = replacement + '/help?session=2#faq'
      const preview = form.getByRole('list', { name: 'Preview old and new addresses' })
      const pair = preview.getByRole('listitem').filter({ hasText: registration })
      await expect(pair).toContainText(newRegistration)
      await expect(preview.getByRole('listitem').filter({ hasText: help })).toContainText(newHelp)
      await expect(form.getByRole('status')).toHaveText('2 links will change')
      await expect(apply).toBeInViewport({ ratio: 1 })
      await expect(button(form, 'Cancel')).toBeInViewport({ ratio: 1 })
      await expect(downloadList).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium') {
        const name = touch ? 'link-origin-320' : 'link-origin-desktop'
        const path = info.outputPath(name + '.png')
        await page.screenshot({ path, animations: 'disabled' })
        await info.attach(name, { path, contentType: 'image/png' })
      }
      const canvas = page.frameLocator('iframe[title="Canvas"]')
      const link = (id: string) => canvas.locator(`[data-sigil-id="${id}"]`)
      const [download] = await Promise.all([page.waitForEvent('download'), use(downloadList)])
      expect(download.suggestedFilename()).toBe('sigil-link-address-changes.tsv')
      const reportPath = info.outputPath(download.suggestedFilename())
      await download.saveAs(reportPath)
      expect((await readFile(reportPath, 'utf8')).split('\r\n')).toEqual([
        '\uFEFFLink text\tContainer\tOld address\tNew address',
        ['Morning workshop', '""', registration, newRegistration].join('\t'),
        ['Booking FAQ', '""', help, newHelp].join('\t'),
      ])
      await expect(form.getByRole('status')).toContainText('Downloading the change list.')
      await expect(link('enrol')).toHaveAttribute('href', registration)
      await expect(link('help')).toHaveAttribute('href', help)
      await use(apply)
      await expect(form).toBeHidden()
      await expect(picker.getByRole('status')).toContainText('Updated link addresses: 2.')
      await expect(link('enrol')).toHaveAttribute('href', newRegistration)
      await expect(link('enrol')).toHaveAttribute('target', '_blank')
      await expect(link('help')).toHaveAttribute('href', newHelp)
      for (const [id, value] of [
        ['retained', retained],
        ['retired', retired],
        ['relative', local],
        ['port', otherPort],
      ]) {
        await expect(link(id!)).toHaveAttribute('href', value!)
      }
      await use(button(picker, 'Close'))
      await use(button(overview, 'Close'))
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.undo()
      })
      await expect(link('enrol')).toHaveAttribute('href', registration)
      await expect(link('help')).toHaveAttribute('href', help)
      expect(errors).toEqual([])
    })

    test('從原網址選取跨區段連結並更新，鎖定與例外位置保留', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto('/fixtures/viewport-sdk.html?sections&image-width')
      const canvas = page.frameLocator('iframe[title="Canvas"]')
      const src = (await canvas.locator('[data-sigil-id="cover-photo"]').getAttribute('src'))!
      const old = '/workshop/spring?ref=site'
      const newAddress = '/workshop/summer?ref=site'
      await page.evaluate(
        ({ src, old }) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, {
            children: [
              {
                id: 'hero-link',
                type: 'text',
                tagName: 'a',
                attributes: { href: old, target: '_blank', rel: 'noopener' },
                content: 'Registration desk',
              },
              {
                id: 'poster-section',
                type: 'section',
                name: 'Mobile programme',
                hiddenOn: ['desktop', 'tablet'],
                children: [
                  {
                    id: 'poster-link',
                    type: 'text',
                    tagName: 'a',
                    attributes: { HREF: old },
                    children: [
                      {
                        id: 'poster-image',
                        type: 'image',
                        attributes: { src, alt: 'Workshop poster' },
                      },
                    ],
                  },
                ],
              },
              {
                id: 'footer-link',
                type: 'text',
                tagName: 'a',
                hiddenOn: ['tablet', 'mobile'],
                attributes: { href: old },
                content: 'Footer booking',
              },
              {
                id: 'archive',
                type: 'section',
                locked: true,
                children: [
                  {
                    id: 'archive-link',
                    type: 'text',
                    tagName: 'a',
                    attributes: { href: old },
                    content: 'Archived booking',
                  },
                ],
              },
              {
                id: 'other-link',
                type: 'text',
                tagName: 'a',
                attributes: { href: old + '&group=school' },
                content: 'School bookings',
              },
              {
                id: 'sponsors',
                type: 'section',
                name: 'Sponsor pack',
                hiddenOn: ['tablet', 'mobile'],
                children: Array.from({ length: 42 }, (_, index) => ({
                  id: `sponsor-${index + 1}`,
                  type: 'text',
                  tagName: 'a',
                  attributes: { href: old },
                  content: `Sponsor ${index + 1}`,
                })),
              },
              { id: 'notes', type: 'text', tagName: 'p', content: 'Check the venue details' },
            ],
          })
          engine.select('notes')
        },
        { src, old },
      )
      await use(page.getByRole('button', { name: 'Search commands', exact: true }))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
      await use(page.getByRole('option', { name: 'Review page', exact: true }))

      const overview = page.getByRole('dialog', { name: 'Review page', exact: true })
      await overview.getByRole('combobox', { name: 'Review device' }).selectOption('mobile')
      const replace = button(overview, 'Replace link addresses')
      await use(replace)
      const picker = page.getByRole('dialog', { name: 'Replace link addresses', exact: true })
      const scope = picker.getByRole('combobox', { name: 'Link visibility device' })
      const search = picker.getByRole('searchbox')
      await expect(scope).toHaveValue('mobile')
      await search.fill('Registration desk')
      let match = picker.getByRole('button', { name: old + ' Link locations: 3', exact: true })
      await expect(match).toBeVisible()
      await scope.selectOption('all')
      match = picker.getByRole('button', { name: old + ' Link locations: 46', exact: true })
      await use(match)
      const check = (name: string) => picker.getByRole('checkbox', { name, exact: true })
      await expect(check('Workshop poster')).toBeChecked()
      await expect(check('Archived booking')).toBeDisabled()
      const locationSearch = picker.getByRole('searchbox', { name: 'Search link locations' })
      const matches = check('Select matching editable links')
      const status = picker.getByRole('status')
      const locations = picker.getByRole('list', { name: 'Links using this address' })
      await locationSearch.fill('Sponsor pack')
      await expect(status).toHaveText(
        'Matching locations: 42 · Selected links: 45 · Selected outside search: 3',
      )
      await expect(locations.getByRole('listitem')).toHaveCount(40)
      await matches.uncheck()
      await use(button(picker, 'Preview “Sponsor 40” location'))
      const sponsorPreview = page.getByRole('dialog', { name: 'Preview link source', exact: true })
      const position = sponsorPreview.locator('footer p')
      const nextLocation = button(sponsorPreview, 'Next')
      const include = sponsorPreview.getByRole('checkbox', { name: 'Include in this update' })
      await expect(position).toHaveText('40 of 42')
      await use(nextLocation)
      await use(nextLocation)
      await expect(position).toHaveText('42 of 42')
      const sponsorFrame = sponsorPreview.locator('iframe')
      await expect(
        sponsorFrame.contentFrame().locator('[data-repair-source-location]'),
      ).toHaveAttribute('data-sigil-id', 'sponsor-42')
      await expect(nextLocation).toBeDisabled()
      await expect(button(sponsorPreview, 'Previous')).toBeFocused()
      await expect(include).not.toBeChecked()
      await include.check()
      await expect(include).toBeChecked()
      await include.uncheck()
      await use(button(sponsorPreview, 'Back to link locations'))
      await expect(button(picker, 'Preview “Sponsor 42” location')).toBeFocused()
      await expect(locationSearch).toHaveValue('Sponsor pack')
      await expect(check('Sponsor 42')).not.toBeChecked()
      await expect(status).toContainText('Selected links: 3')

      await locationSearch.fill('FOOTER desktop')
      await expect(check('Footer booking')).toBeChecked()
      await expect(locations.getByRole('listitem')).toHaveCount(1)
      await matches.uncheck()
      await expect(status).toHaveText(
        'Matching locations: 1 · Selected links: 2 · Selected outside search: 2',
      )
      await locationSearch.fill('unmatched location')
      await expect(locations.getByRole('listitem')).toHaveCount(0)
      await expect(status).toContainText('No matching link locations.')
      await locationSearch.press('Escape')
      await expect(locationSearch).toBeFocused()
      await expect(locationSearch).toHaveValue('')
      await expect(check('Footer booking')).not.toBeChecked()
      await locationSearch.fill('mobile programme')
      await expect(check('Workshop poster')).toBeChecked()
      await expect(status).toHaveText(
        'Matching locations: 1 · Selected links: 2 · Selected outside search: 1',
      )
      if (info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath(
            touch ? 'filtered-link-locations-320.png' : 'filtered-link-locations.png',
          ),
          animations: 'disabled',
        })
      }

      const previewLocation = picker.getByRole('button', {
        name: 'Preview “Workshop poster” location',
      })
      await use(previewLocation)
      const sourcePreview = page.getByRole('dialog', { name: 'Preview link source', exact: true })
      const includePoster = sourcePreview.getByRole('checkbox', { name: 'Include in this update' })
      await expect(includePoster).toBeChecked()
      const previewFrame = sourcePreview.locator('iframe')
      await expect(previewFrame).toHaveAttribute('sandbox', 'allow-same-origin')
      await expect(sourcePreview.getByRole('combobox', { name: 'Preview device' })).toHaveValue(
        'mobile',
      )
      const highlighted = previewFrame.contentFrame().locator('[data-repair-source-location]')
      await expect(highlighted).toHaveAttribute('data-sigil-id', 'poster-link')
      await expect(highlighted).not.toHaveAttribute('href')
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({
          path: info.outputPath('link-source-location-320.png'),
          animations: 'disabled',
        })
      }
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('notes', { content: 'The venue has a new entrance' })
      })
      await expect(sourcePreview.getByRole('status')).toHaveText(
        'The page changed. Return to the list and reopen the source preview.',
      )
      await expect(includePoster).toBeDisabled()
      await use(button(sourcePreview, 'Back to link locations'))
      await expect(previewLocation).toBeFocused()
      await expect(locationSearch).toHaveValue('mobile programme')
      await expect(check('Workshop poster')).toBeChecked()
      await expect(status).toContainText('Selected outside search: 1')

      const newDestination = button(picker, 'Set new destination')
      await use(newDestination)
      const form = page.getByRole('dialog', { name: 'Change link destinations', exact: true })
      const address = form.getByRole('textbox', { name: 'Web address' })
      const apply = button(form, 'Apply destination')
      const downloadList = button(form, 'Download change list')
      await address.fill(old)
      await expect(downloadList).toBeDisabled()
      await address.fill(newAddress)
      await expect(form.getByRole('status')).toContainText('2 links will change')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('notes', { content: 'Updated venue details' })
      })
      await expect(apply).toBeDisabled()
      await expect(downloadList).toBeDisabled()
      await expect(form.getByRole('status')).toContainText('The page or selection changed')
      await use(button(form, 'Cancel'))
      await expect(locationSearch).toHaveValue('mobile programme')
      await expect(picker.getByRole('status')).toContainText('Selected links: 2')

      await use(newDestination)
      await address.fill(newAddress)
      const [download] = await Promise.all([page.waitForEvent('download'), use(downloadList)])
      const reportPath = info.outputPath('sigil-link-address-changes.tsv')
      await download.saveAs(reportPath)
      expect((await readFile(reportPath, 'utf8')).split('\r\n')).toEqual([
        '\uFEFFLink text\tContainer\tOld address\tNew address',
        ['Registration desk', '""', old, newAddress].join('\t'),
        ['Workshop poster', 'Mobile programme', old, newAddress].join('\t'),
      ])
      const source = (id: string) => canvas.locator('[data-sigil-id="' + id + '"]')
      await expect(source('hero-link')).toHaveAttribute('href', old)
      await expect(source('poster-link')).toHaveAttribute('href', old)
      await use(apply)
      await expect(form).toBeHidden()
      await expect(picker.getByRole('status')).toContainText('Updated link addresses: 2.')
      await expect(source('hero-link')).toHaveAttribute('href', newAddress)
      await expect(source('hero-link')).toHaveAttribute('target', '_blank')
      await expect(source('poster-link')).toHaveAttribute('href', newAddress)
      await expect(source('poster-image')).toHaveAttribute('alt', 'Workshop poster')
      await expect(source('footer-link')).toHaveAttribute('href', old)
      await expect(source('archive-link')).toHaveAttribute('href', old)
      await expect(source('sponsor-42')).toHaveAttribute('href', old)
      await expect(source('other-link')).toHaveAttribute('href', old + '&group=school')
      await use(button(picker, 'Close'))
      await expect(replace).toBeFocused()
      await expect(overview.getByRole('combobox', { name: 'Review device' })).toHaveValue('mobile')
      await use(button(overview, 'Close'))
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.undo()
      })
      await expect(source('hero-link')).toHaveAttribute('href', old)
      await expect(source('poster-link')).toHaveAttribute('href', old)
      await expect(source('notes')).toHaveText('Updated venue details')
      await expect(source('notes')).toHaveAttribute('data-sigil-selected', '1')
      expect(errors).toEqual([])
    })

    test('在篩選後逐筆檢查標題並保留未套用的選擇', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        const titles = ['Review session 01', 'Materials', 'Review session 02', 'Review session 03']
        engine.update(engine.getTree().id, {
          children: [
            { id: 'title', type: 'text', tagName: 'h1', content: 'Workshop agenda' },
            ...titles.flatMap((content, index) => [
              {
                id: 'track-' + index,
                type: 'text',
                tagName: 'h2',
                content: 'Track ' + (index + 1),
              },
              { id: 'session-' + index, type: 'text', tagName: 'h4', content },
            ]),
          ],
        })
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(button(page, 'Search commands'))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
      await use(page.getByRole('option', { name: 'Review page', exact: true }))
      await use(
        button(page.getByRole('dialog', { name: 'Review page', exact: true }), 'Heading levels'),
      )
      const review = page.getByRole('dialog', { name: 'Review heading levels' })
      const scope = review.getByRole('combobox', { name: 'Review device' })
      const search = review.getByRole('searchbox', { name: 'Search headings to review' })
      await scope.selectOption('all')
      await search.fill('Review session')
      const rows = review.locator('[data-heading-review-id]')
      await expect(rows).toHaveCount(3)
      await use(rows.first())
      const previous = button(review, 'Previous')
      const next = button(review, 'Next')
      const position = review.locator('.sigil-heading-review-position')
      const level = review.getByRole('combobox', { name: 'Heading level' })
      const context = review.locator('[data-heading-review-context]')
      await expect(previous).toBeDisabled()
      await expect(position).toHaveText('Issue 1 of 3')
      await level.selectOption('2')
      await use(next)
      await expect(context).toContainText('H4 Review session 02')
      await expect(position).toHaveText('Issue 2 of 3')
      if (!touch) await expect(next).toBeFocused()
      if (touch) {
        for (const control of [previous, next]) {
          await expect(control).toBeInViewport({ ratio: 1 })
          const bounds = (await control.boundingBox())!
          expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
        }
        if (info.project.name === 'chromium')
          await page.screenshot({ path: info.outputPath('heading-review-navigation-320.png') })
      }
      await use(next)
      await expect(position).toHaveText('Issue 3 of 3')
      await expect(next).toBeDisabled()
      await use(previous)
      await use(previous)
      await expect(level).toHaveValue('2')
      const frame = page.frameLocator('.sigil-canvas-iframe')
      await expect(frame.locator('h4[data-sigil-id=session-0]')).toHaveText('Review session 01')
      await level.selectOption('3')
      await use(button(review, 'Apply level'))
      await expect(position).toHaveText('2 remaining')
      await expect(frame.locator('h3[data-sigil-id=session-0]')).toHaveText('Review session 01')
      await use(next)
      await expect(position).toHaveText('Issue 1 of 2')
      await expect(context).toContainText('H4 Review session 02')
      await use(button(review, 'Back to list'))
      await expect(scope).toHaveValue('all')
      await expect(search).toHaveValue('Review session')
      await expect(rows).toHaveCount(2)
      await expect(rows.first()).toBeFocused()
      expect(errors).toEqual([])
    })

    test('合併所有裝置的標題問題，切換前後文後套用及復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            { id: 'start', type: 'text', tagName: 'h1', content: 'Weekend workshop' },
            { id: 'spacer', type: 'section', style: { 'min-height': '1100px' } },
            {
              id: 'access',
              type: 'text',
              tagName: 'h3',
              content: 'Entrance guide',
              hiddenOn: ['desktop', 'tablet'],
            },
            { id: 'schedule', type: 'text', tagName: 'h1', content: 'Schedule' },
            {
              id: 'rooms',
              type: 'text',
              tagName: 'h2',
              content: 'Room assignments',
              hiddenOn: ['mobile'],
            },
            {
              id: 'shared-check',
              type: 'text',
              tagName: 'h4',
              attributes: { id: 'shared-check' },
              children: [{ id: 'callout', type: 'text', tagName: 'em', content: 'Check in' }],
            },
          ],
        })
      })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await use(page.getByRole('button', { name: 'Search commands', exact: true }))
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
      await use(page.getByRole('option', { name: 'Review page', exact: true }))
      const review = page.getByRole('dialog', { name: 'Review page', exact: true })
      await use(button(review, 'Heading levels'))
      const headingReview = page.getByRole('dialog', { name: 'Review heading levels' })
      const scope = headingReview.getByRole('combobox', { name: 'Review device' })
      await scope.selectOption({ label: 'All devices' })
      const rows = headingReview.locator('[data-heading-review-id]')
      await expect(rows).toHaveCount(2)
      await expect(rows.first()).toHaveAttribute('data-heading-review-id', 'access')
      const issue = headingReview.locator('[data-heading-review-id=shared-check]')
      await expect(issue).toContainText('Desktop / Tablet · Suggested H3')
      await expect(issue).toContainText('Mobile · Suggested H2')
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'all-headings-320' : 'all-headings-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })

      const search = headingReview.getByRole('searchbox', { name: 'Search headings to review' })
      await search.fill('Mobile Schedule Check in')
      await expect(rows).toHaveCount(1)
      await expect(issue).toContainText('Mobile previous heading')
      await use(issue)
      const contextDevice = headingReview.getByRole('combobox', { name: 'Heading context device' })
      const level = headingReview.getByRole('combobox', { name: 'Heading level' })
      const context = headingReview.locator('[data-heading-review-context]')
      const outcomes = headingReview.locator('[data-heading-review-outcomes]')
      await expect(contextDevice).toHaveValue('mobile')
      await expect(context).toContainText('H1 Schedule')
      await expect(level).toHaveValue('2')
      await expect(outcomes).toContainText(
        'Desktop / Tablet / Mobile · Level gap would be resolved',
      )
      await contextDevice.selectOption('desktop')
      await expect(contextDevice).toBeFocused()
      await expect(context).toContainText('H2 Room assignments')
      await expect(level).toHaveValue('3')
      await expect(outcomes).toContainText('Desktop / Tablet · Level gap would be resolved')
      await expect(outcomes).toContainText('Mobile · Level gap remains · Suggested H2')
      await level.focus()
      await level.selectOption('2')
      await level.selectOption('3')
      await expect(level).toBeFocused()
      if (touch) await expect(outcomes).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'heading-outcomes-320' : 'heading-outcomes-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      const back = button(headingReview, 'Back to list')
      await use(back)
      await expect(scope).toHaveValue('all')
      await expect(search).toHaveValue('Mobile Schedule Check in')
      await expect(issue).toBeFocused()
      await use(issue)
      await expect(contextDevice).toHaveValue('mobile')
      await contextDevice.selectOption('desktop')

      const frame = page.frameLocator('.sigil-canvas-iframe')
      const apply = button(headingReview, 'Apply level')
      await expect(frame.locator('h4#shared-check > em')).toHaveText('Check in')
      await use(apply)
      await expect(frame.locator('h3#shared-check > em')).toHaveText('Check in')
      await use(button(headingReview, 'Undo this change'))
      await expect(frame.locator('h4#shared-check > em')).toHaveText('Check in')
      await expect(scope).toHaveValue('all')
      await expect(search).toHaveValue('Mobile Schedule Check in')
      await use(issue)
      await contextDevice.selectOption('desktop')
      await use(apply)
      await use(button(headingReview, 'Continue review'))
      await expect(scope).toHaveValue('all')
      await expect(issue).toContainText('Mobile · Suggested H2')
      await expect(issue).not.toContainText('Desktop')
      await expect(issue).not.toContainText('Tablet')

      await search.fill('Entrance guide')
      await use(headingReview.locator('[data-heading-review-id=access]'))
      await level.selectOption('1')
      const reveal = button(headingReview, 'Show on canvas')
      await expect(reveal).toHaveCSS('min-height', '44px')
      await use(reveal)
      await expect(headingReview).toBeHidden()
      await expect(review).toBeHidden()
      const entrance = frame.locator('h3[data-sigil-id=access]')
      await expect(entrance).toHaveAttribute('data-sigil-selected', '1')
      await expect(entrance).toBeInViewport()
      await expect(page.getByRole('toolbar', { name: 'Component actions' })).toBeFocused()
      const returnToHeading = page.getByRole('button', { name: 'Back to heading review' })
      await expect(returnToHeading).toHaveCSS('min-height', '44px')
      await expect(returnToHeading).toBeInViewport({ ratio: 1 })
      if (touch && info.project.name === 'chromium')
        await info.attach('return-to-heading-review-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await use(returnToHeading)
      await expect(level).toBeFocused()
      await expect(level).toHaveValue('1')
      await use(back)
      await expect(scope).toHaveValue('all')
      await expect(search).toHaveValue('Entrance guide')
      await use(headingReview.locator('[data-heading-review-id=access]'))
      await expect(level).toHaveValue('1')
      await level.selectOption('2')
      await use(apply)
      await use(reveal)
      await expect(frame.locator('h2[data-sigil-id=access]')).toHaveAttribute(
        'data-sigil-selected',
        '1',
      )
      await use(returnToHeading)
      await expect(
        headingReview.getByRole('heading', { name: 'Heading level updated' }),
      ).toBeFocused()
      await use(button(headingReview, 'Undo this change'))
      await expect(entrance).toHaveText('Entrance guide')
      await expect(search).toHaveValue('Entrance guide')
      expect(errors).toEqual([])
    })
  })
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

test.describe('320 px 檢查結果下載', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('明細與修正對照 TSV 涵蓋搜尋相符的全部裝置結果', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections&theme=dark')
    const src = 'https://placehold.co/200x120.svg'
    await page.evaluate((src) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      const images = Array.from({ length: 26 }, (_, index) => ({
        id: `audit-${index}`,
        name: index === 0 ? '=Workshop audit poster' : `Workshop audit handout ${index}`,
        type: 'image',
        attributes: { src },
      }))
      engine.update(engine.getTree().id, {
        name: 'Workshop',
        children: [
          ...images,
          {
            id: 'audit-desktop',
            name: 'Workshop audit archive',
            type: 'image',
            attributes: { src },
            hiddenOn: ['mobile'],
          },
          { id: 'unrelated', name: 'Other handout', type: 'image', attributes: { src } },
        ],
      })
    }, src)
    await button(page, 'Search commands').tap()
    await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
    await page.getByRole('option', { name: 'Review page', exact: true }).tap()
    const review = page.getByRole('dialog', { name: 'Review page', exact: true })
    await review.getByRole('combobox', { name: 'Review device' }).selectOption('mobile')
    await button(review, 'Findings').tap()
    const search = review.getByRole('searchbox', { name: 'Search findings' })
    const details = button(review, 'Download details TSV')
    const comparison = button(review, 'Download comparison TSV')
    const header = 'Check\tElement\tLocation\tAffected devices\tFinding\tComponent ID'
    async function readReport(control: Locator, kind: string, expectedHeader: string) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const pending = page.waitForEvent('download')
      await control.tap()
      const file = await pending
      expect(file.suggestedFilename()).toBe(`sigil-page-findings-${kind}-mobile.tsv`)
      const path = info.outputPath(`${kind}.tsv`)
      await file.saveAs(path)
      const [first, ...rows] = (await readFile(path, 'utf8')).replace(/^\uFEFF/, '').split('\r\n')
      expect(first).toBe(expectedHeader)
      return rows.map((row) => row.split('\t'))
    }

    await search.fill('no matching element')
    await expect(details).toBeDisabled()
    await search.fill('workshop audit')
    await expect(review.getByRole('listitem')).toHaveCount(24)
    const original = await readReport(details, 'detail', header)
    expect(original.map((row) => row.at(-1))).toEqual(
      Array.from({ length: 26 }, (_, i) => `audit-${i}`),
    )
    expect(original[0]?.[1]).toBe("'=Workshop audit poster")

    await button(review, 'Track fixes').tap()
    await page.evaluate((src) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('audit-0', { attributes: { src, alt: 'Printmaking programme' } })
      engine.insert(engine.getTree().id, {
        id: 'new-audit',
        name: 'Workshop audit new handout',
        type: 'image',
        attributes: { src },
      })
    }, src)
    await review.getByRole('combobox', { name: 'Finding changes' }).selectOption('resolved')
    await expect(review.getByRole('listitem')).toHaveCount(1)
    const tracking = await readReport(comparison, 'comparison', `Change status\t${header}`)
    expect(tracking.map((row) => [row[0], row.at(-1)])).toEqual([
      ['New', 'new-audit'],
      ['Resolved', 'audit-0'],
      ...Array.from({ length: 25 }, (_, i) => ['Still present', `audit-${i + 1}`]),
    ])
    await expect(review.getByText('Download started. Rows: 27.', { exact: true })).toBeVisible()
    if (info.project.name === 'chromium') {
      expect(await review.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      await page.screenshot({
        path: info.outputPath('quality-comparison-download-320.png'),
        animations: 'disabled',
      })
    }
    expect(errors).toEqual([])
  })

  test('下載目前裝置的實際檢查結果，修正後可重新下載', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const { root } = reviewDocument('https://placehold.co/200x120.svg')
    root.name = 'Workshop'
    const image = root.children!.find((node) => node.id === 'poster')!
    image.name = 'Workshop poster'
    image.hiddenOn = ['mobile']
    root.children!.push(
      {
        id: 'no-link-name',
        name: 'Registration link',
        type: 'text',
        tagName: 'a',
        attributes: { href: '#schedule' },
      },
      { id: 'no-button-name', name: 'Register button', type: 'button', locked: true },
      {
        id: 'no-field-name',
        name: 'Registration field',
        type: 'text',
        tagName: 'input',
        attributes: { type: 'text' },
      },
      {
        id: 'missing-field-reference',
        name: '=1+1',
        type: 'text',
        tagName: 'label',
        attributes: { for: 'missing-field' },
      },
    )
    await page.evaluate((root) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, { name: root.name, children: root.children })
    }, root)
    await button(page, 'Search commands').tap()
    await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
    await page.getByRole('option', { name: 'Review page', exact: true }).tap()
    const review = page.getByRole('dialog', { name: 'Review page', exact: true })
    const device = review.getByRole('combobox', { name: 'Review device' })
    const download = button(review, 'Download findings TSV')
    const headings = button(review, 'Heading levels')
    async function readFindings(scope: 'all' | 'mobile', label: string) {
      const pending = page.waitForEvent('download')
      await download.tap()
      const artifact = await pending
      expect(artifact.suggestedFilename()).toBe(`sigil-page-findings-${scope}.tsv`)
      const file = info.outputPath(`${label}.tsv`)
      await artifact.saveAs(file)
      const [header, ...rows] = (await readFile(file, 'utf8')).replace(/^\uFEFF/, '').split('\r\n')
      expect(header).toBe('Check\tElement\tLocation\tAffected devices\tFinding\tComponent ID')
      return rows.map((row) => row.split('\t'))
    }
    await expect(download).toBeInViewport({ ratio: 1 })
    const saved = () =>
      page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON())
    const before = await saved()
    const all = await readFindings('all', 'all-findings')
    expect(all.map(([check]) => check)).toEqual([
      'Image alternative text',
      'Heading levels',
      'Page links',
      'Link names',
      'Button names',
      'Form field labels',
      'Label and description references',
    ])
    expect(all.find((row) => row.at(-1) === 'poster')).toEqual([
      'Image alternative text',
      'Workshop poster',
      'Workshop › Workshop poster',
      'Desktop / Tablet',
      'Missing alternative text',
      'poster',
    ])
    expect(all.find((row) => row.at(-1) === 'missing-field-reference')).toEqual([
      'Label and description references',
      "'=1+1",
      'Workshop',
      'Desktop / Tablet / Mobile',
      'for refers to missing ID “missing-field”',
      'missing-field-reference',
    ])
    expect(all.find((row) => row.at(-1) === 'no-button-name')?.[4]).toBe('Locked')
    expect(await saved()).toEqual(before)

    await device.selectOption('mobile')
    await review.getByRole('checkbox', { name: 'Hide checks with no findings' }).tap()
    await expect(button(review, 'Image alternative text')).toBeHidden()
    await expect(headings).toHaveAccessibleDescription('Headings to review: 1')
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('page-findings-320.png'),
        animations: 'disabled',
      })
    const mobile = await readFindings('mobile', 'mobile-findings')
    expect(mobile).toEqual(all.filter((row) => row[3]?.includes('Mobile')))
    await expect(review.getByText('Download started. Findings: 6.')).toBeVisible()

    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update('check-in', { tagName: 'h2' })
    })
    await expect(headings).toBeHidden()
    const updated = await readFindings('mobile', 'updated-findings')
    expect(updated.map((row) => row.at(-1))).toEqual(
      mobile.map((row) => row.at(-1)).filter((id) => id !== 'check-in'),
    )
    expect(errors).toEqual([])
  })
})

test('Studio 從匯出檢查頁面，修正替代文字和失效連結後保留最新匯出內容', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  const canvas = page.frameLocator('iframe[title="編輯畫布"]')
  const src = (await canvas.locator('[data-sigil-id="activity-image"]').getAttribute('src'))!
  const document = reviewDocument(src)
  document.root.children!.push(
    {
      id: 'unlabelled',
      name: '場次入口圖層',
      type: 'text',
      tagName: 'a',
      attributes: { href: '#schedule' },
    },
    {
      id: 'register-button',
      name: '查看報名圖層',
      type: 'button',
      attributes: { type: 'button' },
    },
    {
      id: 'workshop-site',
      type: 'text',
      tagName: 'a',
      content: '工作坊官網',
      attributes: { href: 'https://old.example/workshops?session=spring#signup' },
    },
  )
  await page.evaluate(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    document,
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
  const linkNames = button(review, '連結名稱')
  const buttonNames = button(review, '按鈕名稱')
  await expect(images).toHaveAccessibleDescription('1 張圖片待補描述')
  await expect(headings).toHaveAccessibleDescription(/桌面 0 · 平板 0 · 手機 1/)
  await expect(links).toHaveAccessibleDescription('1 處可修復的失效連結')
  await expect(linkNames).toHaveAccessibleDescription('1 個連結待補名稱')
  await expect(buttonNames).toHaveAccessibleDescription('1 個按鈕待補名稱')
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
  await expect(review.getByRole('combobox', { name: '檢查裝置' })).toBeFocused()
  await page.keyboard.press('Tab')
  const hideClear = review.getByRole('checkbox', { name: '隱藏 0 筆項目' })
  await expect(hideClear).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(review, '問題明細')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(review, '下載結果 TSV')).toBeFocused()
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

  const batchReplace = button(review, '批次更換連結網址')
  await batchReplace.press('Enter')
  const batchPicker = page.getByRole('dialog', { name: '批次更換連結網址', exact: true })
  await expect(batchPicker.getByRole('button', { name: /#retired-schedule/ })).toBeVisible()
  await batchPicker.getByRole('combobox', { name: '比對方式' }).selectOption('origin')
  await batchPicker.getByRole('button', { name: /https:\/\/old\.example/ }).press('Enter')
  await button(batchPicker, '設定新網站來源').press('Enter')
  const origin = page.getByRole('dialog', { name: '批次更換網站來源', exact: true })
  await origin.getByRole('textbox', { name: '新網站來源' }).fill('https://new.example')
  await expect(origin.getByRole('list', { name: '預覽新舊網址' })).toContainText(
    'https://new.example/workshops?session=spring#signup',
  )
  await button(origin, '套用新來源').press('Enter')
  await expect(batchPicker.getByRole('status')).toContainText('已更新 1 處連結網址。')
  await button(batchPicker, '關閉').press('Enter')
  await expect(batchReplace).toBeFocused()

  await links.press('Enter')
  const repair = page.getByRole('dialog', { name: '修復頁內連結', exact: true })
  await repair.locator('[data-repair-fragment=retired-schedule]').press('Enter')
  await repair.locator('[data-repair-target=schedule]').press('Enter')
  await button(repair, '套用修復').press('Enter')
  await button(repair, '關閉').press('Enter')
  await expect(links).toBeFocused()
  await expect(links).toHaveAccessibleDescription('0 處可修復的失效連結')

  await linkNames.press('Enter')
  const names = page.getByRole('dialog', { name: '檢查連結名稱', exact: true })
  await names.locator('[data-link-name-id=unlabelled]').press('Enter')
  const linkText = names.getByRole('textbox', { name: '可見連結文字' })
  await expect(linkText).toBeFocused()
  await linkText.fill('查看活動場次')
  await button(names, '套用名稱').press('Enter')
  await expect(names.getByRole('status')).toContainText('已更新連結名稱')
  await button(names, '關閉').press('Enter')
  await expect(linkNames).toBeFocused()
  await expect(linkNames).toHaveAccessibleDescription('0 個連結待補名稱')
  await expect(canvas.getByRole('link', { name: '查看活動場次' })).toHaveAttribute(
    'href',
    '#schedule',
  )

  await buttonNames.press('Enter')
  const buttons = page.getByRole('dialog', { name: '檢查按鈕名稱', exact: true })
  await buttons.locator('[data-button-name-id=register-button]').press('Enter')
  const buttonText = buttons.getByRole('textbox', { name: '可見按鈕文字' })
  await expect(buttonText).toBeFocused()
  await buttonText.fill('查看報名資訊')
  await button(buttons, '套用名稱').press('Enter')
  await expect(buttons.getByRole('status')).toContainText('已更新按鈕名稱')
  await button(buttons, '關閉').press('Enter')
  await expect(buttonNames).toBeFocused()
  await expect(buttonNames).toHaveAccessibleDescription('0 個按鈕待補名稱')
  await expect(canvas.getByRole('button', { name: '查看報名資訊' })).toHaveAttribute(
    'type',
    'button',
  )

  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  const html = await exportDialog.locator('textarea').inputValue()
  expect(html).toContain('alt="工作坊海報"')
  expect(html).toContain('href="#schedule"')
  expect(html).toContain('>查看活動場次</a>')
  expect(html).toContain('<button type="button">查看報名資訊</button>')
  expect(html).toContain('href="https://new.example/workshops?session=spring#signup"')
  expect(html).not.toContain('href="#retired-schedule"')

  const checkIn = canvas.locator('h3#check-in')
  const filename = exportDialog.getByRole('textbox', { name: '下載檔名' })
  await filename.fill('workshop-program.html')
  await expect(checkIn).toBeHidden()
  await trigger.press('Enter')
  await hideClear.press('Space')
  await headings.press('Enter')
  const levels = page.getByRole('dialog', { name: '檢查標題層級', exact: true })
  await levels.locator('[data-heading-review-id=check-in]').press('Enter')
  await button(levels, '在畫布顯示').press('Enter')
  await expect(levels).toBeHidden()
  await expect(review).toBeHidden()
  await expect(exportDialog).toBeHidden()
  await expect(checkIn).toHaveAttribute('data-sigil-selected', '1')
  await expect(checkIn).toBeInViewport()
  await expect(page.getByRole('toolbar', { name: '元件操作' })).toBeFocused()
  await page.getByRole('button', { name: '回到標題檢查', exact: true }).press('Enter')
  await expect(levels.getByRole('combobox', { name: '標題層級' })).toBeFocused()
  await button(levels, '套用層級').press('Enter')
  await button(levels, '關閉').press('Enter')
  await expect(hideClear).toBeChecked()
  await expect(hideClear).toBeFocused()
  await expect(headings).toBeHidden()
  await hideClear.press('Space')
  await expect(headings).toHaveAccessibleDescription(/桌面 0 · 平板 0 · 手機 0/)
  await button(review, '關閉').press('Enter')
  await expect(filename).toHaveValue('workshop-program.html')
  expect(await exportDialog.locator('textarea').inputValue()).toContain('<h2 id="check-in"')
  expect(errors).toEqual([])
})

test('Studio 從匯出直達觸控尺寸，修正並重測後返回原寬度與匯出設定', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const draft: SigilDoc = {
    version: 1,
    root: {
      id: 'workshop',
      type: 'section',
      children: [
        { id: 'heading', type: 'text', tagName: 'h1', content: '週末工作坊' },
        {
          id: 'join',
          name: '加入按鈕',
          type: 'button',
          content: '加入',
          attributes: { type: 'button' },
          style: { width: '44px', height: '20px', 'box-sizing': 'border-box' },
        },
      ],
    },
  }
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    draft,
  )
  await page.goto('/activity/')
  await page.locator('.sigil-viewport-width-trigger').click()
  const width = page.getByRole('dialog', { name: '畫布寬度' }).getByRole('spinbutton')
  await width.fill('420')
  await width.press('Enter')
  const frame = page.locator('.sigil-canvas-iframe')
  const viewport = () => frame.evaluate((el: HTMLIFrameElement) => el.contentWindow!.innerWidth)
  await expect.poll(viewport).toBe(420)
  await page.getByRole('button', { name: '匯出', exact: true }).press('Enter')
  const exporter = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
  const filename = exporter.getByRole('textbox', { name: '下載檔名' })
  await filename.fill('workshop-touch.html')
  await button(exporter, '檢查頁面').press('Enter')
  const overview = page.getByRole('dialog', { name: '檢查頁面', exact: true })
  const device = overview.getByRole('combobox', { name: '檢查裝置', exact: true })
  const touch = button(overview, '觸控尺寸')
  await device.selectOption('mobile')
  await expect(touch).toHaveAccessibleDescription('量測 420 / 768 px')
  await touch.press('Enter')

  const report = page.getByRole('dialog', { name: '觸控尺寸', exact: true })
  const mobile = report.getByRole('region', { name: '手機 · 420 px' })
  const tablet = report.getByRole('region', { name: '平板 · 768 px' })
  const fix = button(tablet, '編輯 加入按鈕')
  await expect(overview).toBeHidden()
  await expect(report).toBeVisible()
  await expect(button(mobile, '編輯 加入按鈕')).toBeVisible()
  await expect(fix).toHaveAttribute('aria-description', '增加最小高度 · 44 × 20 px · 週末工作坊')
  const search = report.getByRole('searchbox')
  await search.fill('加入')
  if (info.project.name === 'chromium') {
    await info.attach('studio-touch-review-from-export', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  }
  await fix.press('Enter')
  const height = page.locator('.sigil-inspector').getByLabel('最小高度', { exact: true })
  await expect(height).toBeFocused()
  await expect.poll(viewport).toBe(768)
  await height.fill('44px')
  await height.press('Enter')
  await page.getByRole('button', { name: '返回觸控尺寸檢查', exact: true }).press('Enter')
  await expect(report).toBeVisible()
  await expect(search).toHaveValue('加入')
  await expect(fix).toHaveCount(0)
  const rechecked = tablet.getByRole('group', { name: '重新檢查結果' })
  await expect(rechecked).toContainText('加入按鈕')
  await expect(rechecked).toContainText('週末工作坊')

  await button(report, '回到頁面檢查').press('Enter')
  await expect(report).toBeHidden()
  await expect(overview).toBeVisible()
  await expect(touch).toBeFocused()
  await expect(device).toHaveValue('mobile')
  await expect.poll(viewport).toBe(420)
  const layout = button(overview, '檢查版面')
  await expect(layout).toHaveAccessibleDescription('量測 420 / 768 px')
  await layout.press('Enter')
  const layoutReport = page.getByRole('dialog', { name: '版面檢查', exact: true })
  await expect(layoutReport.getByRole('region', { name: '手機 · 420 px' })).toBeVisible()
  await expect(button(layoutReport, '橫向溢出')).toHaveAttribute('aria-pressed', 'true')
  const clipping = button(layoutReport, '文字裁切')
  await clipping.press('Enter')
  await expect(clipping).toHaveAttribute('aria-pressed', 'true')
  await button(layoutReport, '回到頁面檢查').press('Enter')
  await expect(layout).toBeFocused()
  await expect(device).toHaveValue('mobile')
  await button(overview, '關閉').press('Enter')
  await expect(filename).toHaveValue('workshop-touch.html')
  expect(await exporter.locator('textarea').inputValue()).toContain('min-height:44px')
  expect(errors).toEqual([])
})

test('從匯出檢查連結名稱，在畫布核對後回到原搜尋與寬度', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const document = reviewDocument('https://placehold.co/200x120.svg')
  const links = Array.from({ length: 25 }, (_, index) => ({
    id: `signup-${index}`,
    type: 'text',
    tagName: 'a',
    name: `工作坊報名 ${index + 1}`,
    attributes: { href: '#schedule' },
    style: { display: 'block', 'min-height': '44px', background: '#f2f5fc' },
  }))
  document.root.children!.push(...links, {
    id: 'mobile-signup',
    type: 'text',
    tagName: 'a',
    name: '工作坊報名手機入口',
    attributes: { href: '#schedule' },
    hiddenOn: ['desktop', 'tablet'],
    style: { display: 'block', 'min-height': '44px', background: '#eef2ff' },
  })
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    document,
  )
  await page.goto('/activity/')
  await page.locator('.sigil-viewport-width-trigger').click()
  const width = page.getByRole('dialog', { name: '畫布寬度' }).getByRole('spinbutton')
  await width.fill('600')
  await width.press('Enter')
  await page.getByRole('button', { name: '匯出', exact: true }).press('Enter')
  const exportDialog = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
  const filename = exportDialog.getByRole('textbox', { name: '下載檔名' })
  await filename.fill('workshop.html')
  await button(exportDialog, '檢查頁面').press('Enter')
  const review = page.getByRole('dialog', { name: '檢查頁面', exact: true })
  const names = button(review, '連結名稱')
  await names.press('Enter')
  const picker = page.getByRole('dialog', { name: '檢查連結名稱', exact: true })
  const search = picker.getByRole('searchbox', { name: '搜尋待檢查連結' })
  const affected = picker.getByRole('combobox', { name: '受影響裝置' })
  const row = picker.locator('[data-link-name-id=mobile-signup]')
  const reveal = button(picker, '在畫布顯示')
  const back = page.getByRole('button', { name: '返回連結名稱檢查', exact: true })
  const link = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id=mobile-signup]')
  const viewport = () => link.evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
  await search.fill('工作坊報名')
  await affected.selectOption('mobile')
  await expect(row).toHaveCount(0)
  await button(picker, '顯示更多連結').press('Enter')
  await row.press('Enter')
  await reveal.press('Enter')
  await expect(exportDialog).toBeHidden()
  await expect(link).toHaveAttribute('data-sigil-selected', '1')
  await expect.poll(viewport).toBe(375)
  await expect(back).toBeVisible()
  await back.press('Enter')
  await expect.poll(viewport).toBe(600)
  await expect(picker.getByRole('textbox', { name: '可見連結文字' })).toBeFocused()
  await button(picker, '返回清單').press('Enter')
  await expect(search).toHaveValue('工作坊報名')
  await expect(affected).toHaveValue('mobile')
  await expect(row).toBeFocused()

  await row.press('Enter')
  await reveal.press('Enter')
  const field = page.locator('.sigil-inspector .sigil-link-name-field')
  await field.locator('summary').click()
  await field.getByRole('textbox', { name: '自訂連結名稱' }).fill('查看手機版工作坊場次')
  await button(field, '套用名稱').click()
  await expect(link).toHaveAttribute('aria-label', '查看手機版工作坊場次')
  await back.press('Enter')
  await expect.poll(viewport).toBe(600)
  await expect(search).toHaveValue('工作坊報名')
  await expect(affected).toHaveValue('mobile')
  await expect(search).toBeFocused()
  await expect(row).toHaveCount(0)
  await expect(picker.locator('[data-link-name-id]')).toHaveCount(25)
  if (info.project.name === 'chromium')
    await info.attach('studio-return-link-name-review', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await button(picker, '關閉').press('Enter')
  await expect(names).toHaveAccessibleDescription('25 個連結待補名稱')
  await button(review, '關閉').press('Enter')
  await expect(filename).toHaveValue('workshop.html')
  expect(await exportDialog.locator('textarea').inputValue()).toContain(
    'aria-label="查看手機版工作坊場次"',
  )
  expect(errors).toEqual([])
})

test('依裝置連續修正連結名稱，跨結果頁、略過鎖定並保留單筆復原', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  const document = reviewDocument('https://placehold.co/200x120.svg')
  const links: NonNullable<SigilDoc['root']['children']> = Array.from(
    { length: 24 },
    (_, index) => ({
      id: `hall-${index}`,
      type: 'text',
      tagName: 'a',
      name: `北館 ${index + 1}`,
      attributes: { href: '#schedule' },
      hiddenOn: ['desktop', 'tablet'],
    }),
  )
  document.root.children!.push(
    ...links,
    {
      ...links[0]!,
      id: 'locked',
      name: '北館鎖定入口',
      locked: true,
      hiddenOn: ['desktop', 'tablet'],
    },
    { ...links[0]!, id: 'desktop', name: '北館桌面入口', hiddenOn: ['tablet', 'mobile'] },
    { ...links[0]!, id: 'last', name: '北館最後入口', hiddenOn: ['desktop', 'tablet'] },
  )
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    document,
  )
  await page.goto('/activity/')
  await page.getByRole('button', { name: '搜尋指令', exact: true }).press('Enter')
  const palette = page.getByRole('combobox', { name: '搜尋指令' })
  await palette.fill('檢查頁面')
  await palette.press('Enter')
  const review = page.getByRole('dialog', { name: '檢查頁面', exact: true })
  await button(review, '連結名稱').press('Enter')
  const picker = page.getByRole('dialog', { name: '檢查連結名稱', exact: true })
  const search = picker.getByRole('searchbox', { name: '搜尋待檢查連結' })
  const device = picker.getByRole('combobox', { name: '受影響裝置' })
  const edit = picker.getByRole('textbox', { name: '可見連結文字' })
  const last = picker.locator('[data-link-name-id=last]')
  const iframe = page.frameLocator('.sigil-canvas-iframe')
  const node = (id: string) => iframe.locator(`[data-sigil-id="${id}"]`)
  await search.fill('北館')
  await device.selectOption('desktop')
  await expect(picker.locator('[data-link-name-id]')).toHaveCount(1)
  await expect(picker.locator('[data-link-name-id=desktop]')).toBeVisible()
  await device.selectOption('mobile')
  await expect(device.locator('option[value="mobile"]')).toHaveText('手機 (26)')
  await expect(picker.locator('[data-link-name-id=desktop]')).toHaveCount(0)
  await expect(last).toHaveCount(0)
  await picker.locator('[data-link-name-id=hall-23]').press('Enter')
  await edit.fill('查看第 24 場')
  await edit.dispatchEvent('compositionstart')
  await edit.press('Control+Enter')
  await expect(edit).toHaveValue('查看第 24 場')
  await expect(node('hall-23')).toHaveText('')
  await edit.dispatchEvent('compositionend')
  await edit.press('Control+Enter')
  await expect(picker.getByRole('heading', { name: '北館最後入口' })).toBeVisible()
  await expect(edit).toBeFocused()
  await expect(edit).toHaveValue('')
  await expect(picker.getByRole('status')).toHaveText('已更新上一筆連結名稱。')
  await expect(node('hall-23')).toHaveText('查看第 24 場')
  await expect(node('locked')).toHaveText('')
  await button(picker, '返回清單').press('Enter')
  await expect(last).toBeFocused()
  await expect(device).toHaveValue('mobile')
  await expect(search).toHaveValue('北館')
  await last.press('Enter')
  await edit.fill('查看最後一場')
  await button(picker, '套用並繼續').press('Enter')
  await expect(picker.getByRole('heading', { name: '北館 1', exact: true })).toBeVisible()
  await expect(node('last')).toHaveText('查看最後一場')
  await edit.fill('查看第一場')
  if (info.project.name === 'chromium')
    await info.attach('studio-link-name-continue', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await edit.press('Enter')
  await expect(search).toBeVisible()
  await expect(device.locator('option[value="mobile"]')).toHaveText('手機 (23)')
  await button(picker, '關閉').press('Enter')
  await button(review, '關閉').press('Enter')
  await page.getByRole('button', { name: '復原', exact: true }).press('Enter')
  await expect(node('hall-0')).toHaveText('')
  await expect(node('hall-23')).toHaveText('查看第 24 場')
  await expect(node('last')).toHaveText('查看最後一場')
  await expect(node('desktop')).toHaveText('')
  expect(errors).toEqual([])
})

test.describe('320px 英文 SDK', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })

  test('觸控尺寸可用章節辨認同名按鈕，並返回原檢查裝置', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      const reserve = (id: string) => ({
        id,
        type: 'button',
        content: 'Reserve a place',
        style: { width: '120px', height: '20px' },
      })
      engine.update(engine.getTree().id, {
        name: 'Workshop schedule',
        children: [
          {
            id: 'morning',
            type: 'section',
            name: 'Printmaking',
            children: [
              { id: 'morning-title', type: 'text', tagName: 'h2', content: 'Morning sessions' },
              reserve('reserve-morning'),
            ],
          },
          {
            id: 'afternoon',
            type: 'section',
            name: 'Printmaking',
            children: [
              { id: 'afternoon-title', type: 'text', tagName: 'h2', content: 'Afternoon sessions' },
              reserve('reserve-first'),
              reserve('reserve-last'),
            ],
          },
        ],
      })
    })
    await page.getByRole('button', { name: 'Search commands', exact: true }).tap()
    await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
    await page.getByRole('option', { name: 'Review page', exact: true }).tap()
    const overview = page.getByRole('dialog', { name: 'Review page', exact: true })
    const touch = button(overview, 'Touch targets')
    await expect(touch).toHaveAccessibleDescription('Measure at 375 / 768 px')
    const useDevice = overview.getByRole('combobox', { name: 'Review device', exact: true })
    await useDevice.selectOption('tablet')
    await expect(touch).toHaveAccessibleDescription('Measure at 768 / 375 px')
    await touch.tap()
    const report = page.getByRole('dialog', { name: 'Touch targets', exact: true })
    await expect(report).toBeVisible()
    const tablet = report.getByRole('region', { name: 'Tablet · 768 px' })
    await expect(tablet).toBeVisible()
    await expect(report.getByRole('region', { name: 'Mobile · 375 px' })).toBeVisible()
    const back = button(report, 'Back to review')
    expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    expect(await report.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    const options = report.locator('details')
    await expect(options).not.toHaveAttribute('open')
    const scanTrigger = button(report, 'Scan widths')
    await scanTrigger.tap()
    const scan = page.getByRole('dialog', { name: 'Scan touch targets', exact: true })
    await expect(scan.getByRole('table')).toHaveAttribute('aria-busy', 'false')
    await button(scan, 'Close').tap()
    await expect(scanTrigger).toBeFocused()
    await expect(options).not.toHaveAttribute('open')
    await options.locator('summary').tap()
    await expect(report.getByRole('combobox', { name: 'Compare breakpoint' })).toBeVisible()
    const pairs = page.getByRole('dialog', { name: 'Comparison size pairs', exact: true })
    const pairTrigger = button(report, 'Size pairs')
    const firstWidth = pairs.getByRole('spinbutton', { name: 'First width (px)' })
    await pairTrigger.tap()
    await firstWidth.fill('610')
    await button(pairs, 'Apply sizes').tap()
    await expect(report.getByRole('region', { name: 'Tablet · 610 px' })).toBeVisible()
    await expect(pairTrigger).toBeFocused()
    await pairTrigger.tap()
    await firstWidth.fill('768')
    await button(pairs, 'Apply sizes').tap()
    await expect(tablet).toBeVisible()
    await options.locator('summary').tap()
    const search = report.getByRole('searchbox', { name: 'Search issues' })
    const rows = tablet.getByRole('listitem')
    await expect(rows).toHaveCount(3)
    await expect(rows.filter({ hasText: 'Morning sessions' })).toHaveCount(1)
    await search.fill('Afternoon sessions')
    await expect(rows).toHaveCount(2)
    await expect(rows.filter({ hasText: 'Layer position 2.2' })).toHaveCount(1)
    await search.fill('Afternoon sessions 2.3')
    await expect(rows).toHaveCount(1)
    const locate = button(rows, 'Locate Reserve a place in preview')
    await expect(locate).toHaveAccessibleDescription(
      'Workshop schedule › Printmaking › Afternoon sessions · Layer position 2.3',
    )
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      button(report, 'Download layout check report').tap(),
    ])
    const path = await download.path()
    expect(path).not.toBeNull()
    const tsv = await readFile(path!, 'utf8')
    const [columns, ...records] = tsv.split('\r\n').map((line) => line.split('\t'))
    expect(columns?.slice(-2)).toEqual(['Component path', 'Viewport height (px)'])
    const matches = records.filter((row) => row[0] === 'Issue')
    expect(matches).toHaveLength(2)
    for (const row of matches) {
      expect(row.at(-2)).toMatch(/Afternoon sessions · Layer position 2\.3$/u)
      expect(row.at(-1)).toMatch(/^[1-9]\d*$/u)
    }
    expect(tsv).not.toContain('reserve-first')

    if (info.project.name === 'chromium') {
      await info.attach('sdk-touch-review-320', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    }
    await locate.tap()
    const comparison = page.getByRole('dialog', { name: 'Compare devices', exact: true })
    const located = comparison.getByRole('group', { name: 'Located layout issue' })
    await expect(located).toContainText('Afternoon sessions · Layer position 2.3')
    await expect(
      comparison.frameLocator('iframe[title*="768 px"]').locator('[data-sigil-id="reserve-last"]'),
    ).toHaveAttribute('data-sigil-layout-issue-target', '')
    await button(located, 'Back to check results').tap()
    await expect(search).toHaveValue('Afternoon sessions 2.3')
    await back.tap()
    await expect(overview).toBeVisible()
    await expect(touch).toBeFocused()
    await expect(useDevice).toHaveValue('tablet')
    await expect(comparison).toBeHidden()

    const layout = button(overview, 'Check layout')
    await layout.tap()
    const full = page.getByRole('dialog', { name: 'Layout checks', exact: true })
    const horizontal = button(full, 'Horizontal overflow')
    const fullTouch = button(full, 'Touch targets')
    await expect(horizontal).toHaveAttribute('aria-pressed', 'true')
    await fullTouch.tap()
    const targets = full.getByRole('region', { name: 'Tablet · 768 px' })
    const query = full.getByRole('searchbox', { name: 'Search issues' })
    await query.fill('Afternoon sessions 2.3')
    await button(targets, 'Edit Reserve a place').tap()
    const height = page.locator('.sigil-sdk-settings').getByLabel('Minimum height', { exact: true })
    await expect(height).toBeFocused()
    await height.fill('44px')
    await height.press('Enter')
    await button(page, 'Return to touch target check').tap()
    await expect(fullTouch).toHaveAttribute('aria-pressed', 'true')
    await expect(horizontal).toBeVisible()
    await expect(query).toHaveValue('Afternoon sessions 2.3')
    await expect(targets.getByRole('group', { name: 'Recheck result' })).toContainText(
      'Reserve a place',
    )
    await expect(button(targets, 'Edit Reserve a place')).toHaveCount(0)
    await button(full, 'Back to review').tap()
    await expect(layout).toBeFocused()
    await expect(useDevice).toHaveValue('tablet')
    expect(errors).toEqual([])
  })

  test('表單欄位標籤可按裝置定位、修正並逐筆復原', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'email-label',
            type: 'text',
            tagName: 'label',
            content: 'Booking email',
            attributes: { for: 'booking-email' },
          },
          {
            id: 'email',
            type: 'input',
            tagName: 'input',
            attributes: { id: 'booking-email', type: 'email' },
          },
          {
            id: 'desktop',
            type: 'input',
            tagName: 'input',
            name: 'Desktop field',
            hiddenOn: ['mobile'],
          },
          {
            id: 'phone',
            type: 'input',
            tagName: 'input',
            name: 'Mobile contact',
            attributes: { type: 'tel', placeholder: 'e.g. 555-0100' },
            hiddenOn: ['desktop', 'tablet'],
          },
          {
            id: 'broken-label',
            type: 'select',
            tagName: 'select',
            name: 'Session choice',
            attributes: { 'aria-labelledby': 'lost-label' },
            children: [{ id: 'option', type: 'option', tagName: 'option', content: 'Morning' }],
          },
          {
            id: 'notes',
            type: 'textarea',
            tagName: 'textarea',
            name: 'Dietary notes',
            attributes: { rows: '3' },
          },
        ],
      })
    })
    await page.getByRole('button', { name: 'Search commands', exact: true }).tap()
    await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
    await page.getByRole('option', { name: 'Review page', exact: true }).tap()
    const overview = page.getByRole('dialog', { name: 'Review page', exact: true })
    const labels = button(overview, 'Form field labels')
    await expect(labels).toHaveAccessibleDescription('Form fields that need a label: 4')
    await overview.getByRole('combobox', { name: 'Review device' }).selectOption('mobile')
    await expect(labels).toHaveAccessibleDescription('Form fields that need a label: 3')
    await labels.tap()
    const dialog = page.getByRole('dialog', { name: 'Review form field labels' })
    const search = dialog.getByRole('searchbox', { name: 'Search form fields to review' })
    const affected = dialog.getByRole('combobox', { name: 'Affected device' })
    const field = dialog.getByRole('textbox', { name: 'Accessible name', exact: true })
    const contact = dialog.locator('[data-field-name-id=phone]')
    await expect(affected).toHaveValue('mobile')
    await expect(dialog.locator('[data-field-name-id]')).toHaveCount(3)
    await search.fill('Mobile contact')
    await contact.tap()
    await button(dialog, 'Show on canvas').tap()
    const canvas = page.frameLocator('.sigil-canvas-iframe')
    const phone = canvas.locator('[data-sigil-id=phone]')
    await expect(phone).toHaveAttribute('data-sigil-selected', '1')
    await page.getByRole('button', { name: 'Return to form field label review', exact: true }).tap()
    await expect(field).toBeFocused()
    await button(dialog, 'Back to list').tap()
    await expect(search).toHaveValue('Mobile contact')
    await expect(affected).toHaveValue('mobile')
    await search.fill('')
    await contact.tap()
    await field.fill('Contact number')
    if (info.project.name === 'chromium') {
      await page.screenshot({
        path: info.outputPath('field-label-repair.png'),
        animations: 'disabled',
      })
    }
    await button(dialog, 'Apply and continue').tap()
    await expect(field).toHaveAccessibleDescription(/Dietary notes/)
    await field.fill('Dietary preferences')
    await button(dialog, 'Apply name').tap()
    await expect(dialog.getByRole('status')).toContainText('Form field name updated.')
    await expect(dialog.locator('[data-field-name-id]')).toHaveCount(1)
    await dialog.locator('[data-field-name-id=broken-label]').tap()
    await expect(field).toBeHidden()
    await expect(
      dialog.getByText('Review this field’s label reference, HTML ID, or role on the canvas.'),
    ).toBeVisible()
    await button(dialog, 'Close').tap()
    await expect(labels).toHaveAccessibleDescription('Form fields that need a label: 1')
    const notes = canvas.locator('[data-sigil-id=notes]')
    await expect(notes).toHaveAccessibleName('Dietary preferences')
    await expect(notes).toHaveAttribute('rows', '3')
    await expect(canvas.locator('[data-sigil-id=broken-label]')).toHaveAttribute(
      'aria-labelledby',
      'lost-label',
    )
    const undo = () =>
      page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
    await undo()
    await expect(notes).not.toHaveAttribute('aria-label')
    await undo()
    await expect(labels).toHaveAccessibleDescription('Form fields that need a label: 3')
    expect(errors).toEqual([])
  })

  test('能新增可見欄位標籤，維持原有 ID 並逐筆復原', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'signup',
            type: 'section',
            tagName: 'form',
            children: [
              {
                id: 'contact',
                type: 'input',
                tagName: 'input',
                name: 'Contact field',
                attributes: {
                  name: 'email',
                  type: 'email',
                  placeholder: 'name@example.test',
                  required: '',
                },
              },
              {
                id: 'reminder',
                type: 'input',
                tagName: 'input',
                name: 'Reminder checkbox',
                attributes: {
                  id: 'existing-reminder',
                  name: 'reminder',
                  type: 'checkbox',
                  value: 'yes',
                },
              },
            ],
          },
        ],
      })
    })
    const openReview = async () => {
      await button(page, 'Search commands').tap()
      await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
      await page.getByRole('option', { name: 'Review page', exact: true }).tap()
    }
    await openReview()
    const overview = page.getByRole('dialog', { name: 'Review page', exact: true })
    const labels = button(overview, 'Form field labels')
    await expect(labels).toHaveAccessibleDescription('Form fields that need a label: 2')
    await labels.tap()
    const dialog = page.getByRole('dialog', { name: 'Review form field labels' })
    const method = dialog.getByRole('combobox', { name: 'Label type' })
    const value = dialog.getByRole('textbox', { name: 'Visible label' })
    await dialog.locator('[data-field-name-id=contact]').tap()
    await method.selectOption('visible')
    await expect(dialog.getByText(/Adds a label before the field/)).toBeVisible()
    await button(dialog, 'Show on canvas').tap()
    const canvas = page.frameLocator('.sigil-canvas-iframe')
    const contact = canvas.locator('[data-sigil-id=contact]')
    const reminder = canvas.locator('[data-sigil-id=reminder]')
    await expect(contact).toHaveAttribute('data-sigil-selected', '1')
    await button(page, 'Return to form field label review').tap()
    await expect(method).toHaveValue('visible')
    await value.fill('Contact email')
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('visible-field-label.png'),
        animations: 'disabled',
      })
    await button(dialog, 'Apply and continue').tap()
    await expect(method).toHaveValue('visible')
    await expect(dialog.getByText(/Adds a label after the field/)).toBeVisible()
    await value.fill('Send me a reminder')
    await button(dialog, 'Add visible label').tap()
    await button(dialog, 'Close').tap()
    await expect(labels).toHaveAccessibleDescription('Form fields that need a label: 0')
    const form = canvas.locator('[data-sigil-id=signup]')
    const emailLabel = form.locator('label').filter({ hasText: 'Contact email' })
    const reminderLabel = form.locator('label').filter({ hasText: 'Send me a reminder' })
    await expect(contact).toHaveAccessibleName('Contact email')
    await expect(contact).toHaveAttribute('placeholder', 'name@example.test')
    await expect(contact).not.toHaveAttribute('aria-label')
    const generated = (await contact.getAttribute('id'))!
    expect(generated).toMatch(/^sigil-field-/)
    await expect(emailLabel).toHaveAttribute('for', generated)
    expect(
      await emailLabel.evaluate(
        (label) => (label as HTMLLabelElement).control === label.nextElementSibling,
      ),
    ).toBe(true)
    await expect(reminder).toHaveAttribute('id', 'existing-reminder')
    await expect(reminder).toHaveAccessibleName('Send me a reminder')
    await expect(reminderLabel).toHaveAttribute('for', 'existing-reminder')
    expect(
      await reminderLabel.evaluate(
        (label) => (label as HTMLLabelElement).control === label.previousElementSibling,
      ),
    ).toBe(true)
    const previewToggle = page.locator('.sigil-canvas-mode-btn')
    await button(overview, 'Close').tap()
    await expect(previewToggle).toHaveAccessibleName('Preview')
    await previewToggle.tap()
    await emailLabel.tap()
    await expect(contact).toBeFocused()
    await reminderLabel.tap()
    await expect(reminder).toBeChecked()
    await previewToggle.tap()
    const undo = () =>
      page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
    await undo()
    await expect(reminderLabel).toHaveCount(0)
    await expect(contact).toHaveAccessibleName('Contact email')
    await undo()
    await expect(emailLabel).toHaveCount(0)
    await expect(contact).not.toHaveAttribute('id')
    await openReview()
    await expect(labels).toHaveAccessibleDescription('Form fields that need a label: 2')
    expect(errors).toEqual([])
  })

  test('按鈕名稱檢查保留圖示、支援逐筆復原與返回裝置篩選', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          { id: 'desktop', type: 'button', name: 'Desktop control', hiddenOn: ['mobile'] },
          {
            id: 'submit',
            type: 'button',
            name: 'Registration control',
            hiddenOn: ['desktop', 'tablet'],
          },
          {
            id: 'details',
            type: 'button',
            name: 'Details control',
            children: [
              {
                id: 'symbol',
                type: 'text',
                tagName: 'span',
                content: '+',
                attributes: { 'aria-hidden': 'true' },
              },
            ],
          },
          { id: 'named', type: 'button', content: 'Cancel' },
        ],
      })
    })
    await page.getByRole('button', { name: 'Search commands', exact: true }).tap()
    await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
    await page.getByRole('option', { name: 'Review page', exact: true }).tap()
    const overview = page.getByRole('dialog', { name: 'Review page', exact: true })
    const names = button(overview, 'Button names')
    await expect(names).toHaveAccessibleDescription('Buttons that need a name: 3')
    await overview.getByRole('combobox', { name: 'Review device' }).selectOption('mobile')
    await expect(names).toHaveAccessibleDescription('Buttons that need a name: 2')
    await names.tap()
    const dialog = page.getByRole('dialog', { name: 'Review button names' })
    const search = dialog.getByRole('searchbox', { name: 'Search buttons to review' })
    const affected = dialog.getByRole('combobox', { name: 'Affected device' })
    const details = dialog.locator('[data-button-name-id=details]')
    await expect(affected).toHaveValue('mobile')
    await expect(dialog.locator('[data-button-name-id]')).toHaveCount(2)
    await dialog.locator('[data-button-name-id=submit]').tap()
    await dialog.getByRole('textbox', { name: 'Visible button text' }).fill('Send registration')
    await button(dialog, 'Apply and continue').tap()
    const field = dialog.getByRole('textbox', { name: 'Accessible name', exact: true })
    await expect(field).toBeFocused()
    await expect(field).toHaveAccessibleDescription(/Details control/)
    if (info.project.name === 'chromium') {
      await info.attach('sdk-button-name-320', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    }
    await field.fill('Show session details')
    await button(dialog, 'Apply name').tap()
    await expect(dialog.getByRole('status')).toContainText('Button name updated.')
    await button(dialog, 'Close').tap()
    await expect(names).toHaveAccessibleDescription('Buttons that need a name: 0')
    const canvas = page.frameLocator('.sigil-canvas-iframe')
    const iconButton = canvas.locator('[data-sigil-id=details]')
    await expect(iconButton).toHaveAccessibleName('Show session details')
    await expect(iconButton.locator('span')).toHaveText('+')
    const engineUndo = () =>
      page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
    await engineUndo()
    await expect(iconButton).not.toHaveAttribute('aria-label')
    await expect(canvas.locator('[data-sigil-id=submit]')).toHaveText('Send registration')
    await expect(names).toHaveAccessibleDescription('Buttons that need a name: 1')
    await names.tap()
    await search.fill('Details')
    await details.tap()
    await button(dialog, 'Show on canvas').tap()
    await expect(iconButton).toHaveAttribute('data-sigil-selected', '1')
    await page.getByRole('button', { name: 'Return to button name review', exact: true }).tap()
    await expect(field).toBeFocused()
    await button(dialog, 'Back to list').tap()
    await expect(search).toHaveValue('Details')
    await expect(affected).toHaveValue('mobile')
    await expect(details).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('從文字連結接續圖片連結，保留裝置篩選與末筆提示', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'desk',
            name: 'Desktop entrance',
            type: 'text',
            tagName: 'a',
            attributes: { href: 'https://example.com/desk' },
            hiddenOn: ['mobile'],
          },
          {
            id: 'entry',
            name: 'Workshop entry',
            type: 'text',
            tagName: 'a',
            attributes: { href: 'https://example.com/entry' },
            hiddenOn: ['desktop', 'tablet'],
          },
          {
            id: 'room',
            name: 'Locked room',
            type: 'text',
            tagName: 'a',
            attributes: { href: 'https://example.com/room' },
            locked: true,
          },
          {
            id: 'map',
            name: 'Venue map',
            type: 'text',
            tagName: 'a',
            attributes: { href: 'https://example.com/map' },
            children: [
              {
                id: 'photo',
                type: 'image',
                attributes: { alt: '', src: 'https://placehold.co/200x120.svg' },
              },
            ],
          },
        ],
      })
    })
    await page.getByRole('button', { name: 'Search commands', exact: true }).tap()
    await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
    await page.getByRole('option', { name: 'Review page', exact: true }).tap()
    const review = page.getByRole('dialog', { name: 'Review page', exact: true })
    const names = button(review, 'Link names')
    await names.tap()
    const picker = page.getByRole('dialog', { name: 'Review link names', exact: true })
    const device = picker.getByRole('combobox', { name: 'Affected device' })
    await device.selectOption('mobile')
    const size = (await device.boundingBox())!
    expect(size.height).toBeGreaterThanOrEqual(44)
    await expect(picker.locator('[data-link-name-id=desk]')).toHaveCount(0)
    await picker.locator('[data-link-name-id=entry]').tap()
    await picker.getByRole('textbox', { name: 'Visible link text' }).fill('Open the workshop')
    const next = button(picker, 'Apply and continue')
    const nextBounds = (await next.boundingBox())!
    const applyBounds = (await button(picker, 'Apply name').boundingBox())!
    expect(nextBounds.height).toBeGreaterThanOrEqual(44)
    expect(nextBounds.y).toBe(applyBounds.y)
    expect(nextBounds.y + nextBounds.height).toBeLessThanOrEqual(568)
    if (info.project.name === 'chromium')
      await info.attach('sdk-link-name-continue', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await next.tap()
    const name = picker.getByRole('textbox', { name: 'Accessible name', exact: true })
    await expect(name).toBeFocused()
    await expect(name).toHaveAccessibleDescription(/Venue map/)
    await expect(next).toBeHidden()
    await name.fill('View the venue map')
    await button(picker, 'Apply name').tap()
    await expect(device).toHaveValue('mobile')
    await expect(picker.locator('[data-link-name-id]')).toHaveCount(1)
    await expect(picker.locator('[data-link-name-id=room]')).toBeVisible()
    await button(picker, 'Close').tap()
    await expect(names).toHaveAccessibleDescription('Links that need a name: 2')
    const canvas = page.frameLocator('.sigil-canvas-iframe')
    await expect(canvas.locator('[data-sigil-id=entry]')).toHaveText('Open the workshop')
    await expect(canvas.locator('[data-sigil-id=map]')).toHaveAttribute(
      'aria-label',
      'View the venue map',
    )
    await expect(canvas.locator('[data-sigil-id=photo]')).toHaveAttribute('alt', '')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

  test('圖片連結可補上無障礙名稱，復原後仍能到畫布核對', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          {
            id: 'venue',
            type: 'text',
            tagName: 'a',
            attributes: { href: 'https://example.com/venue' },
            children: [
              {
                id: 'map-image',
                type: 'image',
                attributes: { alt: '', src: 'https://placehold.co/200x120.svg' },
              },
            ],
          },
        ],
      })
    })
    await page.getByRole('button', { name: 'Search commands', exact: true }).tap()
    await page.getByRole('combobox', { name: 'Search commands' }).fill('Review page')
    await page.getByRole('option', { name: 'Review page', exact: true }).tap()
    const overview = page.getByRole('dialog', { name: 'Review page', exact: true })
    const names = button(overview, 'Link names')
    await expect(names).toHaveAccessibleDescription('Links that need a name: 1')
    const dialog = page.getByRole('dialog', { name: 'Review link names' })
    const venueRow = dialog.locator('[data-link-name-id=venue]')
    await names.tap()
    await venueRow.tap()
    const field = dialog.getByRole('textbox', { name: 'Accessible name', exact: true })
    await expect(field).toBeFocused()
    await field.fill('View the venue map')
    if (info.project.name === 'chromium')
      await info.attach('sdk-link-name-320', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await button(dialog, 'Apply name').tap()
    await expect(dialog.getByRole('status')).toContainText('Link name updated.')
    await button(dialog, 'Close').tap()
    await expect(names).toHaveAccessibleDescription('Links that need a name: 0')
    const canvas = page.frameLocator('.sigil-canvas-iframe')
    const link = canvas.locator('[data-sigil-id=venue]')
    await expect(canvas.getByRole('link', { name: 'View the venue map' })).toHaveAttribute(
      'href',
      'https://example.com/venue',
    )
    await expect(link.locator('img')).toHaveAttribute('alt', '')
    await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo())
    await expect(link).not.toHaveAttribute('aria-label')
    await expect(names).toHaveAccessibleDescription('Links that need a name: 1')
    await names.tap()
    const search = dialog.getByRole('searchbox', { name: 'Search links to review' })
    await search.fill('venue')
    await venueRow.tap()
    await button(dialog, 'Show on canvas').tap()
    await expect(dialog).toBeHidden()
    await expect(overview).toBeHidden()
    await expect(link).toHaveAttribute('data-sigil-selected', '1')
    await expect(page.getByRole('toolbar', { name: 'Component actions' })).toBeFocused()
    const back = page.getByRole('button', { name: 'Return to link name review' })
    const bounds = (await back.boundingBox())!
    expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
    if (info.project.name === 'chromium')
      await info.attach('sdk-return-link-name-review', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    await back.tap()
    await expect(field).toBeFocused()
    await button(dialog, 'Back to list').tap()
    await expect(search).toHaveValue('venue')
    await expect(venueRow).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })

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
    initial.root.children!.splice(2, 0, {
      id: 'materials',
      type: 'text',
      tagName: 'h3',
      content: 'Materials',
      hiddenOn: ['desktop', 'tablet'],
    })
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
    await expect(headings).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium') {
      await info.attach('sdk-page-review-320', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    }
    for (const control of await review.getByRole('button').all()) {
      await control.scrollIntoViewIfNeeded()
      await expect(control).toBeInViewport({ ratio: 1 })
      const bounds = (await control.boundingBox())!
      expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44)
    }
    await headings.tap()
    const headingReview = page.getByRole('dialog', { name: 'Review heading levels' })
    await expect(headingReview.getByRole('combobox', { name: 'Review device' })).toHaveValue(
      'mobile',
    )
    await headingReview.locator('[data-heading-review-id=check-in]').tap()
    const outline = headingReview.locator('.sigil-heading-review-outline')
    const summary = outline.locator('summary')
    await expect(summary).toHaveText('Heading outline preview')
    await summary.tap()
    const outlineDevice = outline.getByRole('combobox', { name: 'Preview device' })
    const before = button(outline, 'Before')
    const after = button(outline, 'After')
    const current = outline.locator('[aria-current=true]')
    const following = outline.locator('[data-heading-outline-id=materials]')
    const followingIndent = () =>
      following.evaluate((row) => Number.parseFloat(getComputedStyle(row).paddingInlineStart))
    await expect(outlineDevice).toHaveValue('mobile')
    await expect(after).toHaveAttribute('aria-pressed', 'true')
    await expect(current.locator('small')).toHaveText('H2')
    await expect(current).toBeInViewport({ ratio: 1 })
    const afterIndent = await followingIndent()
    await before.tap()
    await expect(current.locator('small')).toHaveText('H3')
    expect(await followingIndent()).toBeLessThan(afterIndent)
    await outlineDevice.selectOption('desktop')
    await expect(current).toHaveCount(0)
    await expect(outline).toContainText('The selected heading is hidden on this device.')
    await outlineDevice.selectOption('mobile')
    await expect(before).toHaveAttribute('aria-pressed', 'true')
    await after.tap()
    await expect(current.locator('small')).toHaveText('H2')
    await expect(following).toBeInViewport({ ratio: 1 })
    await expect(outline).toContainText('H1 Weekend workshop')
    const authoredBeforeApply = await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      return engine.getTree().children?.find((node) => node.id === 'check-in')?.tagName
    })
    expect(authoredBeforeApply).toBe('h3')
    if (info.project.name === 'chromium') {
      await info.attach('heading-outline-preview-320', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      })
    }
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
    const imageSearch = imageReview.getByRole('searchbox', { name: 'Search images' })
    const description = imageReview.getByRole('textbox', { name: 'Alternative text' })
    await imageSearch.fill('poster')
    await description.fill('Poster with the full program')
    await button(imageReview, 'Show on canvas').tap()
    await expect(review).toBeHidden()
    await expect(imageReview).toBeHidden()
    await expect(
      page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id=poster]'),
    ).toHaveAttribute('data-sigil-selected', '1')
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      const image = engine.getTree().children?.find((node) => node.id === 'poster')
      engine.update('poster', { attributes: { ...image?.attributes, alt: 'Updated poster' } })
      engine.select('title')
    })
    await button(page.locator('body'), 'Back to image review').tap()
    await expect(imageReview).toBeVisible()
    await expect(imageSearch).toHaveValue('poster')
    await expect(description).toHaveValue('Poster with the full program')
    await expect(description).toHaveAttribute('readonly', '')
    await expect(button(imageReview, 'Apply description')).toBeDisabled()
    await expect(imageReview.getByRole('status')).toContainText('Your draft is still here')
    await button(imageReview, 'Load current description').tap()
    await expect(description).toHaveValue('Updated poster')
    await button(imageReview, 'Done').tap()
    await expect(button(review, 'Image alternative text')).toBeFocused()
    expect(errors).toEqual([])
  })
})
