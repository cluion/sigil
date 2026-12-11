import { expect, test, type Locator, type Page } from '@playwright/test'
import { prepareDemo } from './demo-fixture'

// Keep the event trace without injecting snapshot scripts into read-only preview frames.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

function button(host: Page | Locator, name: string) {
  return host.getByRole('button', { name, exact: true })
}

function listedIds(library: Locator) {
  return library
    .locator('.sigil-block-item')
    .evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.blockId))
}

const faq = '折疊式 FAQ'
const faqId = 'marketing-accordion-faq'

for (const touch of [false, true]) {
  const width = touch ? 375 : 1440
  test.describe(width + 'px 區塊庫', () => {
    test.use({ viewport: { width, height: touch ? 812 : 900 }, hasTouch: touch })

    test('同頁暫存兩批，重新整理後各自接續到原插入位置', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const library = page.locator('.sigil-blocks-panel')
      const search = library.getByRole('searchbox', { name: '搜尋區塊' })
      const picker = page.locator('dialog.sigil-block-batch-dialog')
      const chooser = page.getByRole('dialog', { name: '暫存批次', exact: true })
      const position = picker.getByRole('combobox', { name: '插入位置' })
      const lookup = picker.getByRole('searchbox', { name: '搜尋要加入的區塊' })
      const canvas = page.frameLocator('.sigil-canvas-iframe')
      const root = canvas.locator('[data-sigil-id="activity-root"]')
      const infoSection = canvas.locator('#event-info')
      const archive = (count: number) => button(library, `暫存批次（${count}）`)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const check = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      async function openLibrary() {
        if (!(await search.isVisible())) await use(button(page, touch ? '區塊' : '新增區塊'))
      }
      async function review(query: string) {
        await lookup.fill(query)
        await check(picker.locator('li input[data-block-id]'))
        await use(button(picker, '核對區塊順序'))
      }
      async function keepForLater() {
        await use(button(picker, '稍後繼續'))
        await expect(picker).toBeHidden()
      }
      async function insertReviewed() {
        const confirm = button(picker, '確認目前位置')
        if (await confirm.isVisible()) await use(confirm)
        await use(button(picker, '一次加入'))
        await expect(picker).toBeHidden()
      }
      await openLibrary()
      await use(button(library, '批次加入'))
      await review('折疊式')
      await use(button(picker, '選擇插入目標'))
      await picker.getByRole('searchbox', { name: '搜尋圖層' }).fill('活動資訊')
      const infoId = (await infoSection.getAttribute('data-sigil-id'))!
      await expect(
        picker
          .getByRole('listbox', { name: '符合的插入目標' })
          .getByRole('option', { selected: true }),
      ).toHaveAttribute('data-target-id', infoId)
      await position.selectOption('first')
      await use(button(picker, '使用此目標'))
      await expect(position).toHaveValue('first')
      await keepForLater()
      await use(archive(1))
      await expect(button(chooser, faq)).toBeVisible()
      await use(button(chooser, '新開一批'))
      await expect(lookup).toHaveValue('')
      await review('分隔線')
      await keepForLater()
      await expect(archive(2)).toBeVisible()

      await use(archive(2))
      const draftSearch = chooser.getByRole('searchbox', { name: '搜尋暫存批次' })
      await draftSearch.fill('折疊式 開頭')
      await expect(chooser.getByRole('listitem')).toHaveCount(1)
      const renameFaq = button(chooser, `重新命名「${faq}」`)
      await use(renameFaq)
      const batchName = chooser.getByRole('textbox', { name: '批次名稱' })
      await expect(batchName).toBeFocused()
      await batchName.fill('不用保存')
      if (touch) await use(button(chooser, '取消'))
      else await batchName.press('Escape')
      await expect(renameFaq).toBeFocused()
      await use(renameFaq)
      await expect(batchName).toHaveValue('')
      await batchName.fill('  場前 QA  ')
      await use(button(chooser, '儲存名稱'))
      await expect(draftSearch).toHaveValue('折疊式 開頭')
      await expect(button(chooser, '重新命名「場前 QA」')).toBeFocused()
      await use(button(chooser, '關閉'))

      await page.reload()
      await openLibrary()
      await use(archive(2))
      const savedFaq = button(chooser, '場前 QA')
      const savedDivider = button(chooser, '分隔線')
      await draftSearch.fill('場前 ＱＡ 開頭')
      await expect(chooser.getByRole('listitem')).toHaveCount(1)
      await expect(savedFaq).toHaveAccessibleDescription(/折疊式 FAQ.*活動資訊.*開頭/)
      await draftSearch.clear()
      await expect(chooser.getByRole('listitem')).toHaveCount(2)
      await expect(chooser.getByRole('listitem').first()).toContainText('分隔線')
      await expect(savedFaq).toHaveAccessibleDescription(/活動資訊.*開頭/)
      await expect(savedDivider).toHaveAccessibleDescription(/結尾/)
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('named-block-batches-375.png') })
      }
      await expect(infoSection.locator(':scope > [data-faq-accordion]')).toHaveCount(0)
      await expect(root.getByRole('separator')).toHaveCount(0)
      await use(savedFaq)
      await expect(position).toHaveValue('first')
      await expect(picker.getByRole('listitem')).toHaveCount(1)
      await expect(picker.getByRole('listitem').first()).toContainText(faq)
      await keepForLater()
      await openLibrary()
      await use(archive(2))
      await expect(savedFaq).toBeVisible()
      await use(savedFaq)
      await insertReviewed()
      await expect(infoSection.locator(':scope > [data-sigil-id]').first()).toHaveAttribute(
        'data-faq-accordion',
        'true',
      )
      await expect(root.getByRole('separator')).toHaveCount(0)
      await openLibrary()
      await use(archive(1))
      await expect(chooser.getByRole('listitem')).toHaveCount(1)
      await use(savedDivider)
      await expect(picker.getByText('加入活動頁', { exact: true })).toBeVisible()
      await insertReviewed()
      await expect(root.getByRole('separator')).toHaveCount(1)
      await expect(root.locator(':scope > [data-sigil-id]').last()).toHaveJSProperty(
        'tagName',
        'HR',
      )
      await openLibrary()
      await expect(archive(1)).toBeHidden()
      expect(errors).toEqual([])
    })

    test('複製暫存批次並修改文案，原批次維持原樣', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const library = page.locator('.sigil-blocks-panel')
      const search = library.getByRole('searchbox', { name: '搜尋區塊' })
      const picker = page.locator('dialog.sigil-block-batch-dialog')
      const chooser = page.getByRole('dialog', { name: '暫存批次', exact: true })
      const position = picker.getByRole('combobox', { name: '插入位置' })
      const rows = picker.getByRole('listitem')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function openLibrary() {
        if (!(await search.isVisible())) await use(button(page, touch ? '區塊' : '新增區塊'))
      }
      async function openArchive(count: number) {
        await openLibrary()
        await use(button(library, `暫存批次（${count}）`))
      }

      const first = 'Draft first paragraph'
      const second = 'Draft second paragraph'
      const edited = 'Updated first paragraph'
      const original = `${first} · ${second}`
      const copy = `${original}（副本）`
      await openLibrary()
      await use(button(library, '批次加入'))
      await use(button(picker, '貼上文字'))
      await picker.getByRole('textbox', { name: '要加入的文字' }).fill(`${first}\n\n${second}`)
      await use(button(picker, '加入這批'))
      await position.selectOption('first')
      await use(button(picker, '稍後繼續'))

      await openArchive(1)
      await use(button(chooser, `複製「${original}」`))
      await expect(button(chooser, copy)).toBeFocused()
      await expect(chooser.getByRole('status')).toHaveText('已建立批次副本。')
      await expect(button(chooser, original)).toBeVisible()
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('duplicate-batch-375.png') })
      }
      await use(button(chooser, '關閉'))

      await page.reload()
      await openArchive(2)
      await use(button(chooser, copy))
      await expect(rows).toHaveCount(2)
      await expect(rows.first()).toContainText(first)
      await expect(rows.last()).toContainText(second)
      await expect(position).toHaveValue('first')
      await use(button(picker, `編輯文字 ${first}`))
      await picker.getByRole('textbox', { name: '文字內容' }).fill(edited)
      await use(button(picker, '套用文字'))
      await position.selectOption('last')
      await expect(rows.first()).toContainText(edited)
      await use(button(picker, '稍後繼續'))

      await openArchive(2)
      await expect(button(chooser, copy)).toHaveAccessibleDescription(
        /Updated first paragraph.*結尾/,
      )
      await use(button(chooser, original))
      await expect(rows.first()).toContainText(first)
      await expect(rows.last()).toContainText(second)
      await expect(position).toHaveValue('first')
      expect(errors).toEqual([])
    })

    test('從清單捨棄暫存批次，保留其他批次與頁面內容', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const library = page.locator('.sigil-blocks-panel')
      const picker = page.locator('dialog.sigil-block-batch-dialog')
      const chooser = page.getByRole('dialog', { name: '暫存批次', exact: true })
      const search = chooser.getByRole('searchbox', { name: '搜尋暫存批次' })
      const archive = (count: number) => button(library, `暫存批次（${count}）`)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function openLibrary() {
        if (!(await library.getByRole('searchbox', { name: '搜尋區塊' }).isVisible()))
          await use(button(page, touch ? '區塊' : '新增區塊'))
      }

      const original = 'Workshop reminder'
      const copy = `${original}（副本）`
      await openLibrary()
      await use(button(library, '批次加入'))
      await use(button(picker, '貼上文字'))
      await picker.getByRole('textbox', { name: '要加入的文字' }).fill(original)
      await use(button(picker, '加入這批'))
      await use(button(picker, '稍後繼續'))
      await use(archive(1))
      await use(button(chooser, `複製「${original}」`))
      await search.fill('副本')
      const discardCopy = button(chooser, `捨棄「${copy}」`)
      await use(discardCopy)
      const confirmation = chooser.getByRole('region', { name: '要捨棄這批暫存嗎？' })
      const cancel = button(confirmation, '取消')
      await expect(confirmation).toContainText(copy)
      await expect(cancel).toBeFocused()
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('discard-batch-375.png') })
      }
      if (touch) await use(cancel)
      else await cancel.press('Escape')
      await expect(search).toHaveValue('副本')
      await expect(discardCopy).toBeFocused()
      await use(discardCopy)
      await use(button(confirmation, '確認捨棄'))
      await expect(archive(1)).toBeVisible()
      await expect(search).toBeFocused()
      await expect(chooser.getByText('已捨棄這批暫存。', { exact: true })).toBeVisible()
      await expect(chooser.getByText('找不到相符的暫存批次。', { exact: true })).toBeVisible()
      await search.clear()
      await expect(button(chooser, original)).toBeVisible()
      await expect(button(chooser, copy)).toHaveCount(0)
      await use(button(chooser, '關閉'))

      await page.reload()
      await openLibrary()
      await use(archive(1))
      await expect(button(chooser, original)).toBeVisible()
      await expect(button(chooser, copy)).toHaveCount(0)
      await use(button(chooser, `捨棄「${original}」`))
      await use(button(confirmation, '確認捨棄'))
      await expect(chooser.getByText('目前沒有暫存批次。', { exact: true })).toBeVisible()
      await expect(button(chooser, '新開一批')).toBeFocused()
      await use(button(chooser, '關閉'))
      await expect(button(library, '批次加入')).toBeFocused()
      await expect(archive(1)).toBeHidden()
      await expect(page.frameLocator('.sigil-canvas-iframe').getByText(original)).toHaveCount(0)
      expect(errors).toEqual([])
    })

    test('從釘選與最近插入組成一批，暫存後恢復來源和分類', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const agendaId = 'marketing-event-agenda'
      await page.addInitScript(
        (ids) => {
          if (window !== window.top) return
          for (const id of ids) localStorage.setItem(`sigil:pin:"sigil-block-pins":${id}`, '1')
          localStorage.setItem('sigil:block-pin-order:"sigil-block-pins"', JSON.stringify(ids))
        },
        [agendaId, faqId],
      )
      await page.goto('/activity/')
      const library = page.locator('.sigil-blocks-panel')
      const search = library.getByRole('searchbox', { name: '搜尋區塊' })
      const pins = button(library, '只看已釘選')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const check = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      async function openLibrary() {
        if (!(await search.isVisible())) await use(button(page, touch ? '區塊' : '新增區塊'))
      }
      await openLibrary()
      await search.fill('分隔線')
      await use(button(library, '插入 分隔線'))
      const root = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-sigil-id="activity-root"]')
      await expect(root.getByRole('separator')).toHaveCount(1)
      await openLibrary()
      await search.clear()
      await use(pins)
      await use(button(library, '批次加入'))

      const picker = page.locator('dialog.sigil-block-batch-dialog')
      const source = picker.getByRole('combobox', { name: '區塊來源', exact: true })
      const category = picker.getByRole('combobox', { name: '區塊分類', exact: true })
      const lookup = picker.getByRole('searchbox', { name: '搜尋要加入的區塊' })
      const choices = picker.locator('li input[data-block-id]')
      const ids = () =>
        choices.evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.blockId))
      await expect(source).toHaveValue('pinned')
      await expect.poll(ids).toEqual([agendaId, faqId])
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('batch-pinned-blocks-375.png') })
      }
      await check(picker.getByRole('checkbox', { name: '全選目前結果（2）' }))
      await source.selectOption('recent')
      await expect.poll(ids).toEqual(['divider'])
      await expect(choices.first()).not.toBeChecked()
      await check(choices.first())
      await source.selectOption('all')
      await lookup.fill('分隔線')
      await expect.poll(ids).toEqual(['divider'])
      await expect(choices.first()).toBeChecked()
      await source.selectOption('pinned')
      await expect(lookup).toHaveValue('分隔線')
      await expect(choices).toHaveCount(0)
      await category.selectOption({ label: '行銷' })
      await lookup.fill('折疊式')
      await expect.poll(ids).toEqual([faqId])
      await expect(choices.first()).toBeChecked()
      await use(button(picker, '稍後繼續'))
      await expect(picker).toBeHidden()

      await page.reload()
      await openLibrary()
      await library.getByRole('combobox', { name: '區塊分類' }).selectOption({ label: '內容' })
      await expect(root).toBeAttached()
      const separatorsBeforeInsert = await root.getByRole('separator').count()
      await use(button(library, '繼續批次加入（3）'))
      await use(button(picker, '修改選取'))
      await expect(source).toHaveValue('pinned')
      await expect(category.locator('option:checked')).toHaveText('行銷')
      await expect(lookup).toHaveValue('折疊式')
      await expect(choices.first()).toBeChecked()
      await use(button(picker, '核對區塊順序'))
      const order = picker.getByRole('listitem')
      await expect(order).toHaveCount(3)
      await expect(order.nth(0)).toContainText('活動流程')
      await expect(order.nth(1)).toContainText(faq)
      await expect(order.nth(2)).toContainText('分隔線')
      await use(button(picker, '一次加入'))
      await expect(picker).toBeHidden()
      await expect(root.getByRole('separator')).toHaveCount(separatorsBeforeInsert + 1)
      await expect(root.locator(':scope > [data-sigil-id]').nth(-3)).toContainText('活動流程')
      await expect(root.locator(':scope > [data-sigil-id]').nth(-2)).toHaveAttribute(
        'data-faq-accordion',
        'true',
      )
      expect(errors).toEqual([])
    })

    test('跨分類排列釘選區塊，保留搜尋並可在重開後依新順序插入', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const library = page.locator('.sigil-blocks-panel')
      const search = library.getByRole('searchbox', { name: '搜尋區塊' })
      const category = library.getByRole('combobox', { name: '區塊分類' })
      const showPins = button(library, '只看已釘選')
      const arrange = button(library, '排列已釘選區塊')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function openLibrary() {
        if (!(await search.isVisible())) await use(button(page, touch ? '區塊' : '新增區塊'))
      }
      await openLibrary()
      const names = new Map<string, string>()
      for (const name of ['標題', faq, '活動流程']) {
        await search.fill(name)
        const insert = button(library, '插入 ' + name)
        const id = (await insert.getAttribute('data-block-id'))!
        const pin = insert.locator('..').locator('[data-block-pin]')
        await use(pin)
        await expect(pin).toHaveAttribute('aria-pressed', 'true')
        names.set(id, name)
      }
      await search.clear()
      await use(showPins)
      const before = await listedIds(library)
      expect(before).toHaveLength(3)
      const order = [before[1]!, before[0]!, before[2]!]
      const moved = names.get(order[0]!)!

      await category.selectOption({ label: '行銷' })
      await search.fill('折疊式')
      await expect.poll(() => listedIds(library)).toEqual([faqId])
      await use(arrange)
      const dialog = page.getByRole('dialog', { name: '排列已釘選區塊' })
      const rows = dialog.getByRole('listitem')
      await expect(rows).toHaveCount(3)
      const earlier = button(dialog, `上移「${moved}」`)
      if (touch) await earlier.tap()
      else await earlier.press('Alt+ArrowUp')
      await expect(rows.first()).toContainText(moved)
      const later = button(dialog, `下移「${moved}」`)
      await expect(later).toBeFocused()
      await expect(dialog.getByRole('status')).toHaveText(`「${moved}」已移至第 1 項。`)
      if (touch && info.project.name === 'chromium') {
        await page.screenshot({ path: info.outputPath('pinned-block-order-375.png') })
      }
      if (touch) await button(dialog, '完成').tap()
      else await later.press('Escape')
      await expect(arrange).toBeFocused()
      await expect(search).toHaveValue('折疊式')
      await expect(category.locator('option:checked')).toHaveText('行銷')
      await expect.poll(() => listedIds(library)).toEqual([faqId])
      await category.selectOption({ index: 0 })
      await search.clear()
      await expect.poll(() => listedIds(library)).toEqual(order)

      await page.reload()
      await openLibrary()
      await use(showPins)
      await expect.poll(() => listedIds(library)).toEqual(order)
      const root = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-sigil-id="activity-root"]')
      await expect(root).toBeAttached()
      const children = root.locator(':scope > [data-sigil-id]')
      const count = await children.count()
      await use(button(library, '插入 ' + moved))
      await expect(children).toHaveCount(count + 1)
      expect(errors).toEqual([])
    })

    test('依分類瀏覽、預覽並跨分類批次插入區塊', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const library = page.locator('.sigil-blocks-panel')
      const search = library.getByRole('searchbox', { name: '搜尋區塊' })
      const category = library.getByRole('combobox', { name: '區塊分類' })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function openLibrary() {
        if (!(await search.isVisible())) await use(button(page, touch ? '區塊' : '新增區塊'))
      }
      await openLibrary()
      await category.selectOption({ label: '行銷' })
      await expect(button(library, '插入 折疊式 FAQ')).toBeVisible()
      await expect(button(library, '插入 標題')).toHaveCount(0)
      if (touch) expect((await category.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      if (info.project.name === 'chromium')
        await info.attach('block-category-' + width, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })

      await search.fill('折疊式')
      const previewTrigger = button(library, '預覽 折疊式 FAQ')
      await use(previewTrigger)
      await use(button(page.getByRole('dialog', { name: '區塊預覽' }), '關閉'))
      await expect(previewTrigger).toBeFocused()
      await expect(category.locator('option:checked')).toHaveText('行銷')
      await search.fill('標題')
      await use(button(library, '查看所有分類'))
      await expect(search).toHaveValue('標題')
      await expect(search).toBeFocused()
      await expect(button(library, '插入 標題')).toBeVisible()

      await category.selectOption({ label: '行銷' })
      await search.fill('活動流程')
      await use(button(library, '批次加入'))
      const picker = page.locator('dialog.sigil-block-batch-dialog')
      const batchCategory = picker.getByRole('combobox', { name: '區塊分類' })
      const batchSearch = picker.getByRole('searchbox')
      await expect(batchCategory.locator('option:checked')).toHaveText('行銷')
      await expect(batchSearch).toHaveValue('活動流程')
      const agenda = picker.getByRole('checkbox', { name: /^活動流程/ })
      await expect(agenda).toBeVisible()
      if (touch) await agenda.tap()
      else await agenda.press('Space')
      await expect(agenda).toBeChecked()
      await batchCategory.selectOption({ label: '內容' })
      await batchSearch.fill('標題')
      const heading = picker.getByRole('checkbox', { name: /^標題/ })
      await expect(heading).toBeVisible()
      if (touch) await heading.tap()
      else await heading.press('Space')
      await expect(heading).toBeChecked()
      await use(button(picker, '核對區塊順序'))
      await expect(picker.getByRole('listitem')).toHaveCount(2)
      await expect(picker.getByRole('listitem').nth(0)).toContainText('活動流程')
      await expect(picker.getByRole('listitem').nth(1)).toContainText('標題')
      await use(button(picker, '一次加入'))
      await expect(picker).toBeHidden()
      const root = page
        .frameLocator('.sigil-canvas-iframe')
        .locator('[data-sigil-id="activity-root"]')
      await expect(root.locator(':scope > [data-sigil-id]').nth(-2)).toContainText('活動流程')
      await expect(root.locator(':scope > [data-sigil-id]').last()).toHaveText('標題')
      await openLibrary()
      await expect(category.locator('option:checked')).toHaveText('行銷')
      await search.fill('')
      await use(button(library, '最近插入'))
      await expect.poll(() => listedIds(library)).toEqual(['marketing-event-agenda'])
      expect(errors).toEqual([])
    })

    test('從最近插入找回區塊，放在活動資訊內並單步復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.goto('/activity/')
      const frame = page.frameLocator('.sigil-canvas-iframe')
      const root = frame.locator('[data-sigil-id="activity-root"]')
      const library = page.locator('.sigil-blocks-panel')
      const search = library.getByRole('searchbox', { name: '搜尋區塊' })
      const recent = library.getByRole('button', { name: /^最近插入/ })
      const pins = button(library, '只看已釘選')
      const faqItem = button(library, '插入 ' + faq)
      const undo = button(page, '復原')
      async function use(control: Locator) {
        if (touch) await control.tap()
        else await control.press('Enter')
      }
      async function openLibrary() {
        if (!(await search.isVisible())) await use(button(page, touch ? '區塊' : '新增區塊'))
      }
      async function closeDrawer() {
        if (touch && (await search.isVisible()))
          await button(page.locator('[data-compact-panel="blocks"]'), '關閉面板').tap()
      }
      await openLibrary()
      await expect(recent).toBeHidden()
      await search.fill('折疊式')
      await use(faqItem)
      const originalFaq = root.locator(':scope > [data-faq-accordion]')
      await expect(originalFaq).toHaveCount(1)
      const originalId = await originalFaq.getAttribute('data-sigil-id')
      await openLibrary()
      await search.fill('標題')
      const titleButton = button(library, '插入 標題')
      const headingId = (await titleButton.getAttribute('data-block-id'))!
      await use(titleButton)
      await closeDrawer()
      await use(button(page, '存檔'))
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      await expect(originalFaq).toHaveAttribute('data-sigil-id', originalId!)

      // Open the library from a selected section so that insertion has an explicit destination.
      const settings = page.locator('[data-compact-panel="settings"]')
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      if (touch) {
        await button(page, '圖層／設定').tap()
        if (!(await tree.isVisible())) await button(settings, '圖層').tap()
      } else if (!(await tree.isVisible())) await button(page, '頁面結構').press('Enter')
      const rootLayer = tree.getByRole('treeitem', { name: '活動頁', exact: true })
      if ((await rootLayer.getAttribute('aria-expanded')) === 'false')
        await rootLayer.press('ArrowRight')
      await use(tree.getByRole('treeitem', { name: '活動資訊', exact: true }))
      if (touch && (await settings.isVisible())) await button(settings, '關閉面板').tap()
      const toolbar = page.getByRole('toolbar', { name: '元件操作' })
      const insertHere = button(toolbar, '在此新增區塊')
      if (!(await insertHere.isVisible())) {
        await use(button(toolbar, '更多元件操作'))
        const actions = toolbar.getByRole('searchbox', { name: '搜尋元件操作' })
        if (!(await insertHere.isVisible()) && (await actions.isVisible()))
          await actions.fill('在此新增區塊')
      }
      await use(insertHere)
      await library.getByRole('combobox', { name: '插入位置' }).selectOption('first')
      await use(recent)
      await expect.poll(() => listedIds(library)).toEqual([headingId, faqId])
      await expect(search).toHaveValue('')
      await use(pins)
      await expect(recent).toHaveAttribute('aria-pressed', 'false')
      await use(recent)
      await expect(pins).toHaveAttribute('aria-pressed', 'false')
      await expect.poll(() => listedIds(library)).toEqual([headingId, faqId])

      await use(button(library, '預覽 ' + faq))
      const preview = page.getByRole('dialog', { name: '區塊預覽' })
      await expect(preview.getByText('插入「活動資訊」的開頭', { exact: true })).toBeVisible()
      await use(button(preview, '關閉'))
      await expect.poll(() => listedIds(library)).toEqual([headingId, faqId])
      const section = frame.locator('#event-info')
      const innerFaq = section.locator(':scope > [data-faq-accordion]')
      await expect(innerFaq).toHaveCount(0)
      if (touch) {
        const boxes = []
        for (const control of [
          recent,
          faqItem,
          library.getByRole('combobox', { name: '插入位置' }),
        ]) {
          await expect(control).toBeInViewport({ ratio: 1 })
          const rect = (await control.boundingBox())!
          expect(Math.min(rect.height, rect.width)).toBeGreaterThanOrEqual(44)
          expect(rect.x).toBeGreaterThanOrEqual(0)
          expect(rect.x + rect.width).toBeLessThanOrEqual(width)
          boxes.push(rect)
        }
        await info.attach('recent-touch-controls', {
          contentType: 'application/json',
          body: JSON.stringify(boxes),
        })
      }
      if (info.project.name === 'chromium')
        await info.attach('recent-blocks-' + width, {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      if (touch) await faqItem.tap()
      else {
        await recent.press('ArrowDown')
        await expect(titleButton).toBeFocused()
        await page.keyboard.press('ArrowDown')
        await expect(faqItem).toBeFocused()
        await page.keyboard.press('Enter')
      }
      await expect(innerFaq).toHaveAttribute('data-sigil-selected', '1')
      await expect(section.locator(':scope > [data-sigil-id]').first()).toHaveAttribute(
        'data-faq-accordion',
        'true',
      )
      expect(await innerFaq.getAttribute('data-sigil-id')).not.toBe(originalId)
      await expect(originalFaq).toHaveAttribute('data-sigil-id', originalId!)
      if (touch && !(await undo.isVisible())) await button(page, '更多工具').tap()
      await use(undo)
      await expect(innerFaq).toHaveCount(0)
      await expect(undo).toBeDisabled()
      await expect(originalFaq).toHaveAttribute('data-sigil-id', originalId!)
      if (touch && (await undo.isVisible())) await button(page, '更多工具').tap()
      await openLibrary()
      if ((await recent.getAttribute('aria-pressed')) !== 'true') await use(recent)
      await expect.poll(() => listedIds(library)).toEqual([faqId, headingId])
      if (!touch) {
        await recent.press('Enter')
        await recent.press('Enter')
        await page.keyboard.press('ArrowDown')
        await expect(faqItem).toBeFocused()
        await page.keyboard.press('Enter')
        await expect(originalFaq).toHaveCount(2)
        await expect.poll(() => listedIds(library)).toEqual([faqId, headingId])
      }
      expect(errors).toEqual([])
    })
  })
}

