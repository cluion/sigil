import {
  findComponentPath,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { acceptsFlowComponents } from './flow-container.js'
import { uiText } from './i18n.js'
import { attribute } from './link-destination.js'
import {
  nativeFormControlLabel,
  nativeFormControls,
  type NativeFormControl,
} from './preview-form-validation.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'
import { readReorderScope } from './reorder-children.js'
import { openReorderDialog } from './reorder-dialog.js'
import { selectionPathLabel } from './selection-path.js'

type RichText = Pick<RichTextResolver, 'supports'>
const nonFields = new Set(['hidden', 'image', 'button', 'reset', 'submit'])

function readFieldGroups(
  root: ComponentNode,
  formId: string,
  frame: HTMLIFrameElement,
  richText?: RichText,
) {
  const groups = new Map<ComponentNode, ReadonlyMap<string, string>>()
  const form = findComponentPath(root, formId).at(-1)
  const doc = frame.contentDocument
  const rendered = doc?.querySelector<HTMLFormElement>(
    `form[data-sigil-id="${CSS.escape(formId)}"]`,
  )
  if (
    !doc ||
    !form ||
    form.tagName?.toLowerCase() !== 'form' ||
    !rendered ||
    attribute(form, 'is') !== undefined
  )
    return groups

  const elements = new Map<string, Element>()
  const descendants = Element.prototype.querySelectorAll.call(
    rendered,
    '[data-sigil-id]',
  ) as NodeListOf<Element>
  for (const element of descendants) {
    const id = element.getAttribute('data-sigil-id')!
    elements.set(id, element)
  }
  const fieldsByElement = new Map<Element, NativeFormControl[]>()
  const radiosByName = new Map<string, number>()
  const controls = Element.prototype.querySelectorAll.call(
    rendered,
    'input,select,textarea,button',
  ) as NodeListOf<NativeFormControl>
  for (const control of controls) {
    for (
      let parent: Element | null = control;
      parent && parent !== rendered;
      parent = parent.parentElement
    ) {
      const members = fieldsByElement.get(parent)
      if (members) members.push(control)
      else fieldsByElement.set(parent, [control])
    }
  }
  for (const control of nativeFormControls(doc, rendered)) {
    if (control.type === 'radio')
      radiosByName.set(control.name, (radiosByName.get(control.name) ?? 0) + 1)
  }

  function protectedSubtree(node: ComponentNode): boolean {
    return !!(
      node.locked ||
      isOpaqueComponent(node, { richText }) ||
      node.tagName?.includes('-') ||
      node.tagName?.toLowerCase() === 'iframe' ||
      attribute(node, 'is') !== undefined ||
      node.children?.some(protectedSubtree)
    )
  }
  function labelFor(node: ComponentNode) {
    const owner = elements.get(node.id)
    const members = owner && fieldsByElement.get(owner)
    if (!owner || !members?.length || protectedSubtree(node)) return
    if (
      members.some(
        (field) =>
          field.form !== rendered ||
          field.localName === 'button' ||
          nonFields.has(field.type) ||
          !field.hasAttribute('data-sigil-id') ||
          Array.from(field.labels ?? []).some((label) => !owner.contains(label)),
      )
    )
      return
    const first = members[0]!
    if (first.type === 'radio') {
      if (
        owner.localName !== 'fieldset' ||
        !first.name ||
        radiosByName.get(first.name) !== members.length ||
        members.some((field) => field.type !== 'radio' || field.name !== first.name)
      )
        return
    } else if (
      members.length !== 1 ||
      (owner !== first && owner.localName !== 'label' && !acceptsFlowComponents(node, richText))
    )
      return
    return nativeFormControlLabel(first, first.type === 'radio') || first.name || ''
  }

  function visit(parent: ComponentNode) {
    if (!acceptsFlowComponents(parent, richText)) return
    if (parent !== form && parent.tagName?.toLowerCase() === 'form') return
    const fields = new Map<string, string>()
    const children = parent.children ?? []
    for (const child of children) {
      const label = labelFor(child)
      if (label !== undefined) fields.set(child.id, label)
      else {
        const element = elements.get(child.id)
        if (element && fieldsByElement.has(element)) visit(child)
      }
    }
    if (
      children.some(
        (child, index) => index > 0 && fields.has(child.id) && fields.has(children[index - 1]!.id),
      ) &&
      readReorderScope(root, parent.id, richText)
    ) {
      groups.set(parent, fields)
    }
  }
  visit(form)
  return groups
}

export function createFormFieldOrderButton(
  engine: Engine,
  formId: string,
  container: HTMLElement,
  frame: HTMLIFrameElement,
  i18n?: I18n,
  richText?: RichText,
) {
  if (!engine.reorderChildren) return
  const doc = container.ownerDocument
  const controls = doc.createElement('div')
  controls.className = 'sigil-field'
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const section = doc.createElement('select')
  section.className = 'sigil-input'
  section.style.cssText = 'min-width:0;max-width:100%;width:100%;min-height:44px'
  label.append(caption, section)
  const button = doc.createElement('button')
  button.className = 'sigil-btn'
  button.type = 'button'
  button.setAttribute('aria-haspopup', 'dialog')
  button.style.minHeight = '44px'
  activatePreviewButtonOnTap(button)
  controls.append(label, button)
  container.append(controls)
  let closeOrder: (() => void) | undefined
  let disposed = false
  function refresh() {
    if (disposed) return
    const root = engine.getTree()
    const groups = readFieldGroups(root, formId, frame, richText)
    const targets = [...groups.keys()]
    const current = section.value
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const english = /^en(?:-|$)/i.test(locale)
    caption.textContent = uiText(
      i18n,
      'form_fields.order_container',
      english ? 'Field container' : '欄位容器',
    )
    button.textContent = uiText(
      i18n,
      'reorder.form_title',
      english ? 'Reorder form fields' : '排列欄位',
    )
    const names = new Map<string, number>()
    section.replaceChildren(
      ...targets.map((target) => {
        const option = doc.createElement('option')
        const path = findComponentPath(root, target.id)
        const name = path
          .slice(path.findIndex(({ id }) => id === formId))
          .map((node) => selectionPathLabel(node, false, i18n, richText))
          .join(' › ')
        const count = (names.get(name) ?? 0) + 1
        names.set(name, count)
        option.value = target.id
        option.textContent = count === 1 ? name : `${name} · ${count}`
        return option
      }),
    )
    if (targets.some(({ id }) => id === current)) section.value = current
    else if (targets.some(({ id }) => id === formId)) section.value = formId
    controls.hidden = button.hidden = !targets.length
    label.hidden = targets.length <= 1
  }
  button.addEventListener('click', () => {
    if (disposed || closeOrder || engine.getSelection() !== formId) return
    const id = section.value
    let opened = true
    const close = openReorderDialog({
      engine,
      id,
      i18n,
      richText,
      canvasFrame: frame,
      trigger: button,
      formFields: {
        formId,
        read(root) {
          return [...readFieldGroups(root, formId, frame, richText)].find(
            ([parent]) => parent.id === id,
          )?.[1]
        },
      },
      onClose() {
        opened = false
        closeOrder = undefined
      },
    })
    if (opened) closeOrder = close
  })
  const stop = engine.subscribe((event) => {
    if (event.type === 'patch' || event.type === 'tree') queueMicrotask(refresh)
  })
  frame.addEventListener('load', refresh)
  refresh()
  return {
    refresh,
    destroy() {
      disposed = true
      stop()
      frame.removeEventListener('load', refresh)
      closeOrder?.()
      controls.remove()
    },
  }
}
