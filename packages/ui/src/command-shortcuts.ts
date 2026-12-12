import { matchShortcut, type CommandDefinition, type CommandRegistry } from '@cluion/sigil-core'

type ShortcutError = { kind: 'invalid' | 'reserved' } | { kind: 'conflict'; id: string }
type ShortcutResult = { ok: true; persistent: boolean } | { ok: false; error: ShortcutError }

const customChord = /^mod\+alt\+(?:shift\+)?[a-z]$/
const browserChords = new Set(['mod+alt+i', 'mod+alt+j', 'mod+alt+c'])
const fixedCommands = new Set(['command-palette', 'open-pinned-commands', 'keyboard-shortcuts'])

function canonicalShortcut(shortcut: string): string {
  const parts = shortcut
    .toLowerCase()
    .split('+')
    .map((part) => part.trim())
  const key = parts.pop()
  const modifiers = new Set(parts.map((part) => (/^(cmd|meta|ctrl)$/.test(part) ? 'mod' : part)))
  return [...['mod', 'alt', 'shift'].filter((part) => modifiers.has(part)), key].join('+')
}

export function readCustomCommandShortcut(event: KeyboardEvent): string | undefined {
  if (!(event.ctrlKey || event.metaKey) || !event.altKey || event.getModifierState?.('AltGraph'))
    return
  const key = event.key.toLowerCase()
  const letter = /^[a-z]$/.test(key)
    ? key
    : event.metaKey && /^Key[A-Z]$/.test(event.code)
      ? event.code.slice(-1).toLowerCase()
      : undefined
  if (letter) return ['mod', 'alt', ...(event.shiftKey ? ['shift'] : []), letter].join('+')
}

/** Add workspace-local alternatives without mutating the host's command definitions. */
export function createCommandShortcuts(
  commands: Map<string, CommandDefinition>,
  view: Window | null,
  scope: string | false,
  onExternalChange: () => void,
) {
  const defaults = new Map<string, CommandDefinition['shortcut']>()
  const defaultOwners = new Map<string, string>()
  for (const [id, command] of commands) {
    const shortcuts = command.shortcut
    defaults.set(id, shortcuts)
    commands.set(id, { ...command })
    for (const chord of Array.isArray(shortcuts) ? shortcuts : shortcuts ? [shortcuts] : []) {
      const key = canonicalShortcut(chord)
      if (!defaultOwners.has(key)) defaultOwners.set(key, id)
    }
  }

  const prefix =
    scope === false ? undefined : 'sigil:command-shortcut:' + JSON.stringify(scope) + ':'
  let storage: Storage | undefined
  try {
    if (prefix) storage = view?.localStorage
  } catch {
    // An embedded workspace may only have access to session preferences.
  }
  let assigned = new Map<string, string>()

  function canAssign(id: string): boolean {
    return defaults.has(id) && !fixedCommands.has(id)
  }

  function check(id: string, key: string, values = assigned): ShortcutError | undefined {
    if (!canAssign(id) || !customChord.test(key)) return { kind: 'invalid' }
    if (browserChords.has(key)) return { kind: 'reserved' }
    const owner = defaultOwners.get(key)
    if (owner) return { kind: 'conflict', id: owner }
    for (const [other, chord] of values)
      if (other !== id && chord === key) return { kind: 'conflict', id: other }
  }

  function apply(id: string) {
    const command = commands.get(id)!
    const shortcut = defaults.get(id)
    const key = assigned.get(id)
    const choices = Array.isArray(shortcut) ? shortcut : shortcut ? [shortcut] : []
    // The preferred key appears first in the command palette while all existing keys still work.
    command.shortcut = key ? [key, ...choices] : shortcut
  }

  function load() {
    if (!storage || !prefix) return false
    const next = new Map<string, string>()
    try {
      for (const id of defaults.keys()) {
        const key = storage.getItem(prefix + id)
        if (key && !check(id, key, next)) next.set(id, key)
      }
    } catch {
      storage = undefined
      return false
    }
    const changed = new Set([...assigned.keys(), ...next.keys()])
    assigned = next
    for (const id of changed) apply(id)
    return true
  }

  function onStorage(event: StorageEvent) {
    if (
      !prefix ||
      event.storageArea !== storage ||
      (event.key !== null && !event.key.startsWith(prefix))
    )
      return
    if (load()) onExternalChange()
  }

  function matchesAssignment(id: string, event: KeyboardEvent): boolean {
    const key = assigned.get(id)
    return !!key && matchShortcut(key, event)
  }

  load()
  if (storage) view?.addEventListener('storage', onStorage)
  return {
    track(
      registry: CommandRegistry,
      allowsCustomShortcut: (event: KeyboardEvent) => boolean,
    ): CommandRegistry {
      return {
        ...registry,
        match(event, context) {
          const command = registry.match(event, context)
          if (
            command &&
            matchesAssignment(command.id, event) &&
            (event.repeat || event.getModifierState?.('AltGraph') || !allowsCustomShortcut(event))
          )
            return undefined
          return command
        },
      }
    },
    matchesAssignment,
    canAssign,
    check,
    get: (id: string) => assigned.get(id),
    set(id: string, key?: string): ShortcutResult {
      load()
      const error = key === undefined ? undefined : check(id, key)
      if (!canAssign(id)) return { ok: false, error: { kind: 'invalid' } }
      if (error) return { ok: false, error }
      if (key === undefined) assigned.delete(id)
      else assigned.set(id, key)
      if (storage && prefix) {
        try {
          if (key === undefined) storage.removeItem(prefix + id)
          else storage.setItem(prefix + id, key)
        } catch {
          storage = undefined
        }
      }
      apply(id)
      return { ok: true, persistent: !!storage }
    },
    destroy() {
      view?.removeEventListener('storage', onStorage)
    },
  }
}