test('英文最近清單可辨識兩份同名範本，更新後重插選定的新版', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?templates')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const library = page.locator('.sigil-blocks-panel')
  const recent = library.getByRole('button', { name: /^Recently inserted/ })
  const row = (id: string) =>
    library.locator('.sigil-block-row[data-block-id="template:' + id + '"]')
  const insert = (id: string) => row(id).locator('.sigil-block-item')
  await insert('morning').press('Enter')
  await insert('evening').press('Enter')
  await recent.press('Enter')
  await expect.poll(() => listedIds(library)).toEqual(['template:evening', 'template:morning'])
  for (const category of ['Evening', 'Morning']) {
    await expect(row(category.toLowerCase())).toContainText(category)
    await expect(insert(category.toLowerCase())).toHaveAccessibleDescription(category)
  }
  const background = (control: Locator) =>
    control.evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(await background(recent)).not.toBe(
    await background(library.locator('.sigil-blocks-pin-filter')),
  )
  const title = frame.getByRole('heading', { name: 'Workshop agenda' })
  const searchLayers = page.getByRole('searchbox', { name: 'Search layers' })
  await searchLayers.fill('Workshop agenda')
  await searchLayers.press('Enter')
  await page.locator('[data-command-id="save-as-template"]').first().press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Save as template' })
  await dialog.getByRole('radio', { name: 'Update existing template' }).check()
  await dialog.getByRole('combobox', { name: 'Template to update' }).selectOption('evening')
  await button(dialog, 'Update template').press('Enter')
  await button(dialog, 'Show in block library').press('Enter')
  await expect.poll(() => listedIds(library)).toEqual(['template:evening', 'template:morning'])
  if (info.project.name === 'chromium')
    await info.attach('recent-blocks-sdk', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })
  await insert('evening').press('Enter')
  await expect(title).toHaveCount(2)
  await insert('morning').press('Enter')
  await expect(frame.getByText('Morning registration', { exact: true })).toHaveCount(2)
  await expect(frame.getByText('Evening registration', { exact: true })).toHaveCount(1)
  await expect.poll(() => listedIds(library)).toEqual(['template:morning', 'template:evening'])

  const host = page.locator('main')
  const widths = []
  for (const width of [1280, 320]) {
    if (width === 320) {
      await host.evaluate((el) => {
        el.style.width = '320px'
        el.style.marginInline = 'auto'
      })
      await expect(page.locator('.sigil-sdk-panels')).toHaveAttribute('data-compact', '')
    }
    const controls = []
    const box = (await library.boundingBox())!
    const hostBox = (await host.boundingBox())!
    expect(hostBox.width).toBe(width)
    for (const control of [
      recent,
      library.locator('.sigil-blocks-pin-filter'),
      library.getByRole('searchbox'),
      insert('morning'),
      row('morning').locator('.sigil-block-preview'),
      row('morning').locator('[data-block-pin]'),
    ]) {
      await control.scrollIntoViewIfNeeded()
      const rect = (await control.boundingBox())!
      expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44)
      expect(rect.x).toBeGreaterThanOrEqual(Math.max(box.x, hostBox.x) - 0.5)
      expect(rect.x + rect.width).toBeLessThanOrEqual(
        Math.min(box.x + box.width, hostBox.x + width) + 0.5,
      )
      expect(
        await control.evaluate((el) => {
          const r = el.getBoundingClientRect()
          return el.contains(
            el.ownerDocument.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
          )
        }),
      ).toBe(true)
      controls.push({ control: await control.getAttribute('class'), ...rect })
    }
    widths.push({ width, pane: box.width, controls })
    if (width === 320 && info.project.name === 'chromium')
      await info.attach('recent-blocks-sdk-320', {
        contentType: 'image/png',
        body: await host.screenshot({ animations: 'disabled' }),
      })
  }
  const expand = button(page, 'Expand block library')
  const collapse = button(page, 'Collapse block library')
  const sdkSearch = library.getByRole('searchbox')
  const settings = page.locator('.sigil-sdk-settings')
  const narrowPane = (await library.boundingBox())!
  await expand.press('Enter')
  await expect(collapse).toBeVisible()
  await expect(settings).toBeHidden()
  const expandedPane = (await library.boundingBox())!
  expect(expandedPane.width).toBeGreaterThanOrEqual(300)
  expect(expandedPane.width).toBeLessThanOrEqual(320)
  await sdkSearch.fill('Morning')
  await expect.poll(() => listedIds(library)).toEqual(['template:morning'])
  await sdkSearch.press('ArrowDown')
  await expect(insert('morning')).toBeFocused()
  if (info.project.name === 'chromium')
    await info.attach('recent-blocks-sdk-expanded-320', {
      contentType: 'image/png',
      body: await host.screenshot({ animations: 'disabled' }),
    })
  await page.keyboard.press('Escape')
  await expect(expand).toBeVisible()
  await expect(settings).toBeVisible()
  await expect.poll(async () => (await library.boundingBox())?.width).toBe(narrowPane.width)
  await expect(sdkSearch).toHaveValue('Morning')
  await expect(recent).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => listedIds(library)).toEqual(['template:morning'])
  await expand.press('Enter')
  await collapse.press('Enter')
  await expect(expand).toBeVisible()
  await expect(settings).toBeVisible()
  await sdkSearch.fill('')
  await button(page, 'Add block here').press('Enter')
  const position = library.getByRole('combobox', { name: 'Insertion position' })
  await expect(position).toHaveValue('after')
  const picker = (await library.boundingBox())!
  expect(picker.width).toBeGreaterThan(290)
  expect(picker.width).toBeLessThanOrEqual(320)
  const filter = library.getByRole('searchbox')
  await filter.fill('Evening')
  await expect.poll(() => listedIds(library)).toEqual(['template:evening'])
  await filter.press('ArrowDown')
  await expect(insert('evening')).toBeFocused()
  if (info.project.name === 'chromium')
    await info.attach('recent-blocks-sdk-placement-320', {
      contentType: 'image/png',
      body: await host.screenshot({ animations: 'disabled' }),
    })
  await page.keyboard.press('Enter')
  await expect(title).toHaveCount(3)
  await info.attach('sdk-widths', {
    contentType: 'application/json',
    body: JSON.stringify({ normal: widths, expanded: expandedPane.width, placement: picker.width }),
  })
  expect(errors).toEqual([])
})

