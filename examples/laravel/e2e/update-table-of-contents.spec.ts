import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import { findNode, type ComponentNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'
import { headingPage } from './support/heading-levels.js'

const menuTitle = '木刻版畫課堂索引'
const renamed = '備齊版畫紙與滾筒'
const workshop = '工房手刷操作步驟'
const drying = '晾乾與收件'
function menuItem(
  id: string,
  label: string,
  headingId: string,
  fragment: string,
  custom = false,
): ComponentNode {
  return {
    id: id + '-item',
    type: 'section',
    tagName: 'li',
    ...(headingId === 'inking-title' && { style: { 'margin-left': '0.875rem' } }),
    children: [
      {
        id: id + '-link',
        type: 'text',
        tagName: 'a',
        content: label,
        attributes: { href: fragment },
        style: { display: 'block', 'min-height': '44px', color: '#285744' },
        contentsSource: {
          headingId,
          fragment,
          indent: headingId === 'inking-title' ? 1 : 0,
          labels: { desktop: label, tablet: label, mobile: label },
          ...(custom && { custom: true }),
        },
      },
    ],
  }
}
function handout(): SigilDoc {
  const doc = structuredClone(headingPage)
  doc.root.children!.splice(1, 0, {
    id: 'class-menu',
    type: 'section',
    tagName: 'nav',
    name: '工房導覽',
    attributes: { 'aria-label': menuTitle },
    className: 'class-handout-menu',
    style: {
      background: '#f0f4e8',
      color: '#233d2e',
      border: '1px solid #9cae92',
      padding: '16px',
      'border-radius': '8px',
    },
    children: [
      {
        id: 'menu-title',
        type: 'text',
        tagName: 'p',
        content: menuTitle,
        style: { 'font-weight': '700', 'font-size': '20px', margin: '0' },
      },
      {
        id: 'class-list',
        type: 'section',
        tagName: 'ol',
        children: [
          menuItem('demo', workshop, 'inking-title', '#inking', true),
          menuItem('supply', '材料與工具', 'materials', '#materials'),
          menuItem('early', '早場交流', 'early-title', '#early'),
        ],
      },
    ],
  })
  findNode(doc.root, 'programme')!.children!.push(
    {
      id: 'early-title',
      type: 'text',
      tagName: 'h2',
      content: '早場交流',
      attributes: { id: 'early' },
    },
    { id: 'drying-title', type: 'text', tagName: 'h2', content: drying },
    { id: 'drying-note', type: 'text', tagName: 'p', content: '請在西側晾畫架領取完成的作品。' },
  )
  return doc
}
for (const touch of [false, true]) {
  test.describe(touch ? '講義更新．320px 觸控' : '講義更新．桌面鍵盤', () => {
    const viewport = touch ? { width: 320, height: 700 } : { width: 1440, height: 900 }
    test.use({ viewport, hasTouch: touch, colorScheme: touch ? 'dark' : 'light' })
    test('核對章節改名、新增與移除，保留自訂文字並下載可離線跳轉的講義', async ({
      page,
      browser,
    }, info) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      const key = touch ? 'update-contents-touch' : 'update-contents-keys'
      await seedEditorPage(page, key, handout())
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => frame.locator('[data-sigil-id="' + id + '"]')
      const btn = (name: string) => page.getByRole('button', { name, exact: true })
      const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
      const use = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const toggle = (el: Locator) => (touch ? el.tap() : el.press('Space'))
      const read = () =>
        page.request.get('/sigil/pages/' + key).then((r) => r.json()) as Promise<{
          revision: number
          doc: SigilDoc
        }>
      const tool = async (name: string) => {
        if (touch && !(await btn(name).isVisible())) await use(btn('更多工具'))
        await use(btn(name))
      }
      async function componentTool(name: string) {
        const target = toolbar.getByRole('button', { name, exact: true })
        if (touch && !(await target.isVisible()))
          await use(toolbar.getByRole('button', { name: '更多元件操作', exact: true }))
        await use(target)
      }
      async function select(id: string, parents: string[]) {
        if (touch) {
          const target = node(id)
          await target.evaluate((el) => el.scrollIntoView({ block: 'center' }))
          const box = (await target.boundingBox())!
          await page.touchscreen.tap(box.x + Math.min(10, box.width / 2), box.y + box.height / 2)
        } else {
          for (const parent of parents) {
            const ancestor = page.locator('[role=treeitem][data-layer-id="' + parent + '"]')
            if ((await ancestor.getAttribute('aria-expanded')) === 'false')
              await ancestor.press('ArrowRight')
          }
          await page.locator('[role=treeitem][data-layer-id="' + id + '"]').press('Enter')
        }
        await expect(node(id)).toHaveAttribute('data-sigil-selected', '1')
      }
      await select('materials', ['handout', 'programme'])
      await use(toolbar.getByRole('button', { name: '編輯文字', exact: true }))
      await frame.locator('[contenteditable=true]').fill(renamed)
      await use(
        page
          .getByRole('group', { name: '正在編輯文字' })
          .getByRole('button', { name: '完成編輯', exact: true }),
      )
      await expect(node('materials')).toHaveText(renamed)
      await select('early-title', ['handout', 'programme'])
      await componentTool('刪除元件')
      await expect(node('early-title')).toHaveCount(0)
      await select('menu-title', ['handout', 'class-menu'])
      await componentTool('更新頁面目錄')
      const dialog = page.getByRole('dialog', { name: '更新頁面目錄', exact: true })
      const act = (id: string) => dialog.locator('[data-toc-update-action="' + id + '"]')
      const diff = (kind: string) => dialog.locator('[data-toc-update-change="' + kind + '"]')
      await expect(diff('renamed')).toContainText('材料與工具')
      await expect(diff('renamed')).toContainText(renamed)
      await expect(diff('custom')).toContainText(workshop)
      await use(act('choose'))
      const add = dialog.locator('[data-toc-update-id="drying-title"]')
      const orphan = dialog.locator('[data-toc-update-orphan="early-item"]')
      await expect(add).not.toBeChecked()
      await expect(orphan).toBeChecked()
      await toggle(add)
      await toggle(orphan)
      await use(act('preview'))
      await expect(diff('added')).toContainText(drying)
      await expect(diff('removed')).toContainText('早場交流')
      await expect(node('drying-title')).not.toHaveAttribute('id', /.+/)
      const geometry = await dialog.evaluate((el) => ({
        scroll: el.scrollWidth - el.clientWidth,
        viewport: document.documentElement.scrollWidth - innerWidth,
      }))
      expect(geometry).toEqual({ scroll: 0, viewport: 0 })
      await expect(act('apply')).toBeEnabled()
      const tapHeight = (await act('apply').boundingBox())!.height
      expect(tapHeight).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium')
        await info.attach('contents-update-review-' + (touch ? 'mobile' : 'desktop'), {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await use(act('apply'))
      await expect(dialog).toHaveCount(0)
      const nav = node('class-menu')
      const links = nav.locator('ol > li > a')
      const expected = [workshop, renamed, drying]
      await expect(links).toHaveText(expected)
      await expect(node('supply-link')).toHaveAttribute('href', '#materials')
      await expect(node('demo-link')).toHaveAttribute('href', '#inking')
      const anchor = (await node('drying-title').getAttribute('id'))!
      expect(anchor).toBe(drying)
      await expect(links.last()).toHaveAttribute('href', '#' + encodeURIComponent(anchor))
      const drawer = page.locator('[data-compact-panel="settings"]')
      if (
        touch &&
        (await drawer.getByRole('button', { name: '關閉面板', exact: true }).isVisible())
      )
        await use(drawer.getByRole('button', { name: '關閉面板', exact: true }))
      await tool('復原')
      await expect(links).toHaveText([workshop, '材料與工具', '早場交流'])
      await expect(node('early-title')).toHaveCount(0)
      await expect(node('materials')).toHaveText(renamed)
      await expect(node('drying-title')).not.toHaveAttribute('id', /.+/)
      await tool('重做')
      await expect(links).toHaveText(expected)
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saving).status()).toBe(200)
      const saved = await read()
      expect(saved.revision).toBe(2)
      const storedNav = findNode(saved.doc.root, 'class-menu')!
      expect(storedNav).toMatchObject({ name: '工房導覽', className: 'class-handout-menu' })
      const identity = {
        nav: storedNav.id,
        title: storedNav.children![0]!.id,
        list: storedNav.children![1]!.id,
        retained: storedNav
          .children![1]!.children!.slice(0, 2)
          .map((row) => [row.id, row.children![0]!.id]),
      }
      expect(identity).toEqual({
        nav: 'class-menu',
        title: 'menu-title',
        list: 'class-list',
        retained: [
          ['demo-item', 'demo-link'],
          ['supply-item', 'supply-link'],
        ],
      })
      expect(findNode(storedNav, 'demo-link')?.contentsSource).toMatchObject({
        headingId: 'inking-title',
        custom: true,
      })
      expect(findNode(storedNav, 'supply-link')?.contentsSource?.labels.mobile).toBe(renamed)
      const added = storedNav.children![1]!.children!.at(-1)!.children![0]!
      expect(added.contentsSource).toMatchObject({
        headingId: 'drying-title',
        fragment: '#' + encodeURIComponent(anchor),
      })
      await page.reload()
      await expect(links).toHaveText(expected)
      await expect(btn('存檔')).toBeDisabled()
      await tool('匯出')
      const download = page.waitForEvent('download')
      await use(
        page
          .getByRole('dialog', { name: '匯出 HTML' })
          .getByRole('button', { name: '下載 .html', exact: true }),
      )
      const file = info.outputPath('updated-woodcut-handout.html')
      await (await download).saveAs(file)
      if (info.project.name === 'chromium' && !touch)
        await info.attach('contents-update-handout', { contentType: 'text/html', path: file })
      const offline = await browser.newContext({
        viewport,
        hasTouch: touch,
        javaScriptEnabled: false,
        serviceWorkers: 'block',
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
        const index = reader.getByRole('navigation', { name: menuTitle })
        await expect(index.getByRole('link')).toHaveText(expected)
        expect(await reader.content()).not.toContain('contentsSource')
        if (info.project.name === 'chromium')
          await info.attach('contents-update-reader-' + (touch ? 'mobile' : 'desktop'), {
            contentType: 'image/png',
            body: await reader.screenshot({ animations: 'disabled' }),
          })
        for (const [label, anchorId] of [
          [workshop, 'inking'],
          [renamed, 'materials'],
          [drying, anchor],
        ] as const) {
          await use(index.getByRole('link', { name: label, exact: true }))
          await expect(reader.locator(':target')).toHaveAttribute('id', anchorId)
          await expect(reader.locator(':target')).toBeInViewport()
        }
        await use(reader.getByRole('link', { name: '跳到手刷示範', exact: true }))
        await expect(reader.locator(':target')).toHaveAttribute('id', 'inking')
      } finally {
        await offline.close()
      }
      expect(requests).toEqual([])
      expect(errors).toEqual([])
      await info.attach('contents-update-workflow', {
        contentType: 'application/json',
        body: JSON.stringify({
          touch,
          viewport,
          geometry,
          tapHeight,
          revision: saved.revision,
          identity,
          readerLabels: expected,
          existingFragments: ['#inking', '#materials'],
          newFragment: added.contentsSource?.fragment,
          removed: 'early-item',
          unchangedPublicAlias: workshop,
          errors,
          offlineRequests: requests,
        }),
      })
    })
  })
}

test('舊版講義可按原錨點配對並明確選擇重新採用章節文字', async ({ page }, info) => {
  const key = 'update-contents-legacy'
  const doc = handout()
  const nav = findNode(doc.root, 'class-menu')!
  nav.style = { ...nav.style, 'box-sizing': 'border-box' }
  nav.children![0]!.style!['font-size'] = '1.125rem'
  nav.children![1]!.style = { 'padding-left': '1.6rem' }
  for (const row of nav.children![1]!.children!) delete row.children![0]!.contentsSource
  await seedEditorPage(page, key, doc)
  const root = page.locator('[role=treeitem][data-layer-id=handout]')
  if ((await root.getAttribute('aria-expanded')) === 'false') await root.press('ArrowRight')
  await page.locator('[role=treeitem][data-layer-id=class-menu]').press('Enter')
  await page.getByRole('button', { name: /搜尋指令/ }).press('Enter')
  const search = page.getByRole('combobox', { name: '搜尋指令', exact: true })
  await search.fill('更新頁面目錄')
  await search.press('Enter')
  const dialog = page.getByRole('dialog', { name: '更新頁面目錄', exact: true })
  const act = (id: string) => dialog.locator('[data-toc-update-action="' + id + '"]')
  await expect(act('apply')).toBeDisabled()
  await act('choose').press('Enter')
  const follow = dialog.locator('[data-toc-update-follow=inking-title]')
  await expect(follow).not.toBeChecked()
  await follow.press('Space')
  await act('preview').press('Enter')
  await expect(dialog.locator('[data-toc-update-change=renamed]')).toContainText('手刷上墨示範')
  await act('apply').press('Enter')
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  await expect(frame.locator('[data-sigil-id=demo-link]')).toHaveText('手刷上墨示範')
  const saving = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
  )
  await page.getByRole('button', { name: '存檔', exact: true }).press('Enter')
  expect((await saving).status()).toBe(200)
  const stored = (await page.request.get('/sigil/pages/' + key).then((r) => r.json())) as {
    doc: SigilDoc
    revision: number
  }
  expect(stored.revision).toBe(2)
  expect(findNode(stored.doc.root, 'demo-link')).toMatchObject({
    attributes: { href: '#inking' },
    contentsSource: { headingId: 'inking-title', labels: { mobile: '手刷上墨示範' } },
  })
  await info.attach('contents-update-legacy', {
    contentType: 'application/json',
    body: JSON.stringify({
      revision: stored.revision,
      usedHeadingText: true,
      preservedAnchor: '#inking',
      previousLinkId: 'demo-link',
    }),
  })
})
