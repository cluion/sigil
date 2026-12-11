import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SigilApp } from '@cluion/sigil-app'
import type { SigilEditor } from '@cluion/sigil'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'
import { readSpreadsheetRows } from '../packages/ui/src/data-table-dialog-paste.js'
import { writeTsvRows } from '../packages/ui/src/spreadsheet-tsv.js'

// DOM snapshots try to execute scripts in the scriptless reorder preview frames.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const childIds = (parent: Locator) =>
  parent
    .locator(':scope > [data-sigil-id]')
    .evaluateAll((items) => items.map((item) => item.getAttribute('data-sigil-id')!))

const button = (host: Page | Locator, name: string) =>
  host.getByRole('button', { name, exact: true })

for (const touch of [false, true]) {
  test.describe(touch ? 'Studio 手機畫布' : 'SDK 桌面圖層', () => {
    test.use({ viewport: { width: touch ? 320 : 1440, height: 820 }, hasTouch: touch })

    test('在同一視窗編輯相簿圖說，保留跨篩選草稿並一次復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.route('**/caption-test-photo.webp', (route) =>
        route.fulfill({ path: 'examples/laravel/public/workshop-printmaking.webp' }),
      )
      const album: ComponentNode = {
        id: 'caption-album',
        type: 'section',
        children: Array.from({ length: 14 }, (_, index) => ({
          id: `figure-${index}`,
          type: 'section',
          tagName: 'figure',
          locked: index === 2,
          children: [
            {
              id: `photo-${index}`,
              type: 'image',
              style: { width: '120px', height: '72px' },
              attributes: {
                src:
                  index === 13 ? 'https://placehold.co/200x120.webp' : '/caption-test-photo.webp',
                alt: `Workshop photo ${index + 1}`,
              },
            },
            ...(index === 1
              ? []
              : [
                  {
                    id: `caption-${index}`,
                    type: 'text',
                    tagName: 'figcaption',
                    content: `Original caption ${index + 1}`,
                  },
                ]),
          ],
        })),
      }
      if (touch) {
        await page.addInitScript((section) => {
          const doc: SigilDoc = {
            version: 1,
            root: { id: 'event', type: 'section', children: [section] },
          }
          localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
        }, album)
        await page.goto('/activity/')
        const photo = page
          .frameLocator('.sigil-canvas-iframe')
          .getByRole('img', { name: 'Workshop photo 1', exact: true })
        await photo.scrollIntoViewIfNeeded()
        const bounds = (await photo.boundingBox())!
        await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
        await expect(photo).toHaveAttribute('data-sigil-selected', '1')
        await page.getByRole('button', { name: /^編輯(?: |$)/ }).tap()
      } else {
        await page.goto('/fixtures/viewport-sdk.html?sections')
        await page.evaluate((section) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children: [section] })
          engine.select('photo-0')
        }, album)
      }

      const activate = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const name = touch ? '編輯相簿圖說' : 'Edit album captions'
      const open = button(page, name)
      const dialog = page.getByRole('dialog', { name, exact: true })
      const field = (photo: number) =>
        dialog.getByRole('textbox', { name: new RegExp(`Workshop photo ${photo}$`) })
      const review = (photo: number) =>
        button(
          dialog
            .getByRole('listitem')
            .filter({ hasText: new RegExp(`Workshop photo ${photo}(?!\\d)`) }),
          touch ? '放大編輯' : 'Edit with preview',
        )
      const backToPhotos = button(dialog, touch ? '回到照片清單' : 'Back to photo list')
      const previous = button(dialog, touch ? '上一張' : 'Previous photo')
      const next = button(dialog, touch ? '下一張' : 'Next photo')
      const preview = dialog.locator('.sigil-caption-detail-photo')
      const search = dialog.getByRole('searchbox')
      const onlyMissing = dialog.getByRole('checkbox', {
        name: touch ? '只看待補圖說' : 'Missing captions only',
      })
      const apply = button(dialog, touch ? '套用圖說' : 'Apply captions')
      const frame = page.frameLocator('.sigil-canvas-iframe')
      const caption = (index: number) =>
        frame.locator(`[data-sigil-id="figure-${index}"] figcaption`)
      await activate(open)
      await expect(field(1)).toBeFocused()
      await expect(apply).toBeDisabled()
      await expect(field(3)).toHaveCount(0)
      await expect(
        dialog.getByText(touch ? /這張照片的圖說無法編輯/ : /This caption cannot be edited/),
      ).toBeVisible()
      await field(1).fill('First draft')
      await activate(button(dialog, touch ? '取消' : 'Cancel'))
      await expect(open).toBeFocused()
      await expect(caption(0)).toHaveText('Original caption 1')

      await activate(open)
      await expect(field(1)).toHaveValue('Original caption 1')
      await field(1).fill('Ink and paper\nOpening demonstration')
      if (touch) await onlyMissing.tap()
      else await onlyMissing.press('Space')
      await expect(field(1)).toHaveCount(0)
      await activate(review(2))
      await expect(next).toBeHidden()
      await expect(preview.locator('canvas')).toBeVisible()
      await field(2).fill('Second print')
      await activate(backToPhotos)
      await expect(review(2)).toBeFocused()
      await expect(field(2)).toHaveValue('Second print')
      if (touch) await onlyMissing.tap()
      else await onlyMissing.press('Space')
      await search.fill('Workshop photo')
      await activate(review(2))
      await activate(next)
      await expect(field(4)).toBeVisible()
      await field(4).fill('')
      await activate(previous)
      await expect(field(2)).toHaveValue('Second print')
      if (touch) await activate(backToPhotos)
      else await page.keyboard.press('Escape')
      await expect(review(2)).toBeFocused()
      await expect(search).toHaveValue('Workshop photo')

      await expect(field(13)).toHaveCount(0)
      await activate(review(12))
      await activate(next)
      await expect(field(13)).toBeVisible()
      await field(13).fill('Drying rack')
      await expect(preview.locator('canvas')).toBeVisible()
      if (touch)
        expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(
          1,
        )
      if (info.project.name === 'chromium')
        await info.attach('album-caption-preview', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await activate(next)
      await expect(field(14)).toBeVisible()
      await expect(
        preview.getByText(touch ? '無法顯示照片預覽。' : 'Photo preview unavailable.'),
      ).toBeVisible()
      await expect(next).toBeDisabled()
      await activate(backToPhotos)
      await expect(review(14)).toBeFocused()
      await expect(field(13)).toHaveValue('Drying rack')
      await search.fill('Original caption 4')
      await expect(field(4)).toHaveValue('')
      await expect(dialog.getByRole('status')).toHaveText(
        touch ? '4 張照片的圖說已修改' : 'Edited captions: 4',
      )
      await expect(caption(1)).toHaveCount(0)
      await expect(caption(12)).toHaveText('Original caption 13')
      if (info.project.name === 'chromium')
        await info.attach('album-captions', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      await search.fill('Workshop photo')
      await activate(button(dialog, touch ? '試算表編輯' : 'Spreadsheet editing'))
      const sheet = dialog.getByRole('region', {
        name: touch ? '試算表編輯圖說' : 'Edit captions in a spreadsheet',
      })
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        activate(button(sheet, touch ? '下載相符照片 TSV' : 'Download matching photos TSV')),
      ])
      expect(download.suggestedFilename()).toBe('sigil-album-captions.tsv')
      const stream = await download.createReadStream()
      const chunks: Buffer[] = []
      for await (const chunk of stream) chunks.push(Buffer.from(chunk))
      const parsed = readSpreadsheetRows(Buffer.concat(chunks).toString('utf8'))
      if (!parsed.ok) throw new Error('Expected a valid caption worksheet')
      const [header, ...rows] = parsed.rows.map(({ cells }) => cells)
      const saved = new Map(rows.map((row) => [row[0], row]))
      expect(saved.size).toBe(13)
      expect(saved.has('sigil:photo-2')).toBe(false)
      const editRow = (index: number, text: string, action = '') => {
        const [id, , , name, original, baseline] = saved.get(`sigil:photo-${index}`)!
        return [id!, text, action, name!, original!, baseline!]
      }
      const data = writeTsvRows([
        header!,
        editRow(5, 'Local paper\nPrepared at the studio'),
        editRow(4, '', 'remove'),
        editRow(6, 'Keep this one unchanged'),
        editRow(0, 'Preserve the existing draft'),
        [...editRow(8, 'Old worksheet').slice(0, -1), '[]'],
        ['sigil:photo-2', 'Locked caption', '', '', '', '[]'],
        editRow(9, 'Duplicate 1'),
        editRow(9, 'Duplicate 2'),
        ['sigil:other-photo', 'Missing photo', '', '', '', '[]'],
      ])
      await sheet.getByRole('textbox').fill(data)
      await activate(button(sheet, touch ? '預覽匯入' : 'Preview import'))
      const ready = sheet.getByRole('status')
      await expect(ready).toHaveText(
        touch ? '勾選 3 筆，共 3 筆可加入，略過 6 筆。' : 'Selected: 3 of 3 changes · Skipped: 6.',
      )
      const skip = sheet.getByRole('checkbox', { name: /Workshop photo 7$/ })
      if (touch) await skip.tap()
      else await skip.press('Space')
      await expect(ready).toHaveText(
        touch ? '勾選 2 筆，共 3 筆可加入，略過 6 筆。' : 'Selected: 2 of 3 changes · Skipped: 6.',
      )
      await sheet.getByRole('textbox').press('Escape')
      await expect(sheet).toBeHidden()
      await expect(button(dialog, touch ? '試算表編輯' : 'Spreadsheet editing')).toBeFocused()
      await activate(button(dialog, touch ? '試算表編輯' : 'Spreadsheet editing'))
      await expect(skip).not.toBeChecked()
      await expect(
        sheet.getByText(touch ? /保留原草稿/ : /existing caption draft was kept/),
      ).toBeVisible()
      await expect(
        sheet.getByText(touch ? /原始資料不符/ : /no longer matches the original data/),
      ).toBeVisible()
      const pageSelect = sheet.getByRole('combobox', {
        name: touch ? '顯示表格列' : 'Show worksheet rows',
      })
      await pageSelect.selectOption('1')
      await expect(
        sheet.getByText(touch ? /找不到此照片 ID/ : /absent from the current album/),
      ).toBeVisible()
      await pageSelect.selectOption('0')
      if (info.project.name === 'chromium') {
        await ready.scrollIntoViewIfNeeded()
        await info.attach('caption-worksheet-review', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      await activate(button(sheet, touch ? '加入圖說草稿' : 'Add to caption draft'))
      await expect(sheet).toBeHidden()
      await expect(search).toHaveValue('Workshop photo')
      await expect(field(6)).toHaveValue('Local paper\nPrepared at the studio')
      await expect(field(5)).toHaveValue('')
      await expect(field(7)).toHaveValue('Original caption 7')
      await expect(caption(5)).toHaveText('Original caption 6')

      await activate(apply)
      await expect(dialog).toBeHidden()
      await expect(caption(0)).toHaveText('Ink and paper Opening demonstration')
      await expect(caption(1)).toHaveText('Second print')
      await expect(caption(2)).toHaveText('Original caption 3')
      await expect(caption(3)).toHaveCount(0)
      await expect(caption(4)).toHaveCount(0)
      await expect(caption(5)).toHaveText('Local paper Prepared at the studio')
      await expect(caption(6)).toHaveText('Original caption 7')
      await expect(caption(12)).toHaveText('Drying rack')
      if (touch) {
        await button(page, '關閉面板').tap()
        const undo = button(page, '復原')
        if (!(await undo.isVisible())) await button(page, '更多工具').tap()
        await undo.tap()
      } else {
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
        )
      }
      await expect(caption(0)).toHaveText('Original caption 1')
      await expect(caption(1)).toHaveCount(0)
      await expect(caption(3)).toHaveText('Original caption 4')
      await expect(caption(4)).toHaveText('Original caption 5')
      await expect(caption(5)).toHaveText('Original caption 6')
      await expect(caption(12)).toHaveText('Original caption 13')
      expect(errors).toEqual([])
    })

    test('用卡片標題搜尋和預排同名圖層，預覽並套用', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const card = (id: string, text?: string): ComponentNode => ({
        id,
        type: 'section',
        name: 'Session card',
        style: { 'min-height': '28px', padding: '6px' },
        children: text
          ? [
              {
                id: `${id}-hidden`,
                type: 'text',
                tagName: 'h2',
                content: 'Hidden agenda',
                style: { display: 'none' },
              },
              { id: `${id}-title`, type: 'text', tagName: 'h2', content: text },
            ]
          : [],
      })
      const schedule: ComponentNode = {
        id: 'content-order-schedule',
        type: 'section',
        name: 'Schedule cards',
        style: { padding: '18px' },
        children: [
          card('ten', 'Workshop 10'),
          card('blank'),
          card('two', 'Workshop 2'),
          { ...card('divider', 'Fixed section'), locked: true },
          card('one', 'Workshop 1'),
        ],
      }
      const onCanvas = page
        .frameLocator('.sigil-canvas-iframe')
        .locator(`[data-sigil-id="${schedule.id}"]`)
      if (touch) {
        await page.addInitScript((section) => {
          const doc: SigilDoc = {
            version: 1,
            root: { id: 'event', type: 'section', children: [section] },
          }
          localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
        }, schedule)
        await page.goto('/activity/')
        await onCanvas.scrollIntoViewIfNeeded()
        const bounds = (await onCanvas.boundingBox())!
        await page.touchscreen.tap(bounds.x + 8, bounds.y + 8)
        await expect(onCanvas).toHaveAttribute('data-sigil-selected', '1')
        await button(page.getByRole('toolbar', { name: '元件操作' }), '排列子元件').tap()
      } else {
        await page.goto('/fixtures/viewport-sdk.html?sections')
        await page.evaluate(async (schedule) => {
          const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
          editor.engine.update(editor.engine.getTree().id, { children: [schedule] })
          editor.engine.select(schedule.id)
          await editor.runCommand('reorder-children')
        }, schedule)
      }
      const label = (zh: string, en: string) => (touch ? zh : en)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const dialog = page.getByRole('dialog', { name: label('排列子元件', 'Reorder children') })
      const search = dialog.getByRole('searchbox')
      const list = dialog.getByRole('listbox')
      const chosen = () =>
        list
          .getByRole('option')
          .evaluateAll((els) => els.map((el) => el.getAttribute('data-child-id')))
      await search.fill('Hidden agenda')
      await expect(list.getByRole('option')).toHaveCount(0)
      await search.fill('Workshop 2')
      await expect(list.getByRole('option')).toHaveCount(1)
      await expect(list.getByRole('option')).toHaveAccessibleName('Session card Workshop 2')
      await use(dialog.getByText(label('預排順序', 'Sort items'), { exact: true }))
      const sortBy = dialog.getByRole('combobox', { name: label('排序依據', 'Sort by') })
      await sortBy.selectOption('content')
      const ascending = ['two', 'ten', 'blank', 'divider', 'one']
      const initial = ['ten', 'blank', 'two', 'divider', 'one']
      await use(button(dialog, label('內容遞減', 'Content descending')))
      expect(await chosen()).toEqual(['ten', 'two', 'blank', 'divider', 'one'])
      await use(button(dialog, label('內容遞增', 'Content ascending')))
      expect(await chosen()).toEqual(ascending)
      await expect(dialog.getByRole('status')).toHaveText(
        label('已依內容摘要預排 3 項。', 'Sorted 3 items by content summary.'),
      )
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('sort-card-content-320.png'),
          animations: 'disabled',
        })
      expect(await childIds(onCanvas)).toEqual(initial)
      const compare = label('比較排列前後', 'Compare before and after')
      await use(button(dialog, compare))
      const preview = page.getByRole('dialog', { name: compare, exact: true })
      const target = preview.getByRole('combobox', { name: label('變動圖層', 'Changed layer') })
      await expect(target.getByRole('option', { name: /Session card · Workshop 2/ })).toHaveCount(1)
      const after = preview.getByRole('region', { name: label('排列草稿', 'Draft order') })
      const draft = after.frameLocator('iframe').locator(`[data-sigil-id="${schedule.id}"]`)
      await expect.poll(() => childIds(draft)).toEqual(ascending)
      await use(button(preview, label('套用順序', 'Apply order')))
      await expect(preview).toBeHidden()
      expect(await childIds(onCanvas)).toEqual(ascending)
      if (touch) {
        const undo = button(page, '復原')
        if (!(await undo.isVisible())) await button(page, '更多工具').tap()
        await undo.tap()
      } else
        await page.evaluate(() =>
          (window as unknown as { __sigil: SigilEditor }).__sigil.engine.undo(),
        )
      expect(await childIds(onCanvas)).toEqual(initial)
      expect(errors).toEqual([])
    })

    test('排列所選圖層會帶入勾選並保留多選', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const layers: ComponentNode = {
        id: 'schedule',
        type: 'section',
        name: 'Schedule',
        children: ['intro', 'morning', 'break', 'evening', 'divider', 'next'].map((id) => ({
          id,
          name: id === 'morning' ? 'Session 10' : id === 'evening' ? 'Session 2' : id,
          type: 'text',
          tagName: 'p',
          content: id,
          style: { 'min-height': '38px', margin: '0', padding: '4px 12px' },
          ...(id === 'divider' && { locked: true }),
        })),
      }
      if (touch) {
        await page.addInitScript((section) => {
          const doc: SigilDoc = {
            version: 1,
            root: { id: 'event', type: 'section', children: [section] },
            meta: { title: '工作坊議程' },
          }
          localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
        }, layers)
        await page.goto('/activity/')
      } else {
        await page.goto('/fixtures/viewport-sdk.html?sections')
        await page.evaluate((section) => {
          const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
          engine.update(engine.getTree().id, { children: [section] })
        }, layers)
      }
      const frame = page.frameLocator('.sigil-canvas-iframe')
      const section = frame.locator('[data-sigil-id="schedule"]')
      const node = (id: string) => section.locator(`[data-sigil-id="${id}"]`)
      const before = ['intro', 'morning', 'break', 'evening', 'divider', 'next']
      const earlierOrder = ['morning', 'intro', 'evening', 'break', 'divider', 'next']
      const swapped = ['intro', 'evening', 'break', 'morning', 'divider', 'next']
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      let actions: Locator
      if (touch) {
        const tap = async (id: string) => {
          await node(id).scrollIntoViewIfNeeded()
          const box = (await node(id).boundingBox())!
          await page.touchscreen.tap(box.x + 24, box.y + box.height / 2)
        }
        await tap('evening')
        await button(page, '畫布多選').tap()
        await tap('morning')
        actions = button(page.getByRole('group', { name: '畫布多選' }), '圖層動作')
      } else {
        const tree = page.getByRole('tree', { name: 'Layers', exact: true })
        const row = (id: string) => tree.locator(`[role="treeitem"][data-layer-id="${id}"]`)
        await row('schedule').press('ArrowRight')
        await button(page, 'Select multiple layers').press('Enter')
        await row('evening').press('Space')
        await row('morning').press('Space')
        actions = button(page, 'More layer actions')
      }
      const moveToStart = page.getByRole('menuitem', {
        name: touch ? '移到同層範圍開頭' : 'Move to start of sibling range',
        exact: true,
      })
      const moveToEnd = page.getByRole('menuitem', {
        name: touch ? '移到同層範圍結尾' : 'Move to end of sibling range',
        exact: true,
      })
      const atStart = ['morning', 'evening', 'intro', 'break', 'divider', 'next']
      const undoMove = async () => {
        if (!touch) return actions.press('ControlOrMeta+z')
        const undo = button(page, '復原')
        if (!(await undo.isVisible())) await button(page, '更多工具').tap()
        await undo.tap()
      }
      await use(actions)
      await use(moveToStart)
      await expect.poll(() => childIds(section)).toEqual(atStart)
      await expect(actions).toBeFocused()
      await expect(node('evening')).toHaveAttribute('data-sigil-selected', '1')
      await expect(node('morning')).toHaveAttribute('data-sigil-batch-selected', '1')
      await use(actions)
      await expect(moveToStart).toHaveCount(0)
      await use(moveToEnd)
      await expect
        .poll(() => childIds(section))
        .toEqual(['intro', 'break', 'morning', 'evening', 'divider', 'next'])
      await undoMove()
      await expect.poll(() => childIds(section)).toEqual(atStart)
      await undoMove()
      await expect.poll(() => childIds(section)).toEqual(before)

      const title = touch ? '排列所選圖層' : 'Reorder selected layers'
      const editor = page.getByRole('dialog', { name: title, exact: true })
      const list = editor.getByRole('listbox')
      const apply = button(editor, touch ? '套用順序' : 'Apply order')
      const selected = () => list.getByRole('option', { selected: true })
      const ids = (rows: Locator) =>
        rows.evaluateAll((options) => options.map((option) => option.getAttribute('data-child-id')))
      async function open() {
        await use(actions)
        await use(page.getByRole('menuitem', { name: title, exact: true }))
        await expect(list).toBeFocused()
        await expect(list).toHaveAttribute('aria-multiselectable', 'true')
        await expect(selected()).toHaveCount(2)
        expect(await ids(selected())).toEqual(['morning', 'evening'])
        await expect(list.locator('[data-child-id="evening"]')).toHaveAttribute('data-current', '')
        await expect(list.locator('[data-child-id="divider"]')).toHaveAttribute(
          'aria-disabled',
          'true',
        )
        await expect(apply).toBeDisabled()
      }
      async function earlier() {
        if (touch) await button(editor, '往前移').tap()
        else await list.press('Alt+ArrowUp')
        expect(await ids(list.getByRole('option'))).toEqual(earlierOrder)
        expect(await childIds(section)).toEqual(before)
      }
      await open()
      await earlier()
      await use(button(editor, touch ? '取消' : 'Cancel'))
      await expect(editor).toBeHidden()
      await expect(actions).toBeFocused()
      expect(await childIds(section)).toEqual(before)

      await open()
      const sortByName = editor.getByText(touch ? '依名稱排序' : 'Sort by name', { exact: true })
      await use(sortByName)
      await expect(
        editor.getByText(touch ? '只排序已勾選的 2 項。' : 'Sort the 2 selected items.'),
      ).toBeVisible()
      await use(button(editor, touch ? '名稱遞增' : 'Name ascending'))
      await expect(list).toBeFocused()
      expect(await ids(list.getByRole('option'))).toEqual(swapped)
      expect(await childIds(section)).toEqual(before)
      if (touch && info.project.name === 'chromium') {
        const controls = editor.locator('.sigil-reorder-sort-actions')
        await controls.scrollIntoViewIfNeeded()
        await info.attach('sort-selected-by-name-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(button(editor, touch ? '名稱遞減' : 'Name descending'))
      expect(await ids(list.getByRole('option'))).toEqual(before)
      await expect(apply).toBeDisabled()
      await use(button(editor, touch ? '復原排列' : 'Undo order change'))
      expect(await ids(list.getByRole('option'))).toEqual(swapped)
      await use(button(editor, touch ? '復原排列' : 'Undo order change'))
      expect(await ids(list.getByRole('option'))).toEqual(before)
      await use(sortByName)
      const swap = button(editor, touch ? '交換所選位置' : 'Swap selected positions')
      await use(swap)
      await expect(list).toBeFocused()
      expect(await ids(list.getByRole('option'))).toEqual(swapped)
      expect(await ids(selected())).toEqual(['evening', 'morning'])
      expect(await childIds(section)).toEqual(before)
      await use(button(editor, touch ? '復原排列' : 'Undo order change'))
      expect(await ids(list.getByRole('option'))).toEqual(before)
      await expect(apply).toBeDisabled()
      await use(button(editor, touch ? '重做排列' : 'Redo order change'))
      expect(await ids(list.getByRole('option'))).toEqual(swapped)
      if (touch && info.project.name === 'chromium') {
        await info.attach('reorder-selected-320', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(apply)
      await expect(editor).toBeHidden()
      await expect(actions).toBeFocused()
      expect(await childIds(section)).toEqual(swapped)
      await expect(node('evening')).toHaveAttribute('data-sigil-selected', '1')
      await expect(node('morning')).toHaveAttribute('data-sigil-batch-selected', '1')
      if (touch) {
        const undo = button(page, '復原')
        if (!(await undo.isVisible())) await button(page, '更多工具').tap()
        await undo.tap()
      } else await actions.press('ControlOrMeta+z')
      expect(await childIds(section)).toEqual(before)
      expect(errors).toEqual([])
    })
  })
}

