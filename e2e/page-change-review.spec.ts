import { expect, test, type Locator } from '@playwright/test'
import type { SigilEditor } from '@cluion/sigil'
import type { HistoryEngine } from '@cluion/sigil-core'
import { prepareDemo } from './demo-fixture'

test.use({ trace: { mode: 'retain-on-failure', snapshots: false } })

for (const touch of [false, true]) {
  test.describe(touch ? '歷程批次還原' : '草稿批次還原', () => {
    test.use({ viewport: { width: touch ? 320 : 1280, height: 810 }, hasTouch: touch })

    test('跨搜尋保留勾選，整批還原後可一次復原', async ({ page }, info) => {
      await prepareDemo(page)
      await page.goto('/fixtures/viewport-sdk.html?sections')
      const use = (control: Locator) => (touch ? control.tap() : control.press('Enter'))
      const toggle = (control: Locator) => (touch ? control.tap() : control.press('Space'))
      const button = (scope: Locator, name: string) =>
        scope.getByRole('button', { name, exact: true })
      await use(page.getByRole('button', { name: 'Mobile', exact: true }))
      const canvas = page.frameLocator('iframe[title="Canvas"]')
      const morning = canvas.locator('[data-sigil-id="session-0"]')
      const evening = canvas.locator('[data-sigil-id="session-1"]')
      await expect(morning).toHaveText('Morning session')
      const originalSize = await evening.evaluate((node) => getComputedStyle(node).fontSize)
      const before = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        const source = engine.getHistory().currentId
        const originalTitle = engine.toJSON().meta?.seoTitle
        engine.update('session-0', { content: 'Morning draft' })
        engine.update('session-1', {
          content: 'Evening draft',
          responsiveStyles: { mobile: { 'font-size': '37px', color: '#284f67' } },
        })
        engine.updatePageMetadata!(engine.toJSON().meta, {
          seoTitle: 'Draft browser tab',
          direction: 'rtl',
        })
        return { source, originalTitle, history: engine.getHistory(), draft: engine.toJSON() }
      })
      await expect(evening).toHaveCSS('font-size', '37px')

      if (touch) {
        await use(page.getByRole('button', { name: 'Edit history', exact: true }))
        const history = page.getByRole('dialog', { name: 'Edit history', exact: true })
        await history.locator('[data-history-id="' + before.source + '"]').tap()
        await use(button(history, 'Restore individual fields'))
      } else {
        await use(page.getByRole('button', { name: 'Search commands', exact: true }))
        const query = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
        await query.fill('Review unsaved changes')
        await query.press('Enter')
      }
      const review = page.getByRole('dialog', {
        name: touch ? 'Restore fields from history' : 'Review unsaved changes',
        exact: true,
      })
      const filter = review.getByRole('combobox', { name: 'Change type' })
      const search = review.getByRole('searchbox', { name: 'Search changes' })
      const choose = (name: string) =>
        review.getByRole('checkbox', { name: 'Restore “' + name + '”', exact: true })
      const back = button(review, 'Back to changes')
      await search.fill('Morning draft')
      const first = button(review, 'Morning draft · Edited')
      await use(first)
      await toggle(choose('Content'))
      await use(back)
      await expect(first).toBeFocused()
      await expect(first).toHaveAccessibleDescription('1 selected')
      await search.fill('Evening draft')
      await use(button(review, 'Evening draft · Edited'))
      await toggle(choose('Mobile style · font-size'))
      await expect(choose('Mobile style · color')).not.toBeChecked()
      await use(back)
      await search.fill('Draft browser tab')
      await use(button(review, 'Page details · Edited'))
      await toggle(choose('Browser tab title'))
      await use(back)

      await filter.selectOption('queued')
      await expect(search).toHaveValue('')
      await expect(review.getByRole('listitem')).toHaveCount(3)
      await expect(review.getByRole('status')).toContainText('3 fields selected across 3 items.')
      await use(first)
      await expect(choose('Content')).toBeChecked()
      const navigation = review.getByRole('group', { name: 'Browse matching changes' })
      await expect(navigation).toContainText('2 of 3 changes')
      await use(button(review, 'Preview before and after'))
      const tablet = button(review, 'Tablet')
      const sync = button(review, 'Sync scrolling')
      const versions = review.getByRole('group', { name: 'Preview version', exact: true })
      const widthTrigger = review.getByRole('button', { name: /^Preview width \(/ })
      const widthDialog = page.getByRole('dialog', { name: 'Preview width', exact: true })
      async function setWidth(value: string) {
        await use(widthTrigger)
        await widthDialog.getByRole('spinbutton', { name: 'Width (px)', exact: true }).fill(value)
        await use(button(widthDialog, 'Apply'))
        await expect(widthDialog).toBeHidden()
      }
      const expectWidths = async (width: number) => {
        await expect(review.locator('iframe')).toHaveCount(2)
        for (const frame of await review.locator('iframe').all())
          await expect
            .poll(() => frame.evaluate((el: HTMLIFrameElement) => el.contentWindow?.innerWidth))
            .toBe(width)
      }
      await setWidth('612')
      await expect(tablet).toHaveAttribute('aria-pressed', 'true')
      await expectWidths(612)
      await use(button(review, 'Mobile'))
      await expectWidths(375)
      await use(tablet)
      await expectWidths(612)
      await use(sync)
      await use(button(navigation, 'Next change'))
      await expect(button(navigation, 'Next change')).toBeFocused()
      await expect(button(navigation, 'Next change')).toBeDisabled()
      await expect(navigation).toContainText('3 of 3 changes')
      await expect(navigation).toContainText('Evening draft')
      await expect(tablet).toHaveAttribute('aria-pressed', 'true')
      await expectWidths(612)
      await expect(sync).toHaveAttribute('aria-pressed', 'true')
      await expect(
        review.getByText('The other preview has no matching reading position.'),
      ).toBeHidden()
      for (const [index, name] of ['Source step', 'Current draft'].entries()) {
        if (touch) await use(button(versions, name))
        await expect(
          review
            .frameLocator('iframe')
            .nth(index)
            .locator('[data-sigil-preview-focus="outlined"][data-sigil-id="session-1"]'),
        ).toBeVisible()
      }
      if (touch && info.project.name === 'chromium')
        await page.screenshot({
          path: info.outputPath('review-next-change-320.png'),
          animations: 'disabled',
        })
      await use(sync)
      await use(widthTrigger)
      await use(button(widthDialog, 'Use device preset'))
      await expectWidths(768)
      await use(button(review, 'Back to field changes'))
      await expect(choose('Mobile style · font-size')).toBeChecked()
      await use(button(navigation, 'Previous change'))
      await expect(choose('Content')).toBeChecked()
      await use(back)
      await expect(first).toBeFocused()
      await expect(morning).toHaveText('Morning draft')
      const preview = button(review, 'Preview restore result')
      await use(preview)
      await setWidth('420')
      await expectWidths(420)
      const original = review
        .getByRole('region', { name: 'Current draft', exact: true })
        .frameLocator('iframe')
      const resultPane = review.getByRole('region', {
        name: 'After restoring selected fields',
        exact: true,
      })
      const result = resultPane.frameLocator('iframe')
      const resultEvening = result.locator('[data-sigil-id="session-1"]')
      if (touch) await use(button(versions, 'Current draft'))
      await expect(original.getByText('Morning draft', { exact: true })).toBeVisible()
      await expect(original.locator('[data-sigil-id="session-1"]')).toHaveCSS('font-size', '37px')
      if (touch) await use(button(versions, 'After restoring selected fields'))
      await expect(result.getByText('Morning session', { exact: true })).toBeVisible()
      await expect(resultEvening).toHaveText('Evening draft')
      await expect(resultEvening).toHaveCSS('font-size', originalSize)
      await expect(resultEvening).toHaveCSS('color', 'rgb(40, 79, 103)')
      await expect(result.locator('html')).toHaveAttribute('dir', 'rtl')
      if (touch) await expect(resultPane.locator('iframe')).toBeInViewport({ ratio: 0.99 })
      if (info.project.name === 'chromium')
        await info.attach(touch ? 'restore-result-history-320' : 'restore-result-draft-desktop', {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })

      const edit = button(review, 'Edit this layer’s selections')
      const resume = button(review, 'Back to batch preview')
      await use(button(review, 'Next selected layer'))
      await use(edit)
      await expect(choose('Mobile style · font-size')).toBeChecked()
      await toggle(choose('Mobile style · color'))
      await use(resume)
      await expect(edit).toBeFocused()
      await expectWidths(420)
      await expect(resultEvening).not.toHaveCSS('color', 'rgb(40, 79, 103)')
      await use(edit)
      await toggle(choose('Mobile style · color'))
      await use(resume)
      await expect(resultEvening).toHaveCSS('color', 'rgb(40, 79, 103)')
      const afterPreview = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        return { history: engine.getHistory(), draft: engine.toJSON() }
      })
      expect(afterPreview).toEqual({ history: before.history, draft: before.draft })
      await use(back)
      await expect(preview).toBeFocused()
      await expect(filter).toHaveValue('queued')
      await use(preview)
      await use(button(review, 'Restore selected fields (3)'))
      await expect(review.getByRole('status')).toContainText(
        '3 fields restored. You can undo this.',
      )
      await expect(morning).toHaveText('Morning session')
      await expect(evening).toHaveText('Evening draft')
      await expect(evening).toHaveCSS('font-size', originalSize)
      await expect(evening).toHaveCSS('color', 'rgb(40, 79, 103)')
      const restored = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        return { meta: engine.toJSON().meta, history: engine.getHistory() }
      })
      expect(restored.meta?.seoTitle).toBe(before.originalTitle)
      expect(restored.meta?.direction).toBe('rtl')
      expect(restored.history.entries).toHaveLength(before.history.entries.length + 1)
      expect(restored.history.entries.at(-2)?.id).toBe(before.history.currentId)
      await use(button(review, touch ? 'Back to history' : 'Close'))
      const undone = await page.evaluate(() => {
        const { engine } = (window as unknown as { __sigil: SigilEditor<HistoryEngine> }).__sigil
        engine.undo()
        return { id: engine.getHistory().currentId, draft: engine.toJSON() }
      })
      expect(undone.id).toBe(before.history.currentId)
      expect(undone.draft).toEqual(before.draft)
    })
  })
}

