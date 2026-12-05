import { randomUUID } from 'node:crypto'
import { expect, test, type Page, type TestInfo } from '@playwright/test'

async function login(page: Page, email = 'editor@sigil.test') {
  await page.goto('/activities')
  await page.getByLabel('電子郵件').fill(email)
  await page.getByLabel('密碼').fill('Sigil-e2e-only-password-2026')
  await page.getByRole('button', { name: '登入', exact: true }).click()
  await expect(page.getByRole('heading', { name: '我的活動頁' })).toBeVisible()
  return (await page.locator('meta[name="csrf-token"]').getAttribute('content'))!
}

function activity(title: string) {
  return {
    version: 1,
    root: {
      id: 'activity-root',
      type: 'section',
      name: '活動頁',
      children: [
        { id: 'activity-title', type: 'text', tagName: 'h1', name: '活動標題', content: title },
      ],
    },
  }
}

async function store(page: Page, csrf: string, path: string, data: object) {
  const response = await page.request.put(path, {
    headers: { 'X-CSRF-TOKEN': csrf, Accept: 'application/json' },
    data,
  })
  expect(response.status()).toBe(201)
  return response.json()
}

async function seed(page: Page, csrf: string, key: string, title: string) {
  await store(page, csrf, '/sigil/pages/' + key, { baseRevision: 0, doc: activity(title) })
}

function titleOnCanvas(page: Page) {
  return page.frameLocator('iframe[title="編輯畫布"]').locator('[data-sigil-id="activity-title"]')
}

async function takeScreenshot(page: Page, info: TestInfo, name: string) {
  if (info.project.name === 'chromium') {
    await info.attach(name, { contentType: 'image/png', body: await page.screenshot() })
  }
}