async function geometry(control: Locator) {
  return control.evaluate((el) => {
    const { x, y, height, width } = el.getBoundingClientRect()
    return {
      width,
      height,
      x,
      y,
      hit: el.contains(el.ownerDocument.elementFromPoint(x + width / 2, y + height / 2)),
    }
  })
}

test('依內文區分同名章節，預排後整節套用、復原與存檔', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  const doc: SigilDoc = {
    version: 1,
    meta: { title: '版畫工作室開放日' },
    root: {
      id: 'program',
      type: 'section',
      name: '開放日流程',
      style: { padding: '24px' },
      children: [
        { id: 'title', type: 'text', tagName: 'h1', content: '版畫工作室開放日' },
        { id: 'intro', type: 'text', tagName: 'p', content: '場次安排' },
        { id: 'morning', type: 'text', tagName: 'h2', content: '工作坊' },
        { id: 'morning-intro', type: 'text', tagName: 'p', content: '帶上版畫工具。' },
        {
          id: 'morning-detail',
          type: 'text',
          tagName: 'h3',
          content: '版畫報到',
          attributes: { id: 'check-in' },
        },
        {
          id: 'link',
          type: 'text',
          tagName: 'a',
          content: '查看報到',
          attributes: { href: '#check-in' },
        },
        { id: 'afternoon', type: 'text', tagName: 'h2', content: '工作坊' },
        { id: 'afternoon-intro', type: 'text', tagName: 'p', content: '篆刻從練習印章開始。' },
        { id: 'more', type: 'text', tagName: 'h1', content: '其他活動' },
        { id: 'later', type: 'text', tagName: 'h2', content: '參觀工坊' },
      ],
    },
  }
  await page.addInitScript((initial) => {
    const key = 'sigil-demo-activity-v1'
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(initial))
  }, doc)
  await page.goto('/activity/')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const root = frame.locator('[data-sigil-id="program"]')
  const note = frame.locator('[data-sigil-id="afternoon-intro"]')
  await expect(note).toBeVisible()
  const original = doc.root.children!.map((node) => node.id)
  const reordered = [
    'title',
    'intro',
    'afternoon',
    'afternoon-intro',
    'morning',
    'morning-intro',
    'morning-detail',
    'link',
    'more',
    'later',
  ]
  await note.scrollIntoViewIfNeeded()
  const noteBox = (await note.boundingBox())!
  await page.mouse.click(noteBox.x + 12, noteBox.y + noteBox.height / 2, { button: 'right' })
  await expect(note).toHaveAttribute('data-sigil-selected', '1')
  await page.getByRole('menuitem', { name: '排列同層章節', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '排列同層章節', exact: true })
  const list = dialog.getByRole('listbox', { name: '章節順序' })
  await expect(list).toBeFocused()
  const rows = list.getByRole('option')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText('3 個內容元件 · 帶上版畫工具。')
  await expect(rows.last()).toContainText('1 個內容元件 · 篆刻從練習印章開始。')
  const search = dialog.getByRole('searchbox', { name: '搜尋章節或內文摘要' })
  await search.fill('篆刻')
  await expect(rows).toHaveCount(1)
  await search.fill('')
  await list.press('Alt+ArrowUp')
  await expect.poll(() => draftIds(list)).toEqual(['afternoon', 'morning'])
  expect(await childIds(root)).toEqual(original)
  if (info.project.name === 'chromium')
    await info.attach('section-order-studio', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
  await button(dialog, '套用順序').press('Enter')
  await expect(dialog).toBeHidden()
  await expect(note).toHaveAttribute('data-sigil-selected', '1')
  expect(await childIds(root)).toEqual(reordered)
  await expect(frame.getByRole('link', { name: '查看報到' })).toHaveAttribute('href', '#check-in')
  await button(page, '復原').press('Enter')
  expect(await childIds(root)).toEqual(original)
  await expect(button(page, '復原')).toBeDisabled()
  await button(page, '重做').press('Enter')
  await button(page, '存檔').press('Enter')
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await page.reload()
  await expect(note).toBeVisible()
  expect(await childIds(root)).toEqual(reordered)
  expect(errors).toEqual([])
})

