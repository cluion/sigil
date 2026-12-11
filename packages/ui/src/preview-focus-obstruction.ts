function opaqueBackground(style: CSSStyleDeclaration) {
  // Computed sRGB backgrounds use rgb() when opaque and rgba() when translucent.
  return /^rgb\(/.test(style.backgroundColor) && style.backgroundClip === 'border-box'
}

export function findPreviewFocusCover(target: HTMLElement): Element | undefined {
  const doc = target.ownerDocument
  const win = doc.defaultView
  const rect = target.getBoundingClientRect()
  if (!win || !rect.width || !rect.height) return

  const hits = doc.elementsFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
  const targetIndex = hits.findIndex((element) => target.contains(element))
  if (targetIndex <= 0) return

  for (const element of hits.slice(0, targetIndex)) {
    if (element.contains(target) || !opaqueBackground(win.getComputedStyle(element))) continue

    // A painted descendant can supply the background of a fixed or sticky container.
    let cover: Element | undefined
    let hasEffects = false
    for (let ancestor: Element | null = element; ancestor; ancestor = ancestor.parentElement) {
      const style = win.getComputedStyle(ancestor)
      if (+style.opacity < 1 || style.mixBlendMode !== 'normal' || style.filter !== 'none') {
        hasEffects = true
        break
      }
      if (!ancestor.contains(target) && (style.position === 'fixed' || style.position === 'sticky'))
        cover ??= ancestor
    }
    if (cover && !hasEffects) return cover
  }
}