test('編輯器尋找舊活動、分辨副本與還原、保留未存原稿並依更新後標題重開', async ({
  page,
  browser,
  baseURL,
}, info) => {
  const csrf = await login(page)
  const documentTitle = '夜間版畫導覽'
  const copyName = '美術館｜館員審稿'
  const restoreName = '美術館｜典藏備份'
  const oldKey = 'finder-printmaking'
  const oldDoc = activity('夜間')
  const heading = oldDoc.root.children[0]!
  await store(page, csrf, '/sigil/pages/' + oldKey, {
    baseRevision: 0,
    doc: {
      ...oldDoc,
      root: {
        ...oldDoc.root,
        children: [
          {
            ...heading,
            children: [
              { id: 'printmaking-subject', type: 'text', tagName: 'strong', content: '版畫導覽' },
            ],
          },
        ],
      },
    },
  })
  const copy = await store(page, csrf, '/sigil/pages/' + oldKey + '/copies/' + randomUUID(), {
    name: copyName,
    doc: activity(documentTitle),
  })
  const restored = await store(page, csrf, '/sigil/restores/' + randomUUID(), {
    name: restoreName,
    doc: activity(documentTitle),
  })

  const other = await browser.newContext({ baseURL })
  try {
    const otherPage = await other.newPage()
    const otherCsrf = await login(otherPage, 'other@sigil.test')
    await seed(otherPage, otherCsrf, 'finder-private', documentTitle + '｜其他帳號')
  } finally {
    await other.close()
  }
  for (let i = 1; i <= 12; i++) {
    await seed(page, csrf, 'finder-trail-' + i, '城市走讀・第 ' + i + ' 場')
  }
  await page.getByRole('link', { name: '新增活動頁' }).click()
  await page.getByRole('textbox', { name: '活動名稱' }).fill('本週館藏公告')
  await page.getByRole('button', { name: '建立活動頁' }).click()
  await expect(titleOnCanvas(page)).toHaveText('本週館藏公告')
  const editorURL = page.url()
  const picker = page.locator('.activity-switcher:visible')
  await picker.getByText('切換活動頁', { exact: true }).click()
  const input = picker.getByRole('searchbox', { name: '搜尋活動頁', exact: true })
  const more = picker.getByRole('button', { name: '顯示更多活動' })
  const directory = picker.getByRole('link', { name: '所有活動頁' })
  const items = picker.locator('li')
  await expect(items).toHaveCount(10)
  await expect(items.filter({ hasText: documentTitle })).toHaveCount(0)
  await input.fill('城市走讀')
  await expect(items.filter({ hasText: '城市走讀' })).toHaveCount(10)
  await more.click()
  await expect(items).toHaveCount(12)
  await expect(more).toBeHidden()

  // Delay a real search response until the newer result is already on screen.
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let intercepted!: () => void
  const waiting = new Promise<void>((resolve) => {
    intercepted = resolve
  })
  let served!: () => void
  const finished = new Promise<void>((resolve) => {
    served = resolve
  })
  await page.route(
    (url) => url.pathname === '/activities' && url.searchParams.get('q') === '走讀',
    async (route) => {
      const response = await route.fetch()
      intercepted()
      await gate
      try {
        await route.fulfill({ response })
      } finally {
        served()
      }
    },
    { times: 1 },
  )
  try {
    await input.fill('走讀')
    await waiting
    await input.fill(documentTitle)
    await expect(items.filter({ hasText: documentTitle })).toHaveCount(3)
  } finally {
    release()
  }
  await finished
  await expect(items).toHaveCount(3)
  await expect(items.filter({ hasText: copyName })).toContainText(documentTitle)
  await expect(items.filter({ hasText: restoreName })).toContainText(documentTitle)
  await expect(picker.getByText(/其他帳號/)).toHaveCount(0)
  expect(new URL((await directory.getAttribute('href'))!, page.url()).searchParams.get('q')).toBe(
    documentTitle,
  )
  await takeScreenshot(page, info, 'activity-finder-desktop')
  await picker.getByRole('button', { name: /清除/ }).click()
  await expect(input).toHaveValue('')
  await expect(items).toHaveCount(10)
  await expect(items.filter({ hasText: documentTitle })).toHaveCount(0)
  expect(new URL((await directory.getAttribute('href'))!, page.url()).searchParams.has('q')).toBe(
    false,
  )

  await picker.getByText('切換活動頁', { exact: true }).click()
  const tree = page.getByRole('tree', { name: '圖層', exact: true })
  for (const name of ['活動頁', '主視覺', '活動簡介']) {
    const ancestor = tree.getByRole('treeitem', { name, exact: true })
    if ((await ancestor.getAttribute('aria-expanded')) === 'false')
      await ancestor.press('ArrowRight')
  }
  await tree.getByRole('treeitem', { name: '活動標題', exact: true }).click()
  const revisionTitle = '城市走讀・新展開幕公告'
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(revisionTitle)
  await expect(titleOnCanvas(page)).toHaveText(revisionTitle)
  await picker.getByText('切換活動頁', { exact: true }).click()
  await input.fill(documentTitle)
  const draftLink = picker.getByRole('link', { name: copyName, exact: true })
  const dismiss = page.waitForEvent('dialog').then(async (dialog) => {
    expect(dialog.type()).toBe('beforeunload')
    await dialog.dismiss()
  })
  await Promise.all([dismiss, draftLink.click({ noWaitAfter: true })])
  await expect(page).toHaveURL(editorURL)
  await expect(titleOnCanvas(page)).toHaveText(revisionTitle)
  await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
  await input.fill('城市走讀')
  await expect(items.filter({ hasText: '城市走讀' })).toHaveCount(10)
  await more.click()
  await expect(items).toHaveCount(12)
  await expect(picker.locator('[aria-current="page"]')).toHaveCount(0)
  const saved = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && new URL(r.url()).pathname.startsWith('/sigil/pages/'),
  )
  await page.getByRole('button', { name: '存檔', exact: true }).click()
  expect((await saved).status()).toBe(200)
  await expect(page.getByRole('button', { name: '存檔', exact: true })).toBeDisabled()
  await expect(input).toHaveValue('城市走讀')
  await expect(items).toHaveCount(13)
  await expect(picker.locator('[aria-current="page"]')).toHaveText(revisionTitle)
  await expect(items).toContainText(['城市走讀・第 1 場'])
  await expect(more).toBeHidden()
  await input.fill(revisionTitle)
  await expect(items).toHaveCount(1)
  await expect(picker.locator('[aria-current="page"]')).toHaveText(revisionTitle)
  await input.fill(documentTitle)
  await expect(items).toHaveCount(3)
  await directory.click()
  expect(new URL(page.url()).searchParams.get('q')).toBe(documentTitle)
  await expect(page.getByRole('searchbox', { name: '搜尋活動頁', exact: true })).toHaveValue(
    documentTitle,
  )
  const directoryRows = page.locator('.host-page-list li')
  await expect(directoryRows).toHaveCount(3)
  for (const workspace of [copyName, restoreName]) {
    await expect(directoryRows.filter({ hasText: workspace })).toContainText(documentTitle)
  }
  await page.getByRole('link', { name: restoreName, exact: true }).click()
  await expect(page).toHaveURL(new URL('/editor/' + restored.key, page.url()).href)
  await expect(page).toHaveTitle(restoreName + ' — Sigil')
  await expect(titleOnCanvas(page)).toHaveText(documentTitle)
  await page.reload()
  await expect(titleOnCanvas(page)).toHaveText(documentTitle)
  await page.goBack()
  await page.getByRole('link', { name: documentTitle, exact: true }).click()
  await expect(page).toHaveURL(new URL('/editor/' + oldKey, editorURL).href)
  await expect(page).toHaveTitle(documentTitle + ' — Sigil')
  await expect(titleOnCanvas(page)).toHaveText(documentTitle)
  await expect(titleOnCanvas(page).locator('strong')).toHaveText('版畫導覽')
  await page.goto(editorURL)
  await expect(titleOnCanvas(page)).toHaveText(revisionTitle)
  await info.attach('desktop-workflow', {
    contentType: 'application/json',
    body: JSON.stringify({
      initialRecent: 10,
      filteredPages: [10, 12],
      sharedHeadingMatches: 3,
      excludedOtherAccount: true,
      inlineHeadingReopened: documentTitle,
      copyKey: copy.key,
      restoreKey: restored.key,
      dirtyNavigationDismissed: true,
      savedHeadingReopened: revisionTitle,
      liveSearchBeforeAndAfterSave: { query: '城市走讀', before: 12, after: 13 },
      delayedResponsePreservedLatestQuery: true,
    }),
  })
})

