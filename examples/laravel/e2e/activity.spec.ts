import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Download,
  type Locator,
  type Page,
  type Request,
  type Response,
} from '@playwright/test'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { workshopRegistration } from '../../../e2e/mixed-content'
import { registrationCardPage } from '../../../e2e/copy-destination'
import { readWorkshopPhoto } from '../../../e2e/workshop-photo'
import { archiveDescription, imagesForReview, posterDescription } from '../../../e2e/page-image-alt'
import { expectSessionLayout, workshopSessions } from '../../../e2e/responsive-wrap'
import { parseEventAgendaImport } from '../../../packages/ui/src/event-agenda-import'

const password = 'Sigil-e2e-only-password-2026'
const imageBytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==',
  'base64',
)

function recordRuntimeErrors(
  page: Page,
  key?: string,
  expectedStatuses = [404],
  expectedUploadRejections = 0,
): string[] {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const status = message.text().match(/^Failed to load resource: .*status of (\d+)\b/)
    const pageKey = key ?? new URL(page.url()).pathname.match(/^\/editor\/([^/]+)$/)?.[1]
    if (
      expectedUploadRejections &&
      status?.[1] === '422' &&
      message.location().url === new URL('/sigil/assets', page.url()).href
    ) {
      expectedUploadRejections--
      return
    }
    if (
      pageKey &&
      message.location().url.endsWith(`/sigil/pages/${pageKey}`) &&
      status &&
      expectedStatuses.includes(Number(status[1]))
    ) {
      return
    }
    errors.push(`console: ${message.text()}`)
  })
  return errors
}

