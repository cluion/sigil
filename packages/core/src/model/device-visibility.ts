import type { ComponentNode, ResponsiveDevice } from './types.js'

export const DEVICES: readonly ResponsiveDevice[] = ['desktop', 'tablet', 'mobile']

/** 全域隱藏優先，各裝置的隱藏設定互不繼承。 */
export function isHiddenOnDevice(
  node: Pick<ComponentNode, 'hidden' | 'hiddenOn'>,
  device: ResponsiveDevice,
): boolean {
  return !!node.hidden || (Array.isArray(node.hiddenOn) && node.hiddenOn.includes(device))
}
