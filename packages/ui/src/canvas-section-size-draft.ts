import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import type { AppearanceResult } from './canvas-appearance-controls.js'
import { createLayoutStylePreview } from './canvas-layout-preview.js'
import { normalizeLayoutSize } from './layout-size-value.js'

const defaultSizes = { 'min-height': '0px', 'max-width': 'none' } as const

const sectionAlignment = {
  start: '0px auto',
  center: 'auto',
  end: 'auto 0px',
} as const
export type SectionAlignment = keyof typeof sectionAlignment
const margin = 'margin-inline'

function canAlignSection(element: HTMLElement) {
  const view = element.ownerDocument.defaultView
  const parent = element.parentElement
  if (!view || !parent) return false
  const frame = view.getComputedStyle(parent)
  const section = view.getComputedStyle(element)
  const column =
    ['flex', 'inline-flex'].includes(frame.display) &&
    ['column', 'column-reverse'].includes(frame.flexDirection) &&
    frame.flexWrap === 'nowrap'
  return (
    (['block', 'flow-root'].includes(frame.display) || column) &&
    frame.writingMode === 'horizontal-tb' &&
    section.writingMode === 'horizontal-tb' &&
    ['block', 'flow-root', 'flex', 'grid'].includes(section.display) &&
    section.cssFloat === 'none' &&
    (section.position === 'static' ||
      (section.position === 'relative' &&
        [section.left, section.right].every((offset) => offset === 'auto' || offset === '0px')))
  )
}

export function createCanvasSectionSizeDraft<Property extends keyof typeof defaultSizes>(
  property: Property,
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (name: string, value: string) => boolean,
) {
  const defaultValue = defaultSizes[property]
  const alignable = property === 'max-width' && canAlignSection(element)
  const preview = createLayoutStylePreview<string>(
    { engine, element, device, canContinue },
    {
      [property]: [defaultValue, '480px'],
      ...(alignable ? { [margin]: ['13px 19px', '23px 29px'] } : {}),
    },
    { [margin]: ['margin-inline-start', 'margin-inline-end'] },
    { [property]: [property] },
  )
  if (!preview) return
  const initial =
    element.style.getPropertyValue(property) || preview.initial[property] || defaultValue
  const controlled = preview.protectedProperties.has(property)
  const alignments =
    alignable && !controlled && !preview.protectedProperties.has(margin)
      ? (Object.keys(sectionAlignment) as SectionAlignment[]).filter((side) =>
          allows(sectionAlignment[side], margin),
        )
      : []
  let pending = ''
  let alignment = ''
  let usingInherited = false

  function allows(value: string, name: string = property) {
    try {
      return acceptsStyleDeclaration?.(name, value) !== false
    } catch {
      return false
    }
  }

  function changes() {
    return { [property]: pending, [margin]: alignment }
  }

  return {
    kind: property,
    value: () => pending || initial,
    changed: () => !!pending || !!alignment,
    protected: () => controlled,
    canInherit: () => !controlled && preview.canInheritScope(property),
    accepts: allows,
    comparison: preview.comparison,
    alignments,
    alignment: () => alignments.find((side) => sectionAlignment[side] === alignment),
    setAlignment(next: string) {
      if (!preview.valid() || preview.comparison.showingOriginal || usingInherited) return
      const side = alignments.find((side) => side === next)
      if (!next) alignment = ''
      else if (side) alignment = sectionAlignment[side]
      preview.show(changes())
    },
    set(_scope: Property, raw: string): AppearanceResult {
      if (!preview.valid() || controlled || preview.comparison.showingOriginal) return 'unchanged'
      usingInherited = false
      const input = raw.trim().toLowerCase()
      const value = normalizeLayoutSize(property, input)
      const unsupported = !!value && !allows(value)
      pending = !unsupported && value !== initial ? value : ''
      preview.show(changes())
      if (input === initial) return 'unchanged'
      return !value ? 'invalid' : unsupported ? 'unsupported' : pending ? 'changed' : 'unchanged'
    },
    inherit() {
      if (!controlled && preview.previewInheritance(property, { [margin]: alignment })) {
        usingInherited = true
        return true
      }
      preview.show(changes())
      return false
    },
    resume() {
      usingInherited = false
      preview.show(changes())
    },
    apply() {
      if (alignment && !allows(alignment, margin)) return false
      if (usingInherited)
        return preview.applyInheritance(property, { [margin]: alignment }) === 'applied'
      if (pending && !allows(pending)) return false
      return (!!pending || !!alignment) && preview.apply(changes()) === 'applied'
    },
    valid: preview.valid,
    destroy: preview.destroy,
  }
}
