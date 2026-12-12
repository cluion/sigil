import { pathToFileURL } from 'node:url'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { blockContactInfo } from '@cluion/sigil-blocks'
import type { SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'

const draft: SigilDoc = {
  version: 1,
  meta: { title: '版畫工房開放日' },
  root: {
    id: 'contact-page',
    type: 'section',
    children: [{ id: 'welcome', type: 'text', tagName: 'h1', content: '版畫工房開放日' }],
  },
}

const email = 'workshop.accessibility@example.com'
const phone = '+12025550147'
const venue = '工房一樓服務台'

async function columnCount(section: Locator) {
  const positions = await section
    .locator('dl > div')
    .evaluateAll((entries) =>
      entries.map((entry) => Math.round(entry.getBoundingClientRect().left)),
    )
  return new Set(positions).size
}

async function openContactSettings(page: Page, touch: boolean) {
  const contact = page
    .frameLocator('iframe[title="編輯畫布"]')
    .locator('section[aria-label="聯絡資訊"]')
  await contact.scrollIntoViewIfNeeded()
  const box = (await contact.boundingBox())!
  if (touch) await page.touchscreen.tap(box.x + 6, box.y + 8)
  else await page.mouse.click(box.x + 6, box.y + 8)
  await expect(contact).toHaveAttribute('data-sigil-selected', '1')
  if (touch) await page.getByRole('button', { name: '編輯 聯絡資訊', exact: true }).tap()
  return contact
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 觸控聯絡資訊' : '桌面鍵盤聯絡資訊', () => {
    test.use({
      viewport: { width: touch ? 320 : 1440, height: touch ? 740 : 900 },
      hasTouch: touch,
    })

    test('在同一面板保留不同欄位草稿，套用與復原整欄內容', async ({ page }, info) => {
      const key = touch ? 'contact-fields-touch' : 'contact-fields-desktop'
      const initial = structuredClone(draft)
      initial.root.children!.push(blockContactInfo())
      await seedEditorPage(page, key, initial)
      const button = (name: string, scope: Pick<typeof page, 'getByRole'> | Locator = page) =>
        scope.getByRole('button', { name, exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function tool(name: string) {
        if (!(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const contact = await openContactSettings(page, touch)
      const form = page.getByRole('form', { name: '聯絡欄位', exact: true })
      const chooser = form.getByLabel('選擇欄位', { exact: true })
      const label = form.getByLabel('欄位名稱', { exact: true })
      const content = form.getByLabel('顯示內容', { exact: true })
      const kind = form.getByLabel('聯絡連結類型', { exact: true })
      const address = form.getByLabel('電子郵件地址', { exact: true })
      const submit = button('套用聯絡欄位', form)
      await label.fill('活動信箱')
      await content.fill(email)
      await kind.selectOption('email')
      await expect(address).toHaveValue(email)
      await address.fill('invalid email')
      await use(submit)
      await expect(address).toHaveAttribute('aria-invalid', 'true')
      await expect(address).toHaveAccessibleDescription('請輸入符合連結類型的目的地。')
      await expect(contact.locator('dt').first()).toHaveText('電子郵件')
      await chooser.selectOption({ label: '電話' })
      await content.fill('未套用的電話草稿')
      await chooser.selectOption({ label: '電子郵件' })
      await expect(label).toHaveValue('活動信箱')
      await expect(address).toHaveValue('invalid email')
      await address.fill(email)
      await expect(address).toHaveAccessibleDescription('')
      if (info.project.name === 'chromium') {
        await submit.scrollIntoViewIfNeeded()
        await info.attach(touch ? 'contact-fields-touch' : 'contact-fields-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(submit)
      await expect(form.getByRole('status')).toHaveText('已套用聯絡欄位。')
      await expect(contact.locator('dt').first()).toHaveText('活動信箱')
      await expect(contact.locator('dd > a').first()).toHaveText(email)
      await expect(contact.locator('dd > a').first()).toHaveAttribute('href', 'mailto:' + email)
      await expect(contact.locator('dd').nth(1)).toHaveText('填寫聯絡電話')
      if (touch) await use(button('關閉面板', page.locator('[data-compact-panel="settings"]')))
      await tool('復原')
      await expect(contact.locator('dt').first()).toHaveText('電子郵件')
      await expect(contact.locator('dd > a').first()).toHaveText('填寫聯絡信箱')
      await expect(contact.locator('dd > a').first()).not.toHaveAttribute('href')
      await expect(button('存檔')).toBeDisabled()
      await tool('重做')
      await expect(contact.locator('dd > a').first()).toHaveAttribute('href', 'mailto:' + email)
      const saved = page.waitForResponse(
        (res) => res.request().method() === 'PUT' && res.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saved).status()).toBe(200)
      await page.reload()
      await expect(contact.locator('dt').first()).toHaveText('活動信箱')
      await expect(contact.locator('dd > a').first()).toHaveAttribute('href', 'mailto:' + email)
    })

    test('在屬性面板新增第 4 欄，保留草稿並儲存連結', async ({ page, browser }, info) => {
      const key = touch ? 'add-contact-touch' : 'add-contact-desktop'
      const initial = structuredClone(draft)
      initial.root.children!.push(blockContactInfo())
      await seedEditorPage(page, key, initial)
      const button = (name: string, host: Pick<Page, 'getByRole'> | Locator = page) =>
        host.getByRole('button', { name, exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function tool(name: string) {
        if (!(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const contact = await openContactSettings(page, touch)
      const form = page.getByRole('form', { name: '聯絡欄位', exact: true })
      const label = form.getByLabel('欄位名稱', { exact: true })
      const picker = form.getByLabel('選擇欄位', { exact: true })
      const add = button('新增欄位', form)
      const insert = button('新增至區塊', form)
      await use(add)
      await expect(label).toBeFocused()
      await use(insert)
      await expect(label).toHaveAccessibleDescription('請填寫欄位名稱。')
      await label.fill('稍後放棄的欄位')
      await use(button('放棄草稿', form))
      await expect(add).toBeFocused()
      await expect(contact.locator('dl > div')).toHaveCount(3)

      await label.fill('原先的欄位草稿')
      await use(add)
      await expect(label).toHaveValue('')
      await label.fill('無障礙諮詢')
      await form.getByLabel('顯示內容', { exact: true }).fill(email)
      await form.getByLabel('聯絡連結類型', { exact: true }).selectOption('email')
      await picker.selectOption({ label: '電子郵件' })
      await expect(label).toHaveValue('原先的欄位草稿')
      await picker.selectOption({ label: '新欄位（草稿）' })
      await expect(form.getByLabel('電子郵件地址', { exact: true })).toHaveValue(email)
      await expect(button('存檔')).toBeDisabled()
      if (info.project.name === 'chromium') {
        await insert.scrollIntoViewIfNeeded()
        await info.attach(key, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(insert)
      await expect(form.getByRole('status')).toHaveText('已新增聯絡欄位。')
      await expect(contact.locator('dt')).toHaveText(['電子郵件', '電話', '地點', '無障礙諮詢'])
      if (touch) await use(button('關閉面板', page.locator('[data-compact-panel="settings"]')))
      await tool('復原')
      await expect(contact.locator('dl > div')).toHaveCount(3)
      await expect(button('存檔')).toBeDisabled()
      await tool('重做')
      await expect(contact.locator('dl > div')).toHaveCount(4)
      const saved = page.waitForResponse(
        (res) => res.request().method() === 'PUT' && res.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saved).status()).toBe(200)
      await page.reload()
      await expect(contact.locator('dt').last()).toHaveText('無障礙諮詢')
      await expect(contact.locator('dd > a').last()).toHaveAttribute('href', 'mailto:' + email)

      await tool('匯出')
      const download = page.waitForEvent('download')
      await use(button('下載 .html', page.getByRole('dialog')))
      const file = info.outputPath('contact-with-new-field.html')
      await (await download).saveAs(file)
      const reader = await browser.newPage({
        javaScriptEnabled: false,
        viewport: page.viewportSize()!,
      })
      try {
        await reader.route(/^https?:/, (route) => route.abort())
        await reader.goto(pathToFileURL(file).href)
        const section = reader.getByRole('region', { name: '聯絡資訊', exact: true })
        await expect(section.locator('dt').last()).toHaveText('無障礙諮詢')
        await expect(section.getByRole('link', { name: email, exact: true })).toHaveAttribute(
          'href',
          'mailto:' + email,
        )
        await expect.poll(() => columnCount(section)).toBe(touch ? 1 : 3)
      } finally {
        await reader.close()
      }
    })

    test('從聯絡欄位調整順序，保留連結與未套用的內容', async ({ page, browser }, info) => {
      const key = touch ? 'contact-order-touch' : 'contact-order-desktop'
      const initial = structuredClone(draft)
      initial.root.children!.push(
        blockContactInfo({
          details: [
            { label: '電子郵件', value: email, href: 'mailto:' + email },
            { label: '電話', value: phone, href: 'tel:' + phone },
            { label: '地點', value: venue },
          ],
        }),
      )
      await seedEditorPage(page, key, initial)
      const button = (name: string, host: Pick<Page, 'getByRole'> | Locator = page) =>
        host.getByRole('button', { name, exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function tool(name: string) {
        if (!(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const contact = await openContactSettings(page, touch)
      const form = page.getByRole('form', { name: '聯絡欄位', exact: true })
      const order = form.getByRole('group', { name: '欄位順序', exact: true })
      const earlier = button('往前移', order)
      const later = button('往後移', order)
      const picker = form.getByLabel('選擇欄位', { exact: true })
      const label = form.getByLabel('欄位名稱', { exact: true })
      await expect(earlier).toBeDisabled()
      await picker.selectOption({ label: '電話' })
      await label.fill('尚未套用的名稱')
      const selectedId = await picker.inputValue()
      if (touch) {
        const boxes = await Promise.all([earlier.boundingBox(), later.boundingBox()])
        for (const box of boxes) {
          expect(box).not.toBeNull()
          expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44)
        }
        expect(boxes[1]!.x - (boxes[0]!.x + boxes[0]!.width)).toBeGreaterThanOrEqual(8)
      }
      await use(earlier)
      await expect(order.getByText('第 1／3 欄', { exact: true })).toBeVisible()
      await expect(earlier).toBeDisabled()
      if (!touch) await expect(later).toBeFocused()
      await expect(picker).toHaveValue(selectedId)
      await expect(picker.getByRole('option')).toHaveText(['電話', '電子郵件', '地點'])
      await expect(label).toHaveValue('尚未套用的名稱')
      await expect(contact.locator('dt')).toHaveText(['電話', '電子郵件', '地點'])
      await expect(contact.locator('dd > a').first()).toHaveAttribute('href', 'tel:' + phone)
      if (info.project.name === 'chromium') {
        await order.scrollIntoViewIfNeeded()
        await info.attach(key, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      if (touch) await use(button('關閉面板', page.locator('[data-compact-panel="settings"]')))
      await tool('復原')
      await expect(contact.locator('dt')).toHaveText(['電子郵件', '電話', '地點'])
      await expect(button('存檔')).toBeDisabled()
      await tool('重做')
      await expect(contact.locator('dt')).toHaveText(['電話', '電子郵件', '地點'])
      const saved = page.waitForResponse(
        (res) => res.request().method() === 'PUT' && res.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saved).status()).toBe(200)
      await page.reload()
      await expect(contact.locator('dt')).toHaveText(['電話', '電子郵件', '地點'])

      await tool('匯出')
      const download = page.waitForEvent('download')
      await use(button('下載 .html', page.getByRole('dialog')))
      const file = info.outputPath('reordered-contact.html')
      await (await download).saveAs(file)
      const reader = await browser.newPage({ javaScriptEnabled: false })
      try {
        await reader.route(/^https?:/, (route) => route.abort())
        await reader.goto(pathToFileURL(file).href)
        const section = reader.getByRole('region', { name: '聯絡資訊', exact: true })
        await expect(section.locator('dt')).toHaveText(['電話', '電子郵件', '地點'])
        await expect(section.getByRole('link', { name: phone, exact: true })).toHaveAttribute(
          'href',
          'tel:' + phone,
        )
      } finally {
        await reader.close()
      }
    })

    test('核對後移除聯絡欄位，復原並儲存空清單', async ({ page, browser }, info) => {
      const key = touch ? 'contact-remove-touch' : 'contact-remove-desktop'
      const initial = structuredClone(draft)
      const block = blockContactInfo({
        details: [
          { label: '電話', value: phone, href: 'tel:' + phone },
          { label: '重要信箱', value: email, href: 'mailto:' + email },
        ],
      })
      delete block.children![1]!.attributes
      initial.root.children!.push(block)
      await seedEditorPage(page, key, initial)
      const button = (name: string, host: Pick<Page, 'getByRole'> | Locator = page) =>
        host.getByRole('button', { name, exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function tool(name: string) {
        if (!(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const contact = await openContactSettings(page, touch)
      const form = page.getByRole('form', { name: '聯絡欄位', exact: true })
      const remove = button('移除欄位', form)
      const confirm = button('確認移除', form)
      const cancel = button('取消', form)
      const label = form.getByLabel('欄位名稱', { exact: true })
      await label.fill('未套用的電話名稱')
      await use(remove)
      await expect(form.getByRole('group', { name: '移除「電話」？' })).toContainText(
        '此欄未套用的草稿會一併放棄。',
      )
      await expect(cancel).toBeFocused()
      if (touch) await use(cancel)
      else await cancel.press('Escape')
      await expect(remove).toBeFocused()
      await expect(label).toHaveValue('未套用的電話名稱')
      await expect(button('存檔')).toBeDisabled()
      await use(remove)
      if (info.project.name === 'chromium') {
        await confirm.scrollIntoViewIfNeeded()
        await info.attach(key, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await use(confirm)
      await expect(form.getByRole('status')).toHaveText('已移除聯絡欄位。')
      await expect(label).toBeFocused()
      await expect(label).toHaveValue('重要信箱')
      await expect(contact.locator('dt')).toHaveText(['重要信箱'])
      await expect(contact.locator('dd > a')).toHaveAttribute('href', 'mailto:' + email)
      if (touch) await use(button('關閉面板', page.locator('[data-compact-panel="settings"]')))
      await tool('復原')
      await expect(contact.locator('dt')).toHaveText(['電話', '重要信箱'])
      await expect(contact.locator('dd > a').first()).toHaveAttribute('href', 'tel:' + phone)
      await expect(button('存檔')).toBeDisabled()
      await tool('重做')
      await expect(contact.locator('dt')).toHaveText(['重要信箱'])
      if (touch) await use(button('編輯 聯絡資訊'))
      await use(remove)
      await use(confirm)
      await expect(contact.locator('dt')).toHaveCount(0)
      await expect(button('新增欄位', form)).toBeFocused()
      if (touch) await use(button('關閉面板', page.locator('[data-compact-panel="settings"]')))
      const saved = page.waitForResponse(
        (res) => res.request().method() === 'PUT' && res.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      expect((await saved).status()).toBe(200)
      await page.reload()
      await openContactSettings(page, touch)
      await expect(form.getByRole('status')).toHaveText('尚未新增聯絡欄位。')
      await use(button('新增欄位', form))
      await expect(label).toHaveValue('')
      await expect(label).toBeFocused()
      await use(button('放棄草稿', form))
      if (touch) await use(button('關閉面板', page.locator('[data-compact-panel="settings"]')))
      await tool('匯出')
      const download = page.waitForEvent('download')
      await use(button('下載 .html', page.getByRole('dialog')))
      const file = info.outputPath('empty-contact-list.html')
      await (await download).saveAs(file)
      const reader = await browser.newPage({ javaScriptEnabled: false })
      try {
        await reader.route(/^https?:/, (route) => route.abort())
        await reader.goto(pathToFileURL(file).href)
        const section = reader.getByRole('region', { name: '聯絡資訊', exact: true })
        await expect(section.locator('dl')).toHaveCount(1)
        await expect(section.locator('dt, dd, a')).toHaveCount(0)
      } finally {
        await reader.close()
      }
    })

    test('預覽、插入並設定聯絡連結，存檔重開和離線匯出保留目的地', async ({
      page,
      browser,
    }, info) => {
      const key = touch ? 'contact-info-touch' : 'contact-info-desktop'
      await seedEditorPage(page, key, draft)
      const button = (name: string, host: Pick<typeof page, 'getByRole'> | Locator = page) =>
        host.getByRole('button', { name, exact: true })
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      async function tool(name: string) {
        if (!(await button(name).isVisible())) await use(button('更多工具'))
        await use(button(name))
      }
      const region = (host: Pick<typeof page, 'getByRole'>) =>
        host.getByRole('region', { name: '聯絡資訊', exact: true })
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const inserted = region(frame)
      await tool(touch ? '區塊' : '新增區塊')
      const library = page.locator('.sigil-blocks-panel')
      await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('contact 電話')
      await use(button('預覽 聯絡資訊', library))
      const dialog = page.getByRole('dialog', { name: '區塊預覽', exact: true })
      const preview = region(dialog.frameLocator('iframe'))
      await expect(preview.locator('dt')).toHaveText(['電子郵件', '電話', '地點'])
      await expect(preview.locator('a[href]')).toHaveCount(0)
      await expect(inserted).toHaveCount(0)
      for (const [device, columns] of [
        ['桌面', 3],
        ['手機', 1],
      ] as const) {
        await use(button(device, dialog))
        await expect.poll(() => columnCount(preview)).toBe(columns)
        if (info.project.name === 'chromium' && (device === '手機') === touch) {
          await info.attach(touch ? 'contact-preview-touch' : 'contact-preview-desktop', {
            body: await page.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          })
        }
      }
      await use(button('插入區塊', dialog))
      await expect(dialog).toBeHidden()
      const drawer = page.locator('[data-compact-panel="blocks"]')
      if (touch && (await button('關閉面板', drawer).isVisible()))
        await use(button('關閉面板', drawer))
      await expect(inserted).toBeVisible()
      const settings = page.locator('[data-compact-panel="settings"]')
      const toolbar = page.getByRole('toolbar', { name: '元件操作', exact: true })

      async function changeValue(index: number, value: string) {
        const field = inserted.locator('dd > a').nth(index)
        await field.scrollIntoViewIfNeeded()
        const box = (await field.boundingBox())!
        const point = { x: box.x + Math.min(6, box.width / 2), y: box.y + box.height / 2 }
        if (touch) await page.touchscreen.tap(point.x, point.y)
        else await page.mouse.click(point.x, point.y)
        await expect(field).toHaveAttribute('data-sigil-selected', '1')
        await use(button('編輯文字', toolbar))
        await frame.locator('[contenteditable=true]').fill(value)
        await use(button('完成編輯', page.getByRole('group', { name: '正在編輯文字' })))
        await expect(field).toHaveText(value)
        return field
      }
      async function setContact(
        index: number,
        value: string,
        mode: 'email' | 'tel',
        label: string,
      ) {
        const field = await changeValue(index, value)
        const editLink = button('編輯連結', toolbar)
        if (!(await editLink.isVisible())) await use(button('更多元件操作', toolbar))
        await use(editLink)
        await page.getByLabel('連結類型', { exact: true }).selectOption(mode)
        await page.getByLabel(label, { exact: true }).fill(value)
        await use(button('套用', page.locator('.sigil-link-fields')))
        await expect(field).toHaveAttribute('href', (mode === 'email' ? 'mailto:' : 'tel:') + value)
        if (touch && (await button('關閉面板', settings).isVisible()))
          await use(button('關閉面板', settings))
      }

      await setContact(0, email, 'email', '電子郵件地址')
      await setContact(1, phone, 'tel', '電話號碼')
      await changeValue(2, venue)
      const saved = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await tool('存檔')
      const response = await saved
      expect(response.status(), response.ok() ? undefined : await response.text()).toBe(200)
      await page.reload()
      await expect(inserted.getByRole('link', { name: email, exact: true })).toHaveAttribute(
        'href',
        'mailto:' + email,
      )
      await expect(inserted.getByRole('link', { name: phone, exact: true })).toHaveAttribute(
        'href',
        'tel:' + phone,
      )
      await expect(inserted.locator('dd').nth(2)).toHaveText(venue)

      await tool('匯出')
      const download = page.waitForEvent('download')
      await use(button('下載 .html', page.getByRole('dialog')))
      const file = info.outputPath('contact.html')
      await (await download).saveAs(file)
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width: touch ? 320 : 1440, height: 850 },
      })
      try {
        const requests: string[] = []
        await offline.route(/^https?:/, async (route) => {
          requests.push(route.request().url())
          await route.abort()
        })
        const reader = await offline.newPage()
        await reader.goto(pathToFileURL(file).href)
        const contact = region(reader)
        await expect(contact.getByRole('link', { name: email, exact: true })).toHaveAttribute(
          'href',
          'mailto:' + email,
        )
        await expect(contact.getByRole('link', { name: phone, exact: true })).toHaveAttribute(
          'href',
          'tel:' + phone,
        )
        await expect(contact.locator('dd').nth(2)).toHaveText(venue)
        await expect.poll(() => columnCount(contact)).toBe(touch ? 1 : 3)
        expect(await reader.evaluate(() => document.documentElement.scrollWidth)).toBe(
          touch ? 320 : 1440,
        )
        expect(requests).toEqual([])
        if (info.project.name === 'chromium') {
          await info.attach(touch ? 'contact-offline-touch' : 'contact-offline-desktop', {
            body: await reader.screenshot({ animations: 'disabled' }),
            contentType: 'image/png',
          })
        }
      } finally {
        await offline.close()
      }
    })
  })
}
