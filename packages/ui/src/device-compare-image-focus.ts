import type { ResponsiveDevice } from '@cluion/sigil-core'
import {
  createComparedStyleTrial,
  type CompareStyleTrialOptions,
} from './device-compare-style-trial.js'
import type { FocusPoint } from './image-crop-geometry.js'
import { supportsImageFraming } from './image-framing.js'

const declaration = ({ x, y }: FocusPoint) => `${x}% ${y}%`

export function createComparedImageFocusDraft(options: CompareStyleTrialOptions) {
  const trial = createComparedStyleTrial({
    ...options,
    property: 'object-position',
    supports: supportsImageFraming,
  })
  return {
    ...trial,
    stage(device: ResponsiveDevice, point: FocusPoint, read: () => FocusPoint | undefined) {
      if ([point.x, point.y].some((axis) => !Number.isFinite(axis) || axis < 0 || axis > 100))
        return 'rejected' as const
      return trial.stage(device, declaration(point), () => {
        const actual = read()
        return actual && declaration(actual)
      })
    },
  }
}
