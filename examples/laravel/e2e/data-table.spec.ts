import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'
import { findNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const title = '週末工房課程'
const caption = '十一月週末版畫工房課程時間表（含現場教室及入場備註）'
const headers = ['時間', '課程', '教室', '講師', '備註']
const sessions = [
  ['09:00', '搓印版畫', '一樓', '葉老師', '請提早十分鐘入場'],
  ['13:30', '雙色拓印', '二樓', '鄭老師', ''],
  ['15:00', '作品交流', '展覽室', '陳老師', '開放親友參加'],
]
const finalRoom = '戶外工房'
const scheduleTsv = [headers, ...sessions].map((row) => row.join('\t')).join('\n')
const schedule: SigilDoc = {
  version: 1,
  meta: { title },
  root: {
    type: 'section',
    id: 'programme',
    tagName: 'main',
    style: {
      'max-width': '900px',
      margin: '0 auto',
      padding: '16px',
      'font-family': 'sans-serif',
    },
    children: [
      { id: 'page-title', type: 'text', tagName: 'h1', content: title },
      { id: 'intro', type: 'text', tagName: 'p', content: '課程當日請攜帶圍裙與筆記本。' },
    ],
  },
}

async function readVisibleTableText(table: Locator) {
  return table.evaluate((el) => {
    const bounds = el.parentElement!.getBoundingClientRect()
    function measure(source: Element) {
      const range = document.createRange()
      const nodes = document.createTreeWalker(source, NodeFilter.SHOW_TEXT)
      const lines: DOMRect[] = []
      while (nodes.nextNode()) {
        if (!nodes.currentNode.textContent?.trim()) continue
        range.selectNodeContents(nodes.currentNode)
        lines.push(...range.getClientRects())
      }
      const readable =
        lines.length > 0 &&
        lines.every((line) => {
          if (line.left < bounds.left - 1 || line.right > bounds.right + 1) return false
          const middle = line.y + line.height / 2
          return [line.left + 1, (line.left + line.right) / 2, line.right - 1].every((x) =>
            source.contains(document.elementFromPoint(x, middle)),
          )
        })
      return { text: source.textContent!, lines: lines.length, readable }
    }
    return {
      left: el.parentElement!.scrollLeft,
      caption: measure(el.querySelector('caption')!),
      headers: Array.from(el.querySelectorAll('thead th'), measure),
      firstSession: Array.from(el.querySelectorAll('tbody tr:first-child td'), measure),
    }
  })
}

test.describe('320 px 連續新增區塊', () => {
  test.use({ viewport: { width: 320, height: 700 }, hasTouch: true })

  test('插入表格後留在區塊庫，下一個標題接在表格後並可存檔重開', async ({ page }, info) => {
    const key = `repeat-blocks-${info.repeatEachIndex}`
    await seedEditorPage(page, key, schedule)
    const frame = page.frameLocator('iframe[title="編輯畫布"]')
    const heading = frame.getByRole('heading', { name: title, exact: true })
    await heading.scrollIntoViewIfNeeded()
    const hit = (await heading.boundingBox())!
    await page.touchscreen.tap(hit.x + hit.width / 2, hit.y + hit.height / 2)
    await expect(heading).toHaveAttribute('data-sigil-selected', '1')
    await page
      .getByRole('toolbar', { name: '元件操作' })
      .getByRole('button', { name: '在此新增區塊', exact: true })
      .tap()

    const library = page.locator('.sigil-blocks-panel')
    const search = library.getByRole('searchbox', { name: '搜尋區塊' })
    await library.getByRole('checkbox', { name: '插入後繼續新增' }).locator('..').tap()
    await search.fill('資料表格')
    await library.getByRole('button', { name: '插入 資料表格', exact: true }).tap()
    const table = frame.getByRole('table')
    await expect(table.locator('..')).toHaveAttribute('data-sigil-selected', '1')
    await expect(search).toBeVisible()
    await expect(search).toHaveValue('資料表格')
    await search.fill('標題')
    await library.getByRole('button', { name: '插入 標題', exact: true }).tap()
    const order = () =>
      frame
        .locator('main > [data-sigil-id]')
        .evaluateAll((elements) => elements.map((element) => element.getAttribute('data-sigil-id')))
    const next = frame.getByRole('heading', { level: 2 })
    await expect(next).toHaveAttribute('data-sigil-selected', '1')
    const ids = await order()
    expect(ids).toEqual([
      'page-title',
      await table.locator('..').getAttribute('data-sigil-id'),
      await next.getAttribute('data-sigil-id'),
      'intro',
    ])
    await library.getByRole('button', { name: '完成新增', exact: true }).tap()
    await expect(library).toBeHidden()

    const saving = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
    )
    await page.getByRole('button', { name: '存檔', exact: true }).tap()
    expect((await saving).status()).toBe(200)
    await page.reload()
    await expect(table).toHaveCount(1)
    expect(await order()).toEqual(ids)
  })
})

