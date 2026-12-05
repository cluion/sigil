import type { ComponentNode } from './types.js'
import { DEVICES } from './device-visibility.js'

export function assertContentsSource(
  value: unknown,
): asserts value is NonNullable<ComponentNode['contentsSource']> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new TypeError('Invalid contentsSource')
  const source = value as Record<string, unknown>
  const labels = source.labels
  if (
    Object.keys(source).some(
      (key) => !['headingId', 'labels', 'custom', 'fragment', 'indent'].includes(key),
    ) ||
    typeof source.headingId !== 'string' ||
    !source.headingId ||
    !labels ||
    typeof labels !== 'object' ||
    Array.isArray(labels) ||
    !Object.keys(labels).length ||
    Object.entries(labels).some(
      ([key, text]) => !DEVICES.some((device) => device === key) || typeof text !== 'string',
    ) ||
    ('custom' in source && typeof source.custom !== 'boolean') ||
    ('indent' in source &&
      (typeof source.indent !== 'number' ||
        !Number.isInteger(source.indent) ||
        source.indent < 0 ||
        source.indent > 3)) ||
    ('fragment' in source &&
      (typeof source.fragment !== 'string' || !source.fragment.startsWith('#')))
  )
    throw new TypeError('Invalid contentsSource')
}
