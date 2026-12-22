import assert from 'node:assert/strict'
import test from 'node:test'

import {
  formatEventDates,
  getToday,
  groupEvents,
  parseEventDates,
  parseEventsTable
} from '../lib/parse-events'

function makeTable(rows: string[][]): any {
  const block: any = {
    table: {
      value: {
        id: 'table',
        type: 'table',
        content: rows.map((_, i) => `row${i}`),
        format: { table_block_column_order: ['d', 'e', 'g', 'l'] }
      }
    }
  }
  for (const [i, [d, e, g, l]] of rows.entries()) {
    block[`row${i}`] = {
      value: {
        id: `row${i}`,
        type: 'table_row',
        properties: { d: [[d]], e: [[e]], g: [[g]], l: [[l]] }
      }
    }
  }
  return { block }
}

const event = (start: string, end = start) => ({
  id: start,
  start,
  end,
  title: [],
  group: [],
  location: []
})

test('parses single dates and ranges, rejecting impossible ones', () => {
  assert.deepEqual(parseEventDates(' 2026-11-19 '), {
    start: '2026-11-19',
    end: '2026-11-19'
  })
  assert.deepEqual(parseEventDates('2026-04-23 → 2026-04-24'), {
    start: '2026-04-23',
    end: '2026-04-24'
  })
  assert.equal(parseEventDates('2026-02-30'), undefined)
  assert.equal(parseEventDates('2026-04-24 → 2026-04-23'), undefined)
  assert.equal(parseEventDates('Nov 19'), undefined)
})

test('reads table rows and warns only about malformed ones', () => {
  const warnings: string[] = []
  const original = console.warn
  console.warn = (message: string) => warnings.push(message)
  try {
    const events = parseEventsTable(
      makeTable([
        ['Date', 'Event', 'Group', 'Location'],
        ['2026-11-19', 'Talk', 'Meetup', 'Omaha'],
        ['', '', '', ''],
        ['soon', 'Other', '', '']
      ]),
      'table'
    )
    assert.equal(events.length, 1)
    assert.deepEqual(events[0]!.title, [['Talk']])
    assert.deepEqual(events[0]!.location, [['Omaha']])
    assert.equal(warnings.length, 1)
    assert.match(warnings[0]!, /row 4: "soon"/)
  } finally {
    console.warn = original
  }
})

test('splits events by date, keeping today and ongoing ones upcoming', () => {
  const { upcoming, past } = groupEvents(
    [
      event('2027-01-21'),
      event('2025-05-01'),
      event('2026-04-23', '2026-04-24'),
      event('2026-04-23'),
      event('2026-01-01'),
      event('2026-04-24')
    ],
    '2026-04-24'
  )
  assert.deepEqual(
    upcoming.map((e) => e.start),
    ['2026-04-23', '2026-04-24', '2027-01-21']
  )
  assert.deepEqual(
    past.map((p) => [p.year, p.events.map((e) => e.start)]),
    [
      ['2026', ['2026-04-23', '2026-01-01']],
      ['2025', ['2025-05-01']]
    ]
  )
})

test('uses the date in Nebraska', () => {
  assert.equal(getToday(new Date('2027-01-22T03:00:00Z')), '2027-01-21')
})

test('formats dates without shifting the day', () => {
  assert.equal(formatEventDates(event('2026-11-19')), 'Nov 19')
  assert.equal(formatEventDates(event('2027-01-21'), true), 'Jan 21, 2027')
  assert.match(
    formatEventDates(event('2026-04-23', '2026-04-24')),
    /^Apr 23\s*–\s*24$/
  )
})