test.describe('320px SDK 章節順序', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('觸控重排整節內容，固定鎖定章節並拒絕過期預覽', async ({ page }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections=1')
    const original = await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      engine.update(engine.getTree().id, {
        children: [
          ...['Setup', 'Welcome', 'Staff', 'Workshop', 'Review'].flatMap((name, index) => [
            { id: 'part-' + index, type: 'text', tagName: 'h2', content: name },
            {
              id: 'detail-' + index,
              type: 'text',
              tagName: 'p',
              content: name + ' instructions',
              locked: index === 2,
            },
          ]),
          {
            id: 'tail',
            type: 'section',
            children: [{ id: 'tail-heading', type: 'text', tagName: 'h1', content: 'Appendix' }],
          },
        ],
      })
      return engine.getTree().children!.map((node) => node.id)
    })
    const frame = page.frameLocator('.sigil-canvas-iframe')
    const root = frame.locator('[data-sigil-id="agenda"]')
    const note = root.locator('[data-sigil-id="detail-4"]')
    await note.scrollIntoViewIfNeeded()
    const box = (await note.boundingBox())!
    await page.touchscreen.tap(box.x + 12, box.y + box.height / 2)
    await expect(note).toHaveAttribute('data-sigil-selected', '1')
    const dialog = page.getByRole('dialog', { name: 'Reorder sibling sections', exact: true })
    const list = dialog.getByRole('listbox', { name: 'Section order' })
    const apply = button(dialog, 'Apply order')
    async function openAndMove() {
      await button(page, 'Search commands').tap()
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      await palette.getByRole('combobox').fill('Reorder sibling sections')
      await palette.getByRole('option', { name: 'Reorder sibling sections', exact: true }).tap()
      await expect(list).toBeFocused()
      await expect(list.getByRole('option')).toHaveCount(5)
      await expect(list.getByRole('option', { name: /Staff/ })).toContainText('Locked')
      await button(dialog, 'Move to start').tap()
      await expect
        .poll(() => draftIds(list))
        .toEqual(['part-0', 'part-1', 'part-2', 'part-4', 'part-3'])
      await expect(button(dialog, 'Move earlier')).toBeDisabled()
      await expect(apply).toBeEnabled()
      expect((await geometry(apply)).height).toBeGreaterThanOrEqual(44)
      expect((await geometry(apply)).hit).toBe(true)
      expect(await childIds(root)).toEqual(original)
    }
    await openAndMove()
    const undoDraft = button(dialog, 'Undo order change')
    const redoDraft = button(dialog, 'Redo order change')
    await undoDraft.tap()
    expect(await draftIds(list)).toEqual(['part-0', 'part-1', 'part-2', 'part-3', 'part-4'])
    await expect(apply).toBeDisabled()
    await redoDraft.tap()
    expect(await draftIds(list)).toEqual(['part-0', 'part-1', 'part-2', 'part-4', 'part-3'])
    const actions = await Promise.all([undoDraft, redoDraft, apply].map(geometry))
    for (const action of actions) {
      expect(action.y).toBe(actions[0]!.y)
      expect(Math.min(action.height, action.width)).toBeGreaterThanOrEqual(44)
      expect(action.hit).toBe(true)
    }
    if (info.project.name === 'chromium')
      await info.attach('section-order-sdk', {
        body: await page.screenshot(),
        contentType: 'image/png',
      })
    async function retagBoundary(tagName: string) {
      await page.evaluate((tag) => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update('tail-heading', { tagName: tag })
      }, tagName)
    }
    await retagBoundary('h3')
    await expect(dialog.getByRole('alert')).toHaveText(
      'The section content or editing state changed. Close and review the latest order.',
    )
    await expect(apply).toBeDisabled()
    await expect(undoDraft).toBeDisabled()
    expect(await childIds(root)).toEqual(original)
    await button(dialog, 'Cancel').tap()
    await retagBoundary('h1')
    await openAndMove()
    await apply.tap()
    await expect(dialog).toBeHidden()
    expect(await childIds(root)).toEqual([
      ...original.slice(0, 6),
      'part-4',
      'detail-4',
      'part-3',
      'detail-3',
      'tail',
    ])
    await expect(note).toHaveAttribute('data-sigil-selected', '1')
    expect(
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.runCommand('undo'),
      ),
    ).toBe(true)
    expect(await childIds(root)).toEqual(original)
    expect(errors).toEqual([])
  })
})

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  const touch = viewport.width === 375
  test.describe(viewport.width + 'px 排列子元件', () => {
    test.use({ viewport, hasTouch: touch })
    test('先預排活動資訊，取消保留原稿，再一次套用、復原並存檔重開', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const section = canvas.locator('#event-info')
      const root = canvas.locator('[data-sigil-id="activity-root"]')
      const heading = section.getByRole('heading', { name: '活動資訊' })
      await expect(heading).toBeAttached()
      const original = await childIds(section)
      const pageOrder = await childIds(root)
      expect(original).toHaveLength(4)
      const [title, time, place, audience] = original as [string, string, string, string]
      expect(await heading.getAttribute('data-sigil-id')).toBe(title)
      const target = [title, audience, place, time]
      const trigger = button(page.getByRole('toolbar', { name: '元件操作' }), '排列子元件')
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      const rootRow = tree.getByRole('treeitem', { name: '活動頁', exact: true })
      const sectionRow = tree.getByRole('treeitem', { name: '活動資訊', exact: true })
      const editor = page.getByRole('dialog', { name: '排列子元件', exact: true })
      const list = editor.getByRole('listbox', { name: '子元件順序', exact: true })
      const items = list.getByRole('option')
      const row = (id: string) => list.locator('[data-child-id="' + id + '"]')
      const draft = () =>
        items.evaluateAll((options) =>
          options.map((option) => option.getAttribute('data-child-id')),
        )
      const earlier = button(editor, '往前移')
      const apply = button(editor, '套用順序')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const more = button(page, '更多工具')
      async function openLayerTree() {
        if (touch) {
          const drawer = button(page, '圖層／設定')
          if ((await drawer.getAttribute('aria-expanded')) !== 'true') await drawer.tap()
          if (!(await tree.isVisible()))
            await button(page.locator('[data-compact-panel="settings"]'), '圖層').tap()
        }
        if ((await rootRow.getAttribute('aria-expanded')) === 'false') {
          if (touch) await button(tree, '展開子圖層 · 活動頁').tap()
          else await rootRow.press('ArrowRight')
        }
      }
      if (touch) {
        await section.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        const box = (await section.boundingBox())!
        await page.touchscreen.tap(box.x + 8, box.y + 8)
        await expect(section).toHaveAttribute('data-sigil-selected', '1')
        await trigger.tap()
      } else {
        await openLayerTree()
        await sectionRow.press('Shift+F10')
        await page.getByRole('menuitem', { name: '排列子元件', exact: true }).press('Enter')
      }
      await expect(list).toBeFocused()
      expect(await draft()).toEqual(original)
      await expect(apply).toBeDisabled()
      if (touch) {
        await row(audience).tap()
        await earlier.tap()
        await button(editor, '取消').tap()
      } else {
        await list.press('End')
        await list.press('Alt+ArrowUp')
        await expect(row(audience)).toHaveAttribute('aria-selected', 'true')
        await list.press('Escape')
      }
      await expect(editor).toBeHidden()
      if (touch) await expect(trigger).toBeFocused()
      expect(await childIds(section)).toEqual(original)
      await expect(button(page, '存檔')).toBeDisabled()
      if (touch) {
        await trigger.tap()
      } else {
        await page.keyboard.press('Control+k')
        const query = page.getByRole('combobox', { name: '搜尋指令', exact: true })
        await query.fill('排列子元件')
        await expect(page.getByRole('option', { name: '排列子元件', exact: true })).toBeVisible()
        await query.press('Enter')
      }
      await expect(list).toBeFocused()
      expect(await draft()).toEqual(original)
      await expect(row(time)).toContainText('活動時間')
      await expect(row(place)).toContainText('活動地點')
      await expect(row(audience)).toContainText('參加對象')
      if (touch) {
        await row(audience).tap()
        await earlier.tap()
        await earlier.tap()
        await row(place).tap()
        await earlier.tap()
      } else {
        await list.press('End')
        await list.press('Alt+ArrowUp')
        await list.press('Alt+ArrowUp')
        await expect(row(audience)).toHaveAttribute('aria-selected', 'true')
        await list.press('End')
        await list.press('Alt+ArrowUp')
        await expect(list).toBeFocused()
      }
      await expect(row(place)).toHaveAttribute('aria-selected', 'true')
      await expect(row(place)).toHaveAttribute('aria-posinset', '3')
      expect(await draft()).toEqual(target)
      expect(await childIds(section)).toEqual(original)
      await expect(apply).toBeEnabled()
      const undoDraft = button(editor, '復原排列')
      const redoDraft = button(editor, '重做排列')
      const movedAudience = [title, audience, time, place]
      if (touch) {
        await undoDraft.tap()
        expect(await draft()).toEqual(movedAudience)
        await redoDraft.tap()
      } else {
        await list.press('ControlOrMeta+z')
        expect(await draft()).toEqual(movedAudience)
        await list.press('ControlOrMeta+Shift+z')
      }
      expect(await draft()).toEqual(target)
      expect(await childIds(section)).toEqual(original)
      const controls = []
      for (const control of [
        row(place),
        earlier,
        button(editor, '往後移'),
        button(editor, '移到開頭'),
        button(editor, '移到結尾'),
        undoDraft,
        redoDraft,
        button(editor, '取消'),
        apply,
      ]) {
        const box = await geometry(control)
        if (touch) {
          expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
          expect(box.x).toBeGreaterThanOrEqual(0)
          expect(box.x + box.width).toBeLessThanOrEqual(viewport.width)
          expect(box.hit).toBe(true)
        }
        controls.push(box)
      }
      if (info.project.name === 'chromium') {
        // Let the browser's touch highlight fade before capturing the order.
        if (touch) await page.waitForTimeout(350)
        await info.attach('draft-' + viewport.width, {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      await use(apply)
      await expect(editor).toBeHidden()
      expect(await childIds(section)).toEqual(target)
      expect(await childIds(root)).toEqual(pageOrder)
      await expect(section).toHaveAttribute('data-sigil-selected', '1')
      if (info.project.name === 'chromium') {
        await section.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        await info.attach('applied-' + viewport.width, {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      if (touch) await more.tap()
      await use(button(page, '編輯歷程'))
      const log = page.getByRole('dialog', { name: '編輯歷程', exact: true })
      await expect(log.getByRole('option')).toHaveCount(2)
      const history = await log.getByRole('option').allTextContents()
      await page.keyboard.press('Escape')
      const undo = button(page, '復原')
      if (touch && !(await undo.isVisible())) await more.tap()
      await use(undo)
      expect(await childIds(section)).toEqual(original)
      await expect(undo).toBeDisabled()
      await use(button(page, '重做'))
      expect(await childIds(section)).toEqual(target)
      if (touch && (await undo.isVisible())) await more.tap()
      await use(button(page, '存檔'))
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      await expect(heading).toHaveAttribute('data-sigil-id', title)
      expect(await childIds(section)).toEqual(target)
      expect(await childIds(root)).toEqual(pageOrder)
      await expect(canvas.getByRole('link', { name: '查看活動資訊' })).toHaveAttribute(
        'href',
        '#event-info',
      )
      await openLayerTree()
      if ((await sectionRow.getAttribute('aria-expanded')) === 'false') {
        if (touch) await button(tree, '展開子圖層 · 活動資訊').tap()
        else await sectionRow.press('ArrowRight')
      }
      const children = sectionRow.locator('+ [role="group"]').getByRole('treeitem')
      await expect(children).toHaveCount(4)
      const layerOrder = await children.evaluateAll((rows) =>
        rows.map((el) => el.getAttribute('data-layer-id')),
      )
      expect(layerOrder).toEqual(target)
      expect(errors).toEqual([])
      await info.attach('reordered', {
        contentType: 'application/json',
        body: JSON.stringify({ viewport, original, target, layerOrder, history, controls }),
      })
    })
  })
}

test.describe('320px 長清單與鎖定分界', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('尋找後移到所在區域開頭，以觸控完成並保留分界前後的元件', async ({ page }, info) => {
    const entries = Array.from({ length: 65 }, (_, index) => {
      const number = String(index + 1).padStart(2, '0')
      return {
        id: 'poster-' + number,
        name: '海報 ' + number,
        type: 'text',
        tagName: 'p',
        content: '展件 ' + number,
        ...(number === '20' ? { locked: true } : {}),
      }
    })
    await page.addInitScript((children) => {
      localStorage.setItem(
        'sigil-demo-activity-v1',
        JSON.stringify({
          version: 1,
          root: { id: 'posters', name: '海報目錄', type: 'section', children },
        }),
      )
    }, entries)
    const errors = await prepareDemo(page)
    await page.goto('/activity/')
    const root = page.frameLocator('iframe[title="編輯畫布"]').locator('[data-sigil-id="posters"]')
    const original = entries.map((item) => item.id)
    expect(await childIds(root)).toEqual(original)
    const drawer = page.locator('[data-compact-panel="settings"]')
    await button(page, '圖層／設定').tap()
    const tree = page.getByRole('tree', { name: '圖層', exact: true })
    if (!(await tree.isVisible())) await button(drawer, '圖層').tap()
    await tree.getByRole('treeitem', { name: '海報目錄', exact: true }).tap()
    if ((await button(page, '圖層／設定').getAttribute('aria-expanded')) === 'true')
      await button(drawer, '關閉面板').tap()
    const direct = button(page.getByRole('toolbar', { name: '元件操作' }), '排列子元件')
    await expect(direct).toBeVisible()
    await direct.tap()
    await button(page.getByRole('dialog', { name: '排列子元件', exact: true }), '取消').tap()
    await expect(direct).toBeFocused()
    await button(page, '搜尋指令').tap()
    const palette = page.getByRole('dialog', { name: '指令面板', exact: true })
    await palette.getByRole('combobox', { name: '搜尋指令' }).fill('排列子元件')
    await palette.getByRole('option', { name: '排列子元件', exact: true }).tap()
    const editor = page.getByRole('dialog', { name: '排列子元件', exact: true })
    const list = editor.getByRole('listbox', { name: '子元件順序', exact: true })
    const options = list.getByRole('option')
    const search = editor.getByRole('searchbox', { name: '尋找子元件' })
    const first = button(editor, '移到開頭')
    await expect(options).toHaveCount(40)
    await button(editor, '下一頁').tap()
    await expect(options).toHaveCount(25)
    await expect(options.first()).toHaveAttribute('aria-posinset', '41')
    await search.fill('海報 20')
    await expect(options).toHaveCount(1)
    await expect(options.first()).toContainText('已鎖定')
    await expect(first).toBeDisabled()
    await expect(button(editor, '往後移')).toBeDisabled()
    await search.fill('海報 55')
    await expect(options).toHaveCount(1)
    await options.first().tap()
    await first.tap()
    await expect(search).toHaveValue('')
    const selected = list.getByRole('option', { selected: true })
    await expect(selected).toHaveAttribute('aria-posinset', '21')
    await expect(selected).toContainText('海報 55')
    await expect(first).toBeDisabled()
    await expect(button(editor, '往前移')).toBeDisabled()
    await expect(editor.getByRole('status')).toContainText('第 21 項')
    const position = editor.getByRole('spinbutton', { name: '移至第幾項' })
    const moveHere = button(editor, '移到此處')
    await expect(position).toHaveAccessibleDescription('請輸入 21 到 65 之間的整數。')
    await position.fill('20')
    await expect(position).toHaveAttribute('aria-invalid', 'true')
    await expect(moveHere).toBeDisabled()
    await position.fill('39')
    await moveHere.tap()
    await expect(selected).toHaveAttribute('aria-posinset', '39')
    await position.fill('21')
    await moveHere.tap()
    await expect(selected).toHaveAttribute('aria-posinset', '21')
    const apply = button(editor, '套用順序')
    const selectedBounds = await geometry(selected)
    expect(selectedBounds.hit).toBe(true)
    const moveBounds = []
    for (const name of ['往前移', '往後移', '移到開頭', '移到結尾']) {
      const bounds = await geometry(button(editor, name))
      expect(bounds.hit, name).toBe(true)
      expect(bounds.height, name).toBeGreaterThanOrEqual(44)
      moveBounds.push(bounds)
    }
    const rect = await geometry(apply)
    expect(rect.hit).toBe(true)
    expect(rect.height).toBeGreaterThanOrEqual(44)
    expect(await editor.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    expect(await childIds(root)).toEqual(original)
    if (info.project.name === 'chromium') {
      await page.waitForTimeout(350)
      await info.attach('locked-320', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    }
    await apply.tap()
    const target = Array.from(original)
    target.splice(54, 1)
    target.splice(20, 0, 'poster-55')
    expect(await childIds(root)).toEqual(target)
    await button(page, '更多工具').tap()
    await button(page, '復原').tap()
    expect(await childIds(root)).toEqual(original)
    expect(errors).toEqual([])
    await info.attach('locked-region', {
      contentType: 'application/json',
      body: JSON.stringify({
        length: target.length,
        locked: target[19],
        firstInRegion: target[20],
        directPositions: [39, 21],
        apply: rect,
        selectedBounds,
        moveBounds,
      }),
    })
  })
})

function draftIds(list: Locator, selected = false) {
  return list
    .getByRole('option', selected ? { selected: true } : {})
    .evaluateAll((rows) => rows.map((el) => el.getAttribute('data-child-id')))
}

async function openAlbumOrder(page: Page, count: number, locked?: number, touch = false) {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections=1')
  const original = await page.evaluate(
    ({ count, locked }) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      const photos = Array.from({ length: count }, (_, i) => ({
        id: 'figure-' + i,
        type: 'section',
        tagName: 'figure',
        locked: i === locked,
        children: [
          {
            id: 'photo-' + i,
            type: 'image',
            attributes: { src: 'https://placehold.co/200x120.webp', alt: 'Print ' + i },
            style: { width: '128px', height: '64px' },
          },
          { id: 'caption-' + i, type: 'text', tagName: 'figcaption', content: 'Caption ' + i },
        ],
      }))
      engine.update(engine.getTree().id, {
        children: [{ id: 'prints', type: 'section', name: 'Album', children: photos }],
      })
      return photos.map((photo) => photo.id)
    },
    { count, locked },
  )
  const album = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="prints"]')
  const selectedPhoto = album.getByRole('img', { name: 'Print 0', exact: true })
  await selectedPhoto.scrollIntoViewIfNeeded()
  const photoBox = (await selectedPhoto.boundingBox())!
  const x = photoBox.x + photoBox.width / 2
  const y = photoBox.y + photoBox.height / 2
  if (touch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  await expect(selectedPhoto).toHaveAttribute('data-sigil-selected', '1')
  const toolbar = page.locator('.sigil-selection-toolbar')
  const trigger = button(toolbar, 'Arrange album photos')
  if (!(await trigger.isVisible())) {
    const more = button(toolbar, 'More component actions')
    if (touch) await more.tap()
    else await more.click()
  }
  if (touch) await trigger.tap()
  else await trigger.click()
  const dialog = page.getByRole('dialog', { name: 'Arrange album photos', exact: true })
  const list = dialog.getByRole('listbox', { name: 'Photo order' })
  await expect(list).toBeFocused()
  return {
    album,
    dialog,
    errors,
    list,
    original,
    row: (index: number) => list.locator('[data-child-id="figure-' + index + '"]'),
  }
}

test('拖曳相簿把手預排順序，保護鎖定邊界並一次套用及復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const { album, dialog, errors, list, original, row } = await openAlbumOrder(page, 6, 3)
  const grip = '[data-reorder-grip]'
  const indicator = list.locator('[data-reorder-drop]')
  await expect(row(3).locator(grip)).toHaveCount(0)

  async function dragAfter(source: number, target: number) {
    const start = await geometry(row(source).locator(grip))
    const end = await geometry(row(target))
    expect(start.hit).toBe(true)
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
    await page.mouse.down()
    await page.mouse.move(end.x + end.width / 2, end.y + end.height * 0.72, { steps: 8 })
    await expect(list).toHaveAttribute('data-reorder-dragging', '')
  }

  await dragAfter(1, 2)
  await expect(row(2)).toHaveAttribute('data-reorder-drop', 'after')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(dialog).toBeVisible()
  await expect(indicator).toHaveCount(0)
  expect(await draftIds(list)).toEqual(original)

  await dragAfter(1, 4)
  await expect(indicator).toHaveCount(0)
  await page.mouse.up()
  expect(await draftIds(list)).toEqual(original)

  // Reset any edge scroll from the preceding drag so row 0 is fully visible.
  await list.evaluate((element) => element.scrollTo(0, 0))
  await dragAfter(1, 0)
  await expect(indicator).toHaveCount(0)
  await page.mouse.up()
  expect(await draftIds(list)).toEqual(original)

  await dragAfter(1, 2)
  await expect(row(2)).toHaveAttribute('data-reorder-drop', 'after')
  await page.mouse.up()
  expect(await draftIds(list)).toEqual([0, 2, 1, 3, 4, 5].map((i) => original[i]))
  await expect(row(1)).toHaveAttribute('aria-selected', 'true')

  await button(dialog, 'Select multiple').click()
  await row(0).click()
  expect(await draftIds(list, true)).toEqual([original[0], original[1]])
  await dragAfter(1, 2)
  await expect(row(2)).toHaveAttribute('data-reorder-drop', 'after')
  if (info.project.name === 'chromium') {
    const path = info.outputPath('album-order-drag.png')
    await dialog.screenshot({ path, animations: 'disabled' })
    await info.attach('album-order-drag', {
      path,
      contentType: 'image/png',
    })
  }
  await page.mouse.up()
  const ordered = [2, 0, 1, 3, 4, 5].map((i) => original[i])
  expect(await draftIds(list)).toEqual(ordered)
  await button(dialog, 'Undo order change').click()
  expect(await draftIds(list)).toEqual([0, 2, 1, 3, 4, 5].map((i) => original[i]))
  expect(await draftIds(list, true)).toEqual([original[0], original[1]])
  await button(dialog, 'Redo order change').click()
  expect(await draftIds(list)).toEqual(ordered)
  expect(await childIds(album)).toEqual(original)
  await button(dialog, 'Apply order').click()
  await expect(dialog).toBeHidden()
  expect(await childIds(album)).toEqual(ordered)
  await expect(album.locator('[data-sigil-id="figure-1"] figcaption')).toHaveText('Caption 1')
  await button(page, 'Search commands').press('ControlOrMeta+z')
  await expect.poll(() => childIds(album)).toEqual(original)
  expect(errors).toEqual([])
})

test.describe('320px 照片排序拖曳', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('觸控拖曳在清單邊緣自動捲動，離開把手後仍能放置照片', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Real touch sequences require the Chromium CDP driver.')
    const { album, dialog, errors, list, original, row } = await openAlbumOrder(
      page,
      12,
      undefined,
      true,
    )
    const grip = await geometry(row(0).locator('[data-reorder-grip]'))
    const box = await geometry(list)
    expect(grip.width).toBeGreaterThanOrEqual(44)
    expect(grip.height).toBeGreaterThanOrEqual(44)
    expect(grip.hit).toBe(true)
    const session = await page.context().newCDPSession(page)
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      position?: { x: number; y: number },
    ) => session.send('Input.dispatchTouchEvent', { type, touchPoints: position ? [position] : [] })
    const x = box.x + box.width / 2
    const indicator = list.locator('[data-reorder-drop]')
    try {
      await touch('touchStart', { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 })
      await touch('touchMove', { x, y: box.y + box.height - 8 })
      await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(110)
      const center = { x, y: box.y + box.height / 2 }
      await touch('touchMove', center)
      await expect
        .poll(() =>
          indicator.evaluateAll(
            (rows, point) =>
              rows.some((row) => row.contains(document.elementFromPoint(point.x, point.y))),
            center,
          ),
        )
        .toBe(true)
      const index = Number(await indicator.getAttribute('aria-posinset')) - 1
      const after = (await indicator.getAttribute('data-reorder-drop')) === 'after'
      expect(index).toBeGreaterThan(2)
      await touch('touchEnd')
      const ordered = original.slice(1)
      ordered.splice(index - (after ? 0 : 1), 0, original[0]!)
      expect(await draftIds(list)).toEqual(ordered)
      expect(await childIds(album)).toEqual(original)
      await button(dialog, 'Apply order').tap()
      await expect(dialog).toBeHidden()
      expect(await childIds(album)).toEqual(ordered)
      expect(errors).toEqual([])
    } finally {
      await session.detach()
    }
  })
})

