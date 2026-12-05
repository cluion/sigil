import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import { findNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'
import { handoutTitle, headingPage, sessionTitle } from './support/heading-levels.js'

const contentsTitle = '版畫課講義目錄'
const materialTitle = '材料與工具'
const tabletSession = '現場示範（投影版）'
const revisedDate = '週六 09:30 報到 · 一樓印刷工房'
const targetIds = ['wide-session-title', 'inking-title', 'materials', 'family-materials']

function handout() {
  const doc = structuredClone(headingPage)
  delete findNode(doc.root, 'materials')!.attributes
  findNode(doc.root, 'wide-session-title')!.children = [
    {
      id: 'projection',
      type: 'text',
      tagName: 'span',
      content: '（投影版）',
      hiddenOn: ['desktop', 'mobile'],
    },
  ]
  doc.root.children!.push({
    id: 'family-room',
    type: 'section',
    tagName: 'section',
    name: '親子教室',
    children: [
      { id: 'family-materials', type: 'text', tagName: 'h2', content: materialTitle },
      { id: 'family-note', type: 'text', tagName: 'p', content: '親子組請到窗邊工作桌領取紙張。' },
    ],
  })
  return doc
}

async function inspectPrimaryAction(button: Locator) {
  await expect(button).toBeVisible()
  await expect(button).toBeEnabled()
  const appearance = await button.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    const style = getComputedStyle(el)
    return {
      width: rect.width,
      height: rect.height,
      foreground: style.color,
      background: style.backgroundColor,
      hit: el.contains(
        document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2),
      ),
    }
  })
  function luminance(color: string) {
    const match = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(color)
    if (!match) throw new Error('Expected an opaque RGB button color, got ' + color)
    const [r, g, b] = match.slice(1).map((value) => {
      const channel = Number(value) / 255
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  }
  const fg = luminance(appearance.foreground)
  const bg = luminance(appearance.background)
  const contrast = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)
  expect(appearance.hit).toBe(true)
  expect(Math.min(appearance.width, appearance.height)).toBeGreaterThanOrEqual(44)
  expect(contrast).toBeGreaterThanOrEqual(4.5)
  return { ...appearance, contrast }
}

