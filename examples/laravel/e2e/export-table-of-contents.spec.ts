import { pathToFileURL } from 'node:url'
import { expect, test, type Browser, type Locator } from '@playwright/test'
import { findNode, type ComponentNode, type SigilDoc } from '@cluion/sigil-core'
import { seedEditorPage } from './support/editor-page.js'
import { headingPage } from './support/heading-levels.js'

const indexTitle = '場次索引'
const oldTitle = '材料清單'
const alias = '先看手刷示範'
const sessions = [
  { id: 'morning', name: '上午紙版教室', title: '上午場用紙與滾筒' },
  { id: 'evening', name: '下午活版教室', title: '下午場鉛字與油墨' },
]

function entry(
  id: string,
  label: string,
  target: string,
  fragment: string,
  custom = false,
): ComponentNode {
  return {
    id: id + '-row',
    type: 'section',
    tagName: 'li',
    children: [
      {
        id: id + '-link',
        type: 'text',
        tagName: 'a',
        content: label,
        attributes: { href: fragment },
        style: { display: 'block', 'min-height': '44px', color: '#22513e' },
        contentsSource: {
          headingId: target,
          fragment,
          labels: { desktop: label, tablet: label, mobile: label },
          indent: 0,
          ...(custom && { custom: true }),
        },
      },
    ],
  }
}

function handout() {
  const doc = structuredClone(headingPage)
  const branches = sessions.map(({ id, name }): ComponentNode => ({
    id: id + '-room',
    type: 'section',
    tagName: 'section',
    name,
    attributes: { 'aria-label': name },
    children: [
      { id: id + '-name', type: 'text', tagName: 'h2', content: name },
      {
        id: id + '-index',
        type: 'section',
        tagName: 'nav',
        name: indexTitle,
        attributes: { 'aria-label': indexTitle },
        style: {
          background: '#eaf1e7',
          color: '#233d2e',
          padding: '14px',
          border: '1px solid #99aa99',
          'border-radius': '8px',
        },
        children: [
          {
            id: id + '-caption',
            type: 'text',
            tagName: 'p',
            content: indexTitle,
            style: { 'font-weight': '700', margin: '0' },
          },
          {
            id: id + '-list',
            type: 'section',
            tagName: 'ol',
            children: [
              entry(id + '-tools', oldTitle, id + '-heading', '#' + id + '-tools'),
              entry(id + '-demo', alias, 'inking-title', '#inking', true),
            ],
          },
        ],
      },
      {
        id: id + '-heading',
        type: 'text',
        tagName: 'h3',
        content: oldTitle,
        attributes: { id: id + '-tools' },
      },
      {
        id: id + '-description',
        type: 'text',
        tagName: 'p',
        content: id === 'morning' ? '報到後請到窗邊領取紙材。' : '集合後請到工作台挑選字模。',
      },
    ],
  }))
  doc.root.children!.splice(1, 0, ...branches)
  return doc
}

async function readDownload(
  browser: Browser,
  file: string,
  touch: boolean,
  expectedLabels: readonly string[],
  expectedHeadings: readonly string[],
) {
  const offline = await browser.newContext({
    viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
    hasTouch: touch,
    javaScriptEnabled: false,
    serviceWorkers: 'block',
  })
  const requests: string[] = []
  try {
    await offline.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    const reader = await offline.newPage()
    await reader.goto(pathToFileURL(file).href)
    await offline.setOffline(true)
    expect(await reader.content()).not.toContain('contentsSource')
    for (const [i, session] of sessions.entries()) {
      const menu = reader
        .getByRole('region', { name: session.name })
        .getByRole('navigation', { name: indexTitle, exact: true })
      const link = menu.getByRole('link', { name: expectedLabels[i], exact: true })
      await expect(menu.getByRole('link')).toHaveText([expectedLabels[i]!, alias])
      if (touch) await link.tap()
      else await link.press('Enter')
      await expect(reader.locator(':target')).toHaveAttribute('id', session.id + '-tools')
      await expect(reader.locator(':target')).toHaveText(expectedHeadings[i]!)
      await expect(reader.locator(':target')).toBeInViewport()
    }
    const preserved = reader
      .getByRole('region', { name: sessions[0]!.name })
      .getByRole('link', { name: alias, exact: true })
    await preserved.press('Enter')
    await expect(reader.locator(':target')).toHaveAttribute('id', 'inking')
  } finally {
    await offline.close()
  }
  expect(requests).toEqual([])
  return requests
}

