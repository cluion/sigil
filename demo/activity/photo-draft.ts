import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { assertDocument, isRecord } from '../../examples/laravel/resources/js/document-validation'
import { photosById, photosForUrls, PhotoError } from './local-photos'

// The persisted source stays a valid single URL until its IndexedDB photo is restored.
const localSourcePlaceholder = '/placeholder.svg'

interface PhotoSlot {
  node: ComponentNode
  key: 'src' | 'srcset'
}

function* photoSlots(node: ComponentNode): Generator<PhotoSlot> {
  if (node.type === 'image') yield { node, key: 'src' }
  else if (node.tagName === 'source' && node.attributes?.['data-mobile-image'] === 'v1')
    yield { node, key: 'srcset' }
  for (const child of node.children ?? []) yield* photoSlots(child)
}

export async function encodeDraft(doc: SigilDoc): Promise<string> {
  // The snapshot passed to this adapter is detached from the editor and its export document.
  const local = Array.from(photoSlots(doc.root)).filter(({ node, key }) =>
    node.attributes?.[key]?.startsWith('data:'),
  )
  if (!local.length) {
    assertDocument(doc)
    return JSON.stringify(doc)
  }
  const stored = await photosForUrls(local.map(({ node, key }) => node.attributes![key]!))
  const byUrl = new Map(stored.map((photo) => [photo.url, photo.id]))
  const photoRefs: [string, string][] = []
  const hasMobile = local.some(({ key }) => key === 'srcset')
  for (const { node, key } of local) {
    const photoId = byUrl.get(node.attributes![key]!)
    if (!photoId) throw new PhotoError('請從素材庫加入裝置照片後再存檔，本機原稿已保留。')
    // Duplicated components may share the same attributes in the snapshot.
    const attributes = { ...node.attributes }
    if (key === 'src') delete attributes.src
    else attributes.srcset = localSourcePlaceholder
    node.attributes = attributes
    photoRefs.push([node.id, photoId])
  }
  assertDocument(doc)
  return JSON.stringify({
    format: hasMobile ? 'workshop-photos-v2' : 'workshop-photos-v1',
    doc,
    photoRefs,
  })
}

export async function decodeDraft(saved: string): Promise<SigilDoc> {
  const input: unknown = JSON.parse(saved)
  if (
    !isRecord(input) ||
    (input.format !== 'workshop-photos-v1' && input.format !== 'workshop-photos-v2')
  ) {
    assertDocument(input)
    return input
  }
  const { doc, photoRefs } = input
  assertDocument(doc)
  if (
    Object.keys(input).some((key) => !['format', 'doc', 'photoRefs'].includes(key)) ||
    !Array.isArray(photoRefs) ||
    photoRefs.length > 5000
  )
    throw new Error('Invalid local photo references')
  if (!photoRefs.length) return doc
  const slots = new Map(Array.from(photoSlots(doc.root), (slot) => [slot.node.id, slot]))
  const targets = new Map<PhotoSlot, string>()
  for (const ref of photoRefs) {
    if (
      !Array.isArray(ref) ||
      ref.length !== 2 ||
      typeof ref[0] !== 'string' ||
      typeof ref[1] !== 'string'
    )
      throw new Error('Invalid local photo reference')
    const slot = slots.get(ref[0])
    if (!slot || !slot.node.attributes || targets.has(slot))
      throw new Error('Invalid photo destination')
    const attributes = slot.node.attributes
    if (
      slot.key === 'src'
        ? 'src' in attributes
        : input.format !== 'workshop-photos-v2' || attributes.srcset !== localSourcePlaceholder
    )
      throw new Error('Invalid photo destination')
    targets.set(slot, ref[1])
  }
  const available = await photosById([...targets.values()])
  const byId = new Map(available.map((photo) => [photo.id, photo.url]))
  for (const [{ node, key }, id] of targets) node.attributes![key] = byId.get(id)!
  return doc
}
