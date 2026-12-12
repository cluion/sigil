export function clockTimeInSeconds(value: string, period?: 'am' | 'pm'): number | undefined {
  const match = /^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?$/.exec(value)
  if (!match) return
  const hours = Number(match[1])
  if (period ? hours < 1 || hours > 12 : hours > 23) return
  const normalized = period ? (hours % 12) + (period === 'pm' ? 12 : 0) : hours
  return normalized * 3600 + Number(match[2]) * 60 + Number(match[3] ?? 0)
}
