import { expect, test, type Locator, type Page } from '@playwright/test'
import { registrationCardPage } from './copy-destination'
import { storedActivityTemplates } from './activity-template-store'
import { prepareDemo } from './demo-fixture'

// Playwright DOM snapshots inject scripts into the scriptless preview frame.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}

async function press(control: Locator, touch: boolean) {
  if (touch) await control.tap()
  else await control.press('Enter')
}

async function settledScreenshot(page: Page) {
  let last: Buffer | undefined
  await expect
    .poll(
      async () => {
        const image = await page.screenshot({ animations: 'disabled', caret: 'hide' })
        const stable = last?.equals(image)
        last = image
        return stable
      },
      { intervals: [250] },
    )
    .toBe(true)
  return last!
}

async function chooseOnCanvas(page: Page, target: Locator, touch = false) {
  await target.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const box = (await target.boundingBox())!
  if (touch) await page.touchscreen.tap(box.x + 6, box.y + 6)
  else await page.mouse.click(box.x + 6, box.y + 6)
  await expect(target).toHaveAttribute('data-sigil-selected', '1')
}

async function openSaveDialog(page: Page, touch = false) {
  const trigger = button(page, '存為範本')
  if (touch && !(await trigger.isVisible())) await button(page, '更多工具').tap()
  await press(trigger, touch)
  const dialog = page.getByRole('dialog', { name: '存為範本', exact: true })
  await expect(dialog.getByRole('textbox', { name: '範本名稱' })).toBeFocused()
  return dialog
}

