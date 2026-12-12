import { createEditor } from '@cluion/sigil'
import {
  blockDataTable,
  blockDropdownField,
  blockRegistrationForm,
  blockTextField,
  blockNumberField,
  blockDateField,
  blockFileField,
  blockCheckboxField,
  blockRadioGroup,
  blockNavigation,
  blockText,
  dropdownFieldBlockDef,
  registrationFormBlockDef,
  textFieldBlockDef,
  multilineFieldBlockDef,
  numberFieldBlockDef,
  dateFieldBlockDef,
  fileFieldBlockDef,
  checkboxFieldBlockDef,
  radioGroupBlockDef,
  navigationBlockDef,
} from '@cluion/sigil-blocks'
import { createId, findNode } from '@cluion/sigil-core'
import type { ComponentNode, TemplateDef } from '@cluion/sigil-core'
import { MemoryTemplateStore } from '@cluion/sigil-store-json'
import type { LayerClipboardSnapshot } from '@cluion/sigil-ui'
import { createDemoLinkCatalog } from '../link-pages'

const query = new URLSearchParams(location.search)
let copiedLayers: LayerClipboardSnapshot | null = null
const insertBlocks = query.has('insert-blocks')
const assetUsage = query.has('asset-usage')
const retryCanvasUploads = query.get('canvas-upload') === 'retry'
const failedUploadFiles = new WeakSet<File>()
const unsupportedImage = new Error('Choose a supported image file.')
function createWorkshopDropdown() {
  return blockDropdownField({
    label: 'Workshop session',
    placeholder: 'Choose a session',
    choices: [
      { label: 'Morning', value: 'morning' },
      { label: 'Afternoon', value: 'afternoon' },
    ],
  })
}
function createWorkshopRegistration() {
  return blockRegistrationForm({
    title: 'Workshop registration',
    nameLabel: 'Full name (required)',
    emailLabel: 'Email (required)',
    session: {
      label: 'Session (required)',
      placeholder: 'Choose a session',
      choices: [
        { label: 'Morning', value: 'morning' },
        { label: 'Afternoon', value: 'afternoon' },
      ],
    },
    submitLabel: 'Register',
  })
}
function createTextField() {
  return blockTextField({ label: 'Text field' })
}
function createNotesField() {
  return blockTextField({ kind: 'textarea', label: 'Notes' })
}
function createQuantityField() {
  return blockNumberField({ label: 'Number of guests' })
}
function createDateField() {
  return blockDateField({ label: 'Date' })
}
function createAttachmentField() {
  return blockFileField({ label: 'Attachment' })
}
function createNotificationCheckbox() {
  return blockCheckboxField({ label: 'Receive event updates' })
}
function createSessionRadioGroup() {
  return blockRadioGroup({
    label: 'Choose a session',
    choices: [
      { label: 'Morning', value: 'morning' },
      { label: 'Afternoon', value: 'afternoon' },
    ],
  })
}
function createNavigationBlock() {
  return blockNavigation({
    label: 'Site navigation',
    items: [{ label: 'Back to top', href: '#top' }],
  })
}
function anchoredNote(text: string): ComponentNode {
  return {
    id: createId(),
    type: 'section',
    children: [
      { ...blockText(text), attributes: { id: 'batch-note-anchor' } },
      { ...blockText('Back to note'), tagName: 'a', attributes: { href: '#batch-note-anchor' } },
    ],
  }
}
const fixedReminder = anchoredNote('Arrive early')
const artDirected = query.has('responsive-source')
const remoteArtwork = 'https://placehold.co/workshop-cover.webp'
const artwork = new URL('../../examples/laravel/public/workshop-printmaking.webp', import.meta.url)
  .href
const densityArtwork = query.has('remote-density') ? remoteArtwork : artwork
const illustration = new URL(
  '../../examples/laravel/public/placeholder.svg?no-inline',
  import.meta.url,
).href
const cover = query.has('remote-source')
  ? {
      id: 'wide-cover-source',
      media: '(min-width: 601px)',
      source: remoteArtwork,
      fallback: illustration,
    }
  : {
      id: 'small-cover-source',
      media: '(max-width: 600px)',
      source: illustration,
      fallback: query.has('remote-cover') ? remoteArtwork : artwork,
    }
