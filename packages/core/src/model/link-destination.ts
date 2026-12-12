/** Validate URLs entered into the editor before writing a native link destination. */
export function isLinkDestination(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    !value ||
    /[\s\p{Cc}\\<>"']/u.test(value) ||
    /%(?:0[\da-f]|1[\da-f]|7f|5c)/i.test(value)
  )
    return false
  if (value.startsWith('#') || (value.startsWith('/') && !value.startsWith('//'))) return true
  if (/^mailto:/i.test(value)) {
    const [local, domain, ...extra] = value.slice(7).split('@')
    if (
      value.length - 7 > 254 ||
      !local ||
      local.length > 64 ||
      !domain?.includes('.') ||
      extra.length
    )
      return false
    return (
      local.split('.').every((part) => /^[a-z0-9!$%&*+\-=/^_`{|}~]+$/i.test(part)) &&
      domain.split('.').every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))
    )
  }
  if (/^tel:\+?\d[\d().-]{0,31}$/i.test(value)) return true
  if (!/^https?:\/\//i.test(value)) return false
  try {
    const url = new URL(value)
    return Boolean(url.hostname) && !url.username && !url.password
  } catch {
    return false
  }
}