for (const touch of [false, true]) {
  test.describe(touch ? '375px 觸控' : '1440px 鍵盤', () => {
    test.use({
      viewport: { width: touch ? 375 : 1440, height: touch ? 812 : 900 },
      hasTouch: touch,
    })

    test('範本分類、定位和獨立編輯插入的報名卡', async ({ page }, testInfo) => {
      const errors = await prepareDemo(page)
      await page.goto('/')
      await page.evaluate(
        (doc) => localStorage.setItem('sigil-demo', JSON.stringify(doc)),
        registrationCardPage,
      )
      await button(page, '讀 localStorage').click()
      const library = button(page, touch ? '區塊' : '新增區塊')
      await press(library, touch)
      await press(button(page, '釘選 Hero 組合'), touch)
      const pinned = button(page, '只看已釘選')
      await press(pinned, touch)
      const search = page.getByRole('searchbox', { name: '搜尋區塊' })
      await search.fill('Hero')
      await expect(button(page, '插入 Hero 組合')).toBeVisible()
      const closeBlocks = page
        .locator('[data-compact-panel="blocks"]')
        .getByRole('button', { name: '關閉面板' })
      await press(touch ? closeBlocks : button(page, '頁面結構'), touch)
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const source = frame.locator('article#workshop-card')
      await chooseOnCanvas(page, source, touch)

      const dialog = await openSaveDialog(page, touch)
      const name = dialog.getByRole('textbox', { name: '範本名稱' })
      const category = dialog.getByRole('textbox', { name: '分類（選填）' })
      await name.fill('取消的卡片')
      await category.fill('取消的分類')
      if (touch) await dialog.getByRole('button', { name: '取消', exact: true }).tap()
      else await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(button(page, '存為範本')).toBeFocused()

      await openSaveDialog(page, touch)
      await expect(name).toHaveValue('報名卡')
      await expect(category).toHaveValue('')
      await expect(dialog).toContainText('3 個元件')
      const label = '週末報名卡'
      await name.fill(label)
      await category.fill('活動頁元件')
      await testInfo.attach('template-form', {
        body: await settledScreenshot(page),
        contentType: 'image/png',
      })
      if (touch) {
        for (const control of [
          name,
          category,
          dialog.getByRole('button', { name: '儲存範本' }),
          dialog.getByRole('button', { name: '取消' }),
        ]) {
          const rect = (await control.boundingBox())!
          expect(rect.height).toBeGreaterThanOrEqual(44)
          expect(rect.x).toBeGreaterThanOrEqual(0)
          expect(rect.x + rect.width).toBeLessThanOrEqual(375)
        }
      }
      await press(dialog.getByRole('button', { name: '儲存範本' }), touch)
      await expect(dialog.getByRole('status')).toHaveText('已儲存「週末報名卡」。')
      expect(
        await page.evaluate(() =>
          (window as unknown as { __sigil: { isDirty(): boolean } }).__sigil.isDirty(),
        ),
      ).toBe(false)
      await press(dialog.getByRole('button', { name: '在區塊庫查看' }), touch)
      const insert = button(page, '插入 ' + label)
      await expect(insert).toBeFocused()
      await expect(pinned).toHaveAttribute('aria-pressed', 'false')
      await expect(
        page.locator('.sigil-blocks-category').getByText('活動頁元件', { exact: true }),
      ).toBeVisible()
      await testInfo.attach('template-library', {
        body: await settledScreenshot(page),
        contentType: 'image/png',
      })
      await press(insert, touch)
      if (touch && (await closeBlocks.isVisible())) await closeBlocks.tap()
      await expect(frame.locator('article')).toHaveCount(2)
      const copy = frame.locator('article:not(#workshop-card)')
      await expect(copy).toHaveAttribute('data-sigil-selected', '1')
      const copyId = await copy.getAttribute('data-sigil-id')
      const anchor = await copy.locator('h2').getAttribute('id')
      expect(copyId).toBeTruthy()
      expect(copyId).not.toBe('card')
      expect(anchor).toBeTruthy()
      expect(anchor).not.toBe('terms')
      await expect(copy.locator('a')).toHaveAttribute('href', '#' + anchor)
      await expect(source.locator('a')).toHaveAttribute('href', '#terms')
      const copyTitle = copy.locator('h2')
      await chooseOnCanvas(page, copyTitle, touch)
      await press(button(page, '編輯文字'), touch)
      await frame.getByRole('textbox').fill('晚場報名須知')
      await press(button(page, '完成編輯'), touch)
      await expect(copyTitle).toHaveText('晚場報名須知')
      await expect(source.locator('h2')).toHaveText('報名須知')
      const undo = button(page, '復原')
      if (touch && !(await undo.isVisible())) await button(page, '更多工具').tap()
      await press(undo, touch)
      await expect(copyTitle).toHaveText('報名須知')
      await press(undo, touch)
      await expect(frame.locator('article')).toHaveCount(1)
      await expect(source.locator('a')).toHaveAttribute('href', '#terms')
      await expect(undo).toBeDisabled()
      if (touch) {
        await button(page, '更多工具').tap()
        await library.tap()
      }
      await search.fill('')
      await expect(button(page, '插入 取消的卡片')).toHaveCount(0)
      await expect(insert).toBeVisible()
      await expect(button(page, '釘選 Hero 組合')).toHaveAttribute('aria-pressed', 'true')
      await testInfo.attach('copy-identities', {
        body: JSON.stringify({ copyId, anchor, sourceAnchor: 'terms' }),
        contentType: 'application/json',
      })
      expect(errors).toEqual([])
    })
  })
}

