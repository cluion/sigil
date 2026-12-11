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

function readAddressPath(input: string) {
  const value = input.trim()
  const web = readWebAddress(value)
  if (!web && (!value.startsWith('/') || !isLinkDestination(value))) return
  const suffix = web?.suffix ?? value
  const boundary = suffix.search(/[?#]/u)
  const path = (boundary < 0 ? suffix : suffix.slice(0, boundary)) || '/'
  const segments = path.slice(1).split('/')
  try {
    const decoded = segments.map((segment) => decodeURIComponent(segment))
    if (decoded.some((segment) => segment === '.' || segment === '..')) return
    return {
      origin: web?.origin,
      segments,
      decoded,
      trailing: boundary < 0 ? '' : suffix.slice(boundary),
    }
  } catch {
    return
  }
}

export interface LinkPathPrefix {
  origin?: string
  address: string
  path: string
  segments: readonly string[]
}

export function readLinkPathPrefix(input: string): LinkPathPrefix | undefined {
  const parsed = readAddressPath(input)
  if (!parsed || parsed.trailing) return
  const length = parsed.segments.length - Number(parsed.segments.at(-1) === '')
  const path = '/' + parsed.segments.slice(0, length).join('/')
  return {
    origin: parsed.origin,
    address: (parsed.origin ?? '') + path,
    path,
    segments: parsed.decoded.slice(0, length),
  }
}

function matchingAddress(href: string, prefix: LinkPathPrefix) {
  const parsed = readAddressPath(href)
  if (!parsed || parsed.origin !== prefix.origin) return
  if (prefix.segments.every((segment, index) => parsed.decoded[index] === segment)) return parsed
}

export function matchesLinkPathPrefix(href: string, prefix: LinkPathPrefix): boolean {
  return !!matchingAddress(href, prefix)
}

export function replaceLinkPathPrefix(
  href: string,
  source: LinkPathPrefix,
  target: LinkPathPrefix,
) {
  const address = matchingAddress(href, source)
  if (!address) return
  if (
    source.origin === target.origin &&
    source.segments.length === target.segments.length &&
    source.segments.every((segment, index) => target.segments[index] === segment)
  )
    return href
  const rest = address.segments.slice(source.segments.length)
  const base = target.path === '/' && rest.length ? '' : target.path
  const path = base + (rest.length ? '/' + rest.join('/') : '')
  const result = (target.origin ?? '') + path + address.trailing
  return isLinkDestination(result) ? result : undefined
}
