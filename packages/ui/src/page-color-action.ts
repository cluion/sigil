import type { CommandContext, CommandRegistry } from '@cluion/sigil-core'
import type { PageColorFieldAction } from './color-field.js'
import { openPageColorDialog, type PageColorDialogOptions } from './page-color-dialog.js'

/** @inline */
interface PageColorEntry {
  initialColor: string
  trigger: HTMLButtonElement
}

export function createPageColorAction(options: () => PageColorDialogOptions) {
  let dialog: ReturnType<typeof openPageColorDialog> | undefined
  return {
    run({ pageColor }: CommandContext & { pageColor?: PageColorEntry }) {
      if (dialog) return
      const opts = options()
      const property =
        pageColor?.trigger.closest<HTMLElement>('[data-color-property]')?.dataset.colorProperty
      const focused = opts.mount.ownerDocument.activeElement
      const opener =
        pageColor?.trigger ??
        opts.trigger ??
        (focused instanceof HTMLElement && opts.mount.contains(focused) ? focused : undefined)
      dialog = openPageColorDialog({
        ...opts,
        initialColor: pageColor?.initialColor ?? opts.initialColor,
        trigger: opener,
        getTrigger() {
          if (
            opener?.isConnected &&
            !opener.matches(':disabled') &&
            !opener.closest('[hidden], [inert]')
          )
            return opener
          if (property === 'color' || property === 'background-color') {
            const toggle = opts.mount.querySelector<HTMLButtonElement>(
              '[data-color-property="' + property + '"] .sigil-color-palette-toggle',
            )
            if (toggle && !toggle.closest('[hidden], [inert]')) return toggle
          }
          return opts.getTrigger?.() ?? opts.trigger
        },
        onClose(changed) {
          dialog = undefined
          opts.onClose?.(changed)
        },
      })
    },
    field(
      registry: CommandRegistry,
      context: () => CommandContext,
      onError: () => void,
    ): PageColorFieldAction {
      return {
        available() {
          const command = registry.get('page-color-replace')
          try {
            return !!command && (command.when?.(context()) ?? true)
          } catch {
            return false
          }
        },
        open(initialColor, trigger) {
          const ctx = { ...context(), pageColor: { initialColor, trigger } }
          void registry.run('page-color-replace', ctx).catch(onError)
        },
      }
    },
    close() {
      dialog?.close()
    },
  }
}
