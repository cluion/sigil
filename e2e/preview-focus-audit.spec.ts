import { expect, test, type Locator } from '@playwright/test'
import type { HistoryEngine, SigilDoc } from '@cluion/sigil-core'
import type { SigilEditor } from '@cluion/sigil'
import { readFile } from 'node:fs/promises'
import { prepareDemo } from './demo-fixture'

for (const touch of [false, true]) {
  test.describe(touch ? 'Focus finder at 320px' : 'Focus finder with the keyboard', () => {
    test.use({ viewport: { width: touch ? 320 : 1360, height: 740 }, hasTouch: touch })
    test('finds a named control without adding a synthetic tab step', async ({ page }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto('/fixtures/viewport-sdk.html?sections')
      await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            {
              id: 'morning',
              type: 'section',
              children: [
                { id: 'morning-title', type: 'text', tagName: 'h2', content: 'Morning sessions' },
                ...Array.from({ length: 18 }, (_, i) => ({
                  id: 'morning-' + i,
                  type: 'button',
                  content: i === 0 ? 'Reserve' : 'Morning option ' + i,
                })),
              ],
            },
            {
              id: 'evening',
              type: 'section',
              children: [
                { id: 'evening-title', type: 'text', tagName: 'h2', content: 'Evening sessions' },
                { id: 'evening-reserve', type: 'button', content: 'Reserve' },
                { id: 'evening-confirm', type: 'button', content: 'Confirm' },
              ],
            },
          ],
        })
      })
      await use(page.getByRole('button', { name: 'Preview', exact: true }))
      const frame = page.frameLocator('.sigil-canvas-iframe')
      const reserve = frame.locator('[data-sigil-id="evening-reserve"]')
      await reserve.evaluate((el) => {
        const doc = el.ownerDocument
        const button = (name: string) => {
          const node = doc.createElement('button')
          node.textContent = name
          return node
        }
        const disabled = button('Hidden test disabled')
        disabled.disabled = true
        const negative = button('Hidden test negative')
        negative.tabIndex = -1
        const details = doc.createElement('details')
        const summary = doc.createElement('summary')
        summary.textContent = 'More information'
        details.append(summary, button('Hidden test inside closed details'))
        const label = doc.createElement('label')
        label.append('Feedback')
        const field = doc.createElement('textarea')
        field.defaultValue = 'PreviewOnlyDraftValue'
        label.append(field)
        const temporary = button('Temporary option')
        temporary.id = 'temporary-node'
        el.parentElement!.append(disabled, negative, details, label, temporary)
        doc.querySelector('[data-sigil-id="morning-0"]')!.setAttribute('tabindex', '3')
      })
      await use(page.getByRole('button', { name: 'Keyboard focus audit', exact: true }))
      const panel = page.getByRole('region', { name: 'Keyboard focus audit' })
      const find = panel.getByRole('button', { name: 'Find focus targets' })
      await use(find)
      const finder = page.getByRole('dialog', { name: 'Find focus targets' })
      const search = finder.getByRole('searchbox')
      const results = finder.getByRole('list')
      await expect(search).toBeFocused()
      await expect(results.getByRole('listitem')).toHaveCount(16)
      await expect(results.getByText('tabindex="3"', { exact: false })).toBeVisible()
      await use(finder.getByRole('button', { name: 'Next page' }))
      await expect(results.getByRole('button', { name: /^Reserve Evening sessions/ })).toBeVisible()
      await expect(results.getByRole('button', { name: /^Confirm Evening sessions/ })).toBeVisible()
      for (const query of ['Hidden test', 'PreviewOnlyDraftValue']) {
        await search.fill(query)
        await expect(finder.getByRole('status')).toHaveText('No matching focus targets.')
      }
      await search.fill('Feedback')
      await expect(results.getByRole('button')).toHaveAccessibleName(/Feedback/)
      await search.fill('Temporary option')
      await frame.locator('#temporary-node').evaluate((el) => el.remove())
      await use(results.getByRole('button'))
      await expect(finder.getByRole('status')).toContainText('The list was refreshed.')

      await search.fill('evening reserve')
      await expect(results.getByRole('button')).toHaveAccessibleName(/Reserve.*Evening sessions/)
      await expect(finder.getByRole('status')).toHaveText('1 target')
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('focus-finder-320.png'),
          animations: 'disabled',
        })
      await search.press('Escape')
      await expect(finder).toBeHidden()
      await expect(find).toBeFocused()
      await use(find)
      await expect(search).toHaveValue('evening reserve')
      if (touch) await use(results.getByRole('button'))
      else {
        await search.press('ArrowDown')
        await expect(results.getByRole('button')).toBeFocused()
        await page.keyboard.press('Enter')
      }
      await expect(finder).toBeHidden()
      await expect(reserve).toBeFocused()
      await expect(reserve).toHaveAttribute('data-sigil-preview-focus-audit', '')
      await expect(panel.getByRole('status')).toHaveText('Continue from here · Reserve')
      await expect(panel.getByText('Recent focus steps')).toBeHidden()
      await page.keyboard.press('Tab')
      await expect(frame.locator('[data-sigil-id="evening-confirm"]')).toBeFocused()
      await expect(panel.getByRole('status')).toHaveText('1. Tab · Confirm')
      expect(errors).toEqual([])
    })

    test('finds positive focus priorities and restores document order without losing focus', async ({
      page,
    }, info) => {
      const errors = await prepareDemo(page)
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const baseline = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
        engine.update(engine.getTree().id, {
          children: [
            { id: 'first', type: 'button', content: 'First question' },
            {
              id: 'review',
              type: 'section',
              tagName: 'div',
              name: 'Review details',
              attributes: { tabindex: '2', 'aria-label': 'Review details' },
              children: [{ id: 'notes', type: 'text', content: 'Registration notes' }],
            },
            {
              id: 'locked',
              type: 'button',
              content: 'Locked shortcut',
              locked: true,
              attributes: { tabindex: '1' },
            },
          ],
        })
        return engine.toJSON()
      })
      const read = () =>
        page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON())
      await use(page.getByRole('button', { name: 'Preview', exact: true }))
      await use(page.getByRole('button', { name: 'Keyboard focus audit', exact: true }))
      const audit = page.getByRole('region', { name: 'Keyboard focus audit' })
      const frame = page.frameLocator('.sigil-canvas-iframe')
      const review = frame.locator('[data-sigil-id="review"]')
      const locked = frame.getByRole('button', { name: 'Locked shortcut', exact: true })
      const find = audit.getByRole('button', { name: 'Find focus targets' })
      const reset = audit.getByRole('button', { name: 'Use document order', exact: true })
      const finder = page.getByRole('dialog', { name: 'Find focus targets' })
      const search = finder.getByRole('searchbox')
      const filter = finder.getByRole('checkbox', { name: 'Prioritized targets only' })
      const results = finder.getByRole('list')

      await use(find)
      await filter.check()
      await expect(results.getByRole('listitem')).toHaveCount(2)
      await expect(results.getByRole('listitem').first()).toContainText('Locked shortcut')
      const lockedResult = results.getByRole('button', { name: /^Locked shortcut/ })
      await use(lockedResult)
      await expect(locked).toBeFocused()
      await expect(audit.getByRole('status')).toContainText('Focus priority tabindex="1"')
      await expect(reset).toBeHidden()

      await page.keyboard.press('Tab')
      await expect(review).toBeFocused()
      await expect(audit.getByRole('status')).toContainText('Focus priority tabindex="2"')
      await expect(reset).toBeVisible()
      if (touch && info.project.name === 'chromium') {
        await reset.scrollIntoViewIfNeeded()
        await page.screenshot({
          path: info.outputPath('focus-priority-320.png'),
          animations: 'disabled',
        })
      }
      await use(reset)
      await expect(review).toBeFocused()
      await expect(review).toHaveAttribute('tabindex', '0')
      await expect(audit.getByRole('status')).toHaveText(
        '“Review details” now follows document order.',
      )
      await expect(reset).toBeHidden()
      const updated = await read()
      expect(updated.root.children?.[1]?.attributes).toEqual({
        tabindex: '0',
        'aria-label': 'Review details',
      })
      expect(updated.root.children?.[2]).toEqual(baseline.root.children?.[2])
      await use(audit.getByText('Recent focus steps', { exact: true }))
      await expect(audit.getByRole('listitem')).toHaveCount(1)
      if (!touch) {
        const pendingDownload = page.waitForEvent('download')
        await use(audit.getByRole('button', { name: 'Download focus history', exact: true }))
        const download = await pendingDownload
        expect(await readFile((await download.path())!, 'utf8')).toContain(
          '1. Tab · Review details · Focus priority tabindex="2"',
        )
      }

      await use(find)
      await expect(filter).toBeChecked()
      await search.fill('Review details')
      await expect(finder.getByRole('status')).toHaveText('No matching prioritized targets.')
      await filter.uncheck()
      await expect(results.getByRole('button')).toHaveAccessibleName(/^Review details/)
      await use(finder.getByRole('button', { name: 'Close', exact: true }))
      await use(audit.getByRole('button', { name: 'Restart at the top' }))
      await page.keyboard.press('Tab')
      await expect(locked).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(frame.getByRole('button', { name: 'First question', exact: true })).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(review).toBeFocused()
      await page.evaluate(() => {
        const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
        ;(editor.engine as HistoryEngine).undo()
      })
      await expect(review).toHaveAttribute('tabindex', '2')
      expect(await read()).toEqual(baseline)
      expect(errors).toEqual([])
    })
  })
}

