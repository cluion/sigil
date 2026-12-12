import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import { findNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'
import { handoutTitle, headingPage, sessionTitle } from './support/heading-levels.js'

for (const touch of [false, true]) {
  test.describe(touch ? '手機工作坊講義校稿' : '鍵盤工作坊講義校稿', () => {
    test.use({
      viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('從大綱修正只在手機跳級的原生標題，復原後重做、存檔並離線閱讀', async ({
      page,
      browser,
    }, info) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      const key = 'heading-rank-' + (touch ? 'touch' : 'keyboard')
      await seedEditorPage(page, key, headingPage)
      const read = () =>
        page.request.get('/sigil/pages/' + key).then((r) => r.json()) as Promise<{
          doc: SigilDoc
          revision: number
        }>
      const expected = (await read()).doc
      const use = async (control: Locator) => {
        await expect(control).toBeVisible()
        await expect(control).toBeEnabled()
        if (touch) await control.tap()
        else await control.press('Enter')
      }
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const tool = async (name: string) => {
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const heading = frame.locator('#inking')
      const checkHeading = async (tag: string) => {
        await expect(frame.locator(tag + '#inking')).toHaveText(sessionTitle)
        await expect(heading.locator('em')).toHaveText('示範')
        await expect(heading).toHaveClass(/session-title/)
        await expect(heading).toHaveAttribute('data-session', 'inking')
      }
      const drawer = page.locator('[data-compact-panel="settings"]')
      const showOutline = async () => {
        const tab = button('標題大綱')
        if (touch && !(await tab.isVisible())) await use(button('圖層／設定'))
        if ((await tab.getAttribute('aria-pressed')) !== 'true') await use(tab)
      }
      const closeDrawer = async () => {
        if (
          touch &&
          (await drawer.getByRole('button', { name: '關閉面板', exact: true }).isVisible())
        )
          await use(drawer.getByRole('button', { name: '關閉面板', exact: true }))
      }
      await showOutline()
      const outline = page.locator('.sigil-heading-outline')
      const query = outline.getByRole('searchbox', { name: '搜尋標題', exact: true })
      await query.fill('手刷')
      const trigger = outline.getByRole('button', { name: '檢查標題層級', exact: true })
      await use(trigger)
      const dialog = page.getByRole('dialog', { name: '檢查標題層級', exact: true })
      const device = dialog.locator('[data-heading-review-device]')
      const issue = dialog.locator('[data-heading-review-id="inking-title"]')
      const level = dialog.locator('[data-heading-review-level]')
      const action = (id: string) => dialog.locator('[data-heading-review-action="' + id + '"]')
      for (const valid of ['desktop', 'tablet']) {
        await device.selectOption(valid)
        await expect(issue).toHaveCount(0)
        await expect(dialog).toContainText('這個裝置上可辨識的標題層級連續。')
      }
      await device.selectOption('mobile')
      await expect(issue).toContainText(sessionTitle)
      await use(issue)
      await expect(dialog.getByRole('heading', { name: '手機標題順序', exact: true })).toBeVisible()
      await expect(dialog).toContainText(handoutTitle)
      await expect(dialog).toContainText('H1')
      await expect(dialog).toContainText(sessionTitle)
      await expect(level).toHaveValue('2')
      await level.selectOption('4')
      await checkHeading('h3')
      await level.selectOption('2')
      await checkHeading('h3')
      const apply = action('apply')
      await apply.scrollIntoViewIfNeeded()
      const control = await apply.evaluate((el) => {
        const box = el.getBoundingClientRect(),
          d = el.closest('dialog')!,
          bounds = d.getBoundingClientRect()
        return {
          width: box.width,
          height: box.height,
          hit: el.contains(
            document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
          ),
          overflow: d.scrollWidth - d.clientWidth,
          inDialog: box.y >= bounds.y && box.bottom <= bounds.bottom + 1,
        }
      })
      expect(control.overflow).toBe(0)
      expect(control.hit).toBe(true)
      expect(control.inDialog).toBe(true)
      if (touch) expect(control.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium')
        await info.attach('heading-review-' + (touch ? 'mobile' : 'desktop'), {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await use(apply)
      await checkHeading('h2')
      await use(action('undo'))
      await checkHeading('h3')
      await use(action('close'))
      await expect(dialog).toHaveCount(0)
      await expect(trigger).toBeFocused()
      await expect(query).toHaveValue('手刷')
      await expect(
        outline.getByRole('button', { name: 'H3 ' + sessionTitle, exact: true }),
      ).toBeVisible()
      await closeDrawer()
      await tool('重做')
      await checkHeading('h2')
      await showOutline()
      await expect(
        outline.getByRole('button', { name: 'H2 ' + sessionTitle, exact: true }),
      ).toBeVisible()
      await use(trigger)
      await device.selectOption('mobile')
      await expect(issue).toHaveCount(0)
      await expect(dialog).toContainText('這個裝置上可辨識的標題層級連續。')
      await use(action('close'))
      await closeDrawer()
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      const saved = await read()
      expect(saved.revision).toBe(2)
      findNode(expected.root, 'inking-title')!.tagName = 'h2'
      expect(saved.doc.root).toEqual(expected.root)
      await page.reload()
      await checkHeading('h2')
      await expect(button('存檔')).toBeDisabled()
      await tool('匯出')
      const downloading = page.waitForEvent('download')
      await use(
        page
          .getByRole('dialog', { name: '匯出 HTML' })
          .getByRole('button', { name: '下載 .html', exact: true }),
      )
      const file = info.outputPath('workshop-handout.html')
      await (await downloading).saveAs(file)
      if (info.project.name === 'chromium' && !touch)
        await info.attach('heading-handout', { contentType: 'text/html', path: file })
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
        viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
        hasTouch: touch,
      })
      const requests: string[] = []
      try {
        await offline.route(/^https?:/, (route) => {
          requests.push(route.request().url())
          return route.abort()
        })
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(file).href)
        await offline.setOffline(true)
        const headingLevels = async (width: number) => {
          await reader.setViewportSize({ width, height: 900 })
          return reader.getByRole('heading').allTextContents()
        }
        expect(await headingLevels(1024)).toEqual([
          handoutTitle,
          '現場示範',
          sessionTitle,
          '材料與工具',
        ])
        expect(await headingLevels(320)).toEqual([handoutTitle, sessionTitle, '材料與工具'])
        await expect(
          reader.getByRole('heading', { level: 2, name: sessionTitle, exact: true }),
        ).toHaveAttribute('data-session', 'inking')
        await expect(reader.locator('h2#inking.session-title > em')).toHaveText('示範')
        await expect(reader.locator('header#class-intro > h1#page-title')).toHaveText(handoutTitle)
        await expect(reader.locator('img')).toHaveAttribute('src', /^data:image\/webp;base64,/)
        await reader.setViewportSize(
          touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
        )
        if (info.project.name === 'chromium')
          await info.attach('heading-reader-' + (touch ? 'mobile' : 'desktop'), {
            contentType: 'image/png',
            body: await reader.screenshot({ animations: 'disabled' }),
          })
        await use(reader.getByRole('link', { name: '跳到手刷示範', exact: true }))
        await expect(reader.locator(':target')).toHaveAttribute('id', 'inking')
        await expect(reader.locator(':target')).toBeInViewport()
      } finally {
        await offline.close()
      }
      expect(requests).toEqual([])
      expect(errors).toEqual([])
      await info.attach('heading-workflow', {
        contentType: 'application/json',
        body: JSON.stringify({
          touch,
          revision: saved.revision,
          issueOn: ['mobile'],
          fixed: 'H3 → H2',
          outlineFocusAndFilterRestored: true,
          undoRedo: true,
          inlineEmphasisPreserved: true,
          offlineRequests: requests.length,
          linkTarget: 'inking',
          control,
        }),
      })
    })
  })
}

test('用所屬區段辨認同名標題，取消會影響其他裝置後續小節的修改', async ({ page }, info) => {
  const doc = structuredClone(headingPage)
  const programme = findNode(doc.root, 'programme')!
  const heading = programme.children!.findIndex((n) => n.id === 'inking-title')
  programme.children!.splice(heading + 1, 0, {
    id: 'advanced-inking',
    type: 'text',
    tagName: 'h4',
    content: '雙色漸層的細部處理',
    hiddenOn: ['mobile'],
  })
  doc.root.children!.push({
    id: 'family-studio',
    type: 'section',
    tagName: 'section',
    name: '親子教室',
    children: [
      { id: 'family-course', type: 'text', tagName: 'h1', content: '親子小教室' },
      {
        id: 'family-inking',
        type: 'text',
        tagName: 'h3',
        content: sessionTitle,
        hiddenOn: ['desktop', 'tablet'],
      },
    ],
  })
  const key = 'heading-rank-impact'
  await seedEditorPage(page, key, doc)
  await page.getByRole('button', { name: '標題大綱', exact: true }).press('Enter')
  const trigger = page.getByRole('button', { name: '檢查標題層級', exact: true })
  await trigger.press('Enter')
  const review = page.getByRole('dialog', { name: '檢查標題層級', exact: true })
  await review.locator('[data-heading-review-device]').selectOption('mobile')
  const search = review.locator('[data-heading-review-search]')
  await search.fill(sessionTitle)
  const rows = review.locator('[data-heading-review-id]')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText('課堂流程')
  await expect(rows.nth(1)).toContainText('親子教室')
  await search.fill('課堂流程')
  await expect(rows).toHaveCount(1)
  await expect(rows).toHaveAttribute('data-heading-review-id', 'inking-title')
  await rows.press('Enter')
  const impact = review.locator('[data-heading-review-impact]')
  await expect(impact).toContainText('雙色漸層的細部處理')
  await expect(impact).toContainText('H4')
  await expect(impact).toContainText('桌面')
  await expect(impact).toContainText('平板')
  const level = review.locator('[data-heading-review-level]')
  await level.selectOption('4')
  await expect(impact).toBeHidden()
  await level.selectOption('2')
  await expect(impact).toContainText('雙色漸層的細部處理')
  if (info.project.name === 'chromium')
    await info.attach('heading-impact-desktop', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await review.press('Escape')
  await expect(trigger).toBeFocused()
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  await expect(frame.locator('h3#inking')).toHaveText(sessionTitle)
  await expect(frame.locator('h4[data-sigil-id=advanced-inking]')).toHaveText('雙色漸層的細部處理')
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  const persisted = await page.request.get('/sigil/pages/' + key).then((r) => r.json())
  expect(persisted.revision).toBe(1)
  expect(persisted.doc.root).toEqual(doc.root)
  await info.attach('heading-impact', {
    contentType: 'application/json',
    body: JSON.stringify({
      sameTitleResults: 2,
      matchedSection: '課堂流程',
      previewedDevices: ['desktop', 'tablet'],
      affectedHeading: '雙色漸層的細部處理',
      revisionAfterCancel: persisted.revision,
    }),
  })
})
