import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import { findNode, type ComponentNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'
import { headingPage } from './support/heading-levels.js'

const ctaLabel = '查看準備清單'
const classes = [
  { id: 'morning', name: '上午紙雕課' },
  { id: 'evening', name: '下午拓印課' },
]
const instructions = {
  id: 'materials-note',
  'aria-labelledby': 'page-title materials',
  'aria-describedby': 'materials inking',
}

function createHandout() {
  const doc = structuredClone(headingPage)
  const sessions = classes.map(({ id, name }): ComponentNode => ({
    id: id + '-session',
    type: 'section',
    tagName: 'section',
    name,
    attributes: { 'aria-label': name },
    children: [
      { id: id + '-title', type: 'text', tagName: 'h2', content: name },
      {
        id: id + '-supplies',
        type: 'text',
        tagName: 'a',
        content: ctaLabel,
        attributes: { href: '#materials' },
        style: { display: 'block', 'min-height': '44px' },
      },
    ],
  }))
  findNode(doc.root, 'supplies')!.attributes = { ...instructions }
  doc.root.children!.splice(1, 0, ...sessions)
  return doc
}

for (const touch of [false, true]) {
  test.describe(touch ? '窄螢幕查找錨點參照' : '鍵盤查找錨點參照', () => {
    const viewport = touch ? { width: 320, height: 700 } : { width: 1440, height: 900 }
    test.use({ viewport, hasTouch: touch, colorScheme: touch ? 'dark' : 'light' })
    test('定位兩個同名來源及 ARIA 參照，只重新指定所選連結並儲存成離線講義', async ({
      page,
      browser,
    }, info) => {
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      const key = 'anchor-references-' + (touch ? 'touch' : 'keyboard')
      const read = () =>
        page.request.get('/sigil/pages/' + key).then((r) => r.json()) as Promise<{
          revision: number
          doc: SigilDoc
        }>
      await seedEditorPage(page, key, createHandout())
      const original = (await read()).doc.root
      const use = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const openTool = async (name: string) => {
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => frame.locator('[data-sigil-id="' + id + '"]')
      const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
      const dialog = page.getByRole('dialog', { name: '查看錨點參照', exact: true })
      const target = node('materials')
      const rows = dialog.locator('li[data-anchor-refs-source]')
      const query = dialog.locator('[data-anchor-refs-search]')
      const filter = dialog.locator('[data-anchor-refs-filter]')
      const backToReferences = page.locator('button[data-anchor-refs-return]:visible')
      const row = (key: string, attr: string) =>
        dialog.locator(
          '[data-anchor-refs-source="' + key + '"][data-anchor-refs-attribute="' + attr + '"]',
        )
      const reveal = (key: string, attr: string) =>
        row(key, attr).locator('button[data-anchor-refs-action=reveal]')
      const inspectToolbar = async () => {
        const action = toolbar.locator('button[data-show-anchor-references]')
        if (!(await action.isVisible()))
          await use(toolbar.getByRole('button', { name: '更多元件操作' }))
        await use(action)
        await expect(dialog).toBeVisible()
      }
      const pickTarget = async () => {
        if (touch) {
          await target.scrollIntoViewIfNeeded()
          const r = (await target.boundingBox())!
          await page.touchscreen.tap(r.x + 8, r.y + r.height / 2)
        } else {
          for (const id of ['handout', 'programme']) {
            const owner = page.locator('[role=treeitem][data-layer-id="' + id + '"]')
            if ((await owner.getAttribute('aria-expanded')) === 'false')
              await owner.press('ArrowRight')
          }
          await page.locator('[role=treeitem][data-layer-id=materials]').press('Enter')
        }
        await expect(target).toHaveAttribute('data-sigil-selected', '1')
      }
      const returnToTarget = async () => {
        if (touch) await pickTarget()
        else await use(button('上一個選取'))
        await expect(target).toHaveAttribute('data-sigil-selected', '1')
      }

      await pickTarget()
      if (touch) await inspectToolbar()
      else {
        const inspector = page.locator('.sigil-inspector')
        await use(inspector.getByRole('button', { name: '編輯頁內錨點', exact: true }))
        await expect(inspector.locator('.sigil-anchor-references')).toContainText('4')
        await use(inspector.locator('button[data-anchor-references]'))
      }
      await expect(dialog.locator('[data-anchor-refs-target]')).toContainText('#materials')
      await expect(rows).toHaveCount(4)
      for (const { id, name } of classes) {
        const match = row(id + '-supplies', 'href')
        await expect(match).toContainText(ctaLabel)
        await expect(match).toContainText(name)
        await expect(match.locator('[data-anchor-refs-value]')).toContainText('#materials')
      }
      for (const attr of ['aria-labelledby', 'aria-describedby'] as const)
        await expect(row('supplies', attr).locator('[data-anchor-refs-value]')).toContainText(
          instructions[attr],
        )

      const bounds = await reveal('morning-supplies', 'href').evaluate((button) => {
        const r = button.getBoundingClientRect()
        return {
          width: r.width,
          height: r.height,
          pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
        }
      })
      expect(bounds.height).toBeGreaterThanOrEqual(44)
      expect(bounds.width).toBeGreaterThanOrEqual(44)
      expect(bounds.pageOverflow).toBe(0)
      if (info.project.name === 'chromium')
        await info.attach('anchor-references-' + (touch ? 'mobile' : 'desktop'), {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })

      await filter.selectOption('attribute')
      await expect(rows).toHaveCount(2)
      await query.fill(instructions['aria-describedby'])
      await expect(rows).toHaveCount(1)
      await expect(row('supplies', 'aria-describedby')).toBeVisible()
      await query.fill('aria-describedby')
      await expect(rows).toHaveCount(1)
      await use(reveal('supplies', 'aria-describedby'))
      await expect(dialog).toHaveCount(0)
      await expect(node('supplies')).toHaveAttribute('data-sigil-selected', '1')
      await expect(node('supplies')).toBeInViewport()
      await expect(backToReferences).toHaveAccessibleName(/返回錨點參照/)
      await use(backToReferences)
      await expect(filter).toHaveValue('attribute')
      await expect(query).toHaveValue('aria-describedby')
      await expect(reveal('supplies', 'aria-describedby')).toBeFocused()
      await expect(rows).toHaveCount(1)
      await expect(node('supplies')).toHaveAttribute('data-sigil-selected', '1')
      await use(dialog.locator('button[data-anchor-refs-action=close]').last())
      await returnToTarget()

      await openTool('搜尋指令')
      const palette = page.locator('.sigil-command-palette')
      await palette.getByRole('combobox').fill('查看錨點參照')
      const command = palette.locator('[data-command-id=show-anchor-references]')
      await expect(command).toBeVisible()
      if (touch) await use(command)
      else await palette.getByRole('combobox').press('Enter')
      await expect(rows).toHaveCount(4)
      await query.fill(classes[1]!.name)
      await expect(rows).toHaveCount(1)
      await use(reveal('evening-supplies', 'href'))
      await expect(node('evening-supplies')).toHaveAttribute('data-sigil-selected', '1')
      await expect(node('evening-supplies')).toBeInViewport()
      await use(toolbar.getByRole('button', { name: '編輯連結', exact: true }))
      const inspector = page.locator('.sigil-inspector')
      const href = inspector.getByRole('textbox', { name: '連結網址', exact: true })
      await expect(href).toHaveValue('#materials')
      await href.fill('#inking')
      await use(inspector.locator('button.sigil-link-apply'))
      await expect(node('evening-supplies')).toHaveAttribute('href', '#inking')
      await expect(node('morning-supplies')).toHaveAttribute('href', '#materials')
      if (touch) {
        await expect(backToReferences).toBeInViewport({ ratio: 1 })
        if (info.project.name === 'chromium')
          await info.attach('anchor-references-return-mobile', {
            contentType: 'image/png',
            body: await page.screenshot({ animations: 'disabled' }),
          })
      }
      await use(backToReferences)
      await expect(query).toHaveValue(classes[1]!.name)
      await expect(query).toBeFocused()
      await expect(rows).toHaveCount(0)
      await expect(node('evening-supplies')).toHaveAttribute('data-sigil-selected', '1')
      await use(dialog.locator('button[data-anchor-refs-action=clear]'))
      await expect(rows).toHaveCount(3)
      await expect(row('morning-supplies', 'href')).toBeVisible()
      await expect(row('evening-supplies', 'href')).toHaveCount(0)
      await use(dialog.locator('button[data-anchor-refs-action=close]').last())
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await openTool('存檔')
      expect((await saving).status()).toBe(200)
      const saved = await read()
      expect(saved.revision).toBe(2)
      findNode(original, 'evening-supplies')!.attributes!.href = '#inking'
      expect(saved.doc.root).toEqual(original)
      await page.reload()
      await pickTarget()
      await inspectToolbar()
      await expect(rows).toHaveCount(3)
      for (const attr of ['aria-labelledby', 'aria-describedby'] as const)
        await expect(row('supplies', attr).locator('[data-anchor-refs-value]')).toContainText(
          instructions[attr],
        )
      await use(dialog.locator('button[data-anchor-refs-action=close]').last())
      await openTool('匯出')
      const downloading = page.waitForEvent('download')
      await use(
        page
          .getByRole('dialog', { name: '匯出 HTML' })
          .getByRole('button', { name: '下載 .html', exact: true }),
      )
      const file = info.outputPath('printmaking-workshop.html')
      await (await downloading).saveAs(file)
      if (info.project.name === 'chromium' && !touch)
        await info.attach('anchor-references-handout', { contentType: 'text/html', path: file })
      const reader = await browser.newContext({
        viewport,
        hasTouch: touch,
        javaScriptEnabled: false,
        serviceWorkers: 'block',
      })
      const http: string[] = []
      try {
        await reader.route(/^https?:/, (route) => {
          http.push(route.request().url())
          return route.abort()
        })
        const offline = await reader.newPage()
        await offline.goto(pathToFileURL(file).href)
        await reader.setOffline(true)
        for (const [i, { name }] of classes.entries()) {
          const link = offline
            .getByRole('region', { name })
            .getByRole('link', { name: ctaLabel, exact: true })
          await use(link)
          await expect(offline.locator(':target')).toHaveAttribute(
            'id',
            i === 0 ? 'materials' : 'inking',
          )
          await expect(offline.locator(':target')).toBeInViewport()
        }
        for (const attr of ['aria-labelledby', 'aria-describedby'] as const)
          await expect(offline.locator('#materials-note')).toHaveAttribute(attr, instructions[attr])
      } finally {
        await reader.close()
      }
      expect(errors).toEqual([])
      expect(http).toEqual([])
      await info.attach('anchor-references-workflow', {
        contentType: 'application/json',
        body: JSON.stringify({
          touch,
          counts: { original: 4, afterRetarget: 3, reopened: 3 },
          strings: instructions,
          unchangedHref: '#materials',
          newHref: '#inking',
          revision: saved.revision,
          returnedToAttribute: 'aria-describedby',
          afterRetargetFocus: 'search',
          returnedClassQuery: classes[1]!.name,
          bounds,
          errors,
          http,
        }),
      })
    })
  })
}

test('重複的 HTML 錨點會說明共用名稱；只有手機顯示的來源須切換裝置才定位', async ({
  page,
}, info) => {
  const key = 'anchor-references-duplicate'
  const doc = createHandout()
  findNode(doc.root, 'morning-title')!.attributes = { id: 'materials' }
  findNode(doc.root, 'morning-supplies')!.hiddenOn = ['desktop', 'tablet']
  findNode(doc.root, 'evening-supplies')!.hiddenOn = ['desktop', 'tablet', 'mobile']
  await seedEditorPage(page, key, doc)
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const node = (id: string) => frame.locator('[data-sigil-id="' + id + '"]')
  await page.getByRole('button', { name: '標題大綱', exact: true }).press('Enter')
  await page.locator('[data-heading-id=materials]').press('Enter')
  await expect(node('materials')).toHaveAttribute('data-sigil-selected', '1')
  await page.getByRole('button', { name: '搜尋指令', exact: true }).press('Enter')
  const command = page.locator('.sigil-command-palette').getByRole('combobox')
  await command.fill('查看錨點參照')
  await command.press('Enter')
  const dialog = page.getByRole('dialog', { name: '查看錨點參照', exact: true })
  await expect(dialog.locator('[data-anchor-refs-duplicate]')).toBeVisible()
  await expect(dialog.locator('[data-anchor-refs-source]')).toHaveCount(4)
  const actionFor = (id: string) =>
    dialog.locator('[data-anchor-refs-source="' + id + '"] button[data-anchor-refs-action=reveal]')
  await expect(dialog.locator('[data-anchor-refs-source=evening-supplies]')).toBeVisible()
  expect(
    (await actionFor('evening-supplies').count()) === 0 ||
      (await actionFor('evening-supplies').isDisabled()),
  ).toBe(true)
  await expect(actionFor('morning-supplies')).toHaveAccessibleName(/手機/)
  await actionFor('morning-supplies').press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect(node('morning-supplies')).toHaveAttribute('data-sigil-selected', '1')
  await expect(node('morning-supplies')).toBeInViewport()
  await expect(page.locator('.sigil-topbar button[data-device=mobile]')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(node('morning-supplies')).not.toHaveAttribute('data-sigil-hidden', '1')
  await expect(node('evening-supplies')).toHaveAttribute('data-sigil-hidden', '1')
  await expect(frame.locator('[id=materials]')).toHaveCount(2)
  const saved = (await page.request.get('/sigil/pages/' + key).then((r) => r.json())) as {
    revision: number
    doc: SigilDoc
  }
  expect(saved.revision).toBe(1)
  expect(saved.doc.root).toEqual(doc.root)
  await info.attach('anchor-references-shared', {
    contentType: 'application/json',
    body: JSON.stringify({
      htmlId: 'materials',
      matchingTargets: 2,
      sources: 4,
      mobileSource: 'morning-supplies',
      hiddenSource: 'evening-supplies',
      revision: saved.revision,
    }),
  })
})
