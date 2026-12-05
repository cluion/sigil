import { expect, test, type Page } from '@playwright/test'
import { storedActivityTemplates } from './activity-template-store'
import { prepareDemo } from './demo-fixture'

test('兩個分頁同時更新同一個範本，只寫入一個版本並讓另一方重新選擇', async ({ page, context }) => {
  const templateId = 'workshop-sessions'
  const key = 'sigil-demo-activity-template-v1:' + templateId
  const other = await context.newPage()
  const firstErrors = await prepareDemo(page)
  const otherErrors = await prepareDemo(other)
  await page.route('**/__template-seed', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  )
  await page.goto('/__template-seed')
  await page.evaluate(
    ({ key }) => {
      localStorage.setItem(
        'sigil-demo-activity-v1',
        JSON.stringify({
          version: 1,
          root: {
            id: 'page',
            type: 'section',
            children: [
              { id: 'first', type: 'text', tagName: 'p', name: '上午版', content: '上午十點報到' },
              { id: 'second', type: 'text', tagName: 'p', name: '下午版', content: '下午三點報到' },
            ],
          },
        }),
      )
      localStorage.setItem(
        key,
        JSON.stringify({
          label: '報到提醒',
          category: '通知',
          icon: 'clock',
          document: JSON.stringify({
            version: 1,
            root: { id: 'old', type: 'text', content: '原報到時間' },
          }),
        }),
      )
    },
    { key },
  )
  await page.goto('/activity/')
  await other.goto('/activity/')
  async function chooseTarget(editor: Page, source: string) {
    await editor.getByRole('treeitem', { name: source, exact: true }).click()
    await editor.getByRole('button', { name: '存為範本', exact: true }).click()
    const dialog = editor.getByRole('dialog', { name: '存為範本', exact: true })
    await dialog.getByRole('radio', { name: '更新現有範本' }).check()
    await dialog.getByRole('combobox', { name: '要更新的範本' }).selectOption(templateId)
    return dialog
  }
  const firstDialog = await chooseTarget(page, '上午版')
  const otherDialog = await chooseTarget(other, '下午版')
  const update = { name: '更新範本', exact: true }
  const submit = (editor: Page) => editor.getByRole('button', update).click()
  await Promise.all([submit(page), submit(other)])
  const notices = () =>
    Promise.all(
      [firstDialog, otherDialog].map((dialog) =>
        dialog.locator('[role="status"][aria-atomic="true"]').innerText(),
      ),
    )
  const saved = '已更新「報到提醒」。'
  const conflict = '所選範本已變更或移除。請重新載入並選擇範本。'
  await expect.poll(async () => (await notices()).sort()).toEqual([saved, conflict].sort())
  const firstWon = (await notices())[0] === saved
  const remaining = firstWon ? otherDialog : firstDialog
  const expected = firstWon ? '上午十點報到' : '下午三點報到'
  await expect(remaining.getByRole('button', update)).toBeDisabled()
  await remaining.getByRole('button', { name: '重新載入範本' }).click()
  await expect(remaining.getByRole('combobox')).toHaveValue('')
  await remaining.getByRole('combobox').selectOption(templateId)
  const stored = (await storedActivityTemplates(other))[templateId]!
  expect(stored).toMatchObject({ label: '報到提醒', category: '通知', icon: 'clock' })
  expect(JSON.parse(stored.document).root.content).toBe(expected)
  await remaining.getByRole('button', { name: '取消', exact: true }).click()
  expect([...firstErrors, ...otherErrors]).toEqual([])
})
