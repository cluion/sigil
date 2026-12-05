import { RESPONSIVE_BREAKPOINT_WIDTHS, type ResponsiveDevice } from '@cluion/sigil-core'

export const MIN_VIEWPORT_WIDTH = 1
export const MAX_VIEWPORT_WIDTH = 7680
export const COMPARE_DEVICE_WIDTHS = { desktop: 1024, tablet: 768, mobile: 375 } as const

export function isViewportWidth(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_VIEWPORT_WIDTH && value <= MAX_VIEWPORT_WIDTH
}

export function deviceForViewportWidth(width: number): ResponsiveDevice {
  if (width <= RESPONSIVE_BREAKPOINT_WIDTHS.mobile) return 'mobile'
  if (width <= RESPONSIVE_BREAKPOINT_WIDTHS.tablet) return 'tablet'
  return 'desktop'
}
