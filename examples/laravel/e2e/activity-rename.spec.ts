import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { expect, test, type Page, type Route, type TestInfo } from '@playwright/test'

async function login(page: Page) {
  await page.goto('/activities')
  await page.getByLabel('電子郵件').fill('editor@sigil.test')
  await page.getByLabel('密碼').fill('Sigil-e2e-only-password-2026')
  await page.getByRole('button', { name: '登入', exact: true }).click()
  await expect(page.getByRole('heading', { name: '我的活動頁' })).toBeVisible()
  return (await page.locator('meta[name="csrf-token"]').getAttribute('content'))!
}

function activity(title: string, description = '週六上午十點在書店集合。') {
  return {
    version: 1,
    root: {
      id: 'root',
      type: 'section',
      name: '活動頁',
      children: [
        { id: 'activity-title', type: 'text', tagName: 'h1', name: '活動標題', content: title },
        { id: 'description', type: 'text', tagName: 'p', name: '活動說明', content: description },
      ],
    },
  }
}

function renameDialog(page: Page) {
  return page.getByRole('dialog', { name: '重新命名活動', exact: true })
}

async function openEditorRename(page: Page) {
  const menu = page.locator('#page-options')
  if ((await menu.getAttribute('open')) === null) await menu.locator('summary').click()
  await menu.getByRole('button', { name: '重新命名活動', exact: true }).click()
  const dialog = renameDialog(page)
  await expect(dialog.getByRole('textbox', { name: '工作區名稱' })).toBeFocused()
  return dialog
}

async function screenshot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium')
    await info.attach('activity-rename-' + name, {
      contentType: 'image/png',
      body: await page.screenshot(),
    })
}

