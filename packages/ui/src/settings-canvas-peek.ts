import type { Engine } from '@cluion/sigil-core'

const editableControls = 'input,textarea,select,button,[contenteditable="true"],[role="tab"]'

function usable(element: HTMLElement) {
  return (
    element.isConnected &&
    element.getClientRects().length > 0 &&
    !element.closest('[hidden],[inert]') &&
    !element.matches(':disabled,[aria-disabled="true"]')
  )
}

function fieldKey(element: HTMLElement) {
  const label =
    'labels' in element
      ? Array.from((element as HTMLInputElement).labels ?? [], (entry) =>
          entry.textContent?.trim(),
        ).join(' ')
      : undefined
  const key =
    element.dataset.styleProperty ??
    element.getAttribute('name') ??
    element.getAttribute('aria-label') ??
    (label || (element.matches('button,[role="tab"]') ? element.textContent?.trim() : undefined))
  return key ? `${element.tagName}:${key}` : undefined
}

export function createSettingsCanvasPeek(options: {
  engine: Pick<Engine, 'getSelection' | 'getTree'>
  fields: HTMLElement
  scroller(): HTMLElement
}) {
  const { engine, fields, scroller } = options
  const signal = new AbortController()
  type Field = { id: string | null; rootId: string; element: HTMLElement; key?: string }
  type Visit = { id: string; rootId: string; top: number; field?: Field }
  let field: Field | undefined
  let visit: Visit | undefined
  fields.addEventListener(
    'focusin',
    (event) => {
      const element = event.target
      if (element instanceof HTMLElement && element.matches(editableControls)) {
        field = {
          id: engine.getSelection(),
          rootId: engine.getTree().id,
          element,
          key: fieldKey(element),
        }
      }
    },
    { signal: signal.signal },
  )

  function matches(value: Pick<Visit, 'id' | 'rootId'> | Field) {
    return engine.getSelection() === value.id && engine.getTree().id === value.rootId
  }

  function active() {
    if (visit && !matches(visit)) visit = undefined
    return !!visit
  }

  return {
    active,
    start() {
      const id = engine.getSelection()
      if (!id) return false
      visit = {
        id,
        rootId: engine.getTree().id,
        top: scroller().scrollTop,
        field: field && matches(field) ? field : undefined,
      }
      return true
    },
    take() {
      if (!active() || !visit) return
      const saved = visit
      visit = undefined
      return (fallback: HTMLElement, focusField: boolean) => {
        if (!matches(saved)) return
        const pane = scroller()
        const retained = saved.field
        let target =
          retained && fields.contains(retained.element) && usable(retained.element)
            ? retained.element
            : undefined
        if (!target && retained?.key) {
          const candidates = [...fields.querySelectorAll<HTMLElement>(editableControls)].filter(
            (element) => usable(element) && fieldKey(element) === retained.key,
          )
          if (candidates.length === 1) target = candidates[0]
        }
        // Touch navigation keeps the field in view without opening a software keyboard.
        ;((focusField && target) || fallback).focus({ preventScroll: true })
        pane.scrollTop = saved.top
      }
    },
    clear() {
      visit = undefined
    },
    destroy() {
      signal.abort()
      field = visit = undefined
    },
  }
}
