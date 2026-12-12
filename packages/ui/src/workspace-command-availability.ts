import type { CommandContext, CommandDefinition, ReactiveI18n } from '@cluion/sigil-core'
import type { CommandPaletteItem } from './command-palette.js'
import { uiText } from './i18n.js'

const needsSelection = [
  '先在畫布或圖層選取元件。',
  'Select a component on the canvas or in Layers.',
] as const

const labels = {
  undo: ['目前沒有可復原的編輯。', 'There are no edits to undo.'],
  redo: ['先復原一筆編輯，才有項目可重做。', 'Undo an edit first to make it available to redo.'],
  copy: ['先在畫布或圖層選取要複製的元件。', 'Select a component on the canvas or in Layers.'],
  paste: [
    '選取可以放入剪貼簿元件的位置。',
    'Select a location that can contain the copied component.',
  ],
  'paste-empty': ['先在編輯器複製一個元件。', 'Copy a component in the editor first.'],
  'find-content-field': needsSelection,
  'find-style-field': needsSelection,
  'edit-component-classes': [
    '先選取未鎖定且不在鎖定容器內的元件。',
    'Select an unlocked component outside locked containers.',
  ],
  'compare-device-declarations': [
    '選取有裝置專屬樣式的元件。',
    'Select a component with device-specific styles.',
  ],
  'edit-data-table': [
    '選取可編輯的表格或其中的儲存格。',
    'Select an editable table or one of its cells.',
  ],
  'group-components': [
    '選取未鎖定的元件，並確認同一容器內有可一起分組的元件。',
    'Select an unlocked component with other components it can group with in the same container.',
  ],
  'reorder-children': [
    '選取包含多個可重新排序元件的容器。',
    'Select a container with multiple components that can be reordered.',
  ],
  'resize-image': ['選取畫布上可編輯的圖片。', 'Select an editable image on the canvas.'],
} as const

/** Availability metadata for the workspace palette. Only include blocked commands with a recovery hint. */
export function workspaceCommandPaletteState(
  command: CommandDefinition,
  context: CommandContext,
  options: { i18n?: ReactiveI18n; hostCommand?: boolean } = {},
): Pick<CommandPaletteItem, 'disabled' | 'unavailableReason'> | undefined {
  try {
    if (command.when?.(context) !== false) return {}
    let reason = command.paletteUnavailableReason
    if (typeof reason === 'function') reason = reason(context)
    if (reason === undefined && !options.hostCommand) {
      const id = command.id === 'paste' && !context.clipboard.get() ? 'paste-empty' : command.id
      if (Object.hasOwn(labels, id)) {
        const key = id as keyof typeof labels
        const language = /^en(?:-|$)/i.test(options.i18n?.getLocale() ?? '') ? 1 : 0
        reason = uiText(options.i18n, 'command_palette.prerequisite_' + key, labels[key][language])
      }
    }
    const unavailableReason = reason?.trim()
    if (unavailableReason) return { disabled: true, unavailableReason }
  } catch {
    // A host command can depend on state that is unavailable to the palette.
  }
}
