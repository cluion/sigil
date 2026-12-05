import { expect, test, type Page } from '@playwright/test'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { writeFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'

// The restore, open and save each carry a full-size document.
test.use({ trace: 'off' })

async function storedPage(page: Page, key: string): Promise<{ revision: number; doc: SigilDoc }> {
  const response = await page.request.get('/sigil/pages/' + key, {
    headers: { Accept: 'application/json' },
  })
  expect(response.status()).toBe(200)
  return response.json()
}

test('從備份還原達 1 MiB 和 5,000 個元件的活動後，等長修改可以儲存及重開', async ({
  page,
}, info) => {
  const limit = 1_048_576
  const maxNodes = 5000
  const title = '冬季版畫'
  const revised = '春季版畫'
  const heading: ComponentNode = {
    id: 'activity-title',
    type: 'text',
    tagName: 'h1',
    name: '活動標題',
    content: title,
  }
  const children: ComponentNode[] = [heading]
  const doc: SigilDoc = {
    version: 1,
    root: { id: 'activity-root', type: 'section', name: '活動頁', children },
  }
  const notes: ComponentNode[] = []
  let nodes = 2
  while (nodes < maxNodes) {
    const group: ComponentNode[] = []
    children.push({ id: 'hall-' + nodes++, type: 'section', children: group })
    while (nodes < maxNodes && group.length < 49) {
      const note: ComponentNode = {
        id: 'workshop-' + nodes++,
        type: 'text',
        content: 'Workshop note ',
      }
      notes.push(note)
      group.push(note)
    }
  }
  const missing = limit - Buffer.byteLength(JSON.stringify(doc))
  const padding = Math.floor(missing / notes.length)
  const extra = missing % notes.length
  notes.forEach((note, index) => {
    note.content += 'x'.repeat(padding + (index < extra ? 1 : 0))
  })
  expect(Buffer.byteLength(JSON.stringify(doc))).toBe(limit)
  expect(Buffer.byteLength(title)).toBe(Buffer.byteLength(revised))
  const legacyBackup = JSON.stringify(doc, null, 2)
  const file = info.outputPath('original-format-backup.json')
  await writeFile(file, legacyBackup)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/activities')
  await page.getByLabel('電子郵件').fill('editor@sigil.test')
  await page.getByLabel('密碼').fill('Sigil-e2e-only-password-2026')
  await page.getByRole('button', { name: '登入', exact: true }).click()
  await page.getByRole('button', { name: '從備份還原', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '從備份還原' })
  const picker = page.waitForEvent('filechooser')
  await dialog.getByLabel('備份檔案').click()
  await (await picker).setFiles(file)
  await expect(dialog.getByRole('region', { name: '備份內容' })).toContainText(
    '5000 個元件 · 0 張圖片',
  )
  await expect(dialog.getByLabel('新活動名稱')).toHaveValue(title + '（還原）')
  const createResponse = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname.startsWith('/sigil/restores/') && r.request().method() === 'PUT',
  )
  await dialog.getByRole('button', { name: '建立新活動' }).click()
  const created = await createResponse
  expect(created.status()).toBe(201)
  const { key } = await created.json()
  await dialog.getByRole('link', { name: '開啟活動' }).click()
  const canvasTitle = page
    .frameLocator('iframe[title="編輯畫布"]')
    .locator('[data-sigil-id="activity-title"]')
  await expect(canvasTitle).toHaveText(title)
  const original = await storedPage(page, key)
  expect(original.revision).toBe(1)
  expect(isDeepStrictEqual(original.doc, doc)).toBe(true)
  const rootLayer = page.getByRole('treeitem', { name: '活動頁', exact: true })
  if ((await rootLayer.getAttribute('aria-expanded')) === 'false')
    await rootLayer.press('ArrowRight')
  await page.getByRole('treeitem', { name: '活動標題', exact: true }).click()
  await page
    .locator('.sigil-inspector')
    .getByRole('textbox', { name: '內容', exact: true })
    .fill(revised)
  await expect(canvasTitle).toHaveText(revised)
  const saving = page.waitForResponse(
    (r) => new URL(r.url()).pathname === '/sigil/pages/' + key && r.request().method() === 'PUT',
  )
  await page.getByRole('button', { name: '存檔', exact: true }).click()
  const updated = await saving
  expect(updated.status()).toBe(200)
  const requestBytes = updated.request().postDataBuffer()!.length
  expect(requestBytes).toBeGreaterThan(limit)
  await page.reload()
  await expect(canvasTitle).toHaveText(revised)
  const stored = await storedPage(page, key)
  heading.content = revised
  expect(stored.revision).toBe(2)
  expect(Buffer.byteLength(JSON.stringify(stored.doc))).toBe(limit)
  expect(isDeepStrictEqual(stored.doc, doc)).toBe(true)
  await info.attach('backup-at-limit', {
    contentType: 'application/json',
    body: JSON.stringify({
      nodes,
      compactBytes: limit,
      downloadedFormatBytes: Buffer.byteLength(legacyBackup),
      saveRequestBytes: requestBytes,
      originalTitle: title,
      reopenedTitle: revised,
      createStatus: created.status(),
      saveStatus: updated.status(),
      finalRevision: stored.revision,
      onlyTitleChanged: true,
    }),
  })
})
