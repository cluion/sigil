import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test'
import type { ComponentNode } from '@cluion/sigil-core'
import { pathToFileURL } from 'node:url'
import { prepareDemo } from './demo-fixture'
import { button, selectText, startEditing } from './inline-list-fixture'

// Read the scriptless preview through its owning page.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

const prefix = '請先閱讀'
const label = '報名說明'
const suffix = '，再選擇場次。'
const original = prefix + label + suffix
const registrationLink: ComponentNode = {
  id: 'signup-link',
  type: 'text',
  tagName: 'a',
  attributes: { href: '#event-info', target: '_blank', rel: 'noopener', title: '參加前請詳閱' },
  content: label,
}
const dialog = (page: Page, name = '加入連結') => page.getByRole('dialog', { name, exact: true })
const action = (page: Page, en = false) =>
  page
    .getByRole('group', { name: en ? 'Editing text' : '正在編輯文字', exact: true })
    .getByRole('button', { name: en ? 'Add link' : '加入連結', exact: true })
const selected = (el: Locator) =>
  el.evaluate((node) => node.ownerDocument.getSelection()?.toString())
const previewTarget = (iframe: Locator) =>
  iframe.evaluate((el: HTMLIFrameElement) => {
    const target = el.contentDocument?.querySelector('[data-link-section-location]')
    const box = target?.getBoundingClientRect()
    return {
      id: target?.getAttribute('data-sigil-id'),
      visible: !!(
        box &&
        box.width > 0 &&
        box.top >= 0 &&
        box.bottom <= (el.contentWindow?.innerHeight ?? 0)
      ),
    }
  })

async function openWorkshop(
  page: Page,
  {
    sessionTitles = [],
    link,
    extra = [],
  }: { sessionTitles?: string[]; link?: ComponentNode; extra?: ComponentNode[] } = {},
) {
  const errors = await prepareDemo(page)
  await page.addInitScript(
    ({ prefix, label, suffix, sessionTitles, link, extra }) => {
      const key = 'sigil-demo-activity-v1'
      if (localStorage.getItem(key)) return
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 1,
          root: {
            id: 'workshop',
            type: 'section',
            style: { padding: '24px' },
            children: [
              { id: 'title', type: 'text', tagName: 'h1', content: '週末版畫課' },
              {
                id: 'note',
                type: 'text',
                tagName: 'p',
                content: link ? prefix : prefix + label + suffix,
                attributes: { id: 'signup-note' },
                ...(link && {
                  children: [link, { id: 'tail', type: 'text', tagName: 'span', content: suffix }],
                }),
              },
              {
                id: 'faq',
                type: 'section',
                tagName: 'details',
                children: [
                  { id: 'question', type: 'text', tagName: 'summary', content: '需要自備工具嗎？' },
                  { id: 'answer', type: 'text', tagName: 'p', content: '現場提供。' },
                ],
              },
              {
                id: 'details',
                type: 'text',
                tagName: 'h2',
                content: '場次與費用',
                attributes: { id: 'event-info' },
                style: { 'margin-top': '120vh' },
              },
              {
                id: 'materials',
                type: 'section',
                tagName: 'section',
                name: '材料領取',
                children: [{ id: 'pickup', type: 'text', tagName: 'h2', content: '領取流程' }],
              },
              ...sessionTitles.map((content, index) => ({
                id: 'slot-' + index,
                type: 'text',
                tagName: 'h2',
                content,
                attributes: { id: 'session-' + index },
              })),
              ...extra,
            ],
          },
        }),
      )
    },
    { prefix, label, suffix, sessionTitles, link, extra },
  )
  await page.goto('/activity/')
  const canvas = page.frameLocator('iframe[title="編輯畫布"]')
  return { canvas, note: canvas.locator('p[data-sigil-id="note"]'), errors }
}

async function chooseWords(page: Page, note: Locator, touch = false) {
  await startEditing(page, note, touch)
  await selectText(page, prefix.length, prefix.length + label.length)
  await expect.poll(() => selected(note)).toBe(label)
}