async function openAlbumDraft(
  page: Page,
  count: number,
  mode: 'page-end' | 'append' | 'selected' = 'page-end',
) {
  const append = mode === 'append'
  const atSelection = mode === 'selected'
  const errors = await prepareDemo(page)
  await page.route('**/draft-print-*.webp', (route) => {
    const file = route.request().url().endsWith('/draft-print-2.webp')
      ? 'placeholder.svg'
      : 'workshop-printmaking.webp'
    return route.fulfill({ path: 'examples/laravel/public/' + file })
  })
  const sample = (i: number, name: string): ComponentNode => ({
    id: 'draft-print-' + i,
    type: 'image',
    name,
    attributes: { src: '/draft-print-' + i + '.webp', alt: name },
    style: { width: '128px' },
  })
  const photos = Array.from({ length: count }, (_, i) => sample(i + 1, '版畫 ' + (i + 1)))
  const existing: ComponentNode = {
    id: 'existing-album',
    name: '原相簿',
    type: 'section',
    style: { display: 'grid', 'grid-template-columns': 'repeat(2, minmax(0, 1fr))' },
    children: ['原相簿合照', '原相簿花絮'].map((name, i) => ({
      id: 'existing-figure-' + i,
      type: 'section',
      tagName: 'figure',
      style: { margin: '0', 'min-width': '0' },
      children: [
        {
          ...sample(count + i + 1, name),
          style: { width: '100%', height: 'auto', 'aspect-ratio': '4 / 3', 'object-fit': 'cover' },
        },
      ],
    })),
  }
  const destination: ComponentNode = {
    id: 'album-placement',
    type: 'section',
    name: '展品介紹',
    style: { padding: '20px' },
    children: [{ id: 'album-intro', type: 'text', content: '展品記錄與說明' }],
  }
  const initial: SigilDoc = {
    version: 1,
    root: {
      id: 'draft-album-page',
      type: 'section',
      children: append ? [existing, ...photos] : atSelection ? [destination, ...photos] : photos,
    },
  }
  await page.addInitScript((doc) => {
    localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
  }, initial)
  await page.goto('/activity/')
  const root = page
    .frameLocator('iframe[title="編輯畫布"]')
    .locator('[data-sigil-id="draft-album-page"]')
  const activate = (control: Locator) => (mode === 'page-end' ? control.click() : control.tap())
  if (append) {
    const anchor = root.getByRole('img', { name: '原相簿合照', exact: true })
    await anchor.scrollIntoViewIfNeeded()
    const { x, y, width, height } = (await anchor.boundingBox())!
    await page.touchscreen.tap(x + width / 2, y + height / 2)
    const toolbar = page.getByRole('toolbar', { name: '元件操作' })
    const add = button(toolbar, '在此照片後加入')
    if (!(await add.isVisible())) await button(toolbar, '更多元件操作').tap()
    await add.tap()
  } else {
    if (atSelection) {
      const target = root.locator('[data-sigil-id="album-placement"]')
      await target.scrollIntoViewIfNeeded()
      const { x, y } = (await target.boundingBox())!
      await page.touchscreen.tap(x + 8, y + 8)
      await expect(target).toHaveAttribute('data-sigil-selected', '1')
      const toolbar = page.getByRole('toolbar', { name: '元件操作' })
      const insert = button(toolbar, '在此插入圖片')
      if (!(await insert.isVisible())) {
        await button(toolbar, '更多元件操作').tap()
        await toolbar.getByRole('searchbox', { name: '搜尋元件操作' }).fill('在此插入圖片')
      }
      await insert.tap()
    } else await button(page, '素材庫').click()
    await activate(button(page.getByRole('dialog'), '建立相簿'))
  }
  const picker = page.getByRole('dialog')
  await activate(picker.getByRole('tab', { name: '本頁圖片', exact: true }))
  if (mode === 'page-end') {
    for (const photo of photos) await activate(button(picker, photo.name!))
  } else {
    await picker.getByRole('searchbox').fill('版畫')
    await activate(button(picker, `全選目前結果（${count}）`))
  }
  const review = button(picker, (append ? '檢查照片' : '編排相簿') + '（' + count + '）')
  await activate(review)
  const list = picker.getByRole('list', { name: append ? '檢查新增照片' : '編排相簿' })
  const rows = list.getByRole('listitem')
  const order = () => rows.locator('strong').allTextContents()
  await expect(rows).toHaveCount(count)
  return { errors, list, order, picker, review, root, rows }
}

