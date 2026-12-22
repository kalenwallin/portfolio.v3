import assert from 'node:assert/strict'
import test from 'node:test'

import { formatDate } from 'notion-utils'

// Covers patches/notion-utils: without it, the month is read in the visitor's
// timezone while the day and year are read in UTC.
function inTimeZone(timeZone: string, run: () => void) {
  // Bun stops applying TZ changes once the variable is deleted, so restore a value
  const original = process.env.TZ ?? 'UTC'
  process.env.TZ = timeZone
  try {
    run()
  } finally {
    process.env.TZ = original
  }
}

for (const timeZone of ['America/Chicago', 'UTC', 'Asia/Tokyo']) {
  test(`formatDate keeps the calendar date in ${timeZone}`, () => {
    inTimeZone(timeZone, () => {
      // Guards against the timezone switch silently not applying
      assert.equal(
        new Date('2026-03-01').getDate(),
        timeZone === 'America/Chicago' ? 28 : 1
      )
      assert.equal(formatDate('2026-03-01', { month: 'long' }), 'March 1, 2026')
      assert.equal(formatDate('2026-01-01'), 'Jan 1, 2026')
      assert.equal(formatDate('2026-12-31'), 'Dec 31, 2026')
    })
  })
}
