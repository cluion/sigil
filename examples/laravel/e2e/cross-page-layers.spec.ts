import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { layerActions, seedEditorPage } from './support/editor-page.js'

const source: SigilDoc = {
  version: 1,
  meta: { title: '秋日工藝節' },
  root: {
    id: 'source',
    type: 'section',
    children: [
      {
        id: 'session',
        type: 'text',
        tagName: 'h2',
        content: '報到時間',
        attributes: { id: 'check-in' },
      },
      { id: 'private-note', type: 'text', tagName: 'p', content: '主辦工作筆記' },
      {
        id: 'link',
        type: 'text',
        tagName: 'a',
        content: '跳到報到時間',
        attributes: { href: '#check-in', 'aria-describedby': 'check-in' },
      },
    ],
  },
}

const target: SigilDoc = {
  version: 1,
  meta: { title: '冬日手作市集' },
  root: {
    id: 'destination',
    type: 'section',
    children: [
      {
        id: 'existing',
        type: 'text',
        tagName: 'h2',
        content: '原有報到資訊',
        attributes: { id: 'check-in' },
      },
      {
        id: 'registrations',
        type: 'section',
        name: '訪客服務',
        attributes: { id: 'registrations' },
        children: [
          { id: 'desk', type: 'text', tagName: 'h3', content: '領取識別證' },
          {
            id: 'early-desk',
            type: 'section',
            name: '報到櫃台',
            children: [{ id: 'early-label', type: 'text', tagName: 'h4', content: '親子報到' }],
          },
          {
            id: 'late-desk',
            type: 'section',
            name: '報到櫃台',
            children: [{ id: 'late-label', type: 'text', tagName: 'h4', content: '下午場候補' }],
          },
          { id: 'storage', type: 'text', tagName: 'p', content: '寄放材料' },
        ],
      },
    ],
  },
}

