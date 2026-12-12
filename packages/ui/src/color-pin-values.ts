import { reusableColorKey } from './page-colors.js'

const maxColorLength = 512
export const MAX_COLOR_PIN_NAME_LENGTH = 48

export type ColorPin = { key: string; value: string; name?: string }

export function describeColorPin(raw: string) {
  const value = raw.trim()
  const key = value.length <= maxColorLength ? reusableColorKey(value) : undefined
  return key ? { value, key } : undefined
}

export function colorPinName(raw: string): string | undefined {
  const name = raw.trim().normalize('NFC')
  return name.length <= MAX_COLOR_PIN_NAME_LENGTH && !/[\p{Cc}\p{Cs}]/u.test(name)
    ? name
    : undefined
}
