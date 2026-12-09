import { expect, it, vi } from 'vitest'
import type { LinkPage } from '@cluion/sigil-core'
import { createPageLinkAction } from '../src/page-link-picker.js'

it('關閉選擇器會中止來源，較晚回來的舊結果不會覆蓋新清單', async () => {
  const mount = document.createElement('div')
  mount.className = 'sigil-sdk'
  document.body.append(mount)
  const owner = new AbortController()
  const signals: AbortSignal[] = []
  const complete: ((result: LinkPage[]) => void)[] = []
  const onPick = vi.fn()
  const button = createPageLinkAction(
    document,
    {
      list(signal) {
        signals.push(signal)
        return new Promise<LinkPage[]>((resolve) => complete.push(resolve))
      },
    },
    undefined,
    owner.signal,
    onPick,
  )
  mount.append(button)
  try {
    expect(signals).toHaveLength(0)
    button.click()
    expect(mount.querySelector('[role=status]')?.textContent).toContain('正在載入')
    mount.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }))
    expect(signals[0]?.aborted).toBe(true)
    expect(mount.querySelector('dialog')).toBeNull()
    expect(document.activeElement).toBe(button)

    button.click()
    complete[1]!([{ title: '目前結果', url: '/current' }])
    await Promise.resolve()
    complete[0]!([{ title: '較舊結果', url: '/stale' }])
    await Promise.resolve()
    const option = mount.querySelector<HTMLButtonElement>('dialog li button')!
    expect(option.textContent).toContain('目前結果')
    option.click()
    expect(onPick).toHaveBeenCalledExactlyOnceWith('/current')
    expect(signals[1]?.aborted).toBe(true)
  } finally {
    owner.abort()
    mount.remove()
  }
})
