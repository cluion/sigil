import { createI18n } from '@cluion/sigil-core'
import { expect, it } from 'vitest'
import { createPreviewFormComparison } from '../src/preview-form-comparison.js'

it('keeps separate baselines for each form and clears them when the document changes', () => {
  const i18n = createI18n({ zh: {}, en: {} }, 'en')
  const comparison = createPreviewFormComparison(document, i18n)
  const save = comparison.el.querySelector('button')!
  const details = comparison.el.querySelector('details')!
  const firstRoute = {
    method: 'post',
    encoding: 'application/x-www-form-urlencoded',
    skipValidation: false,
  } as const

  comparison.show('morning-form', [{ name: 'email' }], firstRoute)
  save.click()
  comparison.close()
  comparison.show('evening-form', [{ name: 'note' }], firstRoute)
  expect(details.hidden).toBe(true)
  save.click()
  comparison.close()

  comparison.show('morning-form', [{ name: 'email' }, { name: 'email' }], firstRoute)
  expect(details.hidden).toBe(false)
  details.open = true
  details.dispatchEvent(new Event('toggle'))
  expect([...details.querySelectorAll('tbody tr')].map((row) => row.textContent)).toEqual([
    'Field · email12',
  ])
  comparison.close()
  comparison.clearBaselines()
  comparison.show('morning-form', [{ name: 'email' }], firstRoute)
  expect(details.hidden).toBe(true)
  expect(save.textContent).toBe('Set comparison baseline')
})
