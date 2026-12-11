import {
  createCommandRegistry,
  createEngine,
  type CommandContext,
  type CommandDefinition,
} from '@cluion/sigil-core'
import { afterEach, expect, it, vi } from 'vitest'
import { createCommandShortcuts } from '../src/command-shortcuts.js'

const engine = createEngine({ doc: { version: 1, root: { id: 'page', type: 'section' } } })
const context: CommandContext = {
  engine,
  getDoc: engine.toJSON,
  clipboard: { get: () => null, set() {} },
}
const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  window.localStorage.clear()
})

function fixture(scope: string | false, allowsShortcut = () => true) {
  const replay: CommandDefinition = { id: 'replay', shortcut: 'alt+f8', run() {} }
  const defaults: CommandDefinition[] = [
    replay,
    { id: 'jump', shortcut: 'Alt+Ctrl+W', when: () => false, run() {} },
    { id: 'inspect', run() {} },
  ]
  const commands = new Map(defaults.map((command) => [command.id, command]))
  const prefs = createCommandShortcuts(commands, window, scope, () => {})
  cleanups.push(prefs.destroy)
  const registry = prefs.track(createCommandRegistry([...commands.values()]), allowsShortcut)
  return { prefs, registry, replay }
}

function chord(key: string, extras: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { ctrlKey: true, altKey: true, key, ...extras })
  // happy-dom reports Alt as AltGraph, even when they are independent on a real keyboard.
  vi.spyOn(event, 'getModifierState').mockImplementation(
    (name) => name === 'AltGraph' && !!extras.modifierAltGraph,
  )
  return event
}

it('does not replace host bindings or accept keys already in use by unavailable commands', () => {
  const { prefs, registry, replay } = fixture(false)
  expect(prefs.set('replay', 'mod+alt+w')).toEqual({
    ok: false,
    error: { kind: 'conflict', id: 'jump' },
  })
  expect(prefs.set('replay', 'mod+alt+i')).toEqual({ ok: false, error: { kind: 'reserved' } })
  expect(prefs.set('replay', 'mod+alt+y')).toEqual({ ok: true, persistent: false })
  expect(prefs.set('inspect', 'mod+alt+y')).toEqual({
    ok: false,
    error: { kind: 'conflict', id: 'replay' },
  })
  expect(registry.match(chord('y'), context)?.id).toBe('replay')
  expect(registry.match(chord('y', { repeat: true }), context)).toBeUndefined()
  expect(registry.match(chord('y', { modifierAltGraph: true }), context)).toBeUndefined()
  expect(
    registry.match(new KeyboardEvent('keydown', { altKey: true, key: 'F8' }), context)?.id,
  ).toBe('replay')
  expect(replay.shortcut).toBe('alt+f8')
  expect(fixture(false).prefs.get('replay')).toBeUndefined()
})

it('retains preferences only in the same scope and matches them only inside the editing workspace', () => {
  const { prefs } = fixture('first')
  expect(prefs.set('inspect', 'mod+alt+shift+y')).toEqual({ ok: true, persistent: true })
  const key = chord('Y', { shiftKey: true })
  expect(fixture('first').registry.match(key, context)?.id).toBe('inspect')
  expect(fixture('first', () => false).registry.match(key, context)).toBeUndefined()
  expect(fixture('second').registry.match(key, context)).toBeUndefined()
  expect(fixture('first').prefs.set('inspect')).toMatchObject({ ok: true })
  expect(fixture('first').registry.match(key, context)).toBeUndefined()
})