test.describe('指定位置插入相簿', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

  test('長相簿可搜尋並跳到後段照片，載入後保留跨頁焦點草稿', async ({ page }, info) => {
    await prepareDemo(page)
    let loadPhoto!: () => void
    const slowPhoto = new Promise<void>((resolve) => {
      loadPhoto = resolve
    })
    await page.route('**/album-archive-*.webp', async (route) => {
      if (route.request().url().endsWith('/album-archive-74.webp')) await slowPhoto
      await route.fulfill({ path: 'examples/laravel/public/workshop-printmaking.webp' })
    })
    const initial: SigilDoc = {
      version: 1,
      root: {
        id: 'archive-page',
        type: 'section',
        children: [
          {
            id: 'archive-album',
            type: 'section',
            name: '展覽相簿',
            style: { display: 'grid', 'grid-template-columns': 'repeat(2, minmax(0, 1fr))' },
            children: Array.from({ length: 78 }, (_, index) => {
              const n = index + 1
              return {
                type: 'section',
                tagName: 'figure',
                id: `archive-figure-${n}`,
                style: { margin: '0', 'min-width': '0' },
                children: [
                  {
                    type: 'image',
                    id: `archive-photo-${n}`,
                    locked: n === 64 || undefined,
                    attributes: { src: `/album-archive-${n}.webp`, alt: `展覽紀錄 ${n}` },
                    style: {
                      width: '100%',
                      height: 'auto',
                      'aspect-ratio': '1 / 1',
                      'object-fit': 'cover',
                    },
                  },
                  {
                    type: 'text',
                    tagName: 'figcaption',
                    id: `archive-caption-${n}`,
                    content: n === 74 ? '靛青試色' : `展品 ${n}`,
                  },
                ],
              }
            }),
          },
        ],
      },
    }
    await page.addInitScript((doc) => {
      localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
    }, initial)
    try {
      await page.goto('/activity/', { waitUntil: 'domcontentloaded' })
      const canvas = page.frameLocator('iframe[title="編輯畫布"]')
      const photo = (n: number) => canvas.locator(`[data-sigil-id="archive-photo-${n}"]`)
      const anchor = photo(13)
      await anchor.scrollIntoViewIfNeeded()
      await expect
        .poll(() => anchor.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0)
      const box = (await anchor.boundingBox())!
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
      const toolbar = page.getByRole('toolbar', { name: '元件操作' })
      const adjust = button(toolbar, '調整相簿版面')
      if (!(await adjust.isVisible())) {
        await button(toolbar, '更多元件操作').tap()
        await toolbar.getByRole('searchbox', { name: '搜尋元件操作' }).fill('調整相簿版面')
      }
      await adjust.tap()
      const editor = page.getByRole('dialog', { name: '調整相簿版面', exact: true })
      const pages = editor.getByRole('group', { name: '相簿預覽範圍' })
      const range = pages.getByRole('status')
      const preview = editor.frameLocator('iframe')
      const scrollPreview = editor.getByRole('region', { name: '捲動預覽內容', exact: true })
      const figures = preview.locator('figure')
      const selected = preview.locator('[data-sigil-preview-current]')
      const chooser = editor.getByRole('combobox', { name: '照片', exact: true })
      const focus = editor.getByRole('slider', { name: '水平焦點' })
      const grip = button(editor, '拖曳調整構圖')
      await expect(range).toHaveText('第 13–24 張，共 78 張')
      await expect(figures).toHaveCount(12)
      await expect(figures.first().getByRole('img', { name: '展覽紀錄 13' })).toBeVisible()
      await editor.getByText('調整裁切焦點', { exact: true }).tap()
      await expect(chooser).toHaveValue('archive-photo-13')
      await expect(focus).toBeEnabled()
      await expect(grip).toBeVisible()
      await scrollPreview.press('End')
      await expect.poll(() => scrollPreview.evaluate((view) => view.scrollTop)).toBeGreaterThan(0)
      await expect(grip).toBeHidden()
      await scrollPreview.press('Home')
      await expect(grip).toBeVisible()
      await focus.press('Home')
      await expect(selected).toHaveCSS('object-position', '0% 50%')
      const findPhoto = button(editor, '搜尋照片')
      const search = editor.getByRole('searchbox', { name: '搜尋照片' })
      const matches = editor.getByRole('combobox', { name: '相符照片' })
      await findPhoto.tap()
      await expect(search).toBeFocused()
      await search.fill('找不到的圖說')
      await expect(editor.getByText('找不到相符照片。', { exact: false })).toBeVisible()
      await expect(matches).toBeDisabled()
      await search.press('Enter')
      await expect(range).toHaveText('第 13–24 張，共 78 張')
      await search.press('Escape')
      await expect(search).toBeHidden()
      await expect(findPhoto).toBeFocused()
      await expect(chooser).toHaveValue('archive-photo-13')
      await expect(focus).toHaveValue('0')
      await findPhoto.press('Enter')
      await search.fill('靛青試色')
      await expect(editor.getByText('找到 1 張照片', { exact: true })).toBeVisible()
      await expect(matches.getByRole('option', { name: /74.*靛青試色/ })).toHaveCount(1)
      await expect(range).toHaveText('第 13–24 張，共 78 張')
      if (info.project.name === 'chromium') {
        const path = info.outputPath('album-photo-search.png')
        await editor.screenshot({ path, animations: 'disabled' })
        await info.attach('album-photo-search', { path, contentType: 'image/png' })
      }
      await search.press('Enter')
      await expect(search).toBeHidden()
      await expect(chooser).toHaveValue('archive-photo-74')
      await expect(chooser).toBeFocused()
      await expect(range).toHaveText('第 73–78 張，共 78 張')
      await expect(figures).toHaveCount(6)
      await expect(selected).toHaveAttribute('data-preview-placeholder', 'image')
      await expect(focus).toBeDisabled()
      loadPhoto()
      await expect(selected).toHaveAttribute('alt', '展覽紀錄 74')
      await expect(focus).toBeEnabled()
      if (info.project.name === 'chromium') {
        await grip.scrollIntoViewIfNeeded()
        const { x, y, width, height, hit } = await geometry(grip)
        expect(hit).toBe(true)
        const start = { x: x + width / 2, y: y + height / 2 }
        const touch = await page.context().newCDPSession(page)
        try {
          async function dragCrop() {
            await touch.send('Input.dispatchTouchEvent', {
              type: 'touchStart',
              touchPoints: [start],
            })
            await touch.send('Input.dispatchTouchEvent', {
              type: 'touchMove',
              touchPoints: [{ ...start, x: Math.max(4, start.x - 120) }],
            })
            await expect(focus).toHaveValue('100')
          }
          await dragCrop()
          await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
          await expect(focus).toHaveValue('50')
          await expect(selected).toHaveCSS('object-position', '50% 50%')
          await dragCrop()
          await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        } finally {
          await touch.detach()
        }
      } else await focus.press('End')
      await expect(selected).toHaveCSS('object-position', '100% 50%')
      const copyFocus = button(editor, '套用焦點到其他照片')
      await copyFocus.tap()
      const batch = editor.getByRole('region', { name: '套用焦點到其他照片', exact: true })
      const filterDestinations = batch.getByRole('searchbox', { name: '篩選目的照片' })
      const addFocusEdits = button(batch, '加入焦點草稿')
      await expect(filterDestinations).toBeFocused()
      await expect(addFocusEdits).toBeDisabled()
      await filterDestinations.fill('#62')
      await expect(batch.getByRole('checkbox', { name: /^62/ })).toHaveCount(1)
      await batch.getByRole('checkbox', { name: /^62/ }).check()
      await filterDestinations.press('Escape')
      await expect(batch).toBeHidden()
      await expect(copyFocus).toBeFocused()
      await expect(editor.getByText('草稿變更（2）', { exact: true })).toBeVisible()
      await copyFocus.tap()
      await filterDestinations.fill('#62')
      await batch.getByRole('checkbox', { name: /^62/ }).check()
      await filterDestinations.fill('#63')
      await button(batch, '全選相符照片').tap()
      await expect(batch.getByRole('status')).toHaveText('已選 2 張照片')
      if (info.project.name === 'chromium') {
        const path = info.outputPath('album-focus-batch.png')
        await batch.screenshot({ path, animations: 'disabled' })
        await info.attach('album-focus-batch', { path, contentType: 'image/png' })
      }
      await filterDestinations.fill('#64')
      await expect(batch.getByRole('checkbox')).toHaveCount(0)
      await expect(batch.getByRole('status')).toContainText('仍保留 2 張勾選')
      await addFocusEdits.tap()
      await expect(batch).toBeHidden()
      await expect(editor.getByText('已將焦點加入 2 張照片的草稿。', { exact: true })).toBeVisible()
      await expect(photo(62)).toHaveCSS('object-position', '50% 50%')
      if (info.project.name === 'chromium') {
        const path = info.outputPath('long-album-crop-focus.png')
        await editor.screenshot({ path, animations: 'disabled' })
        await info.attach('long-album-crop-focus', { path, contentType: 'image/png' })
      }
      const compare = editor.getByRole('group', { name: '版面對照', exact: true })
      await button(compare, '同時對照').tap()
      const baselinePane = editor.getByRole('region', { name: '套用前', exact: true })
      const draftPane = editor.getByRole('region', { name: '套用後', exact: true })
      const baselineScroll = baselinePane.getByRole('region', { name: '捲動預覽內容' })
      const draftScroll = draftPane.getByRole('region', { name: '捲動預覽內容' })
      const baselineSelected = baselinePane
        .frameLocator('iframe')
        .locator('[data-sigil-preview-current]')
      const draftSelected = draftPane.frameLocator('iframe').locator('[data-sigil-preview-current]')
      await expect(baselineSelected).toHaveAttribute('alt', '展覽紀錄 74')
      await expect(draftSelected).toHaveAttribute('alt', '展覽紀錄 74')
      await draftScroll.press('End')
      await expect.poll(() => baselineScroll.evaluate((view) => view.scrollTop)).toBeGreaterThan(40)
      await button(pages, '前一組照片').press('Enter')
      await expect(range).toHaveText('第 61–72 張，共 78 張')
      await expect(baselineSelected).toHaveAttribute('alt', '展覽紀錄 61')
      await expect(draftSelected).toHaveAttribute('alt', '展覽紀錄 61')
      await chooser.selectOption('archive-photo-62')
      await expect(baselineSelected).toHaveCSS('object-position', '50% 50%')
      await expect(draftSelected).toHaveCSS('object-position', '100% 50%')
      await button(editor, '桌面').tap()
      await expect(draftSelected).toHaveCSS('object-position', '50% 50%')
      await button(editor, '手機').tap()
      await expect(draftSelected).toHaveCSS('object-position', '100% 50%')
      await chooser.selectOption('archive-photo-61')
      await button(compare, '套用後').tap()
      await expect(figures).toHaveCount(12)
      await expect(selected).toHaveAttribute('alt', '展覽紀錄 61')
      await findPhoto.tap()
      await search.fill('ARCHIVE-13.WEBP')
      await expect(matches.getByRole('option', { name: /13.*album-archive-13.webp/ })).toHaveCount(
        1,
      )
      await search.fill('＃１３')
      await expect(editor.getByText('找到 1 張照片', { exact: true })).toBeVisible()
      await search.press('ArrowDown')
      await expect(matches).toBeFocused()
      await expect(matches).toHaveValue('archive-photo-13')
      await expect(range).toHaveText('第 61–72 張，共 78 張')
      await button(editor, '查看照片').tap()
      await expect(selected).toHaveCSS('object-position', '0% 50%')
      const review = editor.locator('.sigil-album-review')
      await review.getByText('草稿變更（4）', { exact: true }).tap()
      await expect(review.getByRole('button', { name: /^62.*展覽紀錄 62/ })).toContainText(
        '50% 50% 改為 100% 50%',
      )
      const earlierEdit = review.getByRole('button', { name: /^13.*展覽紀錄 13/ })
      await expect(earlierEdit).toContainText('50% 50% 改為 0% 50%')
      const lateEdit = review.getByRole('button', { name: /^74.*展覽紀錄 74/ })
      await expect(lateEdit).toContainText('50% 50% 改為 100% 50%')
      await review.getByRole('button', { name: /^撤回 74.*展覽紀錄 74/ }).press('Enter')
      await expect(lateEdit).toHaveCount(0)
      await expect(review.getByRole('button', { name: /^63.*展覽紀錄 63/ })).toBeFocused()
      await expect(range).toHaveText('第 13–24 張，共 78 張')
      await expect(selected).toHaveCSS('object-position', '0% 50%')
      await button(review, '復原撤回').press('Enter')
      await expect(lateEdit).toBeFocused()
      await lateEdit.press('Enter')
      await expect(range).toHaveText('第 73–78 張，共 78 張')
      await expect(selected).toHaveAttribute('alt', '展覽紀錄 74')
      await expect(scrollPreview).toBeFocused()
      await expect(photo(74)).toHaveCSS('object-position', '50% 50%')
      await button(editor, '套用版面').tap()
      await expect(editor).toBeHidden()
      await expect(photo(13)).toHaveCSS('object-position', '0% 50%')
      await expect(photo(74)).toHaveCSS('object-position', '100% 50%')
      await expect(photo(61)).toHaveCSS('object-position', '50% 50%')
      await expect(photo(62)).toHaveCSS('object-position', '100% 50%')
      await expect(photo(63)).toHaveCSS('object-position', '100% 50%')
      await expect(photo(64)).toHaveCSS('object-position', '50% 50%')
      const undo = button(page, '復原')
      if (!(await undo.isVisible())) await button(page, '更多工具').tap()
      await undo.tap()
      await expect(photo(13)).toHaveCSS('object-position', '50% 50%')
      await expect(photo(74)).toHaveCSS('object-position', '50% 50%')
      await expect(photo(62)).toHaveCSS('object-position', '50% 50%')
      await expect(photo(63)).toHaveCSS('object-position', '50% 50%')
    } finally {
      loadPhoto()
    }
  })

  test('在窄版編排並插入相簿，位置、排序和圖說可一次復原', async ({ page }, info) => {
    const { errors, order, picker, review, root, rows } = await openAlbumDraft(page, 2, 'selected')
    const destination = root.locator('[data-sigil-id="album-placement"]')
    const rootBefore = await childIds(root)
    const position = picker.getByRole('combobox', { name: '插入位置', exact: true })
    await expect(position).toHaveValue('after')
    await expect(position).toHaveAccessibleDescription(/展品介紹/)
    await position.selectOption('first')
    const first = rows.filter({ hasText: '版畫 1' })
    const alt = first.locator('[data-album-field=alt]')
    const caption = first.locator('[data-album-field=caption]')
    await alt.fill('工房展示的木刻版畫')
    await caption.fill('紅色試印')
    await button(first, '往後移 · 1. 版畫 1').tap()
    await button(picker, '預覽版面').tap()
    const layout = picker.getByRole('region', { name: '相簿照片', exact: true })
    await button(picker, '手機').tap()
    const columns = picker.getByRole('combobox', { name: '手機欄數', exact: true })
    const spacing = picker.getByRole('combobox', { name: '照片間距', exact: true })
    const ratio = picker.getByRole('combobox', { name: '裁切比例', exact: true })
    await expect(columns).toHaveValue('auto')
    await columns.selectOption('2')
    await spacing.selectOption('compact')
    await ratio.selectOption('1 / 1')
    await expect(layout.getByText('紅色試印', { exact: true })).toBeVisible()
    await expect(position).toHaveValue('first')
    await expect(picker.locator('.sigil-media-panel')).toBeInViewport({ ratio: 1 })
    await button(picker, '編輯圖說').tap()
    const photoChoice = picker.getByRole('combobox', { name: '照片', exact: true })
    await photoChoice.selectOption('1')
    const liveCaption = picker.getByRole('textbox', { name: '圖說', exact: true })
    await expect(liveCaption).toHaveValue('紅色試印')
    await liveCaption.fill('手機校對試印')
    await expect(layout.locator('figure').nth(1).locator('figcaption')).toHaveText('手機校對試印')
    await button(picker, '平板').tap()
    await expect(photoChoice).toHaveValue('1')
    await expect(liveCaption).toHaveValue('手機校對試印')
    await button(picker, '手機').tap()
    if (info.project.name === 'chromium') {
      const path = info.outputPath('mobile-album-layout-preview.png')
      await picker.locator('.sigil-media-panel').screenshot({ path, animations: 'disabled' })
      await info.attach('mobile-album-layout-preview', { path, contentType: 'image/png' })
    }
    await button(picker, '完成編輯').tap()
    await expect(columns).toHaveValue('2')
    await button(picker, '調整裁切焦點').tap()
    const horizontal = picker.getByRole('slider', { name: '水平焦點' })
    const vertical = picker.getByRole('slider', { name: '垂直焦點' })
    await expect(photoChoice).toHaveValue('1')
    await expect(horizontal).toBeEnabled()
    await expect(vertical).toBeDisabled()
    if (info.project.name === 'chromium') {
      const photo = layout.locator('figure img').nth(1)
      await photo.scrollIntoViewIfNeeded()
      const { x, y, width, height } = (await photo.boundingBox())!
      const session = await page.context().newCDPSession(page)
      try {
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: x + width * 0.65, y: y + height / 2 }],
        })
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: x + width * 0.25, y: y + height / 2 }],
        })
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await expect(horizontal).toHaveValue('100')
        await button(picker, '置中').tap()
      } finally {
        await session.detach()
      }
    }
    await horizontal.press('End')
    await expect(layout.locator('figure img').nth(1)).toHaveCSS('object-position', '100% 50%')
    await expect(layout.locator('figure img').first()).toHaveCSS('object-position', '50% 50%')
    await button(picker, '平板').tap()
    await expect(horizontal).toHaveValue('100')
    await expect(layout.locator('figure img').nth(1)).toHaveCSS('object-position', '100% 50%')
    await button(picker, '手機').tap()
    if (info.project.name === 'chromium') {
      const path = info.outputPath('album-photo-crop-focus.png')
      await picker.locator('.sigil-media-panel').screenshot({ path, animations: 'disabled' })
      await info.attach('album-photo-crop-focus', { path, contentType: 'image/png' })
    }
    await button(picker, '完成構圖').tap()
    await button(picker, '返回編排').tap()
    await button(picker, '繼續選圖').tap()
    await expect(position).toHaveValue('first')
    await picker.getByRole('searchbox').fill('版畫 1')
    await button(picker, '取消選取目前結果（1）').tap()
    await expect(button(picker, '編排相簿（1）')).toBeEnabled()
    await button(picker, '全選目前結果（1）').tap()
    if (info.project.name === 'chromium') {
      const path = info.outputPath('album-select-filtered-photos.png')
      await picker.locator('.sigil-media-panel').screenshot({ path, animations: 'disabled' })
    }
    await review.tap()
    await expect(position).toHaveValue('first')
    await expect(caption).toHaveValue('手機校對試印')
    await expect(alt).toHaveValue('工房展示的木刻版畫')
    expect(await order()).toEqual(['1. 版畫 2', '2. 版畫 1'])
    expect(await childIds(destination)).toEqual(['album-intro'])
    if (info.project.name === 'chromium') {
      const path = info.outputPath('positioned-album-review.png')
      await picker.locator('.sigil-media-panel').screenshot({ path, animations: 'disabled' })
      await info.attach('positioned-album-review', { path, contentType: 'image/png' })
    }
    await button(picker, '預覽版面').tap()
    await expect(button(picker, '手機')).toHaveAttribute('aria-pressed', 'true')
    await expect(columns).toHaveValue('2')
    await expect(spacing).toHaveValue('compact')
    await expect(ratio).toHaveValue('1 / 1')
    await expect(layout.locator('figure img').nth(1)).toHaveCSS('object-position', '100% 50%')
    await button(picker, '插入相簿').tap()
    await expect(picker).toBeHidden()
    const album = destination.locator(':scope > section:first-child')
    await expect(album).toHaveAttribute('aria-label', '相簿')
    await expect(album).toHaveAttribute('data-sigil-selected', '1')
    await expect(album.locator('img')).toHaveCount(2)
    await expect(album.locator('img').first()).toHaveAttribute('src', '/draft-print-2.webp')
    await expect(album.locator('img').last()).toHaveAttribute('alt', '工房展示的木刻版畫')
    await expect(album.locator('img').last()).toHaveCSS('object-position', '100% 50%')
    await expect(album.locator('figcaption')).toHaveText('手機校對試印')
    await expect(album.locator('img').first()).toHaveCSS('aspect-ratio', '1 / 1')
    await expect(album).toHaveCSS('gap', '8px')
    expect(await childIds(root)).toEqual(rootBefore)
    const photo = album.locator('img').first()
    await photo.scrollIntoViewIfNeeded()
    const photoBox = (await photo.boundingBox())!
    await page.touchscreen.tap(photoBox.x + photoBox.width / 2, photoBox.y + photoBox.height / 2)
    const toolbar = page.getByRole('toolbar', { name: '元件操作' })
    const adjust = button(toolbar, '調整相簿版面')
    async function openLayoutEditor() {
      if (!(await adjust.isVisible())) {
        await button(toolbar, '更多元件操作').tap()
        await toolbar.getByRole('searchbox', { name: '搜尋元件操作' }).fill('調整相簿版面')
      }
      await adjust.tap()
    }
    await openLayoutEditor()
    const editor = page.getByRole('dialog', { name: '調整相簿版面', exact: true })
    await expect(editor).toBeInViewport({ ratio: 1 })
    await expect(editor.locator('iframe')).toHaveAttribute('sandbox', 'allow-same-origin')
    await editor.getByRole('combobox', { name: '照片間距', exact: true }).selectOption('1.5rem')
    await editor
      .getByRole('combobox', { name: '裁切比例（所有裝置）', exact: true })
      .selectOption('auto')
    await expect(editor.frameLocator('iframe').locator('figure img').first()).toHaveCSS(
      'aspect-ratio',
      'auto',
    )
    await expect(photo).toHaveCSS('aspect-ratio', '1 / 1')
    await editor
      .getByRole('combobox', { name: '裁切比例（所有裝置）', exact: true })
      .selectOption('4 / 3')
    await editor.getByText('調整裁切焦點', { exact: true }).tap()
    const savedPhoto = editor.getByRole('combobox', { name: '照片', exact: true })
    const focusHorizontal = editor.getByRole('slider', { name: '水平焦點' })
    const focusVertical = editor.getByRole('slider', { name: '垂直焦點' })
    const framed = editor.frameLocator('iframe').locator('figure img')
    await expect(savedPhoto.locator('option:checked')).toHaveText(/^1\./)
    await button(editor, '手機').tap()
    await savedPhoto.selectOption({ index: 1 })
    await expect(framed.last()).toHaveAttribute('data-sigil-preview-current', '')
    await expect(focusHorizontal).toBeEnabled()
    await expect(focusHorizontal).toHaveValue('100')
    await expect(focusVertical).toBeDisabled()
    const cropHandle = button(editor, '拖曳調整構圖')
    await cropHandle.press('Enter')
    await expect(focusHorizontal).toBeFocused()
    async function dragToStart() {
      await cropHandle.scrollIntoViewIfNeeded()
      const grip = await geometry(cropHandle)
      expect(grip.hit).toBe(true)
      const x = grip.x + grip.width / 2
      const y = grip.y + grip.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(Math.min(370, x + 110), y, { steps: 8 })
      await expect(focusHorizontal).toHaveValue('0')
    }
    await dragToStart()
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect(editor).toBeVisible()
    await expect(focusHorizontal).toHaveValue('100')
    await expect(framed.last()).toHaveCSS('object-position', '100% 50%')
    await dragToStart()
    await page.mouse.up()
    await expect(framed.last()).toHaveCSS('object-position', '0% 50%')
    await button(editor, '還原焦點').tap()
    await expect(focusHorizontal).toHaveValue('100')
    await focusHorizontal.press('Home')
    await button(editor, '桌面').tap()
    await expect(focusHorizontal).toHaveValue('100')
    await expect(framed.last()).toHaveCSS('object-position', '100% 50%')
    await button(editor, '手機').tap()
    await expect(focusHorizontal).toHaveValue('0')
    await expect(framed.last()).toHaveCSS('object-position', '0% 50%')
    await expect(album.locator('img').last()).toHaveCSS('object-position', '100% 50%')
    await button(editor, '桌面').tap()
    const savedColumns = editor.getByRole('combobox', { name: '照片欄數', exact: true })
    await savedColumns.selectOption('repeat(4, minmax(0, 1fr))')
    const draftChanges = editor.locator('.sigil-album-review')
    await draftChanges.getByText('草稿變更（4）', { exact: true }).tap()
    const changedColumns = draftChanges.getByRole('button', { name: /^照片欄數.*桌面/ })
    await expect(changedColumns).toContainText('2 欄 改為 4 欄')
    await expect(draftChanges.getByRole('button', { name: /^照片間距.*手機/ })).toContainText(
      '0.5rem 改為 1.5rem',
    )
    const changedRatio = draftChanges.getByRole('button', { name: /^裁切比例/ })
    await expect(changedRatio).toContainText('1:1 改為 4:3')
    await draftChanges.getByRole('button', { name: /^撤回 照片欄數.*桌面/ }).tap()
    await expect(draftChanges.getByText('草稿變更（3）', { exact: true })).toBeVisible()
    await expect(savedColumns).toHaveValue('')
    const savedGap = editor.getByRole('combobox', { name: '照片間距', exact: true })
    await savedGap.selectOption('1rem')
    await button(draftChanges, '復原撤回').tap()
    await expect(changedColumns).toBeFocused()
    await expect(savedColumns).toHaveValue('repeat(4, minmax(0, 1fr))')
    await expect(savedGap).toHaveValue('1rem')
    await savedGap.selectOption('')
    await draftChanges.getByRole('button', { name: /^撤回 照片欄數.*桌面/ }).tap()
    await savedColumns.selectOption('repeat(3, minmax(0, 1fr))')
    await expect(button(draftChanges, '復原撤回')).toBeHidden()
    await expect(changedColumns).toContainText('2 欄 改為 3 欄')
    const removeRatio = draftChanges.getByRole('button', { name: /^撤回 裁切比例/ })
    await removeRatio.tap()
    await expect(framed.last()).toHaveCSS('aspect-ratio', '1 / 1')
    await expect(savedColumns).toHaveValue('repeat(3, minmax(0, 1fr))')
    await button(draftChanges, '復原撤回').tap()
    await expect(framed.last()).toHaveCSS('aspect-ratio', '4 / 3')
    await changedColumns.tap()
    await expect(savedColumns).toBeFocused()
    await savedColumns.selectOption('')
    await savedPhoto.selectOption({ index: 0 })
    await draftChanges.getByText('草稿變更（3）', { exact: true }).tap()
    const changedPhoto = draftChanges.getByRole('button', { name: /^2.*工房展示的木刻版畫.*手機/ })
    await expect(changedPhoto).toContainText('100% 50% 改為 0% 50%')
    if (info.project.name === 'chromium') {
      const path = info.outputPath('album-draft-review.png')
      await draftChanges.screenshot({ path, animations: 'disabled' })
      await info.attach('album-draft-review', { path, contentType: 'image/png' })
    }
    await changedPhoto.tap()
    await expect(button(editor, '手機')).toHaveAttribute('aria-pressed', 'true')
    await expect(savedPhoto.locator('option:checked')).toHaveText(/^2\./)
    const compare = editor.getByRole('group', { name: '版面對照', exact: true })
    await button(compare, '套用前').tap()
    await expect(button(compare, '套用前')).toHaveAttribute('aria-pressed', 'true')
    await expect(savedPhoto.locator('option:checked')).toHaveText(/^2\./)
    await expect(framed.last()).toHaveCSS('object-position', '100% 50%')
    await expect(framed.last()).toHaveCSS('aspect-ratio', '1 / 1')
    await expect(focusHorizontal).toBeDisabled()
    await expect(cropHandle).toBeHidden()
    await button(compare, '同時對照').tap()
    const beforePane = editor.getByRole('region', { name: '套用前', exact: true })
    const afterPane = editor.getByRole('region', { name: '套用後', exact: true })
    const before = beforePane.frameLocator('iframe')
    const after = afterPane.frameLocator('iframe')
    const original = before.locator('img[data-sigil-preview-current]')
    const adjusted = after.locator('img[data-sigil-preview-current]')
    await expect(button(compare, '同時對照')).toHaveAttribute('aria-pressed', 'true')
    await expect(original).toHaveCSS('object-position', '100% 50%')
    await expect(adjusted).toHaveCSS('object-position', '0% 50%')
    await expect(original).toHaveCSS('aspect-ratio', '1 / 1')
    await expect(adjusted).toHaveCSS('aspect-ratio', '4 / 3')
    await expect(before.locator('section[aria-label="相簿"]')).toHaveCSS('gap', '8px')
    await expect(after.locator('section[aria-label="相簿"]')).toHaveCSS('gap', '24px')
    await focusHorizontal.press('End')
    await expect(adjusted).toHaveCSS('object-position', '100% 50%')
    await focusHorizontal.press('Home')
    await expect(adjusted).toHaveCSS('object-position', '0% 50%')
    await expect(original).toHaveCSS('object-position', '100% 50%')
    await button(editor, '桌面').tap()
    await expect(original).toHaveCSS('object-position', '100% 50%')
    await expect(adjusted).toHaveCSS('object-position', '100% 50%')
    await button(editor, '手機').tap()
    await expect(adjusted).toHaveCSS('object-position', '0% 50%')
    await savedPhoto.selectOption({ index: 0 })
    await expect(original).toHaveAttribute('src', /draft-print-2.webp$/)
    await expect(adjusted).toHaveAttribute('src', /draft-print-2.webp$/)
    await savedPhoto.selectOption({ index: 1 })
    await expect(adjusted).toHaveCSS('object-position', '0% 50%')
    if (info.project.name === 'chromium') {
      const path = info.outputPath('album-layout-comparison.png')
      await editor.locator('.sigil-album-comparison').screenshot({ path, animations: 'disabled' })
      await info.attach('album-layout-comparison', { path, contentType: 'image/png' })
    }
    await page.setViewportSize({ width: 1280, height: 900 })
    await expect
      .poll(async () => {
        const [a, b] = await Promise.all([beforePane.boundingBox(), afterPane.boundingBox()])
        return !!a && !!b && Math.abs(a.y - b.y) < 1 && b.x >= a.x + a.width
      })
      .toBe(true)
    if (info.project.name === 'chromium') {
      const path = info.outputPath('desktop-album-layout-comparison.png')
      await editor.locator('.sigil-album-comparison').screenshot({ path, animations: 'disabled' })
      await info.attach('desktop-album-layout-comparison', { path, contentType: 'image/png' })
    }
    await page.setViewportSize({ width: 375, height: 812 })
    await expect
      .poll(async () => {
        const [a, b] = await Promise.all([beforePane.boundingBox(), afterPane.boundingBox()])
        return !!a && !!b && Math.abs(a.x - b.x) < 1 && b.y >= a.y + a.height
      })
      .toBe(true)
    await button(compare, '套用後').tap()
    await expect(editor.locator('iframe')).toHaveCount(1)
    await expect(framed.last()).toHaveCSS('object-position', '0% 50%')
    await expect(button(editor, '套用版面')).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium') {
      const path = info.outputPath('mobile-adjust-album-layout.png')
      await editor.screenshot({ path, animations: 'disabled' })
      await info.attach('mobile-adjust-album-layout', { path, contentType: 'image/png' })
    }
    await button(editor, '套用版面').tap()
    await expect(editor).toBeHidden()
    await expect(album).toHaveCSS('gap', '24px')
    await expect(photo).toHaveCSS('aspect-ratio', '4 / 3')
    await expect(album.locator('img').last()).toHaveCSS('object-position', '0% 50%')
    await expect(album.locator('img').last()).toHaveAttribute('alt', '工房展示的木刻版畫')
    await expect(album.locator('figcaption')).toHaveText('手機校對試印')
    await openLayoutEditor()
    await button(editor, '手機').tap()
    await editor.getByText('調整裁切焦點', { exact: true }).tap()
    await savedPhoto.selectOption({ index: 1 })
    await button(editor, '沿用上層焦點').tap()
    await expect(focusHorizontal).toHaveValue('100')
    await expect(framed.last()).toHaveCSS('object-position', '100% 50%')
    await expect(album.locator('img').last()).toHaveCSS('object-position', '0% 50%')
    await draftChanges.getByText('草稿變更（1）', { exact: true }).tap()
    await expect(
      draftChanges.getByRole('button', { name: /^2.*工房展示的木刻版畫/ }),
    ).toContainText('0% 50% 改為 沿用上層焦點 · 100% 50%')
    await draftChanges.getByRole('button', { name: /^撤回 2.*工房展示的木刻版畫/ }).tap()
    await expect(draftChanges.getByText('草稿變更（0）', { exact: true })).toBeVisible()
    await expect(button(editor, '套用版面')).toBeDisabled()
    await expect(framed.last()).toHaveCSS('object-position', '0% 50%')
    const undoWithdrawal = button(draftChanges, '復原撤回')
    await expect(undoWithdrawal).toBeFocused()
    if (info.project.name === 'chromium') {
      const path = info.outputPath('album-draft-withdrawal-undo.png')
      await draftChanges.screenshot({ path, animations: 'disabled' })
      await info.attach('album-draft-withdrawal-undo', { path, contentType: 'image/png' })
    }
    await undoWithdrawal.press('Enter')
    await expect(framed.last()).toHaveCSS('object-position', '100% 50%')
    await expect(button(editor, '套用版面')).toBeEnabled()
    await draftChanges.getByText('草稿變更（1）', { exact: true }).tap()
    await button(editor, '套用版面').tap()
    await expect(editor).toBeHidden()
    await expect(album.locator('img').last()).toHaveCSS('object-position', '100% 50%')
    const undo = button(page, '復原')
    if (!(await undo.isVisible())) await button(page, '更多工具').tap()
    await undo.tap()
    await expect(album.locator('img').last()).toHaveCSS('object-position', '0% 50%')
    if (!(await undo.isVisible())) await button(page, '更多工具').tap()
    await undo.tap()
    await expect(album).toHaveCSS('gap', '8px')
    await expect(photo).toHaveCSS('aspect-ratio', '1 / 1')
    await expect(album.locator('img').last()).toHaveCSS('object-position', '100% 50%')
    if (!(await undo.isVisible())) await button(page, '更多工具').tap()
    await undo.tap()
    expect(await childIds(destination)).toEqual(['album-intro'])
    await expect(undo).toBeDisabled()
    const sandboxNotice =
      "console: Blocked script execution in 'about:blank' because the document's frame is sandboxed and the 'allow-scripts' permission is not set."
    expect(errors.filter((error) => error !== sandboxNotice)).toEqual([])
  })
})