for (const position of ['fixed', 'sticky'] as const) {
  test(`focus audit flags an opaque ${position} header and keeps the original finding on revisit`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 320, height: 740 })
    const errors = await prepareDemo(page)
    await page.goto('/fixtures/viewport-sdk.html?sections')
    const original = await page.evaluate((position) => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      const root = engine.getTree()
      engine.update(root.id, {
        style: { ...root.style, position: 'relative', 'min-height': '440px' },
        children: [
          {
            id: 'nav-cover',
            type: 'section',
            tagName: 'header',
            attributes: { 'aria-label': 'Schedule navigation' },
            style: { position, top: '0', left: '0', width: '100%', 'z-index': '10' },
            children: [
              {
                id: 'cover-paint',
                type: 'section',
                style: { height: '110px', 'background-color': '#17233c', color: '#fff' },
                children: [
                  { id: 'nav-title', type: 'text', tagName: 'h2', content: 'Workshop schedule' },
                ],
              },
            ],
          },
          {
            id: 'occluded-button',
            type: 'button',
            content: 'Choose morning',
            style: { position: 'absolute', top: '54px', left: '20px' },
          },
          {
            id: 'visible-button',
            type: 'button',
            content: 'Choose afternoon',
            style: { position: 'absolute', top: '165px', left: '20px' },
          },
        ],
      })
      return engine.toJSON()
    }, position)

    await page.getByRole('button', { name: 'Preview', exact: true }).press('Enter')
    const frame = page.frameLocator('.sigil-canvas-iframe')
    const first = frame.getByRole('button', { name: 'Choose morning' })
    const second = frame.getByRole('button', { name: 'Choose afternoon' })
    const cover = frame.locator('[data-sigil-id="nav-cover"]')
    await expect(cover).toHaveCSS('position', position)
    await expect(cover).toHaveCSS('z-index', '10')
    await expect(frame.locator('[data-sigil-id="cover-paint"]')).toHaveCSS(
      'background-color',
      'rgb(23, 35, 60)',
    )
    const trigger = page.getByRole('button', { name: 'Keyboard focus audit', exact: true })
    const audit = page.getByRole('region', { name: 'Keyboard focus audit' })
    const status = audit.getByRole('status')
    const warning = 'Focus may be covered by Schedule navigation'
    await trigger.press('Enter')
    await page.keyboard.press('Tab')
    await expect(first).toBeFocused()
    await expect(status).toHaveText(`1. Tab · Choose morning ${warning}`)
    await page.keyboard.press('Shift+F8')
    await expect(status).toContainText(warning)
    await expect(first).not.toHaveAttribute('data-sigil-preview-focus-audit')

    if (position === 'sticky' && info.project.name === 'chromium')
      await page.screenshot({ path: info.outputPath('focus-obstruction-320.png') })

    await page.keyboard.press('Tab')
    await expect(second).toBeFocused()
    await expect(status).toHaveText('2. Tab · Choose afternoon')
    await audit.getByText('Recent focus steps').press('Enter')
    const visits = audit.getByRole('listitem')
    await expect(visits).toHaveCount(2)
    await expect(visits.first()).toContainText(warning)
    await expect(
      audit.getByRole('button', { name: 'Tab · Choose morning' }),
    ).toHaveAccessibleDescription(warning)
    await expect(visits.last()).not.toContainText(warning)

    await cover.evaluate((element: HTMLElement) => (element.style.opacity = '0.35'))
    await audit.getByRole('button', { name: 'Tab · Choose morning', exact: true }).press('Enter')
    await expect(first).toBeFocused()
    await expect(status).toHaveText('Continue from here · Choose morning')
    await expect(visits.first()).toContainText(warning)
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(status).toHaveText('4. Shift+Tab · Choose morning')
    await expect(visits.last()).not.toContainText(warning)

    const pending = page.waitForEvent('download')
    await audit.getByRole('button', { name: 'Download focus history' }).press('Enter')
    const download = await pending
    const report = await readFile((await download.path())!, 'utf8')
    expect(report).toContain(`1. Tab · Choose morning · ${warning}`)
    expect(report).toContain('4. Shift+Tab · Choose morning\n')
    expect(report.match(/Focus may be covered/g)).toHaveLength(1)
    expect(
      await page.evaluate(() =>
        (window as unknown as { __sigil: SigilEditor }).__sigil.engine.toJSON(),
      ),
    ).toEqual(original)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    expect(errors).toEqual([])
  })
}

