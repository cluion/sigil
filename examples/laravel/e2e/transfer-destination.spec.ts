import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { childComponentIds, layerActions, seedEditorPage } from './support/editor-page.js'

const entry = (id: string, content: string) => ({ id, type: 'text', tagName: 'p', content })
function sessionTitle(index: number) {
  const highlights = ['顏料調色示範', '午後拓印', '作品晾乾與裝裱']
  if (index >= 45 && index <= 47) return highlights[index - 45]!
  const topics = [
    '版畫構圖',
    '木刻刀法',
    '植物染色',
    '雙色套印',
    '紙張測試',
    '滾筒上墨',
    '手工裝訂',
    '調色實驗',
    '鉛字排版',
    '紋理拓印',
    '書衣絹印',
    '水洗紙漿',
    '小誌製作',
  ]
  const groups = ['示範', '分組練習', '現場印製', '作品交流']
  return topics[Math.floor(index / 4)] + ' · ' + groups[index % 4]
}
const venueCards = Array.from({ length: 52 }, (_, index) => ({
  id: 'slot-' + (index + 1),
  type: 'section',
  tagName: 'article',
  name: '場次卡',
  children: [
    { ...entry('name-' + index, sessionTitle(index)), tagName: 'h3' },
    ...(index === 46
      ? [
          {
            id: 'printmaking-photo',
            type: 'image',
            attributes: { src: '/workshop-printmaking.webp', alt: '工作檯上的拓印示範' },
            style: { width: '100%', 'max-width': '420px', height: 'auto', display: 'block' },
          },
        ]
      : []),
  ],
}))
const venues: SigilDoc = {
  version: 1,
  meta: { title: '秋日工藝節' },
  root: {
    id: 'page',
    type: 'section',
    name: '秋日工藝節',
    style: { 'max-width': '52rem', margin: '0 auto', padding: '16px' },
    children: [
      {
        id: 'staging',
        type: 'section',
        name: '待排項目',
        attributes: { id: 'staging' },
        children: [
          entry('anchor', '茶歇說明'),
          entry('note', '僅供主辦人'),
          entry('notice', '材料領取'),
        ],
      },
      {
        id: 'west',
        type: 'section',
        name: '活動會場',
        attributes: { id: 'west' },
        children: [{ ...entry('west-title', '木藝小屋'), tagName: 'h2' }],
      },
      {
        id: 'east',
        type: 'section',
        name: '活動會場',
        attributes: { id: 'east' },
        children: [{ ...entry('east-title', '藍染工坊'), tagName: 'h2' }, ...venueCards],
      },
    ],
  },
}

