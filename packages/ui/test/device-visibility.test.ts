import { createEngine, createI18n, findNode, type ResponsiveDevice } from '@cluion/sigil-core'
import { afterEach, describe, expect, it } from 'vitest'
import { createInspector } from '../src/inspector.js'
import { createPropsPanel } from '../src/props.js'

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

function open(host: 'Studio' | 'SDK') {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [
          {
            id: 'card',
            type: 'section',
            style: { display: 'grid' },
            responsiveStyles: { tablet: { display: 'flex' } },
          },
        ],
      },
    },
  })
  const mount = document.createElement('div')
  document.body.append(mount)
  const i18n = createI18n({ zh: {}, en: {} })
  const panel = (host === 'Studio' ? createInspector : createPropsPanel)(engine, mount, { i18n })
  engine.select('card')
  if (host === 'Studio')
    Array.from(mount.querySelectorAll<HTMLButtonElement>('[role=tab]'))
      .find((el) => el.textContent === '樣式')!
      .click()
  const field = () => mount.querySelector('fieldset[data-visibility-node]')!
  const input = (device: ResponsiveDevice) =>
    field().querySelector<HTMLInputElement>(`[data-visibility-device="${device}"]`)!
  const status = () => field().querySelector<HTMLElement>('[role=status]')!
  const card = () => findNode(engine.getTree(), 'card')!
  cleanups.push(() => {
    panel.destroy()
    engine.destroy()
    mount.remove()
  })
  return { engine, panel, i18n, field, input, status, card }
}

describe.each(['Studio', 'SDK'] as const)('%s 裝置顯示', (host) => {
  it('保留同一個勾選框與焦點，各裝置可獨立設定並逐步復原與重做', () => {
    const { engine, input, card, field, i18n, panel } = open(host)
    expect(field().querySelector('legend')?.textContent).toBe('裝置顯示')
    const mobile = input('mobile')
    mobile.focus()
    mobile.click()
    expect(input('mobile')).toBe(mobile)
    expect(document.activeElement).toBe(mobile)
    expect(card().hiddenOn).toEqual(['mobile'])
    input('tablet').click()
    expect(card().hiddenOn).toEqual(['tablet', 'mobile'])
    expect(card().style?.display).toBe('grid')
    expect(card().responsiveStyles?.tablet?.display).toBe('flex')
    engine.undo()
    expect(input('tablet').checked).toBe(true)
    expect(input('mobile').checked).toBe(false)
    expect(document.activeElement).toBe(input('mobile'))
    engine.undo()
    expect(input('mobile').checked).toBe(true)
    engine.redo()
    expect(card().hiddenOn).toEqual(['mobile'])
    panel.setDevice('tablet')
    i18n.setLocale('en')
    expect(document.activeElement).toBe(input('mobile'))
    expect(field().querySelector('legend')?.textContent).toBe('Device visibility')
    expect(input('mobile').parentElement?.textContent).toBe('Mobile')
    expect(engine.getSelection()).toBe('card')
    input('mobile').click()
    expect(card().hiddenOn).toBeUndefined()
  })

  it('即時解釋祖先、屬性與樣式限制，且保護鎖定與已離開的選取', () => {
    const { engine, input, status, card } = open(host)
    expect(status().hidden).toBe(true)
    engine.update('page', { hiddenOn: ['tablet'] })
    expect(status().textContent).toContain('平板')
    expect(status().textContent).not.toContain('手機')
    expect(input('tablet').checked).toBe(true)
    engine.update('card', { responsiveStyles: { mobile: { display: 'none' } } })
    expect(status().textContent).toContain('手機')
    engine.update('card', { attributes: { style: 'display:none !important' } })
    expect(status().textContent).toContain('桌面')
    engine.update('card', { removeAttributes: ['style'] })
    expect(status().textContent).not.toContain('桌面')
    engine.update('page', { attributes: { HIDDEN: '' } })
    expect(status().textContent).toContain('桌面')
    engine.update('page', { removeAttributes: ['HIDDEN'], hiddenOn: [], locked: true })
    const mobile = input('mobile')
    expect(mobile.disabled).toBe(true)
    mobile.checked = false
    mobile.dispatchEvent(new Event('change'))
    expect(card().hiddenOn).toBeUndefined()
    expect(mobile.checked).toBe(true)
    engine.update('page', { locked: false })
    expect(mobile.disabled).toBe(false)
    engine.select('page')
    mobile.click()
    expect(card().hiddenOn).toBeUndefined()
  })
})