test('編輯中改名保留草稿與網址，另一個視窗改名衝突後仍可依原標題匯出', async ({
  page,
  context,
  browser,
}, info) => {
  const csrf = await login(page)
  const key = 'rename-harbour-reading'
  const title = '港口書店讀書會'
  const workspaceName = '編輯部｜十二月活動'
  const edited = '週六改在三樓集合，請攜帶自己的書。'
  const original = activity(title)
  const endpoint = '/sigil/pages/' + key
  const created = await page.request.put(endpoint, {
    headers: { 'X-CSRF-TOKEN': csrf },
    data: { baseRevision: 0, doc: original },
  })
  expect(created.status()).toBe(201)
  async function stored() {
    const response = await page.request.get(endpoint)
    expect(response.status()).toBe(200)
    return response.json()
  }
  const editorPath = '/editor/' + key
  await page.goto(editorPath)
  await expect(page).toHaveTitle(title + ' — Sigil')
  const originalUrl = page.url()
  const stalePage = await context.newPage()
  await stalePage.goto(editorPath)
  await expect(stalePage).toHaveTitle(title + ' — Sigil')
  const staleDialog = await openEditorRename(stalePage)
  const staleInput = staleDialog.getByRole('textbox', { name: '工作區名稱' })
  await staleInput.fill('過期視窗的名稱')
  await page.bringToFront()

  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  const root = tree.getByRole('treeitem', { name: '活動頁', exact: true })
  if ((await root.getAttribute('aria-expanded')) === 'false') await root.press('ArrowRight')
  await tree.getByRole('treeitem', { name: '活動說明', exact: true }).click()
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(edited)
  const canvas = page.frameLocator('iframe[title="編輯畫布"]')
  await expect(canvas.locator('[data-sigil-id="description"]')).toHaveText(edited)
  const dirty = page.locator('.sigil-status-dirty')
  await expect(dirty).toHaveText('未儲存')
  const switcher = page.locator('.activity-switcher')
  await switcher.locator('summary').click()
  await expect(switcher.locator('[aria-current="page"]')).toContainText(title)

  const dialog = await openEditorRename(page)
  const input = dialog.getByRole('textbox', { name: '工作區名稱' })
  await input.fill(workspaceName)
  await screenshot(page, info, 'desktop-editor')
  const put = page.waitForResponse(
    (r) => new URL(r.url()).pathname === endpoint + '/name' && r.request().method() === 'PUT',
  )
  await input.press('Enter')
  expect((await put).status()).toBe(200)
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(originalUrl)
  await expect(page).toHaveTitle(workspaceName + ' — Sigil')
  await expect(page.locator('#workspace-title')).toHaveText(workspaceName)
  await expect(dirty).toHaveText('未儲存')
  await expect(canvas.locator('[data-sigil-id="description"]')).toHaveText(edited)
  await expect(switcher.locator('[aria-current="page"]')).toContainText(workspaceName)
  await expect(switcher.locator('[aria-current="page"]')).toContainText(title)
  expect(await stored()).toEqual({ revision: 1, doc: original, workspaceName })

  await stalePage.bringToFront()
  const rejected = stalePage.waitForResponse(
    (r) => new URL(r.url()).pathname === endpoint + '/name' && r.request().method() === 'PUT',
  )
  await staleDialog.getByRole('button', { name: '儲存名稱', exact: true }).click()
  expect((await rejected).status()).toBe(409)
  await expect(staleDialog).toContainText(workspaceName)
  await expect(staleInput).toHaveValue('過期視窗的名稱')
  await screenshot(stalePage, info, 'conflict')
  await staleDialog.getByRole('button', { name: '取消', exact: true }).click()
  await stalePage.close()
  expect(await stored()).toEqual({ revision: 1, doc: original, workspaceName })

  await page.bringToFront()
  const contentSave = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === endpoint && response.request().method() === 'PUT',
  )
  await page.getByRole('button', { name: '存檔', exact: true }).click()
  expect((await contentSave).status()).toBe(200)
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  const saved = await stored()
  expect(saved.revision).toBe(2)
  expect(saved.workspaceName).toBe(workspaceName)
  expect(saved.doc.root.children[1].content).toBe(edited)
  await page.getByRole('link', { name: '我的活動頁', exact: true }).click()
  await page.getByRole('searchbox', { name: '搜尋活動頁' }).fill(workspaceName)
  await page.getByRole('button', { name: '搜尋', exact: true }).click()
  const row = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: workspaceName, exact: true }) })
  await expect(row).toContainText(title)
  await row.getByRole('link').click()
  await expect(page).toHaveURL(originalUrl)
  await expect(page).toHaveTitle(workspaceName + ' — Sigil')
  await expect(canvas.getByRole('heading', { level: 1 })).toHaveText(title)
  await expect(canvas.locator('[data-sigil-id="description"]')).toHaveText(edited)
  await page.getByRole('button', { name: '匯出', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: '下載 .html', exact: true }).click()
  const file = info.outputPath('reading.html')
  await (await downloading).saveAs(file)
  const offline = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  try {
    const requests: string[] = []
    await offline.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const reader = await offline.newPage()
    await reader.goto(pathToFileURL(file).href)
    await offline.setOffline(true)
    await expect(reader).toHaveTitle(title)
    await expect(reader.getByRole('heading', { level: 1 })).toHaveText(title)
    await expect(reader.locator('p')).toHaveText(edited)
    expect(requests).toEqual([])
  } finally {
    await offline.close()
  }
  await info.attach('desktop', {
    contentType: 'application/json',
    body: JSON.stringify({
      key,
      title,
      workspaceName,
      renameRevision: 1,
      dirtyDuringRename: true,
      staleStatus: 409,
      originalUrlKept: true,
      contentSaveRevision: saved.revision,
      offlineHeading: title,
      offlineDescription: edited,
    }),
  })
})