const singleSource: SigilDoc = {
  ...source,
  root: {
    ...source.root,
    children: [
      {
        id: 'single-card',
        type: 'section',
        tagName: 'article',
        name: '報到卡片',
        responsiveStyles: { mobile: { padding: '21px' } },
        children: source.root.children!.filter((child) => child.id !== 'private-note'),
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控' : '桌面鍵盤', () => {
    test.use({
      viewport: touch ? { width: 320, height: 760 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('切換活動頁後貼到指定櫃台前後並保留組內錨點', async ({ page, browser }, info) => {
      const sourceKey = 'copy-layers-source-' + (touch ? 'touch' : 'keyboard')
      const targetKey = 'copy-layers-target-' + (touch ? 'touch' : 'keyboard')
      await seedEditorPage(page, sourceKey, source)
      const csrf = (await page.locator('meta[name="csrf-token"]').getAttribute('content'))!
      const seeded = await page.request.put('/sigil/pages/' + targetKey, {
        headers: { 'X-CSRF-TOKEN': csrf },
        data: { baseRevision: 0, doc: target },
      })
      expect(seeded.status()).toBe(201)

      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      const drawer = page.locator('[data-compact-panel="settings"]')
      if (touch) await button('圖層／設定').tap()
      await activate(button('多選圖層'))
      for (const name of ['跳到報到時間', '報到時間']) {
        const row = tree.getByRole('treeitem', { name, exact: true })
        if (touch) await row.locator('.sigil-layer-label').tap()
        else await row.press('Space')
      }
      if (touch) await drawer.getByRole('button', { name: '關閉面板', exact: true }).tap()
      await layerActions(page, activate, touch ? 'canvas' : 'layers').choose('複製圖層')
      const copyFeedback = touch
        ? page.getByRole('group', { name: '畫布多選' }).getByRole('status')
        : page.getByRole('status').filter({ hasText: '已複製圖層。可切換頁面後貼上。' })
      await expect(copyFeedback).toHaveText('已複製圖層。可切換頁面後貼上。')

      if (touch) await button('圖層／設定').tap()
      const switcher = page.locator('.activity-switcher:visible')
      await activate(switcher.getByText('切換活動頁', { exact: true }))
      await activate(
        switcher
          .getByRole('link', { name: target.meta!.title, exact: true })
          .and(page.locator(`a[href="/editor/${targetKey}"]`)),
      )
      await expect(page).toHaveTitle(target.meta!.title + ' — Sigil')
      if (touch) await button('圖層／設定').tap()
      const paste = button('貼上暫存圖層')
      await expect(paste).toBeVisible()
      const canvasActions = layerActions(page, activate, 'canvas')
      if (touch) await activate(paste)
      else {
        await activate(button('多選圖層'))
        await tree.getByRole('treeitem', { name: '原有報到資訊', exact: true }).press('Space')
        await activate(canvasActions.trigger)
        await expect(canvasActions.item('建立所選圖層副本')).toBeDisabled()
        await activate(canvasActions.item('貼上暫存圖層'))
      }
      const dialog = page.getByRole('dialog', { name: '貼上暫存圖層' })
      const search = dialog.getByRole('searchbox', { name: '搜尋目的地' })
      await expect(search).toBeFocused()
      await expect(dialog.getByText('來自「秋日工藝節」的 2 個圖層')).toBeVisible()
      if (!touch) {
        await search.press('Escape')
        await expect(dialog).toBeHidden()
        await expect(canvasActions.trigger).toBeFocused()
        await canvasActions.choose('貼上暫存圖層')
      }
      const confirm = dialog.getByRole('button', { name: '貼上', exact: true })
      await search.fill('沒有這個容器')
      await expect(confirm).toBeDisabled()
      await search.fill('領取識別證')
      const container = dialog.getByRole('combobox', { name: '目的地', exact: true })
      await expect(container).toHaveValue('registrations')
      if (!touch) {
        await search.press('Enter')
        await expect(container).toBeFocused()
        await expect(dialog).toBeVisible()
      }
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const siblings = frame.locator('#registrations > [data-sigil-id]')
      const originalOrder = ['領取識別證', '親子報到', '下午場候補', '寄放材料']
      const pastedOrder = [
        '領取識別證',
        '親子報到',
        '報到時間',
        '跳到報到時間',
        '下午場候補',
        '寄放材料',
      ]
      await dialog.getByLabel('插入位置').selectOption(touch ? 'after' : 'before')
      const anchorSearch = dialog.getByRole('searchbox', { name: '搜尋插入參照元件' })
      const anchor = dialog.getByRole('combobox', { name: '插入參照元件' })
      await expect(confirm).toBeDisabled()
      await anchorSearch.fill('不存在的櫃台')
      await expect(anchor).toBeDisabled()
      await expect(confirm).toBeDisabled()
      await anchorSearch.fill(touch ? '親子報到' : '下午場候補')
      await expect(anchor).toHaveValue(touch ? 'early-desk' : 'late-desk')
      if (!touch) {
        await anchorSearch.press('Enter')
        await expect(anchor).toBeFocused()
      }
      const placement = dialog.getByRole('region', { name: '放置預覽' }).getByRole('listitem')
      await expect(placement).toHaveText([/親子報到/, /報到時間 · 跳到報到時間/, /下午場候補/])
      await expect(siblings).toHaveText(originalOrder)
      if (touch) {
        const box = (await confirm.boundingBox())!
        expect(box.height).toBeGreaterThanOrEqual(44)
        expect(box.x + box.width).toBeLessThanOrEqual(320)
        expect(box.y + box.height).toBeLessThanOrEqual(760)
      }
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'paste-layers-mobile' : 'paste-layers-desktop', {
          contentType: 'image/png',
          body: await page.screenshot(),
        })
      await activate(confirm)
      const pasteFeedback = touch
        ? page.getByRole('status').filter({ hasText: '已貼上 2 個圖層' })
        : page.getByRole('group', { name: '畫布多選' }).getByRole('status')
      await expect(pasteFeedback).toHaveText('已貼上 2 個圖層')
      const copy = frame.locator('#registrations > #check-in-copy')
      const link = copy.locator('+ a[href="#check-in-copy"]')
      await expect(copy).toHaveText('報到時間')
      await expect(link).toHaveText('跳到報到時間')
      await expect(link).toHaveAttribute('aria-describedby', 'check-in-copy')
      await expect(siblings).toHaveText(pastedOrder)
      await expect(frame.locator('#check-in')).toHaveText('原有報到資訊')
      await expect(frame.getByText('主辦工作筆記')).toHaveCount(0)
      await expect(tree.getByRole('treeitem', { selected: true })).toHaveCount(2)
      if (touch) await drawer.getByRole('button', { name: '關閉面板', exact: true }).tap()
      if (!(await button('復原').isVisible())) await activate(button('更多工具'))
      await activate(button('復原'))
      await expect(siblings).toHaveText(originalOrder)
      await expect(button('復原')).toBeDisabled()
      await activate(button('重做'))
      await expect(siblings).toHaveText(pastedOrder)

      const save = button('存檔')
      if (!(await save.isVisible())) await activate(button('更多工具'))
      const saving = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' &&
          response.url().endsWith('/sigil/pages/' + targetKey),
      )
      await activate(save)
      expect((await saving).status()).toBe(200)
      await page.reload()
      await expect(link).toHaveText('跳到報到時間')
      await expect(siblings).toHaveText(pastedOrder)
      const original = await page.request.get('/sigil/pages/' + sourceKey)
      expect(await original.json()).toMatchObject({ revision: 1, doc: { root: source.root } })

      if (!(await button('匯出').isVisible())) await activate(button('更多工具'))
      await activate(button('匯出'))
      const download = page.waitForEvent('download')
      await activate(button('下載 .html'))
      const path = info.outputPath('layers-cross-page.html')
      await (await download).saveAs(path)
      const context = await browser.newContext({ javaScriptEnabled: false })
      try {
        await context.route(/^https?:/, (route) => route.abort())
        const reader = await context.newPage()
        await reader.goto(pathToFileURL(path).href)
        await context.setOffline(true)
        await reader.getByRole('link', { name: '跳到報到時間' }).click()
        await expect(reader).toHaveURL(/#check-in-copy$/)
        await expect(reader.locator(':target')).toHaveText('報到時間')
      } finally {
        await context.close()
      }
    })

    test('跨頁貼上卡片到畫布所選圖層之後，預覽可取消並保留存檔結果', async ({ page }, info) => {
      const format = touch ? 'touch' : 'keyboard'
      const sourceKey = 'single-card-source-' + format
      const targetKey = 'single-card-target-' + format
      await seedEditorPage(page, sourceKey, singleSource)
      const csrf = (await page.locator('meta[name="csrf-token"]').getAttribute('content'))!
      expect(
        (
          await page.request.put('/sigil/pages/' + targetKey, {
            headers: { 'X-CSRF-TOKEN': csrf },
            data: { baseRevision: 0, doc: target },
          })
        ).status(),
      ).toBe(201)

      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const openLayers = () => button('圖層／設定').tap()
      const drawer = page.locator('[data-compact-panel="settings"]')
      const closeLayers = () => drawer.getByRole('button', { name: '關閉面板', exact: true }).tap()
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      const cardRow = tree.getByRole('treeitem', { name: '報到卡片', exact: true })
      const toolbar = page.locator('.sigil-selection-toolbar')
      const capture = async (action: string) => {
        if (info.project.name === 'chromium')
          await info.attach(`${action}-single-${format}`, {
            contentType: 'image/png',
            body: await page.screenshot({ animations: 'disabled' }),
          })
      }
      if (touch) {
        await openLayers()
        await cardRow.locator('.sigil-layer-label').tap()
        await closeLayers()
        const copy = toolbar.getByRole('button', { name: '複製到暫存圖層', exact: true })
        if (!(await copy.isVisible()))
          await toolbar.getByRole('button', { name: '更多元件操作', exact: true }).tap()
        await expect(copy).toBeVisible()
        await capture('copy')
        await copy.tap()
      } else {
        await cardRow.click({ button: 'right' })
        const copy = page.getByRole('menuitem', { name: '複製到暫存圖層', exact: true })
        await expect(copy).toBeVisible()
        await capture('copy')
        await copy.press('Enter')
      }
      const feedback = page
        .getByRole('status')
        .filter({ hasText: '已複製元件。可切換頁面後貼上。' })
      await expect(feedback).toHaveText('已複製元件。可切換頁面後貼上。')
      if (touch) await openLayers()
      await expect(tree).not.toHaveAttribute('aria-multiselectable', 'true')
      const switcher = page.locator('.activity-switcher:visible')
      await switcher.getByText('切換活動頁', { exact: true }).click()
      await switcher
        .getByRole('link', { name: target.meta!.title, exact: true })
        .and(page.locator(`a[href="/editor/${targetKey}"]`))
        .click()
      await expect(page).toHaveTitle(target.meta!.title + ' — Sigil')
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const card = frame.locator('#registrations > [data-sigil-id="desk"] + article')
      const anchorRow = tree.getByRole('treeitem', { name: '領取識別證', exact: true })
      const anchorOnCanvas = frame.locator('[data-sigil-id="desk"]')
      if (touch) await openLayers()
      const parent = tree.getByRole('treeitem', { name: '訪客服務', exact: true })
      if ((await parent.getAttribute('aria-expanded')) === 'false') await parent.press('ArrowRight')
      if (touch) {
        await anchorRow.locator('.sigil-layer-label').tap()
        await closeLayers()
      } else await anchorRow.press('Enter')
      await expect(anchorOnCanvas).toHaveAttribute('data-sigil-selected', '1')
      const pasteHere = toolbar.getByRole('button', { name: '在此貼上圖層', exact: true })
      async function openPaste() {
        if (touch) {
          if (!(await pasteHere.isVisible()))
            await toolbar.getByRole('button', { name: '更多元件操作', exact: true }).tap()
          await expect(pasteHere).toBeVisible()
          await capture('paste-entrance')
          await pasteHere.tap()
        } else {
          await anchorRow.press('Shift+F10')
          await page.getByRole('menuitem', { name: '在此貼上圖層', exact: true }).press('Enter')
        }
      }
      await openPaste()
      const dialog = page.getByRole('dialog', { name: '貼上暫存圖層', exact: true })
      await expect(dialog.getByText('來自「秋日工藝節」的 1 個圖層')).toBeVisible()
      await expect(dialog.getByRole('combobox', { name: '目的地', exact: true })).toHaveValue(
        'registrations',
      )
      await expect(dialog.getByRole('combobox', { name: '插入位置', exact: true })).toHaveValue(
        'after',
      )
      await expect(dialog.getByRole('combobox', { name: '插入參照元件', exact: true })).toHaveValue(
        'desk',
      )
      const preview = dialog.getByRole('region', { name: '放置預覽' })
      const confirmation = dialog.getByRole('button', { name: '貼上', exact: true })
      await expect(confirmation).toBeFocused()
      await expect(preview.getByRole('listitem')).toHaveText([/領取識別證/, /報到卡片/, /親子報到/])
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(frame.locator('#registrations > article')).toHaveCount(0)
      await expect(touch ? pasteHere : anchorRow).toBeFocused()
      if (touch) {
        const box = (await anchorOnCanvas.boundingBox())!
        await page.touchscreen.tap(box.x + 8, box.y + box.height / 2)
      }
      await openPaste()
      await capture('paste')
      if (touch) await confirmation.tap()
      else await confirmation.press('Enter')
      await expect(card.locator('#check-in-copy')).toHaveText('報到時間')
      await expect(card.getByRole('link', { name: '跳到報到時間' })).toHaveAttribute(
        'href',
        '#check-in-copy',
      )
      await expect(card.getByRole('link', { name: '跳到報到時間' })).toHaveAttribute(
        'aria-describedby',
        'check-in-copy',
      )
      await expect(toolbar).toBeFocused()
      if (touch) await openLayers()
      await expect(tree.getByRole('treeitem', { selected: true })).toHaveAttribute(
        'aria-label',
        '報到卡片',
      )
      await expect(tree).not.toHaveAttribute('aria-multiselectable', 'true')
      await expect(page.getByRole('status').filter({ hasText: '已貼上 1 個圖層' })).toHaveText(
        '已貼上 1 個圖層',
      )
      if (touch) await closeLayers()
      if (!(await button('復原').isVisible())) await button('更多工具').click()
      await button('復原').click()
      await expect(card).toHaveCount(0)
      await button('重做').click()
      await expect(card).toHaveCount(1)

      if (!(await button('存檔').isVisible())) await button('更多工具').click()
      const saving = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' &&
          response.url().endsWith('/sigil/pages/' + targetKey),
      )
      await button('存檔').click()
      expect((await saving).status()).toBe(200)
      await page.reload()
      await expect(card.locator('#check-in-copy')).toHaveText('報到時間')
      const saved = await page.request.get('/sigil/pages/' + targetKey)
      expect(await saved.json()).toMatchObject({
        revision: 2,
        doc: {
          root: {
            children: expect.arrayContaining([
              expect.objectContaining({
                id: 'registrations',
                children: expect.arrayContaining([
                  expect.objectContaining({
                    name: '報到卡片',
                    responsiveStyles: { mobile: { padding: '21px' } },
                  }),
                ]),
              }),
            ]),
          },
        },
      })
    })
  })
}
