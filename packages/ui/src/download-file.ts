export function downloadFilename(caption: string, fallback: string, extension: string): string {
  const name = Array.from(
    caption.replace(/[<>:"/\\|?*\p{Cc}\p{Cf}]+/gu, '-').replace(/^[.\s]+|[.\s]+$/g, ''),
  )
    .slice(0, 60)
    .join('')
  return `sigil-${name || fallback}.${extension}`
}

export function downloadFile(mount: HTMLElement, blob: Blob, filename: string): boolean {
  const doc = mount.ownerDocument
  const url = doc.defaultView?.URL
  const link = doc.createElement('a')
  let href: string | undefined
  try {
    href = url?.createObjectURL(blob)
    if (!href) return false
    link.href = href
    link.download = filename
    link.rel = 'noopener'
    mount.append(link)
    link.click()
    return true
  } catch {
    return false
  } finally {
    link.remove()
    if (href) url?.revokeObjectURL(href)
  }
}
