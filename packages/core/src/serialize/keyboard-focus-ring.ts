export const KEYBOARD_FOCUS_RING_ATTRIBUTE = 'data-keyboard-focus-ring'

const colors = { blue: '#1d4ed8', yellow: '#fde047', dark: '#172033' } as const

export function isKeyboardFocusRing(value: string | undefined): value is keyof typeof colors {
  return value !== undefined && Object.hasOwn(colors, value)
}

export function keyboardFocusRingStyles(state: string) {
  return Object.entries(colors)
    .map(
      ([preset, color]) =>
        `[${KEYBOARD_FOCUS_RING_ATTRIBUTE}="${preset}"]${state}{outline:3px solid ${color};outline-offset:3px}`,
    )
    .join('')
}

export const KEYBOARD_FOCUS_RING_CSS = keyboardFocusRingStyles(':focus-visible')