for (const touch of [false, true]) {
  test.describe(touch ? '窄螢幕目的地定位' : '鍵盤目的地定位', () => {
    test.use({
      viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })
    for (const side of ['before', 'after'] as const) {
      const after = side === 'after'
      const placement = after ? '之後' : '之前'
      test(
        '依標題找會場，在同名場次卡' + placement + '放入兩個項目',
        async ({ page, browser }, info) => {
          const key = (touch ? 'venue-copy-' : 'venue-move-') + side
          await seedEditorPage(page, key, venues)
          const frame = page.frameLocator('iframe[title="編輯畫布"]')
          const source = frame.locator('#staging')
          const target = frame.locator('#east')
          const other = frame.locator('#west')
          const action = (name: string) => page.getByRole('button', { name, exact: true })
          const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
          if (touch) {
            const label = source.getByText('茶歇說明', { exact: true })
            await label.scrollIntoViewIfNeeded()
            const box = (await label.boundingBox())!
            await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
            await expect(label).toHaveAttribute('data-sigil-selected', '1')
            await action('移動元件').tap()
          } else {
            const layers = page.getByRole('tree', { name: '圖層', exact: true })
            for (const name of ['秋日工藝節', '待排項目']) {
              const row = layers.getByRole('treeitem', { name, exact: true })
              if ((await row.getAttribute('aria-expanded')) === 'false')
                await row.press('ArrowRight')
            }
            const label = layers.getByRole('treeitem', { name: '茶歇說明', exact: true })
            await label.press('Enter')
            await label.press('Shift+F10')
            await page.getByRole('menuitem', { name: '移動元件', exact: true }).press('Enter')
          }
          const dialog = page.getByRole('dialog')
          const chooseMembers = dialog.getByRole('button', {
            name: '一起選取同層元件',
            exact: true,
          })
          await activate(chooseMembers)
          const notice = dialog.getByRole('checkbox', { name: '材料領取', exact: true })
          if (touch) await notice.tap()
          else await notice.press('Space')
          await activate(chooseMembers)
          if (touch) await dialog.getByRole('radio', { name: '建立副本', exact: true }).tap()

          const destination = dialog.getByRole('combobox', { name: '目的地', exact: true })
          const search = dialog.getByRole('searchbox', { name: '搜尋目的地', exact: true })
          await search.fill('藍染工坊')
          await expect(destination).toHaveValue('east')
          const destinationOption = destination.locator('option:checked')
          await expect(destinationOption).toHaveText(/^藍染工坊/)
          await expect(destination.locator('option[value="west"]')).toHaveCount(0)
          const position = dialog.getByRole('combobox', { name: '插入位置', exact: true })
          await position.selectOption('before')
          const before = dialog.getByRole('combobox', { name: '放在這個元件之前', exact: true })
          const anchorSearch = dialog.getByRole('searchbox', {
            name: '搜尋插入參照元件',
            exact: true,
          })
          await expect(before.locator('option[value="slot-47"]')).toHaveCount(0)
          await anchorSearch.fill('不存在的場次')
          const confirm = dialog.getByRole('button', {
            name: touch ? '建立副本' : '移動',
            exact: true,
          })
          await expect(confirm).toBeDisabled()
          await anchorSearch.fill('午後拓印')
          await expect(before).toHaveValue('slot-47')
          if (after) {
            await expect(position.locator('option[value="after"]')).toHaveText('指定元件之後')
            await position.selectOption('after')
            await expect(anchorSearch).toHaveValue('午後拓印')
          }
          const reference = dialog.getByRole('combobox', {
            name: '放在這個元件' + placement,
            exact: true,
          })
          await expect(reference).toHaveValue('slot-47')
          const referenceOption = reference.locator('option:checked')
          await expect(referenceOption).toHaveText(/^午後拓印/)
          const preview = dialog.getByRole('region', { name: '放置預覽', exact: true })
          const previous = preview.locator('[data-placement="previous"]')
          const incoming = preview.locator('[data-placement="incoming"]')
          const next = preview.locator('[data-placement="next"]')
          await expect(preview).toContainText('藍染工坊')
          await expect(previous).toContainText(after ? '午後拓印' : '顏料調色示範')
          await expect(incoming).toContainText('茶歇說明')
          await expect(incoming).toContainText('材料領取')
          await expect(next).toContainText(after ? '作品晾乾與裝裱' : '午後拓印')
          const chosenLabels = {
            destination: await destinationOption.textContent(),
            reference: await referenceOption.textContent(),
            preview: await preview.innerText(),
          }
          await preview.scrollIntoViewIfNeeded()
          const geometry = await dialog.evaluate((el) => {
            const preview = el
              .querySelector('.sigil-move-placement-preview')!
              .getBoundingClientRect()
            const bounds = el.getBoundingClientRect()
            const footer = el.querySelector('.sigil-move-actions')!.getBoundingClientRect()
            const row = el.querySelector('[data-placement="next"]')!.getBoundingClientRect()
            return {
              overflow: el.scrollWidth - el.clientWidth,
              previewTop: preview.top,
              dialogTop: bounds.top,
              rowBottom: row.bottom,
              footerTop: footer.top,
              footerBottom: footer.bottom,
              dialogBottom: bounds.bottom,
            }
          })
          expect(geometry.overflow).toBe(0)
          expect(geometry.previewTop).toBeGreaterThanOrEqual(geometry.dialogTop)
          expect(geometry.rowBottom).toBeLessThanOrEqual(geometry.footerTop + 1)
          expect(geometry.footerBottom).toBeLessThanOrEqual(geometry.dialogBottom + 1)
          await expect(confirm).toBeEnabled()
          if (info.project.name === 'chromium')
            await info.attach('placement-' + side + (touch ? '-mobile' : '-desktop'), {
              contentType: 'image/png',
              body: await page.screenshot({ animations: 'disabled' }),
            })

          const sourceIds = ['anchor', 'note', 'notice']
          const originalIds = ['east-title', ...venueCards.map((card) => card.id)]
          expect(await childComponentIds(source)).toEqual(sourceIds)
          expect(await childComponentIds(target)).toEqual(originalIds)
          await activate(confirm)
          await expect(dialog).toBeHidden()
          const first = target.getByText('茶歇說明', { exact: true })
          const second = target.getByText('材料領取', { exact: true })
          await expect(first).toHaveAttribute('data-sigil-selected', '1')
          const transferredIds = [
            (await first.getAttribute('data-sigil-id'))!,
            (await second.getAttribute('data-sigil-id'))!,
          ]
          if (touch) {
            expect(transferredIds[0]).not.toBe('anchor')
            expect(transferredIds[1]).not.toBe('notice')
          } else expect(transferredIds).toEqual(['anchor', 'notice'])
          const sourceAfter = touch ? sourceIds : ['note']
          const insertIndex = originalIds.indexOf('slot-47') + (after ? 1 : 0)
          const destinationAfter = [
            ...originalIds.slice(0, insertIndex),
            ...transferredIds,
            ...originalIds.slice(insertIndex),
          ]
          expect(await childComponentIds(source)).toEqual(sourceAfter)
          expect(await childComponentIds(target)).toEqual(destinationAfter)
          expect(await childComponentIds(other)).toEqual(['west-title'])
          const revised = '茶歇時請到工坊門口領取熱茶，休息十分鐘後回到座位。'
          if (after) {
            const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })
            const edit = toolbar.getByRole('button', { name: '編輯文字', exact: true })
            if (!(await edit.isVisible())) await activate(toolbar.locator('[data-more-actions]'))
            await activate(edit)
            await frame.locator('[contenteditable=true]').fill(revised)
            await activate(
              page
                .getByRole('group', { name: '正在編輯文字' })
                .getByRole('button', { name: '完成編輯' }),
            )
            await expect(target.getByText(revised, { exact: true })).toBeVisible()
            if (touch) await expect(source.getByText('茶歇說明', { exact: true })).toHaveCount(1)
          }
          if (touch) await action('更多工具').tap()
          if (after) {
            await activate(action('復原'))
            await expect(first).toHaveText('茶歇說明')
            expect(await childComponentIds(target)).toEqual(destinationAfter)
          }
          await activate(action('復原'))
          expect(await childComponentIds(source)).toEqual(sourceIds)
          expect(await childComponentIds(target)).toEqual(originalIds)
          await expect(action('復原')).toBeDisabled()
          await activate(action('重做'))
          expect(await childComponentIds(target)).toEqual(destinationAfter)
          if (after) {
            await activate(action('重做'))
            await expect(target.getByText(revised, { exact: true })).toHaveCount(1)
          }
          const saved = page.waitForResponse(
            (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
          )
          await activate(action('存檔'))
          expect((await saved).status()).toBe(200)
          await expect(action('存檔')).toBeDisabled()
          const state: { revision: number; doc: SigilDoc } = await (
            await page.request.get('/sigil/pages/' + key)
          ).json()
          expect(state.revision).toBe(2)
          const [staging, west, east] = state.doc.root.children!
          expect(staging!.children!.map((n) => n.id)).toEqual(sourceAfter)
          expect(west!.children!.map((n) => n.id)).toEqual(['west-title'])
          expect(east!.children!.map((n) => n.id)).toEqual(destinationAfter)
          await page.reload()
          await expect(target.locator(':scope > *')).toHaveCount(destinationAfter.length)
          expect(await childComponentIds(target)).toEqual(destinationAfter)
          if (touch) await action('更多工具').tap()
          await activate(action('匯出'))
          const download = page.waitForEvent('download')
          await activate(
            page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }),
          )
          const html = info.outputPath('venues.html')
          await (await download).saveAs(html)
          if (info.project.name === 'chromium')
            await info.attach('placement-' + side + (touch ? '-copy' : '-move'), {
              contentType: 'text/html',
              path: html,
            })
          const offline = await browser.newContext({
            javaScriptEnabled: false,
            serviceWorkers: 'block',
            viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
          })
          const requests: string[] = []
          try {
            await offline.route(/^https?:/, (r) => {
              requests.push(r.request().url())
              return r.abort()
            })
            const exported = await offline.newPage()
            await exported.goto(pathToFileURL(html).href)
            await offline.setOffline(true)
            const titles = ['藍染工坊', ...venueCards.map((_, index) => sessionTitle(index))]
            titles.splice(insertIndex, 0, after ? revised : '茶歇說明', '材料領取')
            await expect(exported.locator('#east > *')).toHaveText(titles)
            await expect(exported.locator('#west > *')).toHaveText(['木藝小屋'])
            await expect(exported.locator('#staging > *')).toHaveText(
              touch ? ['茶歇說明', '僅供主辦人', '材料領取'] : ['僅供主辦人'],
            )
            const photo = exported.getByRole('img', { name: '工作檯上的拓印示範' })
            await expect(photo).toHaveAttribute('src', /^data:image\/webp;base64,/)
            if (after && info.project.name === 'chromium') {
              await photo.scrollIntoViewIfNeeded()
              await info.attach(touch ? 'placement-reader-mobile' : 'placement-reader-desktop', {
                contentType: 'image/png',
                body: await exported.screenshot({ animations: 'disabled' }),
              })
            }
            expect(requests).toEqual([])
          } finally {
            await offline.close()
          }
          await info.attach('placement-results', {
            contentType: 'application/json',
            body: JSON.stringify({
              mode: touch ? 'copy' : 'move',
              side,
              editedPlacedText: after,
              reference: 'slot-47',
              chosenLabels,
              previousId: destinationAfter[insertIndex - 1],
              nextId: destinationAfter[insertIndex + transferredIds.length],
              transferredIds,
              geometry,
              destinationAfter,
              revision: state.revision,
              oneUndo: true,
              oneRedo: true,
              offlineRequests: requests.length,
            }),
          })
        },
      )
    }
  })
}

