import { expect, test, type Dialog, type Locator, type Page } from '@playwright/test'
import type { SigilDoc } from '@cluion/sigil-core'
import { readFile } from 'node:fs/promises'
import { seedEditorPage } from './support/editor-page.js'

const title = '活版印刷開放日'
const workingTitle = '活版印刷開放日 · 新增下午場'
const doc: SigilDoc = {
  version: 1,
  meta: { title },
  root: {
    id: 'page',
    type: 'section',
    children: [
      { id: 'activity-title', type: 'text', tagName: 'h1', name: '活動標題', content: title },
      { id: 'intro', type: 'text', tagName: 'p', content: '帶一件想印的作品來體驗。' },
    ],
  },
}
const heading = (page: Page) =>
  page.frameLocator('iframe[title="編輯畫布"]').locator('[data-sigil-id="activity-title"]')
const recovery = (page: Page) => page.getByRole('dialog', { name: '找到未儲存的草稿', exact: true })
const action = (host: Page | Locator, name: string) =>
  host.getByRole('button', { name, exact: true })
const record = async (page: Page, key: string) =>
  (await page.request.get('/sigil/pages/' + key)).json()

async function reload(page: Page) {
  const confirm = (dialog: Dialog) => void dialog.accept()
  page.on('dialog', confirm)
  try {
    await page.reload()
  } finally {
    page.off('dialog', confirm)
  }
}

async function editTitle(page: Page, value: string, touch: boolean) {
  const target = heading(page)
  await target.scrollIntoViewIfNeeded()
  const { x, y, width, height } = (await target.boundingBox())!
  if (touch) {
    await page.touchscreen.tap(x + width / 2, y + height / 2)
    await action(page, '編輯 活動標題').tap()
    const panel = page.locator('[data-compact-panel="settings"]')
    await panel.getByRole('textbox', { name: '內容', exact: true }).fill(value)
    await action(panel, '關閉面板').tap()
  } else {
    await page.mouse.dblclick(x + width / 2, y + height / 2)
    await expect(target).toHaveAttribute('contenteditable', 'true')
    await target.fill(value)
  }
  await expect(target).toHaveText(value)
}

for (const touch of [false, true]) {
  test.describe(touch ? '320 px 草稿還原' : '桌面草稿還原', () => {
    test.use({
      viewport: touch ? { width: 320, height: 740 } : { width: 1440, height: 860 },
      hasTouch: touch,
    })
    test('同一分頁重新整理後繼續草稿，待存檔確認才更新伺服器', async ({ page }, info) => {
      const key = 'tab-recovery-' + (touch ? 'touch' : 'keyboard')
      await seedEditorPage(page, key, doc)
      await editTitle(page, workingTitle, touch)
      await expect(page.locator('.sigil-status-dirty')).toHaveText('未儲存')
      await reload(page)

      const modal = recovery(page)
      const resume = action(modal, '繼續編輯草稿')
      await expect(resume).toBeFocused()
      await expect(modal).toContainText(workingTitle)
      await expect(resume).toBeInViewport()
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'draft-recovery-mobile' : 'draft-recovery-desktop', {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      if (touch) await resume.tap()
      else {
        await resume.press('Escape')
        const reopen = action(page, '查看暫存草稿')
        await expect(reopen).toBeFocused()
        await reopen.press('Enter')
        await expect(resume).toBeFocused()
        await resume.press('Enter')
      }
      await expect(modal).toBeHidden()
      await expect(heading(page)).toHaveText(workingTitle)
      const save = action(page, '存檔')
      await expect(save).toBeFocused()
      await expect(save).toBeEnabled()
      expect(await record(page, key)).toMatchObject({ revision: 1, doc })

      const saving = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
      )
      if (touch) await save.tap()
      else await save.press('Enter')
      expect((await saving).status()).toBe(200)
      await expect(save).toBeDisabled()
      await reload(page)
      await expect(heading(page)).toHaveText(workingTitle)
      await expect(modal).toBeHidden()
      expect((await record(page, key)).revision).toBe(2)
    })
  })
}

