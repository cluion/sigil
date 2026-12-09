import { describe, expect, it } from 'vitest'
import { inspectReorderSelection, moveReorderSelection } from '../src/reorder-selection.js'

const order = Object.freeze(['intro', 'left', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'right', 'outro'])
const locks = new Set(['left', 'right'])
const ids = (...values: string[]) => new Set(values)

describe('多項子元件排列', () => {
  it('往前或往後一項時，各選取區塊越過一個鄰項，卡在邊界的區塊保持原位', () => {
    const chosen = ids('f', 'd', 'b', 'a')
    expect(inspectReorderSelection(order, chosen, locks)).toEqual({
      first: 2,
      last: 7,
      min: 2,
      max: 5,
      canEarlier: true,
      canLater: true,
      canFirst: true,
      canLast: true,
    })
    expect(moveReorderSelection(order, chosen, locks, 'earlier')).toEqual([
      'intro',
      'left',
      'a',
      'b',
      'd',
      'c',
      'f',
      'e',
      'g',
      'right',
      'outro',
    ])
    expect(moveReorderSelection(order, chosen, locks, 'later')).toEqual([
      'intro',
      'left',
      'c',
      'a',
      'b',
      'e',
      'd',
      'g',
      'f',
      'right',
      'outro',
    ])
    expect(moveReorderSelection(order, ids('g', 'c'), locks, 'later')).toEqual([
      'intro',
      'left',
      'a',
      'b',
      'd',
      'c',
      'e',
      'f',
      'g',
      'right',
      'outro',
    ])
  })

  it('開頭、結尾與絕對名次將所選收攏，維持目前順序及固定項', () => {
    const chosen = ids('f', 'b', 'd')
    for (const [move, middle] of [
      ['first', ['b', 'd', 'f', 'a', 'c', 'e', 'g']],
      ['last', ['a', 'c', 'e', 'g', 'b', 'd', 'f']],
      [3, ['a', 'b', 'd', 'f', 'c', 'e', 'g']],
      [4, ['a', 'c', 'b', 'd', 'f', 'e', 'g']],
    ] as const) {
      expect(moveReorderSelection(order, chosen, locks, move)).toEqual([
        'intro',
        'left',
        ...middle,
        'right',
        'outro',
      ])
    }
    const localDraft = moveReorderSelection(order, ids('f'), locks, 'first')!
    expect(moveReorderSelection(localDraft, chosen, locks, 'first')!.slice(2, 5)).toEqual([
      'f',
      'b',
      'd',
    ])
  })

  it('反轉所選項目時只交換它們所在的位置', () => {
    expect(moveReorderSelection(order, ids('f', 'b'), locks, 'reverse')).toEqual([
      'intro',
      'left',
      'a',
      'f',
      'c',
      'd',
      'e',
      'b',
      'g',
      'right',
      'outro',
    ])
    const chosen = ids('f', 'a', 'g', 'c', 'b', 'e', 'd')
    expect(moveReorderSelection(order, chosen, locks, 'reverse')).toEqual([
      'intro',
      'left',
      'g',
      'f',
      'e',
      'd',
      'c',
      'b',
      'a',
      'right',
      'outro',
    ])
    expect(moveReorderSelection(order, ids('a'), locks, 'reverse')).toBeUndefined()
    expect(moveReorderSelection(order, ids('a', 'outro'), locks, 'reverse')).toBeUndefined()
  })

  it('分辨原位、鎖定、失效選取與超出邊界的目的位置', () => {
    const chosen = ids('a', 'b', 'c')
    const bounds = inspectReorderSelection(order, chosen, locks)
    expect(bounds).toMatchObject({ min: 2, max: 6, canEarlier: false, canLater: true })
    for (const move of ['first', 'earlier', 2, 1, 7, 2.5, NaN, Infinity] as const)
      expect(moveReorderSelection(order, chosen, locks, move)).toBeUndefined()
    for (const selection of [
      ids(),
      ids('left'),
      ids('a', 'right'),
      ids('b', 'missing'),
      ids('a', 'intro'),
    ]) {
      expect(inspectReorderSelection(order, selection, locks)).toBeUndefined()
      expect(moveReorderSelection(order, selection, locks, 'last')).toBeUndefined()
    }
    expect(moveReorderSelection([...order, 'a'], chosen, locks, 'last')).toBeUndefined()
    expect(moveReorderSelection(order, chosen, ids('missing'), 'last')).toBeUndefined()
    expect(inspectReorderSelection(order, ids('g'), locks)).toMatchObject({
      canEarlier: true,
      canLater: false,
      canLast: false,
    })
    expect(moveReorderSelection(order, ids('g'), locks, 'later')).toBeUndefined()
    expect(inspectReorderSelection(order, ids('intro'), locks)).toMatchObject({
      min: 0,
      max: 0,
      canEarlier: false,
      canLater: false,
    })
  })

  it('可一次將大型清單中不相鄰的項目移到尾端', () => {
    const list = Array.from({ length: 5000 }, (_, i) => String(i))
    const chosen = new Set(list.filter((_, i) => i % 2 === 0))
    const next = moveReorderSelection(list, chosen, ids(), 'last')!
    expect(next).toEqual([...list.filter((id) => !chosen.has(id)), ...chosen])
    expect(moveReorderSelection(next, chosen, ids(), 'last')).toBeUndefined()
  })
})
