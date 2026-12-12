import { expect, it } from 'vitest'
import { createStylePresetDetails } from '../src/style-preset-details.js'

it('shows the saved order, priorities and literal values without activating authored content', () => {
  const detail = createStylePresetDetails(document)
  const values = {
    background: '#224466 !important',
    color: 'var(--ink)',
    'background-image': 'url(https://example.test/banner.png)',
    '--caption': '"<img src=x>"',
  }
  const { element } = detail
  detail.update('brand', values, '查看 4 項樣式')
  expect(element.querySelector('summary')!.textContent).toBe('查看 4 項樣式')
  expect(element.querySelector('dd')).toBeNull()
  element.open = true
  element.dispatchEvent(new Event('toggle'))
  expect(Array.from(element.querySelectorAll('dt'), (row) => row.textContent)).toEqual(
    Object.keys(values),
  )
  expect(Array.from(element.querySelectorAll('dd'), (row) => row.textContent)).toEqual(
    Object.values(values),
  )
  expect(element.querySelectorAll('.sigil-preset-swatch')).toHaveLength(1)
  expect(element.querySelector('img')).toBeNull()
  expect(element.querySelector<HTMLElement>('dd span')!.style.backgroundColor).toBeTruthy()

  detail.update('compact', { padding: '8px' }, '查看 1 項樣式')
  expect(element.open).toBe(true)
  expect(element.querySelector('dd')!.textContent).toBe('8px')
  expect(element.querySelector('.sigil-preset-swatch')).toBeNull()
  detail.update(undefined, undefined, '')
  expect(element.hidden).toBe(true)
  expect(element.open).toBe(false)
  expect(element.querySelector('dd')).toBeNull()
})