test('讀取中斷仍可備份，伺服器版本已變更時保留兩份內容', async ({ page }, info) => {
  const key = 'tab-recovery-stale'
  await seedEditorPage(page, key, doc)
  await editTitle(page, workingTitle, false)
  const otherTitle = '活動已額滿 · 候補開放'
  const serverDoc = structuredClone(doc)
  serverDoc.root.children![0]!.content = otherTitle
  const csrf = (await page.locator('meta[name="csrf-token"]').getAttribute('content'))!
  expect(
    (
      await page.request.put('/sigil/pages/' + key, {
        headers: { 'X-CSRF-TOKEN': csrf },
        data: { baseRevision: 1, doc: serverDoc },
      })
    ).status(),
  ).toBe(200)

  await page.route('**/sigil/pages/' + key, (route) => route.fulfill({ status: 503 }), { times: 1 })
  await reload(page)
  const modal = recovery(page)
  const download = action(modal, '下載草稿備份')
  await expect(download).toBeFocused()
  await expect(modal).toContainText('目前無法確認伺服器版本')
  await download.press('Escape')
  await expect(action(page, '查看暫存草稿')).toBeVisible()
  await action(page, '重新載入').press('Enter')
  await expect(modal).toContainText('伺服器上的活動版本已變更')
  await expect(action(modal, '繼續編輯草稿')).toBeHidden()
  await expect(download).toBeFocused()
  if (info.project.name === 'chromium')
    await info.attach('draft-recovery-conflict', {
      contentType: 'image/png',
      body: await page.screenshot({ animations: 'disabled' }),
    })

  const downloading = page.waitForEvent('download')
  await download.press('Enter')
  const file = info.outputPath('recovered-backup.json')
  await (await downloading).saveAs(file)
  const snapshot = JSON.parse(await readFile(file, 'utf8')) as SigilDoc
  expect(snapshot.root.children![0]?.content).toBe(workingTitle)
  expect(await record(page, key)).toMatchObject({ revision: 2, doc: serverDoc })

  await action(modal, '捨棄暫存草稿').press('Enter')
  await expect(heading(page)).toHaveText(otherTitle)
  await expect(action(page, '存檔')).toBeDisabled()
  await reload(page)
  await expect(heading(page)).toHaveText(otherTitle)
  await expect(modal).toBeHidden()
})

test('存檔回覆前繼續編輯，暫存草稿會沿用已確認的新版本', async ({ page }) => {
  const key = 'tab-recovery-in-flight'
  await seedEditorPage(page, key, doc)
  await editTitle(page, workingTitle, false)
  let release!: () => void
  let started!: () => void
  const holdResponse = new Promise<void>((resolve) => {
    release = resolve
  })
  const requestStarted = new Promise<void>((resolve) => {
    started = resolve
  })
  await page.route(
    '**/sigil/pages/' + key,
    async (route) => {
      started()
      await holdResponse
      await route.continue()
    },
    { times: 1 },
  )
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
  )
  const nextTitle = workingTitle + '（調整地點）'
  try {
    await action(page, '存檔').press('Enter')
    await requestStarted
    await editTitle(page, nextTitle, false)
    await expect(page.locator('.sigil-status-dirty')).toHaveText('儲存中…')
  } finally {
    release()
  }
  expect((await saved).status()).toBe(200)
  await expect(page.locator('#page-status')).toContainText('仍有新的修改待儲存')
  const firstRevision = await record(page, key)
  expect(firstRevision.revision).toBe(2)
  expect(firstRevision.doc.root.children[0].content).toBe(workingTitle)

  await reload(page)
  const modal = recovery(page)
  await expect(modal).toContainText(nextTitle)
  await action(modal, '繼續編輯草稿').press('Enter')
  await expect(heading(page)).toHaveText(nextTitle)
  const final = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().endsWith('/sigil/pages/' + key),
  )
  await action(page, '存檔').press('Enter')
  expect((await final).status()).toBe(200)
  const lastRevision = await record(page, key)
  expect(lastRevision.revision).toBe(3)
  expect(lastRevision.doc.root.children[0].content).toBe(nextTitle)
})