async function checkLink(note: Locator, href: string) {
  await expect(note).toHaveText(original)
  await expect(note).toHaveAttribute('id', 'signup-note')
  await expect(note.locator('a')).toHaveCount(1)
  await expect(note.getByRole('link', { name: label, exact: true })).toHaveAttribute('href', href)
  const surrounding = await note.evaluate((el) => {
    const link = el.querySelector('a')!
    const before = el.ownerDocument.createRange()
    before.selectNodeContents(el)
    before.setEndBefore(link)
    const after = el.ownerDocument.createRange()
    after.selectNodeContents(el)
    after.setStartAfter(link)
    return [before.toString(), after.toString()]
  })
  expect(surrounding).toEqual([prefix, suffix])
}

async function openExistingLink(page: Page, note: Locator, touch = false) {
  const link = note.getByRole('link')
  await link.scrollIntoViewIfNeeded()
  const rect = (await link.boundingBox())!
  const x = rect.x + rect.width / 4
  const y = rect.y + rect.height / 2
  const edit = page
    .getByRole('toolbar', { name: '元件操作' })
    .getByRole('button', { name: '編輯連結' })
  if (touch) {
    await page.touchscreen.tap(x, y)
    await edit.tap()
  } else {
    await page.mouse.click(x, y)
    await edit.press('Enter')
  }
  const inspector = page.locator('.sigil-inspector')
  await expect(inspector.getByRole('combobox', { name: '連結類型' })).toBeFocused()
  return inspector
}

async function checkUnlinked(note: Locator) {
  await expect(note).toHaveText(original)
  await expect(note.getByRole('link')).toHaveCount(0)
  const text = note.getByText(label, { exact: true })
  await expect(text).toHaveAttribute('title', '參加前請詳閱')
  for (const attribute of ['href', 'target', 'rel'])
    await expect(text).not.toHaveAttribute(attribute)
}

async function screenshot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach(name, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
}

async function saveWorkshop(page: Page) {
  await button(page, '存檔').click()
  await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
    '活動頁已儲存到此瀏覽器。',
  )
}

async function readOfflineExport(
  page: Page,
  browser: Browser,
  file: string,
  read: (exported: Page) => Promise<void>,
) {
  await button(page, '匯出').click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  await (await downloading).saveAs(file)
  const offline = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await offline.route(/^https?:/, (route) => route.abort())
    const exported = await offline.newPage()
    await exported.goto(pathToFileURL(file).href)
    await read(exported)
  } finally {
    await offline.close()
  }
}