test('活動範本遇到空間不足後可重試，獨立於文件保存並可重開再插入', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    let fail = true
    IDBObjectStore.prototype.put = function (...args) {
      if (
        fail &&
        this.name === 'templates' &&
        this.transaction.db.name === 'sigil-demo-activity-templates'
      ) {
        fail = false
        throw new DOMException('Simulated storage quota', 'QuotaExceededError')
      }
      return put.apply(this, args)
    }
  })
  await page.goto('/activity/')
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const source = frame.locator('#event-info')
  const row = page.getByRole('treeitem', { name: '活動資訊', exact: true })
  await row.click()
  await expect(source).toHaveAttribute('data-sigil-selected', '1')
  const dialog = await openSaveDialog(page)
  const name = dialog.getByRole('textbox', { name: '範本名稱' })
  const category = dialog.getByRole('textbox', { name: '分類（選填）' })
  const save = dialog.getByRole('button', { name: '儲存範本' })
  await name.fill('活動資訊卡')
  await category.fill('工作坊常用')
  await save.click()
  await expect(dialog.getByRole('status')).toContainText('名稱與分類已保留，請再試一次。')
  await expect(name).toHaveValue('活動資訊卡')
  await expect(category).toHaveValue('工作坊常用')
  expect(Object.keys(await storedActivityTemplates(page))).toHaveLength(0)
  await save.click()
  await expect(dialog.getByRole('status')).toHaveText('已儲存「活動資訊卡」。')
  await dialog.getByRole('button', { name: '完成', exact: true }).click()
  await expect(button(page, '存檔')).toBeDisabled()
  expect(await page.evaluate(() => localStorage.getItem('sigil-demo-activity-v1'))).toBeNull()
  await page.reload()
  await button(page, '新增區塊').click()
  await expect(
    page.locator('.sigil-blocks-category').getByText('工作坊常用', { exact: true }),
  ).toBeVisible()
  const insert = button(page, '插入 活動資訊卡')
  await insert.press('Enter')
  const copy = frame.locator('[data-sigil-selected="1"]')
  await expect(copy).toContainText('活動資訊')
  const copyId = await copy.getAttribute('id')
  expect(copyId).toBeTruthy()
  expect(copyId).not.toBe('event-info')
  const copySigilId = await copy.getAttribute('data-sigil-id')
  expect(copySigilId).not.toBe('activity-info')
  await button(page, '存檔').click()
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
  await page.reload()
  await expect(source).toHaveAttribute('data-sigil-id', 'activity-info')
  const restored = frame.locator('[id="' + copyId + '"]')
  await expect(restored).toHaveAttribute('data-sigil-id', copySigilId!)
  await expect(restored).toHaveText((await source.textContent())!)
  expect(Object.keys(await storedActivityTemplates(page))).toHaveLength(1)
  await testInfo.attach('reopened-template', {
    body: JSON.stringify({ sourceId: 'event-info', copyId, copySigilId }),
    contentType: 'application/json',
  })
})

test('裝置照片範本只保存照片參照，重新開啟可插入原圖', async ({ page }, testInfo) => {
  await page.goto('/activity/')
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const cover = frame.getByRole('img')
  const original = await cover.getAttribute('src')
  await chooseOnCanvas(page, cover)
  await button(page, '更換圖片').click()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 3
    canvas.height = 2
    const brush = canvas.getContext('2d')!
    brush.fillStyle = '#dd2244'
    brush.fillRect(0, 0, 3, 2)
    return canvas.toDataURL().split(',')[1]!
  })
  const chooser = page.waitForEvent('filechooser')
  await button(page, '加入裝置照片').click()
  await (
    await chooser
  ).setFiles({ name: '版畫.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(cover).toHaveJSProperty('naturalWidth', 3)
  const dialog = await openSaveDialog(page)
  await dialog.getByRole('textbox', { name: '範本名稱' }).fill('我的版畫照片')
  await dialog.getByRole('button', { name: '儲存範本' }).click()
  await expect(dialog.getByRole('status')).toHaveText('已儲存「我的版畫照片」。')
  const stored = Object.values(await storedActivityTemplates(page))
  expect(stored).toHaveLength(1)
  const raw = stored[0]!.document
  const { format, doc, photoRefs } = JSON.parse(raw)
  const record = {
    format,
    photoRefs,
    nodeId: doc.root.id,
    embedded: raw.includes('data:image'),
    hasSrc: 'src' in doc.root.attributes,
  }
  expect(record.format).toBe('workshop-photos-v1')
  expect(record.photoRefs).toEqual([[record.nodeId, expect.any(String)]])
  expect(record.embedded).toBe(false)
  expect(record.hasSrc).toBe(false)
  await dialog.getByRole('button', { name: '完成', exact: true }).click()
  await button(page, '復原').click()
  await expect(cover).toHaveAttribute('src', original!)
  await page.reload()
  await button(page, '新增區塊').click()
  await button(page, '插入 我的版畫照片').click()
  const copy = frame.locator('img[data-sigil-selected="1"]')
  await expect(copy).toHaveJSProperty('naturalWidth', 3)
  await expect(copy).toHaveJSProperty('naturalHeight', 2)
  const pixel = await copy.evaluate((img: HTMLImageElement) => {
    const canvas = img.ownerDocument.createElement('canvas')
    const brush = canvas.getContext('2d')!
    brush.drawImage(img, 0, 0)
    return Array.from(brush.getImageData(0, 0, 1, 1).data)
  })
  expect(pixel).toEqual([221, 34, 68, 255])
  await testInfo.attach('photo-reference', {
    body: JSON.stringify({ record, pixel }),
    contentType: 'application/json',
  })
})