test('插入相簿前可拖曳排版，保留草稿欄位、選圖和單次復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const { errors, list, order, picker, review, root, rows } = await openAlbumDraft(page, 4)
  const first = rows.filter({ hasText: '版畫 1' })
  const alt = first.locator('[data-album-field=alt]')
  const caption = first.locator('[data-album-field=caption]')
  await alt.fill('工房展示的木刻版畫')
  await caption.fill('紅色試印')
  async function dragBetweenSecondAndThird() {
    const grip = await geometry(first.locator('[data-reorder-grip]'))
    const second = await geometry(rows.nth(1))
    const third = await geometry(rows.nth(2))
    const gap = (second.y + second.height + third.y) / 2
    expect(grip.hit).toBe(true)
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
    await page.mouse.down()
    await page.mouse.move(second.x + second.width / 2, gap, { steps: 8 })
    await expect(rows.nth(1)).toHaveAttribute('data-reorder-drop', 'after')
  }
  const save = button(page, '存檔')
  await expect(save).toBeDisabled()
  await dragBetweenSecondAndThird()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(list).toBeVisible()
  expect(await order()).toEqual(['1. 版畫 1', '2. 版畫 2', '3. 版畫 3', '4. 版畫 4'])

  await dragBetweenSecondAndThird()
  if (info.project.name === 'chromium') {
    const path = info.outputPath('album-draft-drag.png')
    await picker.locator('.sigil-media-panel').screenshot({ path, animations: 'disabled' })
    await info.attach('album-draft-drag', { path, contentType: 'image/png' })
  }
  await page.mouse.up()
  expect(await order()).toEqual(['1. 版畫 2', '2. 版畫 1', '3. 版畫 3', '4. 版畫 4'])
  await expect(caption).toBeFocused()
  await expect(caption).toHaveValue('紅色試印')
  await expect(alt).toHaveValue('工房展示的木刻版畫')
  await expect(list.locator('[data-reorder-drop]')).toHaveCount(0)
  const next = button(first, '往後移 · 2. 版畫 1')
  await next.press('Enter')
  await expect(button(first, '往後移 · 3. 版畫 1')).toBeFocused()
  await button(picker, '繼續選圖').click()
  await review.click()
  expect(await order()).toEqual(['1. 版畫 2', '2. 版畫 3', '3. 版畫 1', '4. 版畫 4'])
  const preview = button(picker, '預覽版面')
  await preview.press('Enter')
  const previewDevice = picker.getByRole('group', { name: '預覽裝置' })
  const layout = picker.getByRole('region', { name: '相簿照片', exact: true })
  const layoutGrid = layout.locator('.sigil-album-preview-grid')
  const spacing = picker.getByRole('combobox', { name: '照片間距', exact: true })
  const ratio = picker.getByRole('combobox', { name: '裁切比例', exact: true })
  const previewImages = layout.locator('img')
  await expect(button(previewDevice, '桌面')).toBeFocused()
  const imageRatios = () =>
    previewImages.evaluateAll((images) =>
      images.slice(0, 2).map((image) => {
        const img = image as HTMLImageElement
        return img.naturalWidth / img.naturalHeight
      }),
    )
  await expect.poll(imageRatios).toEqual([2, 1.5])
  await expect(ratio).toHaveValue('')
  await ratio.selectOption('1 / 1')
  await expect(previewImages.first()).toHaveCSS('object-fit', 'cover')
  await expect
    .poll(() =>
      previewImages.evaluateAll((images) =>
        images.every((img) => {
          const { width, height } = img.getBoundingClientRect()
          return width > 0 && Math.abs(width - height) < 0.5
        }),
      ),
    )
    .toBe(true)
  await ratio.selectOption('')
  await expect(previewImages.first()).toHaveCSS('aspect-ratio', 'auto')
  await expect(previewImages.first()).toHaveCSS('object-fit', 'fill')
  await ratio.selectOption('4 / 3')
  await spacing.selectOption('spacious')
  const trackCount = (grid: Locator) =>
    grid.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(/\s+/).length)
  const layouts = [
    { name: '桌面', device: 'desktop', automatic: 3, custom: 4 },
    { name: '平板', device: 'tablet', automatic: 2, custom: 3 },
    { name: '手機', device: 'mobile', automatic: 1, custom: 2 },
  ]
  for (const { name, automatic, custom } of layouts) {
    const device = button(previewDevice, name)
    await device.press('Enter')
    await expect(device).toHaveAttribute('aria-pressed', 'true')
    const columnControl = picker.getByRole('combobox', { name: name + '欄數', exact: true })
    await expect(columnControl).toHaveValue('auto')
    await expect.poll(() => trackCount(layoutGrid)).toBe(automatic)
    await columnControl.selectOption(String(custom))
    await expect.poll(() => trackCount(layoutGrid)).toBe(custom)
    await expect(layoutGrid).toHaveCSS('gap', '24px')
    await expect(previewImages.first()).toHaveCSS('aspect-ratio', '4 / 3')
  }
  await expect(layout.locator('img').nth(2)).toHaveAttribute('alt', '工房展示的木刻版畫')
  await expect(layout.locator('figure').nth(2).locator('figcaption')).toHaveText('紅色試印')
  const adjustCrop = button(picker, '調整裁切焦點')
  await adjustCrop.press('Enter')
  const cropImage = previewImages.first()
  const focusX = picker.getByRole('slider', { name: '水平焦點' })
  await expect(cropImage).toHaveAttribute('data-crop-draggable', '')
  await expect(focusX).toHaveValue('50')
  await cropImage.scrollIntoViewIfNeeded()
  const cropBox = (await cropImage.boundingBox())!
  const x = cropBox.x + cropBox.width / 2
  const y = cropBox.y + cropBox.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + cropBox.width * 0.35, y, { steps: 4 })
  await page.mouse.up()
  await expect(focusX).toHaveValue('0')
  await expect(cropImage).toHaveCSS('object-position', '0% 50%')
  await expect(previewImages.nth(1)).toHaveCSS('object-position', '50% 50%')
  await button(picker, '置中').press('Enter')
  await expect(focusX).toHaveValue('50')
  await expect(cropImage).toHaveCSS('object-position', '50% 50%')
  await button(picker, '完成構圖').press('Enter')
  expect(
    await layout
      .locator('img')
      .evaluateAll((images) => images.map((img) => img.getAttribute('src'))),
  ).toEqual([
    '/draft-print-2.webp',
    '/draft-print-3.webp',
    '/draft-print-1.webp',
    '/draft-print-4.webp',
  ])
  await button(previewDevice, '平板').press('Enter')
  const tabletColumns = picker.getByRole('combobox', { name: '平板欄數', exact: true })
  await expect(tabletColumns).toHaveValue('3')
  await tabletColumns.selectOption('auto')
  await expect.poll(() => trackCount(layoutGrid)).toBe(2)
  await tabletColumns.selectOption('3')
  if (info.project.name === 'chromium') {
    await button(previewDevice, '桌面').press('Enter')
    const path = info.outputPath('custom-album-layout-preview.png')
    await picker.locator('.sigil-media-panel').screenshot({ path, animations: 'disabled' })
    await info.attach('custom-album-layout-preview', { path, contentType: 'image/png' })
  }
  await page.keyboard.press('Escape')
  await expect(layout).toBeHidden()
  await expect(preview).toBeFocused()
  await expect(caption).toHaveValue('紅色試印')
  await expect(save).toBeDisabled()
  await expect(root.locator('figure')).toHaveCount(0)
  await button(picker, '插入相簿').click()
  await expect(picker).toBeHidden()
  const figures = root.locator('figure')
  await expect(figures).toHaveCount(4)
  const album = root.locator('section[aria-label="相簿"]')
  for (const { device, custom } of layouts) {
    await page.locator('button[data-device="' + device + '"]').press('Enter')
    await expect.poll(() => trackCount(album)).toBe(custom)
    await expect(album).toHaveCSS('gap', '24px')
    await expect(figures.first().locator('img')).toHaveCSS('aspect-ratio', '4 / 3')
  }
  await expect(figures.nth(2).locator('figcaption')).toHaveText('紅色試印')
  await expect(figures.nth(2).locator('img')).toHaveAttribute('alt', '工房展示的木刻版畫')
  expect(
    await figures
      .locator('img')
      .evaluateAll((photos) => photos.map((photo) => photo.getAttribute('src'))),
  ).toEqual([
    '/draft-print-2.webp',
    '/draft-print-3.webp',
    '/draft-print-1.webp',
    '/draft-print-4.webp',
  ])
  await button(page, '復原').press('Enter')
  await expect(figures).toHaveCount(0)
  await expect(save).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('320px 補入相簿照片草稿', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('用觸控拖曳跨過可視清單，再依草稿順序補在原照片後方', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Real touch sequences require the Chromium CDP driver.')
    const { errors, list, picker, root, rows } = await openAlbumDraft(page, 6, 'append')
    await expect(button(picker, '預覽版面')).toHaveCount(0)
    const grip = await geometry(rows.first().locator('[data-reorder-grip]'))
    const box = await geometry(list)
    expect(grip.hit).toBe(true)
    expect(grip.width).toBeGreaterThanOrEqual(44)
    expect(grip.height).toBeGreaterThanOrEqual(44)
    const session = await page.context().newCDPSession(page)
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      point?: { x: number; y: number },
    ) => session.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] })
    const indicator = list.locator('[data-reorder-drop]')
    const x = box.x + box.width / 2
    let order: string[]
    try {
      await touch('touchStart', { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 })
      await touch('touchMove', { x, y: box.y + box.height - 8 })
      await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(500)
      const center = { x, y: box.y + box.height / 2 }
      await touch('touchMove', center)
      await expect
        .poll(() =>
          indicator.evaluateAll(
            (items, y) =>
              items.some((item) => {
                const rect = item.getBoundingClientRect()
                return y >= rect.top - 5 && y <= rect.bottom + 5
              }),
            center.y,
          ),
        )
        .toBe(true)
      const target = await list.evaluate((el) => {
        const viewport = el.getBoundingClientRect()
        for (const row of el.querySelectorAll('[aria-posinset]')) {
          const position = Number(row.getAttribute('aria-posinset'))
          const rect = row.getBoundingClientRect()
          const top = Math.max((rect.top + rect.bottom) / 2 + 8, viewport.top + 36)
          const bottom = Math.min(rect.bottom - 8, viewport.bottom - 36)
          if (position > 2 && top < bottom) return { position, y: Math.round((top + bottom) / 2) }
        }
      })
      expect(target).toBeDefined()
      await touch('touchMove', { x, y: target!.y })
      await expect(indicator).toHaveAttribute('aria-posinset', String(target!.position))
      await expect(indicator).toHaveAttribute('data-reorder-drop', 'after')
      await touch('touchEnd')
      order = [2, 3, 4, 5, 6].map((i) => '/draft-print-' + i + '.webp')
      order.splice(target!.position - 1, 0, '/draft-print-1.webp')
      expect(
        await rows.locator('img').evaluateAll((imgs) => imgs.map((img) => img.getAttribute('src'))),
      ).toEqual(order)
    } finally {
      await session.detach()
    }
    const figures = root.locator('[data-sigil-id="existing-album"] > figure')
    await expect(figures).toHaveCount(2)
    await button(picker, '加入相簿').tap()
    await expect(picker).toBeHidden()
    await expect(figures).toHaveCount(8)
    await expect(figures.nth(1).locator('img')).toHaveCSS('aspect-ratio', '4 / 3')
    await expect(figures.nth(6).locator('img')).toHaveCSS('object-fit', 'cover')
    expect(
      await figures
        .locator('img')
        .evaluateAll((photos) => photos.map((photo) => photo.getAttribute('src'))),
    ).toEqual(['/draft-print-7.webp', ...order, '/draft-print-8.webp'])
    expect(errors).toEqual([])
  })
})