test('Studio 記錄並下載實際 Tab 順序、返回方向與表單標籤', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const errors = await prepareDemo(page)
  const draft: SigilDoc = {
    version: 1,
    root: {
      id: 'tab-audit-page',
      type: 'section',
      children: [
        { id: 'heading', type: 'text', tagName: 'h1', content: '工作坊' },
        { id: 'schedule', type: 'button', content: '場次' },
        { id: 'register', type: 'button', content: '報名' },
      ],
    },
  }
  await page.addInitScript(
    (doc) => localStorage.setItem('sigil-demo-activity-v1', JSON.stringify(doc)),
    draft,
  )
  await page.goto('/activity/')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const register = frame.getByRole('button', { name: '報名' })
  const schedule = frame.getByRole('button', { name: '場次' })
  const textbox = frame.getByRole('textbox', { name: '參加者姓名' })
  const marker = 'data-sigil-preview-focus-audit'
  const trigger = page.getByRole('button', { name: '鍵盤焦點檢查' })
  const panel = page.getByRole('region', { name: '鍵盤焦點檢查' })
  const status = panel.getByRole('status')
  const downloadHistory = panel.getByRole('button', { name: '下載焦點紀錄', exact: true })
  const withPriority = (step: string, value: number, separator = ' ') =>
    `${step}${separator}焦點優先值 tabindex="${value}"`
  async function readReport() {
    const pending = page.waitForEvent('download')
    await downloadHistory.press('Enter')
    const report = await pending
    expect(report.suggestedFilename()).toBe('sigil-focus-audit.txt')
    return readFile(await report.path(), 'utf8')
  }
  await page.getByRole('button', { name: '預覽', exact: true }).press('Enter')
  await register.evaluate((button) => {
    const doc = button.ownerDocument
    // Exercise controls supplied by a host integration inside the rendered preview.
    button.setAttribute('tabindex', '1')
    doc.querySelector('[data-sigil-id="schedule"]')!.setAttribute('tabindex', '2')
    const unavailable = doc.createElement('button')
    unavailable.textContent = '額滿'
    unavailable.disabled = true
    const name = doc.createElement('input')
    name.setAttribute('aria-label', '參加者姓名')
    button.after(unavailable, name)
  })
  await trigger.press('Enter')
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await expect(trigger).toBeInViewport({ ratio: 1 })
  await expect(downloadHistory).toBeHidden()

  await panel.getByRole('button', { name: '尋找焦點元件' }).press('Enter')
  const finder = page.getByRole('dialog', { name: '尋找焦點元件' })
  const findControl = finder.getByRole('searchbox', { name: '搜尋名稱、區段或 HTML 標籤' })
  await findControl.fill('參加者')
  await findControl.press('Enter')
  await expect(textbox).toBeFocused()
  await expect(status).toHaveText('從此處繼續 · 參加者姓名')
  await expect(downloadHistory).toBeHidden()
  await panel.getByRole('button', { name: '從頁首重來' }).press('Enter')
  await page.keyboard.press('Tab')
  await expect(register).toBeFocused()
  await expect(register).toHaveAttribute(marker, '')
  await expect(status).toHaveText(withPriority('1. Tab · 報名', 1))
  await expect(panel.getByRole('button', { name: '改用文件順序' })).toBeHidden()
  await page.keyboard.press('Tab')
  await expect(schedule).toBeFocused()
  await expect(register).not.toHaveAttribute(marker)
  await expect(status).toHaveText(withPriority('2. Tab · 場次', 2))
  await page.keyboard.press('Tab')
  await expect(textbox).toBeFocused()
  await textbox.fill('只留在預覽的內容')
  await expect(status).toHaveText('3. Tab · 參加者姓名')
  await page.keyboard.press('Shift+Tab')
  await expect(schedule).toBeFocused()
  await expect(status).toHaveText(withPriority('4. Shift+Tab · 場次', 2))

  await panel.getByText('最近的焦點紀錄').click()
  await expect(panel.getByRole('button', { name: /^(Tab|Shift\+Tab) · / })).toHaveText([
    'Tab · 報名',
    'Tab · 場次',
    'Tab · 參加者姓名',
    'Shift+Tab · 場次',
  ])
  const width = await frame
    .locator('html')
    .evaluate((el) => el.ownerDocument.defaultView!.innerWidth)
  const report = await readReport()
  expect(report.split('\n')).toEqual([
    '鍵盤焦點檢查',
    expect.stringMatching(new RegExp(`^(桌面|平板|手機) · ${width} px$`)),
    '',
    withPriority('1. Tab · 報名', 1, ' · '),
    withPriority('2. Tab · 場次', 2, ' · '),
    '3. Tab · 參加者姓名',
    withPriority('4. Shift+Tab · 場次', 2, ' · '),
    '',
  ])
  expect(report).not.toContain('只留在預覽的內容')
  if (info.project.name === 'chromium') {
    await info.attach('focus-history-download-320', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  }
  const resume = panel.getByRole('button', { name: 'Tab · 報名', exact: true })
  await resume.press('Enter')
  await expect(register).toBeFocused()
  await expect(register).toHaveAttribute(marker, '')
  await expect(resume.locator('xpath=ancestor::li')).toHaveAttribute('aria-current', 'step')
  await expect(status).toHaveText(withPriority('從此處繼續 · 報名', 1))
  await expect(panel.getByRole('listitem')).toHaveCount(4)
  await page.keyboard.press('Tab')
  await expect(schedule).toBeFocused()
  await expect(status).toHaveText(withPriority('5. Tab · 場次', 2))

  await register.click()
  await expect(status).toContainText('5. Tab · 場次')
  await expect(register).not.toHaveAttribute(marker)
  await textbox.evaluate((element) => element.remove())
  const removedStep = panel.getByRole('button', { name: 'Tab · 參加者姓名', exact: true })
  await removedStep.press('Enter')
  await expect(removedStep).toBeFocused()
  await expect(status).toContainText('目前無法前往')
  await panel.getByRole('button', { name: 'Tab · 場次', exact: true }).last().press('Enter')
  await expect(schedule).toBeFocused()
  for (let move = 0; move < 50; move++) {
    await page.keyboard.press(move % 2 === 0 ? 'Shift+Tab' : 'Tab')
  }
  await expect(status).toHaveText(withPriority('55. Tab · 場次', 2))
  await expect(panel.getByRole('listitem')).toHaveCount(50)
  const limited = (await readReport()).trimEnd().split('\n')
  expect(limited[2]).toBe('以下為最近 50 筆，共 55 次焦點移動。')
  expect(limited.slice(4)).toHaveLength(50)
  expect(limited[4]).toBe(withPriority('6. Shift+Tab · 報名', 1, ' · '))
  expect(limited.at(-1)).toBe(withPriority('55. Tab · 場次', 2, ' · '))

  await panel.getByRole('button', { name: '編輯元件 場次', exact: true }).last().press('Enter')
  const returnToAudit = page.getByRole('button', { name: '返回鍵盤焦點檢查', exact: true })
  await returnToAudit.press('Enter')
  await expect(schedule).toBeFocused()
  await expect(panel.getByRole('listitem')).toHaveCount(50)
  await expect(panel.getByRole('listitem').last()).toHaveAttribute('aria-current', 'step')
  await page.keyboard.press('Shift+Tab')
  await expect(status).toHaveText(withPriority('56. Shift+Tab · 報名', 1))
  await expect(panel.getByRole('listitem')).toHaveCount(50)

  await panel.getByRole('button', { name: '從頁首重來' }).press('Enter')
  await expect(status).toContainText('按 Tab 前進')
  await page.keyboard.press('Tab')
  await expect(status).toHaveText(withPriority('1. Tab · 報名', 1))

  await panel.getByRole('button', { name: '關閉檢查' }).press('Enter')
  await expect(panel).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await expect(register).not.toHaveAttribute(marker)
  await expect(frame.locator('html')).not.toHaveAttribute('tabindex')

  await trigger.press('Enter')
  await page.keyboard.press('Tab')
  await panel.getByText('最近的焦點紀錄').press('Enter')
  await panel.getByRole('button', { name: '編輯元件 報名', exact: true }).press('Enter')
  await expect(returnToAudit).toBeInViewport({ ratio: 1 })
  await page.getByRole('textbox', { name: '內容', exact: true }).fill('立即報名')
  await page.getByRole('combobox', { name: '鍵盤焦點外框', exact: true }).selectOption('blue')
  await returnToAudit.press('Enter')
  const editedButton = frame.getByRole('button', { name: '立即報名' })
  await expect(editedButton).toBeFocused()
  const priority = await editedButton.evaluate((element: HTMLElement) => element.tabIndex)
  const resumed = '從此處繼續 · 立即報名'
  await expect(status).toHaveText(priority > 0 ? withPriority(resumed, priority) : resumed)
  await expect(panel.getByRole('listitem')).toHaveCount(1)
  await expect(panel.getByRole('button', { name: 'Tab · 報名', exact: true })).toBeVisible()
  if (info.project.name === 'chromium') {
    await info.attach('focus-history-restored-320', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  }
  await expect(returnToAudit).toBeHidden()
  await page.keyboard.press('Shift+F8')
  await expect(editedButton).toHaveCSS('outline-color', 'rgb(29, 78, 216)')
  const save = page.getByRole('button', { name: '存檔', exact: true })
  await save.click()
  await expect
    .poll(() =>
      page.evaluate(() => {
        const saved: SigilDoc = JSON.parse(localStorage.getItem('sigil-demo-activity-v1')!)
        return saved.root.children?.find((entry) => entry.id === 'register')
      }),
    )
    .toMatchObject({ content: '立即報名', attributes: { 'data-keyboard-focus-ring': 'blue' } })
  await expect(save).toBeDisabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(errors).toEqual([])
})

test('SDK focus outlines are undoable and render on a standalone exported page', async ({
  page,
  context,
}) => {
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  await page.evaluate(() => {
    const { engine } = (window as typeof window & { __sigil: SigilEditor }).__sigil
    engine.select('reserve-0')
  })
  const field = page.getByRole('combobox', { name: 'Keyboard focus outline', exact: true })
  await field.selectOption('yellow')
  await field.selectOption('')
  const readHtml = () =>
    page.evaluate(() =>
      (window as typeof window & { __sigil: SigilEditor }).__sigil.toHTML('static'),
    )
  expect(await readHtml()).not.toContain('data-sigil-keyboard-focus-ring')
  await page.evaluate(() => {
    const { engine } = (window as typeof window & { __sigil: SigilEditor<HistoryEngine> }).__sigil
    engine.undo()
  })
  await expect(field).toHaveValue('yellow')
  const exported = await context.newPage()
  await exported.setContent(await readHtml())
  const exportedButton = exported.getByRole('button', { name: 'Reserve a place' }).first()
  await expect(exportedButton).toHaveCSS('outline-style', 'none')
  await exported.keyboard.press('Tab')
  await expect(exportedButton).toBeFocused()
  await expect(exportedButton).toHaveCSS('outline-color', 'rgb(253, 224, 71)')
  await expect(exportedButton).toHaveCSS('outline-offset', '3px')
  await exported.close()
  expect(errors).toEqual([])
})

test('SDK keeps recorded focus steps when editing and returns to the exact control and width', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const baseline = await page.evaluate(() => {
    const { engine } = (window as typeof window & { __sigil: SigilEditor }).__sigil
    engine.update(engine.getTree().id, {
      children: [
        { id: 'locked-reserve', type: 'button', content: 'Reserve', locked: true },
        { id: 'open-reserve', type: 'button', content: 'Reserve' },
        { id: 'waitlist', type: 'button', content: 'Join waitlist' },
      ],
    })
    return engine.toJSON()
  })
  const widthTrigger = page.locator('.sigil-viewport-width-trigger')
  await widthTrigger.press('Enter')
  const width = page.getByRole('dialog', { name: 'Canvas width' }).getByRole('spinbutton')
  await width.fill('500')
  await width.press('Enter')
  await expect(widthTrigger).toHaveText('500 px')
  await page.getByRole('button', { name: 'Preview', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Keyboard focus audit' }).press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  const audit = page.getByRole('region', { name: 'Keyboard focus audit' })
  await expect(audit.getByRole('status')).toHaveText('2. Tab · Reserve')
  await page.keyboard.press('Shift+F8')
  await expect(audit.getByRole('button', { name: 'Mark focus' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await audit.getByText('Recent focus steps').press('Enter')
  await expect(audit.getByRole('listitem')).toHaveCount(2)
  const edit = audit.getByRole('button', { name: 'Edit component Reserve', exact: true })
  await expect(edit).toHaveCount(1)
  await expect(
    audit.getByRole('listitem').nth(1).getByRole('button', { name: 'Edit component Reserve' }),
  ).toBeVisible()
  await edit.press('Enter')
  await expect(audit).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Properties' })).toBeFocused()
  await expect(widthTrigger).toHaveText('500 px')
  const result = await page.evaluate(() => {
    const { engine } = (window as typeof window & { __sigil: SigilEditor }).__sigil
    return { document: engine.toJSON(), selection: engine.getSelection() }
  })
  expect(result).toEqual({ document: baseline, selection: 'open-reserve' })

  const frame = page.frameLocator('.sigil-canvas-iframe')
  const returnToAudit = page.getByRole('button', {
    name: 'Return to keyboard focus audit',
    exact: true,
  })
  await expect(returnToAudit).toBeInViewport({ ratio: 1 })
  await page.getByRole('textbox', { name: /^Content/ }).fill('Reserve a seat')
  await widthTrigger.press('Enter')
  await width.fill('650')
  await width.press('Enter')
  await expect(widthTrigger).toHaveText('650 px')
  await returnToAudit.press('Enter')
  await expect(frame.getByRole('button', { name: 'Reserve a seat', exact: true })).toBeFocused()
  await expect(audit.getByRole('status')).toHaveText('Continue from here · Reserve a seat')
  await expect(audit.getByRole('button', { name: 'Mark focus' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  const steps = audit.getByRole('listitem')
  await expect(steps).toHaveCount(2)
  await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step')
  await expect(
    steps.nth(1).getByRole('button', { name: 'Edit component Reserve a seat' }),
  ).toBeVisible()
  await expect(
    steps.nth(1).getByRole('button', { name: 'Tab · Reserve', exact: true }),
  ).toBeVisible()
  await expect(widthTrigger).toHaveText('500 px')
  await steps.nth(0).getByRole('button', { name: 'Tab · Reserve', exact: true }).press('Enter')
  await expect(frame.locator('[data-sigil-id="locked-reserve"]')).toBeFocused()
  await steps.nth(1).getByRole('button', { name: 'Tab · Reserve', exact: true }).press('Enter')
  await expect(frame.locator('[data-sigil-id="open-reserve"]')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(frame.getByRole('button', { name: 'Join waitlist' })).toBeFocused()
  await expect(audit.getByRole('status')).toHaveText('3. Tab · Join waitlist')
  const pendingDownload = page.waitForEvent('download')
  await audit.getByRole('button', { name: 'Download focus history' }).press('Enter')
  const download = await pendingDownload
  const log = await readFile((await download.path())!, 'utf8')
  expect(log).toContain('1. Tab · Reserve\n2. Tab · Reserve\n3. Tab · Join waitlist')

  await audit
    .getByRole('button', { name: 'Edit component Join waitlist', exact: true })
    .press('Enter')
  await page.evaluate(() => {
    const { engine } = (window as typeof window & { __sigil: SigilEditor }).__sigil
    engine.update('waitlist', { style: { display: 'none' } })
  })
  await returnToAudit.press('Enter')
  await expect(audit.getByRole('status')).toContainText('Press Tab from the top')
  await expect(steps).toHaveCount(3)
  await expect(audit.locator('[aria-current="step"]')).toHaveCount(0)
  await page.keyboard.press('Tab')
  await expect(frame.getByRole('button', { name: 'Reserve', exact: true })).toBeFocused()
  await expect(audit.getByRole('status')).toHaveText('4. Tab · Reserve')

  await audit.getByRole('button', { name: 'Restart at the top' }).press('Enter')
  await expect(steps).toHaveCount(0)
  await page.keyboard.press('Tab')
  await expect(audit.getByRole('status')).toHaveText('1. Tab · Reserve')
  expect(errors).toEqual([])
})

test('embedded audit shows the authored focus styles without leaving the current control', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const frame = page.frameLocator('.sigil-canvas-iframe')
  const first = frame.locator('[data-sigil-id="reserve-0"]')
  const second = frame.locator('[data-sigil-id="reserve-1"]')
  const trigger = page.getByRole('button', { name: 'Keyboard focus audit' })
  const audit = page.getByRole('region', { name: 'Keyboard focus audit' })
  const marker = audit.getByRole('button', { name: 'Mark focus', exact: true })
  await page.getByRole('button', { name: 'Preview', exact: true }).press('Enter')
  await first.evaluate((button) => {
    const doc = button.ownerDocument
    const style = doc.createElement('style')
    style.textContent = `
      [data-sigil-id='reserve-0']:focus-visible { outline: 2px dashed #8c315a; }
      [data-sigil-id='reserve-1']:focus-visible { outline: none; }
    `
    doc.head.append(style)
  })
  await trigger.press('Enter')
  await expect(marker).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Tab')
  await expect(first).toBeFocused()
  await expect(marker).toHaveAttribute('aria-pressed', 'true')
  await expect(first).toHaveCSS('outline-style', 'solid')

  await page.keyboard.press('Shift+F8')
  await expect(first).toBeFocused()
  await expect(marker).toHaveAttribute('aria-pressed', 'false')
  await expect(first).not.toHaveAttribute('data-sigil-preview-focus-audit')
  await expect(first).toHaveCSS('outline-style', 'dashed')
  await expect(first).toHaveCSS('outline-color', 'rgb(140, 49, 90)')

  await marker.click()
  await expect(first).toBeFocused()
  await expect(first).toHaveCSS('outline-style', 'solid')
  await marker.click()
  await expect(first).toBeFocused()
  await expect(first).toHaveCSS('outline-style', 'dashed')
  await expect(audit.getByRole('status')).toHaveText('1. Tab · Reserve a place')

  await page.keyboard.press('Tab')
  await expect(second).toBeFocused()
  await expect(second).toHaveCSS('outline-style', 'none')
  await expect(audit.getByRole('status')).toHaveText('2. Tab · Reserve a place')
  await audit.getByText('Recent focus steps', { exact: true }).press('Enter')
  await expect(audit.getByRole('button', { name: 'Download focus history' })).toBeVisible()

  await audit.getByRole('button', { name: 'Close audit' }).press('Enter')
  await trigger.press('Enter')
  await expect(marker).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Tab')
  await expect(first).toHaveCSS('outline-style', 'dashed')
  expect(errors).toEqual([])
})

test('embedded audit cleans up when resizing, picking or editing', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const trigger = page.getByRole('button', { name: 'Keyboard focus audit' })
  const panel = page.getByRole('region', { name: 'Keyboard focus audit' })
  const frame = page.frameLocator('.sigil-canvas-iframe')

  await page.getByRole('button', { name: 'Preview', exact: true }).press('Enter')
  await trigger.press('Enter')
  await page.locator('.sigil-viewport-width-trigger').press('Enter')
  const width = page
    .getByRole('dialog', { name: 'Canvas width' })
    .getByRole('spinbutton', { name: 'Width (px)' })
  await width.fill('500')
  await width.press('Enter')
  await expect(panel).toHaveCount(0)
  await expect(frame.locator('html')).not.toHaveAttribute('tabindex')

  await trigger.press('Enter')
  await page.keyboard.press('Tab')
  await expect(panel.getByRole('status')).toHaveText('1. Tab · Reserve a place')
  await page.getByRole('button', { name: 'Pick a component to edit' }).press('Enter')
  await expect(panel).toHaveCount(0)
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')

  await trigger.press('Enter')
  await page.keyboard.press('Tab')
  await expect(panel.getByRole('status')).toHaveText('1. Tab · Reserve a place')
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(trigger).toBeHidden()
  await expect(frame.locator('[data-sigil-preview-focus-audit]')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(errors).toEqual([])
})