test('未提供範本儲存的宿主保留原本區塊庫', async ({ page }) => {
  await page.route('**/__e2e/page', (route) => route.fulfill({ status: 404 }))
  await page.goto('/fixtures/persistence.html')
  await page.getByRole('treeitem', { name: '活動標題', exact: true }).click()
  await expect(button(page, '存為範本')).toHaveCount(0)
  const available = await page.evaluate(() =>
    (
      window as unknown as { __sigil: { runCommand(id: string): Promise<boolean> } }
    ).__sigil.runCommand('save-as-template'),
  )
  expect(available).toBe(false)
  await button(page, '新增區塊').click()
  await expect(button(page, '插入 文字')).toBeVisible()
})

for (const touch of [false, true]) {
  test.describe(touch ? '375px 觸控更新' : '1440px 鍵盤更新', () => {
    test.use({
      viewport: { width: touch ? 375 : 1440, height: touch ? 812 : 900 },
      hasTouch: touch,
    })

    test('更新已釘選範本，舊副本獨立，重開後插入新版可以復原', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      await page.addInitScript((doc) => {
        if (!localStorage.getItem('sigil-demo-activity-v1'))
          localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc))
      }, registrationCardPage)
      await page.goto('/activity/')
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const card = frame.locator('article#workshop-card')
      const dialog = page.getByRole('dialog', { name: '存為範本', exact: true })
      const act = (control: Locator) => press(control, touch)
      const name = '週末報名卡'
      const category = '工作坊常用'
      const updatedTitle = '夏季報名須知'
      const pin = button(page, '釘選 ' + name)
      const insert = button(page, '插入 ' + name)
      const closeBlocks = page
        .locator('[data-compact-panel="blocks"]')
        .getByRole('button', { name: '關閉面板' })
      await chooseOnCanvas(page, card, touch)
      await openSaveDialog(page, touch)
      await dialog.getByRole('textbox', { name: '範本名稱' }).fill(name)
      await dialog.getByRole('textbox', { name: '分類（選填）' }).fill(category)
      await act(button(page, '儲存範本'))
      await act(button(page, '在區塊庫查看'))
      await act(pin)
      await act(insert)
      if (touch && (await closeBlocks.isVisible())) await closeBlocks.tap()
      const oldCopy = frame.locator('article').nth(1)
      const oldId = await oldCopy.getAttribute('data-sigil-id')
      await expect(oldCopy.locator('h2')).toHaveText('報名須知')
      await chooseOnCanvas(page, card.locator('h2'), touch)
      await act(button(page, '編輯文字'))
      await frame.getByRole('textbox').fill(updatedTitle)
      await act(button(page, '完成編輯'))
      await act(button(page, '存檔'))
      await expect(button(page, '存檔')).toBeDisabled()
      await chooseOnCanvas(page, card, touch)
      await openSaveDialog(page, touch)
      const before = await storedActivityTemplates(page)
      const [targetId] = Object.keys(before)
      expect(Object.keys(before)).toHaveLength(1)
      await dialog.getByRole('radio', { name: '更新現有範本' }).check()
      const choice = dialog.getByRole('combobox', { name: '要更新的範本' })
      const update = button(page, '更新範本')
      await expect(update).toBeDisabled()
      await choice.selectOption(targetId!)
      await expect(update).toBeEnabled()
      await act(dialog.locator('summary').filter({ hasText: '比較更新前後' }))
      await act(button(page, '目前範本'))
      const preview = dialog.frameLocator('iframe')
      await expect(preview.getByRole('heading', { name: '報名須知', exact: true })).toBeVisible()
      await act(button(page, '更新後'))
      await expect(preview.getByRole('heading', { name: updatedTitle, exact: true })).toBeVisible()
      expect(await storedActivityTemplates(page)).toEqual(before)
      if (touch) {
        const controls = []
        for (const control of [choice, update]) {
          const box = (await control.boundingBox())!
          controls.push({ name: await control.evaluate((el) => el.tagName), ...box })
          expect(box.height).toBeGreaterThanOrEqual(44)
          expect(box.x).toBeGreaterThanOrEqual(0)
          expect(box.x + box.width).toBeLessThanOrEqual(375)
          expect(box.y).toBeGreaterThanOrEqual(0)
          expect(box.y + box.height).toBeLessThanOrEqual(812)
        }
        await info.attach('touch-controls', {
          contentType: 'application/json',
          body: JSON.stringify(controls),
        })
      }
      if (info.project.name === 'chromium')
        await info.attach('template-update-review-' + (touch ? '375' : '1440'), {
          contentType: 'image/png',
          body: await settledScreenshot(page),
        })
      await act(update)
      await act(button(page, '在區塊庫查看'))
      await expect(insert).toBeFocused()
      await expect(pin).toHaveAttribute('aria-pressed', 'true')
      await expect(frame.locator('article')).toHaveCount(2)
      await expect(oldCopy).toHaveAttribute('data-sigil-id', oldId!)
      await expect(oldCopy.locator('h2')).toHaveText('報名須知')
      const after = await storedActivityTemplates(page)
      expect(Object.keys(after)).toEqual([targetId])
      expect(after[targetId!]).toMatchObject({ label: name, category })
      expect(JSON.parse(after[targetId!]!.document).root.children[0].content).toBe(updatedTitle)
      await page.reload()
      await act(button(page, touch ? '區塊' : '新增區塊'))
      await act(button(page, '只看已釘選'))
      await expect(insert).toBeVisible()
      await act(insert)
      if (touch && (await closeBlocks.isVisible())) await closeBlocks.tap()
      const fresh = frame.locator('article').nth(2)
      await expect(fresh.locator('h2')).toHaveText(updatedTitle)
      const anchor = await fresh.locator('h2').getAttribute('id')
      expect(anchor).not.toBe(await oldCopy.locator('h2').getAttribute('id'))
      await expect(fresh.locator('a')).toHaveAttribute('href', '#' + anchor)
      if (touch) await button(page, '更多工具').tap()
      await act(button(page, '復原'))
      await expect(frame.locator('article')).toHaveCount(2)
      await expect(oldCopy.locator('h2')).toHaveText('報名須知')
      await expect(card.locator('h2')).toHaveText(updatedTitle)
      expect(await storedActivityTemplates(page)).toEqual(after)
      expect(errors).toEqual([])
    })
  })
}