test.describe('320px 觸控', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 700 } })

  test('在活動目錄搜尋、翻頁、清除，再從手機圖層切換工作區', async ({ page }, info) => {
    const csrf = await login(page)
    const query = '老城影展'
    const documentTitle = '老城影展：100%_放映會'
    const name = '週六｜底片修復小組'
    const restored = await store(page, csrf, '/sigil/restores/' + randomUUID(), {
      name,
      doc: activity(documentTitle),
    })
    for (let i = 1; i <= 11; i++) {
      await seed(page, csrf, 'finder-film-' + i, query + '・第 ' + i + ' 場')
    }
    const list = page.locator('.host-page-list li')
    const search = page.getByRole('searchbox', { name: '搜尋活動頁', exact: true })
    const submit = page.getByRole('button', { name: '搜尋', exact: true })
    async function searchFor(value: string) {
      await search.fill(value)
      const navigation = page.waitForRequest(
        (r) => r.isNavigationRequest() && new URL(r.url()).searchParams.get('q') === value,
      )
      await submit.tap()
      expect((await navigation).method()).toBe('GET')
      await expect(search).toHaveValue(value)
    }
    await searchFor(query)
    await expect(list).toHaveCount(10)
    for (const [label, count] of [
      ['下一頁', 2],
      ['上一頁', 10],
    ] as const) {
      await page.getByRole('link', { name: label, exact: true }).tap()
      await expect(search).toHaveValue(query)
      expect(new URL(page.url()).searchParams.get('q')).toBe(query)
      await expect(list).toHaveCount(count)
      if (count === 2) await expect(list.filter({ hasText: name })).toContainText(documentTitle)
    }
    await searchFor('%_')
    await expect(list).toHaveCount(1)
    await expect(list).toContainText(documentTitle)
    expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBe(320)
    await searchFor('放映會')
    await expect(list).toHaveCount(1)
    await takeScreenshot(page, info, 'activity-finder-mobile-directory')
    await searchFor('沒有這個影展')
    await expect(list).toHaveCount(0)
    await expect(page.getByText(/找不到|沒有符合/)).toBeVisible()
    await page.getByRole('link', { name: '清除搜尋' }).tap()
    await expect(search).toHaveValue('')
    expect(new URL(page.url()).search).toBe('')
    await expect(list).toHaveCount(10)

    await page.getByRole('link', { name: '老城影展・第 11 場', exact: true }).tap()
    await expect(titleOnCanvas(page)).toHaveText('老城影展・第 11 場')
    await page.getByRole('button', { name: '圖層／設定', exact: true }).tap()
    const picker = page.locator('.activity-switcher:visible')
    await picker.getByText('切換活動頁', { exact: true }).tap()
    await picker.getByRole('searchbox', { name: '搜尋活動頁', exact: true }).fill('%_')
    const result = picker.getByRole('link', { name, exact: true })
    await expect(result).toBeVisible()
    await expect(picker.locator('li')).toContainText(documentTitle)
    expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBe(320)
    await takeScreenshot(page, info, 'activity-finder-mobile-editor')
    await result.tap()
    await expect(page).toHaveURL(new URL('/editor/' + restored.key, page.url()).href)
    await expect(page).toHaveTitle(name + ' — Sigil')
    await expect(titleOnCanvas(page)).toHaveText(documentTitle)
    await info.attach('touch-workflow', {
      contentType: 'application/json',
      body: JSON.stringify({
        viewport: page.viewportSize(),
        searchMethod: 'GET',
        query,
        pageSizes: [10, 2, 10],
        literalQuery: '%_',
        literalMatches: 1,
        clearedQuery: true,
        noMatchCount: 0,
        switchedFromMobileLayers: true,
        reopenedWorkspace: name,
        documentTitle,
      }),
    })
  })
})