for (const touch of [false, true]) {
  test.describe(touch ? '手機圖層多選' : '鍵盤圖層多選', () => {
    test.use({
      viewport: touch ? { width: 320, height: 760 } : { width: 1440, height: 900 },
      hasTouch: touch,
    })

    test('直接從圖層選取兩個元件，指定目的地後儲存並保留成品連結', async ({
      page,
      browser,
    }, info) => {
      const key = touch ? 'batch-layer-touch' : 'batch-layer-keyboard'
      const doc = structuredClone(venues)
      const [tea, , notice] = doc.root.children![0]!.children!
      tea!.attributes = { id: 'tea-break' }
      notice!.tagName = 'a'
      notice!.attributes = { href: '#tea-break' }
      await seedEditorPage(page, key, doc)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const act = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      if (touch) await button('圖層／設定').tap()
      const layers = page.getByRole('tree', { name: '圖層', exact: true })
      const row = (name: string) => layers.getByRole('treeitem', { name, exact: true })
      const staging = row('待排項目')
      if ((await staging.getAttribute('aria-expanded')) === 'false') {
        if (touch) await staging.getByRole('button', { name: '展開子圖層 · 待排項目' }).tap()
        else await staging.press('ArrowRight')
      }
      const toggle = button('多選圖層')
      await act(toggle)
      if (touch) {
        const hit = (await toggle.boundingBox())!
        expect(Math.min(hit.width, hit.height)).toBeGreaterThanOrEqual(44)
      }
      const pick = (name: string) =>
        touch ? row(name).locator('.sigil-layer-label').tap() : row(name).press('Space')
      await pick('材料領取')
      await pick('茶歇說明')
      await expect(layers.getByRole('treeitem', { selected: true })).toHaveCount(2)
      const drawer = page.locator('[data-compact-panel="settings"]')
      if (touch) await drawer.getByRole('button', { name: '關閉面板', exact: true }).tap()
      const actions = layerActions(page, act, touch ? 'canvas' : 'layers')
      const dialog = page.getByRole('dialog', { name: '移動元件', exact: true })
      await actions.choose('移動所選')
      await expect(dialog).toBeVisible()
      await act(dialog.getByRole('button', { name: '取消', exact: true }))
      await expect(actions.trigger).toBeFocused()
      if (!touch) await expect(layers.getByRole('treeitem', { selected: true })).toHaveCount(2)
      await actions.choose('移動所選')
      await dialog.getByRole('searchbox', { name: '搜尋目的地', exact: true }).fill('藍染工坊')
      await expect(dialog.getByRole('combobox', { name: '目的地', exact: true })).toHaveValue(
        'east',
      )
      await dialog.getByRole('combobox', { name: '插入位置', exact: true }).selectOption('first')
      const incoming = dialog.locator('[data-placement="incoming"]')
      await expect(incoming).toContainText('茶歇說明')
      await expect(incoming).toContainText('材料領取')
      if (info.project.name === 'chromium' && touch)
        await info.attach('mobile-layer-batch', {
          contentType: 'image/png',
          body: await page.screenshot(),
        })
      await act(dialog.getByRole('button', { name: '移動', exact: true }))
      await expect(dialog).toHaveCount(0)
      if (touch) {
        await expect(drawer).toHaveAttribute('data-open', 'false')
        await expect(actions.trigger).toBeFocused()
        await expect(page.getByRole('group', { name: '畫布多選' }).getByRole('status')).toHaveText(
          '已移動 2 個圖層',
        )
      } else await expect(row('材料領取')).toBeFocused()
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      expect(await childComponentIds(frame.locator('#staging'))).toEqual(['note'])
      expect((await childComponentIds(frame.locator('#east'))).slice(0, 3)).toEqual([
        'anchor',
        'notice',
        'east-title',
      ])
      const save = button('存檔')
      if (touch && !(await save.isVisible())) await button('更多工具').tap()
      const saving = page.waitForResponse(
        (res) => res.request().method() === 'PUT' && res.url().endsWith('/sigil/pages/' + key),
      )
      await act(save)
      expect((await saving).status()).toBe(200)
      await page.reload()
      await expect(frame.locator('#east > #tea-break + a')).toHaveAttribute('href', '#tea-break')

      if (touch && !(await button('匯出').isVisible())) await button('更多工具').tap()
      await act(button('匯出'))
      const download = page.waitForEvent('download')
      await act(button('下載 .html'))
      const path = info.outputPath('batch-layers.html')
      await (await download).saveAs(path)
      const readerContext = await browser.newContext({ javaScriptEnabled: false })
      try {
        await readerContext.route(/^https?:/, (route) => route.abort())
        const reader = await readerContext.newPage()
        await reader.goto(pathToFileURL(path).href)
        await readerContext.setOffline(true)
        const jump = reader.locator('#east > #tea-break + a')
        await expect(jump).toHaveText('材料領取')
        await jump.click()
        await expect(reader).toHaveURL(/#tea-break$/)
      } finally {
        await readerContext.close()
      }
    })
  })
}

test.describe('手機批次複製', () => {
  test.use({ viewport: { width: 320, height: 760 }, hasTouch: true })

  test('直接在圖層樹建立副本並保留原件與副本的離線連結', async ({ page, browser }, info) => {
    const key = 'duplicate-layer-batch-touch'
    const doc = structuredClone(venues)
    const [tea, note, notice] = doc.root.children![0]!.children!
    tea!.attributes = { id: 'tea-break' }
    note!.attributes = { id: 'organizer-note' }
    notice!.tagName = 'a'
    notice!.attributes = { href: '#tea-break', 'aria-describedby': 'organizer-note' }
    await seedEditorPage(page, key, doc)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('圖層／設定').tap()
    const drawer = page.locator('[data-compact-panel="settings"]')
    const layers = drawer.getByRole('tree', { name: '圖層', exact: true })
    const staging = layers.getByRole('treeitem', { name: '待排項目', exact: true })
    if ((await staging.getAttribute('aria-expanded')) === 'false')
      await staging.getByRole('button', { name: '展開子圖層 · 待排項目' }).tap()
    await button('多選圖層').tap()
    for (const name of ['材料領取', '茶歇說明'])
      await layers.getByRole('treeitem', { name, exact: true }).locator('.sigil-layer-label').tap()

    const actions = layerActions(page, (control) => control.tap())
    await actions.trigger.tap()
    const duplicate = actions.item('建立所選圖層副本')
    for (const action of [actions.trigger, actions.item('移動所選'), duplicate]) {
      const box = (await action.boundingBox())!
      expect(Math.min(box.height, box.width)).toBeGreaterThanOrEqual(44)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(320)
    }
    await duplicate.tap()
    const status = drawer.getByRole('status').filter({ hasText: '已建立 2 個副本' })
    await expect(status).toBeVisible()
    const frame = page.frameLocator('iframe[title="編輯畫布"]')
    const originalLink = frame.locator('#staging > a[href="#tea-break"]')
    const copyHeading = originalLink.locator('+ #tea-break-copy')
    const copyLink = copyHeading.locator('+ a[href="#tea-break-copy"]')
    await expect(copyLink).toHaveAttribute('aria-describedby', 'organizer-note')
    const selected = [
      await copyHeading.getAttribute('data-sigil-id'),
      await copyLink.getAttribute('data-sigil-id'),
    ]
    expect(
      await layers
        .getByRole('treeitem', { selected: true })
        .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-layer-id'))),
    ).toEqual(selected)
    if (info.project.name === 'chromium')
      await info.attach('mobile-batch-duplicate', {
        contentType: 'image/png',
        body: await page.screenshot(),
      })

    await drawer.getByRole('button', { name: '關閉面板', exact: true }).tap()
    const save = button('存檔')
    if (!(await save.isVisible())) await button('更多工具').tap()
    const saving = page.waitForResponse(
      (res) => res.request().method() === 'PUT' && res.url().endsWith('/sigil/pages/' + key),
    )
    await save.tap()
    expect((await saving).status()).toBe(200)
    await page.reload()
    await expect(copyLink).toHaveText('材料領取')
    await expect(originalLink).toHaveText('材料領取')

    if (!(await button('匯出').isVisible())) await button('更多工具').tap()
    await button('匯出').tap()
    const download = page.waitForEvent('download')
    await button('下載 .html').tap()
    const path = info.outputPath('layer-batch-duplicates.html')
    await (await download).saveAs(path)
    const context = await browser.newContext({ javaScriptEnabled: false })
    try {
      await context.route(/^https?:/, (route) => route.abort())
      const reader = await context.newPage()
      await reader.goto(pathToFileURL(path).href)
      await context.setOffline(true)
      for (const anchor of ['tea-break', 'tea-break-copy']) {
        await reader.locator(`a[href="#${anchor}"]`).click()
        await expect(reader).toHaveURL(new RegExp('#' + anchor + '$'))
      }
    } finally {
      await context.close()
    }
  })
})