for (const touch of [false, true]) {
  test.describe(touch ? '手機製作課程時間表' : '鍵盤製作課程時間表', () => {
    const viewport = touch ? { width: 320, height: 700 } : { width: 1440, height: 900 }
    test.use({ viewport, hasTouch: touch, colorScheme: touch ? 'dark' : 'light' })

    test('從區塊庫插入，貼上課程並改動一格，復原重做、儲存與離線閱讀', async ({
      page,
      browser,
    }, info) => {
      const key = 'data-table-' + (touch ? 'touch' : 'keyboard')
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      await seedEditorPage(page, key, schedule)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const use = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const tool = async (name: string) => {
        if (touch && !(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const table = frame.getByRole('table')
      const dialog = page.locator('[data-data-table-dialog]')
      const action = (name: string) => dialog.locator('[data-data-table-action="' + name + '"]')
      const cell = (r: number, c: number) =>
        dialog.locator('[data-data-table-row="' + r + '"][data-data-table-column="' + c + '"]')
      const label = dialog.locator('[data-data-table-caption]')
      const openEditor = async () => {
        await tool('搜尋指令')
        const palette = page.locator('.sigil-command-palette')
        const query = palette.getByRole('combobox')
        await query.fill('編輯資料表格')
        const command = palette.locator('[data-command-id=edit-data-table]')
        await expect(command).toBeVisible()
        if (touch) await use(command)
        else await query.press('Enter')
        await expect(dialog).toBeVisible()
      }
      await tool(touch ? '區塊' : '新增區塊')
      const blocks = page.locator('.sigil-blocks-panel')
      const search = blocks.getByRole('searchbox', { name: '搜尋區塊' })
      await search.fill('表格')
      const insert = blocks.getByRole('button', { name: '插入 資料表格', exact: true })
      if (touch) await use(insert)
      else {
        await search.press('ArrowDown')
        await expect(insert).toBeFocused()
        await use(insert)
      }
      await expect(table).toBeVisible()
      const tableId = (await table.getAttribute('data-sigil-id'))!
      const original = await table.evaluate((el) => el.textContent)
      const firstCell = table.locator('tbody td').first()
      const firstCellId = (await firstCell.getAttribute('data-sigil-id'))!
      if (touch) {
        await expect(blocks).toBeHidden()
        await expect(table.locator('..')).toHaveAttribute('data-sigil-selected', '1')
        await expect(table).toBeInViewport()
      } else {
        await tool('頁面結構')
        const ancestors = await firstCell.evaluate((el) => {
          const ids = []
          let parent = el.parentElement
          while (parent) {
            if (parent.dataset.sigilId) ids.unshift(parent.dataset.sigilId)
            parent = parent.parentElement
          }
          return ids
        })
        const layer = (id: string) => page.locator('[role=treeitem][data-layer-id="' + id + '"]')
        for (const id of ancestors) {
          if ((await layer(id).getAttribute('aria-expanded')) === 'false')
            await layer(id).press('ArrowRight')
        }
        await layer(firstCellId).press('Enter')
        await expect(firstCell).toHaveAttribute('data-sigil-selected', '1')
      }
      const controls = page.getByRole('toolbar', { name: '元件操作', exact: true })
      const editTable = controls.locator('button[data-edit-data-table]')
      if (touch) {
        await expect(editTable).toBeFocused()
        await expect(editTable).toBeInViewport({ ratio: 1 })
        expect(
          await editTable.evaluate((el) => {
            const r = el.getBoundingClientRect()
            return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          }),
        ).toBe(true)
      } else if (!(await editTable.isVisible()))
        await use(controls.getByRole('button', { name: '更多元件操作' }))
      await use(editTable)
      await expect(dialog).toBeVisible()
      const originalCaption = await label.inputValue()
      await label.fill('不套用的草稿')
      await use(action('cancel').last())
      await expect(dialog).toHaveCount(0)
      await expect(table.locator('caption')).toHaveText(originalCaption)
      if (touch) {
        await firstCell.scrollIntoViewIfNeeded()
        const bounds = (await firstCell.boundingBox())!
        await page.touchscreen.tap(bounds.x + 8, bounds.y + bounds.height / 2)
        await expect(firstCell).toHaveAttribute('data-sigil-selected', '1')
      }
      await openEditor()
      await label.fill(caption)
      await use(action('paste'))
      const pasted = dialog.locator('[data-data-table-paste]')
      const source = await page.context().newPage()
      try {
        await source.evaluate(() => document.body.append(document.createElement('textarea')))
        const sheet = source.getByRole('textbox')
        await sheet.fill(scheduleTsv)
        await sheet.press('ControlOrMeta+a')
        await sheet.press('ControlOrMeta+c')
      } finally {
        await source.close()
        await page.bringToFront()
      }
      await pasted.press('ControlOrMeta+v')
      await expect(pasted).toHaveValue(scheduleTsv)
      await use(action('use-paste'))
      await expect(dialog.locator('[data-data-table-header="4"]')).toHaveValue(headers[4]!)
      await expect(cell(1, 4)).toHaveValue('')
      await expect(cell(1, 2)).toHaveValue(sessions[1]![2]!)
      await cell(1, 2).fill(finalRoom)
      await expect(table.locator('caption')).toHaveText(originalCaption)
      const apply = action('apply')
      const size = (await apply.boundingBox())!
      expect(size.height).toBeGreaterThanOrEqual(44)
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      if (info.project.name === 'chromium') {
        await info.attach('data-table-editor-' + (touch ? 'mobile' : 'desktop'), {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      await use(apply)
      await expect(dialog).toHaveCount(0)
      await expect(table).toHaveAccessibleName(caption)
      await expect(table.getByRole('columnheader')).toHaveText(headers)
      await expect(table.getByRole('cell', { name: finalRoom, exact: true })).toBeVisible()
      await expect(table.locator('tbody td').first()).toHaveAttribute('data-sigil-id', firstCellId)
      await tool('復原')
      await expect(table).toHaveText(original!)
      await tool('重做')
      await expect(table).toHaveAccessibleName(caption)
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      const response = await saving
      expect(response.status(), await response.text()).toBe(200)
      const saved = (await page.request.get('/sigil/pages/' + key).then((r) => r.json())) as {
        doc: SigilDoc
        revision: number
      }
      expect(saved.revision).toBe(2)
      expect(findNode(saved.doc.root, 'intro')).toEqual(schedule.root.children![1])
      expect(findNode(saved.doc.root, tableId)?.tagName).toBe('table')
      expect(findNode(saved.doc.root, firstCellId)?.content).toBe(sessions[0]![0])
      await page.reload()
      await expect(table).toHaveAccessibleName(caption)
      await expect(table.getByRole('columnheader')).toHaveText(headers)
      await expect(table.locator('tbody tr')).toHaveCount(sessions.length)
      await expect(table.locator('tbody tr').nth(1).locator('td').nth(2)).toHaveText(finalRoom)
      await tool('匯出')
      const downloading = page.waitForEvent('download')
      await use(
        page
          .getByRole('dialog', { name: '匯出 HTML' })
          .getByRole('button', { name: '下載 .html', exact: true }),
      )
      const file = info.outputPath('workshop-schedule.html')
      await (await downloading).saveAs(file)
      if (info.project.name === 'chromium' && !touch)
        await info.attach('data-table-schedule', { contentType: 'text/html', path: file })
      const reader = await browser.newContext({
        viewport,
        javaScriptEnabled: false,
        hasTouch: touch,
      })
      const http: string[] = []
      let scroll
      let across
      try {
        await reader.route(/^https?:/, (r) => {
          http.push(r.request().url())
          return r.abort()
        })
        const offline = await reader.newPage()
        await offline.goto(pathToFileURL(file).href)
        await reader.setOffline(true)
        const savedTable = offline.getByRole('table', { name: caption })
        await expect(savedTable.getByRole('columnheader')).toHaveText(headers)
        await expect(savedTable.locator('thead th[scope=col]')).toHaveCount(headers.length)
        await expect(savedTable.locator('tbody tr')).toHaveCount(sessions.length)
        for (const [i, row] of sessions.entries()) {
          const expected = row.slice()
          if (i === 1) expected[2] = finalRoom
          await expect(savedTable.locator('tbody tr').nth(i).locator('td')).toHaveText(expected)
        }
        if (touch) {
          const wrapper = savedTable.locator('..')
          await expect(wrapper).toHaveAttribute('tabindex', '0')
          let swipe
          if (info.project.name === 'chromium') {
            const gesture = await reader.newCDPSession(offline)
            const bounds = (await wrapper.boundingBox())!
            const slide = (distance: number) =>
              gesture.send('Input.synthesizeScrollGesture', {
                gestureSourceType: 'touch',
                x: Math.round(bounds.x + bounds.width / 2),
                y: Math.round(bounds.y + bounds.height / 2),
                xDistance: distance,
                yDistance: 0,
                preventFling: true,
              })
            try {
              await slide(-100)
              await expect.poll(() => wrapper.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
              swipe = await wrapper.evaluate((el) => el.scrollLeft)
              await slide(120)
              await expect
                .poll(() => wrapper.evaluate((el) => el.scrollLeft))
                .toBeLessThanOrEqual(1)
            } finally {
              await gesture.detach()
            }
          }
          const steps = [await readVisibleTableText(savedTable)]
          for (let index = 0; index < 20; index++) {
            const { left, end } = await wrapper.evaluate((el) => ({
              left: el.scrollLeft,
              end: el.scrollWidth - el.clientWidth,
            }))
            if (left >= end - 1) break
            await wrapper.press('ArrowRight', { delay: 60 })
            let last = left
            let stable = 0
            await expect
              .poll(
                async () => {
                  const current = await wrapper.evaluate((el) => el.scrollLeft)
                  stable = current > left && current === last ? stable + 1 : 0
                  last = current
                  return stable
                },
                { intervals: [40] },
              )
              .toBeGreaterThanOrEqual(3)
            steps.push(await readVisibleTableText(savedTable))
          }
          await expect(savedTable.getByRole('columnheader').last()).toBeInViewport({ ratio: 1 })
          const end = await readVisibleTableText(savedTable)
          steps.push(end)
          expect(end.caption).toMatchObject({ text: caption, readable: true })
          expect(end.caption.lines).toBeGreaterThan(1)
          expect(end.firstSession[0]).toMatchObject({ text: sessions[0]![0], readable: true })
          expect(end.firstSession.at(-1)).toMatchObject({
            text: sessions[0]!.at(-1),
            readable: true,
          })
          const reachable = headers.filter((_, index) =>
            steps.some((s) => s.headers[index]!.readable && s.firstSession[index]!.readable),
          )
          expect(reachable).toEqual(headers)
          across = { reachable, end, swipe }
        }
        scroll = await savedTable.evaluate((el) => {
          const wrapper = el.parentElement!
          return {
            moved: wrapper.scrollLeft,
            wrapper: wrapper.clientWidth,
            table: el.getBoundingClientRect().width,
            documentOverflow: document.documentElement.scrollWidth - window.innerWidth,
            overflowX: getComputedStyle(wrapper).overflowX,
          }
        })
        expect(scroll.documentOverflow).toBe(0)
        if (touch) {
          expect(scroll.moved).toBeGreaterThan(0)
          expect(scroll.overflowX).toMatch(/auto|scroll/)
        }
        if (info.project.name === 'chromium')
          await info.attach('data-table-reader-' + (touch ? 'mobile' : 'desktop'), {
            contentType: 'image/png',
            body: await offline.screenshot({ animations: 'disabled' }),
          })
      } finally {
        await reader.close()
      }
      expect(http).toEqual([])
      expect(errors).toEqual([])
      await info.attach('data-table-workflow', {
        contentType: 'application/json',
        body: JSON.stringify({
          viewport,
          revision: saved.revision,
          tableId,
          firstCellId,
          caption,
          headers,
          rows: sessions.length,
          finalRoom,
          scroll,
          across,
          applyHeight: size.height,
          errors,
          http,
        }),
      })
    })
  })
}

test('既有時間表超過宿主容量時保留草稿，縮到 5,000 個元件可儲存並重開', async ({ page }, info) => {
  const key = 'data-table-capacity'
  const doc = structuredClone(schedule)
  const onlyCell = {
    id: 'first-class',
    type: 'text',
    tagName: 'td',
    content: '報到',
    attributes: { id: 'reception' },
    className: 'first-course',
  }
  doc.root.children!.push({
    id: 'schedule-table',
    type: 'section',
    tagName: 'table',
    children: [
      { id: 'caption', type: 'text', tagName: 'caption', content: '課程' },
      {
        id: 'head',
        type: 'section',
        tagName: 'thead',
        children: [
          {
            id: 'titles',
            type: 'section',
            tagName: 'tr',
            children: [
              {
                id: 'title-col',
                type: 'text',
                tagName: 'th',
                content: '活動',
                attributes: { scope: 'col' },
              },
            ],
          },
        ],
      },
      {
        id: 'body',
        type: 'section',
        tagName: 'tbody',
        children: [{ id: 'first-row', type: 'section', tagName: 'tr', children: [onlyCell] }],
      },
    ],
  })
  const count = (node: SigilDoc['root']): number =>
    1 + (node.children ?? []).reduce((sum, child) => sum + count(child), 0)
  let nodes = count(doc.root)
  while (nodes < 4998) {
    const children: SigilDoc['root'][] = []
    doc.root.children!.push({ id: 'shelf-' + nodes++, type: 'section', children })
    while (nodes < 4998 && children.length < 60)
      children.push({ id: 'item-' + nodes++, type: 'text', content: '館藏版畫' })
  }
  await seedEditorPage(page, key, doc)
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const table = frame.getByRole('table', { name: '課程' })
  const cell = table.getByRole('cell', { name: '報到' })
  await cell.scrollIntoViewIfNeeded()
  const bounds = (await cell.boundingBox())!
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
  await expect(cell).toHaveAttribute('data-sigil-selected', '1')
  await page.getByRole('button', { name: '搜尋指令', exact: true }).press('Enter')
  const query = page.locator('.sigil-command-palette').getByRole('combobox')
  await query.fill('編輯資料表格')
  await query.press('Enter')
  const dialog = page.locator('[data-data-table-dialog]')
  const action = (key: string) => dialog.locator('[data-data-table-action="' + key + '"]')
  const paste = async (tsv: string) => {
    await action('paste').press('Enter')
    await dialog.locator('[data-data-table-paste]').fill(tsv)
    await action('use-paste').press('Enter')
    await action('apply').press('Enter')
  }
  await paste('活動\n報到\n現場示範\n作品交流')
  await expect(dialog).toContainText('5,000')
  await expect(dialog.locator('[data-data-table-row="2"][data-data-table-column="0"]')).toHaveValue(
    '作品交流',
  )
  await expect(table.locator('tbody tr')).toHaveCount(1)
  const save = page.getByRole('button', { name: '存檔', exact: true })
  await expect(save).toBeDisabled()
  await paste('活動\n報到\n現場示範')
  await expect(dialog).toHaveCount(0)
  await expect(table.locator('tbody tr')).toHaveCount(2)
  const saving = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
  )
  await save.press('Enter')
  expect((await saving).status()).toBe(200)
  const saved = (await page.request.get('/sigil/pages/' + key).then((r) => r.json())) as {
    doc: SigilDoc
    revision: number
  }
  expect(saved.revision).toBe(2)
  expect(count(saved.doc.root)).toBe(5000)
  expect(findNode(saved.doc.root, 'first-class')).toEqual(onlyCell)
  await page.reload()
  await expect(table.getByRole('cell')).toHaveText(['報到', '現場示範'])
  await info.attach('data-table-capacity', {
    contentType: 'application/json',
    body: JSON.stringify({
      beforeNodes: 4998,
      refusedNodes: 5002,
      savedNodes: count(saved.doc.root),
      revision: saved.revision,
      unchangedOriginalCell: onlyCell.id,
    }),
  })
})
