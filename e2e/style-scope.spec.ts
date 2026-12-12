import { expect, test, type Locator, type Page } from '@playwright/test'

const groups = ['外觀', '文字排版', '內外距', '版面配置']
const styleProperties = [
  'background-color',
  'color',
  'border-radius',
  'padding',
  'display',
  'gap',
  'min-height',
  'font-weight',
  'font-size',
  'line-height',
  'text-decoration-line',
  'object-fit',
]

function button(host: Page | Locator, name: string) {
  return host.getByRole('button', { name, exact: true })
}
async function styles(target: Locator) {
  return target.evaluate(
    (node, properties) =>
      Object.fromEntries(
        properties.map((property) => [property, getComputedStyle(node).getPropertyValue(property)]),
      ),
    styleProperties,
  )
}

for (const touch of [false, true]) {
  const width = touch ? 375 : 1440
  test.describe(width + 'px 複製樣式範圍', () => {
    test.use({ viewport: { width, height: touch ? 812 : 900 }, hasTouch: touch })
    test('只套用外觀到活動資訊與封面，能各自復原、重做並儲存', async ({ page }, info) => {
      await page.goto('/activity/')
      const frame = page.frameLocator('iframe[title="編輯畫布"]')
      const section = frame.locator('#event-info')
      const photo = frame.locator('[data-sigil-id="activity-image"]')
      const cta = frame.locator('a[href="#event-info"]')
      const root = frame.locator('[data-sigil-id="activity-root"]')
      const panel = page.locator(touch ? '[data-compact-panel="settings"]' : '.sigil-inspector')
      const tree = page.getByRole('tree', { name: '圖層', exact: true })
      const transfer = panel.locator('.sigil-style-transfer')
      const scope = button(transfer, '套用範圍')
      const apply = button(transfer, '套用樣式')
      const more = button(page, '更多工具')
      const drawer = button(page, '圖層／設定')
      const checkbox = (name: string) => transfer.getByRole('checkbox', { name, exact: true })
      async function use(control: Locator, key = 'Enter') {
        if (touch) await control.tap()
        else await control.press(key)
      }
      async function layer(branch: string[], name: string) {
        if (touch && (await drawer.getAttribute('aria-expanded')) !== 'true') await drawer.tap()
        if (touch && !(await tree.isVisible())) await button(panel, '圖層').tap()
        for (const label of branch) {
          const entry = tree.getByRole('treeitem', { name: label, exact: true })
          if ((await entry.getAttribute('aria-expanded')) === 'false')
            await entry.press('ArrowRight')
        }
        await use(tree.getByRole('treeitem', { name, exact: true }))
      }
      async function showScope() {
        if ((await scope.getAttribute('aria-expanded')) === 'false') await use(scope)
        await expect(scope).toHaveAttribute('aria-expanded', 'true')
      }
      async function checkChoice() {
        await showScope()
        await expect(checkbox('外觀')).toBeChecked()
        for (const name of groups.slice(1)) await expect(checkbox(name)).not.toBeChecked()
      }
      async function closeDrawer() {
        if (touch && (await drawer.getAttribute('aria-expanded')) === 'true')
          await button(panel, '關閉面板').tap()
      }
      async function device(name: '手機' | '桌面') {
        await closeDrawer()
        const choice = button(page, name)
        if (touch && !(await choice.isVisible())) await more.tap()
        await use(choice)
        await expect(choice).toHaveAttribute('aria-pressed', 'true')
        if (touch && (await choice.isVisible())) await more.tap()
      }
      await expect(photo).toHaveJSProperty('naturalWidth', 1200)
      const original = {
        section: await styles(section),
        photo: await styles(photo),
        cta: await styles(cta),
      }
      const originalContents = {
        text: await root.textContent(),
        label: await cta.textContent(),
        alt: await photo.getAttribute('alt'),
        src: await photo.getAttribute('src'),
      }
      await layer(['活動頁', '主視覺', '活動簡介'], '主要行動')
      await use(panel.getByRole('tab', { name: '樣式', exact: true }))
      await use(button(transfer, '複製樣式'))
      await showScope()
      await expect(transfer.getByRole('checkbox')).toHaveCount(4)
      for (const name of groups) await expect(checkbox(name)).toBeChecked()
      await expect(checkbox('其他樣式')).toHaveCount(0)

      await layer(['活動頁'], '活動資訊')
      await showScope()
      for (const name of groups) await use(checkbox(name), 'Space')
      await expect(apply).toBeDisabled()
      await expect(transfer).toContainText('已選 0/4 類')
      expect(await styles(section)).toEqual(original.section)
      await expect(button(page, '存檔')).toBeDisabled()
      await use(checkbox('外觀'), 'Space')
      await checkChoice()

      await device(touch ? '桌面' : '手機')
      await layer(['活動頁', '主視覺'], '活動圖片')
      await checkChoice()
      await device(touch ? '手機' : '桌面')
      await layer(['活動頁'], '活動資訊')
      await checkChoice()
      await expect(apply).toBeEnabled()
      if (touch) {
        for (const name of groups) {
          const bounds = await checkbox(name).evaluate((input: HTMLInputElement) => {
            const label = input.labels![0]!
            const box = label.getBoundingClientRect()
            const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
            return { width: box.width, height: box.height, reachable: label.contains(hit) }
          })
          expect(Math.min(bounds.width, bounds.height), name).toBeGreaterThanOrEqual(44)
          expect(bounds.reachable, name).toBe(true)
        }
      }
      if (info.project.name === 'chromium') {
        if (touch) await page.waitForTimeout(350)
        await info.attach('scope-' + width, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }

      const appearance = Object.fromEntries(
        ['background-color', 'color', 'border-radius'].map((key) => [key, original.cta[key]]),
      )
      const expected = {
        section: { ...original.section, ...appearance },
        photo: { ...original.photo, ...appearance },
      }
      await use(apply)
      expect(await styles(section)).toEqual(expected.section)
      expect(await styles(photo)).toEqual(original.photo)
      await layer(['活動頁', '主視覺'], '活動圖片')
      await checkChoice()
      await use(apply)
      expect(await styles(photo)).toEqual(expected.photo)
      expect(await styles(cta)).toEqual(original.cta)
      await closeDrawer()
      const undo = button(page, '復原'),
        redo = button(page, '重做')
      if (touch && !(await undo.isVisible())) await more.tap()
      await use(undo)
      expect(await styles(photo)).toEqual(original.photo)
      expect(await styles(section)).toEqual(expected.section)
      await use(undo)
      expect(await styles(section)).toEqual(original.section)
      await expect(undo).toBeDisabled()
      await use(redo)
      expect(await styles(section)).toEqual(expected.section)
      expect(await styles(photo)).toEqual(original.photo)
      await use(redo)
      expect(await styles(photo)).toEqual(expected.photo)
      await expect(redo).toBeDisabled()
      if (touch && (await undo.isVisible())) await more.tap()
      await use(button(page, '存檔'))
      await expect(page.locator('.sigil-status').getByRole('status')).toHaveText(
        '活動頁已儲存到此瀏覽器。',
      )
      await page.reload()
      await expect(photo).toHaveJSProperty('naturalWidth', 1200)
      expect(await styles(section)).toEqual(expected.section)
      expect(await styles(photo)).toEqual(expected.photo)
      expect(await root.textContent()).toBe(originalContents.text)
      await expect(cta).toHaveText(originalContents.label!)
      await expect(cta).toHaveAttribute('href', '#event-info')
      await expect(photo).toHaveAttribute('alt', originalContents.alt!)
      await expect(photo).toHaveAttribute('src', originalContents.src!)
      const storedTargets = await page.evaluate(
        (ids: string[]) => {
          const raw = JSON.parse(localStorage.getItem('sigil-demo-activity-v1')!)
          type Node = {
            id: string
            style?: Record<string, string>
            responsiveStyles?: { mobile?: Record<string, string> }
            children?: Node[]
          }
          const nodes: Node[] = []
          function visit(n: Node) {
            if (ids.includes(n.id)) nodes.push(n)
            n.children?.forEach(visit)
          }
          visit(raw.root)
          return Object.fromEntries(
            nodes.map((n) => [n.id, { base: n.style, mobile: n.responsiveStyles?.mobile }]),
          )
        },
        ['activity-info', 'activity-image'],
      )
      for (const target of Object.values(storedTargets)) {
        const applied = touch ? target.mobile : target.base
        expect(applied).toMatchObject({
          color: '#ffffff',
          background: '#243e83',
          'border-radius': '0.375rem',
        })
        if (touch) expect(applied).not.toHaveProperty('padding')
        expect(applied).not.toHaveProperty('font-weight')
      }
      if (info.project.name === 'chromium') {
        await section.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        await info.attach('applied-' + width, {
          body: await page.screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })
      }
      await info.attach('scoped-styles', {
        body: JSON.stringify({
          device: touch ? 'mobile' : 'desktop',
          original,
          expected,
          storedTargets,
        }),
        contentType: 'application/json',
      })
    })
  })
}
