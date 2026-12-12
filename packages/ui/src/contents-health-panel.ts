import type {
  ComponentNode,
  I18n,
  ReactiveI18n,
  RichTextResolver,
  TypeRegistry,
} from '@cluion/sigil-core'
import { scanTableOfContents, type ContentsHealthMenu } from './contents-health.js'
import { uiText } from './i18n.js'

export interface ContentsHealthPanelOptions {
  root: ComponentNode
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: Pick<TypeRegistry, 'get'>
  i18n?: I18n
  expanded?: boolean
  showEmpty?: boolean
  onReview(navId: string, trigger: HTMLButtonElement): void
}
export interface ContentsHealthPanel {
  readonly el: HTMLDetailsElement
  refresh(root: ComponentNode): void
  refreshLocale(): void
  focusMenu(navId: string): boolean
  destroy(): void
}

const words = {
  heading: ['頁面目錄', 'Table of contents'],
  untitled: ['未命名目錄', 'Untitled menu'],
  empty: ['此頁尚無目錄。', 'This page has no table of contents.'],
  allCurrent: ['所有目錄已與章節同步', 'All menus are up to date'],
  count: ['共 {n} 份', 'Menus ({n})'],
  pending: ['{n} 份待核對', 'To review ({n})'],
  manual: ['{n} 份需手動檢查', 'Check manually ({n})'],
  current: ['已同步', 'Up to date'],
  changed: ['章節已變更', 'Headings changed'],
  unmatched: ['有連結未與章節配對', 'Links without matching headings'],
  cannotReview: ['需手動檢查', 'Check manually'],
  manualHint: ['請在頁面預覽中逐一核對連結。', 'Check these links in the page preview.'],
  where: ['第 {n} 份同名目錄', 'Menu {n} with this title'],
  review: ['檢視變更', 'Review changes'],
  reviewLinks: ['核對連結', 'Review links'],
  affected: ['受影響的項目（{n}）', 'Affected items ({n})'],
  moreMenus: ['顯示更多目錄（{shown}/{total}）', 'Show more menus ({shown}/{total})'],
  moreIssues: ['顯示更多項目（{shown}/{total}）', 'Show more items ({shown}/{total})'],
  label: ['連結文字', 'Link text'],
  order: ['順序', 'Order'],
  destination: ['連結目標', 'Link destination'],
  visibility: ['顯示裝置', 'Device visibility'],
  level: ['章節層級', 'Heading level'],
  unpaired: ['未與章節配對', 'No matching heading'],
} as const
const styles = `
.sigil-contents-health{box-sizing:border-box;min-inline-size:0;max-inline-size:100%;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;color:inherit;background:var(--sigil-color-surface,transparent);font:inherit;overflow-wrap:anywhere;}
.sigil-contents-health[hidden],.sigil-contents-health [hidden]{display:none;}
.sigil-contents-health > summary,.sigil-contents-health details > summary{box-sizing:border-box;min-block-size:44px;align-content:center;padding:8px 10px;cursor:pointer;line-height:1.4;}
.sigil-contents-health > summary strong{font-weight:650;}
.sigil-contents-health > summary span{display:block;padding-inline-start:1.05em;}
.sigil-contents-health :is(small,[data-contents-health-count]){color:var(--sigil-color-muted,inherit);font-size:.875em;}
.sigil-contents-health details > summary{padding-inline:0;}
.sigil-contents-health button{box-sizing:border-box;min-inline-size:44px;min-block-size:44px;padding:6px 11px;border:1px solid var(--sigil-color-border,#94a3b8);border-radius:5px;background:var(--sigil-color-surface,transparent);color:inherit;font:inherit;cursor:pointer;}
.sigil-contents-health button:hover{border-color:var(--sigil-color-accent,#4f46e5);}
.sigil-contents-health :is(button,summary,li):focus-visible{outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:-2px;}
.sigil-contents-health ul{margin:0;padding:0;list-style:none;}
.sigil-contents-health > ul > li{padding:10px;border-block-start:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-contents-health-main{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;}
.sigil-contents-health-main > div{flex:1 1 10em;min-inline-size:0;}
.sigil-contents-health-main strong,.sigil-contents-health small{display:block;}
.sigil-contents-health [data-contents-health-status-text]{font-size:.9em;}
.sigil-contents-health [data-contents-health-nav]:is([data-contents-health-status=changed],[data-contents-health-status=unmatched]) [data-contents-health-status-text]{font-weight:650;}
.sigil-contents-health [data-contents-health-issue]{border-inline-start:2px solid var(--sigil-color-border,#cbd5e1);padding:4px 8px;margin:0 0 6px;}
.sigil-contents-health [data-contents-health-issue] code{display:block;white-space:normal;font-size:.85em;overflow-wrap:anywhere;}
.sigil-contents-health > button,.sigil-contents-health > p{margin:0 10px 10px;}
`
const menuPage = 12,
  issuePage = 16