function waitForPageResponse(page: Page, key: string, method: 'GET' | 'PUT') {
  return page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/sigil/pages/${key}` &&
      response.request().method() === method,
  )
}

async function assertCSP(response: Response): Promise<void> {
  const policy = await response.headerValue('content-security-policy')
  expect(policy).toContain("script-src 'self'")
  expect(policy).toContain("require-trusted-types-for 'script'")
  expect(policy).toContain('trusted-types sigil#template sigil#sanitized')
}

type SessionCookies = Awaited<ReturnType<BrowserContext['cookies']>>
// Copy only login cookies into each fresh context; browser drafts and account preferences stay isolated.
const workerSessions = new Map<string, SessionCookies>()

async function createActivity(
  page: Page,
  key: string,
  email = 'editor@sigil.test',
  session: 'worker' | 'fresh' = 'worker',
): Promise<void> {
  const cookies = session === 'worker' ? workerSessions.get(email) : undefined
  if (cookies) await page.context().addCookies(cookies)
  const missing = waitForPageResponse(page, key, 'GET')
  const navigation = await page.goto(`/editor/${key}`)
  if (cookies) {
    expect(navigation?.status()).toBe(200)
    await assertCSP(navigation!)
  } else {
    await expect(page.getByRole('heading', { name: 'Sigil 活動頁後台' })).toBeVisible()
    await page.getByLabel('電子郵件').fill(email)
    await page.getByLabel('密碼').fill(password)
    const editorResponse = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `/editor/${key}` &&
        response.request().resourceType() === 'document',
    )
    const loggedIn = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/login' && response.request().method() === 'POST',
    )
    await page.getByRole('button', { name: '登入', exact: true }).click()
    expect((await loggedIn).status()).toBe(302)
    await page.waitForURL(`**/editor/${key}`)
    await assertCSP(await editorResponse)
    if (session === 'worker') workerSessions.set(email, await page.context().cookies())
  }
  expect((await missing).status()).toBe(404)
  await expect(page.locator('#page-status')).toHaveText('此頁尚未建立。')

  const created = waitForPageResponse(page, key, 'PUT')
  await page.getByRole('button', { name: '建立活動頁', exact: true }).click()
  const response = await created
  expect(response.status()).toBe(201)
  expect(await response.json()).toMatchObject({ revision: 1 })
  await expect(page.locator('.sigil-app')).toBeVisible()
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
}

function canvasNode(page: Page, id: string) {
  return page.frameLocator('iframe[title="編輯畫布"]').locator(`[data-sigil-id="${id}"]`)
}

async function expectTrackWidth(photo: Locator, percent: number) {
  await expect
    .poll(() =>
      photo.evaluate((el) => {
        const style = el.ownerDocument.defaultView!.getComputedStyle(el.parentElement!)
        const tracks = style.gridTemplateColumns
          .split(/\s+/)
          .map(Number.parseFloat)
          .filter((width) => width > 0)
        const track = tracks.at(-1)!
        return Math.round((100 * el.getBoundingClientRect().width) / track)
      }),
    )
    .toBe(percent)
}

async function selectLayer(page: Page, name: string, ancestors: string[] = []): Promise<void> {
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  for (const ancestor of ancestors) {
    const row = tree.getByRole('treeitem', { name: ancestor, exact: true })
    if ((await row.getAttribute('aria-expanded')) === 'false') await row.press('ArrowRight')
  }
  await tree.getByRole('treeitem', { name, exact: true }).click()
}

async function editTitle(page: Page, content: string): Promise<void> {
  await selectLayer(page, '活動標題', ['活動頁', '主視覺', '活動簡介'])
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(content)
  await expect(canvasNode(page, 'activity-title')).toHaveText(content)
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
}

async function savePage(page: Page, key: string, expectedStatus = 200): Promise<Response> {
  const saved = waitForPageResponse(page, key, 'PUT')
  await page.getByRole('button', { name: '存檔', exact: true }).click()
  const response = await saved
  expect(response.status()).toBe(expectedStatus)
  return response
}

async function storedPage(page: Page, key: string): Promise<{ revision: number; doc: SigilDoc }> {
  const response = await page.request.get(`/sigil/pages/${key}`, {
    headers: { Accept: 'application/json' },
  })
  expect(response.status()).toBe(200)
  return response.json()
}

function documentNode(doc: SigilDoc, id: string): ComponentNode {
  const pending = [doc.root]
  while (pending.length) {
    const node = pending.pop()!
    if (node.id === id) return node
    pending.push(...(node.children ?? []))
  }
  throw new Error(`Missing document node: ${id}`)
}

async function downloadText(download: Download): Promise<string> {
  const stream = await download.createReadStream()
  if (!stream) throw new Error('Download did not provide a readable stream')
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(Buffer.from(chunk))
  return Buffer.concat(chunks).toString('utf8')
}

async function decodeOfflinePhotos(browser: Browser, file: string, alts: string[]) {
  const reader = await browser.newContext({ serviceWorkers: 'block' })
  const requests: string[] = []
  try {
    await reader.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    await expect(exported.locator('script')).toHaveCount(0)
    await expect(exported.locator('img')).toHaveCount(alts.length)
    const decoded: { alt: string; width: number; height: number }[] = []
    for (const alt of alts) {
      const image = exported.getByRole('img', { name: alt, exact: true })
      await expect(image).toHaveAttribute('src', /^data:image\/webp;base64,/)
      const size = await image.evaluate(async (el: HTMLImageElement) => {
        await el.decode()
        return { width: el.naturalWidth, height: el.naturalHeight }
      })
      expect(size).toEqual({ width: 1200, height: 800 })
      decoded.push({ alt, ...size })
    }
    expect(requests).toEqual([])
    return { decoded, outgoingRequests: requests.length }
  } finally {
    await reader.close()
  }
}

async function logout(page: Page) {
  await page.locator('#page-options > summary').click()
  await page.getByRole('button', { name: '登出', exact: true }).click()
  await page.waitForURL('**/login')
}

test('同一個瀏覽器切換 Laravel 帳號後各自保有區塊釘選與最近插入', async ({ page }, testInfo) => {
  const key = `library-pins-${testInfo.project.name}`
  const library = page.locator('.sigil-blocks-panel')
  const toggle = page.getByRole('button', { name: '新增區塊', exact: true })
  const pin = library.getByRole('button', { name: '釘選 折疊式 FAQ', exact: true })
  const pinnedOnly = library.getByRole('button', { name: '只看已釘選', exact: true })
  const recent = library.getByRole('button', { name: '最近插入', exact: true })
  const insertFAQ = library.getByRole('button', { name: '插入 折疊式 FAQ', exact: true })
  const undo = page.getByRole('button', { name: '復原', exact: true })
  await createActivity(page, key, 'editor@sigil.test', 'fresh')
  await selectLayer(page, '活動標題', ['活動頁', '主視覺', '活動簡介'])
  await toggle.click()
  await pin.press('Enter')
  await expect(pin).toHaveAttribute('aria-pressed', 'true')
  await pin.press('Delete')
  await expect(canvasNode(page, 'activity-title')).toHaveAttribute('data-sigil-selected', '1')
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await expect(recent).toBeHidden()
  await insertFAQ.press('Enter')
  await recent.press('Enter')
  await expect(library.locator('.sigil-block-item')).toHaveCount(1)
  await recent.press('Delete')
  await expect(
    page
      .frameLocator('iframe[title="編輯畫布"]')
      .locator('[data-sigil-selected="1"] details')
      .first(),
  ).toBeAttached()
  await undo.click()
  await expect(undo).toBeDisabled()
  await logout(page)

  await createActivity(page, key, 'other@sigil.test', 'fresh')
  await toggle.click()
  await expect(pin).toHaveAttribute('aria-pressed', 'false')
  await expect(recent).toBeHidden()
  await pinnedOnly.click()
  await expect(library.getByText('尚無已釘選區塊')).toBeVisible()
  await expect(undo).toBeDisabled()
  expect((await storedPage(page, key)).revision).toBe(1)
  await logout(page)

  await createActivity(page, key + '-next', 'editor@sigil.test', 'fresh')
  await toggle.click()
  await recent.press('Enter')
  await expect(library.locator('.sigil-block-item')).toHaveCount(1)
  await expect(insertFAQ).toBeVisible()
  await expect(pin).toHaveAttribute('aria-pressed', 'true')
  await expect(undo).toBeDisabled()
})

test('從區塊目錄加入折疊式 FAQ，儲存重載後下載可離線開闔的問答', async ({
  page,
  browser,
}, testInfo) => {
  const key = `faq-${testInfo.project.name}`
  await createActivity(page, key)
  const savedBeforePin = await storedPage(page, key)
  const libraryToggle = page.getByRole('button', { name: '新增區塊', exact: true })
  await libraryToggle.click()
  const library = page.locator('.sigil-blocks-panel')
  const search = library.getByRole('searchbox', { name: '搜尋區塊' })
  const pinnedOnly = library.getByRole('button', { name: '只看已釘選', exact: true })
  const pin = library.getByRole('button', { name: '釘選 折疊式 FAQ', exact: true })
  await search.fill('行銷 ＦＡＱ')
  await pin.click()
  await pinnedOnly.click()
  await expect(library.locator('.sigil-block-item')).toHaveCount(1)
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  expect(await storedPage(page, key)).toEqual(savedBeforePin)
  await search.press('ArrowDown')
  const insert = library.getByRole('button', { name: '插入 折疊式 FAQ', exact: true })
  await expect(insert).toBeFocused()
  await insert.press('Tab')
  const preview = library.getByRole('button', { name: '預覽 折疊式 FAQ', exact: true })
  await expect(preview).toBeFocused()
  await preview.press('Enter')
  const dialog = page.getByRole('dialog', { name: '區塊預覽' })
  await dialog.getByRole('button', { name: '手機', exact: true }).click()
  await expect(
    dialog.frameLocator('iframe').getByText('需要自備工具嗎？', { exact: true }),
  ).toBeVisible()
  expect(await storedPage(page, key)).toEqual(savedBeforePin)
  await dialog.getByRole('button', { name: '插入區塊', exact: true }).press('Enter')

  const inspector = page.locator('.sigil-inspector')
  await inspector.getByRole('button', { name: '需要自備工具嗎？', exact: true }).click()
  const question = '報到時需要帶什麼？'
  const answer = '請出示報名通知，現場會提供材料。'
  await inspector.getByRole('textbox', { name: '問題', exact: true }).fill(question)
  await inspector.getByRole('textbox', { name: '答案', exact: true }).fill(answer)
  await savePage(page, key)
  await page.reload()
  await expect(page.locator('#page-status')).toHaveText('已載入儲存的頁面。')
  await libraryToggle.click()
  await expect(pin).toHaveAttribute('aria-pressed', 'true')
  await pinnedOnly.click()
  await expect(library.locator('.sigil-block-item')).toHaveCount(1)
  await pin.click()
  await expect(library.getByText('尚無已釘選區塊')).toBeVisible()
  expect((await storedPage(page, key)).revision).toBe(2)
  const restored = page
    .frameLocator('iframe[title="編輯畫布"]')
    .locator('details')
    .filter({ hasText: question })
  await expect(restored.locator('p')).toHaveText(answer)

  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('activity-faq.html')
  await (await download).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const item = exported.locator('details').filter({ hasText: question })
    const summary = item.locator('summary')
    await expect(summary).toHaveText(question)
    const open = exported.locator('details[open]').filter({ hasText: question })
    await expect(open).toHaveCount(0)
    await summary.click()
    await expect(open).toHaveCount(1)
    await expect(item.getByText(answer, { exact: true })).toBeVisible()
    await summary.press('Space')
    await expect(open).toHaveCount(0)
  } finally {
    await reader.close()
  }
})

test('活動流程區塊可編輯並重排場次，Laravel 重開與離線匯出保留寬窄版面', async ({
  page,
  browser,
}, info) => {
  const key = `event-agenda-${info.project.name}`
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  await page.getByRole('button', { name: '新增區塊', exact: true }).click()
  const library = page.locator('.sigil-blocks-panel')
  await library.getByRole('searchbox', { name: '搜尋區塊' }).fill('活動流程')
  await library.getByRole('button', { name: '插入 活動流程', exact: true }).click()
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const agenda = frame.getByRole('heading', { name: '活動流程', exact: true }).locator('..')
  const sessions = agenda.getByRole('list').getByRole('listitem')
  await expect(sessions).toHaveCount(3)
  const fields = page.locator('.sigil-event-agenda-fields')
  await page
    .getByRole('group', { name: '活動場次', exact: true })
    .getByRole('button', { name: '11:00–11:30 · 作品交流', exact: true })
    .press('Enter')
  const newTime = '09:00–09:30'
  const revisedTitle = '現場作品交流'
  const revisedDescription = '請把作品放到展示桌。'
  await fields.getByRole('textbox', { name: '時間（必填）', exact: true }).fill(newTime)
  await fields.getByRole('textbox', { name: '場次名稱（必填）', exact: true }).fill(revisedTitle)
  await fields.getByRole('textbox', { name: '說明（選填）', exact: true }).fill(revisedDescription)
  await expect(sessions.last()).toContainText('11:00–11:30')
  await fields.getByRole('button', { name: '套用場次修改', exact: true }).press('Enter')
  await expect(fields.getByRole('status')).toHaveText(`已更新場次「${revisedTitle}」。`)
  await expect(sessions.last().getByText(newTime, { exact: true })).toBeVisible()
  await expect(sessions.last()).toContainText(revisedDescription)

  const tools = page.getByRole('toolbar', { name: '元件操作' })
  await expect(sessions.last()).toHaveAttribute('data-sigil-selected', '1')
  await tools.getByRole('button', { name: '複製元件', exact: true }).click()
  await expect(sessions).toHaveCount(4)
  await expect(sessions.last().getByText(newTime, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '復原', exact: true }).click()
  await expect(sessions).toHaveCount(3)

  await page.getByRole('button', { name: '頁面結構', exact: true }).click()
  await selectLayer(page, '場次清單', ['活動頁', '活動流程區塊'])
  await tools.getByRole('button', { name: '排列子元件', exact: true }).click()
  const reorder = page.getByRole('dialog', { name: '排列子元件' })
  await expect(
    reorder.getByRole('option', { name: `${newTime} · 報到與領取材料`, exact: true }),
  ).toBeVisible()
  await reorder.getByRole('option', { name: `${newTime} · ${revisedTitle}`, exact: true }).click()
  const earlier = reorder.getByRole('button', { name: '往前移', exact: true })
  await earlier.click()
  await earlier.click()
  await reorder.getByRole('button', { name: '套用順序', exact: true }).click()
  const addedTime = fields.getByRole('textbox', { name: '時間（必填）', exact: true })
  const addedTitle = fields.getByRole('textbox', { name: '場次名稱（必填）', exact: true })
  const addedDescription = '在服務台集合，再前往展間。'
  await addedTime.fill('11:30–12:00')
  await addedTitle.fill('場地導覽')
  await fields.getByRole('textbox', { name: '說明（選填）', exact: true }).fill(addedDescription)
  await addedTitle.press('Enter')
  await expect(fields.getByRole('status')).toHaveText('已新增場次「場地導覽」。')
  await expect(addedTime).toBeFocused()
  const beforePaste = [revisedTitle, '報到與領取材料', '技法示範與實作', '場地導覽']
  const paste = fields.getByRole('button', { name: '批次貼上場次', exact: true })
  await paste.press('Enter')
  const importDialog = page.getByRole('dialog', { name: '批次貼上場次', exact: true })
  await importDialog
    .getByRole('textbox', { name: '試算表資料', exact: true })
    .fill(
      '時間\t場次名稱\t說明\n13:00\t午後問答\t"請到示範桌。\n可帶 <作品> 提問。"\n14:00\t作品簽名',
    )
  await importDialog.getByRole('checkbox', { name: '第一列是欄標題', exact: true }).check()
  await expect(
    importDialog.getByRole('list', { name: '預覽（2 個場次）', exact: true }).getByRole('listitem'),
  ).toHaveCount(2)
  await expect(agenda.getByRole('heading', { level: 3 })).toHaveText(beforePaste)
  await importDialog.getByRole('button', { name: '加入 2 個場次', exact: true }).press('Enter')
  await expect(paste).toBeFocused()
  await expect(fields.getByRole('status')).toHaveText('已加入 2 個場次。')
  const expected = [...beforePaste, '午後問答', '作品簽名']
  await expect(agenda.getByRole('heading', { level: 3 })).toHaveText(expected)
  await page.getByRole('button', { name: '復原', exact: true }).click()
  await expect(agenda.getByRole('heading', { level: 3 })).toHaveText(beforePaste)
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await expect(agenda.getByRole('heading', { level: 3 })).toHaveText(expected)
  await savePage(page, key)
  await page.reload()
  await expect(agenda.getByRole('heading', { level: 3 })).toHaveText(expected)
  await expect(sessions.first().getByText(newTime, { exact: true })).toBeVisible()

  if (!(await page.getByRole('tree', { name: '圖層', exact: true }).isVisible()))
    await page.getByRole('button', { name: '頁面結構', exact: true }).click()
  await selectLayer(page, '活動流程區塊', ['活動頁'])
  const exportTrigger = page.getByRole('button', { name: '複製或下載場次', exact: true })
  await exportTrigger.press('Enter')
  const exportDialog = page.getByRole('dialog', { name: '複製或下載場次', exact: true })
  await expect(exportDialog.getByRole('status').first()).toHaveText(`共 ${expected.length} 個場次`)
  const rowDownload = page.waitForEvent('download')
  await exportDialog.getByRole('button', { name: '下載 TSV', exact: true }).press('Enter')
  const workbook = await rowDownload
  expect(workbook.suggestedFilename()).toBe('sigil-活動流程.tsv')
  const tsv = await downloadText(workbook)
  expect(tsv.charCodeAt(0)).toBe(0xfeff)
  expect(tsv.startsWith('\uFEFF時間\t場次名稱\t說明\r\n')).toBe(true)
  const reimport = parseEventAgendaImport(tsv, true)
  expect(reimport.error).toBeUndefined()
  expect(reimport.items.map((item) => item.title)).toEqual(expected)
  expect(reimport.items[4]?.description).toBe('請到示範桌。\n可帶 <作品> 提問。')
  await workbook.saveAs(info.outputPath('event-agenda.tsv'))
  await exportDialog.getByRole('button', { name: '關閉', exact: true }).press('Enter')
  await expect(exportTrigger).toBeFocused()

  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('event-agenda.html')
  await (await download).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const block = exported.getByRole('heading', { name: '活動流程', exact: true }).locator('..')
    await expect(block.getByRole('heading', { level: 3 })).toHaveText(expected)
    await expect(block.getByRole('listitem').nth(3)).toContainText(addedDescription)
    await expect(block.getByRole('listitem').nth(4).locator('p')).toHaveText(
      '請到示範桌。\n可帶 <作品> 提問。',
    )
    const first = block.getByRole('listitem').first()
    await expect(first.getByText(newTime, { exact: true })).toBeVisible()
    await expect(first.getByText(revisedDescription, { exact: true })).toBeVisible()
    for (const [width, stacked] of [
      [900, false],
      [320, true],
    ] as const) {
      await exported.setViewportSize({ width, height: 760 })
      const layout = await first.evaluate((item) => {
        const time = item.querySelector('span')!.getBoundingClientRect()
        const title = item.querySelector('h3')!.getBoundingClientRect()
        return {
          stacked: title.top >= time.bottom,
          fits: item.scrollWidth <= item.clientWidth + 1,
        }
      })
      expect(layout).toEqual({ stacked, fits: true })
    }
  } finally {
    await reader.close()
  }
  expect(errors).toEqual([])
})

test('活動說明局部套用粗體與斜體後，Laravel 重開及離線 HTML 保留行內強調', async ({
  page,
  browser,
}, testInfo) => {
  const key = 'inline-emphasis-' + testInfo.project.name
  await createActivity(page, key)
  const original = (await storedPage(page, key)).doc
  const errors = recordRuntimeErrors(page, key)
  await selectLayer(page, '活動說明', ['活動頁', '主視覺', '活動簡介'])
  await page
    .getByRole('toolbar', { name: '元件操作' })
    .getByRole('button', { name: '編輯文字' })
    .press('Enter')
  const editing = page.frameLocator('iframe[title="編輯畫布"]').locator('[contenteditable=true]')
  const sourceId = (await editing.getAttribute('data-sigil-id'))!
  const paragraph = canvasNode(page, sourceId)
  const prefix = '請於'
  const words = '報到時'
  const suffix = '出示通知，再領取材料。'
  const draft = prefix + words + suffix
  await page.keyboard.insertText(draft)
  for (let i = 0; i < suffix.length; i++) await page.keyboard.press('ArrowLeft')
  for (let i = 0; i < words.length; i++) await page.keyboard.press('Shift+ArrowLeft')
  await page.keyboard.press('ControlOrMeta+b')
  await expect(paragraph.locator('strong')).toHaveText(words)
  await page.keyboard.press('ControlOrMeta+i')
  await expect(paragraph.locator('strong em')).toHaveText(words)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(paragraph.locator('strong')).toHaveText(words)
  await expect(paragraph.locator('em')).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(paragraph.locator('strong em')).toHaveText(words)
  for (const shortcut of ['b', 'i', 'b', 'i'])
    await page.keyboard.press('ControlOrMeta+' + shortcut)
  await expect(paragraph.locator('strong em, em strong')).toHaveText(words)
  await page.keyboard.press('Enter')
  await savePage(page, key)
  const saved = await storedPage(page, key)
  const formatted = documentNode(saved.doc, sourceId)
  expect(formatted.content).toBe(prefix)
  expect(formatted.children).toHaveLength(2)
  const [outer, tail] = formatted.children!
  expect(outer!.children).toHaveLength(1)
  const inner = outer!.children![0]!
  expect([outer!.tagName, inner.tagName].sort()).toEqual(['em', 'strong'])
  expect(inner).toMatchObject({ type: 'text', content: words })
  expect(tail).toMatchObject({ type: 'text', tagName: 'span', content: suffix })
  Object.assign(documentNode(original, sourceId), { content: prefix, children: formatted.children })
  expect(saved).toEqual({ revision: 2, doc: original })
  await page.reload()
  await expect(paragraph).toHaveText(draft)
  await expect(paragraph.locator('strong em, em strong')).toHaveText(words)
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('workshop-emphasis.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, offline: true })
  try {
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const note = exported.getByText(draft, { exact: true })
    await expect(note).toBeVisible()
    await expect(note.locator('strong em, em strong')).toHaveText(words)
  } finally {
    await reader.close()
  }
  expect(errors).toEqual([])
})

test('活動說明選取常見問題標題後可在 Laravel 儲存，下載的 HTML 能離線跳到該題', async ({
  page,
  browser,
}, testInfo) => {
  const key = 'selected-text-link-' + testInfo.project.name
  await createActivity(page, key)
  const original = (await storedPage(page, key)).doc
  const errors = recordRuntimeErrors(page, key)
  const question = page
    .frameLocator('iframe[title="編輯畫布"]')
    .getByRole('heading', { name: '需要自備工具嗎？' })
  const questionId = (await question.getAttribute('data-sigil-id'))!
  expect(await question.getAttribute('id')).toBeNull()
  await selectLayer(page, '活動說明', ['活動頁', '主視覺', '活動簡介'])
  await page
    .getByRole('toolbar', { name: '元件操作' })
    .getByRole('button', { name: '編輯文字', exact: true })
    .press('Enter')
  const editor = page.frameLocator('iframe[title="編輯畫布"]').locator('[contenteditable=true]')
  await expect(editor).toBeFocused()
  const sourceId = (await editor.getAttribute('data-sigil-id'))!
  const paragraph = canvasNode(page, sourceId)
  const sourceTag = await paragraph.evaluate((node) => node.localName)
  const prefix = '請先閱讀'
  const words = '報名說明'
  const suffix = '，再選擇場次。'
  const draft = prefix + words + suffix
  await page.keyboard.insertText(draft)
  for (let i = 0; i < suffix.length; i++) await page.keyboard.press('ArrowLeft')
  for (let i = 0; i < words.length; i++) await page.keyboard.press('Shift+ArrowLeft')
  await page.keyboard.press('ControlOrMeta+k')
  const dialog = page.getByRole('dialog', { name: '加入連結' })
  await expect(dialog).toContainText(words)
  await dialog.getByRole('button', { name: '選擇頁內區段' }).click()
  const sections = dialog.getByRole('combobox', { name: '連到頁內區段' })
  await expect(
    sections.getByRole('option', { name: '需要自備工具嗎？', exact: true }),
  ).toHaveAttribute('value', questionId)
  await sections.selectOption(questionId)
  expect(await question.getAttribute('id')).toBeNull()
  await dialog.getByRole('button', { name: '套用' }).click()
  const anchor = (await question.getAttribute('id'))!
  expect(anchor).toBeTruthy()
  const href = '#' + encodeURIComponent(anchor)
  await expect(paragraph.getByRole('link', { name: words, exact: true })).toHaveAttribute(
    'href',
    href,
  )
  await page.getByRole('button', { name: '復原', exact: true }).click()
  await expect(paragraph).toHaveText(draft)
  await expect(paragraph.getByRole('link')).toHaveCount(0)
  expect(await question.getAttribute('id')).toBeNull()
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await expect(question).toHaveAttribute('id', anchor)
  await savePage(page, key)
  const saved = await storedPage(page, key)
  const children = documentNode(saved.doc, sourceId).children!
  expect(children).toEqual([
    {
      id: expect.any(String),
      type: 'text',
      tagName: 'a',
      attributes: { href },
      content: words,
    },
    { id: expect.any(String), type: 'text', tagName: 'span', content: suffix },
  ])
  Object.assign(documentNode(original, sourceId), { content: prefix, children })
  documentNode(original, questionId).attributes = {
    ...documentNode(original, questionId).attributes,
    id: anchor,
  }
  expect(saved).toEqual({ revision: 2, doc: original })
  await page.reload()
  await expect(paragraph).toHaveText(draft)
  await expect(paragraph.getByRole('link', { name: words })).toHaveAttribute('href', href)
  await expect(question).toHaveAttribute('id', anchor)
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('registration-note.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, offline: true })
  try {
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const note = exported.getByRole('link', { name: words, exact: true }).locator('..')
    expect(await note.evaluate((node) => node.localName)).toBe(sourceTag)
    await expect(note).toHaveText(draft)
    await note.getByRole('link', { name: words, exact: true }).click()
    await expect(exported.locator(':target')).toHaveText('需要自備工具嗎？')
    await expect(exported.locator(':target')).toHaveAttribute('id', anchor)
  } finally {
    await reader.close()
  }
  expect(errors).toEqual([])
})

test('文字連結的中文網址與新分頁設定可在 Laravel 儲存，移除後標題仍可離線閱讀', async ({
  page,
  browser,
}, testInfo) => {
  const key = 'international-text-link-' + testInfo.project.name
  await createActivity(page, key)
  await selectLayer(page, '活動標題', ['活動頁', '主視覺', '活動簡介'])
  await page
    .getByRole('toolbar', { name: '元件操作' })
    .getByRole('button', { name: '編輯文字', exact: true })
    .press('Enter')
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('ControlOrMeta+k')
  const dialog = page.getByRole('dialog', { name: '加入連結' })
  const address = 'https://example.org/工作坊?梯次=下午#報名'
  await dialog.getByRole('textbox', { name: '連結網址' }).fill(address)
  await dialog.getByRole('checkbox', { name: '在新分頁開啟' }).check()
  await dialog.getByRole('button', { name: '套用' }).click()
  await savePage(page, key)
  const stored = await storedPage(page, key)
  const savedLink = documentNode(stored.doc, 'activity-title').children![0]!
  const attrs = savedLink.attributes
  expect(attrs).toEqual({ href: new URL(address).href, target: '_blank', rel: 'noopener' })
  await page.reload()
  const link = canvasNode(page, 'activity-title').getByRole('link', { name: '秋日設計工作坊' })
  await expect(link).toHaveAttribute('href', attrs!.href!)
  await expect(link).toHaveAttribute('target', '_blank')
  await selectLayer(page, '秋日設計工作坊', ['活動頁', '主視覺', '活動簡介', '活動標題'])
  await page
    .getByRole('toolbar', { name: '元件操作' })
    .getByRole('button', { name: '編輯連結' })
    .click()
  await page
    .locator('.sigil-inspector')
    .getByRole('button', { name: '移除連結，保留文字' })
    .press('Enter')
  const heading = canvasNode(page, 'activity-title')
  await expect(heading).toHaveText('秋日設計工作坊')
  await expect(heading.getByRole('link')).toHaveCount(0)
  await page.getByRole('button', { name: '復原', exact: true }).click()
  await expect(link).toHaveAttribute('href', attrs!.href!)
  await expect(link).toHaveAttribute('target', '_blank')
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await savePage(page, key)
  savedLink.tagName = 'span'
  delete savedLink.attributes
  expect(await storedPage(page, key)).toEqual({ revision: 3, doc: stored.doc })
  await page.reload()
  await expect(heading).toHaveText('秋日設計工作坊')
  await expect(heading.locator('a')).toHaveCount(0)
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('unlinked-title.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, offline: true })
  try {
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const title = exported.getByRole('heading', { level: 1, name: '秋日設計工作坊' })
    await expect(title).toBeVisible()
    await expect(title.locator('a, [href], [target], [rel]')).toHaveCount(0)
    await exported.getByRole('link', { name: '查看活動資訊' }).click()
    await expect(exported.locator(':target')).toHaveAttribute('id', 'event-info')
  } finally {
    await reader.close()
  }
})

test('活動流程編為有序清單，Laravel 重開與離線 HTML 保留項目順序及標記', async ({
  page,
  browser,
}, testInfo) => {
  const key = `native-list-${testInfo.project.name}`
  await createActivity(page, key)
  const original = (await storedPage(page, key)).doc
  const inspector = page.locator('.sigil-inspector')
  const actions = page.getByRole('toolbar', { name: '元件操作' })
  await selectLayer(page, '活動資訊', ['活動頁'])
  await actions.getByRole('button', { name: '在此新增區塊' }).click()
  const library = page.locator('.sigil-blocks-panel')
  await library.getByRole('combobox', { name: '插入位置' }).selectOption('last')
  await library.getByRole('button', { name: '插入 清單', exact: true }).click()
  await inspector.getByRole('combobox', { name: '清單格式' }).selectOption('ol')
  const steps = ['核對場次', '領取材料', '印製作品']
  for (const [index, original] of ['項目一', '項目二', '項目三'].entries()) {
    await inspector.getByRole('button', { name: original, exact: true }).click()
    await inspector.getByRole('textbox', { name: '內容', exact: true }).fill(steps[index]!)
    await inspector.getByRole('button', { name: '返回清單' }).click()
  }
  const checkIn = '在 A & B 櫃台報到'
  const pickUp = '領取 <活動手冊>'
  await inspector
    .getByRole('textbox', { name: '新增項目（每行一項）' })
    .fill(checkIn + '\n\n' + pickUp)
  await inspector.getByRole('button', { name: '加入清單' }).click()
  await actions.getByRole('button', { name: '排列子元件' }).click()
  const order = page.getByRole('dialog', { name: '排列子元件' })
  await order.getByRole('option', { name: checkIn, exact: true }).click()
  await order.getByRole('button', { name: '多選移動', exact: true }).click()
  await order.getByRole('listbox', { name: '子元件順序' }).press('Shift+ArrowDown')
  await expect(order.getByRole('option', { selected: true })).toHaveCount(2)
  await expect(order.getByRole('option', { name: pickUp, exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await order.getByRole('button', { name: '移到開頭' }).click()
  const rows = canvasNode(page, 'activity-info').locator(':scope > ol > li')
  await expect(rows).toHaveText([...steps, checkIn, pickUp])
  await order.getByRole('button', { name: '套用順序' }).click()
  const ordered = [checkIn, pickUp, ...steps]
  await expect(rows).toHaveText(ordered)
  await savePage(page, key)
  const stored = await storedPage(page, key)
  const list = documentNode(stored.doc, 'activity-info').children!.at(-1)!
  expect(list.tagName).toBe('ol')
  expect(list.children?.map((node) => [node.tagName, node.content])).toEqual(
    ordered.map((text) => ['li', text]),
  )
  const expected = structuredClone(original)
  documentNode(expected, 'activity-info').children!.push(list)
  expect(stored).toEqual({ revision: 2, doc: expected })
  await page.reload()
  await expect(rows).toHaveText(ordered)
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('activity-steps.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    await reader.setOffline(true)
    const exportedRows = exported.locator('#event-info > ol').getByRole('listitem')
    for (const width of [1280, 375]) {
      await exported.setViewportSize({ width, height: 800 })
      await expect(exportedRows).toHaveText(ordered)
      await expect(exportedRows.last()).toHaveCSS('display', 'list-item')
      await expect(exportedRows.last()).toHaveCSS('list-style-type', 'decimal')
      await expect(exportedRows.last().locator('*')).toHaveCount(0)
    }
  } finally {
    await reader.close()
  }
  await testInfo.attach('multi-reorder-list', {
    contentType: 'application/json',
    body: JSON.stringify({ ordered, savedRevision: stored.revision, offlineWidths: [1280, 375] }),
  })
})

test('在畫布把同一行活動流程拆成兩項，復原草稿並存成可離線閱讀的步驟', async ({
  page,
  browser,
}, testInfo) => {
  const key = 'split-steps-' + testInfo.project.name
  await createActivity(page, key)
  const doc = (await storedPage(page, key)).doc
  const item: ComponentNode = {
    id: 'arrival-step',
    type: 'text',
    tagName: 'li',
    name: '報到步驟',
    content: '先集合',
    attributes: { id: 'arrival' },
    style: { 'font-weight': '700' },
  }
  const list: ComponentNode = {
    id: 'run-sheet',
    type: 'section',
    tagName: 'ol',
    name: '活動步驟',
    children: [item, { id: 'return-step', type: 'text', tagName: 'li', content: '交回名牌' }],
  }
  documentNode(doc, 'activity-info').children!.push(list, {
    id: 'arrival-link',
    type: 'text',
    tagName: 'a',
    content: '跳到集合步驟',
    attributes: { href: '#arrival' },
  })
  const seed = await page.request.put('/sigil/pages/' + key, {
    headers: {
      'X-CSRF-TOKEN': (await page.locator('meta[name="csrf-token"]').getAttribute('content'))!,
    },
    data: { baseRevision: 1, doc },
  })
  expect(seed.status()).toBe(200)
  await page.reload()
  await selectLayer(page, '報到步驟', ['活動頁', '活動資訊', '活動步驟'])
  await page
    .getByRole('toolbar', { name: '元件操作' })
    .getByRole('button', { name: '編輯文字', exact: true })
    .press('Enter')
  const rows = canvasNode(page, list.id).locator(':scope > li')
  await expect(rows.first()).toBeFocused()
  await page.keyboard.insertText('集合領取地圖')
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  await expect(rows).toHaveText(['集合', '領取地圖', '交回名牌'])
  await page.keyboard.press('ControlOrMeta+z')
  await expect(rows).toHaveText(['集合領取地圖', '交回名牌'])
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(rows.nth(1)).toBeFocused()
  await page.keyboard.insertText('到服務台')
  const saving = waitForPageResponse(page, key, 'PUT')
  await page.keyboard.press('ControlOrMeta+s')
  expect((await saving).status()).toBe(200)
  const stored = await storedPage(page, key)
  const next = documentNode(stored.doc, list.id).children![1]!
  expect(next.id).not.toBe(item.id)
  expect(next).toEqual({
    id: next.id,
    type: 'text',
    tagName: 'li',
    content: '到服務台領取地圖',
    style: item.style,
  })
  list.children!.splice(0, 1, { ...item, content: '集合' }, next)
  expect(stored).toEqual({ revision: 3, doc })
  const published = ['集合', '到服務台領取地圖', '交回名牌']
  await page.reload()
  await expect(rows).toHaveText(published)
  async function verifyOfflineSteps(filename: string, expected: string[], boldSteps: number) {
    await page.getByRole('button', { name: '匯出', exact: true }).click()
    const downloading = page.waitForEvent('download')
    await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
    const file = testInfo.outputPath(filename)
    await (await downloading).saveAs(file)
    const reader = await browser.newContext({
      javaScriptEnabled: false,
      offline: true,
      viewport: { width: 375, height: 812 },
    })
    try {
      const exported = await reader.newPage()
      await exported.goto(pathToFileURL(file).href)
      const steps = exported.locator('#event-info > ol > li')
      await expect(steps).toHaveText(expected)
      await expect(exported.locator('#arrival')).toHaveCount(1)
      await expect(steps.first()).toHaveCSS('list-style-type', 'decimal')
      for (let index = 0; index < boldSteps; index++)
        await expect(steps.nth(index)).toHaveCSS('font-weight', '700')
      await exported.getByRole('link', { name: '跳到集合步驟' }).click()
      await expect(exported.locator(':target')).toHaveText(expected[0]!)
    } finally {
      await reader.close()
    }
  }
  await verifyOfflineSteps('workshop-steps.html', published, 2)

  await page.reload()
  await selectLayer(page, published[1]!, ['活動頁', '活動資訊', '活動步驟'])
  await page
    .getByRole('toolbar', { name: '元件操作' })
    .getByRole('button', { name: '編輯文字', exact: true })
    .press('Enter')
  await page.getByRole('button', { name: '併入上一項' }).click()
  await expect(rows).toHaveText(['集合到服務台領取地圖', '交回名牌'])
  await page.keyboard.press('ControlOrMeta+z')
  await expect(rows).toHaveText(published)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await page.keyboard.insertText('，')
  const merged = ['集合，到服務台領取地圖', '交回名牌']
  const savingMerge = waitForPageResponse(page, key, 'PUT')
  await page.keyboard.press('ControlOrMeta+s')
  expect((await savingMerge).status()).toBe(200)
  list.children!.splice(0, 2, { ...item, content: merged[0]! })
  expect(await storedPage(page, key)).toEqual({ revision: 4, doc })
  await page.reload()
  await expect(rows).toHaveText(merged)
  await verifyOfflineSteps('joined-workshop-steps.html', merged, 1)
})

test('在資訊卡開頭加入空容器並填入標題，重開與離線 HTML 保有兩層結構', async ({
  page,
  browser,
}, testInfo) => {
  const key = `block-placement-${testInfo.project.name}`
  await createActivity(page, key)
  const original = (await storedPage(page, key)).doc
  const add = page
    .getByRole('toolbar', { name: '元件操作' })
    .getByRole('button', { name: '在此新增區塊' })
  const library = page.locator('.sigil-blocks-panel')
  const position = library.getByRole('combobox', { name: '插入位置' })
  const card = canvasNode(page, 'activity-info')
  await selectLayer(page, '活動資訊', ['活動頁'])
  await add.press('Enter')
  await expect(position).toBeFocused()
  await position.selectOption({ label: '容器內開頭' })
  await library.getByRole('button', { name: '插入 容器', exact: true }).press('Enter')
  const container = card.locator(':scope > :first-child')
  await expect(container).toHaveAttribute('data-sigil-selected', '1')
  await expect(container.locator(':scope > [data-sigil-id]')).toHaveCount(0)
  await container.scrollIntoViewIfNeeded()
  const inside = page.getByRole('button', { name: '在「區段」內新增區塊' })
  await expect(inside).toBeVisible()
  await inside.press('Enter')
  await expect(position).toHaveValue('last')
  await library.getByRole('button', { name: '預覽 標題', exact: true }).press('Enter')
  const preview = page.getByRole('dialog', { name: '區塊預覽' })
  const confirm = preview.getByRole('button', { name: '插入區塊', exact: true })
  await expect(confirm).toHaveAccessibleDescription('插入「區段」的結尾')
  await confirm.press('Enter')
  const text = '報到前請先閱讀'
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(text)
  await expect(container.getByRole('heading', { name: text, level: 2 })).toBeVisible()

  await savePage(page, key)
  const saved = await storedPage(page, key)
  const added = documentNode(saved.doc, 'activity-info').children![0]!
  expect(added).toMatchObject({
    type: 'section',
    children: [{ type: 'text', tagName: 'h2', content: text }],
  })
  const expected = structuredClone(original)
  documentNode(expected, 'activity-info').children!.unshift(added)
  expect(saved).toEqual({ revision: 2, doc: expected })
  await page.reload()
  await expect(container.getByRole('heading', { name: text, level: 2 })).toBeVisible()
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('nested-heading.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, offline: true })
  try {
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const info = exported.locator('#event-info')
    await expect(info.locator(':scope > section:first-child > h2:only-child')).toHaveText(text)
    await expect(info.locator(':scope > h2')).toHaveText('活動資訊')
    await exported.getByRole('link', { name: '查看活動資訊' }).click()
    expect(new URL(exported.url()).hash).toBe('#event-info')
  } finally {
    await reader.close()
  }
})

test('從本頁圖片插入帳戶素材庫以外的封面，Laravel 重開與離線檔保留各自的說明', async ({
  page,
  browser,
}, testInfo) => {
  const key = `page-images-${testInfo.project.name}`
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key, 'other@sigil.test')
  const original = documentNode((await storedPage(page, key)).doc, 'activity-image')
  const src = original.attributes!.src!
  const footerAlt = '頁尾工作坊照片'
  await page.getByRole('button', { name: '素材庫', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const assetTab = dialog.getByRole('tab', { name: '素材庫', exact: true })
  const pageTab = dialog.getByRole('tab', { name: '本頁圖片', exact: true })
  const card = dialog.getByRole('button', { name: '活動圖片', exact: true })
  await expect(assetTab).toHaveAttribute('aria-selected', 'true')
  const library = await page.request.get('/sigil/assets', {
    headers: { Accept: 'application/json' },
  })
  expect(library.ok()).toBe(true)
  const assets = await library.json()
  expect(Array.isArray(assets)).toBe(true)
  expect(assets).not.toContainEqual(expect.objectContaining({ url: src }))
  await pageTab.click()
  await expect(card).toContainText('本頁使用 1 次')
  await card.click()
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const last = frame.locator('[data-sigil-id="activity-root"] > img:last-child')
  await expect(last).toHaveAttribute('data-sigil-selected', '1')
  await expect(last).toHaveJSProperty('naturalWidth', 1200)
  const id = (await last.getAttribute('data-sigil-id'))!
  expect(id).not.toBe(original.id)
  expect(await last.getAttribute('alt')).toBeFalsy()
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '替代文字', exact: true })
    .fill(footerAlt)
  await expect(last).toHaveAttribute('alt', footerAlt)
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(2)
  expect(documentNode(saved.doc, original.id)).toEqual(original)
  expect(saved.doc.root.children?.at(-1)).toMatchObject({
    id,
    type: 'image',
    attributes: { src, alt: footerAlt },
  })

  await page.reload()
  await expect(last).toHaveAttribute('alt', footerAlt)
  await selectLayer(page, '活動圖片', ['活動頁', '主視覺'])
  await page.locator('.sigil-inspector').getByRole('button', { name: '選圖', exact: true }).click()
  await pageTab.click()
  await dialog.getByRole('searchbox', { name: '搜尋本頁圖片' }).fill('頁尾工作坊照片')
  await expect(card).toContainText('本頁使用 2 次')
  await expect(card).toHaveAttribute('aria-current', 'true')
  await card.click()
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('page-images.html')
  await (await downloading).saveAs(file)
  const offline = await decodeOfflinePhotos(browser, file, [original.attributes!.alt!, footerAlt])
  await testInfo.attach('page-image-export', {
    body: JSON.stringify({
      accountAssetCount: assets.length,
      savedRevision: saved.revision,
      ...offline,
    }),
    contentType: 'application/json',
  })
  expect(errors).toEqual([])
})

test('空帳戶用網址插入第一張圖，Laravel 與下載檔保留圖片及替代文字', async ({
  page,
  browser,
}, testInfo) => {
  const key = `first-url-image-${testInfo.project.name}`
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key, 'other@sigil.test')
  const initial = await storedPage(page, key)
  const src = documentNode(initial.doc, 'activity-image').attributes!.src!
  const alt = '參加者在木桌上排列版畫紙模'
  const csrf = await page.locator('meta[name="csrf-token"]').getAttribute('content')
  const seeded = await page.request.put(`/sigil/pages/${key}`, {
    headers: { 'X-CSRF-TOKEN': csrf! },
    data: {
      baseRevision: initial.revision,
      doc: { ...initial.doc, root: { ...initial.doc.root, children: [] } },
    },
  })
  expect(seeded.status()).toBe(200)
  const emptyRevision = (await seeded.json()).revision
  await page.reload()
  await expect(page.locator('#page-status')).toHaveText('已載入儲存的頁面。')
  const photos = page.frameLocator('iframe[title="編輯畫布"]').locator('img')
  await expect(photos).toHaveCount(0)
  await page.getByRole('button', { name: '素材庫', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const library = await page.request.get('/sigil/assets', {
    headers: { Accept: 'application/json' },
  })
  expect(library.ok()).toBe(true)
  const assets = await library.json()
  expect(assets).toEqual([])
  await dialog.getByRole('tab', { name: '圖片網址', exact: true }).click()
  await dialog.getByRole('textbox', { name: '圖片網址', exact: true }).fill(src)
  await dialog.getByRole('textbox', { name: '替代文字', exact: true }).fill(alt)
  await dialog.getByRole('button', { name: '預覽圖片', exact: true }).click()
  const insert = dialog.getByRole('button', { name: '插入圖片', exact: true })
  await expect(insert).toBeEnabled()
  await expect(photos).toHaveCount(0)
  expect((await storedPage(page, key)).revision).toBe(emptyRevision)
  await insert.click()
  await expect(photos).toHaveAttribute('data-sigil-selected', '1')
  await expect(photos).toHaveAttribute('src', src)
  await expect(photos).toHaveAttribute('alt', alt)
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(emptyRevision + 1)
  expect(saved.doc.root.children).toEqual([
    expect.objectContaining({ type: 'image', attributes: { src, alt } }),
  ])
  await page.reload()
  await expect(photos).toHaveJSProperty('naturalWidth', 1200)
  await expect(photos).toHaveAttribute('alt', alt)
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('first-url-image.html')
  await (await downloading).saveAs(file)
  const offline = await decodeOfflinePhotos(browser, file, [alt])
  await testInfo.attach('first-url-image-export', {
    body: JSON.stringify({
      accountAssetCount: assets.length,
      src,
      emptyRevision,
      savedRevision: saved.revision,
      ...offline,
    }),
    contentType: 'application/json',
  })
  expect(errors).toEqual([])
})

test('為工作坊封面加入圖片連結，Laravel 保存原圖並可從下載的 HTML 點圖跳到指定區段', async ({
  page,
  browser,
}, info) => {
  const key = 'linked-workshop-cover'
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const starting = await storedPage(page, key)
  const original = documentNode(starting.doc, 'activity-image')
  const alt = original.attributes!.alt!
  const src = original.attributes!.src!
  const image = canvasNode(page, 'activity-image')
  await image.evaluate((el) => (el as HTMLImageElement).decode())
  const rect = (await image.boundingBox())!
  await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2)
  await expect(image).toHaveAttribute('data-sigil-selected', '1')
  const panel = page.locator('.sigil-inspector')
  const destination = panel.getByRole('combobox', { name: '連到頁內區段', exact: true })
  await destination.selectOption('activity-info')
  const link = page
    .frameLocator('iframe[title="編輯畫布"]')
    .getByRole('link', { name: alt, exact: true })
  await expect(link).toHaveAttribute('href', '#event-info')
  const wrapperId = (await link.getAttribute('data-sigil-id'))!
  await savePage(page, key)
  const stored = await storedPage(page, key)
  expect(stored.revision).toBe(2)
  const wrapper = documentNode(stored.doc, wrapperId)
  expect(wrapper).toMatchObject({
    type: 'section',
    tagName: 'a',
    attributes: { href: '#event-info' },
  })
  expect(wrapper.children?.map((child) => child.id)).toEqual(['activity-image'])
  expect(documentNode(stored.doc, 'activity-image')).toMatchObject({
    name: original.name,
    attributes: { src, alt },
  })
  await page.reload()
  await expect(link).toHaveAttribute('href', '#event-info')
  await expect(link.getByRole('img', { name: alt, exact: true })).toHaveJSProperty(
    'naturalWidth',
    1200,
  )
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('linked-workshop-cover.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  const outgoing: string[] = []
  try {
    await reader.route(/^https?:/, (route) => {
      outgoing.push(route.request().url())
      return route.abort()
    })
    const offline = await reader.newPage()
    const base = pathToFileURL(file).href
    await offline.goto(base)
    const exported = offline.getByRole('link', { name: alt, exact: true })
    const exportedPhoto = exported.getByRole('img', { name: alt, exact: true })
    await expect(exportedPhoto).toHaveAttribute('src', /^data:image\/webp;base64,/)
    const size = await readWorkshopPhoto(exportedPhoto)
    await expect(exported).toHaveAttribute('href', '#event-info')
    await offline.getByRole('link', { name: '查看活動資訊', exact: true }).focus()
    await offline.keyboard.press(
      info.project.name === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab',
    )
    await expect(exported).toBeFocused()
    expect(await exported.evaluate((el) => el.matches(':focus-visible'))).toBe(true)
    const box = (await exported.boundingBox())!
    expect(Math.min(box.width, box.height)).toBeGreaterThan(0)
    await offline.keyboard.press('Enter')
    await expect(offline).toHaveURL(base + '#event-info')
    await expect(offline.locator('#event-info')).toBeInViewport()
    await offline.goto(base)
    await exportedPhoto.click()
    await expect(offline).toHaveURL(base + '#event-info')
    await expect(offline.locator('#event-info')).toBeInViewport()
    expect(outgoing).toEqual([])
    expect(errors).toEqual([])
    await info.attach('offline-linked-image', {
      body: JSON.stringify({
        revision: stored.revision,
        wrapperId,
        imageId: original.id,
        alt,
        size,
        href: await exported.getAttribute('href'),
        focusBounds: box,
        outgoingRequests: outgoing.length,
      }),
      contentType: 'application/json',
    })
  } finally {
    await reader.close()
  }
})

test('為工作坊選擇手機專用封面，儲存重開後可離線切換兩張照片', async ({ page, browser }, info) => {
  const key = 'mobile-cover-' + info.project.name
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const original = await storedPage(page, key)
  const originalImage = documentNode(original.doc, 'activity-image')
  const photo = canvasNode(page, originalImage.id)
  await expect(photo).toHaveJSProperty('naturalWidth', 1200)
  const portrait = await photo.evaluate((image: HTMLImageElement) => {
    const canvas = image.ownerDocument.createElement('canvas')
    canvas.width = 160
    canvas.height = 240
    canvas.getContext('2d')!.drawImage(image, 120, 60, 400, 600, 0, 0, 160, 240)
    return canvas.toDataURL('image/png')
  })
  const toolbar = page.locator('.sigil-topbar')
  const action = (name: string) => toolbar.getByRole('button', { name, exact: true })
  await action('手機').click()
  await selectLayer(page, '活動圖片', ['活動頁', '主視覺'])
  await page.getByRole('button', { name: '選擇手機圖片', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const uploading = page.waitForResponse(
    (res) => new URL(res.url()).pathname === '/sigil/assets' && res.request().method() === 'POST',
  )
  await dialog.locator('input[type=file]').setInputFiles({
    name: '工作坊直式封面.png',
    mimeType: 'image/png',
    buffer: Buffer.from(portrait.split(',')[1]!, 'base64'),
  })
  const upload = await uploading
  expect(upload.status()).toBe(201)
  const mobile = (await upload.json()).url as string
  await expect(photo).toHaveJSProperty('currentSrc', mobile)
  await expect(photo).toHaveJSProperty('naturalWidth', 160)
  await expect(photo).toHaveAttribute('alt', originalImage.attributes!.alt!)
  await action('復原').click()
  await expect(photo).toHaveJSProperty('currentSrc', originalImage.attributes!.src!)
  await action('重做').click()
  await expect(photo).toHaveJSProperty('currentSrc', mobile)
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(original.revision + 1)
  expect(documentNode(saved.doc, originalImage.id)).toEqual(originalImage)
  const hero = documentNode(saved.doc, 'activity-hero')
  const picture = hero.children!.find((node) => node.tagName === 'picture')
  expect(picture?.children).toHaveLength(2)
  expect(picture?.children?.[0]).toMatchObject({
    tagName: 'source',
    attributes: { media: '(max-width: 480px)', srcset: mobile },
  })
  expect(picture?.children?.[1]).toEqual(originalImage)
  await page.reload()
  await expect(photo).toHaveJSProperty('currentSrc', originalImage.attributes!.src!)
  await action('手機').click()
  await expect(photo).toHaveJSProperty('currentSrc', mobile)
  await action('匯出').click()
  const downloading = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('workshop-mobile-cover.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({
    javaScriptEnabled: false,
    serviceWorkers: 'block',
  })
  try {
    const requests: string[] = []
    await reader.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    // WebKit opens file: with HTTP(S) blocked, then enters browser offline mode.
    await reader.setOffline(true)
    const exported = offline.getByRole('img', { name: originalImage.attributes!.alt!, exact: true })
    await expect(exported).toHaveAttribute('src', /^data:image\/webp;base64,/)
    await expect(offline.locator('picture > source')).toHaveAttribute('srcset', portrait)
    const selections = []
    for (const [width, mime, naturalWidth, naturalHeight] of [
      [1024, 'image/webp', 1200, 800],
      [480, 'image/png', 160, 240],
      [481, 'image/webp', 1200, 800],
      [375, 'image/png', 160, 240],
    ] as const) {
      await offline.setViewportSize({ width, height: 800 })
      const read = () =>
        offline.evaluate(() => {
          const image = document.querySelector('picture > img') as HTMLImageElement
          return {
            mime: image.currentSrc.split(/[;:]/)[1],
            width: image.naturalWidth,
            height: image.naturalHeight,
          }
        })
      await expect.poll(read).toEqual({ mime, width: naturalWidth, height: naturalHeight })
      const actual = await read()
      selections.push({ viewportWidth: width, ...actual })
    }
    expect(requests).toEqual([])
    await info.attach('mobile-cover-download', {
      body: JSON.stringify({ revision: saved.revision, selections, requests }),
      contentType: 'application/json',
    })
  } finally {
    await reader.close()
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await photo.scrollIntoViewIfNeeded()
  const box = (await photo.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(photo).toHaveAttribute('data-sigil-selected', '1')
  await page.getByRole('button', { name: '沿用預設圖片', exact: true }).click()
  await expect(photo).toHaveJSProperty('currentSrc', originalImage.attributes!.src!)
  await savePage(page, key)
  const inherited = await storedPage(page, key)
  expect(inherited.revision).toBe(saved.revision + 1)
  expect(inherited.doc.root).toEqual(original.doc.root)
  await page.reload()
  await action('手機').click()
  await expect(photo).toHaveJSProperty('currentSrc', originalImage.attributes!.src!)
  expect(errors).toEqual([])
  await info.attach('mobile-cover-inherited', {
    body: JSON.stringify({
      uploadStatus: upload.status(),
      revision: inherited.revision,
      restoredOriginalTree: true,
      errors,
    }),
    contentType: 'application/json',
  })
})

async function expectWorkshopPhotoLayout(host: Locator, direction: 'row' | 'column') {
  const measure = () =>
    host.evaluate((hero) => {
      const rect = (el: Element) => {
        const { x, y, right, bottom, width, height } = el.getBoundingClientRect()
        return { x, y, right, bottom, width, height }
      }
      const intro = rect(hero.querySelector(':scope > section')!)
      const source = hero.querySelector('picture > source')!
      const photo = rect(hero.querySelector('picture > img')!)
      const overlapsX = Math.min(intro.right, photo.right) - Math.max(intro.x, photo.x)
      const overlapsY = Math.min(intro.bottom, photo.bottom) - Math.max(intro.y, photo.y)
      const row = photo.x >= intro.right - 1 && overlapsY > Math.min(intro.height, photo.height) / 2
      const column =
        photo.y >= intro.bottom - 1 && overlapsX > Math.min(intro.width, photo.width) / 2
      return {
        intro,
        photo,
        source: rect(source),
        sourceDisplay: getComputedStyle(source).display,
        columns: getComputedStyle(hero).gridTemplateColumns,
        direction: row ? 'row' : column ? 'column' : 'overlap',
      }
    })
  await expect.poll(measure).toMatchObject({ direction, source: { width: 0, height: 0 } })
  return measure()
}

async function checkWorkshopPhotoDevices(page: Page, mobilePhoto: string) {
  const hero = canvasNode(page, 'activity-hero')
  const desktop = await expectWorkshopPhotoLayout(hero, 'row')
  const toolbar = page.locator('.sigil-topbar')
  await toolbar.getByRole('button', { name: '手機', exact: true }).click()
  await expect(canvasNode(page, 'activity-image')).toHaveJSProperty(
    'currentSrc',
    new URL(mobilePhoto, page.url()).href,
  )
  const mobile = await expectWorkshopPhotoLayout(hero, 'column')
  await toolbar.getByRole('button', { name: '桌面', exact: true }).click()
  return { desktop, mobile }
}

test('另存活動副本在回應遺失後可重試，保持原稿版本、手機素材及頁內連結', async ({
  page,
  context,
  browser,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const key = 'activity-copy-' + info.project.name
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await createActivity(page, key)
  await selectLayer(page, '活動圖片', ['活動頁', '主視覺'])
  await page.getByRole('button', { name: '選擇手機圖片', exact: true }).click()
  const media = page.getByRole('dialog', { name: '媒體庫' })
  const uploaded = page.waitForResponse(
    (r) => new URL(r.url()).pathname === '/sigil/assets' && r.request().method() === 'POST',
  )
  await media
    .locator('input[type=file]')
    .setInputFiles({ name: '夜場版畫.png', mimeType: 'image/png', buffer: imageBytes })
  const assetResponse = await uploaded
  expect(assetResponse.status()).toBe(201)
  const asset = (await assetResponse.json()).url
  await expect(media).toHaveCount(0)
  await savePage(page, key)
  const loaded = await storedPage(page, key)
  // Existing pages may predate the non-rendering presentation of generated picture sources.
  const picture = documentNode(loaded.doc, 'activity-hero').children!.find(
    (child) => child.tagName === 'picture',
  )!
  delete picture.children![0]!.style
  delete documentNode(loaded.doc, 'activity-info').style?.['border-radius']
  loaded.doc.stylesheets = [{ id: 'activity-banner', rules: '#event-info { border-radius: 18px }' }]
  const csrf = await page.locator('meta[name="csrf-token"]').getAttribute('content')
  expect(
    (
      await page.request.put('/sigil/pages/' + key, {
        headers: { 'X-CSRF-TOKEN': csrf! },
        data: { baseRevision: loaded.revision, doc: loaded.doc },
      })
    ).status(),
  ).toBe(200)
  await page.reload()
  const sourceGrid = await checkWorkshopPhotoDevices(page, asset)
  const original = await storedPage(page, key)
  const pendingTitle = '未儲存的週末講座'
  await editTitle(page, pendingTitle)
  const captured = structuredClone(original.doc)
  documentNode(captured, 'activity-title').content = pendingTitle
  const name = '冬季工作坊－活動副本'
  await page.locator('#page-options > summary').click()
  const trigger = page.getByRole('button', { name: '另存副本', exact: true })
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: '另存副本', exact: true })
  await dialog.getByRole('textbox', { name: '副本名稱' }).fill(name)
  const requests: { url: string; status: number; key: string }[] = []
  let acknowledge!: () => void
  const delivery = new Promise<void>((resolve) => {
    acknowledge = resolve
  })
  await page.route('**/sigil/pages/' + key + '/copies/*', async (route) => {
    const response = await route.fetch()
    const { key: copyKey } = await response.json()
    requests.push({
      url: new URL(route.request().url()).pathname,
      status: response.status(),
      key: copyKey,
    })
    // The database committed its first response, but the gateway lost the acknowledgement.
    if (requests.length === 1)
      await route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
    else {
      await delivery
      await route.fulfill({ response })
    }
  })
  const save = dialog.getByRole('button', { name: '儲存副本', exact: true })
  await save.click()
  await expect(dialog).toContainText('尚未確認副本已儲存')
  await expect(save).toBeEnabled()
  expect(await storedPage(page, key)).toEqual(original)
  await save.click()
  await expect(dialog).toContainText('正在儲存副本')
  await dialog.getByRole('button', { name: '返回原稿' }).click()
  await expect(trigger).toBeFocused()
  const originalAlt = documentNode(original.doc, 'activity-image').attributes!.alt!
  const laterAlt = '按下另存之後才修改的原稿封面'
  try {
    await selectLayer(page, '活動圖片', ['活動頁', '主視覺'])
    const altInput = page
      .locator('.sigil-inspector')
      .getByRole('textbox', { name: '替代文字', exact: true })
    await altInput.fill(laterAlt)
    await altInput.press('Tab')
    await expect(canvasNode(page, 'activity-image')).toHaveAttribute('alt', laterAlt)
  } finally {
    acknowledge()
  }
  await expect.poll(() => requests.length).toBe(2)
  await expect(page).toHaveURL(new RegExp('/editor/' + key + '$'))
  await trigger.click()
  const link = dialog.getByRole('link', { name: '開啟副本（新分頁）' })
  await expect(link).toBeVisible()
  expect(requests.map((entry) => entry.status)).toEqual([201, 200])
  expect(requests[1]!.url).toBe(requests[0]!.url)
  const copyKey = requests[0]!.key
  expect(requests[1]!.key).toBe(copyKey)
  expect(copyKey).not.toBe(key)
  const copied = await storedPage(page, copyKey)
  expect(copied).toMatchObject({ revision: 1, workspaceName: name })
  expect(copied.doc).toEqual(captured)
  expect(await storedPage(page, key)).toEqual(original)
  const popup = page.waitForEvent('popup')
  await link.click()
  const copy = await popup
  await copy.setViewportSize({ width: 1440, height: 900 })
  await expect(copy.locator('#workspace-title')).toHaveText(name)
  await expect(canvasNode(copy, 'activity-title')).toHaveText(pendingTitle)
  const frame = copy.frameLocator('iframe[title="編輯畫布"]')
  await expect(frame.locator('#event-info')).toHaveCSS('border-radius', '18px')
  await expect(frame.locator('a[href="#event-info"]')).toHaveCount(1)
  const copyGrid = await checkWorkshopPhotoDevices(copy, asset)
  const revised = '只改副本的講座主題'
  await editTitle(copy, revised)
  await savePage(copy, copyKey)
  await copy.reload()
  await expect(copy.locator('#workspace-title')).toHaveText(name)
  await expect(canvasNode(copy, 'activity-title')).toHaveText(revised)
  if (info.project.name === 'chromium') {
    await info.attach('activity-copy-laravel-workspace', {
      contentType: 'image/png',
      body: await copy.screenshot({ animations: 'disabled' }),
    })
  }
  await copy.locator('.sigil-topbar').getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = copy.waitForEvent('download')
  await copy
    .getByRole('dialog', { name: '匯出 HTML' })
    .getByRole('button', { name: '下載 .html' })
    .click()
  const download = await downloading
  const file = info.outputPath('server-activity-copy.html')
  await download.saveAs(file)
  const html = await downloadText(download)
  expect(html).toContain(revised)
  expect(html).toContain('href="#event-info"')
  expect(html).toContain(imageBytes.toString('base64'))
  const reader = await browser.newContext({
    javaScriptEnabled: false,
    serviceWorkers: 'block',
    viewport: { width: 860, height: 900 },
  })
  let offline
  try {
    const requests: string[] = []
    await reader.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const document = await reader.newPage()
    await document.goto(pathToFileURL(file).href)
    const photo = document.locator('picture > img')
    await expect(photo).toHaveAttribute('alt', originalAlt)
    await expect(photo).toHaveAttribute('src', /^data:image\/webp;base64,/)
    const dimensions = await photo.evaluate((img: HTMLImageElement) => [
      img.naturalWidth,
      img.naturalHeight,
    ])
    expect(dimensions).toEqual([1200, 800])
    const hero = document.locator('section:has(> picture)').first()
    const desktop = await expectWorkshopPhotoLayout(hero, 'row')
    await document.setViewportSize({ width: 480, height: 800 })
    const mobile = await expectWorkshopPhotoLayout(hero, 'column')
    await expect
      .poll(() => photo.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]))
      .toEqual([1, 1])
    expect(requests).toEqual([])
    offline = { dimensions, outgoingRequests: requests.length, desktop, mobile }
  } finally {
    await reader.close()
  }
  const directory = await context.newPage()
  await directory.goto('/activities')
  const listing = directory.getByRole('link', { name, exact: true })
  await expect(listing).toHaveCount(1)
  expect(new URL((await listing.getAttribute('href'))!, directory.url()).pathname).toBe(
    '/editor/' + copyKey,
  )
  await dialog.getByRole('button', { name: '返回原稿' }).click()
  await expect(trigger).toBeFocused()
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
  await page.getByRole('button', { name: '復原', exact: true }).click()
  await expect(canvasNode(page, 'activity-image')).toHaveAttribute('alt', originalAlt)
  await expect(canvasNode(page, 'activity-title')).toHaveText(pendingTitle)
  await page.getByRole('button', { name: '復原', exact: true }).click()
  await expect(canvasNode(page, 'activity-title')).toHaveText(
    documentNode(original.doc, 'activity-title').content!,
  )
  expect(await storedPage(page, key)).toEqual(original)
  expect(errors).toEqual([])
  await info.attach('server-copy', {
    contentType: 'application/json',
    body: JSON.stringify({
      name,
      originalRevision: original.revision,
      copyRevision: (await storedPage(page, copyKey)).revision,
      statuses: requests.map((r) => r.status),
      sameRetryKey: true,
      oneDirectoryEntry: true,
      sourceEditableDuringDelivery: true,
      stylesheets: copied.doc.stylesheets?.length,
      anchor: '#event-info',
      mobilePhoto: true,
      sourceGrid,
      copyGrid,
      offline,
      sourceUnchanged: true,
      errors,
    }),
  })
})

test('複製工作坊雙圖源封面後可儲存、離線切換並獨立刪除副本', async ({ page, browser }, info) => {
  const key = 'duplicate-cover-' + info.project.name
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  await selectLayer(page, '活動圖片', ['活動頁', '主視覺'])
  await page.getByRole('button', { name: '選擇手機圖片', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const uploaded = page.waitForResponse(
    (r) => new URL(r.url()).pathname === '/sigil/assets' && r.request().method() === 'POST',
  )
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'workshop-swatch.png',
    mimeType: 'image/png',
    buffer: imageBytes,
  })
  const response = await uploaded
  expect(response.status()).toBe(201)
  const mobile = (await response.json()).url
  await expect(dialog).toHaveCount(0)
  const tools = page.getByRole('toolbar', { name: '元件操作' })
  await tools.getByRole('button', { name: '複製元件', exact: true }).click()
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const copies = frame.locator('picture > img')
  await expect(copies).toHaveCount(2)
  await expect(copies.nth(1)).toHaveAttribute('data-sigil-selected', '1')
  const copyId = (await copies.nth(1).getAttribute('data-sigil-id'))!
  await savePage(page, key)
  const saved = await storedPage(page, key)
  const pictures = (doc: SigilDoc) =>
    documentNode(doc, 'activity-hero').children!.filter((n) => n.tagName === 'picture')
  const pair = pictures(saved.doc)
  expect(pair).toHaveLength(2)
  expect(new Set(pair.flatMap((n) => [n.id, ...n.children!.map((c) => c.id)])).size).toBe(6)
  for (const p of pair) expect(p.children![0]!.attributes?.srcset).toBe(mobile)
  await page.reload()
  const top = page.locator('.sigil-topbar')
  await top.getByRole('button', { name: '手機', exact: true }).click()
  await expect(copies.first()).toHaveJSProperty('currentSrc', mobile)
  await expect(copies.nth(1)).toHaveJSProperty('currentSrc', mobile)
  await top.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('two-workshop-covers.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  const requests: string[] = []
  const widths: Record<number, number[]> = {}
  try {
    await reader.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    await reader.setOffline(true)
    for (const [width, natural] of [
      [480, 1],
      [481, 1200],
    ] as const) {
      await offline.setViewportSize({ width, height: 800 })
      const images = offline.locator('picture > img')
      const decoded = () =>
        images.evaluateAll((nodes) => nodes.map((n) => (n as HTMLImageElement).naturalWidth))
      await expect.poll(decoded).toEqual([natural, natural])
      widths[width] = await decoded()
    }
    expect(requests).toEqual([])
  } finally {
    await reader.close()
  }
  await page.keyboard.press('Escape')
  const copy = canvasNode(page, copyId)
  await copy.scrollIntoViewIfNeeded()
  const box = (await copy.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(copy).toHaveAttribute('data-sigil-selected', '1')
  await tools.getByRole('button', { name: '刪除元件', exact: true }).click()
  await savePage(page, key)
  const removed = await storedPage(page, key)
  expect(pictures(removed.doc)).toEqual([pair[0]])
  expect(removed.revision).toBe(saved.revision + 1)
  expect(errors).toEqual([])
  await info.attach('picture-actions', {
    body: JSON.stringify({
      revision: saved.revision,
      removedRevision: removed.revision,
      widths,
      requests,
      errors,
    }),
    contentType: 'application/json',
  })
})

test('工作坊樣式表的主圖構圖在畫布、手機覆寫及下載頁一致', async ({ page, browser }, info) => {
  const key = 'workshop-theme-' + info.project.name
  await createActivity(page, key)
  const { doc, revision } = await storedPage(page, key)
  const hero = documentNode(doc, 'activity-hero')
  hero.attributes = { ...hero.attributes, id: 'workshop-hero' }
  const photo = documentNode(doc, 'activity-image')
  photo.className = 'workshop-cover'
  delete photo.style!['object-fit']
  const selector = 'body > section:first-child #workshop-hero img.workshop-cover'
  doc.stylesheets = [
    { id: 'base', rules: selector + ' { object-fit: contain; object-position: 10% 40% }' },
    { id: 'workshop', rules: selector + ' { object-fit: cover; object-position: 35% 60% }' },
  ]
  const token = await page.locator('meta[name="csrf-token"]').getAttribute('content')
  const seeded = await page.request.put('/sigil/pages/' + key, {
    headers: { 'X-CSRF-TOKEN': token! },
    data: { baseRevision: revision, doc },
  })
  expect(seeded.status()).toBe(200)
  await page.reload()
  const live = canvasNode(page, photo.id)
  await expect(live).toHaveCSS('object-fit', 'cover')
  await expect(live).toHaveCSS('object-position', '35% 60%')
  const toolbar = page.locator('.sigil-topbar')
  await toolbar.getByRole('button', { name: '手機', exact: true }).click()
  await selectLayer(page, '活動圖片', ['活動頁', '主視覺'])
  await page.locator('.sigil-inspector').getByRole('button', { name: '調整圖片構圖' }).click()
  const panel = page.getByRole('group', { name: '圖片構圖', exact: true })
  await expect(panel.getByRole('combobox', { name: '圖片適應方式' })).toHaveValue('cover')
  const focus = panel.getByRole('spinbutton', { name: '水平焦點 (%)' })
  await expect(focus).toHaveValue('35')
  await focus.fill('90')
  await focus.press('Tab')
  await expect(live).toHaveCSS('object-position', '90% 60%')
  await toolbar.getByRole('button', { name: '復原', exact: true }).click()
  await expect(live).toHaveCSS('object-position', '35% 60%')
  await toolbar.getByRole('button', { name: '重做', exact: true }).click()
  await savePage(page, key)
  photo.responsiveStyles!.mobile!['object-position'] = '90% 60%'
  expect(await storedPage(page, key)).toEqual({ revision: 3, doc })
  await page.reload()
  await expect(live).toHaveCSS('object-position', '35% 60%')
  await toolbar.getByRole('button', { name: '手機', exact: true }).click()
  await expect(live).toHaveCSS('object-position', '90% 60%')
  await toolbar.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('workshop-theme.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    const requests: string[] = []
    await reader.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    await reader.setOffline(true)
    const exported = offline.getByRole('img', { name: photo.attributes!.alt! })
    await expect(exported).toHaveAttribute('src', /^data:image\/webp;base64,/)
    const positions = []
    for (const [width, expected] of [
      [1024, '35% 60%'],
      [700, '35% 60%'],
      [375, '90% 60%'],
    ] as const) {
      await offline.setViewportSize({ width, height: 800 })
      await expect(exported).toHaveCSS('object-fit', 'cover')
      await expect(exported).toHaveCSS('object-position', expected)
      positions.push({
        width,
        position: await exported.evaluate((el) => getComputedStyle(el).objectPosition),
      })
    }
    const decoded = await readWorkshopPhoto(exported)
    expect(requests).toEqual([])
    await info.attach('document-stylesheet-download', {
      contentType: 'application/json',
      body: JSON.stringify({ revision: 3, positions, decoded, requests }),
    })
  } finally {
    await reader.close()
  }
})

test('桌面與手機圖片構圖可經 Laravel 保存，下載的離線頁依寬度裁切', async ({
  page,
  browser,
}, testInfo) => {
  const key = `framing-${testInfo.project.name}`
  await createActivity(page, key)
  const expectedDoc = (await storedPage(page, key)).doc
  const initial = documentNode(expectedDoc, 'activity-image')
  const tools = page.locator('.sigil-topbar')
  await selectLayer(page, '活動圖片', ['活動頁', '主視覺'])
  const photoOnCanvas = canvasNode(page, 'activity-image')
  const widthTool = page
    .getByRole('toolbar', { name: '元件操作' })
    .getByRole('button', { name: '調整圖片寬度', exact: true })
  const widthPanel = page.getByRole('group', { name: '調整圖片寬度', exact: true })
  async function applyWidth(percent: number) {
    await widthTool.click()
    await widthPanel.getByRole('spinbutton', { name: '圖片寬度 (%)' }).fill(String(percent))
    await expectTrackWidth(photoOnCanvas, percent)
    await widthPanel.getByRole('button', { name: '套用', exact: true }).click()
    await expect(widthTool).toBeFocused()
  }
  await applyWidth(65)
  await page
    .locator('.sigil-inspector')
    .getByRole('button', { name: '調整圖片構圖', exact: true })
    .click()
  const framing = page.getByRole('group', { name: '圖片構圖', exact: true })
  const x = framing.getByRole('spinbutton', { name: '水平焦點 (%)', exact: true })
  const y = framing.getByRole('spinbutton', { name: '垂直焦點 (%)', exact: true })
  await x.fill('25')
  await x.press('Tab')
  await expect(canvasNode(page, 'activity-image')).toHaveCSS('object-position', '25% 50%')
  await tools.getByRole('button', { name: '手機', exact: true }).click()
  await expect(x).toHaveValue('25')
  await framing.getByRole('combobox', { name: '裁切比例', exact: true }).selectOption('1 / 1')
  await x.fill('80')
  await x.press('Tab')
  await y.fill('20')
  await y.press('Tab')
  await expect(photoOnCanvas).toHaveCSS('object-position', '80% 20%')
  await framing.getByRole('button', { name: '裁切結果', exact: true }).click()
  const crop = framing.getByRole('button', { name: '拖曳調整裁切', exact: true })
  await crop.scrollIntoViewIfNeeded()
  const preview = (await crop.boundingBox())!
  const dragY = preview.y + preview.height / 2
  await page.mouse.move(preview.x + preview.width * 0.7, dragY)
  await page.mouse.down()
  await page.mouse.move(preview.x + preview.width * 0.4, dragY, { steps: 4 })
  await expect(photoOnCanvas).toHaveCSS('object-position', '80% 20%')
  expect((await storedPage(page, key)).revision).toBe(1)
  await page.mouse.up()
  await expect(photoOnCanvas).toHaveCSS('object-position', '100% 20%')
  await tools.getByRole('button', { name: '復原', exact: true }).click()
  await expect(photoOnCanvas).toHaveCSS('object-position', '80% 20%')
  await tools.getByRole('button', { name: '重做', exact: true }).click()
  await expect(photoOnCanvas).toHaveCSS('object-position', '100% 20%')
  await applyWidth(85)
  await savePage(page, key)
  const saved = await storedPage(page, key)
  const image = documentNode(saved.doc, 'activity-image')
  expect(saved.revision).toBe(2)
  initial.style = { ...initial.style, width: '65%', 'object-position': '25% 50%' }
  initial.responsiveStyles = {
    ...initial.responsiveStyles,
    mobile: {
      ...initial.responsiveStyles?.mobile,
      width: '85%',
      'aspect-ratio': '1 / 1',
      'max-height': 'none',
      'object-position': '100% 20%',
    },
  }
  expect(saved.doc).toEqual(expectedDoc)
  await page.reload()
  await expect(canvasNode(page, 'activity-image')).toHaveCSS('object-position', '25% 50%')
  await expectTrackWidth(photoOnCanvas, 65)
  await tools.getByRole('button', { name: '手機', exact: true }).click()
  await expect(photoOnCanvas).toHaveCSS('object-position', '100% 20%')
  await expectTrackWidth(photoOnCanvas, 85)
  await tools.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('workshop-framing.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({
    javaScriptEnabled: false,
    serviceWorkers: 'block',
    viewport: { width: 1000, height: 800 },
  })
  try {
    const outgoing: string[] = []
    await reader.route(/^https?:/, (route) => {
      outgoing.push(route.request().url())
      return route.abort()
    })
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    await reader.setOffline(true)
    const photo = exported.getByRole('img', { name: initial.attributes!.alt!, exact: true })
    await expect(photo).toHaveAttribute('src', /^data:image\/webp;base64,/)
    await expect(photo).toHaveCSS('object-fit', 'cover')
    await expect(photo).toHaveCSS('object-position', '25% 50%')
    await expectTrackWidth(photo, 65)
    await exported.setViewportSize({ width: 375, height: 812 })
    await expect(photo).toHaveCSS('object-position', '100% 20%')
    await expect(photo).toHaveCSS('aspect-ratio', '1 / 1')
    await expectTrackWidth(photo, 85)
    const bounds = await photo.boundingBox()
    expect(bounds!.width).toBeGreaterThan(100)
    expect(Math.abs(bounds!.width - bounds!.height)).toBeLessThan(1)
    const originalPhoto = await readWorkshopPhoto(photo)
    const visibleSourceWidth = originalPhoto.height * (bounds!.width / bounds!.height)
    const sourceLeft = originalPhoto.width - visibleSourceWidth
    expect(Math.abs(sourceLeft - 400)).toBeLessThan(3)
    expect(outgoing).toEqual([])
    await testInfo.attach('workshop-crop-result', {
      contentType: 'application/json',
      body: JSON.stringify({
        revision: saved.revision,
        desktopPosition: image.style?.['object-position'],
        mobilePosition: image.responsiveStyles?.mobile?.['object-position'],
        originalPhoto,
        exportedFrame: { width: bounds!.width, height: bounds!.height },
        visibleSourceWidth,
        sourceLeft,
        outgoingRequests: outgoing.length,
      }),
    })
  } finally {
    await reader.close()
  }
})

test('手機圖片恢復繼承後，Laravel 與離線 HTML 會跟隨後續平板寬度', async ({
  page,
  browser,
}, testInfo) => {
  const key = 'inherit-image-' + testInfo.project.name
  await createActivity(page, key)
  const { doc, revision } = await storedPage(page, key)
  const photo = documentNode(doc, 'activity-image')
  photo.style!.width = '70%'
  const mobile = { ...photo.responsiveStyles?.mobile, 'object-position': '20% 80%' }
  photo.responsiveStyles = { tablet: { width: '53%' }, mobile: { ...mobile, width: '81%' } }
  const csrf = await page.locator('meta[name="csrf-token"]').getAttribute('content')
  const seeded = await page.request.put('/sigil/pages/' + key, {
    headers: { 'X-CSRF-TOKEN': csrf! },
    data: { baseRevision: revision, doc },
  })
  expect(seeded.status()).toBe(200)
  await page.reload()
  const toolbar = page.locator('.sigil-topbar')
  await toolbar.getByRole('button', { name: '手機', exact: true }).click()
  await selectLayer(page, '活動圖片', ['活動頁', '主視覺'])
  const canvasImage = canvasNode(page, 'activity-image')
  const openWidth = page.getByRole('toolbar', { name: '元件操作' }).getByRole('button', {
    name: '調整圖片寬度',
    exact: true,
  })
  const panel = page.getByRole('group', { name: '調整圖片寬度', exact: true })
  const inherit = panel.getByRole('button', { name: '沿用上層寬度', exact: true })
  const apply = panel.getByRole('button', { name: '套用', exact: true })
  await expectTrackWidth(canvasImage, 81)
  await openWidth.click()
  await inherit.click()
  await expectTrackWidth(canvasImage, 53)
  await expect(toolbar.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await panel.getByRole('button', { name: '取消', exact: true }).click()
  await expectTrackWidth(canvasImage, 81)
  await openWidth.click()
  await inherit.click()
  await apply.click()
  await savePage(page, key)
  photo.responsiveStyles.mobile = mobile
  expect(await storedPage(page, key)).toEqual({ revision: revision + 2, doc })

  await toolbar.getByRole('button', { name: '平板', exact: true }).click()
  await openWidth.click()
  await panel.getByRole('spinbutton', { name: '圖片寬度 (%)' }).fill('64')
  await apply.click()
  await savePage(page, key)
  photo.responsiveStyles.tablet = { width: '64%' }
  expect(await storedPage(page, key)).toEqual({ revision: revision + 3, doc })
  await page.reload()
  await toolbar.getByRole('button', { name: '手機', exact: true }).click()
  await expectTrackWidth(canvasImage, 64)
  await expect(canvasImage).toHaveCSS('object-position', '20% 80%')

  await toolbar.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('inherited-width.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const offlineImage = exported.getByRole('img', { name: photo.attributes!.alt!, exact: true })
    for (const [viewport, percent] of [
      [1000, 70],
      [768, 64],
      [375, 64],
    ] as const) {
      await exported.setViewportSize({ width: viewport, height: 812 })
      await expectTrackWidth(offlineImage, percent)
    }
    await expect(offlineImage).toHaveCSS('object-position', '20% 80%')
  } finally {
    await reader.close()
  }
})

test('場次列表的換行與行列間距可儲存，離線檔在 480 與 481 像素依斷點排列', async ({
  page,
  browser,
}, testInfo) => {
  const key = 'wrap-sessions-' + testInfo.project.name
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const csrf = await page.locator('meta[name="csrf-token"]').getAttribute('content')
  const seed = await page.request.put(`/sigil/pages/${key}`, {
    headers: { 'X-CSRF-TOKEN': csrf! },
    data: { baseRevision: 1, doc: workshopSessions() },
  })
  expect(seed.status()).toBe(200)
  await page.reload()
  await selectLayer(page, '場次列表', ['工作坊'])
  const toolbar = page.locator('.sigil-topbar')
  const panel = page.locator('.sigil-inspector')
  await panel.getByRole('tab', { name: '樣式', exact: true }).click()
  const mode = panel.getByRole('combobox', { name: '項目換行', exact: true })
  const toggle = panel.getByRole('button', { name: '分別調整間距', exact: true })
  const row = panel.getByRole('textbox', { name: '列間距', exact: true })
  const column = panel.getByRole('textbox', { name: '欄間距', exact: true })
  const sessions = page.frameLocator('iframe[title="編輯畫布"]').locator('#sessions')
  await mode.selectOption('wrap')
  await toggle.click()
  await row.fill('16px')
  await row.press('Enter')
  await expectSessionLayout(sessions, 'wrap', 16, 13)
  await toolbar.getByRole('button', { name: '畫布寬度', exact: true }).click()
  const canvasWidth = page.getByRole('dialog', { name: '畫布寬度' }).getByRole('spinbutton')
  await canvasWidth.fill('480')
  await canvasWidth.press('Enter')
  await expect
    .poll(() => sessions.evaluate((el) => el.ownerDocument.defaultView?.innerWidth))
    .toBe(480)
  await expect(toolbar.getByRole('button', { name: '手機', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(mode).toHaveValue('wrap')
  await mode.selectOption('wrap-reverse')
  await expectSessionLayout(sessions, 'wrap-reverse', 16, 13)
  await panel.getByRole('button', { name: '還原換行設定', exact: true }).click()
  await expect(mode).toHaveValue('wrap')
  await expectSessionLayout(sessions, 'wrap', 16, 13)
  await mode.selectOption('wrap-reverse')
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
  await column.fill('18px')
  await column.press('Enter')
  await row.fill('24px')
  await row.press('Enter')
  await expectSessionLayout(sessions, 'wrap-reverse', 24, 18)
  await panel.locator('[data-gap-reset="row"]').click()
  await expectSessionLayout(sessions, 'wrap-reverse', 16, 18)
  await toolbar.getByRole('button', { name: '復原', exact: true }).click()
  await expectSessionLayout(sessions, 'wrap-reverse', 24, 18)
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(3)
  const savedList = documentNode(saved.doc, 'times')
  expect(savedList.style).toMatchObject({
    'flex-flow': 'row-reverse nowrap',
    'grid-gap': '9px 13px',
  })
  expect(savedList.responsiveStyles?.mobile).toMatchObject({
    'flex-wrap': 'wrap-reverse',
    'row-gap': '24px',
    'column-gap': '18px',
  })
  await page.reload()
  await expectSessionLayout(sessions, 'wrap', 16, 13)
  await expect(toolbar.getByRole('button', { name: '畫布寬度', exact: true })).toBeVisible()
  await toolbar.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('workshop-sessions.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ serviceWorkers: 'block' })
  const requests: string[] = []
  try {
    await reader.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    await expect(exported.locator('script')).toHaveCount(0)
    const section = exported.locator('#sessions')
    const readings = []
    for (const viewport of [1024, 768, 481, 480, 375]) {
      await exported.setViewportSize({ width: viewport, height: 812 })
      const mobile = viewport <= 480
      const layout = await expectSessionLayout(
        section,
        mobile ? 'wrap-reverse' : 'wrap',
        mobile ? 24 : 16,
        mobile ? 18 : 13,
      )
      readings.push({ viewport, ...layout })
    }
    expect(requests).toEqual([])
    await testInfo.attach('offline-wrap-layout', {
      body: JSON.stringify({ revision: saved.revision, requests: requests.length, readings }),
      contentType: 'application/json',
    })
  } finally {
    await reader.close()
  }
  expect(errors).toEqual([])
})

test('單邊間距可經 Laravel 存檔重開，離線活動頁依裝置保留其他三邊', async ({
  page,
  browser,
}, testInfo) => {
  const key = `box-spacing-${testInfo.project.name}`
  await createActivity(page, key)
  const original = documentNode((await storedPage(page, key)).doc, 'activity-info')
  const info = canvasNode(page, original.id)
  const toolbar = page.locator('.sigil-topbar')
  const inspector = page.locator('.sigil-inspector')
  async function expandSpacing(label: string) {
    const toggle = inspector.getByRole('button', { name: label, exact: true })
    if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
  }
  const side = (name: string) => inspector.getByRole('textbox', { name, exact: true })

  await selectLayer(page, '活動資訊', ['活動頁'])
  await toolbar.getByRole('button', { name: '平板', exact: true }).click()
  await inspector.getByRole('tab', { name: '樣式', exact: true }).click()
  await expandSpacing('分別調整內距')
  const bottom = side('下方內距')
  await bottom.fill('var(--card-space)')
  await bottom.press('Control+s')
  await expect(bottom).toHaveAttribute('aria-invalid', 'true')
  await expect(inspector.getByText('這個間距值無法儲存在此網站')).toBeVisible()
  await expect(toolbar.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  expect((await storedPage(page, key)).revision).toBe(1)

  await bottom.fill('32px')
  const saveTablet = waitForPageResponse(page, key, 'PUT')
  await bottom.press('Control+s')
  expect((await saveTablet).status()).toBe(200)
  await expect(info).toHaveCSS('padding-bottom', '32px')
  await toolbar.getByRole('button', { name: '手機', exact: true }).click()
  await expandSpacing('分別調整內距')
  await side('左方內距').fill('8px')
  await side('左方內距').press('Enter')
  await expandSpacing('分別調整外距')
  await side('上方外距').fill('-0.5rem')
  await side('上方外距').press('Enter')
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(3)
  expect(documentNode(saved.doc, original.id)).toEqual({
    ...original,
    responsiveStyles: {
      tablet: { 'padding-bottom': '32px' },
      mobile: { 'padding-left': '8px', 'margin-top': '-0.5rem' },
    },
  })

  await page.reload()
  await toolbar.getByRole('button', { name: '手機', exact: true }).click()
  await expect(info).toHaveCSS('padding', '24px 24px 32px 8px')
  await expect(info).toHaveCSS('margin-top', '-8px')
  await toolbar.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html' }).click()
  const file = testInfo.outputPath('activity-spacing.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const section = exported.locator('#event-info')
    for (const [width, padding, marginTop] of [
      [769, '24px', '0px'],
      [768, '24px 24px 32px', '0px'],
      [481, '24px 24px 32px', '0px'],
      [480, '24px 24px 32px 8px', '-8px'],
    ] as const) {
      await exported.setViewportSize({ width, height: 812 })
      await expect(section).toHaveCSS('padding', padding)
      await expect(section).toHaveCSS('margin-top', marginTop)
    }
  } finally {
    await reader.close()
  }
})

test('自訂桌面欄寬與平板手機欄數可經 Laravel 儲存，離線 HTML 依斷點排列', async ({
  page,
  browser,
}, testInfo) => {
  const key = `grid-tracks-${testInfo.project.name}`
  await createActivity(page, key)
  const original = documentNode((await storedPage(page, key)).doc, 'activity-info')
  await selectLayer(page, '活動資訊', ['活動頁'])
  const toolbar = page.locator('.sigil-topbar')
  const inspector = page.locator('.sigil-inspector')
  await inspector.getByRole('tab', { name: '樣式', exact: true }).click()
  const grid = inspector.getByRole('group', { name: '格線欄數', exact: true })
  const custom = grid.getByRole('textbox', { name: '自訂欄寬', exact: true })
  const desktop = 'minmax(0, 2fr) minmax(0, 1fr)'
  await custom.fill('minmax(')
  await custom.press('Enter')
  await expect(custom).toHaveAttribute('aria-invalid', 'true')
  await custom.fill('var(--card-columns)')
  await custom.press('Control+s')
  await expect(grid.getByRole('alert')).toHaveText('此網站不支援這種欄寬設定。')
  expect((await storedPage(page, key)).revision).toBe(1)
  await expect(toolbar.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await custom.fill(desktop)
  const firstSave = waitForPageResponse(page, key, 'PUT')
  await custom.press('Control+s')
  expect((await firstSave).status()).toBe(200)
  const firstVersion = await storedPage(page, key)
  expect(firstVersion.revision).toBe(2)
  expect(documentNode(firstVersion.doc, 'activity-info').style?.['grid-template-columns']).toBe(
    desktop,
  )
  await toolbar.getByRole('button', { name: '平板', exact: true }).click()
  await grid.getByRole('button', { name: '2 欄', exact: true }).click()
  await toolbar.getByRole('button', { name: '手機', exact: true }).click()
  await grid.getByRole('button', { name: '1 欄', exact: true }).click()
  await savePage(page, key)
  const stored = await storedPage(page, key)
  expect(stored.revision).toBe(3)
  const info = documentNode(stored.doc, 'activity-info')
  expect(info).toEqual({
    ...original,
    style: { ...original.style, 'grid-template-columns': desktop },
    responsiveStyles: {
      tablet: { 'grid-template-columns': 'repeat(2, minmax(0, 1fr))' },
      mobile: { 'grid-template-columns': expect.stringMatching(/minmax\(0,\s*1fr\)/) },
    },
  })
  await page.reload()
  await selectLayer(page, '活動資訊', ['活動頁'])
  await inspector.getByRole('tab', { name: '樣式', exact: true }).click()
  await expect(custom).toHaveValue(desktop)
  await toolbar.getByRole('button', { name: '匯出', exact: true }).click()
  const downloaded = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('responsive-grid.html')
  await (await downloaded).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const section = exported.locator('#event-info')
    await expect(section.locator(':scope > *')).toHaveCount(4)
    const measurements: { viewport: number; columnWidths: number[] }[] = []
    for (const [width, expected] of [
      [769, [2, 1]],
      [768, [1, 1]],
      [481, [1, 1]],
      [480, [1]],
    ] as const) {
      await exported.setViewportSize({ width, height: 800 })
      const tracks = await section.evaluate((element) =>
        getComputedStyle(element).gridTemplateColumns.split(' ').map(parseFloat),
      )
      measurements.push({ viewport: width, columnWidths: tracks })
      expect(tracks).toHaveLength(expected.length)
      const unit = tracks.at(-1)!
      expect(unit).toBeGreaterThan(0)
      for (const [index, weight] of expected.entries()) {
        expect(Math.abs(tracks[index]! - weight * unit)).toBeLessThan(1)
      }
      const [firstRow, nextRow] = await Promise.all(
        [0, expected.length].map((index) => section.locator(':scope > *').nth(index).boundingBox()),
      )
      expect(Math.abs(firstRow!.x - nextRow!.x)).toBeLessThan(1)
      expect(nextRow!.y).toBeGreaterThan(firstRow!.y)
    }
    await testInfo.attach('offline-grid-columns', {
      contentType: 'application/json',
      body: JSON.stringify(measurements),
    })
  } finally {
    await reader.close()
  }
})

test('格線標題可跨整列，Laravel 儲存及離線 HTML 會保留各裝置的子項配置', async ({
  page,
  browser,
}, testInfo) => {
  const key = `grid-item-${testInfo.project.name}`
  await createActivity(page, key)
  const original = documentNode((await storedPage(page, key)).doc, 'activity-info')
  const [heading, ...entries] = original.children!
  const toolbar = page.locator('.sigil-topbar')
  const inspector = page.locator('.sigil-inspector')
  const columns = inspector.getByRole('group', { name: '格線欄數' })
  const placement = inspector.getByRole('group', { name: '格線項目配置' })
  const full = placement.getByRole('button', { name: '橫跨整列' })
  const auto = placement.getByRole('button', { name: '自動排列' })
  await selectLayer(page, '活動資訊', ['活動頁'])
  await inspector.getByRole('tab', { name: '樣式' }).click()
  await columns.getByRole('button', { name: '3 欄', exact: true }).click()
  await toolbar.getByRole('button', { name: '平板', exact: true }).click()
  await columns.getByRole('button', { name: '2 欄', exact: true }).click()
  await selectLayer(page, '資訊標題', ['活動頁', '活動資訊'])
  await toolbar.getByRole('button', { name: '桌面', exact: true }).click()
  await full.press('Enter')
  await toolbar.getByRole('button', { name: '平板', exact: true }).click()
  await expect(full).toHaveAttribute('aria-pressed', 'true')
  await auto.click()
  await toolbar.getByRole('button', { name: '手機', exact: true }).click()
  await expect(auto).toHaveAttribute('aria-pressed', 'true')
  await full.click()
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(2)
  expect(documentNode(saved.doc, 'activity-info')).toEqual({
    ...original,
    style: { ...original.style, 'grid-template-columns': 'repeat(3, minmax(0, 1fr))' },
    responsiveStyles: { tablet: { 'grid-template-columns': 'repeat(2, minmax(0, 1fr))' } },
    children: [
      {
        ...heading,
        style: { ...heading!.style, 'grid-column': '1 / -1' },
        responsiveStyles: {
          tablet: { 'grid-column': 'auto' },
          mobile: { 'grid-column': '1 / -1' },
        },
      },
      ...entries,
    ],
  })
  await page.reload()
  await selectLayer(page, '資訊標題', ['活動頁', '活動資訊'])
  await inspector.getByRole('tab', { name: '樣式' }).click()
  await expect(full).toHaveAttribute('aria-pressed', 'true')
  await toolbar.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html' }).click()
  const file = testInfo.outputPath('activity-grid-item.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const children = exported.locator('#event-info > *')
    await expect(exported.locator('#event-info').getByRole('heading', { level: 2 })).toHaveText(
      heading!.content!,
    )
    await expect(children).toHaveText(original.children!.map((child) => child.content!))
    const measurements = []
    for (const width of [1024, 768, 375]) {
      await exported.setViewportSize({ width, height: 812 })
      const boxes = await children.evaluateAll((elements) =>
        elements.map((element) => {
          const { x, y, width } = element.getBoundingClientRect()
          return { x, y, width }
        }),
      )
      const [title, time, location, audience] = boxes
      const spansRow = width !== 768
      expect(title!.width > time!.width * 1.8).toBe(spansRow)
      expect(title!.y < time!.y).toBe(spansRow)
      expect(time!.y === location!.y).toBe(spansRow)
      expect(location!.y === audience!.y).toBe(width !== 375)
      measurements.push({ viewport: width, boxes })
    }
    await testInfo.attach('offline-grid-item', {
      contentType: 'application/json',
      body: JSON.stringify(measurements),
    })
  } finally {
    await reader.close()
  }
})

test('文字排版預設可經 Laravel 存檔重開，離線標題依裝置調整字級、行高與字距', async ({
  page,
  browser,
}, testInfo) => {
  const key = `typography-${testInfo.project.name}`
  await createActivity(page, key)
  const original = documentNode((await storedPage(page, key)).doc, 'activity-title')
  const toolbar = page.locator('.sigil-topbar')
  const inspector = page.locator('.sigil-inspector')
  const preset = inspector.getByRole('combobox', { name: '文字排版預設', exact: true })
  const tracking = inspector.getByRole('textbox', { name: '字距', exact: true })
  const title = canvasNode(page, original.id)
  await selectLayer(page, '活動標題', ['活動頁', '主視覺', '活動簡介'])
  await inspector.getByRole('tab', { name: '樣式', exact: true }).click()
  await inspector.getByRole('button', { name: '文字', exact: true }).click()
  await tracking.fill('var(--title-tracking)')
  await tracking.press('Enter')
  await expect(tracking).toHaveAttribute('aria-invalid', 'true')
  await expect(toolbar.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await tracking.press('Escape')
  await expect(tracking).toHaveValue('-0.04em')

  await preset.selectOption('display')
  await expect(title).toHaveCSS('font-weight', '700')
  await savePage(page, key)
  const desktop = {
    ...original.style,
    'font-size': 'clamp(2rem, 5vw, 4rem)',
    'line-height': '1.1',
    'font-weight': '700',
    'letter-spacing': '-0.035em',
  }
  const first = await storedPage(page, key)
  expect(first.revision).toBe(2)
  expect(documentNode(first.doc, original.id)).toEqual({ ...original, style: desktop })
  await toolbar.getByRole('button', { name: '手機', exact: true }).click()
  await preset.selectOption('body')
  await tracking.fill('0.05em')
  await tracking.press('Enter')
  await expect(title).toHaveCSS('font-size', '16px')
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(3)
  expect(documentNode(saved.doc, original.id)).toEqual({
    ...original,
    style: desktop,
    responsiveStyles: {
      mobile: {
        'font-size': '1rem',
        'line-height': '1.6',
        'font-weight': '400',
        'letter-spacing': '0.05em',
      },
    },
  })

  await page.reload()
  await expect(title).toHaveCSS('font-weight', '700')
  await toolbar.getByRole('button', { name: '手機', exact: true }).click()
  await expect(title).toHaveCSS('font-weight', '400')
  await expect(title).toHaveText(original.content!)
  await toolbar.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html' }).click()
  const file = testInfo.outputPath('typography.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const heading = exported.getByRole('heading', {
      level: 1,
      name: original.content!,
      exact: true,
    })
    const measurements = []
    for (const width of [1280, 768, 481, 480, 375]) {
      await exported.setViewportSize({ width, height: 812 })
      const mobile = width <= 480
      const expectedSize = mobile ? 16 : Math.max(32, Math.min(width * 0.05, 64))
      await expect(heading).toHaveCSS('font-weight', mobile ? '400' : '700')
      const metrics = await heading.evaluate((element) => {
        const style = getComputedStyle(element)
        return {
          fontSize: parseFloat(style.fontSize),
          lineHeight: parseFloat(style.lineHeight),
          letterSpacing: parseFloat(style.letterSpacing),
          weight: style.fontWeight,
        }
      })
      expect(metrics.fontSize).toBeCloseTo(expectedSize, 1)
      expect(metrics.lineHeight).toBeCloseTo(expectedSize * (mobile ? 1.6 : 1.1), 1)
      expect(metrics.letterSpacing).toBeCloseTo(expectedSize * (mobile ? 0.05 : -0.035), 1)
      measurements.push({ width, ...metrics })
    }
    await testInfo.attach('offline-typography', {
      body: JSON.stringify(measurements),
      contentType: 'application/json',
    })
  } finally {
    await reader.close()
  }
})

test('將活動時間改為第三級標題，Laravel 重開後保留層級與離線頁面結構', async ({
  page,
  browser,
}, testInfo) => {
  const key = `heading-format-${testInfo.project.name}`
  await createActivity(page, key)
  const original = documentNode((await storedPage(page, key)).doc, 'activity-info')
  const time = original.children!.find((node) => node.name === '活動時間')!
  const headingName = time.content!
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const thirdLevel = frame.getByRole('heading', { name: headingName, level: 3, exact: true })
  await selectLayer(page, '活動時間', ['活動頁', '活動資訊'])
  const format = page.getByRole('combobox', { name: '文字格式', exact: true })
  await expect(format).toHaveValue('span')
  await expect(thirdLevel).toHaveCount(0)
  await format.focus()
  await format.selectOption('h3')
  await expect(format).toBeFocused()
  await expect(thirdLevel).toHaveAttribute('data-sigil-id', time.id)
  await expect(thirdLevel).toHaveAttribute('data-sigil-selected', '1')
  await expect(frame.getByRole('heading', { name: '活動資訊', level: 2 })).toBeVisible()

  await savePage(page, key)
  const stored = await storedPage(page, key)
  expect(stored.revision).toBe(2)
  expect(documentNode(stored.doc, original.id)).toEqual({
    ...original,
    children: original.children!.map((node) =>
      node.id === time.id ? { ...node, tagName: 'h3' } : node,
    ),
  })
  await page.reload()
  await expect(thirdLevel).toBeVisible()
  await page.getByRole('button', { name: '標題大綱', exact: true }).click()
  const search = page.getByRole('searchbox', { name: '搜尋標題', exact: true })
  await search.fill(headingName)
  await page.getByRole('button', { name: `H3 ${headingName}`, exact: true }).click()
  await expect(thirdLevel).toHaveAttribute('data-sigil-selected', '1')
  await expect(format).toHaveValue('h3')
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  const toolbar = page.locator('.sigil-topbar')
  await toolbar.getByRole('button', { name: '匯出', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('activity-headings.html')
  await (await download).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    await exported.getByRole('link', { name: '查看活動資訊' }).click()
    const info = exported.locator('#event-info:target')
    await expect(info.getByRole('heading', { level: 2, name: '活動資訊' })).toBeVisible()
    await expect(
      info.getByRole('heading', { level: 3, name: headingName, exact: true }),
    ).toBeVisible()
    await expect(info.locator(':scope > *')).toHaveText(
      original.children!.map((node) => node.content!),
    )
  } finally {
    await reader.close()
  }
})

test('頁面色票與手機半透明背景可經 Laravel 保存並離線顯示', async ({ page, browser }, testInfo) => {
  const key = `page-colors-${testInfo.project.name}`
  await createActivity(page, key)
  const original = documentNode((await storedPage(page, key)).doc, 'activity-info')
  const info = canvasNode(page, 'activity-info')
  const toolbar = page.locator('.sigil-topbar')
  const settings = page.locator('.sigil-inspector')
  await selectLayer(page, '活動資訊', ['活動頁'])
  await settings.getByRole('tab', { name: '樣式', exact: true }).click()
  await settings.getByRole('button', { name: '文字', exact: true }).click()
  const textColor = settings.locator('[data-color-property="color"]')
  const value = textColor.getByRole('textbox', { name: '文字顏色', exact: true })
  await value.fill('var(--brand)')
  await value.press('Enter')
  await expect(value).toHaveAttribute('aria-invalid', 'true')
  await expect(textColor.getByText('此編輯器無法儲存這個色值')).toBeVisible()
  await expect(toolbar.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await value.press('Escape')
  await textColor.getByRole('button', { name: '頁面色票' }).click()
  await textColor.getByRole('button', { name: '#243e83', exact: true }).click()
  await expect(info).toHaveCSS('color', 'rgb(36, 62, 131)')
  await toolbar.getByRole('button', { name: '手機', exact: true }).click()
  await settings.getByRole('button', { name: '外觀', exact: true }).click()
  const background = settings.getByRole('textbox', { name: '背景顏色', exact: true })
  await expect(background).toHaveValue('#eef2f8')
  const tint = 'rgba(52, 128, 92, 0.5)'
  await background.fill(tint)
  await background.press('Enter')
  await expect(info).toHaveCSS('background-color', tint)
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(2)
  expect(documentNode(saved.doc, 'activity-info')).toEqual({
    ...original,
    style: { ...original.style, color: '#243e83' },
    responsiveStyles: { mobile: { 'background-color': tint } },
  })
  await page.reload()
  await expect(info).toHaveCSS('color', 'rgb(36, 62, 131)')
  await toolbar.getByRole('button', { name: '手機', exact: true }).click()
  await expect(info).toHaveCSS('background-color', tint)
  await toolbar.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html' }).click()
  const file = testInfo.outputPath('page-colors.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const section = exported.locator('#event-info')
    for (const [width, color] of [
      [481, 'rgb(238, 242, 248)'],
      [480, tint],
    ] as const) {
      await exported.setViewportSize({ width, height: 812 })
      await expect(section).toHaveCSS('background-color', color)
      await expect(section).toHaveCSS('color', 'rgb(36, 62, 131)')
    }
  } finally {
    await reader.close()
  }
})

test('跨裝置套用樣式可經 Laravel 保存，下載頁依寬度顯示結果', async ({
  page,
  browser,
}, testInfo) => {
  const key = `styles-${testInfo.project.name}`
  await createActivity(page, key)
  const initial = documentNode((await storedPage(page, key)).doc, 'activity-info')
  const tools = page.locator('.sigil-topbar')
  const styles = page.locator('.sigil-inspector')
  await selectLayer(page, '主視覺', ['活動頁'])
  await tools.getByRole('button', { name: '手機', exact: true }).click()
  await styles.getByRole('tab', { name: '樣式', exact: true }).click()
  await styles.getByRole('button', { name: '複製樣式' }).click()
  await tools.getByRole('button', { name: '平板', exact: true }).click()
  await selectLayer(page, '活動資訊', ['活動頁'])
  await styles.getByRole('button', { name: '套用樣式' }).click()
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(2)
  expect(documentNode(saved.doc, 'activity-info')).toEqual({
    ...initial,
    responsiveStyles: {
      tablet: {
        'grid-template-columns': 'minmax(0, 1fr)',
        background: '#f8f4eb',
        overflow: 'hidden',
      },
    },
  })

  await page.reload()
  await tools.getByRole('button', { name: '匯出', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('styled-activity.html')
  await (await download).saveAs(file)
  const reader = await browser.newContext({ viewport: { width: 1024, height: 800 } })
  try {
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const info = exported.locator('#event-info')
    await expect(info).toHaveCSS('background-color', 'rgb(238, 242, 248)')
    await exported.setViewportSize({ width: 720, height: 800 })
    await expect(info).toHaveCSS('background-color', 'rgb(248, 244, 235)')
    await expect(info).toHaveCSS('padding', '24px')
  } finally {
    await reader.close()
  }
})

test('只把按鈕外觀套到手機資訊卡，Laravel 重開與離線 HTML 保留卡片版面', async ({
  page,
  browser,
}, testInfo) => {
  const key = `style-scope-${testInfo.project.name}`
  await createActivity(page, key)
  const initial = (await storedPage(page, key)).doc
  const tools = page.locator('.sigil-topbar')
  const panel = page.locator('.sigil-inspector')
  await selectLayer(page, '主要行動', ['活動頁', '主視覺', '活動簡介'])
  await panel.getByRole('tab', { name: '樣式', exact: true }).click()
  await panel.getByRole('button', { name: '複製樣式', exact: true }).click()
  await panel.getByRole('button', { name: '套用範圍', exact: true }).click()
  for (const name of ['內外距', '版面配置', '文字排版']) {
    await panel.getByRole('checkbox', { name, exact: true }).uncheck()
  }
  await selectLayer(page, '活動資訊', ['活動頁'])
  await tools.getByRole('button', { name: '手機', exact: true }).click()
  await panel.getByRole('button', { name: '套用樣式', exact: true }).click()
  const card = canvasNode(page, 'activity-info')
  await expect(card).toHaveCSS('background-color', 'rgb(36, 62, 131)')
  await expect(card).toHaveCSS('display', 'grid')
  await savePage(page, key)
  const saved = await storedPage(page, key)
  const expected = structuredClone(initial)
  documentNode(expected, 'activity-info').responsiveStyles = {
    mobile: { 'border-radius': '0.375rem', background: '#243e83', color: '#ffffff' },
  }
  expect(saved).toEqual({ revision: 2, doc: expected })
  await page.reload()
  await expect(card).toHaveCSS('background-color', 'rgb(238, 242, 248)')
  await tools.getByRole('button', { name: '手機', exact: true }).click()
  await expect(card).toHaveCSS('color', 'rgb(255, 255, 255)')
  await tools.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('style-scope.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, offline: true })
  try {
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const section = exported.locator('#event-info')
    for (const [width, background, radius] of [
      [480, 'rgb(36, 62, 131)', '6px'],
      [481, 'rgb(238, 242, 248)', '12px'],
    ] as const) {
      await exported.setViewportSize({ width, height: 812 })
      await expect(section).toHaveCSS('background-color', background)
      await expect(section).toHaveCSS('border-radius', radius)
      await expect(section).toHaveCSS('display', 'grid')
      await expect(section).toHaveCSS('padding-top', '24px')
      await expect(section).toHaveCSS('gap', '6px')
    }
    await exported.getByRole('link', { name: '查看活動資訊' }).click()
    expect(new URL(exported.url()).hash).toBe('#event-info')
  } finally {
    await reader.close()
  }
})

test('樣式預設可跨活動頁重用，同一個瀏覽器的其他帳號能獨立保存同名預設', async ({
  page,
  browser,
}, info) => {
  const key = 'preset-source'
  const targetKey = 'preset-destination'
  const label = '報名卡配色'
  const errors = recordRuntimeErrors(page)
  const panel = page.locator('.sigil-inspector')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const presets = panel.getByRole('combobox', { name: '已儲存的預設', exact: true })
  async function openStyles(name: string, ancestors: string[]) {
    await selectLayer(page, name, ancestors)
    await panel.getByRole('tab', { name: '樣式', exact: true }).click()
  }
  async function savePreset() {
    await button('儲存為預設').click()
    await panel.getByRole('textbox', { name: '預設名稱', exact: true }).fill(label)
    await button('儲存預設').click()
    await expect(presets.getByRole('option', { name: label, exact: true })).toHaveCount(1)
    await expect(button('復原')).toBeDisabled()
    await expect(button('存檔')).toBeDisabled()
  }

  await createActivity(page, key)
  const source = await storedPage(page, key)
  await openStyles('主要行動', ['活動頁', '主視覺', '活動簡介'])
  await button('複製樣式').click()
  await button('套用範圍').click()
  for (const name of ['內外距', '版面配置', '文字排版'])
    await panel.getByRole('checkbox', { name, exact: true }).uncheck()
  await button('樣式預設').click()
  await savePreset()
  expect(await storedPage(page, key)).toEqual(source)
  await logout(page)

  await createActivity(page, key, 'other@sigil.test', 'fresh')
  await openStyles('活動資訊', ['活動頁'])
  await button('複製樣式').click()
  await button('樣式預設').click()
  await expect(panel.getByText('還沒有已儲存的預設。', { exact: true })).toBeVisible()
  await savePreset()
  await logout(page)

  await createActivity(page, targetKey, 'editor@sigil.test', 'fresh')
  const original = await storedPage(page, targetKey)
  await openStyles('活動資訊', ['活動頁'])
  await button('手機').click()
  await button('樣式預設').click()
  await presets.selectOption({ label })
  await button('載入預設').click()
  const card = canvasNode(page, 'activity-info')
  const initialColor = 'rgb(238, 242, 248)'
  const savedColor = 'rgb(36, 62, 131)'
  await expect(card).toHaveCSS('background-color', initialColor)
  await expect(button('復原')).toBeDisabled()
  await expect(button('存檔')).toBeDisabled()
  await button('套用樣式').click()
  await expect(card).toHaveCSS('background-color', savedColor)
  await button('復原').click()
  await expect(card).toHaveCSS('background-color', initialColor)
  await expect(button('存檔')).toBeDisabled()
  await button('重做').click()
  expect(await storedPage(page, targetKey)).toEqual(original)
  await savePage(page, targetKey)
  const expected = structuredClone(original.doc)
  const section = documentNode(expected, 'activity-info')
  section.responsiveStyles = {
    ...section.responsiveStyles,
    mobile: {
      ...section.responsiveStyles?.mobile,
      'border-radius': '0.375rem',
      background: '#243e83',
      color: '#ffffff',
    },
  }
  const saved = await storedPage(page, targetKey)
  expect(saved).toEqual({ doc: expected, revision: original.revision + 1 })
  const unchangedSource = await storedPage(page, key)
  expect(unchangedSource).toEqual(source)
  await page.reload()
  await button('手機').click()
  await expect(card).toHaveCSS('background-color', savedColor)
  await button('匯出').click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('activity-with-saved-style.html')
  await (await downloading).saveAs(file)
  const offline = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await offline.route(/^https?:/, (route) => route.abort())
    const exported = await offline.newPage()
    await exported.goto(pathToFileURL(file).href)
    for (const [width, color] of [
      [480, savedColor],
      [481, initialColor],
    ] as const) {
      await exported.setViewportSize({ width, height: 812 })
      await expect(exported.locator('#event-info')).toHaveCSS('background-color', color)
      await expect(exported.locator('#event-info')).toHaveCSS('display', 'grid')
    }
  } finally {
    await offline.close()
  }
  await info.attach('style-preset-roundtrip', {
    contentType: 'application/json',
    body: JSON.stringify({
      preset: label,
      sourceRevision: unchangedSource.revision,
      destinationRevision: saved.revision,
      offlineWidths: [480, 481],
    }),
  })
  expect(errors).toEqual([])
})

// Playwright's DOM snapshotter injects scripts into every frame, including read-only previews.
const compareDraft = test.extend({ trace: { mode: 'retain-on-failure', snapshots: false } })

compareDraft(
  '全頁換色先預覽手機背景與連結文字，儲存重開及離線匯出保留其他裝置',
  async ({ page, browser }, info) => {
    const key = 'recolor-activity'
    const errors = recordRuntimeErrors(page, key)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await createActivity(page, key)
    const original = await storedPage(page, key)
    const expected = structuredClone(original.doc)
    const root = expected.root
    const cta = documentNode(expected, 'activity-hero').children![0]!.children!.find(
      (node) => node.name === '主要行動',
    )!
    const color = '#def2f7'
    root.responsiveStyles!.mobile!.background = color
    cta.responsiveStyles = { mobile: { color } }

    await button('手機').click()
    await button('搜尋指令').click()
    const query = page.getByRole('combobox', { name: '搜尋指令' })
    await query.fill('全頁換色')
    await query.press('Enter')
    const dialog = page.getByRole('dialog', { name: '全頁換色' })
    await dialog.getByRole('combobox', { name: '來源顏色' }).selectOption({ label: '#ffffff · 2' })
    const replacement = dialog.getByRole('textbox', { name: '新顏色', exact: true })
    await replacement.fill('#243e83')
    const uses = dialog.getByRole('group', { name: '使用位置' })
    await expect(uses.getByRole('checkbox', { name: /活動頁.*background/ })).toBeChecked()
    await expect(uses.getByRole('checkbox', { name: /主要行動.*color/ })).toBeChecked()
    await expect(
      page.getByRole('button', { name: '存檔', exact: true, includeHidden: true }),
    ).toBeDisabled()
    await expect(
      page.getByRole('button', { name: '復原', exact: true, includeHidden: true }),
    ).toBeDisabled()
    const white = 'rgb(255, 255, 255)'
    const tint = 'rgb(222, 242, 247)'
    async function expectCanvasColor(rgb: string) {
      await expect(canvasNode(page, root.id)).toHaveCSS('background-color', rgb)
      await expect(canvasNode(page, cta.id)).toHaveCSS('color', rgb)
    }
    await expectCanvasColor(white)
    const openPreview = dialog.getByRole('button', { name: '預覽配色', exact: true })
    await openPreview.click()
    const check = dialog.getByRole('button', { name: '檢查文字對比' })
    const report = dialog.getByRole('region', { name: '文字對比' })
    const ctaReading = report.locator('[data-contrast-row]').filter({ hasText: '查看活動資訊' })
    const searchContrast = report.getByRole('searchbox', { name: '搜尋文字或元件路徑' })
    const ctaQuery = '主要行動 查看活動資訊'
    await check.click()
    await searchContrast.fill(ctaQuery)
    await expect(ctaReading).toHaveAttribute('data-contrast-status', 'fail')
    await expect(ctaReading.locator('[data-contrast-side="after"] dd')).toHaveText('1:1')
    await searchContrast.press('Enter')
    await expect(report).toBeHidden()
    await check.click()
    await expect(searchContrast).toHaveValue(ctaQuery)
    await expect(searchContrast).toBeFocused()
    await report.getByRole('button', { name: '調整新顏色' }).click()
    await expect(replacement).toBeFocused()
    expect(
      await replacement.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd]),
    ).toEqual([0, 7])
    await expect(uses.getByRole('checkbox', { name: /主要行動.*color/ })).toBeChecked()
    await expectCanvasColor(white)
    expect(await storedPage(page, key)).toEqual(original)
    await replacement.fill(color)
    await openPreview.click()
    await check.click()
    await expect(searchContrast).toHaveValue('')
    await searchContrast.fill(ctaQuery)
    await expect(ctaReading).toHaveAttribute('data-contrast-status', 'pass')
    const correctedRatio = await ctaReading.locator('[data-contrast-side="after"] dd').innerText()
    expect(parseFloat(correctedRatio)).toBeGreaterThan(4.5)
    await searchContrast.press('Escape')
    await expect(searchContrast).toHaveValue('')
    await page.keyboard.press('Escape')
    await expect(check).toBeFocused()
    const preview = dialog.locator('iframe[title="配色預覽"]')
    const liveWidth = await page
      .locator('iframe[title="編輯畫布"]')
      .evaluate((frame: HTMLIFrameElement) => frame.contentWindow!.innerWidth)
    const readPreview = () =>
      preview.evaluate(
        (frame: HTMLIFrameElement, ids) => {
          const doc = frame.contentDocument!
          const win = frame.contentWindow!
          const root = doc.querySelector('[data-sigil-id="' + ids.root + '"]')!
          const cta = doc.querySelector('[data-sigil-id="' + ids.cta + '"]')!
          return {
            width: win.innerWidth,
            background: win.getComputedStyle(root).backgroundColor,
            text: win.getComputedStyle(cta).color,
            linkBackground: win.getComputedStyle(cta).backgroundColor,
            marked: doc
              .querySelector('[data-sigil-style-preview-target]')
              ?.getAttribute('data-sigil-id'),
          }
        },
        { root: root.id, cta: cta.id },
      )
    const colors = (rgb: string, marked: string) => ({
      width: liveWidth,
      background: rgb,
      text: rgb,
      linkBackground: 'rgb(36, 62, 131)',
      marked,
    })
    await expect.poll(readPreview).toEqual(colors(tint, root.id))
    await dialog.getByRole('button', { name: '下一個元件' }).click()
    await expect.poll(readPreview).toEqual(colors(tint, cta.id))
    await dialog.getByRole('button', { name: '套用前' }).click()
    await expect.poll(readPreview).toEqual(colors(white, cta.id))
    await expectCanvasColor(white)
    await page.keyboard.press('Escape')
    await expect(openPreview).toBeFocused()
    await expect(preview).toHaveCount(0)
    await expect(dialog.getByRole('textbox', { name: '新顏色', exact: true })).toHaveValue(color)
    expect(await storedPage(page, key)).toEqual(original)
    await openPreview.click()
    await dialog.getByRole('button', { name: '套用至 2 處' }).click()
    await expectCanvasColor(tint)
    await button('復原').click()
    await expectCanvasColor(white)
    await expect(button('存檔')).toBeDisabled()
    await button('重做').click()
    await expectCanvasColor(tint)
    expect(await storedPage(page, key)).toEqual(original)
    await savePage(page, key)
    const persisted = await storedPage(page, key)
    expect(persisted).toEqual({ revision: original.revision + 1, doc: expected })
    await page.reload()
    await expectCanvasColor(white)
    await button('手機').click()
    await expectCanvasColor(tint)

    await button('匯出').click()
    const downloading = page.waitForEvent('download')
    await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
    const file = info.outputPath('recolored-activity.html')
    await (await downloading).saveAs(file)
    const offline = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
    try {
      await offline.route(/^https?:/, (route) => route.abort())
      const exported = await offline.newPage()
      await exported.goto(pathToFileURL(file).href)
      const link = exported.getByRole('link', { name: '查看活動資訊' })
      const section = exported.locator('#event-info').locator('..')
      for (const [width, rgb] of [
        [480, tint],
        [481, white],
      ] as const) {
        await exported.setViewportSize({ width, height: 812 })
        await expect(section).toHaveCSS('background-color', rgb)
        await expect(link).toHaveCSS('color', rgb)
        await expect(link).toHaveCSS('background-color', 'rgb(36, 62, 131)')
      }
      await link.click()
      expect(new URL(exported.url()).hash).toBe('#event-info')
    } finally {
      await offline.close()
    }
    expect(errors).toEqual([])
    await info.attach('page-color-replace-roundtrip', {
      contentType: 'application/json',
      body: JSON.stringify({
        originalRevision: original.revision,
        savedRevision: persisted.revision,
        changed: ['活動頁 background', '主要行動 color'],
        previewWidth: liveWidth,
        previewRetainedRevision: original.revision,
        linkContrast: { firstProposal: '1:1', corrected: correctedRatio },
        contrastQuery: ctaQuery,
        offlineWidths: [480, 481],
      }),
    })
  },
)

test('全頁換色在完整陰影超出儲存長度時指出問題，取消該位置後可存檔', async ({ page }) => {
  const key = 'recolor-shadow-limit'
  await createActivity(page, key)
  const original = await storedPage(page, key)
  const shadow = Array<string>(125).fill('0 0 1px #fff').join(', ')
  const replacement = 'rgb(18, 53, 69)'
  expect(shadow.length).toBeLessThan(2048)
  expect(shadow.replaceAll('#fff', replacement).length).toBeGreaterThan(2048)
  documentNode(original.doc, 'activity-title').style!['box-shadow'] = shadow
  const seeded = await page.request.put('/sigil/pages/' + key, {
    headers: {
      'X-CSRF-TOKEN': (await page.locator('meta[name="csrf-token"]').getAttribute('content'))!,
    },
    data: { baseRevision: original.revision, doc: original.doc },
  })
  expect(seeded.status()).toBe(200)
  const seededRevision: number = (await seeded.json()).revision
  await page.reload()
  await page.getByRole('button', { name: '搜尋指令' }).click()
  const query = page.getByRole('combobox', { name: '搜尋指令' })
  await query.fill('全頁換色')
  await query.press('Enter')
  const dialog = page.getByRole('dialog', { name: '全頁換色' })
  await dialog.getByRole('combobox', { name: '來源顏色' }).selectOption({ label: '#ffffff · 3' })
  await dialog.getByRole('textbox', { name: '新顏色', exact: true }).fill(replacement)
  await expect(dialog.getByRole('button', { name: '套用至 3 處' })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: '預覽配色' })).toBeDisabled()
  await expect(
    dialog.getByRole('status').filter({ hasText: /CSS.*活動標題.*box-shadow/ }),
  ).toBeVisible()
  await dialog.getByRole('button', { name: '查看受影響位置' }).click()
  const problem = dialog.getByRole('checkbox', { name: /活動標題.*box-shadow/ })
  await expect(problem).toBeFocused()
  await problem.uncheck()
  await dialog.getByRole('button', { name: '套用至 2 處' }).click()
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(seededRevision + 1)
  expect(saved.doc.root.style?.background).toBe(replacement)
  expect(documentNode(saved.doc, 'activity-title').style?.['box-shadow']).toBe(shadow)
})

test('直接在畫布把主辦單位的手機樣式刷到活動時間和地點，儲存後可離線閱讀', async ({
  page,
  browser,
}, info) => {
  const key = 'paint-event-details'
  const errors = recordRuntimeErrors(page, key)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await createActivity(page, key)
  const original = await storedPage(page, key)
  const expected = structuredClone(original.doc)
  const names = ['活動時間', '活動地點']
  const targets = names.map((name) =>
    documentNode(expected, 'activity-info').children!.find((child) => child.name === name)!,
  )
  const labels = targets.map((node) => node.content!)
  const sourceStyle = {
    margin: '0',
    color: '#3c5086',
    'font-weight': '700',
    'font-size': '0.875rem',
  }
  for (const target of targets) target.responsiveStyles = { mobile: sourceStyle }

  await selectLayer(page, '主辦單位', ['活動頁', '主視覺', '活動簡介'])
  await button('手機').click()
  const direct = button('以此元件刷樣式')
  await direct.press('Enter')
  const brush = page.getByRole('region', { name: '畫布樣式刷' })
  await expect(brush).toBeVisible()
  for (const target of targets) {
    const row = canvasNode(page, target.id)
    await row.scrollIntoViewIfNeeded()
    const bounds = (await row.boundingBox())!
    await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
    await expect(row).toHaveAttribute('data-sigil-brush-selected', '')
    await expect(row).toHaveCSS('font-weight', '400')
  }
  await expect(button('存檔')).toBeDisabled()
  await expect(button('復原')).toBeDisabled()
  await brush.getByRole('button', { name: '套用至 2 個元件', exact: true }).click()
  await expect(direct).toBeFocused()
  for (const target of targets)
    await expect(canvasNode(page, target.id)).toHaveCSS('font-weight', '700')
  await button('復原').click()
  for (const target of targets)
    await expect(canvasNode(page, target.id)).toHaveCSS('font-weight', '400')
  await expect(button('存檔')).toBeDisabled()
  await button('重做').click()
  expect(await storedPage(page, key)).toEqual(original)
  await savePage(page, key)
  const persisted = await storedPage(page, key)
  expect(persisted).toEqual({ doc: expected, revision: original.revision + 1 })
  await page.reload()
  await button('手機').click()
  for (const target of targets)
    await expect(canvasNode(page, target.id)).toHaveCSS('color', 'rgb(60, 80, 134)')
  await button('匯出').click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('painted-event-details.html')
  await (await downloading).saveAs(file)
  const offline = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await offline.route(/^https?:/, (route) => route.abort())
    const exported = await offline.newPage()
    await exported.goto(pathToFileURL(file).href)
    for (const [width, weight, color] of [
      [480, '700', 'rgb(60, 80, 134)'],
      [481, '400', 'rgb(24, 41, 78)'],
    ] as const) {
      await exported.setViewportSize({ width, height: 812 })
      for (const label of labels) {
        const row = exported.locator('#event-info').getByText(label, { exact: true })
        await expect(row).toHaveCSS('font-weight', weight)
        await expect(row).toHaveCSS('color', color)
      }
    }
    await exported.getByRole('link', { name: '查看活動資訊' }).click()
    expect(new URL(exported.url()).hash).toBe('#event-info')
  } finally {
    await offline.close()
  }
  expect(errors).toEqual([])
  await info.attach('style-brush-roundtrip', {
    contentType: 'application/json',
    body: JSON.stringify({
      originalRevision: original.revision,
      savedRevision: persisted.revision,
      targets: names,
      offlineWidths: [480, 481],
    }),
  })
})

compareDraft(
  '批次套用手機外觀前可預覽或取消，確認後一次復原、儲存並匯出兩個元件',
  async ({ page, browser }, info) => {
    const key = 'batch-appearance'
    const errors = recordRuntimeErrors(page, key)
    await createActivity(page, key)
    const initial = await storedPage(page, key)
    await selectLayer(page, '主要行動', ['活動頁', '主視覺', '活動簡介'])
    const panel = page.locator('.sigil-inspector')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await panel.getByRole('tab', { name: '樣式' }).click()
    await button('複製樣式').click()
    await button('套用範圍').click()
    for (const name of ['內外距', '版面配置', '文字排版'])
      await panel.getByRole('checkbox', { name, exact: true }).uncheck()
    await button('手機').click()
    const picker = page.getByRole('dialog', { name: '批次套用樣式' })
    const search = picker.getByRole('searchbox', { name: '搜尋元件' })
    const card = canvasNode(page, 'activity-info')
    const photo = canvasNode(page, 'activity-image')
    const transferred = 'rgb(36, 62, 131)'
    async function previewBoth() {
      await button('套用至多個元件').click()
      for (const name of ['活動資訊', '活動圖片']) {
        await search.fill(name)
        await picker.getByRole('checkbox', { name, exact: true }).check()
      }
      await picker.getByRole('button', { name: '預覽變更', exact: true }).click()
    }
    await previewBoth()
    const preview = picker.locator('iframe')
    const readPreview = () =>
      preview.evaluate((frame: HTMLIFrameElement) => {
        const view = frame.contentWindow
        const card = frame.contentDocument?.querySelector('[data-sigil-id="activity-info"]')
        const image = frame.contentDocument?.querySelector<HTMLImageElement>(
          '[data-sigil-id="activity-image"]',
        )
        if (!view || !card || !image?.naturalWidth) return null
        return {
          width: view.innerWidth,
          display: view.getComputedStyle(card).display,
          framing: view.getComputedStyle(image).objectFit,
          cardColor: view.getComputedStyle(card).backgroundColor,
          photoColor: view.getComputedStyle(image).backgroundColor,
        }
      })
    const canvasWidth = await card.evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
    const layout = { width: canvasWidth, display: 'grid', framing: 'cover' }
    await expect
      .poll(readPreview)
      .toEqual({ ...layout, cardColor: transferred, photoColor: transferred })
    await expect(card).toHaveCSS('background-color', 'rgb(238, 242, 248)')
    await expect(photo).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await button('套用前').click()
    await expect.poll(readPreview).toEqual({
      ...layout,
      cardColor: 'rgb(238, 242, 248)',
      photoColor: 'rgba(0, 0, 0, 0)',
    })
    await page.keyboard.press('Escape')
    await expect(search).toHaveValue('活動圖片')
    await expect(picker.getByRole('button', { name: '套用至 2 個元件', exact: true })).toBeEnabled()
    await page.keyboard.press('Escape')
    await expect(picker).toHaveCount(0)
    await expect(button('存檔')).toBeDisabled()
    await expect(button('復原')).toBeDisabled()
    expect(await storedPage(page, key)).toEqual(initial)

    await previewBoth()
    await picker.getByRole('button', { name: '套用至 2 個元件', exact: true }).click()
    await expect(picker).toHaveCount(0)
    for (const target of [card, photo])
      await expect(target).toHaveCSS('background-color', transferred)
    await button('復原').click()
    await expect(card).toHaveCSS('background-color', 'rgb(238, 242, 248)')
    await expect(photo).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await expect(button('存檔')).toBeDisabled()
    await button('重做').click()
    for (const target of [card, photo])
      await expect(target).toHaveCSS('background-color', transferred)
    expect(await storedPage(page, key)).toEqual(initial)
    await savePage(page, key)
    const saved = await storedPage(page, key)
    const expected = structuredClone(initial.doc)
    for (const id of ['activity-info', 'activity-image']) {
      const node = documentNode(expected, id)
      node.responsiveStyles = {
        ...node.responsiveStyles,
        mobile: {
          ...node.responsiveStyles?.mobile,
          'border-radius': '0.375rem',
          background: '#243e83',
          color: '#ffffff',
        },
      }
    }
    expect(saved).toEqual({ revision: initial.revision + 1, doc: expected })
    await page.reload()
    await button('手機').click()
    for (const target of [card, photo])
      await expect(target).toHaveCSS('background-color', transferred)
    await button('匯出').click()
    const download = page.waitForEvent('download')
    await page.getByRole('dialog').getByRole('button', { name: '下載 .html' }).click()
    const file = info.outputPath('batch-styled-activity.html')
    await (await download).saveAs(file)
    const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
    try {
      await reader.route(/^https?:/, (route) => route.abort())
      const offline = await reader.newPage()
      await offline.goto(pathToFileURL(file).href)
      const section = offline.locator('#event-info')
      const image = offline.getByRole('img', {
        name: documentNode(expected, 'activity-image').attributes!.alt!,
      })
      for (const width of [480, 481]) {
        await offline.setViewportSize({ width, height: 812 })
        await expect(section).toHaveCSS(
          'background-color',
          width === 480 ? transferred : 'rgb(238, 242, 248)',
        )
        await expect(image).toHaveCSS(
          'background-color',
          width === 480 ? transferred : 'rgba(0, 0, 0, 0)',
        )
        await expect(section).toHaveCSS('display', 'grid')
        await expect(image).toHaveCSS('object-fit', 'cover')
      }
      await info.attach('batch-saved-styles', {
        contentType: 'application/json',
        body: JSON.stringify({
          device: 'mobile',
          previewWidth: canvasWidth,
          previewCancelledAtRevision: initial.revision,
          ids: ['activity-info', 'activity-image'],
          initialRevision: initial.revision,
          savedRevision: saved.revision,
          mobileBackground: transferred,
          offlineWidths: [480, 481],
        }),
      })
    } finally {
      await reader.close()
    }
    expect(errors).toEqual([])
  },
)

test('登入建立活動頁，編輯、復原重做、上傳與重載，並預覽及匯出', async ({
  page,
  browser,
}, testInfo) => {
  const errors = recordRuntimeErrors(page, undefined, [404], 1)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Sigil 活動頁後台' })).toBeVisible()
  await page.getByLabel('電子郵件').fill('editor@sigil.test')
  await page.getByLabel('密碼').fill(password)
  await page.getByRole('button', { name: '登入', exact: true }).click()
  await expect(page.getByRole('heading', { name: '我的活動頁' })).toBeVisible()

  const [editor, lookup] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().isNavigationRequest() &&
        new URL(response.url()).pathname.startsWith('/editor/'),
    ),
    page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname.startsWith('/sigil/pages/'),
    ),
    page.getByRole('link', { name: '新增活動頁', exact: true }).click(),
  ])
  const key = new URL(editor.url()).pathname.split('/').pop()!
  await assertCSP(editor)
  expect(new URL(lookup.url()).pathname).toBe(`/sigil/pages/${key}`)
  expect(lookup.status()).toBe(404)
  await expect(page.locator('#page-status')).toHaveText('此頁尚未建立。')
  const title = '春季攝影工作坊'
  await page.getByRole('textbox', { name: '活動名稱' }).fill(title)
  const created = waitForPageResponse(page, key, 'PUT')
  await page.getByRole('button', { name: '建立活動頁', exact: true }).click()
  const creation = await created
  expect(creation.status()).toBe(201)
  expect(await creation.json()).toMatchObject({ revision: 1 })
  await expect(page.locator('.sigil-app')).toBeVisible()
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await expect(canvasNode(page, 'activity-title')).toHaveText(title)
  await expect(page).toHaveTitle(`${title} — Sigil`)
  await expect(canvasNode(page, 'activity-image')).toHaveJSProperty('naturalWidth', 1200)
  await expect(canvasNode(page, 'activity-image')).toBeInViewport()

  await selectLayer(page, '活動圖片', ['活動頁', '主視覺'])
  await page.getByRole('button', { name: '選圖', exact: true }).click()
  const media = page.getByRole('dialog', { name: '媒體庫', exact: true })
  await expect(media).toBeVisible()
  await media.getByRole('button', { name: '關閉', exact: true }).click()
  const replace = page
    .getByRole('toolbar', { name: '元件操作' })
    .getByRole('button', { name: '更換圖片', exact: true })
  await replace.click()
  const rejected = page.waitForResponse(
    (response) =>
      response.url().endsWith('/sigil/assets') && response.request().method() === 'POST',
  )
  await media.locator('input[type=file]').setInputFiles({
    name: '不完整的圖片.png',
    mimeType: 'image/png',
    buffer: Buffer.from('incomplete photo'),
  })
  expect((await rejected).status()).toBe(422)
  await expect(media.getByText('請選擇符合尺寸與容量限制的 PNG、JPEG 或 WebP 圖片。')).toBeVisible()
  await expect(media.getByRole('button', { name: '重試上傳' })).toHaveCount(0)
  await expect(canvasNode(page, 'activity-image')).toHaveJSProperty('naturalWidth', 1200)
  const uploaded = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/sigil/assets' &&
      response.request().method() === 'POST',
  )
  const chooser = page.waitForEvent('filechooser')
  await media.getByRole('button', { name: '上傳圖片', exact: true }).click()
  await (
    await chooser
  ).setFiles({ name: 'activity.png', mimeType: 'image/png', buffer: imageBytes })
  const upload = await uploaded
  expect(upload.status()).toBe(201)
  expect(upload.request().headers()['content-type']).toContain('multipart/form-data; boundary=')
  expect(upload.request().headers()['x-csrf-token']).toBeTruthy()
  const asset = (await upload.json()) as { id: string; url: string; name: string }
  expect(asset.name).toBe('activity.png')
  expect(new URL(asset.url).pathname).toBe(`/sigil/media/${asset.id}`)
  await expect(media).toBeHidden()
  await expect(canvasNode(page, 'activity-image')).toHaveAttribute('src', asset.url)
  const alt = '工作坊參加者製作海報'
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '替代文字', exact: true })
    .fill(alt)
  await expect(canvasNode(page, 'activity-image')).toHaveAttribute('alt', alt)

  const time = '時間｜週六 14:00–17:00'
  const place = '地點｜河岸藝文中心'
  const details = canvasNode(page, 'activity-info')
  const content = page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
  await selectLayer(page, '活動時間', ['活動頁', '活動資訊'])
  await content.fill(time)
  await page.getByRole('treeitem', { name: '活動地點', exact: true }).click()
  await content.fill(place)
  await expect(details.getByText(place, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '復原', exact: true }).click()
  await expect(details.getByText('地點｜城市創作空間', { exact: true })).toBeVisible()
  await expect(details.getByText(time, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await expect(details.getByText(place, { exact: true })).toBeVisible()

  const topbar = page.locator('.sigil-topbar')
  await page.getByRole('treeitem', { name: '活動頁', exact: true }).click()
  await page.locator('.sigil-inspector').getByRole('tab', { name: '樣式', exact: true }).click()
  await topbar.getByRole('button', { name: '手機', exact: true }).click()
  const padding = page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內距', exact: true })
  await expect(padding).toHaveValue('0.75rem')
  await page
    .getByRole('group', { name: '內距', exact: true })
    .getByRole('button', { name: '標準', exact: true })
    .click()
  await expect(padding).toHaveValue('1rem')
  await expect(canvasNode(page, 'activity-root')).toHaveCSS('padding', '16px')
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')

  const saved = await savePage(page, key)
  expect(await saved.json()).toMatchObject({ revision: 2 })
  await expect(page.locator('#page-status')).toHaveText('頁面已儲存。')
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  const beforeReload = await storedPage(page, key)
  expect(documentNode(beforeReload.doc, 'activity-title').content).toBe(title)
  expect(documentNode(beforeReload.doc, 'activity-image').attributes?.src).toBe(asset.url)
  expect(documentNode(beforeReload.doc, 'activity-image').attributes?.alt).toBe(alt)
  const savedDetails = documentNode(beforeReload.doc, 'activity-info').children!
  expect(savedDetails.find((node) => node.name === '活動時間')?.content).toBe(time)
  expect(savedDetails.find((node) => node.name === '活動地點')?.content).toBe(place)
  expect(beforeReload.doc.root.responsiveStyles?.mobile?.padding).toBe('1rem')
  expect(beforeReload.doc.root.style?.padding).toBe('2rem')

  const reloaded = await page.reload()
  await assertCSP(reloaded!)
  await expect(page.locator('#page-status')).toHaveText('已載入儲存的頁面。')
  await expect(canvasNode(page, 'activity-title')).toHaveText(title)
  await expect(details.getByText(time, { exact: true })).toBeVisible()
  await expect(details.getByText(place, { exact: true })).toBeVisible()
  await expect(canvasNode(page, 'activity-image')).toHaveAttribute('alt', alt)
  await expect(canvasNode(page, 'activity-image')).toHaveAttribute('src', asset.url)
  await expect(canvasNode(page, 'activity-image')).toHaveJSProperty('naturalWidth', 1)
  await expect(canvasNode(page, 'activity-image')).toHaveJSProperty('naturalHeight', 1)
  await expect(topbar.getByRole('button', { name: '桌面', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(canvasNode(page, 'activity-root')).toHaveCSS('padding', '32px')
  expect(await storedPage(page, key)).toEqual(beforeReload)
  const bytes = await page.request.get(asset.url)
  expect(bytes.status()).toBe(200)
  expect(bytes.headers()['content-type']).toBe('image/png')
  expect(await bytes.body()).toEqual(imageBytes)

  await topbar.getByRole('button', { name: '手機', exact: true }).click()
  await expect(topbar.getByRole('button', { name: '手機', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.locator('iframe[title="編輯畫布"]')).toHaveCSS('width', '375px')
  await expect(canvasNode(page, 'activity-root')).toHaveCSS('padding', '16px')
  await page.getByRole('treeitem', { name: '活動頁', exact: true }).click()
  await expect(canvasNode(page, 'activity-root')).toHaveCSS('outline-style', 'solid')
  await topbar.getByRole('button', { name: '預覽', exact: true }).click()
  await expect(page.locator('.sigil-canvas-overlay')).toBeHidden()
  await expect(canvasNode(page, 'activity-root')).toHaveCSS('outline-style', 'none')
  await expect(page.locator('.sigil-inspector-wrap')).toBeHidden()
  await expect(page.locator('iframe[title="編輯畫布"]')).toHaveCSS('pointer-events', 'auto')
  await canvasNode(page, 'activity-hero').getByRole('link', { name: '查看活動資訊' }).click()
  await expect(canvasNode(page, 'activity-info')).toBeInViewport()
  await canvasNode(page, 'activity-info').press('Escape')
  await expect(topbar.getByRole('button', { name: '預覽', exact: true })).toBeFocused()
  await expect(page.locator('.sigil-inspector-wrap')).toBeVisible()
  await expect(canvasNode(page, 'activity-root')).toHaveCSS('outline-style', 'solid')
  await topbar.getByRole('button', { name: '桌面', exact: true }).click()
  await topbar.getByRole('button', { name: '匯出', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
  const html = await dialog.locator('textarea').inputValue()
  expect(html).toContain(title)
  expect(html).toContain(asset.url)
  expect(html).toContain('@media')
  const exported = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '下載 .html', exact: true }).click()
  const download = await exported
  expect(download.suggestedFilename()).toBe(`${title}.html`)
  const file = testInfo.outputPath(download.suggestedFilename())
  await download.saveAs(file)
  const reader = await browser.newContext({
    viewport: { width: 1200, height: 800 },
    serviceWorkers: 'block',
  })
  const offlineRequests: string[] = []
  try {
    await reader.route(/^https?:/, (route) => {
      offlineRequests.push(route.request().url())
      return route.abort()
    })
    const exportedPage = await reader.newPage()
    await exportedPage.goto(pathToFileURL(file).href)
    await expect(exportedPage).toHaveTitle(title)
    expect(await exportedPage.evaluate(() => document.compatMode)).toBe('CSS1Compat')
    await expect(exportedPage.locator('meta[name="viewport"]')).toHaveAttribute(
      'content',
      /width=device-width/,
    )
    await expect(exportedPage.getByRole('heading', { name: title })).toBeVisible()
    const exportedDetails = exportedPage.locator('#event-info')
    await expect(exportedDetails.getByText(time, { exact: true })).toBeVisible()
    await expect(exportedDetails.getByText(place, { exact: true })).toBeVisible()
    const photo = exportedPage.getByRole('img', { name: '工作坊參加者製作海報' })
    await expect(photo).toHaveAttribute(
      'src',
      'data:image/png;base64,' + imageBytes.toString('base64'),
    )
    await photo.evaluate((image: HTMLImageElement) => image.decode())
    await expect(photo).toHaveJSProperty('naturalWidth', 1)
    const root = exportedPage.locator('body > section')
    await expect(root).toHaveCSS('padding', '32px')
    await exportedPage.setViewportSize({ width: 375, height: 812 })
    await expect(root).toHaveCSS('padding', '16px')
    await exportedPage.getByRole('link', { name: '查看活動資訊' }).click()
    await expect(exportedPage.locator('#event-info')).toBeInViewport()
    expect(offlineRequests).toEqual([])
  } finally {
    await reader.close()
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  // An edit after the trial also overrides the original template metadata on download.
  const renamed = '夏季攝影工作坊'
  await editTitle(page, renamed)
  await topbar.getByRole('button', { name: '匯出', exact: true }).click()
  await page.route(asset.url, (route) =>
    route.fulfill({ contentType: 'text/plain', body: 'Photo temporarily unavailable' }),
  )
  await dialog.getByRole('button', { name: '下載 .html', exact: true }).click()
  const fallback = dialog.getByRole('button', { name: '依原網址下載', exact: true })
  await expect(fallback).toBeVisible()
  const linkedDownload = page.waitForEvent('download')
  await fallback.click()
  const linkedHTML = await downloadText(await linkedDownload)
  expect(linkedHTML).toContain(asset.url)
  expect(linkedHTML).toContain(`<title>${renamed}</title>`)
  await page.unroute(asset.url)
  const renamedDownload = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '下載 .html', exact: true }).click()
  const portableHTML = await downloadText(await renamedDownload)
  expect(portableHTML).toContain(`<title>${renamed}</title>`)
  expect(portableHTML).toContain('data:image/png;base64,' + imageBytes.toString('base64'))
  expect(documentNode((await storedPage(page, key)).doc, 'activity-image').attributes?.src).toBe(
    asset.url,
  )
  expect(errors).toEqual([])
})

test('從匯出清單修正頁內連結，Laravel 重開與離線下載都能跳到目的區段', async ({
  page,
  browser,
}, testInfo) => {
  const key = `review-links-${testInfo.project.name}`
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const cta = page
    .frameLocator('iframe[title="編輯畫布"]')
    .getByRole('link', { name: '查看活動資訊' })
  const id = (await cta.getAttribute('data-sigil-id'))!
  const initial = documentNode((await storedPage(page, key)).doc, id)
  const inspector = page.locator('.sigil-inspector')
  const address = inspector.getByRole('textbox', { name: '連結網址', exact: true })
  const save = page.getByRole('button', { name: '存檔', exact: true })
  const dialog = page.getByRole('dialog', { name: '匯出 HTML' })
  const filter = dialog.getByRole('button', { name: '只看待處理' })
  const download = dialog.getByRole('button', { name: '下載 .html' })
  const review = async () => {
    await page.getByRole('button', { name: '匯出', exact: true }).click()
    await dialog.locator('summary').filter({ hasText: '頁面連結' }).click()
    await filter.click()
  }

  await selectLayer(page, '主要行動', ['活動頁', '主視覺', '活動簡介'])
  await address.fill('#missing-workshop')
  await address.press('Enter')
  await expect(cta).toHaveAttribute('href', '#missing-workshop')
  expect(await (await savePage(page, key)).json()).toMatchObject({ revision: 2 })
  await page.reload()
  await expect(cta).toHaveAttribute('href', '#missing-workshop')
  await review()
  const issue = dialog.getByRole('button').filter({ hasText: '#missing-workshop' })
  await expect(issue).toContainText('找不到頁內目標')
  await expect(download).toBeEnabled()
  await issue.click()
  await expect(dialog).toHaveCount(0)
  await expect(address).toBeFocused()
  await expect(save).toBeDisabled()

  await inspector.getByRole('combobox', { name: '連到頁內區段' }).selectOption('activity-info')
  await expect(cta).toHaveAttribute('href', '#event-info')
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(3)
  expect(documentNode(saved.doc, id)).toEqual(initial)
  await page.reload()
  await expect(cta).toHaveAttribute('href', '#event-info')
  await review()
  await expect(dialog.getByText('沒有待處理的連結')).toBeVisible()
  await expect(save).toBeDisabled()
  const downloading = page.waitForEvent('download')
  await download.click()
  const file = testInfo.outputPath('reviewed-links.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    await exported.getByRole('link', { name: '查看活動資訊' }).click()
    await expect(exported.locator('#event-info:target')).toContainText('城市創作空間')
  } finally {
    await reader.close()
  }
  expect(errors).toEqual([])
})

test('重新命名頁內錨點後，Laravel 與離線成品保留新名稱及連結', async ({
  page,
  browser,
}, testInfo) => {
  const key = `anchors-${testInfo.project.name}`
  await createActivity(page, key)
  const original = await storedPage(page, key)
  const info = documentNode(original.doc, 'activity-info')
  const cta = page
    .frameLocator('iframe[title="編輯畫布"]')
    .getByRole('link', { name: '查看活動資訊' })
  const linkId = (await cta.getAttribute('data-sigil-id'))!
  const originalLink = documentNode(original.doc, linkId)
  await selectLayer(page, '活動資訊', ['活動頁'])
  const panel = page.locator('.sigil-inspector')
  await panel.getByRole('button', { name: '編輯頁內錨點' }).click()
  const field = panel.getByRole('textbox', { name: '錨點名稱', exact: true })
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('event-info')
  const name = "工作坊-l'été"
  const fragment = '#' + encodeURIComponent(name).replaceAll("'", '%27')
  await field.fill(name)
  await field.press('Enter')
  await expect(cta).toHaveAttribute('href', fragment)
  await expect(canvasNode(page, 'activity-info')).toHaveAttribute('id', name)
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(2)
  expect(documentNode(saved.doc, 'activity-info')).toEqual({
    ...info,
    attributes: { ...info.attributes, id: name },
  })
  expect(documentNode(saved.doc, linkId)).toEqual({
    ...originalLink,
    attributes: { ...originalLink.attributes, href: fragment },
  })
  await page.reload()
  await expect(cta).toHaveAttribute('href', fragment)
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html' }).click()
  const file = testInfo.outputPath('renamed-anchor.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    await exported.getByRole('link', { name: '查看活動資訊' }).click()
    await expect(exported.locator(':target')).toHaveAttribute('id', name)
    await expect(exported.locator(':target')).toContainText('城市創作空間')
    await expect(exported.locator('#event-info')).toHaveCount(0)
  } finally {
    await reader.close()
  }
})

test('一次調整活動簡介的閱讀順序，存檔、重開與離線頁面都保有標題和報名連結', async ({
  page,
  browser,
}, testInfo) => {
  const key = 'reorder-workshop-intro'
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const original = (await storedPage(page, key)).doc
  const intro = documentNode(original, 'activity-hero').children![0]!
  const [organizer, title, description, link] = intro.children!
  const ordered = [title!, organizer!, link!, description!]
  const canvasChildren = canvasNode(page, intro.id).locator(':scope > [data-sigil-id]')
  await selectLayer(page, '活動簡介', ['活動頁', '主視覺'])
  await page.getByRole('button', { name: '排列子元件', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '排列子元件' })
  await dialog.getByRole('option', { name: '活動標題', exact: true }).click()
  await dialog.getByRole('button', { name: '多選移動', exact: true }).click()
  await dialog.getByRole('option', { name: '主要行動', exact: true }).click()
  await expect(dialog.getByRole('option', { selected: true })).toHaveCount(2)
  await dialog.getByRole('button', { name: '往前移', exact: true }).click()
  await expect(canvasChildren).toHaveText(intro.children!.map((child) => child.content!))
  expect(await storedPage(page, key)).toEqual({ revision: 1, doc: original })
  await dialog.getByRole('button', { name: '套用順序', exact: true }).click()
  await expect(canvasChildren).toHaveText(ordered.map((child) => child.content!))
  await page.getByRole('button', { name: '復原', exact: true }).click()
  await expect(canvasChildren).toHaveText(intro.children!.map((child) => child.content!))
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await expect(canvasChildren).toHaveText(ordered.map((child) => child.content!))
  await savePage(page, key)
  const expected = structuredClone(original)
  documentNode(expected, intro.id).children = ordered
  expect(await storedPage(page, key)).toEqual({ revision: 2, doc: expected })
  await page.reload()
  await expect(canvasChildren).toHaveText(ordered.map((child) => child.content!))

  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('reordered-intro.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    await reader.setOffline(true)
    const heading = exported.getByRole('heading', { name: title!.content!, level: 1 })
    await expect(heading.locator('..').locator(':scope > *')).toHaveText(
      ordered.map((child) => child.content!),
    )
    await exported.getByRole('link', { name: '查看活動資訊' }).click()
    await expect(exported.locator(':target')).toHaveAttribute('id', 'event-info')
  } finally {
    await reader.close()
  }
  expect(errors).toEqual([])
  await testInfo.attach('multi-reorder-intro', {
    contentType: 'application/json',
    body: JSON.stringify({
      chosen: [title!.name, link!.name],
      ordered: ordered.map((child) => child.name),
      savedRevision: 2,
      target: '#event-info',
    }),
  })
})

test('移動元件經 Laravel 存檔重開後保留內容、順序與離線頁面連結', async ({
  page,
  browser,
}, testInfo) => {
  const key = `move-component-${testInfo.project.name}`
  await createActivity(page, key)
  const original = await storedPage(page, key)
  const hero = documentNode(original.doc, 'activity-hero')
  const intro = hero.children!.find((node) => node.name === '活動簡介')!
  const link = intro.children!.find((node) => node.name === '主要行動')!
  const faq = original.doc.root.children!.find((node) => node.name === '常見問題')!
  await selectLayer(page, '主要行動', ['活動頁', '主視覺', '活動簡介'])
  await page.getByRole('button', { name: '移動元件', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '移動元件' })
  await dialog.getByRole('searchbox', { name: '搜尋目的地' }).fill('常見問題')
  await dialog.getByLabel('目的地', { exact: true }).selectOption(faq.id)
  await dialog.getByLabel('插入位置').selectOption('before')
  await dialog.getByLabel('放在這個元件之前').selectOption({ label: '工具問題' })
  await dialog.getByRole('button', { name: '移動', exact: true }).click()
  const movedLink = canvasNode(page, faq.id).getByRole('link', { name: '查看活動資訊' })
  await expect(movedLink).toHaveAttribute('data-sigil-id', link.id)
  await expect(canvasNode(page, intro.id).getByRole('link')).toHaveCount(0)
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(2)
  expect(documentNode(saved.doc, intro.id).children).toEqual(
    intro.children!.filter((n) => n.id !== link.id),
  )
  expect(documentNode(saved.doc, faq.id).children).toEqual([
    faq.children![0],
    link,
    ...faq.children!.slice(1),
  ])
  await page.reload()
  await expect(movedLink).toHaveAttribute('href', '#event-info')
  await selectLayer(page, '主要行動', ['活動頁', '常見問題'])
  const path = page.getByRole('navigation', { name: '元件路徑' })
  await expect(path.locator('[aria-current="location"]')).toHaveText('主要行動')
  await expect(path.getByRole('button')).toHaveText(['活動頁', '常見問題'])
  await path.getByRole('button', { name: '常見問題', exact: true }).press('Enter')
  await expect(canvasNode(page, faq.id)).toHaveAttribute('data-sigil-selected', '1')
  await expect(page.getByRole('treeitem', { name: '常見問題', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '復原', exact: true })).toBeDisabled()
  expect(await storedPage(page, key)).toEqual(saved)
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html' }).click()
  const file = testInfo.outputPath('moved-component.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    await expect(exported.getByRole('link', { name: '查看活動資訊' })).toHaveCount(1)
    await expect(exported.getByRole('navigation', { name: '元件路徑' })).toHaveCount(0)
    const exportedLink = exported.locator('h2 + a:has(+ h3)').filter({ hasText: '查看活動資訊' })
    await expect(exportedLink).toBeVisible()
    await exportedLink.click()
    await expect(exported.locator(':target')).toHaveAttribute('id', 'event-info')
  } finally {
    await reader.close()
  }
})

test('從畫布改寫活動按鈕文字，Laravel 重開與離線 HTML 仍能跳到活動資訊', async ({
  page,
  browser,
}, testInfo) => {
  const key = 'inline-workshop-cta'
  const label = '查看場次與報名'
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const canvas = page.frameLocator('iframe[title="編輯畫布"]')
  const original = canvas.getByRole('link', { name: '查看活動資訊', exact: true })
  const id = (await original.getAttribute('data-sigil-id'))!
  const before = await storedPage(page, key)
  await page.getByRole('button', { name: '預覽', exact: true }).click()
  await page.getByRole('button', { name: '選取元件來編輯', exact: true }).click()
  await original.scrollIntoViewIfNeeded()
  const target = (await original.boundingBox())!
  await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2)
  await expect(original).toHaveAttribute('data-sigil-selected', '1')
  await expect(page.getByRole('tab', { name: '內容', exact: true })).toBeFocused()
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  const inspectorName = page.locator('.sigil-inspector-head')
  await expect(inspectorName).toHaveText('主要行動')
  const search = page.getByRole('searchbox', { name: '搜尋圖層' })
  await search.fill('常見問題標題')
  await search.press('ArrowDown')
  await expect(canvas.locator('[data-sigil-layer-preview]')).toHaveText('參加前的小提醒')
  await expect(original).toHaveAttribute('data-sigil-selected', '1')
  await expect(inspectorName).toHaveText('主要行動')
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(canvas.locator('[data-sigil-layer-preview]')).toHaveCount(0)
  expect(await storedPage(page, key)).toEqual(before)
  const chapter = await canvas.getByRole('heading', { level: 1 }).innerText()
  await search.fill(chapter + ' 主要行動')
  const matched = page.locator('[data-layer-result]')
  await expect(matched).toHaveCount(1)
  await expect(matched.locator('.sigil-layer-search-section')).toContainText(chapter)
  await search.press('Enter')
  await expect(page.getByRole('treeitem', { name: '主要行動', exact: true })).toBeFocused()
  await page.getByRole('treeitem', { name: '主要行動', exact: true }).press('F2')
  const layerName = page.getByRole('textbox', { name: '圖層名稱', exact: true })
  await layerName.fill('')
  await layerName.press('Enter')
  await expect(inspectorName).toHaveText('查看活動資訊')
  const edit = page
    .getByRole('toolbar', { name: '元件操作', exact: true })
    .getByRole('button', { name: '編輯文字', exact: true })
  await edit.press('Enter')
  const input = canvas.getByRole('textbox', { name: '查看活動資訊', exact: true })
  await expect(input).toBeFocused()
  await page.keyboard.insertText(label)
  await expect(input).toHaveText(label)
  await page.keyboard.press('Tab')
  const done = page
    .getByRole('group', { name: '正在編輯文字' })
    .getByRole('button', { name: '完成編輯' })
  await expect(done).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(edit).toBeFocused()
  const saved = await savePage(page, key)
  const stored = await storedPage(page, key)
  expect(stored.revision).toBe(before.revision + 1)
  const savedCTA = documentNode(stored.doc, id)
  expect(savedCTA.name ?? '').toBe('')
  expect({ ...savedCTA, name: '' }).toEqual({
    ...documentNode(before.doc, id),
    content: label,
    name: '',
  })
  await page.reload()
  const reopened = canvas.getByRole('link', { name: label, exact: true })
  await expect(reopened).toHaveAttribute('href', '#event-info')
  await expect(reopened).not.toHaveAttribute('contenteditable', 'true')
  await selectLayer(page, label, ['活動頁', '主視覺', '活動簡介'])
  await expect(inspectorName).toHaveText(label)
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('inline-workshop.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ serviceWorkers: 'block', javaScriptEnabled: false })
  const outgoing: string[] = []
  try {
    await reader.route(/^https?:/, (route) => {
      outgoing.push(route.request().url())
      return route.abort()
    })
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    const cta = offline.getByRole('link', { name: label, exact: true })
    await expect(cta).toHaveCount(1)
    await expect(cta).toHaveAttribute('href', '#event-info')
    await expect(
      offline.locator(
        '[contenteditable], [enterkeyhint], [data-sigil-id], [data-sigil-layer-preview], [role="textbox"], .sigil-inline-edit-controls',
      ),
    ).toHaveCount(0)
    await expect(cta.locator('span')).toHaveCount(0)
    await cta.click()
    await expect(offline).toHaveURL(pathToFileURL(file).href + '#event-info')
    await expect(offline.locator('#event-info')).toBeInViewport()
    expect(outgoing).toEqual([])
    expect(errors).toEqual([])
    await testInfo.attach('inline-laravel', {
      body: JSON.stringify({
        initialRevision: before.revision,
        savedRevision: stored.revision,
        putStatus: saved.status(),
        label: await cta.innerText(),
        storedName: savedCTA.name ?? null,
        href: await cta.getAttribute('href'),
        offlineFragment: new URL(offline.url()).hash,
        outgoingRequests: outgoing.length,
      }),
      contentType: 'application/json',
    })
  } finally {
    await reader.close()
  }
})

test('從畫布改段落開頭可保存子連結，Laravel 重開與離線頁保留內容順序', async ({
  page,
  browser,
}, info) => {
  const key = 'workshop-leading-text'
  const revised = '預約名額前，請先閱讀'
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const csrf = await page.locator('meta[name="csrf-token"]').getAttribute('content')
  const original = workshopRegistration()
  const seed = await page.request.put('/sigil/pages/' + key, {
    headers: { 'X-CSRF-TOKEN': csrf! },
    data: { baseRevision: 1, doc: original },
  })
  expect(seed.status()).toBe(200)
  await page.reload()
  await selectLayer(page, '報名說明', ['工作坊'])
  const entry = page
    .getByRole('toolbar', { name: '元件操作', exact: true })
    .getByRole('button', { name: '編輯開頭文字', exact: true })
  await entry.press('Enter')
  const field = page.getByRole('textbox', { name: '開頭文字', exact: true })
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('報名前請閱讀')
  await field.fill(revised)
  const paragraph = canvasNode(page, 'instructions')
  const link = paragraph.getByRole('link', { name: '參加須知', exact: true })
  await expect(link).toHaveAttribute('href', '#terms')
  await expect(paragraph.locator('strong')).toHaveText('（週五截止）')
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(3)
  expect(documentNode(saved.doc, 'instructions')).toEqual({
    ...documentNode(original, 'instructions'),
    content: revised,
  })
  await page.reload()
  await expect(paragraph).toHaveText(revised + '參加須知（週五截止）')
  await expect(link).toHaveAttribute('href', '#terms')
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('registration-instructions.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ serviceWorkers: 'block', javaScriptEnabled: false })
  const outgoing: string[] = []
  try {
    await reader.route(/^https?:/, (route) => {
      outgoing.push(route.request().url())
      return route.abort()
    })
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    const exported = offline
      .locator('p')
      .filter({ has: offline.getByRole('link', { name: '參加須知', exact: true }) })
    const nodes = await exported.evaluate((el) =>
      Array.from(el.childNodes, (n) => ({ tag: n.nodeName, text: n.textContent })),
    )
    expect(nodes).toEqual([
      { tag: '#text', text: revised },
      { tag: 'A', text: '參加須知' },
      { tag: 'STRONG', text: '（週五截止）' },
    ])
    const target = exported.getByRole('link', { name: '參加須知', exact: true })
    await expect(target).toHaveAttribute('href', '#terms')
    await target.click()
    await expect(offline).toHaveURL(pathToFileURL(file).href + '#terms')
    await expect(offline.locator('#terms')).toBeInViewport()
    expect(outgoing).toEqual([])
    expect(errors).toEqual([])
    await info.attach('offline-leading-text', {
      body: JSON.stringify({
        revision: saved.revision,
        nodes,
        href: await target.getAttribute('href'),
        offlineFragment: new URL(offline.url()).hash,
        externalRequests: outgoing.length,
      }),
      contentType: 'application/json',
    })
  } finally {
    await reader.close()
  }
})

test('聯絡連結可經 Laravel 存檔重開，匯出後依設定開啟報名分頁', async ({
  page,
  browser,
}, testInfo) => {
  const key = `link-kinds-${testInfo.project.name}`
  const panel = page.locator('.sigil-inspector')
  const kind = panel.getByRole('combobox', { name: '連結類型', exact: true })
  const link = page
    .frameLocator('iframe[title="編輯畫布"]')
    .getByRole('link', { name: '查看活動資訊' })
  const selectCTA = () => selectLayer(page, '主要行動', ['活動頁', '主視覺', '活動簡介'])
  await createActivity(page, key)
  await selectCTA()
  const id = (await link.getAttribute('data-sigil-id'))!
  await panel.getByRole('checkbox', { name: '在新分頁開啟' }).check()
  for (const contact of [
    {
      kind: 'email',
      label: '電子郵件地址',
      input: 'workshop+info@example.test',
      saved: 'mailto:workshop+info@example.test',
    },
    { kind: 'tel', label: '電話號碼', input: '+886 (2) 2345-6789', saved: 'tel:+886223456789' },
  ]) {
    await kind.selectOption(contact.kind)
    const field = panel.getByRole('textbox', { name: contact.label, exact: true })
    await field.fill(contact.input)
    await field.press('Enter')
    await expect(link).toHaveAttribute('href', contact.saved)
    await savePage(page, key)
    expect(documentNode((await storedPage(page, key)).doc, id).attributes).toMatchObject({
      href: contact.saved,
      target: '_self',
    })
    await page.reload()
    await selectCTA()
    await expect(kind).toHaveValue(contact.kind)
    await expect(field).toHaveValue(contact.saved.slice(contact.saved.indexOf(':') + 1))
  }

  const registration = new URL('/registration', page.url()).href
  await kind.selectOption('url')
  await panel.getByRole('textbox', { name: '連結網址', exact: true }).fill(registration)
  await panel.getByRole('button', { name: '套用', exact: true }).click()
  await panel.getByRole('checkbox', { name: '在新分頁開啟' }).check()
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(4)
  expect(documentNode(saved.doc, id).attributes).toMatchObject({
    href: registration,
    target: '_blank',
    rel: 'noopener',
  })
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = testInfo.outputPath('registration-link.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ serviceWorkers: 'block' })
  try {
    await reader.route(registration, (route) =>
      route.fulfill({ contentType: 'text/plain', body: 'Registration' }),
    )
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const opened = reader.waitForEvent('page')
    await exported.getByRole('link', { name: '查看活動資訊' }).click()
    const tab = await opened
    await expect(tab).toHaveURL(registration)
    await expect(tab.locator('body')).toContainText('Registration')
    expect(await tab.evaluate(() => window.opener === null)).toBe(true)
    await expect(exported).toHaveURL(pathToFileURL(file).href)
  } finally {
    await reader.close()
  }
})

test('設定頁內連結與手機排列，儲存後可在匯出頁面跳到目標', async ({ page, browser }, testInfo) => {
  const key = 'e2e-layout-and-links'
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const inspector = page.locator('.sigil-inspector')
  const toolbar = page.locator('.sigil-topbar')
  await selectLayer(page, '主要行動', ['活動頁', '主視覺', '活動簡介'])
  const destination = inspector.getByRole('combobox', { name: '連到頁內區段' })
  const address = inspector.getByRole('textbox', { name: '連結網址' })
  await expect(address).toHaveValue('#event-info')
  await destination.selectOption({ label: '常見問題' })
  const fragment = await address.inputValue()
  expect(fragment).toMatch(/^#section-/)
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  await expect(frame.locator(fragment)).toContainText('參加前的小提醒')
  await toolbar.getByRole('button', { name: '復原', exact: true }).click()
  await expect(address).toHaveValue('#event-info')
  await expect(frame.locator(fragment)).toHaveCount(0)
  await toolbar.getByRole('button', { name: '重做', exact: true }).click()
  await expect(address).toHaveValue(fragment)

  await selectLayer(page, '活動資訊')
  await inspector.getByRole('tab', { name: '樣式', exact: true }).click()
  await toolbar.getByRole('button', { name: '手機', exact: true }).click()
  await inspector.getByRole('combobox', { name: '顯示方式', exact: true }).selectOption('flex')
  await inspector.getByRole('combobox', { name: '排列方向', exact: true }).selectOption('column')
  await inspector.getByRole('combobox', { name: '項目對齊', exact: true }).selectOption('center')
  await inspector.getByRole('combobox', { name: '項目間距', exact: true }).selectOption('1rem')
  await expect(frame.locator('#event-info')).toHaveCSS('gap', '16px')
  await frame.locator('#event-info').scrollIntoViewIfNeeded()
  await page
    .getByRole('toolbar', { name: '元件操作' })
    .getByRole('button', { name: '複製元件' })
    .click()
  await expect(frame.locator('#event-info')).toHaveCount(1)
  await expect(frame.locator('#event-info-copy')).toHaveCount(1)
  await savePage(page, key)
  const stored = await storedPage(page, key)
  expect(documentNode(stored.doc, 'activity-info').style?.display).toBe('grid')
  expect(documentNode(stored.doc, 'activity-info').responsiveStyles?.mobile).toMatchObject({
    display: 'flex',
    'flex-direction': 'column',
    'align-items': 'center',
    gap: '1rem',
  })
  await page.reload()
  await expect(frame.locator('#event-info-copy')).toHaveCount(1)
  await expect(frame.locator('#event-info')).toHaveCSS('display', 'grid')
  await toolbar.getByRole('button', { name: '匯出', exact: true }).click()
  const exporting = page.waitForEvent('download')
  await page
    .getByRole('dialog', { name: '匯出 HTML' })
    .getByRole('button', { name: '下載 .html' })
    .click()
  const file = testInfo.outputPath('工作坊.html')
  await (await exporting).saveAs(file)
  const reader = await browser.newContext({
    viewport: { width: 375, height: 812 },
    serviceWorkers: 'block',
  })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const exported = await reader.newPage()
    await exported.goto(pathToFileURL(file).href)
    const cover = exported.getByRole('img')
    await expect(cover).toHaveAttribute('src', /^data:image\/webp;base64,/)
    await cover.evaluate((image: HTMLImageElement) => image.decode())
    await expect(cover).toHaveJSProperty('naturalWidth', 1200)
    const info = exported.locator('#event-info')
    await expect(info).toHaveCSS('display', 'flex')
    await expect(info).toHaveCSS('align-items', 'center')
    await expect(info).toHaveCSS('gap', '16px')
    await exported.getByRole('link', { name: '查看活動資訊' }).click()
    await expect(exported.locator(':target')).toContainText('參加前的小提醒')
    await exported.setViewportSize({ width: 1280, height: 800 })
    await expect(info).toHaveCSS('display', 'grid')
  } finally {
    await reader.close()
  }
  expect(errors).toEqual([])
})

test('從我的活動頁建立、重試並依儲存後的名稱找回頁面', async ({ page }) => {
  const desktop = page.viewportSize()!
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await page.keyboard.press('Tab')
  await expect(page.getByLabel('電子郵件')).toBeFocused()
  await expect(page.getByLabel('電子郵件')).toHaveCSS('outline-style', 'solid')
  expect(await page.locator('html').evaluate((element) => element.scrollWidth)).toBe(375)
  await page.getByLabel('電子郵件').fill('editor@sigil.test')
  await page.getByLabel('密碼').fill(password)
  await page.getByRole('button', { name: '登入', exact: true }).click()
  await expect(page.getByRole('heading', { name: '我的活動頁' })).toBeVisible()
  expect(await page.locator('html').evaluate((element) => element.scrollWidth)).toBe(375)

  await page.route('**/sigil/pages/*', (route) => route.fulfill({ status: 503 }), { times: 1 })
  await page.getByRole('link', { name: '新增活動頁' }).click()
  await expect(page.locator('#page-status')).toHaveText(
    '無法讀取頁面。請檢查連線，再按「重新載入」。',
  )
  await page.getByRole('button', { name: '重新載入' }).click()
  const name = page.getByRole('textbox', { name: '活動名稱' })
  const title = '社區攝影活動'
  await name.fill(title)
  expect(await page.locator('html').evaluate((element) => element.scrollWidth)).toBe(375)
  await page.setViewportSize(desktop)
  await page.route('**/sigil/pages/*', (route) => route.fulfill({ status: 503 }), { times: 1 })
  await page.getByRole('button', { name: '建立活動頁' }).click()
  await expect(page.locator('#page-status')).toContainText('再按「建立活動頁」')
  await expect(name).toHaveValue(title)
  const directory = page.getByRole('link', { name: '我的活動頁' })
  let releaseCreate!: () => void
  const heldCreate = new Promise<void>((resolve) => {
    releaseCreate = resolve
  })
  await page.route(
    '**/sigil/pages/*',
    async (route) => {
      await heldCreate
      await route.continue()
    },
    { times: 1 },
  )
  try {
    const sending = page.waitForRequest((request) => request.method() === 'PUT')
    await page.getByRole('button', { name: '建立活動頁' }).click()
    await sending
    await directory.click()
    await expect(page.locator('#page-status')).toContainText('操作尚未完成')
    await expect(page).toHaveURL(/\/editor\//)
  } finally {
    releaseCreate()
  }
  await expect(canvasNode(page, 'activity-title')).toHaveText(title)

  const key = new URL(page.url()).pathname.split('/').pop()!
  const renamed = '夏日社區攝影活動'
  await editTitle(page, renamed)
  const titleField = page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
  await expect(titleField).toBeFocused()
  const savedTitle = waitForPageResponse(page, key, 'PUT')
  await titleField.press('ControlOrMeta+s')
  expect((await savedTitle).status()).toBe(200)
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await editTitle(page, '未儲存的名稱')
  const dismissLeave = page.waitForEvent('dialog').then(async (dialog) => {
    expect(dialog.type()).toBe('beforeunload')
    await dialog.dismiss()
  })
  await Promise.all([dismissLeave, directory.click({ noWaitAfter: true })])
  await expect(canvasNode(page, 'activity-title')).toHaveText('未儲存的名稱')
  const acceptLeave = page.waitForEvent('dialog').then(async (dialog) => {
    expect(dialog.type()).toBe('beforeunload')
    await dialog.accept()
  })
  await Promise.all([acceptLeave, directory.click({ noWaitAfter: true })])
  await page.getByRole('link', { name: renamed, exact: true }).click()
  await expect(page).toHaveURL(new RegExp('/editor/' + key + '$'))
  await expect(canvasNode(page, 'activity-title')).toHaveText(renamed)

  // Earlier documents can lack the activity template's title node.
  const csrf = await page.locator('meta[name="csrf-token"]').getAttribute('content')
  for (const [legacyKey, metadata, expected] of [
    ['e2e-legacy-title', { title: '歷史活動名稱' }, '歷史活動名稱'],
    ['e2e-legacy-key', {}, 'e2e-legacy-key'],
  ] as const) {
    const response = await page.request.put(`/sigil/pages/${legacyKey}`, {
      headers: { 'X-CSRF-TOKEN': csrf! },
      data: {
        baseRevision: 0,
        doc: { version: 1, root: { id: 'root', type: 'section' }, meta: metadata },
      },
    })
    expect(response.status()).toBe(201)
    const switcher = page.locator('.activity-switcher')
    await switcher.locator('summary').click()
    await expect(switcher.locator('[aria-current="page"]')).toBeVisible()
    await switcher.getByRole('link', { name: expected, exact: true }).click()
    await expect(page).toHaveTitle(`${expected} — Sigil`)
    await page.getByRole('button', { name: '匯出', exact: true }).click()
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: '下載 .html', exact: true }).click()
    expect(await downloadText(await download)).toContain(`<title>${expected}</title>`)
    await page.keyboard.press('Escape')
  }
})

test('兩個視窗發生 409 時可另存活動副本與備份，確認後才載入勝出版本', async ({
  page,
  context,
}, info) => {
  const key = 'e2e-conflict'
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const other = await context.newPage()
  const otherErrors = recordRuntimeErrors(other, key, [409])
  await other.goto(`/editor/${key}`)
  await expect(other.locator('#page-status')).toHaveText('已載入儲存的頁面。')

  const winner = '第一個視窗已儲存的標題'
  const pending = '第二個視窗不能遺失的標題'
  await editTitle(page, winner)
  await savePage(page, key)
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await editTitle(other, pending)
  await savePage(other, key, 409)
  await expect(other.locator('#page-status')).toContainText('另一個視窗已更新此頁')
  await expect(other.locator('.sigil-status-dirty')).toHaveText('未儲存')
  await expect(other.getByRole('button', { name: '存檔', exact: true })).toBeEnabled()
  await expect(canvasNode(other, 'activity-title')).toHaveText(pending)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(2)
  expect(documentNode(saved.doc, 'activity-title').content).toBe(winner)

  const backup = other.waitForEvent('download')
  await other.getByRole('button', { name: '下載內容備份', exact: true }).click()
  const download = await backup
  expect(download.suggestedFilename()).toBe(`${key}-backup.json`)
  const doc = JSON.parse(await downloadText(download)) as SigilDoc
  expect(documentNode(doc, 'activity-title').content).toBe(pending)
  await expect(other.locator('.sigil-status-dirty')).toHaveText('未儲存')
  expect(await storedPage(page, key)).toEqual(saved)

  const recover = other.getByRole('button', { name: '另存目前修改', exact: true })
  await recover.click()
  const copy = other.getByRole('dialog', { name: '另存副本', exact: true })
  const copyName = '第二個視窗的工作版本'
  await copy.getByRole('textbox', { name: '副本名稱' }).fill(copyName)
  await copy.getByRole('button', { name: '儲存副本', exact: true }).click()
  const link = copy.getByRole('link', { name: '開啟副本（新分頁）' })
  await expect(link).toBeVisible()
  const copyKey = new URL((await link.getAttribute('href'))!, other.url()).pathname
    .split('/')
    .at(-1)!
  const recovered = await storedPage(other, copyKey)
  expect(recovered).toMatchObject({ revision: 1, workspaceName: copyName })
  expect(recovered.doc).toEqual(doc)
  await copy.getByRole('button', { name: '返回原稿' }).click()
  await expect(recover).toBeFocused()
  expect(await storedPage(page, key)).toEqual(saved)
  await info.attach('conflict-copy', {
    contentType: 'application/json',
    body: JSON.stringify({
      winnerRevision: saved.revision,
      recoveredRevision: recovered.revision,
      capturedHeading: pending,
      focusRestored: true,
    }),
  })

  const cancelledPrompt = other.waitForEvent('dialog')
  const cancelledReload = other.getByRole('button', { name: '重新載入', exact: true }).click()
  const cancelDialog = await cancelledPrompt
  expect(cancelDialog.type()).toBe('confirm')
  expect(cancelDialog.message()).toContain('放棄目前尚未儲存的修改')
  await cancelDialog.dismiss()
  await cancelledReload
  await expect(canvasNode(other, 'activity-title')).toHaveText(pending)
  await expect(other.locator('.sigil-status-dirty')).toHaveText('未儲存')

  let releaseLoad!: () => void
  const heldLoad = new Promise<void>((resolve) => {
    releaseLoad = resolve
  })
  await other.route(
    `**/sigil/pages/${key}`,
    async (route) => {
      expect(route.request().method()).toBe('GET')
      await heldLoad
      await route.continue()
    },
    { times: 1 },
  )
  const loadStarted = other.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === `/sigil/pages/${key}` && request.method() === 'GET',
  )
  const reloaded = waitForPageResponse(other, key, 'GET')
  try {
    const acceptedPrompt = other.waitForEvent('dialog')
    const acceptedReload = other.getByRole('button', { name: '重新載入', exact: true }).click()
    const acceptDialog = await acceptedPrompt
    expect(acceptDialog.type()).toBe('confirm')
    await acceptDialog.accept()
    await acceptedReload
    await loadStarted
    await expect(other.locator('#sigil-root')).toHaveAttribute('inert', '')
    await other.keyboard.press('Control+z')
    await expect(canvasNode(other, 'activity-title')).toHaveText(pending)
    await expect(other.locator('.sigil-status-dirty')).toHaveText('未儲存')
  } finally {
    releaseLoad()
  }
  expect((await reloaded).status()).toBe(200)
  await expect(canvasNode(other, 'activity-title')).toHaveText(winner)
  await expect(other.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  expect(await storedPage(other, key)).toEqual(saved)
  expect(errors).toEqual([])
  expect(otherErrors).toEqual([])
})

test('一次 503 保留 dirty 並可真實重試；匿名請求不能存取頁面與素材清單', async ({
  page,
  browser,
}) => {
  const key = 'e2e-retry'
  const errors = recordRuntimeErrors(page, key, [404, 503])
  await createActivity(page, key)
  const original = await storedPage(page, key)
  const title = '重試成功後保留的標題'
  const heading = canvasNode(page, 'activity-title')
  const bounds = (await heading.boundingBox())!
  await page.mouse.dblclick(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
  await expect(heading).toBeFocused()
  await heading.fill(title)
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeEnabled()

  const leaving = page.waitForEvent('dialog')
  await page.evaluate(() => {
    setTimeout(() => location.reload(), 0)
  })
  const prompt = await leaving
  expect(prompt.type()).toBe('beforeunload')
  await prompt.dismiss()
  await expect(heading).toHaveText(title)
  expect(await storedPage(page, key)).toEqual(original)
  await page.route(
    `**/sigil/pages/${key}`,
    async (route) => {
      expect(route.request().method()).toBe('PUT')
      await route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
    },
    { times: 1 },
  )
  await savePage(page, key, 503)
  await expect(page.locator('#page-status')).toContainText('儲存失敗，修改仍保留')
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeEnabled()
  expect(await storedPage(page, key)).toEqual(original)
  await savePage(page, key)
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await expect(page.locator('#page-status')).toHaveText('頁面已儲存。')
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(2)
  expect(documentNode(saved.doc, 'activity-title').content).toBe(title)

  const anonymous = await browser.newContext()
  try {
    for (const path of [`/sigil/pages/${key}`, '/sigil/assets']) {
      const response = await anonymous.request.get(new URL(path, page.url()).href, {
        headers: { Accept: 'application/json' },
      })
      expect(response.status()).toBe(401)
      expect(await response.json()).toMatchObject({ message: 'Unauthenticated.' })
    }
  } finally {
    await anonymous.close()
  }
  expect(errors).toEqual([])
})

test.describe('觸控編輯', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 812 } })

  test('手機從搜尋結果改圖層名稱與標題，返回後可繼續搜尋並保存', async ({ page }, testInfo) => {
    const key = `panel-search-${testInfo.project.name}`
    await createActivity(page, key)
    const toggle = page.getByRole('button', { name: '圖層／設定', exact: true })
    await toggle.tap()
    const panel = page.locator('[data-compact-panel="settings"]')
    const search = panel.getByRole('searchbox', { name: '搜尋圖層' })
    const type = panel.getByRole('combobox', { name: '元件類型', exact: true })
    await type.selectOption('heading')
    await search.fill('活動標題')
    const result = panel.locator('[data-layer-result="activity-title"]')
    await result.tap()
    await expect(panel.getByRole('tab', { name: '內容', exact: true })).toBeFocused()
    const original = await storedPage(page, key)
    await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
    await panel.getByRole('tab', { name: '進階', exact: true }).tap()
    const name = '工作坊主標'
    await panel.getByRole('button', { name: '重新命名圖層' }).tap()
    const renameInput = panel.getByRole('textbox', { name: '圖層名稱', exact: true })
    await expect(renameInput).toBeFocused()
    await expect(renameInput).toHaveValue('活動標題')
    await renameInput.fill(name)
    await panel.getByRole('button', { name: '套用', exact: true }).tap()
    await expect(panel.locator('.sigil-inspector-head')).toHaveText(name)
    await panel.getByRole('tab', { name: '內容', exact: true }).tap()
    const title = '冬日版畫工作坊'
    await panel.getByRole('textbox', { name: '內容', exact: true }).fill(title)
    await panel.getByRole('button', { name: '圖層', exact: true }).tap()
    await expect(search).toHaveValue('活動標題')
    await expect(type).toHaveValue('heading')
    await expect(search).toBeFocused()
    await expect(panel.getByText('找不到符合的圖層', { exact: true })).toBeVisible()
    await search.fill(name)
    await expect(result).toBeVisible()
    await result.tap()
    await expect(panel.getByRole('textbox', { name: '內容', exact: true })).toHaveValue(title)
    await panel.getByRole('button', { name: '關閉面板' }).tap()
    await expect(toggle).toBeFocused()
    expect((await storedPage(page, key)).revision).toBe(original.revision)
    await savePage(page, key)
    const saved = await storedPage(page, key)
    expect(saved.revision).toBe(original.revision + 1)
    expect(documentNode(saved.doc, 'activity-title')).toEqual({
      ...documentNode(original.doc, 'activity-title'),
      name,
      content: title,
    })
    await page.reload()
    await expect(canvasNode(page, 'activity-title')).toHaveText(title)
    await toggle.tap()
    await expect(panel.getByRole('treeitem', { name, exact: true })).toBeVisible()
  })

  test('從畫布點選標題直接編輯，預覽與重新載入保留修改', async ({ page }) => {
    const key = 'e2e-touch-selection'
    await createActivity(page, key)
    const editor = page.locator('.sigil-app')
    await expect(editor).toHaveAttribute('data-layout', 'compact')
    const more = editor.getByRole('button', { name: '更多工具', exact: true })
    await expect(more).toHaveAttribute('aria-expanded', 'false')
    await expect(canvasNode(page, 'activity-root')).toHaveCSS('padding-left', '12px')
    const title = canvasNode(page, 'activity-title')
    await expect(title).toBeInViewport()
    const titleBox = (await title.boundingBox())!
    await page.touchscreen.tap(titleBox.x + titleBox.width / 2, titleBox.y + titleBox.height / 2)
    const editTitle = editor.getByRole('button', { name: '編輯 活動標題', exact: true })
    await expect(editTitle).toBeInViewport({ ratio: 1 })
    await editTitle.tap()
    const panel = editor.locator('[data-compact-panel="settings"]')
    const text = panel.getByRole('textbox', { name: '內容', exact: true })
    await expect(text).toBeFocused()
    await expect(text).toBeInViewport({ ratio: 1 })
    await expect(panel.getByRole('tree')).toHaveCount(0)
    await text.fill('週末版畫體驗')
    await panel.getByRole('button', { name: '關閉面板', exact: true }).tap()
    await expect(editTitle).toBeFocused()

    await savePage(page, key)
    await expect(page).toHaveTitle('週末版畫體驗 — Sigil')
    await editor.getByRole('button', { name: '預覽', exact: true }).tap()
    await expect(editTitle).toBeHidden()
    await expect(title).toHaveText('週末版畫體驗')
    await editor.getByRole('button', { name: '編輯', exact: true }).tap()
    await more.tap()
    await expect(editor.getByRole('button', { name: '手機', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(editor.getByRole('button', { name: '匯出', exact: true })).toBeVisible()
    await more.tap()
    await page.reload()
    await expect(title).toHaveText('週末版畫體驗')
    expect(
      await page.locator('html').evaluate((root) => ({
        width: root.scrollWidth - root.clientWidth,
        height: root.scrollHeight - root.clientHeight,
      })),
    ).toEqual({ width: 0, height: 0 })
  })
})

test('從編輯歷程選擇版本，Laravel 重開與離線檔只保留確認的內容和樣式', async ({
  page,
  browser,
}, info) => {
  const key = 'history-workshop'
  const retainedTitle = '冬季版畫工作坊加開場'
  const discardedLabel = '暫定報名按鈕'
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const before = await storedPage(page, key)
  const history = page.getByRole('button', { name: '編輯歷程', exact: true })
  const dialog = page.getByRole('dialog', { name: '編輯歷程', exact: true })
  const inspector = page.locator('.sigil-inspector')
  const section = canvasNode(page, 'activity-info')
  const originalColor = await section.evaluate((el) => getComputedStyle(el).color)
  await editTitle(page, retainedTitle)
  await history.press('Enter')
  await expect(dialog.getByRole('option', { name: new RegExp(retainedTitle) })).toHaveAttribute(
    'aria-current',
    'step',
  )
  await page.keyboard.press('Escape')

  await selectLayer(page, '主要行動', ['活動頁', '主視覺', '活動簡介'])
  const cta = page
    .frameLocator('iframe[title="編輯畫布"]')
    .getByRole('link', { name: '查看活動資訊', exact: true })
  const ctaId = (await cta.getAttribute('data-sigil-id'))!
  await inspector.getByRole('textbox', { name: '內容', exact: true }).fill(discardedLabel)
  await expect(canvasNode(page, ctaId)).toHaveText(discardedLabel)
  await selectLayer(page, '活動資訊', ['活動頁'])
  await inspector.getByRole('tab', { name: '樣式', exact: true }).click()
  await inspector.getByRole('button', { name: '文字', exact: true }).click()
  const color = inspector.getByRole('textbox', { name: '文字顏色', exact: true })
  await color.fill('#943378')
  await color.press('Enter')
  await expect(section).toHaveCSS('color', 'rgb(148, 51, 120)')

  await history.press('Enter')
  await expect(dialog.getByRole('option')).toHaveCount(4)
  const stepsBeforeJump = await dialog.getByRole('option').allTextContents()
  const retainedStep = dialog.getByRole('option', { name: new RegExp(retainedTitle) })
  await expect(retainedStep).not.toContainText('已儲存')
  await retainedStep.click()
  await expect(canvasNode(page, ctaId)).toHaveText(discardedLabel)
  await expect(section).toHaveCSS('color', 'rgb(148, 51, 120)')
  await dialog.getByRole('button', { name: '回到這一步', exact: true }).press('Enter')
  await expect(history).toBeFocused()
  await expect(cta).toBeVisible()
  await expect(section).toHaveCSS('color', originalColor)
  await expect(page.getByRole('button', { name: '重做', exact: true })).toBeEnabled()
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(before.revision + 1)
  const expected = structuredClone(before.doc)
  documentNode(expected, 'activity-title').content = retainedTitle
  expect(saved.doc).toEqual(expected)

  await history.press('Enter')
  await expect(retainedStep).toContainText('已儲存')
  await expect(retainedStep).toHaveAttribute('aria-current', 'step')
  const savedStepLabel = await retainedStep.innerText()
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(canvasNode(page, 'activity-title')).toHaveText(retainedTitle)
  await expect(cta).toBeVisible()
  await expect(section).toHaveCSS('color', originalColor)
  await history.press('Enter')
  await expect(dialog.getByRole('option')).toHaveCount(1)
  await expect(dialog.getByRole('option', { name: /開啟文件/ })).toHaveAttribute(
    'aria-current',
    'step',
  )
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: '復原', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '重做', exact: true })).toBeDisabled()

  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('history-workshop.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  const outgoing: string[] = []
  try {
    await reader.route(/^https?:/, (route) => {
      outgoing.push(route.request().url())
      return route.abort()
    })
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    await expect(offline.getByRole('heading', { name: retainedTitle, exact: true })).toBeVisible()
    await expect(offline.getByRole('link', { name: '查看活動資訊', exact: true })).toHaveAttribute(
      'href',
      '#event-info',
    )
    await expect(offline.getByText(discardedLabel, { exact: true })).toHaveCount(0)
    await expect(offline.locator('#event-info')).toHaveCSS('color', originalColor)
    await expect(offline.locator('[data-history-id], [data-sigil-id]')).toHaveCount(0)
    expect(outgoing).toEqual([])
    expect(errors).toEqual([])
    await info.attach('stored-history', {
      contentType: 'application/json',
      body: JSON.stringify({
        revision: saved.revision,
        retainedTitle,
        originalColor,
        stepsBeforeJump,
        savedStepLabel,
        stepsAfterReload: 1,
        outgoingRequests: outgoing.length,
      }),
    })
  } finally {
    await reader.close()
  }
})

test('在畫布改搜尋到的第二處文字，Laravel 與離線頁保留同段連結和粗體', async ({
  page,
  browser,
}, info) => {
  const key = 'edit-found-text-' + info.project.name
  await createActivity(page, key)
  const doc = workshopRegistration()
  const instructions = documentNode(doc, 'instructions')
  instructions.content = '🎨 首場報名、加場報名請看'
  const csrf = await page.locator('meta[name="csrf-token"]').getAttribute('content')
  const seeded = await page.request.put('/sigil/pages/' + key, {
    headers: { 'X-CSRF-TOKEN': csrf! },
    data: { baseRevision: 1, doc },
  })
  expect(seeded.status()).toBe(200)
  await page.reload()
  const toolbar = page.locator('.sigil-topbar')
  await page.getByRole('button', { name: '尋找與取代', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '尋找與取代', exact: true })
  await dialog.getByRole('searchbox', { name: '尋找文字', exact: true }).fill('報名')
  const occurrences = dialog.getByRole('option', { name: /報名說明/ })
  await expect(occurrences).toHaveCount(2)
  await occurrences.nth(1).click()
  await dialog.getByRole('button', { name: '在畫布編輯', exact: true }).click()
  const paragraph = canvasNode(page, 'instructions')
  await expect(dialog).toBeHidden()
  await expect
    .poll(() =>
      paragraph.evaluate((el) => {
        const selection = el.ownerDocument.getSelection()
        return [selection?.toString(), selection?.getRangeAt(0).startOffset]
      }),
    )
    .toEqual(['報名', instructions.content.lastIndexOf('報名')])
  await expect(toolbar.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await page.keyboard.insertText('候補')
  await savePage(page, key)
  instructions.content = '🎨 首場報名、加場候補請看'
  expect(await storedPage(page, key)).toEqual({ revision: 3, doc })
  await page.reload()
  const sentence = instructions.content + '參加須知（週五截止）'
  await expect(paragraph).toHaveText(sentence)
  await toolbar.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('found-text.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    const saved = offline.locator('p').filter({ hasText: '加場候補' })
    await expect(saved).toHaveText(sentence)
    await expect(saved.locator('strong')).toHaveText('（週五截止）')
    await expect(saved.locator('[contenteditable]')).toHaveCount(0)
    await saved.getByRole('link', { name: '參加須知', exact: true }).click()
    await expect(offline.locator(':target')).toHaveAttribute('id', 'terms')
  } finally {
    await reader.close()
  }
})

test('逐筆校稿後返回搜尋結果，Laravel 存檔重開保留兩處不同的修改', async ({ page }) => {
  const key = 'proofread-in-context'
  await createActivity(page, key)
  const before = await storedPage(page, key)
  const canvas = page.frameLocator('iframe[title="編輯畫布"]')
  const link = canvas.getByRole('link', { name: '查看活動資訊', exact: true })
  const heading = canvas.getByRole('heading', { name: '活動資訊', exact: true })
  const linkId = (await link.getAttribute('data-sigil-id'))!
  const headingId = (await heading.getAttribute('data-sigil-id'))!
  const dialog = page.getByRole('dialog', { name: '尋找與取代' })
  const list = dialog.getByRole('listbox')
  const back = page.getByRole('button', { name: '返回搜尋結果', exact: true })
  await page.getByRole('button', { name: '尋找與取代', exact: true }).click()
  await dialog.getByRole('searchbox').fill('活動資訊')
  await expect(list.getByRole('option')).toHaveCount(2)
  await list.press('F2')
  await page.keyboard.insertText('各場說明')
  await back.click()
  await expect(list).toBeFocused()
  await expect(list.getByRole('option', { selected: true })).toHaveCount(1)
  await expect(list.getByRole('option')).toHaveCount(1)
  await list.press('F2')
  await page.keyboard.insertText('場次時刻表')
  await page.keyboard.press('F2')
  await expect(dialog.getByText('找不到相符文字', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  await savePage(page, key)
  const expected = structuredClone(before.doc)
  documentNode(expected, linkId).content = '查看各場說明'
  documentNode(expected, headingId).content = '場次時刻表'
  expect(await storedPage(page, key)).toEqual({ revision: before.revision + 1, doc: expected })
  await page.reload()
  await expect(canvasNode(page, linkId)).toHaveText('查看各場說明')
  await expect(canvasNode(page, headingId)).toHaveText('場次時刻表')
})

test('尋找與取代活動文案，Laravel 重開與離線下載保留原連結、樣式和照片', async ({
  page,
  browser,
}, info) => {
  const key = 'workshop-page-text'
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const before = await storedPage(page, key)
  const original = '活動資訊',
    replacement = '工作坊場次'
  const canvas = page.frameLocator('iframe[title="編輯畫布"]')
  const link = canvas.getByRole('link', { name: '查看' + original, exact: true })
  const heading = canvas.getByRole('heading', { name: original, level: 2, exact: true })
  const linkId = (await link.getAttribute('data-sigil-id'))!
  const headingId = (await heading.getAttribute('data-sigil-id'))!
  const href = (await link.getAttribute('href'))!
  const background = await link.evaluate((el) => getComputedStyle(el).backgroundColor)
  const headingSize = await heading.evaluate((el) => getComputedStyle(el).fontSize)
  const imageAlt = documentNode(before.doc, 'activity-image').attributes!.alt!
  const revisedLink = canvas.getByRole('link', { name: '查看' + replacement, exact: true })
  const revisedHeading = canvas.getByRole('heading', { name: replacement, level: 2, exact: true })
  const open = page.getByRole('button', { name: '尋找與取代', exact: true })
  await open.press('Enter')
  const dialog = page.getByRole('dialog', { name: '尋找與取代', exact: true })
  await dialog.getByRole('searchbox', { name: '尋找文字', exact: true }).fill(original)
  await expect(dialog.getByRole('option')).toHaveCount(2)
  await dialog.getByRole('textbox', { name: '取代為', exact: true }).fill(replacement)
  await dialog.getByRole('button', { name: '全部取代', exact: true }).press('Enter')
  const confirm = dialog.getByRole('button', { name: '確認取代 2 處', exact: true })
  await expect(confirm).toBeVisible()
  await expect(link).toHaveCount(1)
  await expect(heading).toHaveCount(1)
  await confirm.press('Enter')
  await expect(revisedHeading).toHaveAttribute('data-sigil-id', headingId)
  await expect(revisedLink).toHaveAttribute('data-sigil-id', linkId)
  await page.keyboard.press('Escape')
  const undo = page.getByRole('button', { name: '復原', exact: true })
  await undo.press('Enter')
  await expect(link).toHaveCount(1)
  await expect(heading).toHaveCount(1)
  await expect(undo).toBeDisabled()
  await page.getByRole('button', { name: '重做', exact: true }).press('Enter')
  await savePage(page, key)
  const stored = await storedPage(page, key)
  const expected = structuredClone(before.doc)
  documentNode(expected, headingId).content = replacement
  documentNode(expected, linkId).content = '查看' + replacement
  expect(stored.revision).toBe(before.revision + 1)
  expect(stored.doc).toEqual(expected)
  await page.reload()
  await expect(revisedHeading).toHaveCSS('font-size', headingSize)
  await expect(revisedLink).toHaveAttribute('href', href)
  await expect(revisedLink).toHaveCSS('background-color', background)
  await expect(undo).toBeDisabled()

  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('page-text-workshop.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  const requests: string[] = []
  try {
    await reader.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    const offlineLink = offline.getByRole('link', { name: '查看' + replacement, exact: true })
    await expect(offlineLink).toHaveAttribute('href', href)
    await expect(offlineLink).toHaveCSS('background-color', background)
    await expect(
      offline.getByRole('heading', { name: replacement, level: 2, exact: true }),
    ).toHaveCSS('font-size', headingSize)
    await expect(offline.getByText(original, { exact: true })).toHaveCount(0)
    const image = offline.getByRole('img', { name: imageAlt, exact: true })
    await expect(image).toHaveAttribute('src', /^data:image\/webp;base64,/)
    const photo = await readWorkshopPhoto(image)
    await expect(offline.locator('script,[data-sigil-id]')).toHaveCount(0)
    await offlineLink.click()
    await expect(offline.locator(':target')).toHaveAttribute('id', href.slice(1))
    expect(requests).toEqual([])
    expect(errors).toEqual([])
    await info.attach('page-text-laravel', {
      contentType: 'application/json',
      body: JSON.stringify({
        revision: stored.revision,
        updatedNodeIds: [headingId, linkId],
        heading: replacement,
        link: await offlineLink.innerText(),
        href,
        headingSize,
        background,
        imageAlt,
        photo,
        offlineFragment: new URL(offline.url()).hash,
        outgoingRequests: requests.length,
      }),
    })
  } finally {
    await reader.close()
  }
})

test('從最近選取找回先前分支的活動地點，Laravel 只儲存該段修改', async ({
  page,
  browser,
}, info) => {
  const key = 'recent-workshop-location'
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const initial = await storedPage(page, key)
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  const selected = frame.locator('[data-sigil-selected="1"]')
  const back = page.getByRole('button', { name: '上一個選取', exact: true })
  await selectLayer(page, '活動標題', ['活動頁', '主視覺', '活動簡介'])
  await selectLayer(page, '主要行動')
  await selectLayer(page, '活動地點', ['活動資訊'])
  const locationId = (await selected.getAttribute('data-sigil-id'))!
  await back.click()
  await expect(selected).toHaveText('查看活動資訊')
  await selectLayer(page, '工具問題', ['常見問題'])
  await expect(page.getByRole('button', { name: '下一個選取', exact: true })).toBeDisabled()

  await page.getByRole('button', { name: '搜尋指令', exact: true }).click()
  const command = page.getByRole('combobox', { name: '搜尋指令' })
  await command.fill('最近選取')
  await command.press('Enter')
  const dialog = page.getByRole('dialog', { name: '最近選取', exact: true })
  const query = dialog.getByLabel('搜尋最近選取', { exact: true })
  await expect(query).toBeFocused()
  await query.fill('活動資訊')
  await expect(dialog.getByRole('option')).toHaveCount(1)
  await expect(dialog.getByRole('option')).toContainText('活動地點')
  await query.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(selected).toHaveAttribute('data-sigil-id', locationId)
  await expect(page.getByRole('button', { name: '復原', exact: true })).toBeDisabled()

  const replacement = '地點｜城南版畫教室二樓'
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(replacement)
  await expect(selected).toHaveText(replacement)
  await back.click()
  await expect(selected).toHaveText('需要自備工具嗎？')
  expect(await storedPage(page, key)).toEqual(initial)
  await savePage(page, key)
  const expected = structuredClone(initial.doc)
  documentNode(expected, locationId).content = replacement
  const saved = await storedPage(page, key)
  expect(saved).toEqual({ revision: initial.revision + 1, doc: expected })
  await page.reload()
  await expect(canvasNode(page, locationId)).toHaveText(replacement)
  await expect(page.getByRole('button', { name: '最近選取', exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('workshop-location.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  const networkRequests: string[] = []
  try {
    await reader.route(/^https?:/, (route) => {
      networkRequests.push(route.request().url())
      return route.abort()
    })
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    await reader.setOffline(true)
    await offline.getByRole('link', { name: '查看活動資訊', exact: true }).click()
    await expect(offline.locator(':target')).toHaveAttribute('id', 'event-info')
    expect(networkRequests).toEqual([])
    await expect(
      offline.locator('#event-info').getByText(replacement, { exact: true }),
    ).toBeVisible()
    await expect(offline.getByText('需要自備工具嗎？', { exact: true })).toBeVisible()
    await info.attach('recent-workshop-location', {
      contentType: 'application/json',
      body: JSON.stringify({
        locationId,
        before: initial.revision,
        saved: saved.revision,
        offlineRequests: networkRequests.length,
        offlineFragment: new URL(offline.url()).hash,
        exportedLocation: await offline.getByText(replacement, { exact: true }).innerText(),
      }),
    })
  } finally {
    await reader.close()
  }
  expect(errors).toEqual([])
})

test('限定容器後只改晚場報名卡，Laravel 重開與離線連結保留兩場各自的內容', async ({
  page,
  browser,
}, info) => {
  const key = 'scope-registration-cards'
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const original = structuredClone(registrationCardPage)
  const evening = documentNode(original, 'destination')
  evening.name = '報名卡'
  const title = documentNode(original, 'evening-title')
  title.name = '報名標題'
  title.content = '報名須知'
  title.attributes = { id: 'evening-terms' }
  evening.children!.push({
    ...documentNode(original, 'card-link'),
    id: 'evening-link',
    attributes: { href: '#evening-terms' },
  })
  const csrf = (await page.locator('meta[name="csrf-token"]').getAttribute('content'))!
  const seed = await page.request.put('/sigil/pages/' + key, {
    headers: { 'X-CSRF-TOKEN': csrf },
    data: { baseRevision: 1, doc: original },
  })
  expect(seed.status()).toBe(200)
  await page.reload()
  const search = page.getByRole('searchbox', { name: '搜尋圖層' })
  const results = page.locator('[data-layer-result]')
  await search.fill('閱讀本卡須知')
  await expect(results).toHaveCount(2)
  await search.press('Escape')
  const eveningHeading = canvasNode(page, 'evening-title')
  await eveningHeading.scrollIntoViewIfNeeded()
  const headingBox = (await eveningHeading.boundingBox())!
  await page.mouse.click(headingBox.x + headingBox.width / 2, headingBox.y + headingBox.height / 2)
  await expect(eveningHeading).toHaveAttribute('data-sigil-selected', '1')
  await page.getByRole('button', { name: '搜尋指令', exact: true }).click()
  const command = page.getByRole('combobox', { name: '搜尋指令' })
  await command.fill('搜尋此容器')
  await command.press('Enter')
  await expect(search).toBeFocused()
  const scopeName = page.locator('.sigil-layer-search-scope-name')
  await expect(scopeName).toHaveText('搜尋範圍：報名卡 (2/2)')
  await expect(scopeName.getByText('(2/2)', { exact: true })).toBeInViewport()
  const scope = await scopeName.innerText()
  await search.fill('閱讀本卡須知')
  await page.getByRole('combobox', { name: '元件類型', exact: true }).selectOption('link')
  await expect(results).toHaveCount(1)
  await expect(results).toHaveAttribute('data-layer-result', 'evening-link')
  await search.press('ArrowDown')
  await expect(canvasNode(page, 'evening-link')).toHaveAttribute('data-sigil-layer-preview', '')
  await expect(canvasNode(page, 'evening-title')).toHaveAttribute('data-sigil-selected', '1')
  await results.press('Enter')
  await expect(canvasNode(page, 'evening-link')).toHaveAttribute('data-sigil-selected', '1')
  await page
    .getByRole('toolbar', { name: '元件操作' })
    .getByRole('button', { name: '在圖層中顯示', exact: true })
    .click()
  const revealed = page.locator('[role="treeitem"][data-layer-id="evening-link"]')
  await expect(revealed).toBeFocused()
  await expect(revealed).toBeInViewport({ ratio: 1 })
  const revealedLayer = await revealed.getAttribute('data-layer-id')
  await revealed.press('ArrowLeft')
  const cardRow = page.locator('[role="treeitem"][data-layer-id="destination"]')
  await expect(cardRow).toBeFocused()
  await expect(canvasNode(page, 'evening-link')).toHaveAttribute('data-sigil-selected', '1')
  await cardRow.press('Escape')
  await expect(results).toBeFocused()
  await expect(results).toHaveAttribute('data-layer-result', 'evening-link')
  await expect(search).toHaveValue('閱讀本卡須知')
  await expect(scopeName).toHaveText('搜尋範圍：報名卡 (2/2)')
  const save = page.getByRole('button', { name: '存檔', exact: true })
  const undo = page.getByRole('button', { name: '復原', exact: true })
  await expect(undo).toBeDisabled()
  await expect(save).toBeDisabled()
  expect(await storedPage(page, key)).toEqual({ revision: 2, doc: original })
  const label = '閱讀晚場報名須知'
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(label)
  await expect(canvasNode(page, 'evening-link')).toHaveText(label)
  await expect(canvasNode(page, 'card-link')).toHaveText('閱讀本卡須知')
  const morningLink = canvasNode(page, 'card-link')
  await morningLink.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const morningBox = (await morningLink.boundingBox())!
  await page.mouse.click(morningBox.x + morningBox.width / 2, morningBox.y + morningBox.height / 2)
  await expect(morningLink).toHaveAttribute('data-sigil-selected', '1')
  const address = page.locator('.sigil-inspector').getByRole('textbox', { name: '連結網址' })
  await expect(address).toHaveValue('#terms')
  const back = page.getByRole('button', { name: '上一個選取', exact: true })
  const forward = page.getByRole('button', { name: '下一個選取', exact: true })
  await page.getByRole('button', { name: '搜尋指令', exact: true }).click()
  await command.fill('上一個選取')
  await command.press('Enter')
  await expect(canvasNode(page, 'evening-link')).toHaveAttribute('data-sigil-selected', '1')
  await expect(address).toHaveValue('#evening-terms')
  const selectedLinks = [(await canvasNode(page, 'evening-link').getAttribute('data-sigil-id'))!]
  for (const [control, target, href] of [
    [forward, 'card-link', '#terms'],
    [back, 'evening-link', '#evening-terms'],
  ] as const) {
    await control.click()
    const link = canvasNode(page, target)
    await expect(link).toHaveAttribute('data-sigil-selected', '1')
    await expect(address).toHaveValue(href)
    selectedLinks.push((await link.getAttribute('data-sigil-id'))!)
  }
  await expect(canvasNode(page, 'evening-link')).toHaveText(label)
  await expect(undo).toBeEnabled()
  await expect(save).toBeEnabled()
  expect(await storedPage(page, key)).toEqual({ revision: 2, doc: original })
  await savePage(page, key)
  const expected = structuredClone(original)
  documentNode(expected, 'evening-link').content = label
  expect(await storedPage(page, key)).toEqual({ revision: 3, doc: expected })
  await page.reload()
  await expect(canvasNode(page, 'evening-link')).toHaveText(label)
  await expect(canvasNode(page, 'card-link')).toHaveText('閱讀本卡須知')

  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('scoped-registration-cards.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    await reader.route(/^https?:/, (route) => route.abort())
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    await reader.setOffline(true)
    for (const [name, target] of [
      ['閱讀本卡須知', 'terms'],
      [label, 'evening-terms'],
    ] as const) {
      const link = offline.getByRole('link', { name, exact: true })
      await expect(link).toHaveAttribute('href', '#' + target)
      await link.click()
      await expect(offline.locator(':target')).toHaveAttribute('id', target)
    }
  } finally {
    await reader.close()
  }
  expect(errors).toEqual([])
  await info.attach('scope-registration-cards', {
    contentType: 'application/json',
    body: JSON.stringify({
      wholePageMatches: 2,
      scope,
      scopedMatches: ['evening-link'],
      revealedLayer,
      selectedLinks,
      savedRevision: 3,
      changedContent: label,
      offlineTargets: ['#terms', '#evening-terms'],
    }),
  })
})

test('複製到指定位置後 Laravel 保留兩張報名卡，離線連結各自跳到本卡標題', async ({
  page,
  browser,
}, info) => {
  const key = 'copy-registration-card'
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const csrf = (await page.locator('meta[name="csrf-token"]').getAttribute('content'))!
  const seed = await page.request.put(`/sigil/pages/${key}`, {
    headers: { 'X-CSRF-TOKEN': csrf },
    data: { baseRevision: 1, doc: registrationCardPage },
  })
  expect(seed.status()).toBe(200)
  await page.reload()
  await selectLayer(page, '報名卡', ['工作坊場次'])
  await page
    .getByRole('toolbar', { name: '元件操作' })
    .getByRole('button', { name: '移動元件', exact: true })
    .press('Enter')
  await page
    .getByRole('dialog', { name: '移動元件' })
    .getByRole('radio', { name: '建立副本', exact: true })
    .check()
  const dialog = page.getByRole('dialog', { name: '複製到指定位置', exact: true })
  await dialog.getByRole('searchbox', { name: '搜尋目的地' }).fill('晚場')
  await dialog.getByRole('combobox', { name: '目的地', exact: true }).selectOption('destination')
  await dialog.getByRole('combobox', { name: '插入位置' }).selectOption('before')
  await dialog.getByRole('combobox', { name: '放在這個元件之前' }).selectOption('evening-note')
  await dialog.getByRole('button', { name: '建立副本', exact: true }).press('Enter')
  const copy = canvasNode(page, 'destination').locator('article')
  await expect(copy).toHaveAttribute('data-sigil-selected', '1')
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(3)
  const destination = documentNode(saved.doc, 'destination')
  const copied = destination.children![1]!
  const expected = structuredClone(registrationCardPage)
  const original = documentNode(expected, 'card')
  const expectedCopy = structuredClone(original)
  const newIds = [copied.id, ...copied.children!.map((child) => child.id)]
  expect(
    new Set([original.id, ...original.children!.map((child) => child.id), ...newIds]).size,
  ).toBe(6)
  expectedCopy.id = copied.id
  expectedCopy.attributes!.id = 'workshop-card-copy'
  expectedCopy.children![0]!.id = newIds[1]!
  expectedCopy.children![0]!.attributes!.id = 'terms-copy'
  expectedCopy.children![1]!.id = newIds[2]!
  expectedCopy.children![1]!.attributes!.href = '#terms-copy'
  documentNode(expected, 'destination').children!.splice(1, 0, expectedCopy)
  expect(saved.doc).toEqual(expected)
  await page.reload()
  await expect(copy).toHaveAttribute('data-sigil-id', copied.id)
  await expect(copy.getByRole('heading', { level: 2 })).toHaveAttribute('id', 'terms-copy')
  await expect(copy.getByRole('link')).toHaveAttribute('href', '#terms-copy')
  await expect(canvasNode(page, 'card').getByRole('link')).toHaveAttribute('href', '#terms')
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('copied-registration-card.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  const requests: string[] = []
  try {
    await reader.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    const articles = offline.locator('article')
    await expect(articles).toHaveCount(2)
    await expect(offline.locator('#evening > *')).toHaveText([
      '晚場工作坊',
      '報名須知閱讀本卡須知',
      '請提早入場。',
    ])
    for (const [id, fragment] of [
      ['workshop-card', 'terms'],
      ['workshop-card-copy', 'terms-copy'],
    ] as const) {
      const card = offline.locator('#' + id)
      await expect(card).toHaveCSS('background-color', 'rgb(238, 242, 255)')
      const link = card.getByRole('link', { name: '閱讀本卡須知', exact: true })
      if (id === 'workshop-card') {
        await offline.keyboard.press('Tab')
        await expect(link).toBeFocused()
        await offline.keyboard.press('Enter')
      } else await link.click()
      await expect(card.locator('h2:target')).toHaveAttribute('id', fragment)
    }
    await offline.setViewportSize({ width: 375, height: 812 })
    await expect(articles.nth(1)).toHaveCSS('padding', '12px')
    await expect(offline.locator('script,[data-sigil-id]')).toHaveCount(0)
    expect(requests).toEqual([])
    expect(errors).toEqual([])
    await info.attach('copy-destination-laravel', {
      contentType: 'application/json',
      body: JSON.stringify({
        revision: saved.revision,
        newIds,
        destinationOrder: destination.children!.map((child) => child.id),
        fragments: ['#terms', '#terms-copy'],
        narrowPadding: await articles.nth(1).evaluate((el) => getComputedStyle(el).padding),
        outgoingRequests: requests.length,
      }),
    })
  } finally {
    await reader.close()
  }
})

test('組成容器後 Laravel 保留元件識別碼，離線成品可從主視覺連到活動資訊', async ({
  page,
  browser,
}, info) => {
  const key = 'group-activity-information'
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const original = (await storedPage(page, key)).doc
  const initial = original.root.children!
  const name = '活動導覽'
  const dialog = page.getByRole('dialog', { name: '組成容器', exact: true })
  await selectLayer(page, '主視覺', ['活動頁'])
  await page
    .getByRole('toolbar', { name: '元件操作' })
    .getByRole('button', { name: '組成容器', exact: true })
    .press('Enter')
  await dialog.getByRole('textbox', { name: '容器名稱' }).fill(name)
  await dialog.getByRole('combobox', { name: '結束元件' }).selectOption('activity-info')
  await dialog.getByRole('combobox', { name: '容器排列' }).selectOption('row')
  await dialog.getByRole('button', { name: '建立容器' }).press('Enter')
  const hero = canvasNode(page, 'activity-hero')
  const grouped = hero.locator('..')
  await expect(grouped).toHaveAttribute('data-sigil-selected', '1')
  await expect(grouped).toHaveCSS('display', 'flex')
  await expect(grouped).toHaveCSS('flex-direction', 'row')
  await expect(grouped).toHaveCSS('flex-wrap', 'wrap')
  const id = (await grouped.getAttribute('data-sigil-id'))!
  const infoNode = canvasNode(page, 'activity-info')
  await expect(infoNode).toHaveAttribute('id', 'event-info')
  const title = '週末設計體驗'
  await selectLayer(page, '活動標題', ['活動頁', name, '主視覺', '活動簡介'])
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(title)
  await expect(hero.getByRole('heading', { name: title, exact: true })).toBeVisible()
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(2)
  const wrapper = documentNode(saved.doc, id)
  expect(wrapper).toMatchObject({
    type: 'section',
    name,
    style: { display: 'flex', 'flex-direction': 'row', 'flex-wrap': 'wrap' },
  })
  const expected = structuredClone(original)
  documentNode(expected, 'activity-title').content = title
  const children = expected.root.children!.splice(0, 2)
  expect(wrapper.children).toEqual(children)
  expected.root.children!.unshift({ ...wrapper, children })
  expect(saved.doc).toEqual(expected)
  await page.reload()
  await expect(grouped).toHaveAttribute('data-sigil-id', id)
  await expect(infoNode.locator('..')).toHaveAttribute('data-sigil-id', id)
  await expect(hero.getByRole('heading', { name: title })).toBeVisible()
  await expect(hero.getByRole('link')).toHaveAttribute('href', '#event-info')
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('grouped-activity.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  const requests: string[] = []
  try {
    await reader.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    const target = offline.locator('#event-info')
    const exportedGroup = target.locator('..')
    await expect(exportedGroup).toHaveCSS('display', 'flex')
    await expect(exportedGroup).toHaveCSS('flex-direction', 'row')
    await expect(exportedGroup).toHaveCSS('flex-wrap', 'wrap')
    await expect(exportedGroup.locator(':scope > *')).toHaveCount(2)
    const exportedHero = exportedGroup.locator(':scope > :first-child')
    await expect(exportedHero.getByRole('heading', { level: 1 })).toHaveText(title)
    const link = exportedHero.getByRole('link', { name: '查看活動資訊' })
    await expect(link).toHaveAttribute('href', '#event-info')
    await offline.keyboard.press('Tab')
    await expect(link).toBeFocused()
    await offline.keyboard.press('Enter')
    await expect(offline.locator(':target')).toHaveAttribute('id', 'event-info')
    await expect(
      exportedGroup.getByRole('heading', { name: '參加前的小提醒', exact: true }),
    ).toHaveCount(0)
    await expect(offline.getByRole('heading', { name: '參加前的小提醒', exact: true })).toHaveCount(
      1,
    )
    const image = exportedHero.getByRole('img')
    await expect(image).toHaveAttribute('src', /^data:image\/webp;base64,/)
    const photo = await readWorkshopPhoto(image)
    await expect(offline.locator('script,[data-sigil-id]')).toHaveCount(0)
    expect(requests).toEqual([])
    expect(errors).toEqual([])
    await info.attach('group-components-laravel', {
      contentType: 'application/json',
      body: JSON.stringify({
        revision: saved.revision,
        id,
        name,
        originalOrder: initial.map((node) => node.id),
        groupedIds: wrapper.children!.map((node) => node.id),
        offlineLayout: await exportedGroup.evaluate((el) => {
          const style = getComputedStyle(el)
          return { display: style.display, direction: style.flexDirection, wrap: style.flexWrap }
        }),
        title,
        offlineFragment: new URL(offline.url()).hash,
        photo,
        outgoingRequests: requests.length,
      }),
    })
  } finally {
    await reader.close()
  }
})

test('解除容器後 Laravel 可重開最新草稿，離線 HTML 保有子內容與原本的錨點', async ({
  page,
  browser,
}, info) => {
  const key = 'ungroup-activity-card'
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const initial = (await storedPage(page, key)).doc
  const dock = page.getByRole('toolbar', { name: '元件操作' })
  await selectLayer(page, '主視覺', ['活動頁'])
  await dock.getByRole('button', { name: '組成容器', exact: true }).press('Enter')
  const group = page.getByRole('dialog', { name: '組成容器', exact: true })
  await group.getByRole('textbox', { name: '容器名稱' }).fill('卡片')
  await group.getByRole('combobox', { name: '結束元件' }).selectOption('activity-info')
  await group.getByRole('combobox', { name: '容器排列' }).selectOption('row')
  await group.getByRole('button', { name: '建立容器' }).press('Enter')
  const hero = canvasNode(page, 'activity-hero')
  const wrapperId = (await hero.locator('..').getAttribute('data-sigil-id'))!
  const revised = '查看此場次報名資訊'
  await selectLayer(page, '主要行動', ['活動頁', '卡片', '主視覺', '活動簡介'])
  await dock.getByRole('button', { name: '編輯文字', exact: true }).press('Enter')
  const link = hero.getByRole('link')
  await hero.getByRole('textbox').fill(revised)
  await page
    .getByRole('group', { name: '正在編輯文字' })
    .getByRole('button', { name: '完成編輯' })
    .press('Enter')
  await expect(link).toHaveText(revised)
  const linkId = (await link.getAttribute('data-sigil-id'))!
  await savePage(page, key)
  const grouped = await storedPage(page, key)
  expect(grouped.revision).toBe(2)
  expect(documentNode(grouped.doc, wrapperId).name).toBe('卡片')
  await page.reload()
  await expect(hero.locator('..')).toHaveAttribute('data-sigil-id', wrapperId)
  await selectLayer(page, '卡片', ['活動頁'])
  await dock.getByRole('button', { name: '解除容器', exact: true }).press('Enter')
  const ungroup = page.getByRole('dialog', { name: '解除容器', exact: true })
  await expect(ungroup.getByRole('button', { name: '取消' })).toBeFocused()
  await expect(ungroup.locator('.sigil-ungroup-impact')).toContainText('水平排列')
  await ungroup.getByRole('button', { name: '解除容器', exact: true }).press('Enter')
  await expect(hero).toHaveAttribute('data-sigil-selected', '1')
  await expect(canvasNode(page, wrapperId)).toHaveCount(0)
  await expect(hero.locator('..')).toHaveAttribute('data-sigil-id', 'activity-root')
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(3)
  const expected = structuredClone(initial)
  documentNode(expected, linkId).content = revised
  expect(saved.doc).toEqual(expected)
  await page.reload()
  await expect(link).toHaveText(revised)
  await expect(link).toHaveAttribute('href', '#event-info')
  await expect(hero.locator('..')).toHaveAttribute('data-sigil-id', 'activity-root')
  await expect(canvasNode(page, 'activity-info').locator('..')).toHaveAttribute(
    'data-sigil-id',
    'activity-root',
  )
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('ungrouped-activity.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  const requests: string[] = []
  try {
    await reader.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    const target = offline.locator('#event-info')
    const sections = target.locator('..').locator(':scope > *')
    await expect(sections).toHaveCount(3)
    await expect(sections.nth(1)).toHaveAttribute('id', 'event-info')
    await expect(
      sections.nth(2).getByRole('heading', { name: '參加前的小提醒', exact: true }),
    ).toBeVisible()
    const exportedLink = sections.first().getByRole('link', { name: revised, exact: true })
    await expect(exportedLink).toHaveAttribute('href', '#event-info')
    await offline.keyboard.press('Tab')
    await expect(exportedLink).toBeFocused()
    await offline.keyboard.press('Enter')
    await expect(offline.locator(':target')).toHaveAttribute('id', 'event-info')
    const photo = await readWorkshopPhoto(sections.first().getByRole('img'))
    await expect(offline.locator('script,[data-sigil-id]')).toHaveCount(0)
    expect(requests).toEqual([])
    expect(errors).toEqual([])
    await info.attach('ungroup-laravel', {
      contentType: 'application/json',
      body: JSON.stringify({
        beforeRevision: grouped.revision,
        afterRevision: saved.revision,
        wrapperId,
        rootOrder: saved.doc.root.children!.map((child) => child.id),
        linkId,
        revised,
        fragment: new URL(offline.url()).hash,
        photo,
        outgoingRequests: requests.length,
      }),
    })
  } finally {
    await reader.close()
  }
})

test('全頁圖片替代文字修正後直接下載，Laravel 重開與離線圖片連結保有各自名稱', async ({
  page,
  browser,
}, info) => {
  const key = 'review-workshop-image-alt'
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const template = (await storedPage(page, key)).doc
  const src = documentNode(template, 'activity-image').attributes!.src!
  const original = imagesForReview(src)
  const csrf = (await page.locator('meta[name="csrf-token"]').getAttribute('content'))!
  const seed = await page.request.put(`/sigil/pages/${key}`, {
    headers: { 'X-CSRF-TOKEN': csrf },
    data: { baseRevision: 1, doc: original },
  })
  expect(seed.status()).toBe(200)
  await page.reload()
  const exp = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
  const inspect = exp.getByRole('button', { name: '圖片替代文字', exact: true })
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  await inspect.click()
  const audit = page.getByRole('dialog', { name: '圖片替代文字', exact: true })
  const list = audit.getByRole('listbox', { name: '頁面圖片', exact: true })
  const option = (id: string) => list.locator(`[data-image-id="${id}"]`)
  await audit.getByRole('combobox', { name: '圖片狀態', exact: true }).selectOption('all')
  await expect(list.getByRole('option')).toHaveCount(3)
  const decorative = audit.getByRole('button', { name: '標為裝飾圖片', exact: true })
  const alt = audit.getByRole('textbox', { name: '替代文字', exact: true })
  await option('poster').click()
  await expect(decorative).toBeDisabled()
  await alt.fill(posterDescription)
  await audit.getByRole('button', { name: '套用描述', exact: true }).click()
  await option('footer-photo').click()
  await decorative.click()
  await option('archive-photo').click()
  await expect(alt).toBeDisabled()
  await expect(alt).toHaveValue(archiveDescription)
  await audit.getByRole('button', { name: '完成', exact: true }).click()
  await expect(inspect).toBeFocused()
  expect(await exp.locator('textarea').inputValue()).toContain(posterDescription)
  const downloading = page.waitForEvent('download')
  await exp.getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('workshop-image-alt.html')
  await (await downloading).saveAs(file)
  await page.keyboard.press('Escape')
  await expect(exp).toBeHidden()
  await savePage(page, key)
  const stored = await storedPage(page, key)
  expect(stored.revision).toBe(3)
  const expected = structuredClone(original)
  documentNode(expected, 'poster').attributes!.alt = posterDescription
  documentNode(expected, 'footer-photo').attributes!.alt = ''
  expect(stored.doc).toEqual(expected)
  await page.reload()
  for (const [id, description] of [
    ['poster', posterDescription],
    ['footer-photo', ''],
    ['archive-photo', archiveDescription],
  ] as const)
    await expect(canvasNode(page, id)).toHaveAttribute('alt', description)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  const requests: string[] = []
  try {
    await reader.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    const poster = offline.getByRole('img', { name: posterDescription, exact: true })
    const footer = offline.locator('footer img')
    await expect(offline.locator('img')).toHaveCount(3)
    await expect(offline.getByRole('img')).toHaveCount(2)
    await expect(footer).toHaveAttribute('alt', '')
    await expect(offline.getByRole('img', { name: archiveDescription })).toHaveAttribute(
      'id',
      'archive-photo',
    )
    const data = await poster.getAttribute('src')
    expect(data).toMatch(/^data:image\/webp;base64,/)
    expect(await footer.getAttribute('src')).toBe(data)
    const photo = await readWorkshopPhoto(poster)
    const link = offline.getByRole('link', { name: posterDescription, exact: true })
    await expect(link).toHaveAttribute('href', '#details')
    await offline.keyboard.press('Tab')
    await expect(link).toBeFocused()
    await offline.keyboard.press('Enter')
    await expect(offline.locator(':target')).toHaveAttribute('id', 'details')
    expect(requests).toEqual([])
    expect(errors).toEqual([])
    await info.attach('page-image-alt-laravel', {
      contentType: 'application/json',
      body: JSON.stringify({
        revision: stored.revision,
        images: [
          ['poster', posterDescription],
          ['footer-photo', ''],
          ['archive-photo', archiveDescription],
        ],
        imagesExposed: await offline.getByRole('img').count(),
        photo,
        fragment: new URL(offline.url()).hash,
        outgoingRequests: requests.length,
      }),
    })
  } finally {
    await reader.close()
  }
})

test('Laravel 連續重新命名圖層，重開後兩張卡片保留新名稱且離線 HTML 不變', async ({
  page,
  browser,
}, info) => {
  const key = 'layer-names-only'
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const original = (await storedPage(page, key)).doc
  const exp = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
  const launch = page.getByRole('button', { name: '匯出', exact: true })
  await launch.click()
  const originalHTML = await exp.locator('textarea').inputValue()
  await page.keyboard.press('Escape')
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  const row = (name: string) => tree.getByRole('treeitem', { name, exact: true })
  await selectLayer(page, '主視覺', ['活動頁'])
  await row('主視覺').press('F2')
  const field = page.getByRole('textbox', { name: '圖層名稱', exact: true })
  await expect(field).toBeFocused()
  await field.fill('活動報名入口卡')
  await page.getByRole('button', { name: '套用並編輯下一個同層', exact: true }).press('Enter')
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('活動資訊')
  await field.fill('場次與交通卡')
  await field.press('Enter')
  await expect(row('場次與交通卡')).toBeFocused()
  await savePage(page, key)
  const stored = await storedPage(page, key)
  expect(stored.revision).toBe(2)
  const expected = structuredClone(original)
  documentNode(expected, 'activity-hero').name = '活動報名入口卡'
  documentNode(expected, 'activity-info').name = '場次與交通卡'
  expect(stored.doc).toEqual(expected)
  await page.reload()
  await selectLayer(page, '活動報名入口卡', ['活動頁'])
  await expect(row('場次與交通卡')).toBeVisible()
  const hero = canvasNode(page, 'activity-hero')
  await expect(hero.getByRole('heading', { level: 1 })).toHaveText('秋日設計工作坊')
  await expect(hero.getByRole('link', { name: '查看活動資訊', exact: true })).toHaveAttribute(
    'href',
    '#event-info',
  )
  await expect(canvasNode(page, 'activity-info')).toHaveAttribute('id', 'event-info')
  await launch.click()
  expect(await exp.locator('textarea').inputValue()).toBe(originalHTML)
  const downloading = page.waitForEvent('download')
  await exp.getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('renamed-activity-layers.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  const requests: string[] = []
  try {
    await reader.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    await expect(offline.getByRole('heading', { name: '秋日設計工作坊', level: 1 })).toBeVisible()
    const link = offline.getByRole('link', { name: '查看活動資訊', exact: true })
    await offline.keyboard.press('Tab')
    await expect(link).toBeFocused()
    await offline.keyboard.press('Enter')
    await expect(offline.locator(':target')).toHaveAttribute('id', 'event-info')
    await expect(
      offline.locator('#event-info').getByRole('heading', { name: '活動資訊' }),
    ).toBeVisible()
    expect(requests).toEqual([])
    expect(errors).toEqual([])
    await info.attach('layer-rename-laravel', {
      contentType: 'application/json',
      body: JSON.stringify({
        revision: stored.revision,
        changes: [
          ['activity-hero', '活動報名入口卡'],
          ['activity-info', '場次與交通卡'],
        ],
        previewExactlyMatchesOriginal: true,
        fragment: new URL(offline.url()).hash,
        outgoingRequests: requests.length,
      }),
    })
  } finally {
    await reader.close()
  }
})

compareDraft('同步捲動能在長議程對照同一場次並保留未儲存草稿', async ({ page }, info) => {
  const key = 'compare-linked-agenda'
  const errors = recordRuntimeErrors(page, key)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await createActivity(page, key)
  const initial = await storedPage(page, key)
  const sessions: ComponentNode[] = Array.from({ length: 12 }, (_, index) => ({
    id: 'session-' + index,
    type: 'text',
    tagName: 'h2',
    content: '版畫工作坊・第 ' + (index + 1) + ' 場',
    style: { height: '340px', margin: '0' },
    responsiveStyles: { mobile: { height: '540px' } },
  }))
  const csrf = (await page.locator('meta[name="csrf-token"]').getAttribute('content'))!
  const seed = await page.request.put('/sigil/pages/' + key, {
    headers: { 'X-CSRF-TOKEN': csrf },
    data: {
      baseRevision: initial.revision,
      doc: {
        ...initial.doc,
        root: { ...initial.doc.root, children: [...initial.doc.root.children!, ...sessions] },
      },
    },
  })
  expect(seed.status()).toBe(200)
  await page.reload()
  const saved = await storedPage(page, key)
  const title = '兩天的版畫工作坊'
  await editTitle(page, title)
  await button('預覽').click()
  await button('比較裝置').click()
  const dialog = page.getByRole('dialog', { name: '比較裝置', exact: true })
  await button('原尺寸').click()
  const read = (index: number) =>
    dialog
      .locator('iframe')
      .nth(index)
      .evaluate((frame: HTMLIFrameElement) => {
        const doc = frame.contentDocument!
        const line = frame.clientHeight / 4
        const session = Array.from(doc.querySelectorAll('h2[data-sigil-id^="session-"]')).find(
          (heading) => {
            const box = heading.getBoundingClientRect()
            return box.top <= line && box.bottom > line
          },
        )
        return {
          y: frame.contentWindow!.scrollY,
          session: session?.textContent,
          title: doc.querySelector('h1')?.textContent,
        }
      })
  const desktop = await read(0)
  const mobile = dialog.getByRole('region').nth(1)
  await mobile.press('End')
  await mobile.press('PageUp')
  await expect.poll(async () => (await read(1)).session).toMatch(/第 \d+ 場/)
  const session = (await read(1)).session!
  expect((await read(0)).y).toBe(desktop.y)
  await button('同步捲動').click()
  await expect.poll(async () => (await read(0)).session).toBe(session)
  const paired = [await read(0), await read(1)]
  expect(paired[0]!.title).toBe(title)
  expect(paired[1]!.title).toBe(title)
  expect(paired[0]!.y).toBeLessThan(paired[1]!.y)
  await button('同步捲動').click()
  await mobile.press('Home')
  await expect.poll(async () => (await read(1)).y).toBe(0)
  expect((await read(0)).y).toBe(paired[0]!.y)
  await page.keyboard.press('Escape')
  await button('編輯').click()
  await expect(canvasNode(page, 'activity-title')).toHaveText(title)
  await expect(button('存檔')).toBeEnabled()
  expect(await storedPage(page, key)).toEqual(saved)
  expect(errors).toEqual([])
  await info.attach('compare-linked-reading', {
    body: JSON.stringify({ paired, savedRevision: saved.revision }),
    contentType: 'application/json',
  })
})

compareDraft(
  '從比較畫面的手機標題修改字級，返回比較草稿並在儲存重開與離線頁面保留各裝置樣式',
  async ({ page, browser }, info) => {
    const key = 'compare-edit-heading'
    const errors = recordRuntimeErrors(page, key)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await createActivity(page, key)
    const original = await storedPage(page, key)
    const before = documentNode(original.doc, 'activity-title')
    await button('預覽').click()
    await button('比較裝置').click()
    const dialog = page.getByRole('dialog', { name: '比較裝置', exact: true })
    const panes = dialog.locator('iframe')
    const desktopSize = await panes
      .first()
      .evaluate(
        (el: HTMLIFrameElement) =>
          el.contentWindow!.getComputedStyle(el.contentDocument!.querySelector('h1')!).fontSize,
      )
    await dialog.getByRole('button', { name: '選取元件來編輯', exact: true }).click()
    const point = await panes.nth(1).evaluate((el: HTMLIFrameElement) => {
      const heading = el.contentDocument!.querySelector('h1')!.getBoundingClientRect()
      const bounds = el.getBoundingClientRect()
      const scale = bounds.width / el.offsetWidth
      return {
        x: bounds.x + (heading.x + heading.width / 2) * scale,
        y: bounds.y + (heading.y + heading.height / 2) * scale,
      }
    })
    await page.mouse.click(point.x, point.y)
    await expect(dialog).toHaveCount(0)
    const heading = canvasNode(page, 'activity-title')
    const inspector = page.locator('.sigil-inspector')
    await expect(heading).toHaveAttribute('data-sigil-selected', '1')
    await expect(inspector.getByRole('tab', { name: '樣式', exact: true })).toBeFocused()
    await expect(button('手機')).toHaveAttribute('aria-pressed', 'true')
    await expect(button('存檔')).toBeDisabled()
    await inspector.getByRole('button', { name: '文字', exact: true }).click()
    const size = inspector.getByRole('textbox', { name: '字級', exact: true })
    await size.fill('27px')
    await size.press('Enter')
    await expect(heading).toHaveCSS('font-size', '27px')
    const compareReturn = button('返回裝置比較')
    await compareReturn.click()
    await expect(dialog.getByRole('region').nth(1)).toBeFocused()
    const previewStyles = () =>
      panes.evaluateAll((elements) =>
        elements.map((element) => {
          const frame = element as HTMLIFrameElement
          const title = frame.contentDocument?.querySelector('h1')
          const view = frame.contentWindow
          return {
            width: view?.innerWidth,
            fontSize: title && view?.getComputedStyle(title).fontSize,
          }
        }),
      )
    await expect.poll(previewStyles).toEqual([
      { width: 1024, fontSize: desktopSize },
      { width: 375, fontSize: '27px' },
    ])
    const comparisonBeforeSave = await previewStyles()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(compareReturn).toBeFocused()
    await expect(button('手機')).toHaveAttribute('aria-pressed', 'true')
    await expect(heading).toHaveAttribute('data-sigil-selected', '1')
    await expect(size).toHaveValue('27px')
    await expect(button('存檔')).toBeEnabled()
    const afterReturn = await storedPage(page, key)
    expect(afterReturn).toEqual(original)
    await savePage(page, key)
    const saved = await storedPage(page, key)
    expect(saved.revision).toBe(original.revision + 1)
    expect(documentNode(saved.doc, before.id)).toEqual({
      ...before,
      responsiveStyles: {
        ...before.responsiveStyles,
        mobile: { ...before.responsiveStyles?.mobile, 'font-size': '27px' },
      },
    })
    await page.reload()
    await button('手機').click()
    await expect(heading).toHaveCSS('font-size', '27px')
    await expect(compareReturn).toBeHidden()
    await button('匯出').click()
    const downloading = page.waitForEvent('download')
    await page.getByRole('dialog').getByRole('button', { name: '下載 .html' }).click()
    const file = info.outputPath('compare-edit.html')
    await (await downloading).saveAs(file)
    const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
    try {
      await reader.route(/^https?:/, (route) => route.abort())
      const offline = await reader.newPage()
      await offline.goto(pathToFileURL(file).href)
      const title = offline.getByRole('heading', { level: 1, name: before.content!, exact: true })
      const offlineSizes: Record<number, string> = {}
      for (const [width, fontSize] of [
        [375, '27px'],
        [1024, desktopSize],
      ] as const) {
        await offline.setViewportSize({ width, height: 812 })
        await expect(title).toHaveCSS('font-size', fontSize)
        offlineSizes[width] = await title.evaluate((element) => getComputedStyle(element).fontSize)
      }
      await info.attach('compare-edit-saved-styles', {
        contentType: 'application/json',
        body: JSON.stringify({
          component: before.id,
          initialRevision: original.revision,
          comparisonBeforeSave,
          revisionAfterReturn: afterReturn.revision,
          savedRevision: saved.revision,
          desktopPreviewSize: desktopSize,
          offlineSizes,
        }),
      })
    } finally {
      await reader.close()
    }
    expect(errors).toEqual([])
  },
)

compareDraft('Laravel 儲存前可比較兩個裝置的草稿標題、手機排版與上傳圖片', async ({ page }) => {
  const key = 'compare-device-draft'
  const errors = recordRuntimeErrors(page, key)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await createActivity(page, key)
  const original = await storedPage(page, key)
  await selectLayer(page, '活動圖片', ['活動頁', '主視覺'])
  await button('選圖').click()
  const media = page.getByRole('dialog', { name: '媒體庫' })
  const upload = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === '/sigil/assets',
  )
  await media
    .locator('input[type=file]')
    .setInputFiles(fileURLToPath(new URL('../public/workshop-printmaking.webp', import.meta.url)))
  const response = await upload
  expect(response.status()).toBe(201)
  const photo: { url: string } = await response.json()
  const selectedPhoto = canvasNode(page, 'activity-image')
  await expect(selectedPhoto).toHaveAttribute('src', photo.url)
  await expect(selectedPhoto).toHaveJSProperty('naturalWidth', 1200)
  const pixels = await readWorkshopPhoto(selectedPhoto)
  const title = '冬季版畫工作坊・開放報名'
  await editTitle(page, title)
  await selectLayer(page, '活動資訊', ['活動頁'])
  await page.locator('.sigil-inspector').getByRole('tab', { name: '樣式', exact: true }).click()
  await page
    .getByRole('group', { name: '裝置顯示', exact: true })
    .getByRole('checkbox', { name: '手機', exact: true })
    .uncheck()
  await button('預覽').click()
  await button('比較裝置').click()
  const dialog = page.getByRole('dialog', { name: '比較裝置', exact: true })
  // Inspect the scriptless previews from the host, where the editor itself observes them.
  for (const [index, infoVisible] of [true, false].entries()) {
    const frame = dialog.locator('iframe').nth(index)
    await expect
      .poll(() =>
        frame.evaluate((el: HTMLIFrameElement) => {
          const doc = el.contentDocument
          const image = doc?.querySelector('img')
          if (!doc || !image?.naturalWidth) return null
          const sample = el.ownerDocument.createElement('canvas')
          sample.width = 2
          sample.height = 1
          const ctx = sample.getContext('2d')!
          ctx.drawImage(image, 0, 0, 2, 1)
          return {
            title: doc.querySelector('h1')?.textContent,
            infoVisible: !!doc.querySelector('#event-info')?.getClientRects().length,
            alt: image.alt,
            pixels: Array.from(ctx.getImageData(0, 0, 2, 1).data),
          }
        }),
      )
      .toEqual({
        title,
        infoVisible,
        alt: '兩位參加者在木桌上排列藍色與橙色的版畫紙樣',
        pixels: [...pixels.left, ...pixels.right],
      })
  }
  expect(await storedPage(page, key)).toEqual(original)
  await dialog.getByRole('button', { name: '關閉', exact: true }).click()
  await expect(button('比較裝置')).toBeFocused()
  await button('編輯').click()
  await savePage(page, key)
  const saved = await storedPage(page, key)
  expect(saved.revision).toBe(original.revision + 1)
  expect(documentNode(saved.doc, 'activity-image').attributes?.src).toBe(photo.url)
  expect(documentNode(saved.doc, 'activity-title').content).toBe(title)
  expect(documentNode(saved.doc, 'activity-info').hiddenOn).toEqual(['mobile'])
  expect(errors).toEqual([])
})

test('平板隱藏活動資訊，Laravel 重開與離線 HTML 保留桌面及手機的 Grid', async ({
  page,
  browser,
}, info) => {
  const key = 'tablet-visibility-activity'
  const errors = recordRuntimeErrors(page, key)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const styles = page.locator('.sigil-inspector').getByRole('tab', { name: '樣式', exact: true })
  const devices = page.getByRole('group', { name: '裝置顯示', exact: true })
  const tablet = devices.getByRole('checkbox', { name: '平板', exact: true })
  const mobile = devices.getByRole('checkbox', { name: '手機', exact: true })
  await createActivity(page, key)
  const original = await storedPage(page, key)
  await selectLayer(page, '活動資訊', ['活動頁'])
  await styles.click()
  await tablet.uncheck()
  await mobile.uncheck()
  await button('復原').click()
  await expect(mobile).toBeChecked()
  await expect(tablet).not.toBeChecked()
  await savePage(page, key)
  const expected = structuredClone(original.doc)
  documentNode(expected, 'activity-info').hiddenOn = ['tablet']
  expect(await storedPage(page, key)).toEqual({ revision: original.revision + 1, doc: expected })
  await page.reload()
  await selectLayer(page, '活動資訊', ['活動頁'])
  await styles.click()
  await expect(mobile).toBeChecked()
  await expect(tablet).not.toBeChecked()
  await button('匯出').click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('tablet-visibility-activity.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    const requests: string[] = []
    await reader.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    const card = offline.locator('#event-info')
    for (const [width, display] of [
      [480, 'grid'],
      [481, 'none'],
      [768, 'none'],
      [769, 'grid'],
    ] as const) {
      await offline.setViewportSize({ width, height: 820 })
      await expect(card).toHaveCSS('display', display)
      await expect(card.getByRole('heading', { name: '活動資訊' })).toHaveCount(
        display === 'grid' ? 1 : 0,
      )
    }
    expect(requests).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await reader.close()
  }
})

test('畫布成組內距預覽不進入 Laravel 存檔，套用後僅改手機版且離線可重現', async ({
  page,
  browser,
}, info) => {
  const key = 'canvas-padding-activity'
  const errors = recordRuntimeErrors(page, key)
  await createActivity(page, key)
  const original = documentNode((await storedPage(page, key)).doc, 'activity-info')
  const section = canvasNode(page, original.id)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const open = page
    .getByRole('toolbar', { name: '元件操作' })
    .getByRole('button', { name: '調整內距', exact: true })
  const group = page.getByRole('group', { name: '調整內距', exact: true })
  const value = group.getByRole('spinbutton', { name: '內距（px）', exact: true })
  const side = group.getByRole('combobox', { name: '方向', exact: true })
  await editTitle(page, '城市設計與版畫工作坊')
  await selectLayer(page, '活動資訊', ['活動頁'])
  await button('手機').click()
  await open.click()
  await side.selectOption('all')
  await value.fill('64')
  await expect(section).toHaveCSS('padding', '64px')
  await savePage(page, key)
  const first = await storedPage(page, key)
  expect(first.revision).toBe(2)
  expect(documentNode(first.doc, 'activity-title').content).toBe('城市設計與版畫工作坊')
  expect(documentNode(first.doc, original.id)).toEqual(original)
  if (await group.isVisible())
    await group.getByRole('button', { name: '取消', exact: true }).click()
  await expect(section).toHaveCSS('padding', '24px')

  await open.click()
  await side.selectOption('vertical')
  await value.fill('32')
  await side.selectOption('horizontal')
  await value.fill('8')
  await expect(section).toHaveCSS('padding', '32px 8px')
  await group.getByRole('button', { name: '套用內距', exact: true }).click()
  await savePage(page, key)
  const stored = await storedPage(page, key)
  const expected = structuredClone(first.doc)
  documentNode(expected, original.id).responsiveStyles = {
    mobile: {
      'padding-top': '32px',
      'padding-right': '8px',
      'padding-bottom': '32px',
      'padding-left': '8px',
    },
  }
  expect(stored).toEqual({ revision: 3, doc: expected })
  await page.reload()
  await button('手機').click()
  await expect(section).toHaveCSS('padding', '32px 8px')
  await button('匯出').click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('canvas-padding-activity.html')
  await (await downloading).saveAs(file)
  const reader = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  const requests: string[] = []
  try {
    await reader.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(file).href)
    const card = offline.locator('#event-info')
    const readings = []
    for (const width of [769, 481, 480, 375]) {
      await offline.setViewportSize({ width, height: 812 })
      await expect(card).toHaveCSS('padding', width > 480 ? '24px' : '32px 8px')
      readings.push({ width, padding: await card.evaluate((el) => getComputedStyle(el).padding) })
    }
    await expect(offline.getByRole('heading', { name: '城市設計與版畫工作坊' })).toBeVisible()
    expect(requests).toEqual([])
    expect(errors).toEqual([])
    await info.attach('canvas-padding', {
      body: JSON.stringify({
        revisionDuringDraft: first.revision,
        finalRevision: stored.revision,
        readings,
        outgoingRequests: requests.length,
      }),
      contentType: 'application/json',
    })
  } finally {
    await reader.close()
  }
})

test('從備份還原目前的活動內容，遺失寫入回應可重試，原稿與離線檔各自保留', async ({
  page,
  context,
  browser,
}, info) => {
  const key = 'backup-source-' + info.project.name
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 1440, height: 900 })
  await createActivity(page, key)
  await selectLayer(page, '活動圖片', ['活動頁', '主視覺'])
  await page.getByRole('button', { name: '選擇手機圖片', exact: true }).click()
  const uploaded = page.waitForResponse(
    (r) => new URL(r.url()).pathname === '/sigil/assets' && r.request().method() === 'POST',
  )
  await page.getByRole('dialog', { name: '媒體庫' }).locator('input[type=file]').setInputFiles({
    name: '還原版畫.png',
    mimeType: 'image/png',
    buffer: imageBytes,
  })
  const assetResponse = await uploaded
  expect(assetResponse.status()).toBe(201)
  const asset = (await assetResponse.json()).url
  await expect(page.getByRole('dialog', { name: '媒體庫' })).toHaveCount(0)
  await savePage(page, key)
  const original = await storedPage(page, key)
  const draftTitle = '週日版畫體驗場'
  await selectLayer(page, '活動標題', ['活動頁', '主視覺', '活動簡介'])
  await page
    .getByRole('toolbar', { name: '元件操作' })
    .getByRole('button', { name: '編輯文字' })
    .press('Enter')
  const editing = page.frameLocator('iframe[title="編輯畫布"]').locator('[contenteditable=true]')
  await editing.fill(draftTitle)
  await page.locator('#page-options > summary').click()
  const pendingDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: '下載內容備份', exact: true }).click()
  const download = await pendingDownload
  const file = info.outputPath(download.suggestedFilename())
  await download.saveAs(file)
  const backup: SigilDoc = JSON.parse(await downloadText(download))
  const expected = structuredClone(original.doc)
  documentNode(expected, 'activity-title').content = draftTitle
  expect(backup).toEqual(expected)
  expect(await storedPage(page, key)).toEqual(original)

  const directory = await context.newPage()
  directory.on('pageerror', (error) => errors.push(error.message))
  await directory.setViewportSize({ width: 1280, height: 850 })
  await assertCSP((await directory.goto('/activities'))!)
  const missingTokenKey = 'b0000000-0000-4000-8000-000000000001'
  const missingToken = await directory.request.put('/sigil/restores/' + missingTokenKey, {
    headers: { Accept: 'application/json' },
    data: { name: '未授權的還原', doc: backup },
  })
  expect(missingToken.status()).toBe(419)
  expect((await directory.request.get('/sigil/pages/restore-' + missingTokenKey)).status()).toBe(
    404,
  )
  const attempts: { url: string; status: number; key: string }[] = []
  let acknowledge!: () => void
  const delivery = new Promise<void>((resolve) => {
    acknowledge = resolve
  })
  await directory.route('**/sigil/restores/*', async (route) => {
    const response = await route.fetch()
    attempts.push({
      url: route.request().url(),
      status: response.status(),
      key: (await response.json()).key,
    })
    if (attempts.length === 1)
      await route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
    else {
      await delivery
      await route.fulfill({ response })
    }
  })
  const trigger = directory.getByRole('button', { name: '從備份還原', exact: true })
  await trigger.click()
  const dialog = directory.getByRole('dialog', { name: '從備份還原' })
  const field = dialog.getByLabel('備份檔案')
  const previewImages: string[] = []
  const trackImage = (request: Request) => {
    if (request.resourceType() === 'image') previewImages.push(request.url())
  }
  directory.on('request', trackImage)
  const chooser = directory.waitForEvent('filechooser')
  await field.click()
  await (await chooser).setFiles(file)
  const nameField = dialog.getByRole('textbox', { name: '新活動名稱' })
  await expect(nameField).toHaveValue(draftTitle + '（還原）')
  await field.evaluate((el: HTMLInputElement) => {
    const transfer = new DataTransfer()
    transfer.items.add(
      new File([el.files![0]!], '拖入的工作坊備份.json', { type: 'application/json' }),
    )
    const zone = el.closest('#restore-drop')!
    zone.dispatchEvent(
      new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: transfer }),
    )
    zone.dispatchEvent(
      new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }),
    )
  })
  await expect(dialog.locator('#restore-filename')).toHaveText('拖入的工作坊備份.json')
  const summary = dialog.getByRole('region', { name: '備份內容' })
  await expect(summary.getByText(draftTitle, { exact: true })).toBeVisible()
  const numberOfComponents = (node: ComponentNode): number =>
    1 + (node.children ?? []).reduce((total, child) => total + numberOfComponents(child), 0)
  const count = numberOfComponents(backup.root)
  await expect(summary).toContainText(count + ' 個元件 · 1 張圖片')
  await expect(summary.getByRole('listitem')).toHaveText(['活動資訊', '參加前的小提醒'])
  expect(previewImages).toEqual([])
  directory.off('request', trackImage)
  const name = '週日版畫－新工作區'
  await nameField.fill(name)
  expect(attempts).toHaveLength(0)
  if (info.project.name === 'chromium')
    await info.attach('backup-restore-preview', {
      contentType: 'image/png',
      body: await directory.screenshot(),
    })
  const create = dialog.getByRole('button', { name: '建立新活動' })
  await create.press('Enter')
  await expect.poll(() => attempts.length).toBe(1)
  await expect(create).toBeEnabled()
  await expect(dialog.getByRole('link', { name: '開啟活動' })).toBeHidden()
  await create.press('Enter')
  try {
    await expect(dialog.getByRole('status')).toContainText('正在建立')
    await dialog.getByRole('button', { name: '返回清單' }).press('Enter')
    await expect(trigger).toBeFocused()
  } finally {
    acknowledge()
  }
  const open = directory.locator('#restore-directory-status').getByRole('link')
  await expect(open).toBeVisible()
  expect(attempts.map(({ status }) => status)).toEqual([201, 200])
  expect(attempts[0]!.url).toEqual(attempts[1]!.url)
  const restored = attempts[0]!.key
  expect(attempts[1]!.key).toBe(restored)
  expect(restored).not.toBe(key)
  const first = await storedPage(directory, restored)
  expect(first).toMatchObject({ revision: 1, workspaceName: name })
  expect(first.doc).toEqual(backup)
  const list = await directory.request.get('/activities', {
    headers: { Accept: 'application/json' },
  })
  const entries: { key: string; title: string }[] = (await list.json()).pages
  expect(entries.filter((entry) => entry.title === name)).toEqual([{ key: restored, title: name }])
  await open.click()
  await expect(directory).toHaveURL(new RegExp('/editor/' + restored + '$'))
  await expect(directory.locator('#workspace-title')).toHaveText(name)
  await expect(canvasNode(directory, 'activity-title')).toHaveText(draftTitle)
  await checkWorkshopPhotoDevices(directory, asset)
  const revised = '週末版畫加開場'
  await editTitle(directory, revised)
  await savePage(directory, restored)
  await directory.reload()
  await expect(canvasNode(directory, 'activity-title')).toHaveText(revised)
  const frame = directory.frameLocator('iframe[title="編輯畫布"]')
  await expect(frame.locator('a[href="#event-info"]')).toHaveCount(1)
  const nextDoc = await storedPage(directory, restored)
  const edited = structuredClone(backup)
  documentNode(edited, 'activity-title').content = revised
  expect(nextDoc.revision).toBe(2)
  expect(nextDoc.doc).toEqual(edited)
  expect(await storedPage(page, key)).toEqual(original)
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
  await directory.getByRole('button', { name: '匯出', exact: true }).click()
  const exportWait = directory.waitForEvent('download')
  await directory
    .getByRole('dialog', { name: '匯出 HTML' })
    .getByRole('button', { name: '下載 .html' })
    .click()
  const html = await exportWait
  const offlineFile = info.outputPath('restored-workshop.html')
  await html.saveAs(offlineFile)
  const reader = await browser.newContext({
    javaScriptEnabled: false,
    serviceWorkers: 'block',
    viewport: { width: 480, height: 800 },
  })
  const outgoing: string[] = []
  try {
    await reader.route(/^https?:/, (route) => {
      outgoing.push(route.request().url())
      return route.abort()
    })
    const offline = await reader.newPage()
    await offline.goto(pathToFileURL(offlineFile).href)
    await expect(offline.getByRole('heading', { level: 1 })).toHaveText(revised)
    await offline.locator('a[href="#event-info"]').click()
    await expect(offline).toHaveURL(/#event-info$/)
    const photo = offline.locator('picture img')
    const dimensions = () =>
      photo.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])
    await expect.poll(dimensions).toEqual([1, 1])
    await offline.setViewportSize({ width: 481, height: 800 })
    await expect.poll(dimensions).toEqual([1200, 800])
    expect(outgoing).toEqual([])
  } finally {
    await reader.close()
  }
  expect(errors).toEqual([])
  await info.attach('backup-roundtrip', {
    contentType: 'application/json',
    body: JSON.stringify({
      sourceRevision: original.revision,
      restoredRevision: nextDoc.revision,
      backupFilename: download.suggestedFilename(),
      originalTitle: documentNode(original.doc, 'activity-title').content,
      backedUpTitle: draftTitle,
      reopenedTitle: revised,
      workspaceName: name,
      statuses: attempts.map((a) => a.status),
      missingCsrf: missingToken.status(),
      openedAfterReturningToDirectory: true,
      sameKeyOnRetry: true,
      firstDocumentEqualsFile: true,
      componentCount: count,
      previewImageRequests: previewImages.length,
      sourceUnchanged: true,
      offlineMobile: [1, 1],
      offlineDesktop: [1200, 800],
      offlineRequests: outgoing.length,
    }),
  })
})

test.describe('手機活動目錄', () => {
  test.use({ viewport: { width: 320, height: 740 }, hasTouch: true })
  test('從備份還原可以改選檔案、處理同名並回到清單，手機上不覆寫原活動', async ({ page }, info) => {
    await page.goto('/activities')
    await page.getByLabel('電子郵件').fill('other@sigil.test')
    await page.getByLabel('密碼').fill(password)
    await page.getByRole('button', { name: '登入', exact: true }).tap()
    await expect(page).toHaveURL(/\/activities$/)
    const trigger = page.getByRole('button', { name: '從備份還原', exact: true })
    await trigger.tap()
    const dialog = page.getByRole('dialog', { name: '從備份還原' })
    const fileInput = dialog.getByLabel('備份檔案')
    await expect(dialog.getByText('選擇備份檔', { exact: true })).toBeVisible()
    await expect(dialog.locator('#restore-drop-help')).toBeHidden()
    const nameInput = dialog.getByRole('textbox', { name: '新活動名稱' })
    const submit = dialog.getByRole('button', { name: '建立新活動' })
    const files = (name: string, data: unknown) => ({
      name,
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    })
    const doc = (content: string): SigilDoc => ({
      version: 1,
      root: { id: 'restore-heading', type: 'text', tagName: 'h1', content },
    })
    const countRestores = () =>
      page.request
        .get('/activities', { headers: { Accept: 'application/json' } })
        .then((r) => r.json())
        .then(
          (data: { pages: { key: string }[] }) =>
            data.pages.filter((entry) => entry.key.startsWith('restore-')).length,
        )
    const initial = await countRestores()
    await page.locator('#restore-drop').evaluate((zone) => {
      const transfer = new DataTransfer()
      transfer.items.add(new File(['{}'], '第一份.json', { type: 'application/json' }))
      transfer.items.add(new File(['{}'], '第二份.json', { type: 'application/json' }))
      zone.dispatchEvent(
        new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }),
      )
    })
    await expect(dialog.getByRole('status')).toContainText('一次選取一份')
    await expect(submit).toBeDisabled()
    await fileInput.setInputFiles({
      name: 'broken.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"version":'),
    })
    await expect(dialog).toContainText(/無法|格式|有效|讀取失敗/)
    await expect(submit).toBeDisabled()
    expect(await countRestores()).toBe(initial)
    await page.evaluate(() => {
      const read = File.prototype.arrayBuffer
      File.prototype.arrayBuffer = async function () {
        if (this.name !== '較慢的場次.json') return read.call(this)
        document.documentElement.dataset.slowBackup = 'reading'
        await new Promise<void>((resolve) =>
          window.addEventListener('release-slow-backup', () => resolve(), { once: true }),
        )
        const bytes = await read.call(this)
        document.documentElement.dataset.slowBackup = 'done'
        return bytes
      }
    })
    await fileInput.setInputFiles(files('較慢的場次.json', doc('被換掉的檔案')))
    await expect(page.locator('html')).toHaveAttribute('data-slow-backup', 'reading')
    const title = '行動工作坊'
    const validFile = files('行動工作坊.json', doc(title))
    const chooser = page.waitForEvent('filechooser')
    await fileInput.tap()
    await (await chooser).setFiles(validFile)
    await expect(nameInput).toHaveValue(title + '（還原）')
    await page.evaluate(() => window.dispatchEvent(new Event('release-slow-backup')))
    await expect(page.locator('html')).toHaveAttribute('data-slow-backup', 'done')
    await expect(dialog.locator('#restore-document-title')).toHaveText(title)
    await nameInput.fill(title)
    const size = await dialog.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return {
        left: r.left,
        right: r.right,
        overflow: el.scrollWidth - el.clientWidth,
        pageOverflow: document.documentElement.scrollWidth - innerWidth,
      }
    })
    expect(size.left).toBeGreaterThanOrEqual(0)
    expect(size.right).toBeLessThanOrEqual(320)
    expect(size.overflow).toBeLessThanOrEqual(1)
    expect(size.pageOverflow).toBeLessThanOrEqual(1)
    expect((await submit.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    if (info.project.name === 'chromium')
      await info.attach('backup-restore-touch-preview', {
        contentType: 'image/png',
        body: await page.screenshot(),
      })
    await submit.tap()
    const open = dialog.getByRole('link', { name: '開啟活動' })
    await expect(open).toBeVisible()
    const key = new URL((await open.getAttribute('href'))!, page.url()).pathname.split('/').pop()!
    await dialog.getByRole('link', { name: '返回清單' }).tap()
    await expect(page.getByRole('link', { name: title, exact: true })).toBeVisible()
    await trigger.tap()
    const changed = doc('假日工作坊')
    await fileInput.setInputFiles(files('假日工作坊.json', changed))
    await expect(nameInput).toHaveValue('假日工作坊（還原）')
    await nameInput.fill(title)
    await submit.tap()
    await expect(dialog).toContainText(/同名|已使用|已存在/)
    await expect(nameInput).toBeFocused()
    expect((await storedPage(page, key)).doc).toEqual(doc(title))
    expect(await countRestores()).toBe(initial + 1)
    const second = '假日工作坊－第二場'
    await nameInput.fill(second)
    await submit.tap()
    await expect(open).toBeVisible()
    await dialog.getByRole('link', { name: '返回清單' }).tap()
    await expect(page.getByRole('link', { name: second, exact: true })).toBeVisible()
    await page.getByRole('link', { name: title, exact: true }).tap()
    await expect(canvasNode(page, 'restore-heading')).toHaveText(title)
    expect(await countRestores()).toBe(initial + 2)
    await info.attach('restore-touch', {
      contentType: 'application/json',
      body: JSON.stringify({
        viewport: 320,
        geometry: size,
        malformedFileNoWrite: true,
        latestFileWon: true,
        sameNameRetainedOriginal: true,
        firstTitle: title,
        secondWorkspace: second,
        created: 2,
      }),
    })
  })
})