test('the SDK can filter changes, refresh a stale comparison and restore selected fields', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 760 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const title = 'Review unsaved changes'
  await expect(
    page.frameLocator('iframe[title="Canvas"]').getByText('Morning session'),
  ).toBeVisible()
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const root = engine.getTree().id
    engine.batch(() => {
      engine.move('session-0', root)
      engine.remove('reserve-1')
      engine.update('session-1', {
        content: 'Evening session update',
        responsiveStyles: { mobile: { color: '#1d4ed8' } },
      })
      for (let i = 1; i <= 33; i++)
        engine.insert(root, {
          id: 'change-review-note-' + i,
          type: 'text',
          tagName: 'p',
          content: 'Additional note ' + i,
        })
    })
  })

  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  const query = palette.getByRole('combobox')
  await query.fill(title)
  await expect(palette.getByRole('option', { name: title, exact: true })).toBeVisible()
  await query.press('Enter')
  const review = page.getByRole('dialog', { name: title, exact: true })
  const filter = review.getByRole('combobox', { name: 'Change type' })
  const search = review.getByRole('searchbox', { name: 'Search changes' })
  const rows = review.getByRole('listitem')
  const preview = review.getByRole('button', { name: 'Preview before and after', exact: true })
  const back = review.getByRole('button', { name: 'Back to field changes', exact: true })
  const saved = review.getByRole('region', { name: 'Reference version', exact: true })
  const current = review.getByRole('region', { name: 'Current draft', exact: true })
  const versions = review.getByRole('group', { name: 'Preview version', exact: true })
  const originalVersion = versions.getByRole('button', { name: 'Reference version', exact: true })
  const currentVersion = versions.getByRole('button', { name: 'Current draft', exact: true })
  await expect(search).toBeFocused()
  await filter.selectOption('added')
  await expect(rows).toHaveCount(30)
  await review.getByRole('button', { name: 'Show more changes', exact: true }).press('Enter')
  await expect(rows).toHaveCount(33)
  await expect(review.getByRole('button', { name: 'Additional note 31 · Added' })).toBeFocused()
  await search.fill('Additional note')
  await expect(rows).toHaveCount(30)
  await review.getByRole('button', { name: 'Additional note 30 · Added' }).press('Enter')
  const navigation = review.getByRole('group', { name: 'Browse matching changes' })
  await expect(navigation).toContainText('30 of 33 changes')
  await navigation.getByRole('button', { name: 'Next change' }).press('Enter')
  await expect(navigation).toContainText('31 of 33 changes')
  await expect(navigation.getByRole('heading')).toHaveText('Additional note 31')
  await review.getByRole('button', { name: 'Back to changes', exact: true }).press('Enter')
  await expect(review.getByRole('button', { name: 'Additional note 31 · Added' })).toBeFocused()
  await expect(filter).toHaveValue('added')
  await expect(search).toHaveValue('Additional note')
  await search.fill('')

  await filter.selectOption('removed')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Removed')
  await rows.first().getByRole('button').press('Enter')
  await preview.press('Enter')
  await originalVersion.press('Enter')
  await expect(current).toBeHidden()
  await expect(
    saved.frameLocator('iframe').locator('[data-sigil-preview-focus="outlined"]'),
  ).toHaveText('Reserve a place')
  await currentVersion.press('Enter')
  await expect(
    current.getByText('This version omits the component. The preview shows its container.'),
  ).toBeVisible()
  await expect(
    current.frameLocator('iframe').locator('[data-sigil-preview-focus=""]'),
  ).toContainText('Evening session update')
  await back.press('Enter')
  await expect(preview).toBeFocused()
  await review.getByRole('button', { name: 'Back to changes', exact: true }).press('Enter')
  await filter.selectOption('moved')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Morning session')
  await filter.selectOption('edited')
  await search.fill('Evening')
  const edited = review.getByRole('button', {
    name: 'Evening session update · Edited',
    exact: true,
  })
  await edited.press('Enter')
  await expect(review.getByText('Evening session', { exact: true })).toBeVisible()
  const content = review.getByRole('checkbox', { name: 'Restore “Content”', exact: true })
  const restore = review.getByRole('button', { name: /^Restore selected fields/ })
  await expect(restore).toBeDisabled()
  await content.press('Space')
  const beforePreview = await page.evaluate(() =>
    (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON(),
  )
  await preview.press('Enter')
  const savedHeading = saved.frameLocator('iframe').locator('[data-sigil-preview-focus="outlined"]')
  const currentHeading = current
    .frameLocator('iframe')
    .locator('[data-sigil-preview-focus="outlined"]')
  await originalVersion.press('Enter')
  await expect(savedHeading).toHaveText('Evening session')
  await review.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  await expect(saved.locator('iframe')).toHaveCSS('width', '375px')
  await expect(savedHeading).toBeInViewport()
  await currentVersion.press('Enter')
  await expect(currentHeading).toHaveText('Evening session update')
  await expect(current.locator('iframe')).toHaveCSS('width', '375px')
  await expect(currentHeading).toBeInViewport()
  await expect(currentHeading).toHaveCSS('color', 'rgb(29, 78, 216)')
  await page.setViewportSize({ width: 1200, height: 760 })
  await expect(versions).toBeHidden()
  await expect(savedHeading).toBeVisible()
  await expect(currentHeading).toBeVisible()
  await expect(current.getByRole('region')).toBeFocused()
  await saved.getByRole('region').focus()
  await page.setViewportSize({ width: 360, height: 760 })
  await expect(originalVersion).toHaveAttribute('aria-pressed', 'true')
  await expect(saved.getByRole('region')).toBeFocused()
  await expect(current).toBeHidden()
  await currentVersion.press('Enter')
  if (info.project.name === 'chromium')
    await info.attach('before-after-draft-360', {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    })
  await back.press('Enter')
  await expect(content).toBeChecked()
  expect(
    await page.evaluate(() => (window as unknown as { __sigil: SigilEditor }).__sigil.toJSON()),
  ).toEqual(beforePreview)
  await expect(restore).toBeEnabled()
  const reveal = review.getByRole('button', { name: 'Locate on canvas', exact: true })
  await expect(reveal).toBeEnabled()
  await preview.press('Enter')
  await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.update('session-1', {
      name: 'Evening announcement',
      content: 'Evening session moved online',
      style: { color: 'purple' },
    })
  })
  await expect(review.getByRole('status')).toContainText('Refresh the list.')
  await expect(review.locator('iframe')).toHaveCount(0)
  await expect(review.getByRole('button', { name: 'Refresh', exact: true })).toBeFocused()
  await expect(reveal).toBeDisabled()
  await expect(restore).toBeDisabled()
  await review.getByRole('button', { name: 'Refresh', exact: true }).press('Enter')
  await expect(search).toHaveValue('Evening')
  await expect(search).toBeFocused()
  await expect(filter).toHaveValue('edited')
  await review.getByRole('button', { name: 'Evening announcement · Edited' }).press('Enter')
  await expect(content).not.toBeChecked()
  await content.press('Space')
  await review.getByRole('checkbox', { name: 'Restore “Layer name”' }).press('Space')
  await expect(restore).toHaveText('Restore selected fields (2)')
  await restore.press('Enter')
  await expect(review.getByRole('status')).toHaveText('2 fields restored. You can undo this.')
  await expect(review.getByRole('heading', { name: 'Evening session', exact: true })).toBeFocused()
  await expect(review.getByText('purple', { exact: true })).toBeVisible()
  const canvasNode = page
    .frameLocator('iframe[title="Canvas"]')
    .locator('[data-sigil-id="session-1"]')
  await expect(canvasNode).toHaveText('Evening session')
  await expect(canvasNode).toHaveCSS('color', 'rgb(128, 0, 128)')

  await review.getByRole('button', { name: 'Close', exact: true }).press('Enter')
  const snapshot = await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    engine.undo()
    const meta = engine.toJSON().meta
    engine.updatePageMetadata?.(meta, { seoTitle: 'Revised browser title', direction: 'rtl' })
    return meta?.seoTitle
  })
  await expect(canvasNode).toHaveText('Evening session moved online')
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  await query.fill(title)
  await query.press('Enter')
  await review.getByRole('button', { name: 'Page details · Edited' }).press('Enter')
  await review.getByRole('checkbox', { name: 'Restore “Browser tab title”' }).press('Space')
  await restore.press('Enter')
  await expect(review.getByRole('status')).toContainText('1 field')
  expect(
    await page.evaluate(() => {
      const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
      const { seoTitle, direction } = engine.toJSON().meta ?? {}
      return [seoTitle, direction]
    }),
  ).toEqual([snapshot, 'rtl'])
  expect(errors).toEqual([])
})

