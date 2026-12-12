import type { ComponentNode, ResponsiveDevice } from './types.js'

export const DEVICES: readonly ResponsiveDevice[] = ['desktop', 'tablet', 'mobile']

export interface LayerVisibilityEdit {
  /** Explicitly change the global override while retaining individual device settings. */
  hidden?: boolean
  devices?: Partial<Record<ResponsiveDevice, boolean>>
}

/** 全域隱藏優先，各裝置的隱藏設定互不繼承。 */
export function isHiddenOnDevice(
  node: Pick<ComponentNode, 'hidden' | 'hiddenOn'>,
  device: ResponsiveDevice,
): boolean {
  return !!node.hidden || (Array.isArray(node.hiddenOn) && node.hiddenOn.includes(device))
}

/** Resolve authored visibility flags, or return undefined when the layer is already up to date. */
export function planLayerVisibility(
  node: Pick<ComponentNode, 'hidden' | 'hiddenOn'>,
  { hidden, devices }: LayerVisibilityEdit,
): { hidden: boolean; hiddenOn: ResponsiveDevice[] } | undefined {
  const authored = node.hiddenOn ?? []
  if (hidden !== undefined) {
    const hiddenOn = devices
      ? DEVICES.filter((device) =>
          Object.hasOwn(devices, device) ? !devices[device] : authored.includes(device),
        )
      : authored
    if (
      hidden === !!node.hidden &&
      DEVICES.every((device) => hiddenOn.includes(device) === authored.includes(device))
    )
      return
    return { hidden, hiddenOn }
  }
  if (!devices) return
  const hiddenOn = DEVICES.filter((device) =>
    Object.hasOwn(devices, device) ? !devices[device] : isHiddenOnDevice(node, device),
  )
  if (DEVICES.every((device) => hiddenOn.includes(device) === isHiddenOnDevice(node, device)))
    return
  return { hidden: false, hiddenOn }
}