for (const touch of [false, true]) {
  test.describe(touch ? '匯出核對目錄．手機觸控' : '匯出核對目錄．桌面鍵盤', () => {
    test.use({
      viewport: touch ? { width: 320, height: 700 } : { width: 1440, height: 900 },
      hasTouch: touch,
      colorScheme: touch ? 'dark' : 'light',
    })
    test('匯出時分別核對兩份同名目錄，取消、單獨套用和離線下載', async ({
      page,
      browser,
    }, info) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      const key = touch ? 'export-contents-touch' : 'export-contents-keys'
      await seedEditorPage(page, key, handout())
      const use = (el: Locator) => (touch ? el.tap() : el.press('Enter'))
      const btn = (name: string) => page.getByRole('button', { name, exact: true })
      const openTool = async (name: string) => {
        if (touch && !(await btn(name).isVisible())) await use(btn('更多工具'))
        await use(btn(name))
      }
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const node = (id: string) => frame.locator('[data-sigil-id="' + id + '"]')
      const exporting = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
      const health = exporting.locator('details.sigil-contents-health')
      const summary = health.locator('[data-contents-health-summary]')
      const row = (id: string) => health.locator('[data-contents-health-nav="' + id + '-index"]')
      const review = (id: string) => row(id).locator('button[data-contents-health-review]')
      const update = page.getByRole('dialog', { name: '更新頁面目錄', exact: true })
      const action = (id: string) => update.locator('[data-toc-update-action="' + id + '"]')
      async function capture(stage: string) {
        if (info.project.name !== 'chromium') return
        await summary.evaluate((el) => el.scrollIntoView({ block: 'start' }))
        await info.attach('contents-export-' + stage + '-' + (touch ? 'mobile' : 'desktop'), {
          contentType: 'image/png',
          body: await page.screenshot({ animations: 'disabled' }),
        })
      }
      const saved = () =>
        page.request.get('/sigil/pages/' + key).then((r) => r.json()) as Promise<{
          doc: SigilDoc
          revision: number
        }>
      const download = async (index: string) => {
        const downloading = page.waitForEvent('download')
        await use(exporting.getByRole('button', { name: '下載 .html', exact: true }))
        const file = info.outputPath(index + '.html')
        await (await downloading).saveAs(file)
        return file
      }
      const expand = async () => {
        if (!(await health.evaluate((el) => (el as HTMLDetailsElement).open))) await use(summary)
      }
      async function closeExport() {
        await use(exporting.getByRole('button', { name: '關閉', exact: true }).last())
      }
      async function rename(session: (typeof sessions)[number]) {
        const id = session.id + '-heading'
        const target = node(id)
        if (touch) {
          await target.evaluate((el) => el.scrollIntoView({ block: 'center' }))
          const box = (await target.boundingBox())!
          await page.touchscreen.tap(box.x + Math.min(10, box.width / 2), box.y + box.height / 2)
        } else {
          for (const owner of ['handout', session.id + '-room']) {
            const parent = page.locator('[role=treeitem][data-layer-id="' + owner + '"]')
            if ((await parent.getAttribute('aria-expanded')) === 'false')
              await parent.press('ArrowRight')
          }
          await page.locator('[role=treeitem][data-layer-id="' + id + '"]').press('Enter')
        }
        await expect(target).toHaveAttribute('data-sigil-selected', '1')
        await use(
          page
            .getByRole('toolbar', { name: '元件操作', exact: true })
            .getByRole('button', { name: '編輯文字', exact: true }),
        )
        await frame.locator('[contenteditable=true]').fill(session.title)
        await use(
          page
            .getByRole('group', { name: '正在編輯文字' })
            .getByRole('button', { name: '完成編輯', exact: true }),
        )
        await expect(target).toHaveText(session.title)
        await expect(node(session.id + '-tools-link')).toHaveText(oldTitle)
      }

      for (const session of sessions) await rename(session)
      await openTool('匯出')
      await expect(summary).toBeVisible()
      await expect(summary).toBeFocused()
      await expand()
      await expect(health.locator('[data-contents-health-nav]')).toHaveCount(2)
      for (const session of sessions) {
        await expect(row(session.id)).toHaveAttribute('data-contents-health-status', 'changed')
        await expect(row(session.id)).toContainText(indexTitle)
        await expect(row(session.id)).toContainText(session.name)
      }
      const reasons = row('morning').locator('details[data-contents-health-issues]')
      if (!(await reasons.evaluate((el) => (el as HTMLDetailsElement).open)))
        await use(reasons.locator('summary'))
      await expect(reasons).toContainText(oldTitle)
      await expect(reasons).toContainText('連結文字')
      await expect(reasons).toContainText('#morning-tools')
      const geo = await review('morning').evaluate((el) => {
        const r = el.getBoundingClientRect(),
          dialog = el.closest('[role=dialog]')!
        return {
          height: r.height,
          width: r.width,
          overflow: dialog.scrollWidth - dialog.clientWidth,
        }
      })
      expect(geo.width).toBeGreaterThanOrEqual(44)
      expect(geo.height).toBeGreaterThanOrEqual(44)
      expect(geo.overflow).toBeLessThanOrEqual(1)
      if (touch) {
        await review('evening').evaluate((el) => el.scrollIntoView({ block: 'center' }))
        await expect(exporting.getByRole('heading', { name: '匯出 HTML' })).toBeInViewport({
          ratio: 1,
        })
        await expect(exporting.getByRole('button', { name: '下載 .html' })).toBeInViewport({
          ratio: 1,
        })
      }
      await capture('review')
      await use(review('morning'))
      await expect(exporting).toHaveCount(0)
      await expect(update.locator('[data-toc-update-change=renamed]')).toHaveText(
        new RegExp(sessions[0]!.title),
      )
      if (touch) await use(action('close'))
      else await page.keyboard.press('Escape')
      await expect(exporting).toBeVisible()
      await expect(review('morning')).toBeFocused()
      await expect(row('evening')).toHaveAttribute('data-contents-health-status', 'changed')
      await expect(node('morning-tools-link')).toHaveText(oldTitle)
      expect((await saved()).revision).toBe(1)

      await use(review('morning'))
      await expect(update.locator('[data-toc-update-change=renamed]')).toHaveText(
        new RegExp(sessions[0]!.title),
      )
      await use(action('apply'))
      await expect(exporting).toBeVisible()
      await expect(row('morning')).toHaveAttribute('data-contents-health-status', 'current')
      await expect(row('morning')).toBeFocused()
      await expect(row('evening')).toHaveAttribute('data-contents-health-status', 'changed')
      await expect(health.locator('[data-contents-health-nav]').first()).toHaveAttribute(
        'data-contents-health-nav',
        'evening-index',
      )
      await capture('one-remaining')
      const labels = sessions.map((s) => s.title)
      await readDownload(
        browser,
        await download('partly-updated'),
        touch,
        [labels[0]!, oldTitle],
        labels,
      )

      await use(review('evening'))
      await use(action('apply'))
      await expect(row('evening')).toHaveAttribute('data-contents-health-status', 'current')
      await expect(row('evening')).toBeFocused()
      await expect(health.locator('button[data-contents-health-review]')).toHaveCount(0)
      await expect(summary).toContainText('同步')
      const file = await download('open-studio')
      const requests = await readDownload(browser, file, touch, labels, labels)
      if (info.project.name === 'chromium' && !touch)
        await info.attach('contents-export-handout', { contentType: 'text/html', path: file })
      await closeExport()
      expect((await saved()).revision).toBe(1)
      const saving = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().endsWith('/sigil/pages/' + key),
      )
      await openTool('存檔')
      expect((await saving).status()).toBe(200)
      const kept = await saved()
      expect(kept.revision).toBe(2)
      for (const session of sessions) {
        expect(findNode(kept.doc.root, session.id + '-tools-link')?.content).toBe(session.title)
        expect(findNode(kept.doc.root, session.id + '-demo-link')).toMatchObject({
          content: alias,
          contentsSource: { custom: true },
        })
      }
      await page.reload()
      await openTool('匯出')
      await expect(summary).toContainText('同步')
      await expand()
      await expect(health.locator('[data-contents-health-status=current]')).toHaveCount(2)
      expect(errors).toEqual([])
      await info.attach('contents-export-workflow', {
        contentType: 'application/json',
        body: JSON.stringify({
          touch,
          targets: sessions.map((s) => '#' + s.id + '-tools'),
          cancelledRevision: 1,
          afterFirst: [labels[0], oldTitle],
          afterBoth: labels,
          listNames: [indexTitle, indexTitle],
          alias,
          geometry: geo,
          offlineRequests: requests,
          revision: kept.revision,
          errors,
        }),
      })
    })
  })
}