test('在畫布外取消拖放不列入最近，實際放下才記錄並可再次插入', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/activity/')
  await button(page, '新增區塊').click()
  const library = page.locator('.sigil-blocks-panel')
  const recent = library.getByRole('button', { name: /^最近插入/ })
  const search = library.getByRole('searchbox', { name: '搜尋區塊' })
  await search.fill('標題')
  const item = button(library, '插入 標題')
  const id = await item.getAttribute('data-block-id')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const title = frame.locator('[data-sigil-id="activity-title"]')
  const root = frame.locator('[data-sigil-id="activity-root"]')
  async function dragTo(x: number, y: number) {
    const box = (await item.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(x, y, { steps: 20 })
    await page.mouse.up()
  }
  const bar = (await page.locator('.sigil-topbar').boundingBox())!
  await dragTo(bar.x + bar.width / 2, bar.y + bar.height / 2)
  await expect(recent).toBeHidden()
  await expect(button(page, '復原')).toBeDisabled()
  await title.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const target = (await title.boundingBox())!
  await dragTo(target.x + target.width / 2, target.y + target.height * 0.8)
  await expect(title.locator('+ h2')).toHaveText('標題')
  await expect(title.locator('+ h2')).toHaveAttribute('data-sigil-selected', '1')
  await search.fill('')
  await recent.click()
  await expect.poll(() => listedIds(library)).toEqual([id])
  await item.click()
  await expect(root.locator(':scope > h2').last()).toHaveText('標題')
  await expect.poll(() => listedIds(library)).toEqual([id])
  expect(errors).toEqual([])
})