test('英文嵌入版依分類更新同名範本，保留另一份內容', async ({ page }, info) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?templates')
  const query = page.getByRole('searchbox', { name: 'Search layers' })
  await query.fill('Workshop agenda')
  await query.press('Enter')
  const trigger = page.locator('[data-command-id="save-as-template"]').first()
  await trigger.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Save as template' })
  await dialog.getByRole('radio', { name: 'Update existing template' }).check()
  const choice = dialog.getByRole('combobox', { name: 'Template to update' })
  await expect(
    choice.getByRole('option', { name: /Session card.*Morning|Morning.*Session card/ }),
  ).toHaveCount(1)
  const filter = dialog.getByRole('searchbox', { name: 'Find by name or category' })
  await filter.fill('evening')
  await expect(choice.getByRole('option')).toHaveCount(2)
  await choice.selectOption('evening')
  await dialog.locator('summary').filter({ hasText: 'Compare versions' }).press('Enter')
  await expect(
    dialog.frameLocator('iframe').getByText('Evening registration', { exact: true }),
  ).toBeVisible()
  const previewWidth = await dialog
    .locator('iframe')
    .evaluate((el) => el.getBoundingClientRect().width)
  expect(previewWidth).toBeGreaterThanOrEqual(640)
  await info.attach('expanded-preview', {
    contentType: 'application/json',
    body: JSON.stringify({ previewWidth }),
  })
  if (info.project.name === 'chromium')
    await info.attach('template-update-sdk', {
      contentType: 'image/png',
      body: await settledScreenshot(page),
    })
  await button(page, 'Update template').press('Enter')
  await button(page, 'Show in block library').press('Enter')
  const morning = page.locator('[data-block-id="template:morning"]')
  const evening = page.locator('[data-block-id="template:evening"]')
  await morning.getByRole('button', { name: 'Insert Session card', exact: true }).press('Enter')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  await expect(frame.getByText('Morning registration', { exact: true })).toBeVisible()
  await evening.getByRole('button', { name: 'Insert Session card', exact: true }).press('Enter')
  await expect(frame.getByRole('heading', { name: 'Workshop agenda' })).toHaveCount(2)
  expect(errors).toEqual([])
})
test('舊版同瀏覽器範本移轉後可更新，重新載入時保留新版', async ({ page }) => {
  const id = 'workshop-legacy'
  const key = 'sigil-demo-activity-template-v1:' + id
  const label = '舊版活動卡'
  const entry = {
    label,
    category: '舊版範本',
    icon: 'calendar',
    document: JSON.stringify({
      version: 1,
      root: { id: 'old', type: 'text', content: '舊的報名方式' },
    }),
  }
  await page.addInitScript(
    ({ key, entry }) => {
      if (window === window.top && localStorage.getItem(key) === null)
        localStorage.setItem(key, JSON.stringify(entry))
    },
    { key, entry },
  )
  await page.goto('/activity/')
  await button(page, '新增區塊').click()
  const insert = button(page, '插入 ' + label)
  await expect(insert).toBeVisible()
  expect(await storedActivityTemplates(page)).toEqual({ [id]: entry })
  await button(page, '頁面結構').click()
  await page.getByRole('treeitem', { name: '活動標題', exact: true }).click()
  const dialog = await openSaveDialog(page)
  await dialog.getByRole('radio', { name: '更新現有範本' }).check()
  await dialog.getByRole('combobox').selectOption(id)
  await button(page, '更新範本').click()
  await expect(dialog.getByText('已更新「舊版活動卡」。')).toBeVisible()
  await page.reload()
  await button(page, '新增區塊').click()
  await insert.click()
  const frame = page.frameLocator('.sigil-canvas-iframe')
  await expect(frame.getByRole('heading', { name: '秋日設計工作坊', exact: true })).toHaveCount(2)
  const restored = await storedActivityTemplates(page)
  expect(Object.keys(restored)).toEqual([id])
  expect(restored[id]).toMatchObject({ label, category: '舊版範本', icon: 'calendar' })
  expect(JSON.parse(restored[id]!.document).root.content).toBe('秋日設計工作坊')
})
