import { type StylesheetRuleTarget } from './stylesheet-rule-copy.js'
import { stylesheetRuleMoves, type StylesheetRuleMove } from './stylesheet-search.js'

export const ruleOrderLabels = {
  ruleOrder: ['調整 CSS 規則順序', 'Reorder CSS rule'],
  ruleEarlier: ['規則往前移', 'Move rule earlier'],
  ruleLater: ['規則往後移', 'Move rule later'],
  ruleOrderEmpty: [
    '同一範圍內沒有可互換的相鄰規則。',
    'There are no adjacent rules to swap in this scope.',
  ],
  ruleOrderClose: ['關閉規則排序', 'Close rule order'],
  ruleOrderMoved: ['已調整草稿中的規則順序。', 'Changed the rule order in the draft.'],
  ruleOrderFailed: ['目前無法調整這條規則的順序。', 'This rule could not be moved.'],
} as const

export const ruleOrderStyles = `
.sigil-stylesheet-rule-order {border:1px solid var(--sheet-line);border-radius:6px;padding:8px;}
.sigil-stylesheet-rule-order :is(code,small) {overflow-wrap:anywhere;}
.sigil-stylesheet-rule-order > small {color:var(--sheet-muted);}
.sigil-stylesheet-rule-order > code {background:var(--sheet-tint);padding:6px;border-radius:4px;}
.sigil-stylesheet-rule-order-neighbor {display:flex;flex-wrap:wrap;align-items:center;gap:6px;}
.sigil-stylesheet-rule-order-neighbor > code {flex:1 1 9rem;min-inline-size:0;}
.sigil-stylesheet-rule-order > button {justify-self:start;}
`

const directions = ['earlier', 'later'] as const

export function createStylesheetRuleOrder(
  doc: Document,
  options: {
    id: string
    text(key: keyof typeof ruleOrderLabels): string
    current(target: StylesheetRuleTarget): boolean
    stage(target: StylesheetRuleTarget, plan: StylesheetRuleMove): boolean
    focusSource(): void
  },
) {
  const { text } = options
  function button() {
    const control = doc.createElement('button')
    control.type = 'button'
    return control
  }
  const trigger = button()
  const element = doc.createElement('section')
  element.id = options.id
  element.className = 'sigil-stylesheet-rule-order'
  trigger.setAttribute('aria-controls', element.id)
  const context = doc.createElement('small')
  const currentRule = doc.createElement('code')
  const empty = doc.createElement('p')
  const feedback = doc.createElement('p')
  feedback.hidden = true
  feedback.setAttribute('role', 'status')
  const close = button()
  const rows = directions.map((direction) => {
    const row = doc.createElement('div')
    row.className = 'sigil-stylesheet-rule-order-neighbor'
    const move = button()
    const label = doc.createElement('code')
    label.id = `${options.id}-${direction}`
    move.setAttribute('aria-describedby', label.id)
    row.append(move, label)
    move.addEventListener('click', () => {
      const plan = moves[direction]
      if (!active || !plan || move.disabled || !options.current(active)) return
      if (!options.stage(active, plan)) {
        feedback.hidden = false
        return
      }
      const next = move.disabled ? (rows.find(({ move }) => !move.disabled)?.move ?? close) : move
      next.focus()
    })
    return { row, move, direction, label }
  })
  element.append(context, rows[0]!.row, currentRule, rows[1]!.row, empty, feedback, close)
  let active: StylesheetRuleTarget | undefined
  let moves: ReturnType<typeof stylesheetRuleMoves> = {}
  let opened = false
  let blocked = false

  function updateMoves() {
    feedback.hidden = true
    moves = opened && active ? stylesheetRuleMoves(active.source, active.rule) : {}
  }
  function refresh(nextBlocked = blocked) {
    blocked = nextBlocked
    const current = !!active && options.current(active)
    if (!current) opened = false
    trigger.hidden = !current
    trigger.disabled = blocked || !current
    trigger.setAttribute('aria-expanded', String(opened))
    element.hidden = !opened
    if (!opened || !active) return
    context.textContent = active.rule.context ?? ''
    context.hidden = !context.textContent
    currentRule.textContent = active.rule.selector
    for (const { row, move, direction, label } of rows) {
      const plan = moves[direction]
      row.hidden = !plan
      move.disabled = blocked || !plan
      label.textContent = plan?.neighbor ?? ''
    }
    empty.hidden = !!moves.earlier || !!moves.later
  }
  function closePanel(restoreFocus: boolean) {
    opened = false
    refresh()
    if (restoreFocus) {
      if (trigger.disabled) options.focusSource()
      else trigger.focus({ preventScroll: true })
    }
  }
  trigger.addEventListener('click', () => {
    if (trigger.disabled) return
    if (opened) return closePanel(true)
    opened = true
    updateMoves()
    refresh()
    ;(rows.find(({ row }) => !row.hidden)?.move ?? close).focus({ preventScroll: true })
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
  close.addEventListener('click', () => closePanel(true))
  element.addEventListener('keydown', (event) => {
    if (event.isComposing || event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    closePanel(true)
  })
  return {
    element,
    trigger,
    refresh,
    close: () => closePanel(false),
    select(target?: StylesheetRuleTarget, keepOpen = false) {
      active = target
      opened &&= keepOpen
      updateMoves()
      refresh()
    },
    translate() {
      trigger.textContent = text('ruleOrder')
      element.setAttribute('aria-label', text('ruleOrder'))
      rows[0]!.move.textContent = text('ruleEarlier')
      rows[1]!.move.textContent = text('ruleLater')
      close.textContent = text('ruleOrderClose')
      empty.textContent = text('ruleOrderEmpty')
      feedback.textContent = text('ruleOrderFailed')
      refresh()
    },
  }
}
