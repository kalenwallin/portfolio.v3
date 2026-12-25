import './setup'

import assert from 'node:assert/strict'
import { test } from 'node:test'

import { buildPortfolioFeed } from '../lib/portfolio-feed'

const ROOT = '46511b6d-3974-46e1-8aa1-6ebe85a40499'
const POST = '11111111-1111-4111-8111-111111111111'
const PRIVATE = '22222222-2222-4222-8222-222222222222'

function makeRecordMap(): any {
  const blocks: Record<string, any> = {
    [ROOT]: {
      type: 'page',
      content: ['intro', 'time', 'h1', 'posts', 'h2', 'events']
    },
    intro: {
      type: 'text',
      properties: { title: [[`Hi there, ${'I build things. '.repeat(6)}`]] }
    },
    time: {
      type: 'table',
      content: ['y0', 'y1'],
      format: { table_block_column_order: ['y', 'm', 't'] }
    },
    y0: {
      type: 'table_row',
      properties: { y: [['Year']], m: [['Month']], t: [['Description']] }
    },
    y1: {
      type: 'table_row',
      properties: {
        y: [['2026']],
        m: [['  • Feb\n  • Aug']],
        t: [
          ['  • Started '],
          ['One', [['a', 'https://kalenwallin.com/one']]],
          ['\n  • Joined Two']
        ]
      }
    },
    h1: { type: 'header', properties: { title: [['Personal Projects']] } },
    posts: { type: 'collection_view', view_ids: ['v'], collection_id: 'c' },
    h2: { type: 'header', properties: { title: [['Upcoming Events']] } },
    events: {
      type: 'table',
      content: ['e1', 'e2'],
      format: { table_block_column_order: ['d', 'e', 'g', 'l'] }
    },
    e1: {
      type: 'table_row',
      properties: {
        d: [['2027-01-26']],
        e: [['Next', [['a', 'javascript:alert(1)']]]],
        g: [['Lincoln.Code']],
        l: [['Lincoln, NE']]
      }
    },
    e2: {
      type: 'table_row',
      properties: {
        d: [['2026-11-10']],
        e: [['Last', [['a', 'https://luma.com/x']]]]
      }
    }
  }
  for (const [id, isPublic] of [
    [POST, 'Yes'],
    [PRIVATE, 'No']
  ] as const) {
    blocks[id] = {
      type: 'page',
      parent_table: 'collection',
      parent_id: 'c',
      properties: {
        title: [['MySound']],
        slug: [['mysound']],
        pub: [[isPublic]],
        date: [['‣', [['d', { type: 'date', start_date: '2026-12-24' }]]]],
        desc: [['A volume slider']],
        tags: [['Swift,MacOS']]
      },
      format: { page_cover: 'attachment:abc:mysound-1.png' }
    }
  }
  return {
    block: Object.fromEntries(
      Object.entries(blocks).map(([id, value]) => [
        id,
        { value: { id, ...value } }
      ])
    ),
    collection: {
      c: {
        value: {
          id: 'c',
          schema: {
            title: { name: 'Name', type: 'title' },
            slug: { name: 'Slug', type: 'text' },
            pub: { name: 'Public', type: 'checkbox' },
            date: { name: 'Published', type: 'date' },
            desc: { name: 'Description', type: 'text' },
            tags: { name: 'Tags', type: 'multi_select' }
          }
        }
      }
    },
    collection_view: { v: { value: { id: 'v', name: 'Side Projects' } } },
    collection_query: {
      c: { v: { collection_group_results: { blockIds: [POST, PRIVATE] } } }
    }
  }
}

test('feed lists the site tabs in order with only public posts', () => {
  const { categories } = buildPortfolioFeed(makeRecordMap(), ROOT, '2026-12-24')

  assert.deepEqual(
    categories.map((c) => c.name),
    ['Projects', 'Events', 'Work', 'Blog']
  )
  assert.equal(categories[0]!.posts.length, 1)
  const { cover, ...post } = categories[0]!.posts[0]!
  assert.deepEqual(post, {
    slug: 'mysound',
    url: 'https://kalenwallin.com/mysound',
    title: 'MySound',
    description: 'A volume slider',
    published: '2026-12-24',
    tags: ['Swift', 'MacOS']
  })
  assert.match(cover!, /^https:\/\/www\.notion\.so\/image\/attachment/)
  assert.equal(new URL(cover!).searchParams.get('width'), '800')
})

test('feed dates a post with a date range by its start', () => {
  const recordMap = makeRecordMap()
  recordMap.block[POST].value.properties.date = [
    [
      '‣',
      [
        [
          'd',
          {
            type: 'daterange',
            start_date: '2025-06-08',
            end_date: '2026-12-01'
          }
        ]
      ]
    ]
  ]
  const { categories } = buildPortfolioFeed(recordMap, ROOT, '2026-12-24')
  assert.equal(categories[0]!.posts[0]!.published, '2025-06-08')
})

test('feed splits events by date and drops unsafe links', () => {
  const events = buildPortfolioFeed(makeRecordMap(), ROOT, '2026-12-24')
    .categories[1]!

  assert.deepEqual(events.upcoming, [
    {
      date: 'Jan 26, 2027',
      title: 'Next',
      url: null,
      details: 'Lincoln.Code · Lincoln, NE'
    }
  ])
  assert.deepEqual(events.past, [
    {
      date: 'Nov 10, 2026',
      title: 'Last',
      url: 'https://luma.com/x',
      details: ''
    }
  ])
})

test('feed reads the intro and timeline, newest entry first', () => {
  const { about } = buildPortfolioFeed(makeRecordMap(), ROOT, '2026-12-24')

  assert.match(about.intro, /^Hi there/)
  assert.deepEqual(about.timeline, [
    {
      year: '2026',
      entries: [
        { when: 'Aug', text: [{ text: 'Joined Two', url: null }] },
        {
          when: 'Feb',
          text: [
            { text: 'Started ', url: null },
            { text: 'One', url: 'https://kalenwallin.com/one' }
          ]
        }
      ]
    }
  ])
})

test('feed fails rather than returning no content', () => {
  const recordMap = makeRecordMap()
  recordMap.block[ROOT].value.content = []
  assert.throws(() => buildPortfolioFeed(recordMap, ROOT, '2026-12-24'))
})
