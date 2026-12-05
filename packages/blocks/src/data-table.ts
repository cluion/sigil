import { createId, type ComponentNode } from '@cluion/sigil-core'

export interface DataTableBlockOptions {
  caption: string
  headers: readonly string[]
  rows: readonly (readonly string[])[]
}

const schedule: DataTableBlockOptions = {
  caption: '工作坊時程表',
  headers: ['時間', '活動', '地點'],
  rows: [
    ['09:00', '報到與領取材料', '接待區'],
    ['09:30', '紙雕工作坊', '教室 A'],
    ['13:30', '拓印工作坊', '教室 B'],
  ],
}

function group(tagName: string, children: ComponentNode[]): ComponentNode {
  return { id: createId(), type: 'section', tagName, children }
}

function cell(tagName: 'td' | 'th', content: string): ComponentNode {
  return {
    id: createId(),
    type: 'text',
    tagName,
    content,
    ...(tagName === 'th' ? { attributes: { scope: 'col' } } : {}),
    style: {
      padding: '0.625rem 0.875rem',
      'text-align': 'start',
      'white-space': 'pre-wrap',
      'overflow-wrap': 'anywhere',
      background: tagName === 'th' ? '#e2e8f0' : '#f8fafc',
    },
  }
}

/** Build a scrollable native table with one column-heading row. */
export function blockDataTable(options: DataTableBlockOptions = schedule): ComponentNode {
  const { caption, headers, rows } = options
  if (
    typeof caption !== 'string' ||
    !Array.isArray(headers) ||
    !headers.length ||
    !Array.from(headers).every((header) => typeof header === 'string' && header.trim()) ||
    !Array.isArray(rows) ||
    !rows.length ||
    !Array.from(rows).every(
      (row) =>
        Array.isArray(row) &&
        row.length === headers.length &&
        Array.from(row).every((value) => typeof value === 'string'),
    )
  )
    throw new TypeError('A data table needs named columns and rectangular text rows')
  const table = group('table', [
    {
      id: createId(),
      type: 'text',
      tagName: 'caption',
      content: caption,
      style: {
        'text-align': 'start',
        'font-weight': '700',
        'font-size': '1.125rem',
        'white-space': 'pre-wrap',
        'overflow-wrap': 'anywhere',
        padding: '0.25rem 0 0.625rem',
      },
    },
    group('thead', [
      group(
        'tr',
        headers.map((text) => cell('th', text)),
      ),
    ]),
    group(
      'tbody',
      rows.map((row) =>
        group(
          'tr',
          row.map((text: string) => cell('td', text)),
        ),
      ),
    ),
  ])
  table.style = { width: '100%', 'min-width': '26rem', color: '#172438', background: '#ffffff' }
  return {
    ...group('div', [table]),
    name: '資料表格',
    attributes: { 'data-table-block': 'v1', tabindex: '0' },
    style: { 'max-width': '100%', 'min-width': '0', 'overflow-x': 'auto' },
  }
}