for (const touch of [false, true]) {
  test.describe(touch ? '觸控製作講義目錄' : '鍵盤製作講義目錄', () => {
    const viewport = touch ? { width: 320, height: 700 } : { width: 1440, height: 900 }
    const colorScheme = touch ? 'dark' : 'light'
    test.use({ viewport, hasTouch: touch, colorScheme })

    test('用大綱產生有連結的講義目錄，保留編輯並在離線成品跳到各章節', async ({
      page,
      browser,
    }, info) => {
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      const key = touch ? 'toc-handout-touch' : 'toc-handout-keyboard'
      await seedEditorPage(page, key, handout())
      const read = () =>
        page.request.get('/sigil/pages/' + key).then((r) => r.json()) as Promise<{
          revision: number
          doc: SigilDoc
        }>
      const before = (await read()).doc
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const canvasNode = (id: string) => frame.locator('[data-sigil-id="' + id + '"]')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const use = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const tool = async (name: string) => {
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const date = canvasNode('date')
      if (touch) {
        await date.scrollIntoViewIfNeeded()
        const rect = (await date.boundingBox())!
        await page.touchscreen.tap(rect.x + 5, rect.y + rect.height / 2)
      } else {
        for (const id of ['handout', 'masthead']) {
          const row = page.locator('[role=treeitem][data-layer-id="' + id + '"]')
          if ((await row.getAttribute('aria-expanded')) === 'false') await row.press('ArrowRight')
        }
        await page.locator('[role=treeitem][data-layer-id="date"]').press('Enter')
      }
      await expect(date).toHaveAttribute('data-sigil-selected', '1')
      await use(
        page
          .getByRole('toolbar', { name: '元件操作', exact: true })
          .getByRole('button', { name: '編輯文字', exact: true }),
      )
      await frame.locator('[contenteditable=true]').fill(revisedDate)
      await use(
        page
          .getByRole('group', { name: '正在編輯文字' })
          .getByRole('button', { name: '完成編輯', exact: true }),
      )
      await expect(date).toHaveText(revisedDate)

      if (touch && !(await button('標題大綱').isVisible())) await use(button('圖層／設定'))
      await use(button('標題大綱'))
      const outline = page.locator('.sigil-heading-outline')
      const entry = outline.getByRole('button', { name: '插入頁面目錄', exact: true })
      await use(entry)
      const dialog = page.getByRole('dialog', { name: '插入頁面目錄', exact: true })
      const action = (id: string) => dialog.locator('[data-toc-action="' + id + '"]')
      const search = dialog.locator('[data-toc-search]')
      const title = dialog.locator('[data-toc-title]')
      const pick = (id: string) => dialog.locator('input[data-toc-id="' + id + '"]')
      const change = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      const preview = (id: string) => dialog.locator('[data-toc-entry="' + id + '"]')
      for (const id of ['wide-session-title', 'materials', 'family-materials'])
        await expect(pick(id)).toBeChecked()
      await expect(pick('course-title')).not.toBeChecked()
      await expect(pick('inking-title')).not.toBeChecked()
      await title.fill(contentsTitle)
      await search.fill(materialTitle)
      await expect(dialog.locator('[data-toc-id]')).toHaveCount(2)
      await search.fill('親子教室')
      await expect(dialog.locator('[data-toc-id]')).toHaveCount(1)
      await change(pick('family-materials'))
      await search.fill(sessionTitle)
      await change(pick('inking-title'))
      await search.fill('')
      await expect(pick('family-materials')).not.toBeChecked()
      await expect(pick('inking-title')).toBeChecked()
      expect(await dialog.evaluate((el) => el.classList.contains('sigil-theme-dark'))).toBe(touch)
      const previewButton = await inspectPrimaryAction(action('preview'))
      await use(action('preview'))
      await expect(preview('inking-title')).toContainText('#inking')
      await expect(preview('family-materials')).toHaveCount(0)
      await expect(frame.locator('nav')).toHaveCount(0)
      await expect(canvasNode('materials')).not.toHaveAttribute('id', /.+/)
      await use(action('back'))
      await expect(title).toHaveValue(contentsTitle)
      await expect(pick('inking-title')).toBeChecked()
      await change(pick('family-materials'))
      await use(action('preview'))
      await expect(dialog.locator('[data-toc-entry]')).toHaveCount(4)
      for (const [index, id] of targetIds.entries())
        await expect(dialog.locator('[data-toc-entry]').nth(index)).toHaveAttribute(
          'data-toc-entry',
          id,
        )
      for (const [id, suffix] of [
        ['materials', ''],
        ['family-materials', '-2'],
      ] as const) {
        const row = preview(id)
        const fragment = row.locator('[data-toc-fragment]')
        const disclosure = row.locator('summary')
        const readable = '#' + materialTitle + suffix
        await expect(disclosure).toHaveText(readable)
        await expect(fragment).toBeHidden()
        await disclosure.scrollIntoViewIfNeeded()
        expect((await disclosure.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        await use(disclosure)
        await expect(fragment).toBeVisible()
        await expect(fragment).toHaveText('#' + encodeURIComponent(materialTitle) + suffix)
        if (touch && !suffix && info.project.name === 'chromium')
          await info.attach('contents-fragment-mobile', {
            contentType: 'image/png',
            body: await page.screenshot({ animations: 'disabled' }),
          })
        await use(disclosure)
        await expect(fragment).toBeHidden()
        await expect(disclosure).toHaveText(readable)
      }
      const sessionPreview = preview('wide-session-title')
      await expect(sessionPreview.getByText('桌面 · 現場示範', { exact: true })).toBeVisible()
      await expect(
        sessionPreview.getByText('平板 · ' + tabletSession, { exact: true }),
      ).toBeVisible()
      await expect(dialog.locator('[data-toc-summary]')).toContainText('2')
      // The two private layer names help authors choose public labels for identical headings.
      const aliases = new Map([
        ['materials', '成人工房材料'],
        ['family-materials', '親子場材料'],
      ])
      for (const [id, publicLabel] of aliases) {
        const row = preview(id)
        await expect(row.locator('strong')).toHaveText(materialTitle)
        await expect(row).toContainText(id === 'materials' ? '課堂流程' : '親子教室')
        await use(row.locator('[data-toc-edit-label]'))
        await row.locator('[data-toc-link-label]').fill(publicLabel)
        await use(action('save-label'))
        await expect(row.locator('strong')).toHaveText(publicLabel)
      }
      await use(action('back'))
      await expect(pick('family-materials')).toBeChecked()
      await use(action('preview'))
      for (const [id, publicLabel] of aliases)
        await expect(preview(id).locator('strong')).toHaveText(publicLabel)
      const insert = action('insert')
      const insertButton = await inspectPrimaryAction(insert)
      const geometry = await dialog.evaluate((el) => ({
        overflow: el.scrollWidth - el.clientWidth,
        pageOverflow: document.documentElement.scrollWidth - innerWidth,
      }))
      expect(geometry.overflow).toBe(0)
      expect(geometry.pageOverflow).toBe(0)
      if (info.project.name === 'chromium')
        await info.attach('contents-preview-' + (touch ? 'mobile' : 'desktop'), {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await use(insert)
      await expect(dialog).toHaveCount(0)
      const nav = frame.locator('nav[aria-label="' + contentsTitle + '"]')
      await expect(nav).toHaveCount(1)
      await expect(nav).toHaveAttribute('data-sigil-selected', '1')
      await expect(nav.locator('a')).toHaveCount(4)
      await expect(nav.locator('a').first().locator('span')).toHaveText(['現場示範', tabletSession])
      const links = await nav.locator('a').evaluateAll((nodes) =>
        nodes.map((a) => ({
          title: (a.firstElementChild ?? a).textContent,
          href: a.getAttribute('href')!,
        })),
      )
      expect(links.map((l) => l.title)).toEqual([
        '現場示範',
        sessionTitle,
        '成人工房材料',
        '親子場材料',
      ])
      expect(links.slice(0, 2).map((l) => l.href)).toEqual(['#programme-heading', '#inking'])
      await expect(nav).not.toContainText('課堂流程')
      await expect(nav).not.toContainText('親子教室')
      const ids = await Promise.all(targetIds.map((id) => canvasNode(id).getAttribute('id')))
      expect(ids.every(Boolean)).toBe(true)
      expect(new Set(ids).size).toBe(4)
      expect(links.map((l) => decodeURIComponent(l.href.slice(1)))).toEqual(ids)
      const selectedNav = await nav.getAttribute('data-sigil-id')
      const drawer = page.locator('[data-compact-panel="settings"]')
      if (
        touch &&
        (await drawer.getByRole('button', { name: '關閉面板', exact: true }).isVisible())
      )
        await use(drawer.getByRole('button', { name: '關閉面板', exact: true }))
      await tool('復原')
      await expect(nav).toHaveCount(0)
      await expect(canvasNode('materials')).not.toHaveAttribute('id', /.+/)
      await expect(canvasNode('family-materials')).not.toHaveAttribute('id', /.+/)
      await expect(canvasNode('inking-title')).toHaveAttribute('id', 'inking')
      await expect(date).toHaveText(revisedDate)
      await tool('重做')
      await expect(nav).toHaveAttribute('data-sigil-id', selectedNav!)
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      const saved = await read()
      expect(saved.revision).toBe(2)
      const withoutNav = structuredClone(saved.doc.root)
      expect(withoutNav.children?.map((n) => n.id)).toEqual([
        'masthead',
        selectedNav,
        'programme',
        'family-room',
      ])
      withoutNav.children = withoutNav.children!.filter((n) => n.id !== selectedNav)
      const expected = structuredClone(before.root)
      findNode(expected, 'date')!.content = revisedDate
      for (const [i, id] of targetIds.entries())
        findNode(expected, id)!.attributes = { ...findNode(expected, id)!.attributes, id: ids[i]! }
      expect(withoutNav).toEqual(expected)
      await page.reload()
      await expect(nav.locator('a')).toHaveCount(4)
      await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
      await expect(canvasNode('inking-title').locator('em')).toHaveText('示範')
      await tool('匯出')
      const downloading = page.waitForEvent('download')
      await use(
        page
          .getByRole('dialog', { name: '匯出 HTML' })
          .getByRole('button', { name: '下載 .html', exact: true }),
      )
      const file = info.outputPath('woodcut-handout.html')
      await (await downloading).saveAs(file)
      if (info.project.name === 'chromium' && !touch)
        await info.attach('contents-handout', { contentType: 'text/html', path: file })
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
        viewport,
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
        const navigation = reader.getByRole('navigation', { name: contentsTitle, exact: true })
        await expect(navigation).toBeVisible()
        await expect(navigation.getByText(contentsTitle, { exact: true })).toBeVisible()
        await expect(navigation.getByRole('list').first()).toBeVisible()
        await expect(reader.getByRole('heading', { name: handoutTitle })).toBeVisible()
        await expect(reader.locator('img')).toHaveAttribute('src', /^data:image\/webp;base64,/)
        await expect(reader.getByText(revisedDate, { exact: true })).toBeVisible()
        await expect(navigation.getByRole('link')).toHaveCount(touch ? 3 : 4)
        const readerControls = await navigation.getByRole('link').evaluateAll((nodes) =>
          nodes.map((node) => ({
            height: node.getBoundingClientRect().height,
            left: node.getBoundingClientRect().left,
            right: node.getBoundingClientRect().right,
          })),
        )
        for (const control of readerControls) {
          expect(control.height).toBeGreaterThanOrEqual(44)
          expect(control.left).toBeGreaterThanOrEqual(0)
          expect(control.right).toBeLessThanOrEqual(viewport.width)
        }
        if (info.project.name === 'chromium')
          await info.attach('contents-reader-' + (touch ? 'mobile' : 'desktop'), {
            contentType: 'image/png',
            body: await reader.screenshot({ animations: 'disabled' }),
          })
        for (const [index, id] of targetIds.entries()) {
          if (touch && index === 0) continue
          await use(navigation.locator('a').nth(index))
          const target = reader.locator(':target')
          await expect(target).toHaveAttribute('id', ids[index]!)
          await expect(target).toHaveText(
            id === 'inking-title'
              ? sessionTitle
              : id === 'wide-session-title'
                ? '現場示範'
                : materialTitle,
            { useInnerText: true },
          )
          await expect(target).toBeInViewport()
        }
        await use(reader.getByRole('link', { name: '跳到手刷示範', exact: true }))
        await expect(reader.locator(':target > em')).toHaveText('示範')
        await reader.setViewportSize({ width: touch ? 1280 : 320, height: 700 })
        await expect(navigation.getByRole('link')).toHaveCount(touch ? 4 : 3)
        for (const [width, name] of [
          [1280, '現場示範'],
          [768, tabletSession],
        ] as const) {
          await reader.setViewportSize({ width, height: 700 })
          const session = navigation.getByRole('link', { name, exact: true })
          await expect(session).toBeVisible()
          await use(session)
          await expect(reader.locator(':target')).toHaveAttribute('id', 'programme-heading')
          await expect(reader.locator(':target')).toHaveText(name, { useInnerText: true })
        }
        await reader.setViewportSize({ width: 320, height: 700 })
        await expect(navigation.getByRole('link', { name: /現場示範/ })).toHaveCount(0)
      } finally {
        await offline.close()
      }
      expect(requests).toEqual([])
      expect(errors).toEqual([])
      await info.attach('contents-workflow', {
        contentType: 'application/json',
        body: JSON.stringify({
          touch,
          revision: saved.revision,
          links,
          deviceOnly: 'wide-session-title',
          deviceLabels: { desktop: '現場示範', tablet: tabletSession, mobile: null },
          preservedTitleAndPicture: true,
          singleUndoPreservedDate: revisedDate,
          offlineRequests: requests.length,
          geometry,
          colorScheme,
          previewButton,
          insertButton,
        }),
      })
    })
  })
}

test('取消草擬的頁首目錄會保留原本的章節與頁內連結', async ({ page }, info) => {
  const key = 'toc-cancel'
  const doc = handout()
  await seedEditorPage(page, key, doc)
  const launch = page.getByRole('button', { name: /搜尋指令/ })
  await launch.press('Enter')
  const palette = page.locator('.sigil-command-palette')
  const query = palette.getByRole('combobox')
  await query.fill('插入頁面目錄')
  await expect(palette.getByRole('option', { name: /插入頁面目錄/ })).toHaveCount(1)
  await query.press('Enter')
  const dialog = page.getByRole('dialog', { name: '插入頁面目錄', exact: true })
  await dialog.locator('[data-toc-position]').selectOption('start')
  await dialog.locator('[data-toc-action=preview]').press('Enter')
  await expect(dialog.locator('[data-toc-summary]')).toContainText('頁首')
  await dialog.press('Escape')
  await expect(dialog).toHaveCount(0)
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  await expect(frame.locator('nav')).toHaveCount(0)
  await expect(frame.locator('[data-sigil-id=materials]')).not.toHaveAttribute('id', /.+/)
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  const saved = await page.request.get('/sigil/pages/' + key).then((r) => r.json())
  expect(saved.doc.root).toEqual(doc.root)
  expect(saved.revision).toBe(1)
  await info.attach('contents-cancel', {
    contentType: 'application/json',
    body: JSON.stringify({
      source: 'command-palette',
      position: 'start',
      revision: saved.revision,
    }),
  })
})

test.describe('大型講義頁面目錄', () => {
  test('在宿主容量邊界減少章節，插入後剛好 5,000 個元件可儲存', async ({ page }, info) => {
    const key = 'toc-node-limit'
    const doc: SigilDoc = {
      version: 1,
      meta: { title: '版畫工房館藏導覽' },
      root: {
        id: 'page',
        type: 'section',
        tagName: 'main',
        children: [
          { id: 'name', type: 'text', tagName: 'h1', content: '版畫工房館藏導覽' },
          { id: 'first', type: 'text', tagName: 'h2', content: '製版方法' },
          { id: 'second', type: 'text', tagName: 'h2', content: '版次紀錄' },
        ],
      },
    }
    let size = 4
    while (size < 4995) {
      const notes: typeof doc.root.children = []
      doc.root.children!.push({ id: 'tray-' + size++, type: 'section', children: notes })
      while (size < 4995 && notes.length < 48)
        notes.push({ id: 'record-' + size++, type: 'text', content: '館藏作品紀錄' })
    }
    await seedEditorPage(page, key, doc)
    await page.getByRole('button', { name: '標題大綱', exact: true }).press('Enter')
    await page.getByRole('button', { name: '插入頁面目錄', exact: true }).press('Enter')
    const dialog = page.getByRole('dialog', { name: '插入頁面目錄', exact: true })
    const action = (id: string) => dialog.locator('[data-toc-action="' + id + '"]')
    await action('preview').press('Enter')
    await expect(dialog).toContainText('5,000')
    const frame = page.frameLocator('iframe[title="編輯畫布"]')
    await expect(frame.locator('nav')).toHaveCount(0)
    await expect(frame.locator('[data-sigil-id=first]')).not.toHaveAttribute('id', /.+/)
    const second = dialog.locator('[data-toc-id=second]')
    if (!(await second.isVisible())) await action('back').press('Enter')
    await second.press('Space')
    await action('preview').press('Enter')
    await action('insert').press('Enter')
    await expect(dialog).toHaveCount(0)
    const link = frame.locator('nav a')
    await expect(link).toHaveText('製版方法')
    await expect(frame.locator('[data-sigil-id=second]')).not.toHaveAttribute('id', /.+/)
    const saving = page.waitForResponse(
      (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
    )
    await page.getByRole('button', { name: '存檔', exact: true }).press('Enter')
    expect((await saving).status()).toBe(200)
    const saved = (await page.request.get('/sigil/pages/' + key).then((r) => r.json())) as {
      doc: SigilDoc
      revision: number
    }
    const count = (n: SigilDoc['root']): number =>
      1 + (n.children ?? []).reduce((sum, child) => sum + count(child), 0)
    expect(saved.revision).toBe(2)
    expect(count(saved.doc.root)).toBe(5000)
    await page.reload()
    await expect(link).toHaveText('製版方法')
    await info.attach('contents-capacity', {
      contentType: 'application/json',
      body: JSON.stringify({
        beforeNodes: size,
        originallySelected: 2,
        retriedWith: 1,
        savedNodes: count(saved.doc.root),
        savedRevision: saved.revision,
      }),
    })
  })
})