test('內容存檔與沿用頁面標題同時送出，較晚送達的改名回應保留剛存好的標題', async ({ page }) => {
  const csrf = await login(page)
  const previous = '校閱前的標題'
  const latest = '正式展覽標題'
  const restored = await page.request.put('/sigil/restores/' + randomUUID(), {
    headers: { 'X-CSRF-TOKEN': csrf },
    data: { name: '校閱副本', doc: activity(previous) },
  })
  expect(restored.status()).toBe(201)
  const { key } = await restored.json()
  const endpoint = '/sigil/pages/' + key
  await page.goto('/editor/' + key)
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  const root = tree.getByRole('treeitem', { name: '活動頁', exact: true })
  if ((await root.getAttribute('aria-expanded')) === 'false') await root.press('ArrowRight')
  await tree.getByRole('treeitem', { name: '活動標題', exact: true }).click()
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(latest)

  let releaseSave!: () => void
  const saveGate = new Promise<void>((resolve) => {
    releaseSave = resolve
  })
  let releaseRename!: () => void
  const renameGate = new Promise<void>((resolve) => {
    releaseRename = resolve
  })
  let acknowledge!: (title: string) => void
  const observedTitle = new Promise<string>((resolve) => {
    acknowledge = resolve
  })
  await page.route('**' + endpoint, async (route) => {
    await saveGate
    await route.continue()
  })
  await page.route('**' + endpoint + '/name', async (route) => {
    const response = await route.fetch()
    acknowledge((await response.json()).documentTitle)
    await renameGate
    await route.fulfill({ response })
  })
  try {
    const saving = page.waitForRequest(
      (r) => new URL(r.url()).pathname === endpoint && r.method() === 'PUT',
    )
    await page.getByRole('button', { name: '存檔', exact: true }).click()
    await saving
    const dialog = await openEditorRename(page)
    await dialog.getByRole('button', { name: '沿用頁面標題' }).click()
    expect(await observedTitle).toBe(previous)
    releaseSave()
    await expect(page.locator('.sigil-status')).toContainText('已儲存')
    releaseRename()
    await expect(dialog).toBeHidden()
    await expect(page).toHaveTitle(latest + ' — Sigil')
    const data = await (await page.request.get(endpoint)).json()
    expect(data.revision).toBe(2)
    expect(data.workspaceName).toBeUndefined()
    expect(data.doc.root.children[0].content).toBe(latest)
  } finally {
    releaseSave()
    releaseRename()
  }
})

