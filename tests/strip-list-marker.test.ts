import assert from 'node:assert/strict'
import test from 'node:test'

import { stripListMarker } from '../lib/strip-list-marker'

test('strips typed dashes and the bullets Notion converts them to', () => {
  assert.equal(stripListMarker('- March'), 'March')
  assert.equal(stripListMarker('  • March'), 'March')
  assert.equal(stripListMarker('•\u00A0March'), 'March')
})

test('only strips a single leading marker', () => {
  assert.equal(stripListMarker('June - July'), 'June - July')
  assert.equal(stripListMarker('- June • July'), 'June • July')
  assert.equal(stripListMarker('-5 degrees'), '-5 degrees')
  assert.equal(stripListMarker('March'), 'March')
})