export function createContentsHealthPanel(
  mount: HTMLElement,
  opts: ContentsHealthPanelOptions,
): ContentsHealthPanel {
  const doc = mount.ownerDocument
  const el = doc.createElement('details'),
    summary = doc.createElement('summary'),
    title = doc.createElement('strong'),
    count = doc.createElement('span')
  const style = doc.createElement('style'),
    list = doc.createElement('ul'),
    more = doc.createElement('button'),
    empty = doc.createElement('p')
  style.textContent = styles
  el.className = 'sigil-contents-health'
  summary.dataset.contentsHealthSummary = ''
  count.dataset.contentsHealthCount = ''
  count.setAttribute('role', 'status')
  more.type = 'button'
  more.dataset.contentsHealthMore = 'menus'
  summary.append(title, count)
  el.append(summary, style, list, more, empty)
  mount.append(el)
  function menusForReview(root: ComponentNode) {
    const { menus } = scanTableOfContents(root, opts)
    return [
      ...menus.filter((menu) => menu.status !== 'current'),
      ...menus.filter((menu) => menu.status === 'current'),
    ]
  }
  let menus = menusForReview(opts.root)
  let destroyed = false,
    menuLimit = menuPage
  const issueLimits = new Map<string, number>()
  const rows = new Map<string, HTMLLIElement>()
  function t(key: keyof typeof words, values: Record<string, number> = {}) {
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      opts.i18n,
      'contentsHealth.' + key,
      words[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace(/\{(\w+)\}/g, (token, k: string) =>
      Object.hasOwn(values, k) ? String(values[k]) : token,
    )
  }
  const canReview = (menu: ContentsHealthMenu) =>
    menu.status === 'changed' || menu.status === 'unmatched'
  const requiresReview = () => menus.some((menu) => menu.status !== 'current')
  el.open = opts.expanded ?? (requiresReview() || (!menus.length && !!opts.showEmpty))
  function reasonLabels(reasons: ContentsHealthMenu['reasons']) {
    return reasons.map((reason) => t(reason === 'unmatched' ? 'unpaired' : reason)).join(' · ')
  }
  function detailsFor(menu: ContentsHealthMenu, wasOpen: boolean) {
    const details = doc.createElement('details'),
      caption = doc.createElement('summary'),
      issues = doc.createElement('ul'),
      next = doc.createElement('button')
    details.dataset.contentsHealthIssues = menu.navId
    caption.dataset.contentsHealthIssueSummary = ''
    caption.textContent = t('affected', { n: menu.affectedRows })
    next.type = 'button'
    next.dataset.contentsHealthMore = 'issues'
    function renderItems() {
      const limit = issueLimits.get(menu.navId) ?? issuePage
      const items = doc.createDocumentFragment()
      for (const item of menu.issues.slice(0, limit)) {
        const row = doc.createElement('li'),
          label = doc.createElement('strong'),
          reason = doc.createElement('small')
        row.dataset.contentsHealthIssue = item.rowId
        row.tabIndex = -1
        label.textContent = item.label || item.href || menu.title
        reason.textContent = reasonLabels(item.reasons)
        row.append(label, reason)
        if (item.href && item.href !== label.textContent) {
          const href = doc.createElement('code')
          href.textContent = item.href
          row.append(href)
        }
        items.append(row)
      }
      issues.replaceChildren(items)
      next.hidden = limit >= menu.issues.length
      next.textContent = t('moreIssues', {
        shown: Math.min(limit, menu.issues.length),
        total: menu.issues.length,
      })
    }
    next.addEventListener('click', () => {
      if (destroyed || !details.open || !el.open || !el.contains(next)) return
      const first = issues.children.length
      issueLimits.set(menu.navId, first + issuePage)
      renderItems()
      ;(issues.children[first] as HTMLElement | undefined)?.focus()
    })
    details.addEventListener('toggle', () => {
      if (!destroyed && details.open && !issues.childElementCount) renderItems()
    })
    details.append(caption, issues, next)
    details.open = wasOpen
    if (wasOpen) renderItems()
    return details
  }
  function render() {
    if (destroyed) return
    const active = doc.activeElement as HTMLElement | null
    const previousRow = active?.closest<HTMLElement>('[data-contents-health-nav]')
    const restore =
      previousRow && el.contains(previousRow) ? previousRow.dataset.contentsHealthNav : undefined
    const openIds = new Set(
      [...list.querySelectorAll<HTMLDetailsElement>('details[open]')].map(
        (d) => d.dataset.contentsHealthIssues,
      ),
    )
    title.textContent = t('heading')
    el.hidden = !menus.length && !opts.showEmpty
    list.hidden = !menus.length
    empty.hidden = !!menus.length
    empty.textContent = t('empty')
    const pending = menus.filter(canReview).length,
      manual = menus.filter((m) => m.status === 'cannotReview').length
    count.textContent = menus.length
      ? [
          t('count', { n: menus.length }),
          !pending && !manual ? t('allCurrent') : '',
          pending ? t('pending', { n: pending }) : '',
          manual ? t('manual', { n: manual }) : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : ''
    const names = new Map<string, number>()
    const key = (menu: ContentsHealthMenu) => JSON.stringify([menu.title, menu.section])
    for (const menu of menus) names.set(key(menu), (names.get(key(menu)) ?? 0) + 1)
    const fragment = doc.createDocumentFragment()
    rows.clear()
    for (const menu of menus.slice(0, menuLimit)) {
      const row = doc.createElement('li'),
        main = doc.createElement('div'),
        info = doc.createElement('div'),
        name = doc.createElement('strong'),
        context = doc.createElement('small'),
        status = doc.createElement('span')
      row.dataset.contentsHealthNav = menu.navId
      row.dataset.contentsHealthStatus = menu.status
      row.tabIndex = -1
      main.className = 'sigil-contents-health-main'
      name.textContent = menu.title || t('untitled')
      const section = [
        menu.section,
        (names.get(key(menu)) ?? 0) > 1 ? t('where', { n: menu.occurrence }) : '',
      ]
        .filter(Boolean)
        .join(' · ')
      context.textContent = section
      context.hidden = !section
      status.dataset.contentsHealthStatusText = ''
      status.textContent = t(menu.status)
      info.append(name, context, status)
      if (menu.status === 'cannotReview' || (menu.status === 'changed' && menu.reasons.length)) {
        const reason = doc.createElement('small')
        reason.textContent =
          menu.status === 'cannotReview' ? t('manualHint') : reasonLabels(menu.reasons)
        info.append(reason)
      }
      main.append(info)
      if (canReview(menu)) {
        const button = doc.createElement('button')
        button.type = 'button'
        button.dataset.contentsHealthReview = menu.navId
        button.textContent = t(menu.status === 'unmatched' ? 'reviewLinks' : 'review')
        button.setAttribute(
          'aria-label',
          [button.textContent, name.textContent, section].filter(Boolean).join(' · '),
        )
        button.setAttribute('aria-haspopup', 'dialog')
        button.addEventListener('click', () => {
          if (
            !destroyed &&
            el.open &&
            el.contains(button) &&
            button.isConnected &&
            !button.closest('[hidden],[inert]')
          )
            opts.onReview(menu.navId, button)
        })
        main.append(button)
      }
      row.append(main)
      if (menu.issues.length) row.append(detailsFor(menu, openIds.has(menu.navId)))
      rows.set(menu.navId, row)
      fragment.append(row)
    }
    list.replaceChildren(fragment)
    more.hidden = menuLimit >= menus.length
    more.textContent = t('moreMenus', {
      shown: Math.min(menuLimit, menus.length),
      total: menus.length,
    })
    if (restore && !el.hidden) {
      const row = rows.get(restore)
      const next = active?.hasAttribute('data-contents-health-review')
        ? row?.querySelector<HTMLButtonElement>('[data-contents-health-review]')
        : active?.hasAttribute('data-contents-health-issue-summary')
          ? row?.querySelector<HTMLElement>('summary')
          : undefined
      ;(next ?? row ?? summary).focus({ preventScroll: true })
    }
  }
  function focusMenu(navId: string) {
    if (destroyed || el.hidden) return false
    const index = menus.findIndex((menu) => menu.navId === navId)
    if (index < 0) {
      summary.focus()
      return false
    }
    el.open = true
    if (index >= menuLimit) {
      menuLimit = Math.ceil((index + 1) / menuPage) * menuPage
      render()
    }
    const row = rows.get(navId)!
    ;(row.querySelector<HTMLElement>('[data-contents-health-review]') ?? row).focus()
    return true
  }
  more.addEventListener('click', () => {
    if (destroyed || more.hidden || !el.open) return
    const first = menuLimit
    menuLimit += menuPage
    render()
    const menu = menus[first]
    if (menu) focusMenu(menu.navId)
  })
  render()
  return {
    el,
    refresh(root) {
      if (destroyed) return
      menus = menusForReview(root)
      const live = new Set(menus.map((menu) => menu.navId))
      for (const id of issueLimits.keys()) if (!live.has(id)) issueLimits.delete(id)
      render()
    },
    refreshLocale: render,
    focusMenu,
    destroy() {
      destroyed = true
      rows.clear()
      issueLimits.clear()
      el.remove()
    },
  }
}
