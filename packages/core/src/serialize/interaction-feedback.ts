export const INTERACTION_FEEDBACK_ATTRIBUTE = 'data-interaction-feedback'
export const INTERACTION_FEEDBACK_PREVIEW_ATTRIBUTE = 'data-sigil-interaction-preview'

export function isInteractionFeedback(
  value: string | undefined,
): value is 'tone' | 'lift' | 'underline' {
  return value === 'tone' || value === 'lift' || value === 'underline'
}

const control = ':where(button:enabled,a[href]):not(:where([aria-disabled="true" i]))'
const tone = `${control}[${INTERACTION_FEEDBACK_ATTRIBUTE}="tone"]`
const lift = `:where(button:enabled):not(:where([aria-disabled="true" i]))[${INTERACTION_FEEDBACK_ATTRIBUTE}="lift"]`
const underline = `:where(a[href]):not(:where([aria-disabled="true" i]))[${INTERACTION_FEEDBACK_ATTRIBUTE}="underline"]`

function feedback(hover: string, pressed: string, live: boolean): string {
  const underlineStyle = 'text-decoration-line:underline!important;text-underline-offset:.14em;'
  const onHover = [
    `${tone}${hover}{filter:brightness(.94)}`,
    `${underline}${hover}{${underlineStyle}text-decoration-thickness:.12em}`,
    `@media (prefers-reduced-motion:no-preference){${lift}${hover}{translate:0 -2px}}`,
    `@media (prefers-reduced-motion:reduce){${lift}${hover}{filter:brightness(.94)}}`,
  ].join('')
  return [
    live ? `@media (hover:hover){${onHover}}` : onHover,
    live && `${underline}:focus-visible{${underlineStyle}text-decoration-thickness:.12em}`,
    `${tone}${pressed}{filter:brightness(.85)}`,
    `${underline}${pressed}{${underlineStyle}text-decoration-thickness:.2em}`,
    `@media (prefers-reduced-motion:no-preference){${lift}${pressed}{translate:0 1px}}`,
    `@media (prefers-reduced-motion:reduce){${lift}${pressed}{filter:brightness(.85)}}`,
  ]
    .filter(Boolean)
    .join('')
}

export const INTERACTION_FEEDBACK_CSS = feedback(':hover', ':active', true)
export const INTERACTION_FEEDBACK_PREVIEW_CSS = feedback(
  `[${INTERACTION_FEEDBACK_PREVIEW_ATTRIBUTE}="hover"]`,
  `[${INTERACTION_FEEDBACK_PREVIEW_ATTRIBUTE}="pressed"]`,
  false,
)
