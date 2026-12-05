import {
  createId,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { createBlockPreviewFrame } from './block-preview-frame.js'
import type { BlockDef } from './blocks-panel.js'
import { uiText } from './i18n.js'

const labels = {
  devices: ['預覽裝置', 'Preview device'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  sample: ['依加入順序預覽區塊樣本。', 'Block samples in insertion order.'],
  single: ['區塊樣本', 'Block sample'],
  placeholder: ['「{name}」沒有可用的預覽', 'Preview unavailable for {name}'],
  unavailable: ['目前無法顯示版面預覽。', 'The layout preview is unavailable.'],
} as const

export function createBlockBatchPreview(options: {
  host: HTMLElement
  picked: readonly BlockDef[]
  device: ResponsiveDevice
  canvasFrame?: HTMLIFrameElement
  i18n?: I18n
  isCurrent(def: BlockDef): boolean
  isOpen(): boolean
  onDevice(device: ResponsiveDevice): void
}) {
  const { host, picked, canvasFrame, i18n, isCurrent, isOpen, onDevice } = options
  const doc = host.ownerDocument
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const language = /^en(?:-|$)/i.test(locale) ? 1 : 0
  const text = (key: keyof typeof labels) =>
    uiText(i18n, 'blocks.batch_preview_' + key, labels[key][language])
  const tools = doc.createElement('div')
  tools.className = 'sigil-block-batch-preview-tools'
  const devices = doc.createElement('div')
  devices.className = 'sigil-block-batch-preview-devices'
  devices.setAttribute('role', 'group')
  devices.setAttribute('aria-label', text('devices'))
  const hint = doc.createElement('small')
  hint.textContent = text(picked.length === 1 ? 'single' : 'sample')
  tools.append(devices, hint)
  const stage = doc.createElement('div')
  const buttons = new Map<ResponsiveDevice, HTMLButtonElement>()
  let device = options.device
  let frame: ReturnType<typeof createBlockPreviewFrame> | undefined

  function placeholder(def: BlockDef): ComponentNode {
    return {
      id: createId(),
      type: 'section',
      tagName: 'div',
      content: text('placeholder').replace('{name}', () => def.label),
      style: { padding: '16px', color: '#334155', background: '#f1f5f9' },
    }
  }

  function sample(def: BlockDef): ComponentNode {
    if (isOpen() && isCurrent(def) && def.preview) {
      try {
        const node = def.preview()
        if (isCurrent(def) && node && typeof node.type === 'string') return node
      } catch {
        return placeholder(def)
      }
    }
    return placeholder(def)
  }

  function unavailable() {
    frame?.destroy()
    frame = undefined
    const message = doc.createElement('p')
    message.setAttribute('role', 'status')
    message.textContent = text('unavailable')
    stage.replaceChildren(message)
    for (const button of buttons.values()) button.disabled = true
  }

  for (const next of ['desktop', 'tablet', 'mobile'] as const) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.textContent = text(next)
    button.setAttribute('aria-pressed', String(next === device))
    button.addEventListener('click', () => {
      if (!frame || next === device) return
      try {
        frame.setDevice(next)
      } catch {
        unavailable()
        return
      }
      buttons.get(device)?.setAttribute('aria-pressed', 'false')
      button.setAttribute('aria-pressed', 'true')
      device = next
      onDevice(next)
    })
    devices.append(button)
    buttons.set(next, button)
  }

  const children = picked.map(sample)
  if (!isOpen()) return
  host.replaceChildren(tools, stage)
  try {
    frame = createBlockPreviewFrame(
      stage,
      { id: createId(), type: 'section', children },
      {
        device,
        canvasFrame,
        i18n,
      },
    )
  } catch {
    unavailable()
  }
  return {
    destroy() {
      frame?.destroy()
      tools.remove()
      stage.remove()
    },
  }
}
