import { isLinkDestination } from '@cluion/sigil-core'

export function readWebAddress(input: string) {
  const value = input.trim()
  const authority = /^https?:\/\/[^/?#]+/i.exec(value)?.[0]
  if (!authority || authority.includes('@') || !isLinkDestination(value)) return
  return { origin: new URL(value).origin, suffix: value.slice(authority.length) }
}

export function readWebOrigin(input: string): string | undefined {
  const url = readWebAddress(input)
  if (url && (url.suffix === '' || url.suffix === '/')) return url.origin
}