async function checkCompactRows(dialog: Locator, list: Locator) {
  const visibleRows = await list.evaluate((el) => {
    const port = el.getBoundingClientRect()
    return [...el.querySelectorAll('[role=option]')].filter((row) => {
      const box = row.getBoundingClientRect()
      return (
        box.top >= port.top &&
        box.bottom <= port.bottom &&
        row.contains(el.ownerDocument.elementFromPoint(box.x + box.width / 2, box.y + 2)) &&
        row.contains(el.ownerDocument.elementFromPoint(box.x + box.width / 2, box.bottom - 2))
      )
    }).length
  })
  expect(visibleRows).toBeGreaterThanOrEqual(3)
  for (const label of ['取消', '套用順序']) {
    const control = button(dialog, label)
    await expect(control).toBeInViewport({ ratio: 0.99 })
    expect((await geometry(control)).hit).toBe(true)
  }
  return visibleRows
}

async function openSchedule(
  page: Page,
  children: { id: string; name: string; locked?: boolean }[],
  touch = false,
) {
  const errors = await prepareDemo(page)
  await page.addInitScript((entries) => {
    localStorage.setItem(
      'sigil-demo-activity-v1',
      JSON.stringify({
        version: 1,
        root: {
          id: 'schedule',
          type: 'section',
          name: '工作坊議程',
          children: entries.map((entry) => ({
            ...entry,
            type: 'text',
            tagName: 'p',
            content: entry.name,
          })),
        },
      }),
    )
  }, children)
  await page.goto('/activity/')
  const root = page.frameLocator('iframe[title="編輯畫布"]').locator('[data-sigil-id="schedule"]')
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  const parent = tree.getByRole('treeitem', { name: '工作坊議程', exact: true })
  if (touch) {
    await button(page, '圖層／設定').tap()
    const drawer = page.locator('[data-compact-panel="settings"]')
    if (!(await tree.isVisible())) await button(drawer, '圖層').tap()
    await parent.tap()
    if ((await button(page, '圖層／設定').getAttribute('aria-expanded')) === 'true')
      await button(drawer, '關閉面板').tap()
  } else await parent.click()
  const trigger = button(page.getByRole('toolbar', { name: '元件操作' }), '排列子元件')
  if (touch) await trigger.tap()
  else await trigger.press('Enter')
  const dialog = page.getByRole('dialog', { name: '排列子元件', exact: true })
  const list = dialog.getByRole('listbox', { name: '子元件順序' })
  await expect(list).toBeFocused()
  return {
    root,
    trigger,
    dialog,
    list,
    errors,
    row: (id: string) => list.locator('[data-child-id="' + id + '"]'),
  }
}

