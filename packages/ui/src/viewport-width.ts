import {
  RESPONSIVE_BREAKPOINT_WIDTHS,
  type ResponsiveBreakpoint,
  type ResponsiveDevice,
} from '@cluion/sigil-core'

export const MIN_VIEWPORT_WIDTH = 1
export const MAX_VIEWPORT_WIDTH = 7680
export const COMPARE_DEVICE_WIDTHS = { desktop: 1024, tablet: 768, mobile: 375 } as const
export const CANVAS_ZOOM_CHOICES = ['fit', 1, 1.25, 1.5, 2] as const
export type CanvasZoom = (typeof CANVAS_ZOOM_CHOICES)[number]

export function breakpointPair(breakpoint: ResponsiveBreakpoint): readonly [number, number] {
  const edge = RESPONSIVE_BREAKPOINT_WIDTHS[breakpoint]
  return [edge, edge + 1]
}

export function isViewportDimension(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_VIEWPORT_WIDTH && value <= MAX_VIEWPORT_WIDTH
}

export const isViewportWidth = isViewportDimension

export function formatViewportSize(width: number, height?: number | null): string {
  return height == null ? `${width} px` : `${width} × ${height} px`
}

export function deviceForViewportWidth(width: number): ResponsiveDevice {
  if (width <= RESPONSIVE_BREAKPOINT_WIDTHS.mobile) return 'mobile'
  if (width <= RESPONSIVE_BREAKPOINT_WIDTHS.tablet) return 'tablet'
  return 'desktop'
}
