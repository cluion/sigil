import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import { findNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'
import { handoutTitle, headingPage, sessionTitle } from './support/heading-levels.js'

for (const touch of [false, true]) {
  test.describe(touch ? '觸控複製講義段落' : '鍵盤複製講義段落', () => {
    const viewport = touch ? { width: 320, height: 700 } : { width: 1440, height: 900 }
    test.use({ viewport, hasTouch: touch })

    test('從講義取得既有與新建的連結，單步復原、儲存並離線閱讀精確段落', async ({
      page,
      browser,
    }, info) => {
      const key = touch ? 'section-link-touch' : 'section-link-keyboard'
      const doc = structuredClone(headingPage)
      const materials = findNode(doc.root, 'materials')!
      materials.name = '版畫材料清單'
      delete materials.attributes
      await seedEditorPage(page, key, doc)
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      const read = () =>
        page.request.get('/sigil/pages/' + key).then((r) => r.json()) as Promise<{
          revision: number
          doc: SigilDoc
        }>
      const before = (await read()).doc
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const dialog = page.getByRole('dialog', { name: '複製區段連結', exact: true })
      const action = (name: string) => dialog.locator('[data-section-link-action="' + name + '"]')
      const name = dialog.locator('[data-section-link-name]')
      const value = dialog.locator('[data-section-link-value]')
      const useTool = async (label: string) => {
        if (touch && !(await button(label).isVisible())) await activate(button('更多工具'))
        await activate(button(label))
      }
      const openFor = async (id: string) => {
        const node = frame.locator('[data-sigil-id="' + id + '"]')
        if (touch) {
          await node.scrollIntoViewIfNeeded()
          const bounds = (await node.boundingBox())!
          // Tap the start of the heading so its inline emphasis isn't selected instead.
          await page.touchscreen.tap(bounds.x + 5, bounds.y + bounds.height / 2)
          await expect(node).toHaveAttribute('data-sigil-selected', '1')
          const direct = button('複製區段連結')
          if (!(await direct.isVisible())) await activate(button('更多元件操作'))
          if (id === 'materials') {
            const geometry = await direct.evaluate((el) => {
              const rect = el.getBoundingClientRect()
              const labelStyle = getComputedStyle(el, '::after')
              const buttonStyle = getComputedStyle(el)
              const context = document.createElement('canvas').getContext('2d')!
              context.font = labelStyle.font
              const textWidth = context.measureText(el.getAttribute('aria-label')!).width
              const available =
                el.clientWidth -
                parseFloat(buttonStyle.paddingLeft) -
                parseFloat(buttonStyle.paddingRight)
              return {
                touchWidth: rect.width,
                touchHeight: rect.height,
                textWidth,
                available,
                wideEnough: available >= textWidth - 1,
              }
            })
            expect(geometry.wideEnough).toBe(true)
            expect(geometry.touchHeight).toBeGreaterThanOrEqual(44)
            await info.attach('section-toolbar-label', {
              contentType: 'application/json',
              body: JSON.stringify(geometry),
            })
            if (info.project.name === 'chromium')
              await info.attach('section-toolbar-mobile', {
                contentType: 'image/png',
                body: await page.screenshot({ animations: 'disabled' }),
              })
          }
          await activate(direct)
        } else {
          const layers = page.getByRole('tree', { name: '圖層', exact: true })
          for (const ancestor of ['handout', 'programme']) {
            const row = layers.locator('[role=treeitem][data-layer-id="' + ancestor + '"]')
            if ((await row.getAttribute('aria-expanded')) === 'false') await row.press('ArrowRight')
          }
          const row = layers.locator('[role=treeitem][data-layer-id="' + id + '"]')
          await row.press('Enter')
          await expect(node).toHaveAttribute('data-sigil-selected', '1')
          await row.press('Shift+F10')
          await activate(page.getByRole('menuitem', { name: '複製區段連結', exact: true }))
        }
        await expect(dialog).toBeVisible()
        await expect(dialog.locator('[data-section-link-format]')).toBeHidden()
      }
      // An isolated Clipboard API exercises denial and retry without writing to the system clipboard.
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: {
            writeText: async (text: string) => {
              if (sessionStorage.getItem('allow-section-copy') !== 'yes')
                throw new DOMException('Denied', 'NotAllowedError')
              sessionStorage.setItem('copied-section-text', text)
            },
          },
        })
      })
      const assertSelected = async (expected: string) => {
        await expect(value).toHaveValue(expected)
        await expect(value).toBeFocused()
        expect(
          await value.evaluate((el: HTMLTextAreaElement) =>
            el.value.substring(el.selectionStart, el.selectionEnd),
          ),
        ).toBe(expected)
      }
      const ink = frame.locator('[data-sigil-id="inking-title"]')
      const target = frame.locator('[data-sigil-id="materials"]')
      await openFor('inking-title')
      await expect(dialog.locator('[data-section-link-target]')).toContainText(/手刷上墨/)
      await expect(name).toBeHidden()
      await expect(value).toHaveValue('#inking')
      await activate(action('copy'))
      await assertSelected('#inking')
      await expect(dialog.getByRole('status')).toContainText(/複製/)
      await activate(action('close'))
      expect((await read()).revision).toBe(1)
      await expect(ink).toHaveAttribute('data-sigil-selected', '1')
      if (touch) {
        await expect(button('複製區段連結')).toBeFocused()
        await activate(button('返回元件操作'))
        await expect(button('更多元件操作')).toHaveAttribute('aria-expanded', 'false')
        await expect(ink).toHaveAttribute('data-sigil-selected', '1')
      } else
        await expect(page.locator('[role=treeitem][data-layer-id="inking-title"]')).toBeFocused()
      await expect(ink.locator('em')).toHaveText('示範')
      await openFor('materials')
      await expect(name).not.toHaveValue('')
      await name.fill('inking')
      await expect(action('copy')).toBeDisabled()
      await expect(target).not.toHaveAttribute('id', /.+/)
      const anchor = '版畫課-材料與工具'
      const fragment = '#' + encodeURIComponent(anchor)
      await name.fill(anchor)
      await expect(value).toHaveValue(fragment)
      await expect(target).not.toHaveAttribute('id', /.+/)
      const control = await action('copy').evaluate((el) => {
        const b = el.getBoundingClientRect(),
          d = el.closest('dialog')!,
          r = d.getBoundingClientRect()
        return {
          height: b.height,
          overflow: d.scrollWidth - d.clientWidth,
          pageOverflow: document.documentElement.scrollWidth - innerWidth,
          hit: el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)),
          inDialog: b.top >= r.top && b.bottom <= r.bottom + 1,
        }
      })
      expect(control.overflow).toBe(0)
      expect(control.pageOverflow).toBe(0)
      expect(control.hit && control.inDialog).toBe(true)
      if (touch) expect(control.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium')
        await info.attach('section-link-' + (touch ? 'mobile' : 'desktop'), {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await activate(action('copy'))
      await expect(target).toHaveAttribute('id', anchor)
      await assertSelected(fragment)
      if (info.project.name === 'chromium' && touch)
        await info.attach('section-link-fallback', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      await page.evaluate(() => sessionStorage.setItem('allow-section-copy', 'yes'))
      await activate(action('copy'))
      expect(await page.evaluate(() => sessionStorage.getItem('copied-section-text'))).toBe(
        fragment,
      )
      await activate(action('undo'))
      await expect(target).not.toHaveAttribute('id', /.+/)
      await activate(action('close'))
      await useTool('重做')
      await expect(target).toHaveAttribute('id', anchor)
      await expect(ink).toHaveAttribute('id', 'inking')
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await useTool('存檔')
      expect((await saving).status()).toBe(200)
      const saved = await read()
      expect(saved.revision).toBe(2)
      const expected = structuredClone(before.root)
      findNode(expected, 'materials')!.attributes = { id: anchor }
      expect(saved.doc.root).toEqual(expected)
      await page.reload()
      await expect(target).toHaveAttribute('id', anchor)
      await useTool('匯出')
      const downloading = page.waitForEvent('download')
      await activate(
        page
          .getByRole('dialog', { name: '匯出 HTML' })
          .getByRole('button', { name: '下載 .html', exact: true }),
      )
      const file = info.outputPath('woodcut-workshop.html')
      await (await downloading).saveAs(file)
      if (info.project.name === 'chromium' && !touch)
        await info.attach('section-handout', { contentType: 'text/html', path: file })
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
        await reader.goto(pathToFileURL(file).href + fragment)
        await offline.setOffline(true)
        await expect(reader.locator(':target')).toHaveText('材料與工具')
        await expect(reader.locator(':target')).toBeInViewport()
        await expect(reader.getByRole('heading', { name: handoutTitle, level: 1 })).toBeAttached()
        await expect(reader.locator('img')).toHaveAttribute('src', /^data:image\/webp;base64,/)
        await activate(reader.getByRole('link', { name: '跳到手刷示範', exact: true }))
        await expect(reader.locator(':target')).toHaveText(sessionTitle)
        await expect(reader.locator(':target > em')).toHaveText('示範')
      } finally {
        await offline.close()
      }
      expect(requests).toEqual([])
      expect(errors).toEqual([])
      await info.attach('section-link-workflow', {
        contentType: 'application/json',
        body: JSON.stringify({
          touch,
          entry: touch ? 'canvas-toolbar' : 'layer-context-menu',
          existing: '#inking',
          created: fragment,
          manualSelection: true,
          retriedInIsolatedClipboard: true,
          oneUndo: true,
          savedRevision: saved.revision,
          changedOnly: 'materials.attributes.id',
          offlineTargets: [anchor, 'inking'],
          offlineRequests: requests.length,
          control,
        }),
      })
    })
  })
}