const responsiveCover: ComponentNode[] = artDirected
  ? [
      {
        id: 'art-directed-cover',
        type: 'section',
        tagName: 'picture',
        style: { display: 'block', width: '192px', 'max-width': '100%' },
        children: [
          {
            id: cover.id,
            type: 'element',
            tagName: 'source',
            attributes: {
              media: cover.media,
              srcset: cover.source,
            },
          },
          {
            id: 'art-photo',
            type: 'image',
            name: 'Responsive cover',
            className: 'workshop-cover',
            attributes: {
              src: cover.fallback,
              alt: 'Workshop artwork',
            },
            style: {
              display: 'block',
              width: '100%',
              height: 'auto',
              'aspect-ratio': '1 / 1',
            },
          },
        ],
      },
    ]
  : []
const photos: ComponentNode[] = query.has('image-width')
  ? [
      {
        id: 'gallery',
        type: 'section',
        style: { width: '320px', 'max-width': '100%' },
        children: [
          {
            id: 'cover-link',
            type: 'section',
            tagName: 'a',
            attributes: { href: '/registration', 'data-image-link': 'layout-v1' },
            style: {
              display: 'grid',
              ...(query.has('page-width') ? { 'max-width': '219px' } : { width: '192px' }),
              'min-width': '112px',
              'margin-inline': 'auto',
              'grid-template-columns': 'minmax(0, 1fr)',
              'grid-template-rows': 'minmax(0, 1fr)',
            },
            children: [
              {
                id: 'cover-photo',
                type: 'image',
                name: 'Workshop cover',
                attributes: {
                  src: artwork,
                  alt: 'People arranging printed papers',
                },
                style: { display: 'block', width: '100%', height: 'auto' },
              },
            ],
          },
        ],
      },
    ]
  : []
const sessions = query.has('sections')
  ? ['Morning session', 'Evening session'].flatMap((title, index) => [
      { id: 'session-' + index, type: 'text', tagName: 'h2', content: title },
      { id: 'reserve-' + index, type: 'button', content: 'Reserve a place' },
    ])
  : []
const namedLinks: ComponentNode[] = query.has('named-link')
  ? [
      {
        id: 'outbound',
        type: 'text',
        tagName: 'a',
        attributes: { id: 'registration', name: 'old-registration', href: '#fees' },
        content: 'Sign-up details',
      },
      {
        id: 'back',
        type: 'text',
        tagName: 'a',
        attributes: { id: 'fees', href: '#old-registration' },
        style: { display: 'block', 'margin-top': '140vh' },
        content: 'Back to sign-up details',
      },
    ]
  : []

const archivedPicture: ComponentNode = {
  id: 'archive-picture',
  type: 'section',
  tagName: 'picture',
  attributes: { 'data-mobile-picture': 'v1' },
  style: { display: 'contents' },
  children: [
    {
      id: 'archive-mobile',
      type: 'section',
      tagName: 'source',
      attributes: {
        media: '(max-width: 480px)',
        'data-mobile-image': 'v1',
        srcset: '/unopened-exhibition-portrait.png?edition=proof-only#batch-14',
      },
    },
    {
      id: 'archive-print',
      type: 'image',
      attributes: {
        alt: 'Archived printmaking exhibition',
        src: 'https://placehold.co/unopened-exhibition-poster.png',
      },
    },
  ],
}