test('失去目的地的目錄項可先下載，也能在核對後明確移除', async ({ page, browser }, info) => {
  const doc = handout(),
    missing = findNode(doc.root, 'morning-tools-link')!
  missing.attributes = { href: '#previous-room' }
  missing.contentsSource = {
    ...missing.contentsSource!,
    headingId: 'former-room',
    fragment: '#previous-room',
  }
  const key = 'export-contents-unmatched'
  await seedEditorPage(page, key, doc)
  await page.getByRole('button', { name: '匯出', exact: true }).press('Enter')
  const exporting = page.getByRole('dialog', { name: '匯出 HTML', exact: true })
  const health = exporting.locator('details.sigil-contents-health')
  if (!(await health.evaluate((el) => (el as HTMLDetailsElement).open)))
    await health.locator('summary').first().press('Enter')
  const row = health.locator('[data-contents-health-nav=morning-index]')
  await expect(row).toHaveAttribute('data-contents-health-status', 'unmatched')
  await expect(health.locator('[data-contents-health-nav=evening-index]')).toHaveAttribute(
    'data-contents-health-status',
    'current',
  )
  const priorDownload = page.waitForEvent('download')
  await exporting.getByRole('button', { name: '下載 .html', exact: true }).press('Enter')
  const file = info.outputPath('unmatched.html')
  await (await priorDownload).saveAs(file)
  const offline = await browser.newContext({ javaScriptEnabled: false })
  try {
    const reader = await offline.newPage()
    await reader.goto(pathToFileURL(file).href)
    await expect(
      reader
        .getByRole('region', { name: sessions[0]!.name })
        .getByRole('navigation')
        .getByRole('link', { name: oldTitle }),
    ).toHaveAttribute('href', '#previous-room')
    await expect(reader.locator('[id="previous-room"]')).toHaveCount(0)
  } finally {
    await offline.close()
  }
  await row.locator('[data-contents-health-review]').press('Enter')
  const update = page.getByRole('dialog', { name: '更新頁面目錄', exact: true })
  const action = (id: string) => update.locator('[data-toc-update-action="' + id + '"]')
  await action('choose').press('Enter')
  const retain = update.locator('[data-toc-update-orphan=morning-tools-row]')
  await expect(retain).toBeChecked()
  await retain.press('Space')
  await action('preview').press('Enter')
  await expect(update.locator('[data-toc-update-change=removed]')).toContainText(oldTitle)
  await action('apply').press('Enter')
  await expect(row).toHaveAttribute('data-contents-health-status', 'current')
  await expect(row).toBeFocused()
  const frame = page.frameLocator('iframe[title="編輯畫布"]')
  await expect(frame.locator('[data-sigil-id=morning-tools-row]')).toHaveCount(0)
  await expect(frame.locator('[data-sigil-id=evening-tools-link]')).toHaveText(oldTitle)
  await expect(frame.locator('[data-sigil-id=morning-demo-link]')).toHaveText(alias)
  await info.attach('contents-export-unmatched', {
    contentType: 'application/json',
    body: JSON.stringify({
      downloadWhileUnmatched: true,
      missingHref: '#previous-room',
      removed: 'morning-tools-row',
      remainingLink: alias,
      unaffected: 'evening-index',
    }),
  })
})
