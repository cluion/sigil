import { createEditor } from '@cluion/sigil'
import { blockDataTable, blockText } from '@cluion/sigil-blocks'
import { createId } from '@cluion/sigil-core'
import type { ComponentNode, TemplateDef } from '@cluion/sigil-core'
import { MemoryTemplateStore } from '@cluion/sigil-store-json'

const query = new URLSearchParams(location.search)
const insertBlocks = query.has('insert-blocks')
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
        children: [
          { ...blockText(heading), tagName: 'h2' },
          blockText(text),
          ...(photo
            ? [
                {
                  id: id + '-photo',
                  type: 'image',
                  attributes: { src: artwork, alt: 'Ink rollers beside blue proofs' },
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
      { id: 'archive-photo', label: 'Archive cover', category: 'Archive', node: archivedPicture },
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
  commandPaletteStorageKey: query.get('command-palette-scope') ?? undefined,
  locale: 'en',
  theme: query.get('theme') === 'light' ? 'light' : 'dark',
  ...(query.has('mobile-image') && {
    assets: {
      list: () => [{ id: 'illustration', name: 'Mountain illustration', url: illustration }],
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

if (artDirected || query.has('mobile-image') || query.has('sections') || query.has('data-table'))
  Object.assign(window, { __sigil: editor })