function workshopTemplates(): TemplateDef[] {
  if (query.has('reading-templates')) {
    function guide(id: string, label: string, chapters: [string, number, string?][]): TemplateDef {
      return {
        id,
        label,
        category: 'Workshop guides',
        node: {
          id: id + '-guide',
          type: 'section',
          children: chapters.map(([content, height, anchor], index) => ({
            id: id + '-chapter-' + index,
            type: 'text',
            tagName: 'h2',
            content,
            attributes: anchor ? { id: anchor } : undefined,
            style: {
              height: height + 'px',
              margin: '0',
              padding: '18px',
              'box-sizing': 'border-box',
              background: index % 2 ? '#eef3f9' : '#f7f2e8',
            },
          })),
        },
      }
    }
    return [
      guide('studio', 'Studio guide', [
        ['Preparing the workshop', 900],
        ['Workshop schedule', 1600],
        ['Booking information', 1300, 'booking-step'],
        ['Packing the studio', 900],
      ]),
      guide('visitor', 'Visitor guide', [
        ['Welcome to the workshop', 1300],
        ['Reserve a place', 1600, 'booking-step'],
        ['Workshop schedule', 1900],
        ['Getting home', 900],
      ]),
    ]
  }
  if (query.has('gallery-cards')) {
    const sharedHeading = query.has('shared-heading') ? 'Exhibition details' : undefined
    const card = (id: string, heading: string, text: string, photo: boolean): TemplateDef => ({
      id,
      label: 'Exhibition card',
      category: 'Public programme',
      node: {
        id: id + '-card',
        type: 'section',
        tagName: 'article',
        ...(id === 'carving' && query.has('hide-carving-on-mobile') && { hiddenOn: ['mobile'] }),
        children: [
          { ...blockText(heading), tagName: 'h2' },
          blockText(text),
          ...(query.has('replacement-links')
            ? [
                {
                  ...blockText('Reserve this workshop'),
                  tagName: 'a',
                  attributes: { href: '/reserve' },
                  style: { display: 'block' },
                },
                {
                  ...blockText('View workshop details'),
                  tagName: 'a',
                  attributes: { href: '/details' },
                  style: { display: 'block' },
                },
              ]
            : []),
          ...(photo
            ? [
                {
                  id: id + '-photo',
                  type: 'image',
                  attributes: { src: artwork, alt: 'Ink rollers beside blue proofs' },
                },
              ]
            : []),
          ...(photo && query.has('search-template-content')
            ? [
                blockText('Collector tickets are available at the side entrance.'),
                { ...blockText('Internal installation notes'), hidden: true },
                {
                  id: 'carving-secondary-picture',
                  type: 'section',
                  tagName: 'picture',
                  attributes: { 'data-mobile-picture': 'v1' },
                  style: { display: 'contents' },
                  children: [
                    {
                      id: 'carving-secondary-mobile',
                      type: 'section',
                      tagName: 'source',
                      attributes: {
                        media: '(max-width: 480px)',
                        'data-mobile-image': 'v1',
                        srcset: '/unopened-gallery-rack-mobile.png?revision=staff-only',
                      },
                    },
                    {
                      id: 'carving-secondary-photo',
                      type: 'image',
                      attributes: {
                        src: '/unopened-gallery-rack.png',
                        alt: 'Paper drying rack beside the press',
                      },
                    },
                  ],
                },
              ]
            : []),
        ],
      },
    })
    return [
      card('carving', sharedHeading ?? 'Relief printing', 'Cut and ink a maple block.', true),
      card(
        'evening',
        sharedHeading ?? 'Open studio',
        'Late admission for the evening exhibition.',
        false,
      ),
      {
        id: 'archive-photo',
        label: 'Archive cover',
        category: 'Archive',
        ...(query.has('template-notes') && { usageNote: 'Use for the orientation handoff.' }),
        node: archivedPicture,
      },
    ]
  }
  if (query.has('archived-picture')) {
    return [{ id: 'archive-photo', label: 'Archived exhibition', node: archivedPicture }]
  }
  return ['Morning', 'Evening', ...Array.from({ length: 12 }, (_, i) => 'Day ' + (i + 1))].map(
    (category) => ({
      id: category.toLowerCase().replace(' ', '-'),
      label: 'Session card',
      category,
      node: blockText(category + ' registration'),
    }),
  )
}