test('one restore can combine text, individual declarations and separate declaration order', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections')
  const heading = page.frameLocator('iframe[title="Canvas"]').locator('[data-sigil-id="session-1"]')
  await expect(heading).toHaveText('Evening session')
  const draft = await page.evaluate(async () => {
    const editor = (window as unknown as { __sigil: SigilEditor }).__sigil
    editor.engine.update('session-1', {
      style: { padding: '8px', 'padding-left': '16px', color: 'navy' },
      responsiveStyles: {
        tablet: { 'font-size': '20px', 'font-weight': '400' },
        mobile: { 'font-size': '16px' },
      },
    })
    await editor.save()
    editor.engine.update('session-1', {
      content: 'Updated session',
      style: { padding: '', 'padding-left': '28px', color: 'purple' },
      responsiveStyles: {
        tablet: { 'font-weight': '700', 'font-size': '21px' },
        mobile: { 'font-size': '18px', 'letter-spacing': '1px' },
      },
      appendStyleDeclarations: true,
    })
    return editor.engine.getTree().children!.find((node) => node.id === 'session-1')
  })
  await page.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  await expect(heading).toHaveCSS('font-size', '18px')
  await expect(heading).toHaveCSS('letter-spacing', '1px')

  const title = 'Review unsaved changes'
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  const query = palette.getByRole('combobox')
  await query.fill(title)
  await expect(palette.getByRole('option', { name: title, exact: true })).toBeVisible()
  await query.press('Enter')
  const review = page.getByRole('dialog', { name: title, exact: true })
  await review.getByRole('button', { name: 'Updated session · Edited', exact: true }).press('Enter')
  for (const field of [
    'Content',
    'Desktop style · padding',
    'Tablet style order',
    'Mobile style · font-size',
    'Mobile style · letter-spacing',
  ]) {
    await review.getByRole('checkbox', { name: `Restore “${field}”`, exact: true }).press('Space')
  }
  await review
    .getByRole('button', { name: 'Restore selected fields (5)', exact: true })
    .press('Enter')
  await expect(review.getByRole('status')).toHaveText('5 fields restored. You can undo this.')
  await expect(
    review.getByRole('checkbox', { name: 'Restore “Desktop style · color”' }),
  ).not.toBeChecked()
  await review.getByRole('button', { name: 'Close', exact: true }).press('Enter')
  await expect(heading).toHaveText('Evening session')
  await expect(heading).toHaveCSS('font-size', '16px')
  await expect(heading).toHaveCSS('letter-spacing', 'normal')
  await expect(heading).toHaveCSS('padding-top', '8px')
  await expect(heading).toHaveCSS('padding-left', '28px')
  await expect(heading).toHaveCSS('color', 'rgb(128, 0, 128)')

  const result = await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const node = engine.getTree().children!.find((node) => node.id === 'session-1')!
    const tablet = Object.entries(node.responsiveStyles!.tablet!)
    engine.undo()
    return { tablet, undone: engine.getTree().children!.find((node) => node.id === 'session-1') }
  })
  expect(result.tablet).toEqual([
    ['font-size', '21px'],
    ['font-weight', '700'],
  ])
  expect(result.undone).toEqual(draft)
  await expect(heading).toHaveText('Updated session')
  await expect(heading).toHaveCSS('font-size', '18px')
  expect(errors).toEqual([])
})

