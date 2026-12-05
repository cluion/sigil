import { isPageDirection, isPageLanguageTag } from '@cluion/sigil-core'

export function applyPageReading(
  element: HTMLElement,
  settings: { language?: string; direction?: string } | undefined,
): boolean {
  const language = isPageLanguageTag(settings?.language) ? settings.language : null
  const direction = isPageDirection(settings?.direction) ? settings.direction : null
  const languageChanged = element.getAttribute('lang') !== language
  const directionChanged = element.getAttribute('dir') !== direction
  if (languageChanged) {
    if (language) element.lang = language
    else element.removeAttribute('lang')
  }
  if (directionChanged) {
    if (direction) element.dir = direction
    else element.removeAttribute('dir')
  }
  return languageChanged || directionChanged
}