test.describe('選取行內文字加連結', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('段落中間加入頁內連結，可復原、重做、存檔、預覽及離線匯出', async ({
    page,
    browser,
  }, info) => {
    const { canvas, note, errors } = await openWorkshop(page)
    await chooseWords(page, note)
    await action(page).click()
    const address = dialog(page).getByRole('textbox', { name: '連結網址', exact: true })
    await expect(address).toBeFocused()
    await expect(dialog(page).getByText(label, { exact: true })).toBeVisible()
    await address.fill('#event-info')
    await screenshot(page, info, 'desktop-link-dialog')
    await dialog(page).getByRole('button', { name: '套用', exact: true }).click()
    await checkLink(note, '#event-info')
    const id = await note.locator('a').getAttribute('data-sigil-id')
    expect(id).toBeTruthy()
    await button(page, '復原').click()
    await expect(note).toHaveText(original)
    await expect(note.locator('a')).toHaveCount(0)
    await expect(button(page, '復原')).toBeDisabled()
    await button(page, '重做').click()
    await checkLink(note, '#event-info')
    await expect(note.locator('a')).toHaveAttribute('data-sigil-id', id!)
    await saveWorkshop(page)
    await page.reload()
    await checkLink(note, '#event-info')
    await expect(note.locator('a')).toHaveAttribute('data-sigil-id', id!)
    await button(page, '預覽').click()
    const preview = canvas.locator('#signup-note')
    await checkLink(preview, '#event-info')
    await screenshot(page, info, 'desktop-link-preview')
    const target = canvas.locator('#event-info')
    await expect(target).not.toBeInViewport()
    await preview.getByRole('link', { name: label }).click()
    await expect(target).toBeInViewport()
    await button(page, '編輯').click()
    await readOfflineExport(page, browser, info.outputPath('workshop.html'), async (exported) => {
      await checkLink(exported.locator('p#signup-note'), '#event-info')
      await exported.getByRole('link', { name: label }).click()
      await expect(exported.locator(':target')).toHaveAttribute('id', 'event-info')
    })
    expect(errors).toEqual([])
  })

  test('取消無效網址後回到相同的反白文字與未提交的草稿', async ({ page }) => {
    const { note, errors } = await openWorkshop(page)
    await startEditing(page, note)
    const draft = '請先閱讀活動簡章，再選擇場次。'
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.insertText(draft)
    await selectText(page, 4, 8)
    await expect.poll(() => selected(note)).toBe('活動簡章')
    await action(page).click()
    const panel = dialog(page)
    const address = panel.getByRole('textbox', { name: '連結網址', exact: true })
    await address.fill('https://')
    const apply = panel.getByRole('button', { name: '套用', exact: true })
    await apply.click()
    await expect(address).toHaveAttribute('aria-invalid', 'true')
    await expect(panel.getByRole('alert')).toBeVisible()
    await expect(panel).toBeVisible()
    await expect(note.locator('a')).toHaveCount(0)
    await panel.getByRole('button', { name: '取消', exact: true }).click()
    await expect(note).toBeFocused()
    await expect(note).toHaveText(draft)
    await expect.poll(() => selected(note)).toBe('活動簡章')
    await page.keyboard.insertText('報名資料')
    await expect(note).toHaveText('請先閱讀報名資料，再選擇場次。')
    await button(page, '取消編輯').click()
    await expect(note).toHaveText(original)
    await expect(note.locator('a')).toHaveCount(0)
    await expect(button(page, '復原')).toBeDisabled()
    expect(errors).toEqual([])
  })

  test('依名稱選取頁內區段，套用時才建立錨點，單步復原並可離線跳轉', async ({
    page,
    browser,
  }, info) => {
    const { canvas, note, errors } = await openWorkshop(page)
    const target = canvas.locator('section[data-sigil-id="materials"]')
    const faq = canvas.locator('details[data-sigil-id="faq"]')
    await button(page, '預覽').click()
    await faq.locator('summary').click()
    await expect(faq).toHaveJSProperty('open', true)
    await button(page, '編輯').click()
    const openedFaq = await faq.elementHandle()
    const originalFaqOpen = () =>
      openedFaq!.evaluate((element) => element.isConnected && (element as HTMLDetailsElement).open)
    await chooseWords(page, note)
    await page.keyboard.press('ControlOrMeta+k')
    const panel = dialog(page)
    const address = panel.getByRole('textbox', { name: '連結網址', exact: true })
    await address.fill('/registration-draft')
    const picker = panel.getByRole('button', { name: '選擇頁內區段', exact: true })
    await picker.press('Enter')
    const destinations = panel.getByRole('combobox', { name: '連到頁內區段', exact: true })
    await expect(destinations).toBeFocused()
    const materials = destinations.getByRole('option', { name: /材料領取/ })
    await expect(materials).toHaveCount(1)
    await destinations.selectOption({ label: await materials.innerText() })
    const preview = panel.locator('[data-link-section-preview]')
    const summary = preview.locator('summary')
    const iframe = preview.locator('iframe')
    const device = preview.getByRole('combobox', { name: '預覽裝置', exact: true })
    await expect(summary).toHaveText('預覽頁內區段')
    await summary.press('Enter')
    await expect(iframe).toHaveAttribute('sandbox', 'allow-same-origin')
    await expect.poll(() => previewTarget(iframe)).toEqual({ id: 'materials', visible: true })
    await expect(summary).toBeFocused()
    await iframe.evaluate((el) => el.setAttribute('data-test-frame', 'initial'))
    await device.selectOption('mobile')
    await destinations.selectOption('details')
    await expect.poll(() => previewTarget(iframe)).toEqual({ id: 'details', visible: true })
    await expect(device).toHaveValue('mobile')
    await expect(iframe).toHaveAttribute('data-test-frame', 'initial')
    await expect(target).not.toHaveAttribute('id')
    await screenshot(page, info, 'desktop-section-preview')
    await preview.getByRole('region').press('Escape')
    await expect(preview).toHaveJSProperty('open', false)
    await expect(summary).toBeFocused()
    await expect(iframe).toHaveCount(0)
    await panel.getByRole('button', { name: '輸入網址', exact: true }).press('Enter')
    await expect(address).toHaveValue('/registration-draft')
    await page.keyboard.press('Escape')
    await expect(note).toBeFocused()
    await expect.poll(() => selected(note)).toBe(label)
    await expect(note).toHaveText(original)
    await expect(note.getByRole('link')).toHaveCount(0)
    await expect(target).not.toHaveAttribute('id')
    await expect(button(page, '復原')).toBeDisabled()

    await page.keyboard.press('ControlOrMeta+k')
    await picker.click()
    await destinations.selectOption('materials')
    await summary.press('Enter')
    await expect.poll(() => previewTarget(iframe)).toEqual({ id: 'materials', visible: true })
    await panel.getByRole('button', { name: '套用', exact: true }).click()
    await expect(target).toHaveAttribute('id', /.+/)
    const anchor = (await target.getAttribute('id'))!
    const href = (await note.getByRole('link', { name: label }).getAttribute('href'))!
    expect(decodeURIComponent(href.slice(1))).toBe(anchor)
    expect(href).toMatch(/^#/)
    await checkLink(note, href)
    expect(await originalFaqOpen()).toBe(true)
    await button(page, '復原').click()
    await expect(target).not.toHaveAttribute('id')
    await expect(note).toHaveText(original)
    await expect(note.getByRole('link')).toHaveCount(0)
    await expect(button(page, '復原')).toBeDisabled()
    expect(await originalFaqOpen()).toBe(true)
    await button(page, '重做').click()
    await checkLink(note, href)
    await expect(target).toHaveAttribute('id', anchor)
    expect(await originalFaqOpen()).toBe(true)
    await saveWorkshop(page)
    await page.reload()
    await checkLink(note, href)
    await expect(target).toHaveAttribute('id', anchor)
    await button(page, '預覽').click()
    const inPreview = canvas.getByRole('heading', { name: '領取流程', exact: true }).locator('..')
    await expect(inPreview).not.toBeInViewport()
    await canvas.getByRole('link', { name: label, exact: true }).click()
    await expect(inPreview).toBeInViewport()
    await expect(inPreview).toHaveAttribute('id', anchor)
    await button(page, '編輯').click()
    await readOfflineExport(
      page,
      browser,
      info.outputPath('registration-sections.html'),
      async (exported) => {
        await checkLink(exported.locator('#signup-note'), href)
        await exported.getByRole('link', { name: label, exact: true }).click()
        await expect(exported.locator(':target')).toHaveAttribute('id', anchor)
        await expect(exported.locator(':target')).toHaveText('領取流程')
      },
    )
    expect(errors).toEqual([])
  })

  test('既有文字連結可用鍵盤移除，復原、重做及離線匯出保留整段文字', async ({
    page,
    browser,
  }, info) => {
    const { canvas, note, errors } = await openWorkshop(page, { link: registrationLink })
    const faq = canvas.locator('details[data-sigil-id="faq"]')
    await button(page, '預覽').click()
    await faq.locator('summary').click()
    await button(page, '編輯').click()
    const openFaq = await faq.elementHandle()
    const stillOpen = () =>
      openFaq!.evaluate((element) => element.isConnected && (element as HTMLDetailsElement).open)
    const inspector = await openExistingLink(page, note)
    const remove = inspector.getByRole('button', { name: '移除連結，保留文字', exact: true })
    await expect(button(page, '復原')).toBeDisabled()
    for (let i = 0; i < 12 && !(await remove.evaluate((el) => el === document.activeElement)); i++)
      await page.keyboard.press('Tab')
    await expect(remove).toBeFocused()
    await screenshot(page, info, 'desktop-remove-text-link')
    await page.keyboard.press('Enter')
    await checkUnlinked(note)
    await expect(note.getByText(label, { exact: true })).toHaveAttribute('data-sigil-selected', '1')
    await expect(inspector.getByRole('textbox', { name: '內容', exact: true })).toBeFocused()
    await expect(inspector.getByRole('combobox', { name: '連結類型' })).toHaveCount(0)
    await expect(
      page.getByRole('status').filter({ hasText: '已移除連結，文字已保留。' }),
    ).toBeVisible()
    expect(await stillOpen()).toBe(true)

    await button(page, '復原').click()
    await checkLink(note, '#event-info')
    const restored = note.getByRole('link', { name: label })
    await expect(restored).toHaveAttribute('target', '_blank')
    await expect(restored).toHaveAttribute('rel', 'noopener')
    await expect(restored).toHaveAttribute('data-sigil-id', 'signup-link')
    await expect(button(page, '復原')).toBeDisabled()
    expect(await stillOpen()).toBe(true)
    await button(page, '重做').click()
    await checkUnlinked(note)
    expect(await stillOpen()).toBe(true)
    await saveWorkshop(page)
    await page.reload()
    await checkUnlinked(note)
    await expect(note.getByText(label, { exact: true })).toHaveAttribute(
      'data-sigil-id',
      'signup-link',
    )
    await readOfflineExport(
      page,
      browser,
      info.outputPath('workshop-unlinked.html'),
      async (exported) => {
        await checkUnlinked(exported.locator('#signup-note'))
        await expect(exported.locator('#event-info')).toHaveText('場次與費用')
      },
    )
    expect(errors).toEqual([])
  })

  test('解除連結後，匯出的頁內連結仍能跳回保留粗體的文字', async ({ page, browser }, info) => {
    const { note, errors } = await openWorkshop(page, {
      link: {
        ...registrationLink,
        content: '報名',
        attributes: {
          ...registrationLink.attributes,
          id: 'registration',
        },
        children: [{ id: 'emphasis', type: 'text', tagName: 'strong', content: '說明' }],
      },
      extra: [
        {
          id: 'back',
          type: 'text',
          tagName: 'a',
          attributes: { href: '#registration' },
          content: '回到報名說明',
        },
      ],
    })
    const inspector = await openExistingLink(page, note)
    await inspector.getByRole('button', { name: '移除連結，保留文字' }).click()
    await expect(note).toHaveText(original)
    await expect(note.getByRole('link')).toHaveCount(0)
    await expect(note.locator('strong')).toHaveText('說明')
    await readOfflineExport(
      page,
      browser,
      info.outputPath('linked-target.html'),
      async (exported) => {
        const note = exported.locator('#signup-note')
        const target = note.locator('#registration')
        await expect(note).toHaveText(original)
        await expect(note.getByRole('link')).toHaveCount(0)
        await expect(target.locator('strong')).toHaveText('說明')
        const backlink = exported.getByRole('link', { name: '回到報名說明' })
        await backlink.scrollIntoViewIfNeeded()
        await expect(target).not.toBeInViewport()
        await backlink.click()
        await expect(target).toBeInViewport()
        await expect(exported.locator(':target')).toHaveAttribute('id', 'registration')
      },
    )
    expect(errors).toEqual([])
  })

  test('English SDK keeps inbound links to a legacy named anchor after removing its own link', async ({
    page,
  }) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?named-link')
    const canvas = page.frameLocator('iframe[title="Canvas"]')
    const source = canvas.getByRole('link', { name: 'Sign-up details', exact: true })
    await source.scrollIntoViewIfNeeded()
    const rect = (await source.boundingBox())!
    await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2)
    await page.getByRole('button', { name: 'Edit link', exact: true }).press('Enter')
    await page.getByRole('button', { name: 'Remove link, keep text', exact: true }).press('Enter')
    await expect(source).toHaveCount(0)
    await page.getByRole('button', { name: 'Preview', exact: true }).click()
    const target = canvas.locator('#registration')
    await expect(target).toHaveText('Sign-up details')
    await expect(target).toHaveAttribute('name', 'old-registration')
    await expect(target).not.toHaveAttribute('href')
    const back = canvas.getByRole('link', { name: 'Back to sign-up details' })
    await back.scrollIntoViewIfNeeded()
    await expect(target).not.toBeInViewport()
    await back.click()
    await expect(target).toBeInViewport()
    expect(errors).toEqual([])
  })

  test('English SDK links the selected word of a heading using the keyboard and can remove the link', async ({
    page,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html')
    const heading = page
      .frameLocator('iframe[title="Canvas"]')
      .locator('h1[data-sigil-id="heading"]')
    await startEditing(page, heading)
    await selectText(page, 9, 15)
    await expect.poll(() => selected(heading)).toBe('agenda')
    await expect(action(page, true)).toHaveAttribute('aria-keyshortcuts', 'Control+k Meta+k')
    await page.keyboard.press('ControlOrMeta+k')
    const panel = dialog(page, 'Add link')
    const address = panel.getByRole('textbox', { name: 'Link address', exact: true })
    await expect(address).toBeFocused()
    await address.fill('https://example.org/workshop')
    await panel.getByRole('checkbox', { name: 'Open in a new tab' }).press('Space')
    await screenshot(page, info, 'sdk-link-dialog')
    await panel.getByRole('button', { name: 'Apply', exact: true }).press('Enter')
    await expect(heading).toHaveText('Workshop agenda')
    await expect(heading).toHaveAttribute('data-sigil-id', 'heading')
    const link = heading.getByRole('link', { name: 'agenda', exact: true })
    await expect(link).toHaveAttribute('href', 'https://example.org/workshop')
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', /noopener/)
    await page.getByRole('button', { name: 'Edit link', exact: true }).press('Enter')
    const remove = page.getByRole('button', { name: 'Remove link, keep text', exact: true })
    await screenshot(page, info, 'sdk-remove-text-link')
    await remove.press('Space')
    await expect(heading).toHaveText('Workshop agenda')
    await expect(heading.getByRole('link')).toHaveCount(0)
    await expect(
      page.getByRole('status').filter({ hasText: 'Link removed. Text kept.' }),
    ).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Content:', exact: true })).toBeFocused()
    await expect(page.getByRole('combobox', { name: 'Link type', exact: true })).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('章節多時可依中文名稱搜尋，以鍵盤移入結果清單', async ({ page }, info) => {
    const titles = Array.from({ length: 24 }, (_, i) => '上午專場 ' + (i + 1))
    const { note, errors } = await openWorkshop(page, {
      sessionTitles: [...titles, '下午加開場次'],
    })
    await chooseWords(page, note)
    await page.keyboard.press('ControlOrMeta+k')
    const panel = dialog(page)
    await panel.getByRole('button', { name: '選擇頁內區段' }).press('Enter')
    const filter = panel.getByRole('searchbox', { name: '搜尋區段' })
    const select = panel.getByRole('combobox', { name: '連到頁內區段' })
    const apply = panel.getByRole('button', { name: '套用' })
    await expect(filter).toBeFocused()
    await filter.fill('不存在的梯次')
    await expect(select.getByRole('option')).toHaveCount(1)
    await expect(apply).toBeDisabled()
    await filter.fill('下午')
    await expect(select.getByRole('option')).toHaveCount(2)
    await expect(select.getByRole('option', { name: '下午加開場次' })).toHaveCount(1)
    await filter.press('Enter')
    await expect(select).toBeFocused()
    await select.selectOption({ label: '下午加開場次' })
    await screenshot(page, info, 'filtered-section-choice')
    await apply.press('Enter')
    await checkLink(note, '#session-24')
    expect(errors).toEqual([])
  })

  test('English SDK chooses a heading by its text and preserves a typed address while switching', async ({
    page,
  }, info) => {
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const canvas = page.frameLocator('iframe[title="Canvas"]')
    const heading = canvas.locator('h1[data-sigil-id="heading"]')
    const evening = canvas.getByRole('heading', { name: 'Evening session', exact: true })
    await startEditing(page, heading)
    await selectText(page, 9, 15)
    await page.keyboard.press('ControlOrMeta+k')
    const panel = dialog(page, 'Add link')
    const address = panel.getByRole('textbox', { name: 'Link address' })
    const picker = panel.getByRole('button', { name: 'Choose page section' })
    const sections = panel.getByRole('combobox', { name: 'Link to section' })
    await address.fill('https://example.org/workshop')
    await picker.press('Enter')
    await expect(sections).toBeFocused()
    await sections.selectOption('session-1')
    await expect(sections.locator('option:checked')).toHaveText(/Evening session/)
    const back = panel.getByRole('button', { name: 'Enter address' })
    await back.press('Enter')
    await expect(address).toHaveValue('https://example.org/workshop')
    await expect(address).toBeFocused()
    await picker.press('Enter')
    await sections.selectOption('session-1')
    await screenshot(page, info, 'sdk-section-choice')
    await panel.getByRole('button', { name: 'Apply' }).press('Enter')
    await expect(evening).toHaveAttribute('id', /.+/)
    const anchor = (await evening.getAttribute('id'))!
    const textLink = heading.getByRole('link', { name: 'agenda', exact: true })
    await expect(textLink).toHaveAttribute('href', '#' + anchor)
    await expect(canvas.getByRole('heading', { name: 'Morning session' })).not.toHaveAttribute('id')
    expect(errors).toEqual([])
  })
})

test.describe('320px 觸控畫布', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })
  test('在設定面板點按移除文字連結後，可直接修改保留的文字', async ({ page }, info) => {
    const { note, errors } = await openWorkshop(page, { link: registrationLink })
    const settings = page.locator('[data-compact-panel="settings"]')
    const inspector = await openExistingLink(page, note, true)
    const naming = inspector.locator('.sigil-link-name-field')
    await naming.locator('summary').tap()
    const name = '查看工作坊' + label
    await naming.getByRole('textbox', { name: '自訂連結名稱', exact: true }).fill(name)
    await naming.getByRole('button', { name: '套用名稱', exact: true }).tap()
    const link = note.getByRole('link', { name, exact: true })
    await expect(link).toHaveText(label)
    await expect(link).toHaveAttribute('href', '#event-info')
    const remove = inspector.getByRole('button', { name: '移除連結，保留文字', exact: true })
    await remove.scrollIntoViewIfNeeded()
    const box = (await remove.boundingBox())!
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(320)
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height).toBeLessThanOrEqual(740)
    await settings.evaluate(async (panel) => {
      await Promise.all(panel.getAnimations().map((animation) => animation.finished))
    })
    await screenshot(page, info, 'compact-remove-text-link')
    await remove.tap()
    await checkUnlinked(note)
    await expect(note.getByText(label, { exact: true })).not.toHaveAttribute('aria-label')
    await expect(settings).toHaveAttribute('data-open', 'true')
    const content = inspector.getByRole('textbox', { name: '內容', exact: true })
    await expect(content).toBeFocused()
    await content.fill('報名注意事項')
    await content.press('Tab')
    await expect(note).toHaveText(prefix + '報名注意事項' + suffix)
    expect(errors).toEqual([])
  })

  test('點按加入選取文字的連結並保持對話框操作在畫面內', async ({ page }, info) => {
    const { note, errors } = await openWorkshop(page)
    await chooseWords(page, note, true)
    await action(page).tap()
    const panel = dialog(page)
    const address = panel.getByRole('textbox', { name: '連結網址', exact: true })
    await address.fill('#event-info')
    const apply = panel.getByRole('button', { name: '套用', exact: true })
    for (const control of [
      address,
      apply,
      panel.getByRole('button', { name: '取消', exact: true }),
    ]) {
      const rect = (await control.boundingBox())!
      expect(rect.x).toBeGreaterThanOrEqual(0)
      expect(rect.y).toBeGreaterThanOrEqual(0)
      expect(rect.x + rect.width).toBeLessThanOrEqual(320)
      expect(rect.y + rect.height).toBeLessThanOrEqual(740)
    }
    await screenshot(page, info, 'compact-link-dialog')
    await panel.getByRole('button', { name: '選擇頁內區段', exact: true }).tap()
    const sections = panel.getByRole('combobox', { name: '連到頁內區段', exact: true })
    await expect(sections).toBeFocused()
    await sections.selectOption('details')
    await expect(sections.locator('option:checked')).toHaveText(/場次與費用/)
    for (const control of [sections, apply, panel.getByRole('button', { name: '輸入網址' })]) {
      const rect = (await control.boundingBox())!
      expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44)
      expect(rect.x).toBeGreaterThanOrEqual(0)
      expect(rect.x + rect.width).toBeLessThanOrEqual(320)
      expect(rect.y + rect.height).toBeLessThanOrEqual(740)
    }
    await screenshot(page, info, 'compact-section-choice')
    const preview = panel.locator('[data-link-section-preview]')
    const summary = preview.locator('summary')
    const device = preview.getByRole('combobox', { name: '預覽裝置', exact: true })
    await summary.tap()
    await device.selectOption('mobile')
    await expect
      .poll(() => previewTarget(preview.locator('iframe')))
      .toEqual({ id: 'details', visible: true })
    for (const control of [summary, device, apply]) {
      const rect = (await control.boundingBox())!
      expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44)
      expect(rect.x).toBeGreaterThanOrEqual(0)
      expect(rect.y).toBeGreaterThanOrEqual(0)
      expect(rect.x + rect.width).toBeLessThanOrEqual(320)
      expect(rect.y + rect.height).toBeLessThanOrEqual(740)
    }
    if (info.project.name === 'chromium')
      await page.screenshot({
        path: info.outputPath('inline-section-preview-320.png'),
        animations: 'disabled',
      })
    await apply.tap()
    await checkLink(note, '#event-info')
    expect(errors).toEqual([])
  })
})