test('the saved and draft previews locate the photo for a changed responsive source', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await prepareDemo(page)
  await page.goto('/fixtures/viewport-sdk.html?sections&responsive-source')
  const sources = await page.evaluate(() => {
    const { engine } = (window as unknown as { __sigil: SigilEditor }).__sigil
    const picture = engine.getTree().children!.find((node) => node.id === 'art-directed-cover')!
    const before = picture.children!.find((node) => node.id === 'small-cover-source')!.attributes!
      .srcset!
    const after = picture.children!.find((node) => node.id === 'art-photo')!.attributes!.src!
    engine.update('small-cover-source', {
      name: 'Narrow image source',
      attributes: { srcset: after },
    })
    return { before, after }
  })
  await page.getByRole('button', { name: 'Search commands', exact: true }).press('Enter')
  const search = page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox')
  await search.fill('Review unsaved changes')
  await expect(
    page.getByRole('option', { name: 'Review unsaved changes', exact: true }),
  ).toBeVisible()
  await search.press('Enter')
  const review = page.getByRole('dialog', { name: 'Review unsaved changes', exact: true })
  await review.getByRole('button', { name: 'Narrow image source · Edited' }).press('Enter')
  await review.getByRole('button', { name: 'Preview before and after', exact: true }).press('Enter')
  await review.getByRole('button', { name: 'Mobile', exact: true }).press('Enter')
  const saved = review.getByRole('region', { name: 'Reference version', exact: true })
  const current = review.getByRole('region', { name: 'Current draft', exact: true })
  const savedImage = saved
    .frameLocator('iframe')
    .locator('img[data-sigil-preview-focus="outlined"]')
  const currentImage = current
    .frameLocator('iframe')
    .locator('img[data-sigil-preview-focus="outlined"]')
  await expect(savedImage).toHaveJSProperty('currentSrc', sources.before)
  await expect(currentImage).toHaveJSProperty('currentSrc', sources.after)
  const previous = (await saved.locator('iframe').boundingBox())!
  const next = (await current.locator('iframe').boundingBox())!
  expect(previous.y).toBeCloseTo(next.y)
  expect(next.x).toBeGreaterThan(previous.x)
  expect(errors).toEqual([])
})
