import type { Engine } from '@cluion/sigil-core'
import { canEditNativeInputSettings } from './native-input-settings.js'
import type { NativeFormControl } from './preview-form-validation.js'
import { canEditRadioGroupSettings } from './radio-group-settings.js'
import { canEditSelectSettings } from './select-option-editor.js'

export function canEditFormFieldSettings(engine: Engine, id: string, control: NativeFormControl) {
  if (control.localName === 'select') return canEditSelectSettings(engine, id)
  if (control.localName === 'input' && control.type === 'radio')
    return canEditRadioGroupSettings(engine, id)
  return canEditNativeInputSettings(engine, id)
}

export function formFieldSettingsButton(
  container: HTMLElement,
  settings: 'field' | 'submission' | 'submit-button' = 'field',
) {
  const button = container.querySelector<HTMLButtonElement>(
    settings === 'submission'
      ? 'button[data-form-submission-for]:enabled'
      : settings === 'submit-button'
        ? 'button[data-submit-button-settings-for]:enabled'
        : 'button:is([data-native-input-settings-for],[data-select-options-for],[data-radio-group-settings-for]):enabled',
  )
  if (button && !button.closest('[hidden],[inert]')) return button
}
