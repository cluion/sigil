import type { ComponentNode } from '@cluion/sigil-core'
import { expect, it } from 'vitest'
import { collectPageImageAlts } from '../src/page-image-alt.js'
import {
  matchImageWorksheet,
  readImageWorksheet,
  writeImageWorksheet,
} from '../src/page-image-worksheet.js'
import { visitSpreadsheetRows } from '../src/spreadsheet-rows.js'
import { writeTsvRows } from '../src/spreadsheet-tsv.js'

const image = (id: string, alt?: string, locked = false): ComponentNode => ({
  id,
  type: 'image',
  name: id,
  locked,
  attributes: alt === undefined ? { src: '/photo.png' } : { src: '/photo.png', alt },
})
const root = (children: ComponentNode[]): ComponentNode => ({
  id: 'page',
  type: 'section',
  children,
})

it('round-trips the editable worksheet and detects a changed original description', () => {
  const originals = collectPageImageAlts(
    root([image('=poster', 'Old\n"poster"'), image('stale'), image('00007')]),
    {},
  )
  const sheet = writeImageWorksheet(originals, 0)
  const cells: string[][] = []
  expect(
    visitSpreadsheetRows(sheet.replace(/\r\n/g, '\n'), (_line, row) => cells.push(row)),
  ).toBeUndefined()
  expect(cells[1]?.[0]).toBe('sigil:=poster')
  expect(cells[3]?.[0]).toBe('sigil:00007')
  cells[1]![1] = 'A photo of the sign\nnext to the door'
  cells[2]![1] = 'Old schedule'
  const edited = readImageWorksheet(writeTsvRows(cells))
  if (edited.error) throw new Error('Worksheet should parse')
  const current = collectPageImageAlts(
    root([image('=poster', 'Old\n"poster"'), image('stale', ''), image('00007')]),
    {},
  )
  const result = matchImageWorksheet(
    edited,
    new Map(current.map((row) => [row.id, row])),
    new Map(),
  )
  expect(result.changes).toEqual([
    { expected: current[0], text: 'A photo of the sign\nnext to the door' },
  ])
  expect(result.problems).toEqual([{ line: 5, id: 'stale', reason: 'changed' }])
})

it('matches two columns by ID without overwriting drafts or accepting duplicate and locked targets', () => {
  const images = collectPageImageAlts(
    root([image('a'), image('b', undefined, true), image('c'), image('d')]),
    {},
  )
  const parsed = readImageWorksheet(
    'Image ID\tNew description\na\tFirst\na\tSecond\nb\tLocked\nc\tOn sheet\nd\tValid\nmissing\tUnknown',
  )
  if (parsed.error) throw new Error('Two columns should parse')
  const drafts = new Map([['c', { expected: images[2]!, text: 'Keep this draft' }]])
  const result = matchImageWorksheet(parsed, new Map(images.map((row) => [row.id, row])), drafts)
  expect(result.changes).toEqual([{ expected: images[3], text: 'Valid' }])
  expect(result.problems.map(({ reason }) => reason)).toEqual([
    'duplicate',
    'duplicate',
    'locked',
    'draft',
    'unknown',
  ])
  expect(drafts.get('c')?.text).toBe('Keep this draft')
  expect(readImageWorksheet('a\t"unclosed')).toEqual({ error: 'quotes', line: 1 })
})