test('桌面多選可伸縮範圍、將不連續的議程合併移動並一次復原', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const entries = 'ABCDEFG'
    .split('')
    .map((letter) => ({ id: letter, name: '工作坊 ' + letter, locked: letter === 'E' }))
  const original = entries.map((entry) => entry.id)
  const { root, dialog, list, errors, row } = await openSchedule(page, entries)
  const multi = button(dialog, '多選移動')
  await row('B').click()
  await multi.press('Enter')
  await expect(multi).toHaveAttribute('aria-pressed', 'true')
  await expect(list).toHaveAttribute('aria-multiselectable', 'true')
  expect(await draftIds(list, true)).toEqual(['B'])
  await list.press('Shift+ArrowDown')
  await list.press('Shift+ArrowDown')
  expect(await draftIds(list, true)).toEqual(['B', 'C', 'D'])
  await list.press('Shift+ArrowUp')
  expect(await draftIds(list, true)).toEqual(['B', 'C'])
  await list.press('Space')
  expect(await draftIds(list, true)).toEqual(['B'])
  await list.press('ArrowDown')
  expect(await draftIds(list, true)).toEqual(['B'])
  await list.press('Space')
  expect(await draftIds(list, true)).toEqual(['B', 'D'])
  await expect(row('E')).toHaveAttribute('aria-disabled', 'true')
  await expect(row('F')).toHaveAttribute('aria-disabled', 'true')
  const search = dialog.getByRole('searchbox', { name: '尋找子元件' })
  const showSelected = button(dialog, '只看已選')
  await search.fill('工作坊 D')
  await expect(dialog.getByText('1 項在搜尋範圍外', { exact: true })).toBeVisible()
  await showSelected.press('Enter')
  await expect(search).toBeHidden()
  expect(await draftIds(list)).toEqual(['B', 'D'])
  await expect(list).toHaveAttribute(
    'aria-activedescendant',
    (await row('D').getAttribute('id')) ?? '',
  )
  await list.press('Space')
  expect(await draftIds(list)).toEqual(['B'])
  await expect(list).toHaveAttribute(
    'aria-activedescendant',
    (await row('B').getAttribute('id')) ?? '',
  )
  await list.press('Escape')
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('工作坊 D')
  await row('D').click()
  await showSelected.press('Enter')
  await list.press('Alt+ArrowUp')
  expect(await draftIds(list)).toEqual(['B', 'D'])
  await expect(row('D')).toHaveAttribute('aria-posinset', '3')
  await button(dialog, '返回搜尋').press('Enter')
  await expect(search).toHaveValue('工作坊 D')
  await search.fill('')
  expect(await draftIds(list)).toEqual(['B', 'A', 'D', 'C', 'E', 'F', 'G'])
  await button(dialog, '移到開頭').click()
  const desired = ['B', 'D', 'A', 'C', 'E', 'F', 'G']
  expect(await draftIds(list)).toEqual(desired)
  expect(await childIds(root)).toEqual(original)
  if (info.project.name === 'chromium')
    await info.attach('reorder-multiple-desktop', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await button(dialog, '套用順序').click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('toolbar', { name: '元件操作' })).toBeFocused()
  expect(await childIds(root)).toEqual(desired)
  await button(page, '復原').press('Enter')
  expect(await childIds(root)).toEqual(original)
  await expect(button(page, '復原')).toBeDisabled()
  await button(page, '重做').press('Enter')
  expect(await childIds(root)).toEqual(desired)
  expect(errors).toEqual([])
})

test.describe('320px 多選排列', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('觸控跨搜尋與分頁勾選，同時移動同一鎖區的四場活動', async ({ page }, info) => {
    const special = new Set([1, 3, 21, 43, 53])
    const entries = Array.from({ length: 65 }, (_, i) => {
      const num = String(i + 1).padStart(2, '0')
      return {
        id: 'slot-' + num,
        name: (special.has(i + 1) ? '專場 ' : '海報 ') + num,
        locked: i === 19,
      }
    })
    const original = entries.map((entry) => entry.id)
    const { root, dialog, list, errors, row } = await openSchedule(page, entries, true)
    const search = dialog.getByRole('searchbox', { name: '尋找子元件' })
    await button(dialog, '多選移動').tap()
    const visibleRows = await checkCompactRows(dialog, list)
    await info.attach('initial-visible-rows', {
      contentType: 'application/json',
      body: JSON.stringify({ visibleRows }),
    })
    if (info.project.name === 'chromium')
      await info.attach('reorder-multiple-list-320', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await search.fill('專場')
    const pick = button(dialog, '選取相符項目')
    await pick.tap()
    expect(await draftIds(list, true)).toEqual(['slot-01', 'slot-03'])
    await expect(row('slot-21')).toHaveAttribute('aria-disabled', 'true')
    await button(dialog, '清除選取').tap()
    await row('slot-43').tap()
    await pick.tap()
    expect(await draftIds(list, true)).toEqual(['slot-21', 'slot-43', 'slot-53'])
    await expect(row('slot-03')).toHaveAttribute('aria-disabled', 'true')
    await search.fill('海報 59')
    await row('slot-59').tap()
    await expect(dialog.getByText('已選 4 項', { exact: true })).toBeVisible()
    await expect(dialog.getByText('3 項在搜尋範圍外', { exact: true })).toBeVisible()
    await button(dialog, '只看已選').tap()
    expect(await draftIds(list)).toEqual(['slot-21', 'slot-43', 'slot-53', 'slot-59'])
    await expect(search).toBeHidden()
    await expect(row('slot-21')).toBeInViewport({ ratio: 1 })
    await expect(row('slot-59')).toBeInViewport({ ratio: 1 })
    if (info.project.name === 'chromium')
      await info.attach('reorder-review-selected-320', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await button(dialog, '返回搜尋').tap()
    await expect(search).toHaveValue('海報 59')
    await search.fill('')
    if (!(await row('slot-43').count())) await button(dialog, '下一頁').tap()
    expect(await draftIds(list, true)).toEqual(['slot-43', 'slot-53', 'slot-59'])
    await button(dialog, '上一頁').tap()
    expect(await draftIds(list, true)).toEqual(['slot-21'])
    await expect(row('slot-20')).toHaveAttribute('aria-disabled', 'true')
    await button(dialog, '反轉所選順序').tap()
    await expect(dialog.getByRole('status')).toHaveText('已反轉 4 個所選項目的順序。')
    await search.fill('海報 59')
    await expect(row('slot-59')).toHaveAttribute('aria-posinset', '21')
    await search.fill('專場 21')
    await expect(row('slot-21')).toHaveAttribute('aria-posinset', '59')
    expect(await childIds(root)).toEqual(original)
    await button(dialog, '復原排列').tap()
    await expect(row('slot-21')).toHaveAttribute('aria-posinset', '21')
    await search.fill('')
    const position = dialog.getByRole('spinbutton', { name: '首項移至第幾項' })
    await expect(position).toHaveAttribute('min', '21')
    await expect(position).toHaveAttribute('max', '62')
    await position.fill('20')
    const go = button(dialog, '移到此處')
    await expect(go).toBeDisabled()
    await position.fill('22')
    await go.tap()
    expect(await draftIds(list, true)).toEqual(['slot-21', 'slot-43', 'slot-53', 'slot-59'])
    await expect(row('slot-21')).toHaveAttribute('aria-posinset', '22')
    await expect(row('slot-59')).toHaveAttribute('aria-posinset', '25')
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    const apply = button(dialog, '套用順序')
    await expect(apply).toBeInViewport({ ratio: 0.99 })
    if (info.project.name === 'chromium')
      await info.attach('reorder-multiple-compact', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    expect(await childIds(root)).toEqual(original)
    await apply.tap()
    const selected = ['slot-21', 'slot-43', 'slot-53', 'slot-59']
    const desired = original.filter((id) => !selected.includes(id))
    desired.splice(21, 0, ...selected)
    expect(await childIds(root)).toEqual(desired)
    await button(page, '更多工具').tap()
    await button(page, '復原').tap()
    expect(await childIds(root)).toEqual(original)
    await expect(button(page, '復原')).toBeDisabled()
    expect(errors).toEqual([])
  })
})

test('英文 SDK 可用 Shift 點選連續範圍，取消多筆排列保留原文件', async ({ page }, info) => {
  await page.setViewportSize({ width: 1240, height: 820 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections=1')
  const root = page.frameLocator('.sigil-canvas-iframe').locator('[data-sigil-id="agenda"]')
  const original = await childIds(root)
  const parent = page.getByRole('treeitem', { name: 'Page', exact: true })
  await parent.press('Enter')
  const trigger = button(page, 'Reorder children')
  await trigger.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Reorder children', exact: true })
  const list = dialog.getByRole('listbox', { name: 'Child order' })
  const row = (id: string) => list.locator('[data-child-id="' + id + '"]')
  await row('session-0').click()
  const multi = button(dialog, 'Select multiple')
  await multi.click()
  await row('session-1').click({ modifiers: ['Shift'] })
  expect(await draftIds(list, true)).toEqual(['session-0', 'reserve-0', 'session-1'])
  await button(dialog, 'Move to end').click()
  expect(await draftIds(list)).toEqual([
    'heading',
    'reserve-1',
    'session-0',
    'reserve-0',
    'session-1',
  ])
  await expect(dialog.getByText('3 selected', { exact: true })).toBeVisible()
  if (info.project.name === 'chromium')
    await info.attach('reorder-multiple-sdk', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await dialog.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
  expect(await childIds(root)).toEqual(original)
  await button(page, 'Search commands').press('Enter')
  const query = page.getByRole('combobox', { name: 'Search commands' })
  await query.fill('Edit history')
  await query.press('Enter')
  await expect(
    page.getByRole('dialog', { name: 'Edit history', exact: true }).getByRole('option'),
  ).toHaveCount(1)
  expect(errors).toEqual([])
})

test('搜尋中的 Shift 範圍只勾選命中，宿主鎖定子項後不能套用舊草稿', async ({ page }) => {
  const errors = await prepareDemo(page)
  await page.goto('/')
  const ids = Array.from({ length: 46 }, (_, n) => 'item-' + (n + 1))
  const special = new Set([1, 4, 27, 38, 42])
  const doc = {
    version: 1,
    root: {
      id: 'schedule',
      name: '課程議程',
      type: 'section',
      children: ids.map((id, i) => ({
        id,
        type: 'text',
        tagName: 'p',
        name: (special.has(i + 1) ? '專場 ' : '活動 ') + (i + 1),
        content: '內容 ' + (i + 1),
        locked: i === 35,
      })),
    },
  }
  await page.evaluate((data) => localStorage.setItem('sigil-demo', JSON.stringify(data)), doc)
  await button(page, '讀 localStorage').click()
  await page.getByRole('treeitem', { name: '課程議程', exact: true }).click()
  await button(page.getByRole('toolbar', { name: '元件操作' }), '排列子元件').click()
  const dialog = page.getByRole('dialog', { name: '排列子元件', exact: true })
  const list = dialog.getByRole('listbox')
  await button(dialog, '多選移動').click()
  await dialog.getByRole('searchbox').fill('專場')
  await list.locator('[data-child-id="item-27"]').click({ modifiers: ['Shift'] })
  expect(await draftIds(list, true)).toEqual(['item-1', 'item-4', 'item-27'])
  await button(dialog, '移到結尾').click()
  await expect(button(dialog, '套用順序')).toBeEnabled()
  await page.evaluate(() =>
    (window as unknown as { __sigil: SigilApp }).__sigil.engine.update('item-4', { locked: true }),
  )
  await expect(button(dialog, '套用順序')).toBeDisabled()
  await expect(button(dialog, '取消')).toBeFocused()
  await button(dialog, '取消').press('Enter')
  const actual = await page.evaluate(() =>
    (window as unknown as { __sigil: SigilApp }).__sigil.engine
      .getTree()
      .children!.map((c) => ({ id: c.id, locked: !!c.locked })),
  )
  expect(actual.map((c) => c.id)).toEqual(ids)
  expect(actual.filter((c) => c.locked).map((c) => c.id)).toEqual(['item-4', 'item-36'])
  expect(errors).toEqual([])
})

test.describe('320px 觸控連選', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })
  test('指定起點後跨頁點選終點，取消連選保留勾選並可改到鎖區另一側', async ({ page }, info) => {
    const entries = Array.from({ length: 65 }, (_, i) => ({
      id: 'session-' + (i + 1),
      name: '場次 ' + (i + 1),
      locked: i === 49,
    }))
    const { root, trigger, dialog, list, row, errors } = await openSchedule(page, entries, true)
    await row('session-37').tap()
    await button(dialog, '多選移動').tap()
    const start = button(dialog, '從此項連選')
    const cancelRange = button(dialog, '取消連選')
    await start.tap()
    await expect(row('session-37')).toHaveAttribute('data-range-start', '')
    await expect(cancelRange).toBeVisible()
    await button(dialog, '下一頁').tap()
    await expect(dialog.getByText(/從「場次 37」開始/)).toBeVisible()
    const visibleRows = await checkCompactRows(dialog, list)
    await info.attach('range-page-visible-rows', {
      contentType: 'application/json',
      body: JSON.stringify({ visibleRows }),
    })
    await row('session-44').tap()
    await expect(start).toBeVisible()
    await expect(dialog.getByText('已選 8 項', { exact: true })).toBeVisible()
    expect(await draftIds(list, true)).toEqual([
      'session-41',
      'session-42',
      'session-43',
      'session-44',
    ])
    await button(dialog, '上一頁').tap()
    expect(await draftIds(list, true)).toEqual([
      'session-37',
      'session-38',
      'session-39',
      'session-40',
    ])
    await button(dialog, '下一頁').tap()
    await start.tap()
    const other = row('session-51')
    await expect(other).toHaveAttribute('aria-disabled', 'true')
    await other.scrollIntoViewIfNeeded()
    const hit = await geometry(other)
    expect(hit.hit).toBe(true)
    await page.touchscreen.tap(hit.x + hit.width / 2, hit.y + hit.height / 2)
    await expect(cancelRange).toBeVisible()
    await expect(dialog.getByText('已選 8 項', { exact: true })).toBeVisible()
    await cancelRange.tap()
    await expect(start).toBeVisible()
    await expect(dialog.getByText('已選 8 項', { exact: true })).toBeVisible()
    await button(dialog, '清除選取').tap()
    await other.tap()
    await expect(other).toHaveAttribute('aria-selected', 'true')
    await expect(row('session-49')).toHaveAttribute('aria-disabled', 'true')
    await start.tap()
    await expect(cancelRange).toBeVisible()
    if (info.project.name === 'chromium')
      await info.attach('reorder-multiple-range', {
        contentType: 'image/png',
        body: await page.screenshot({ animations: 'disabled' }),
      })
    await cancelRange.tap()
    await button(dialog, '移到結尾').tap()
    await button(dialog, '取消').tap()
    await expect(trigger).toBeFocused()
    expect(await childIds(root)).toEqual(entries.map((entry) => entry.id))
    expect(errors).toEqual([])
  })
})
