import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'

export const transferSearchStyles = `
.sigil-transfer-search-hint {
  position:absolute; inline-size:1px; block-size:1px; overflow:hidden; clip-path:inset(50%);
  color:var(--move-muted,var(--sigil-color-muted,#475569)); font-size:.85em; line-height:1.3;
}
@media (width > 480px) and (pointer: fine) {
  .sigil-transfer-search {
    grid-template-columns:minmax(0,1fr) auto; align-items:center; column-gap:8px;
  }
  .sigil-transfer-search > input { grid-column:1/-1; }
  .sigil-transfer-search:has(input:focus-visible) > .sigil-transfer-search-hint {
    position:static; inline-size:auto; block-size:auto; overflow:visible; clip-path:none;
  }
}
`

export function addTransferSearchHint(input: HTMLInputElement, caption: HTMLLabelElement) {
  const hint = input.ownerDocument.createElement('span')
  hint.id = input.id + '-keys'
  hint.className = 'sigil-transfer-search-hint'
  caption.parentElement?.classList.add('sigil-transfer-search')
  caption.after(hint)
  input.setAttribute('aria-describedby', hint.id)
  input.setAttribute('aria-keyshortcuts', 'ArrowDown Enter')
  return hint
}

export function transferSearchHintText(doc: Document, i18n?: I18n) {
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const fallback = /^en(?:-|$)/i.test(locale)
    ? '↓ Results · Enter to continue'
    : '↓ 看結果 · Enter 繼續'
  return uiText(i18n, 'move.search_keys', fallback)
}

export function createTransferSearch(
  confirm: HTMLButtonElement,
  otherInputComposing?: () => boolean,
) {
  const win = confirm.ownerDocument.defaultView!
  let composing: HTMLInputElement | null = null
  let compositionTimer: number | undefined

  function isComposing(): boolean {
    return composing !== null || otherInputComposing?.() === true
  }

  function ignoreKey(event?: KeyboardEvent): boolean {
    return (
      isComposing() ||
      compositionTimer !== undefined ||
      event?.isComposing === true ||
      event?.keyCode === 229
    )
  }

  confirm.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.repeat || ignoreKey(event))) event.preventDefault()
  })

  return {
    ignoreKey,
    isComposing,
    dispose: () => win.clearTimeout(compositionTimer),
    bind(
      input: HTMLInputElement,
      select: Pick<HTMLSelectElement, 'disabled' | 'value' | 'focus'>,
      next: HTMLSelectElement | HTMLButtonElement,
      update: () => void,
    ) {
      input.addEventListener('input', (event) => {
        if (composing !== input && !(event as InputEvent).isComposing) update()
      })
      input.addEventListener('compositionstart', () => {
        composing = input
        win.clearTimeout(compositionTimer)
        compositionTimer = undefined
      })
      input.addEventListener('compositionend', () => {
        composing = null
        win.clearTimeout(compositionTimer)
        // The IME's committing keystroke can follow compositionend in the same turn.
        compositionTimer = win.setTimeout(() => {
          compositionTimer = undefined
        }, 0)
        update()
      })
      input.addEventListener('keydown', (event) => {
        if (
          (event.key !== 'ArrowDown' && event.key !== 'Enter') ||
          event.defaultPrevented ||
          ignoreKey(event) ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey
        )
          return
        event.preventDefault()
        if (select.disabled || (event.key === 'Enter' && event.repeat)) return
        if (event.key === 'Enter' && select.value && !next.disabled) next.focus()
        else select.focus()
      })
    },
  }
}