test.describe('320 px 觸控', () => {
  test.use({ viewport: { width: 320, height: 700 }, hasTouch: true })

  test('從搜尋列改名、修正同名錯誤並恢復沿用標題，保留搜尋與焦點', async ({ page }, info) => {
    const csrf = await login(page)
    const title = '遠山放映會'
    const initial = '策展部｜待校稿'
    const final = '山景專場｜核定'
    const occupied = '影片管理組'
    for (const [name, docTitle] of [
      [initial, title],
      [occupied, '短片座談'],
    ]) {
      const stored = await page.request.put('/sigil/restores/' + randomUUID(), {
        headers: { 'X-CSRF-TOKEN': csrf },
        data: { name, doc: activity(docTitle!) },
      })
      expect(stored.status()).toBe(201)
    }
    const search = page.getByRole('searchbox', { name: '搜尋活動頁', exact: true })
    async function searchFor(q: string) {
      await search.fill(q)
      await page.getByRole('button', { name: '搜尋', exact: true }).tap()
      await expect(page).toHaveURL((url) => url.searchParams.get('q') === q)
      await expect(search).toHaveValue(q)
    }
    await searchFor(title)
    let documentNavigations = 0
    page.on('request', (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame())
        documentNavigations++
    })
    const pendingQuery = '明日待審'
    await search.fill(pendingQuery)
    const appliedUrl = page.url()
    const trigger = (name: string) =>
      page.getByRole('button', { name: '重新命名「' + name + '」', exact: true })
    await trigger(initial).tap()
    const dialog = renameDialog(page)
    const input = dialog.getByRole('textbox', { name: '工作區名稱', exact: true })
    const confirm = dialog.getByRole('button', { name: '儲存名稱' })
    await expect(input).toHaveValue(initial)
    await input.fill(occupied)
    await confirm.tap()
    await expect(input).toHaveAttribute('aria-invalid', 'true')
    await expect(input).toHaveValue(occupied)
    await expect(dialog.getByRole('status')).toContainText(/同名|已使用/)
    await screenshot(page, info, 'mobile-name-error')
    await input.fill(final)
    await confirm.tap()
    await expect(dialog).toBeHidden()
    await expect(search).toHaveValue(pendingQuery)
    await expect(page).toHaveURL(appliedUrl)
    await expect(trigger(final)).toBeFocused()
    const result = page.getByRole('link', { name: final, exact: true })
    await expect(result).toBeVisible()
    const href = await result.getAttribute('href')
    await expect(result.locator('xpath=ancestor::li')).toContainText(title)
    await screenshot(page, info, 'mobile-directory')
    expect(await page.locator('html').evaluate((h) => h.scrollWidth)).toBe(320)

    expect(documentNavigations).toBe(0)
    await searchFor(final)
    const navigationsAfterSearch = documentNavigations
    await trigger(final).tap()
    await expect(input).toHaveValue(final)
    await dialog.getByRole('button', { name: '沿用頁面標題', exact: true }).tap()
    await expect(dialog).toBeHidden()
    await expect(search).toBeFocused()
    await expect(search).toHaveValue(final)
    await expect(result).toHaveCount(0)
    await expect(page.getByText(/找不到符合/)).toBeVisible()
    expect(documentNavigations).toBe(navigationsAfterSearch)
    await searchFor(title)
    await expect(trigger(title)).toBeVisible()
    await page.getByRole('link', { name: title, exact: true }).tap()
    await expect(page).toHaveURL(new URL(href!, page.url()).href)
    await expect(page).toHaveTitle(title + ' — Sigil')
    await expect(
      page.frameLocator('iframe[title="編輯畫布"]').getByRole('heading', { level: 1 }),
    ).toHaveText(title)
    await info.attach('touch', {
      contentType: 'application/json',
      body: JSON.stringify({
        viewport: page.viewportSize(),
        collisionKeptInput: true,
        title,
        original: initial,
        renamed: final,
        fallback: title,
        appliedQuery: title,
        unsentQueryAfterRename: pendingQuery,
        renameDocumentNavigations: 0,
        survivingRowFocus: true,
        disappearingRowFocus: '搜尋活動頁',
      }),
    })
  })

  test('改名移出分頁後補齊結果，背景還原能完成，讀取失敗可重查', async ({ page }, info) => {
    const csrf = await login(page)
    const query = '港區檔案'
    const prefix = query + '｜檔期'
    const keys = new Map<number, string>()
    // The oldest (one more than a page) begins on page two.
    for (let i = 1; i <= 11; i++) {
      const created = await page.request.put('/sigil/restores/' + randomUUID(), {
        headers: { 'X-CSRF-TOKEN': csrf },
        data: { name: prefix + i, doc: activity('短片單元 ' + i) },
      })
      expect(created.status()).toBe(201)
      keys.set(i, (await created.json()).key)
    }
    const search = page.getByRole('searchbox', { name: '搜尋活動頁' })
    await search.fill(query)
    await page.getByRole('button', { name: '搜尋', exact: true }).tap()
    await expect(page).toHaveURL((url) => url.searchParams.get('q') === query)
    const applied = page.url()
    const list = page.locator('.host-page-list')
    const next = page.getByRole('link', { name: '下一頁' })
    const oldest = list.getByRole('link', { name: prefix + '1', exact: true })
    await expect(list.getByRole('listitem')).toHaveCount(10)
    await expect(oldest).toHaveCount(0)
    await next.tap()
    await expect(list.getByRole('listitem')).toHaveCount(1)
    await expect(oldest).toBeVisible()
    await page.getByRole('link', { name: '上一頁' }).tap()
    await expect(list.getByRole('listitem')).toHaveCount(10)
    await expect(oldest).toHaveCount(0)
    const firstPageUrl = page.url()

    const backupName = '館藏｜冬季活動備份'
    const restore = page.getByRole('dialog', { name: '從備份還原' })
    await page.getByRole('button', { name: '從備份還原' }).tap()
    await restore.getByLabel('備份檔案').setInputFiles({
      name: 'winter-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(activity('冬季典藏活動'))),
    })
    await restore.getByLabel('新活動名稱').fill(backupName)
    let intercepted!: (route: Route) => void
    const pending = new Promise<Route>((resolve) => {
      intercepted = resolve
    })
    await page.route('**/sigil/restores/*', intercepted, { times: 1 })
    await restore.getByRole('button', { name: '建立新活動' }).tap()
    const held = await pending
    const background = page.locator('#restore-directory-status')
    let navigationRequests = 0
    page.on('request', (r) => {
      if (r.isNavigationRequest() && r.frame() === page.mainFrame()) navigationRequests++
    })
    const dialog = renameDialog(page)
    const input = dialog.getByRole('textbox', { name: '工作區名稱' })
    const submit = dialog.getByRole('button', { name: '儲存名稱' })
    try {
      await restore.getByRole('button', { name: '返回清單' }).tap()
      await expect(background).toContainText(backupName)
      await list.getByRole('button', { name: '重新命名「' + prefix + '11」', exact: true }).tap()
      await input.fill('器材備忘錄')
      await submit.tap()
      await expect(dialog).toBeHidden()
      await expect(oldest).toBeVisible()
      await expect(list.getByRole('listitem')).toHaveCount(10)
      await expect(list.getByRole('link', { name: prefix + '11', exact: true })).toHaveCount(0)
      await expect(next).toBeHidden()
      await expect(search).toBeFocused()
      await expect(search).toHaveValue(query)
      await expect(page).toHaveURL(firstPageUrl)
      expect(navigationRequests).toBe(0)
    } finally {
      await held.continue()
    }
    await expect(background).toContainText('已建立「' + backupName + '」')
    await expect(background.getByRole('link', { name: '開啟活動' })).toBeVisible()
    const reset = page.getByText('重新整理搜尋結果', { exact: true })
    const networkFailure = (url: URL) =>
      url.pathname === '/activities' && url.searchParams.get('directory') === '1'
    await page.route(
      networkFailure,
      (route) => route.fulfill({ status: 503, body: 'Service unavailable' }),
      { times: 1 },
    )
    const revised = query + '｜補映'
    await list.getByRole('button', { name: '重新命名「' + prefix + '10」', exact: true }).tap()
    await input.fill(revised)
    await submit.tap()
    await expect(dialog).toBeHidden()
    await expect(reset).toBeVisible()
    await expect(list.getByRole('link', { name: revised, exact: true })).toBeVisible()
    const stored = await page.request.get('/sigil/pages/' + keys.get(10))
    expect(stored.status()).toBe(200)
    expect(await stored.json()).toMatchObject({ workspaceName: revised, revision: 1 })
    expect(navigationRequests).toBe(0)
    await screenshot(page, info, 'mobile-refresh-recovery')
    await reset.tap()
    await expect(reset).toBeHidden()
    await expect(list.getByRole('link', { name: revised, exact: true })).toBeVisible()
    await expect(oldest).toBeVisible()
    await expect(list.getByRole('listitem')).toHaveCount(10)
    expect(new URL(page.url()).searchParams.get('q')).toBe(new URL(applied).searchParams.get('q'))
    await info.attach('directory-recovery', {
      contentType: 'application/json',
      body: JSON.stringify({
        search: query,
        before: [10, 1],
        afterRemoval: [10],
        filledFromSecondPage: prefix + '1',
        noDocumentNavigationDuringRename: true,
        backgroundRestore: backupName,
        directoryRefreshFailure: 503,
        nameReadFromServerAfterFailure: revised,
        successfulRecovery: true,
      }),
    })
  })
})