const editor = createEditor({
  mount: 'main',
  ...(query.has('link-pages') && {
    linkPages: createDemoLinkCatalog('en', query.has('link-catalog-retry')),
  }),
  ...(query.has('preview-published-page') && {
    publicPageUrl: 'https://published.example/workshop',
  }),
  commandPaletteStorageKey: query.get('command-palette-scope') ?? undefined,
  selectionPinStorageKey: query.get('selection-pin-scope') ?? undefined,
  colorPinStorageKey: query.get('color-pin-scope') ?? undefined,
  workspaceSessionStorageKey: query.get('workspace-session') ?? undefined,
  workspacePanelStorageKey: query.has('temporary-panel-widths')
    ? false
    : (query.get('panel-width-scope') ?? undefined),
  locale: 'en',
  ...(query.has('custom-shortcut') && {
    commands: [
      {
        id: 'redo',
        label: 'Replay from host',
        shortcut: ['alt+f8', 'mod+alt+8'],
        run() {
          document.documentElement.dataset.customShortcut = 'ran'
        },
      },
    ],
  }),
  theme: query.get('theme') === 'light' ? 'light' : 'dark',
  ...(query.has('caption-approval') && {
    validateGalleryDocument: (doc, operation) => {
      if (
        operation === 'edit-caption' &&
        findNode(doc.root, 'figure-caption')?.content === 'Needs approval'
      )
        return 'Review this caption before publishing.'
    },
  }),
  acceptsColorValue: query.has('plain-colors') ? (value) => !/^var\(/i.test(value) : undefined,
  acceptsTypographyValue: query.has('plain-font-sizes')
    ? (property, value) => property !== 'font-size' || /px$/i.test(value)
    : query.has('relative-font-sizes')
      ? (property, value) => property !== 'font-size' || /rem$/i.test(value)
      : query.has('limited-text-spacing')
        ? (property, value) => property !== 'letter-spacing' || value !== '4px'
        : undefined,
  acceptsStyleDeclaration: query.has('no-justified-text')
    ? (property, value) => property !== 'text-align' || value !== 'justify'
    : query.has('limited-text-wrap')
      ? (property, value) => property !== 'white-space' || value !== 'pre-wrap'
      : undefined,
  ...(query.has('layer-clipboard') && {
    layerClipboard: {
      read: () => copiedLayers,
      write: (snapshot) => {
        copiedLayers = snapshot
      },
    },
  }),
  ...((query.has('mobile-image') || assetUsage) && {
    assets: {
      pinStorageKey: query.has('asset-pins') ? 'viewport-sdk-asset-pins' : undefined,
      recentStorageKey: query.has('asset-recents') ? 'viewport-sdk-asset-recents' : undefined,
      list: () => [
        {
          id: 'illustration',
          name: 'Mountain illustration',
          ...(query.has('media-file-size') && { size: 24 * 1024 }),
          url: query.has('remote-replacement')
            ? 'https://placehold.co/sigil-replacement-candidate.svg'
            : illustration,
        },
        ...(assetUsage
          ? [
              {
                id: 'catalog-cover',
                name: 'Printmaking photo',
                url: artwork,
                ...(query.has('media-sorting') && { width: 1200, height: 800 }),
                ...(query.has('media-file-size') && { size: 768 * 1024 }),
              },
            ]
          : []),
        ...(query.has('media-sorting')
          ? [
              {
                id: 'proof-10',
                name: 'Catalog photo 10',
                url: illustration + '#proof-10',
                width: 2048,
                height: 300,
                ...(query.has('media-file-size') && { size: 1536 * 1024 }),
              },
              {
                id: 'proof-2',
                name: 'Catalog photo 2',
                url: illustration + '#proof-2',
                width: 1200,
                height: 1600,
                ...(query.has('media-file-size') && { size: 40 * 1024 }),
              },
              {
                id: 'proof-archive',
                name: 'Catalog photo archive',
                url: illustration + '#proof-archive',
              },
            ]
          : []),
        ...(query.has('media-keyboard')
          ? Array.from({ length: 42 }, (_, index) => {
              const number = String(index + 1).padStart(2, '0')
              return {
                id: 'catalog-' + number,
                name: 'Catalog photo ' + number,
                url: illustration + '#catalog-' + number,
              }
            })
          : []),
      ],
    },
  }),
  ...(query.has('canvas-upload') && {
    assets: {
      list: () => [],
      upload(file: File) {
        const counts = document.documentElement.dataset
        const count = Number(counts.canvasUploads ?? 0) + 1
        counts.canvasUploads = String(count)
        if (retryCanvasUploads) {
          if (file.name === 'unsupported.png') throw unsupportedImage
          if (file.name.startsWith('retry-') && !failedUploadFiles.has(file)) {
            failedUploadFiles.add(file)
            throw new Error('Connection interrupted')
          }
        }
        return { id: 'upload-' + count, name: file.name, url: illustration + '#upload-' + count }
      },
      describeUploadError(error: unknown) {
        if (error === unsupportedImage)
          return { message: unsupportedImage.message, retryable: false }
      },
    },
  }),
  ...(query.has('data-table') && {
    blocks: [
      {
        id: 'data-table',
        label: 'Data table',
        category: 'Content',
        create: () =>
          blockDataTable({
            caption: 'Workshop timetable',
            headers: ['Time', 'Session', 'Room'],
            rows: [
              ['09:00', 'Welcome', 'Lobby'],
              ['10:00', 'Printmaking', 'Studio A'],
            ],
          }),
      },
    ],
  }),
  ...(insertBlocks && { blocks: { Note: () => blockText('Bring a notebook') } }),
  ...(query.has('navigation-block') && {
    blocks: [
      {
        ...navigationBlockDef,
        label: 'Site navigation',
        category: 'Layout',
        create: createNavigationBlock,
        preview: createNavigationBlock,
      },
    ],
  }),
  ...((query.has('dropdown-block') || query.has('registration-block')) && {
    blocks: [
      {
        ...dropdownFieldBlockDef,
        label: 'Dropdown field',
        category: 'Form fields',
        create: createWorkshopDropdown,
        preview: createWorkshopDropdown,
      },
      ...(query.has('registration-block')
        ? [
            {
              ...textFieldBlockDef,
              label: 'Text field',
              category: 'Form fields',
              create: createTextField,
              preview: createTextField,
            },
            {
              ...multilineFieldBlockDef,
              label: 'Multiline text field',
              category: 'Form fields',
              create: createNotesField,
              preview: createNotesField,
            },
            {
              ...numberFieldBlockDef,
              label: 'Number field',
              category: 'Form fields',
              create: createQuantityField,
              preview: createQuantityField,
            },
            {
              ...dateFieldBlockDef,
              label: 'Date field',
              category: 'Form fields',
              create: createDateField,
              preview: createDateField,
            },
            {
              ...fileFieldBlockDef,
              label: 'File field',
              category: 'Form fields',
              create: createAttachmentField,
              preview: createAttachmentField,
            },
            {
              ...checkboxFieldBlockDef,
              label: 'Checkbox field',
              category: 'Form fields',
              create: createNotificationCheckbox,
              preview: createNotificationCheckbox,
            },
            {
              ...radioGroupBlockDef,
              label: 'Radio group',
              category: 'Form fields',
              create: createSessionRadioGroup,
              preview: createSessionRadioGroup,
            },
            {
              ...registrationFormBlockDef,
              label: 'Registration form',
              category: 'Form fields',
              create: createWorkshopRegistration,
              preview: createWorkshopRegistration,
            },
          ]
        : []),
    ],
  }),
  ...(query.has('batch-blocks') && {
    blocks: [
      {
        id: 'batch-note',
        label: 'Note',
        create: () => anchoredNote('Bring a notebook'),
        preview: () => ({
          ...anchoredNote('Notebook sample'),
          style: { padding: '24px' },
          responsiveStyles: { mobile: { padding: '8px' } },
        }),
      },
      {
        id: 'batch-reminder',
        label: 'Reminder',
        create: () => fixedReminder,
        preview: () => anchoredNote('Reminder sample'),
      },
      {
        id: 'batch-protected',
        label: 'Protected block',
        create: () => ({ ...anchoredNote('Protected content'), locked: true }),
      },
      {
        id: 'batch-unavailable',
        label: 'Unavailable block',
        create: () => {
          throw new Error('Fixture factory failure')
        },
        preview: () => {
          throw new Error('Fixture preview failure')
        },
      },
    ],
  }),
  ...(query.has('templates') && {
    templates: new MemoryTemplateStore(workshopTemplates()),
  }),
  doc: {
    version: 1,
    ...(query.has('compare-heading-visibility') && {
      stylesheets: [
        {
          id: 'compare-heading-visibility',
          rules: [
            '@media (min-width: 400px) { .short-trip { display: none } }',
            '@media (max-width: 399px) { .long-trip { display: none } }',
          ].join('\n'),
        },
      ],
    }),
    ...(artDirected && {
      stylesheets: [
        {
          id: 'base-workshop',
          rules: [
            ':root { --workshop-focus: 22% 45% }',
            '.workshop-cover { object-fit: contain; object-position: var(--workshop-focus) }',
            '#workshop-agenda .workshop-heading { font-size: 48px }',
          ].join('\n'),
        },
        {
          id: 'art-direction',
          rules: [
            '.workshop-cover { object-fit: cover; border-radius: 12px }',
            '@media (max-width: 600px) {',
            '  :root { --workshop-focus: 78% 55% }',
            '  .workshop-heading { letter-spacing: 2px !important }',
            '}',
          ].join('\n'),
        },
      ],
    }),
    root: {
      id: 'agenda',
      type: 'section',
      ...(artDirected && { attributes: { id: 'workshop-agenda' } }),
      children: [
        {
          id: 'heading',
          type: 'text',
          tagName: 'h1',
          content: 'Workshop agenda',
          ...(artDirected && { className: 'workshop-heading' }),
          style: {
            'font-size': '32px',
            ...(artDirected && { 'letter-spacing': '1px' }),
          },
          responsiveStyles: { tablet: { 'font-size': '24px' }, mobile: { 'font-size': '16px' } },
        },
        ...sessions,
        ...namedLinks,
        ...(query.has('button-links')
          ? [
              {
                id: 'button-contact',
                type: 'button',
                content: 'Contact the workshop',
                attributes: { type: 'button' },
              },
              {
                id: 'button-dialog',
                type: 'button',
                content: 'Open the registration dialog',
                attributes: { type: 'button', commandfor: 'registration-dialog' },
              },
            ]
          : []),
        ...photos,
        ...(query.has('shared-link')
          ? [
              {
                id: 'season-link',
                type: 'section',
                tagName: 'a',
                attributes: { href: '/exhibitions' },
                style: { display: 'block' },
                children: [
                  {
                    id: 'season-title',
                    type: 'text',
                    tagName: 'h2',
                    content: 'Season exhibitions',
                  },
                  {
                    id: 'season-description',
                    type: 'text',
                    tagName: 'p',
                    content: 'See the full program',
                  },
                ],
              },
            ]
          : []),
        ...responsiveCover,
        ...(query.has('density-source')
          ? [
              {
                id: 'printmaking-detail',
                type: 'image',
                attributes: {
                  src: illustration,
                  srcset: `${illustration} 1x, ${densityArtwork} 2x`,
                  alt: 'Printmaking detail',
                },
              },
              {
                id: 'workshop-poster',
                type: 'image',
                attributes: {
                  src: densityArtwork,
                  srcset: `${densityArtwork} 1200w`,
                  sizes: '(max-width: 600px) 120px, 540px',
                  alt: 'Workshop poster',
                },
              },
            ]
          : []),
        ...(insertBlocks
          ? [{ id: 'break', type: 'section', name: 'Break', style: { padding: '24px' } }]
          : []),
      ],
    },
  },
})

if (
  artDirected ||
  assetUsage ||
  retryCanvasUploads ||
  query.has('mobile-image') ||
  query.has('sections') ||
  query.has('data-table')
)
  Object.assign(window, { __sigil: editor })
