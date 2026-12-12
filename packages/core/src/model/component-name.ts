const encoder = new TextEncoder()

export function isValidComponentName(name: string): boolean {
  if (typeof name !== 'string' || name.length > 500 || encoder.encode(name).length > 500)
    return false
  for (let index = 0; index < name.length; index++) {
    const code = name.charCodeAt(index)
    if (code === 127 || (code < 32 && code !== 9 && code !== 10 && code !== 13)) return false
  }
  return true
}
