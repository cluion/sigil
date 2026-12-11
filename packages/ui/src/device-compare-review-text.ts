interface ReviewSection {
  heading: string
  summary?: string
  findings: readonly (readonly (string | undefined)[])[]
}

export function formatDeviceReviewText(
  title: string,
  scope: string,
  sections: readonly ReviewSection[],
): string {
  const line = (value: string) => value.replace(/[\s\p{Cc}]+/gu, ' ').trim()
  const blocks = [[line(title), line(scope)].filter(Boolean).join('\n')]
  for (const { heading, summary, findings } of sections) {
    const rows = [line(heading)]
    if (summary) rows.push(line(summary))
    for (const fields of findings) {
      const entry = fields
        .map((field) => line(field ?? ''))
        .filter(Boolean)
        .join(' · ')
      if (entry) rows.push('• ' + entry)
    }
    blocks.push(rows.join('\n'))
  }
  return blocks.join('\n\n') + '\n'
}
