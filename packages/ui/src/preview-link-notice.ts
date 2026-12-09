import type { I18n, ReactiveI18n, ResponsiveDevice } from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'
import { deviceLabel } from './style-device.js'

const styles = `
.sigil-preview-link-notice:not([hidden]) {
  display:flex; flex:none; flex-wrap:wrap; align-items:center; gap:6px 12px; padding:6px 8px;
  box-sizing:border-box; border:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1));
  border-inline-start:3px solid var(--sigil-color-warning,#b45309); border-radius:6px;
  background:var(--sigil-color-surface,var(--chrome-surface,#fff));
  color:var(--sigil-color-text,var(--chrome-text,#172033));
  font:13px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-preview-link-notice[data-floating] { position:absolute; inset:auto 8px 8px; z-index:9; }
.sigil-preview-link-details { flex:1 1 14rem; min-inline-size:0; overflow-wrap:anywhere; }
.sigil-preview-link-details strong { display:block; }
.sigil-preview-link-actions { display:flex; flex-wrap:wrap; gap:6px; }
.sigil-preview-link-actions button {
  box-sizing:border-box; min-inline-size:44px; min-block-size:44px; padding:4px 8px;
  border:1px solid var(--sigil-color-border,var(--chrome-line,#94a3b8)); border-radius:5px;
  color:inherit; background:transparent; font:inherit; cursor:pointer; touch-action:manipulation;
}
.sigil-preview-link-actions button:focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--chrome-accent,#4338ca)); outline-offset:-2px;
}
.sigil-preview-link-announcement {
  position:absolute; inline-size:1px; block-size:1px; overflow:hidden; clip-path:inset(50%);
}
`

type Notice = { name: string; href: string } & (
  | { kind: 'missing' | 'unreachable'; editable: boolean; alternate?: ResponsiveDevice }
  | { kind: 'destination'; device: ResponsiveDevice }
)

export function createPreviewLinkNotice(options: {
  host: HTMLElement
  before?: HTMLElement
  i18n?: I18n
  edit(trigger: HTMLButtonElement): void
  dismiss(): void
  visitDestination(): void
  returnFromDestination(): void
}) {
  const { host, before, i18n } = options
  const doc = host.ownerDocument
  const group = doc.createElement('div')
  group.className = 'sigil-preview-link-notice'
  group.setAttribute('role', 'group')
  group.toggleAttribute('data-floating', !before)
  group.hidden = true
  const sheet = doc.createElement('style')
  sheet.textContent = styles
  const details = doc.createElement('div')
  details.className = 'sigil-preview-link-details'
  const message = doc.createElement('strong')
  const name = doc.createElement('bdi')
  const href = doc.createElement('bdi')
  details.append(message, name, href)
  const actions = doc.createElement('div')
  actions.className = 'sigil-preview-link-actions'
  const edit = doc.createElement('button')
  const alternate = doc.createElement('button')
  const dismiss = doc.createElement('button')
  edit.type = alternate.type = dismiss.type = 'button'
  edit.setAttribute('aria-keyshortcuts', 'F2')
  activatePreviewButtonOnTap(edit)
  activatePreviewButtonOnTap(alternate)
  activatePreviewButtonOnTap(dismiss)
  function canEdit() {
    return current && current.kind !== 'destination' && current.editable
  }
  edit.addEventListener('click', () => {
    if (canEdit()) options.edit(edit)
  })
  alternate.addEventListener('click', () => {
    if (current && current.kind !== 'destination' && current.alternate) options.visitDestination()
  })
  dismiss.addEventListener('click', () => {
    if (current?.kind === 'destination') options.returnFromDestination()
    else if (current) options.dismiss()
  })
  actions.append(alternate, edit, dismiss)
  group.append(details, actions)
  const announcement = doc.createElement('span')
  announcement.className = 'sigil-preview-link-announcement'
  announcement.setAttribute('role', 'status')
  if (before) before.before(sheet, group, announcement)
  else host.append(sheet, group, announcement)

  let current: Notice | undefined
  function t(key: string, zh: string, en: string) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'canvas.preview_link_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }
  function render() {
    const notice = current
    group.hidden = !notice
    if (!notice) {
      announcement.textContent = ''
      return
    }
    const viewing = notice.kind === 'destination'
    group.setAttribute(
      'aria-label',
      viewing
        ? t('destination', '頁內連結目的地', 'Preview link destination')
        : t('issue', '預覽連結問題', 'Preview link issue'),
    )
    message.textContent = viewing
      ? t('viewing', '正在{device}預覽查看目的地', 'Viewing the destination on {device}').replace(
          '{device}',
          () => deviceLabel(notice.device, i18n),
        )
      : notice.kind === 'missing'
        ? t('missing', '找不到頁內目標', 'Destination not found')
        : t('unreachable', '目前的預覽無法顯示目的地', 'Destination is unavailable in this preview')
    name.textContent = notice.name ? notice.name + ' → ' : ''
    href.textContent = notice.href
    edit.hidden = !canEdit()
    edit.textContent = t('edit', '編輯連結', 'Edit link')
    const destinationDevice = viewing ? undefined : notice.alternate
    alternate.hidden = !destinationDevice
    if (destinationDevice) {
      alternate.textContent = t(
        'visit',
        '在{device}查看目的地',
        'View destination on {device}',
      ).replace('{device}', () => deviceLabel(destinationDevice, i18n))
    }
    dismiss.textContent = viewing
      ? t('return', '返回原本的預覽', 'Return to the original preview')
      : t('dismiss', '關閉提示', 'Dismiss notice')
    announcement.textContent = [message.textContent, notice.name, notice.href]
      .filter(Boolean)
      .join(' · ')
  }
  const stopLocale = subscribeLocale(i18n, render)
  return {
    show(notice?: Notice) {
      if (!notice && !current) return
      current = notice
      render()
    },
    edit() {
      if (canEdit()) edit.click()
    },
    destroy() {
      stopLocale()
      sheet.remove()
      group.remove()
      announcement.remove()
    },
  }
}
