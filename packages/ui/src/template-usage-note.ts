const limit = 280

export function isTemplateUsageNote(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= limit &&
    !/[\p{Cc}\p{Cs}]/u.test(value.replace(/[\t\r\n]/g, ''))
  )
}

export function createTemplateUsageNoteField(doc: Document) {
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const input = doc.createElement('textarea')
  input.rows = 2
  input.maxLength = limit
  label.append(caption, input)
  return { label, caption, input }
}
