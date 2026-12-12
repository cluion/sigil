import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { assertDocument, isRecord } from '../../examples/laravel/resources/js/document-validation'
import { localPhotoSize, photosById, photosForUrls, PhotoError, type Photo } from './local-photos'

// The persisted source stays a valid single URL until its IndexedDB photo is restored.
const localSourcePlaceholder = '/placeholder.svg'

interface PhotoSlot {
  node: ComponentNode
  key: 'src' | 'srcset'
}

type PhotoFormat = 'workshop-photos-v1' | 'workshop-photos-v2'
interface PhotoDraft {
  format: PhotoFormat
  doc: SigilDoc
  photoRefs: [string, string][]
}

export type DraftPayload = SigilDoc | PhotoDraft

function* photoSlots(node: ComponentNode): Generator<PhotoSlot> {
  if (node.type === 'image') yield { node, key: 'src' }
  else if (node.tagName === 'source' && node.attributes?.['data-mobile-image'] === 'v1')
    yield { node, key: 'srcset' }
  for (const child of node.children ?? []) yield* photoSlots(child)
}

function localPhotoSlots(doc: SigilDoc): PhotoSlot[] {
  return Array.from(photoSlots(doc.root)).filter(({ node, key }) =>
    node.attributes?.[key]?.startsWith('data:'),
  )
}

function stripLocalSource({ node, key }: PhotoSlot) {
  // Duplicated components may share the same attributes in the snapshot.
  const attributes = { ...node.attributes }
  if (key === 'src') delete attributes.src
  else attributes.srcset = localSourcePlaceholder
  node.attributes = attributes
}

/** Check the structure that will be stored after local photo URLs are replaced by references. */
export function assertDraftStructure(doc: SigilDoc): void {
  if (!localPhotoSlots(doc).length) return assertDocument(doc)
  const candidate = structuredClone(doc)
  for (const slot of localPhotoSlots(candidate)) {
    if (localPhotoSize(slot.node.attributes![slot.key]!) === undefined)
      throw new PhotoError('請從素材庫加入裝置照片後再存檔。')
    stripLocalSource(slot)
  }
  assertDocument(candidate)
}

export async function packDraft(
  doc: SigilDoc,
  maxPhotoDataLength = Infinity,
): Promise<{ draft: DraftPayload; photos: Photo[] }> {
  // The snapshot passed to this adapter is detached from the editor and its export document.
  const local = localPhotoSlots(doc)
  if (!local.length) {
    assertDocument(doc)
    return { draft: doc, photos: [] }
  }
  const urls = new Set(local.map(({ node, key }) => node.attributes![key]!))
  if (Array.from(urls).reduce((length, url) => length + url.length, 0) > maxPhotoDataLength)
    throw new PhotoError('這份草稿的裝置照片超出備份容量。')
  const stored = await photosForUrls([...urls])
  const byUrl = new Map(stored.map((photo) => [photo.url, photo.id]))
  const photoRefs: [string, string][] = []
  const hasResponsiveSource = local.some(({ key }) => key === 'srcset')
  for (const slot of local) {
    const { node, key } = slot
    const photoId = byUrl.get(node.attributes![key]!)
    if (!photoId) throw new PhotoError('請從素材庫加入裝置照片後再存檔，本機原稿已保留。')
    stripLocalSource(slot)
    photoRefs.push([node.id, photoId])
  }
  assertDocument(doc)
  const ids = new Set(photoRefs.map(([, id]) => id))
  return {
    draft: {
      format: hasResponsiveSource ? 'workshop-photos-v2' : 'workshop-photos-v1',
      doc,
      photoRefs,
    },
    photos: stored.filter((photo) => ids.has(photo.id)),
  }
}

export async function encodeDraft(doc: SigilDoc): Promise<string> {
  return JSON.stringify((await packDraft(doc)).draft)
}

export function encodePlainDraft(doc: SigilDoc): string | undefined {
  if (localPhotoSlots(doc).length) return
  assertDocument(doc)
  return JSON.stringify(doc)
}

function parseDraft(input: unknown): {
  doc: SigilDoc
  photos?: { format: PhotoFormat; photoRefs: unknown[] }
} {
  if (
    !isRecord(input) ||
    (input.format !== 'workshop-photos-v1' && input.format !== 'workshop-photos-v2')
  ) {
    assertDocument(input)
    return { doc: input }
  }
  const { doc, photoRefs } = input
  assertDocument(doc)
  if (
    Object.keys(input).some((key) => !['format', 'doc', 'photoRefs'].includes(key)) ||
    !Array.isArray(photoRefs) ||
    photoRefs.length > 5000
  )
    throw new Error('Invalid local photo references')
  return { doc, photos: { format: input.format, photoRefs } }
}

export function readDraftDocument(saved: string): SigilDoc {
  return parseDraft(JSON.parse(saved)).doc
}

function photoTargets(doc: SigilDoc, format: PhotoFormat, photoRefs: unknown[]) {
  if (!photoRefs.length) return new Map<PhotoSlot, string>()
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
        : format !== 'workshop-photos-v2' || attributes.srcset !== localSourcePlaceholder
    )
      throw new Error('Invalid photo destination')
    targets.set(slot, ref[1])
  }
  return targets
}

export function inspectDraftPayload(input: unknown): DraftPayload {
  const { doc, photos } = parseDraft(input)
  if (!photos) return doc
  const { format, photoRefs } = photos
  return {
    format,
    doc,
    photoRefs: Array.from(photoTargets(doc, format, photoRefs), ([slot, id]) => [slot.node.id, id]),
  }
}

export async function decodeDraft(saved: string): Promise<SigilDoc> {
  const { doc, photos } = parseDraft(JSON.parse(saved))
  if (!photos?.photoRefs.length) return doc
  const targets = photoTargets(doc, photos.format, photos.photoRefs)
  const available = await photosById([...targets.values()])
  const byId = new Map(available.map((photo) => [photo.id, photo.url]))
  for (const [{ node, key }, id] of targets) node.attributes![key] = byId.get(id)!
  return doc
}