test('從搜尋指令替第二個同名錨點取得專用連結，保留原有頁內連結', async ({
  page,
  browserName,
}, info) => {
  const doc = structuredClone(headingPage)
  const second = findNode(doc.root, 'materials')!
  second.attributes = { id: 'inking' }
  if (browserName === 'chromium') {
    await page.route('**/editor/section-link-duplicate', async (route) => {
      const response = await route.fetch()
      const headers = response.headers()
      const policy = [headers['permissions-policy'], 'clipboard-write=()']
        .filter(Boolean)
        .join(', ')
      await route.fulfill({ response, headers: { ...headers, 'permissions-policy': policy } })
    })
  }
  await seedEditorPage(page, 'section-link-duplicate', doc)
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const outline = page.getByRole('button', { name: '標題大綱', exact: true })
  await outline.press('Enter')
  await page.locator('[data-heading-id="materials"]').press('Enter')
  await expect(frame.locator('[data-sigil-id="materials"]')).toHaveAttribute(
    'data-sigil-selected',
    '1',
  )
  await page.getByRole('button', { name: /搜尋指令/ }).press('Enter')
  const palette = page.locator('.sigil-command-palette')
  await palette.getByRole('combobox').fill('複製區段連結')
  await expect(palette.locator('[role=option][data-command-id="copy-section-link"]')).toBeVisible()
  await palette.getByRole('combobox').press('Enter')
  const dialog = page.getByRole('dialog', { name: '複製區段連結', exact: true })
  await expect(dialog.locator('[data-section-link-target]')).toContainText('材料與工具')
  const name = dialog.locator('[data-section-link-name]')
  await expect(name).toHaveValue('inking-2')
  await expect(dialog.locator('[data-section-link-value]')).toHaveValue('#inking-2')
  await expect(frame.locator('[id="inking"]')).toHaveCount(2)
  if (browserName === 'chromium') {
    const access = await page.evaluate(() => {
      const doc = document as Document & { featurePolicy: { allowsFeature(name: string): boolean } }
      return {
        policyAllows: doc.featurePolicy.allowsFeature('clipboard-write'),
        nativeClipboard: typeof navigator.clipboard?.writeText === 'function',
      }
    })
    expect(access).toEqual({ policyAllows: false, nativeClipboard: true })
  } else {
    await page.evaluate(() =>
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }),
    )
  }
  await dialog.locator('[data-section-link-action=copy]').press('Enter')
  const fallback = dialog.locator('[data-section-link-value]')
  await expect(fallback).toBeFocused()
  expect(
    await fallback.evaluate((el: HTMLTextAreaElement) =>
      el.value.slice(el.selectionStart, el.selectionEnd),
    ),
  ).toBe('#inking-2')
  await expect(frame.locator('h2#inking-2')).toHaveText('材料與工具')
  await expect(frame.locator('#inking')).toHaveText(sessionTitle)
  await expect(frame.getByRole('link', { name: '跳到手刷示範', exact: true })).toHaveAttribute(
    'href',
    '#inking',
  )
  await dialog.locator('[data-section-link-action=undo]').press('Enter')
  await expect(frame.locator('[id="inking"]')).toHaveCount(2)
  await dialog.press('Escape')
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  const state = await page.request.get('/sigil/pages/section-link-duplicate').then((r) => r.json())
  expect(state.revision).toBe(1)
  expect(state.doc.root).toEqual(doc.root)
  await info.attach('section-link-duplicate', {
    contentType: 'application/json',
    body: JSON.stringify({
      before: 'inking',
      resolved: 'inking-2',
      originalLink: '#inking',
      restoredRevision: state.revision,
      clipboard:
        browserName === 'chromium' ? 'native write denied by Permissions-Policy' : 'API absent',
      fallbackSelection: '#inking-2',
    }),
  })
})
