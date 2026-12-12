import type { I18n, ResponsiveDevice } from '@cluion/sigil-core'
import { computedStyleProperties } from './computed-style-properties.js'
import {
  comparedComputedStylesCss,
  createComparedComputedStyles,
} from './device-compare-computed-styles.js'
import type { StylesheetDeclarationLocation } from './stylesheet-search.js'

export const stylesheetComputedLabels = {
  computedComparison: ['生效樣式對照', 'Computed style comparison'],
  computedDeclaration: ['定位此規則的 {property} 宣告', 'Locate {property} in this CSS rule'],
  computedDeclarationHint: [
    '選取有底線的草稿值，即可查看此規則中的宣告。',
    'Select an underlined draft value to find its declaration in this rule.',
  ],
} as const

export const stylesheetComputedStylesCss = `
${comparedComputedStylesCss}
.sigil-stylesheet-computed {
  --dc-line:var(--sheet-line);--dc-bg:var(--sheet-surface);--dc-text:var(--sheet-text);
  --dc-muted:var(--sheet-muted);--dc-well:var(--sheet-tint);--dc-accent:var(--sheet-accent);
  margin-block-end:6px;min-inline-size:0;padding:0 8px;
  border:1px solid var(--sheet-line);border-radius:6px;
}
.sigil-stylesheet-computed > summary {min-block-size:44px;align-content:center;cursor:pointer;font-weight:600;}
.sigil-stylesheet-computed > summary:focus-visible {outline:2px solid var(--sheet-accent);outline-offset:-2px;}
.sigil-stylesheet-computed .sigil-compare-computed {padding-block-end:8px;}
.sigil-stylesheet-computed .sigil-compare-computed-filters {grid-template-columns:repeat(2,minmax(0,1fr));}
.sigil-stylesheet-computed label:has(input[type=checkbox]) {display:flex;}
.sigil-stylesheet-computed input[type=checkbox] {inline-size:1rem;min-block-size:1rem;accent-color:var(--sheet-accent);}
.sigil-stylesheet-computed .sigil-compare-computed-results {max-block-size:min(30dvh,17rem);}
.sigil-stylesheet-computed table {inline-size:100%;border-collapse:collapse;}
.sigil-stylesheet-computed :is(th,td) {padding:5px;border-block-end:1px solid var(--sheet-line);}
.sigil-stylesheet-computed th small {display:block;color:var(--sheet-muted);font-weight:400;}
.sigil-stylesheet-computed button[data-compare-value-side] {
  padding:4px;max-inline-size:100%;text-align:start;text-decoration:underline;text-underline-offset:3px;
}
@media(max-width:420px) {
  .sigil-stylesheet-computed .sigil-compare-computed-filters {grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr);}
  .sigil-stylesheet-computed .sigil-compare-computed-options {gap:6px;}
  .sigil-stylesheet-computed .sigil-compare-computed-options button {padding-inline:6px;}
}
`

type Targets = readonly [Element | undefined, Element | undefined]

export function createStylesheetComputedStyles(
  dialog: HTMLDialogElement,
  i18n: I18n | undefined,
  text: (key: keyof typeof stylesheetComputedLabels | 'before' | 'after') => string,
  locateDeclaration: (property: string) => void,
) {
  const doc = dialog.ownerDocument
  const element = doc.createElement('details')
  element.className = 'sigil-stylesheet-computed'
  element.hidden = true
  const summary = doc.createElement('summary')
  const computed = createComparedComputedStyles(dialog, i18n, undefined, undefined, {
    declarationControls: false,
    propertyActionsHint: () => text('computedDeclarationHint'),
  })
  computed.element.hidden = false
  element.append(summary, computed.element)
  let targets: Targets | undefined
  let declarations: readonly StylesheetDeclarationLocation[] | undefined
  let device: ResponsiveDevice = 'desktop'
  let signature = ''

  function refresh() {
    if (!element.open || element.hidden || !targets) return
    const styles = targets.map((target) =>
      target?.ownerDocument.defaultView?.getComputedStyle(target),
    )
    const properties = computedStyleProperties(
      styles.flatMap((style) =>
        style
          ? Array.from(style).filter(
              (property) => !property.startsWith('-') || property.startsWith('--'),
            )
          : [],
      ),
    )
    const declared = new Set(declarations?.map(({ property }) => property))
    const columns = (['first', 'second'] as const).map((side, index) => {
      const style = styles[index]
      return {
        side,
        pane: text(index === 0 ? 'before' : 'after'),
        device,
        values: style && properties.map((property) => style.getPropertyValue(property).trim()),
        unavailable: style ? undefined : ('unavailable' as const),
        propertyAction:
          side === 'second' && declared.size
            ? (property: string) =>
                declared.has(property)
                  ? {
                      accessibleName: text('computedDeclaration').replace(
                        '{property}',
                        () => property,
                      ),
                      opensDialog: false,
                      activate: () => locateDeclaration(property),
                    }
                  : undefined
            : undefined,
      }
    })
    const next = JSON.stringify([properties, columns, [...declared]])
    if (next === signature) return
    signature = next
    computed.update(properties, columns)
  }

  const Observer = doc.defaultView?.ResizeObserver
  const observer = Observer ? new Observer(refresh) : undefined
  function observe() {
    observer?.disconnect()
    if (!element.open || element.hidden) return
    for (const target of targets ?? []) {
      if (target) observer?.observe(target)
    }
    refresh()
  }
  element.addEventListener('toggle', () => {
    observe()
    if (element.open && !element.hidden && doc.defaultView?.matchMedia('(max-width:520px)').matches)
      summary.scrollIntoView({ block: 'start', inline: 'nearest' })
  })

  return {
    element,
    focusSearch: computed.focusSearch,
    setTargets(
      next: Targets | undefined,
      nextDevice: ResponsiveDevice,
      nextDeclarations?: readonly StylesheetDeclarationLocation[],
    ) {
      const changed =
        device !== nextDevice ||
        declarations !== nextDeclarations ||
        !!targets !== !!next ||
        targets?.some((target, index) => target !== next?.[index])
      targets = next
      device = nextDevice
      declarations = nextDeclarations
      element.hidden = !next
      if (changed) observe()
    },
    translate() {
      summary.textContent = text('computedComparison')
      signature = ''
      refresh()
    },
    destroy() {
      observer?.disconnect()
    },
  }
}
