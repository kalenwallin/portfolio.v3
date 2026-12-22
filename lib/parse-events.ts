import type { Block, Decoration, ExtendedRecordMap } from 'notion-types'
import { getBlockValue, getTextContent } from 'notion-utils'

export interface SiteEvent {
  id: string
  /** ISO dates (YYYY-MM-DD); `end` equals `start` for one-day events */
  start: string
  end: string
  title: Decoration[]
  group: Decoration[]
  location: Decoration[]
}

const DATE_CELL =
  /^(\d{4}-\d{2}-\d{2})(?:\s*(?:→|->|–|to)\s*(\d{4}-\d{2}-\d{2}))?$/

function isRealDate(iso: string): boolean {
  const date = new Date(`${iso}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso)
}

/** Parses "2026-11-19" or "2026-04-23 → 2026-04-24". */
export function parseEventDates(
  text: string
): { start: string; end: string } | undefined {
  const match = DATE_CELL.exec(text.trim())
  if (!match) return undefined
  const start = match[1]!
  const end = match[2] ?? start
  if (!isRealDate(start) || !isRealDate(end) || end < start) return undefined
  return { start, end }
}

/**
 * Reads events from a Notion table with the columns
 * Date | Event | Group | Location. Rows with an unreadable date are skipped
 * with a warning.
 */
export function parseEventsTable(
  recordMap: ExtendedRecordMap,
  tableId: string
): SiteEvent[] {
  const table = getBlockValue(recordMap.block[tableId]) as any
  const order: string[] = table?.format?.table_block_column_order ?? []
  const [dateCol, titleCol, groupCol, locationCol] = order
  const events: SiteEvent[] = []

  for (const [index, id] of (table?.content ?? []).entries()) {
    const row = getBlockValue(recordMap.block[id]) as Block | undefined
    const cells: Record<string, Decoration[]> = row?.properties ?? {}
    const cell = (column?: string) => (column && cells[column]) || []

    const dateText = getTextContent(cell(dateCol))
    const title = cell(titleCol)
    const dates = parseEventDates(dateText)
    if (!dates || !getTextContent(title).trim()) {
      const isHeader = index === 0 && dateText.trim().toLowerCase() === 'date'
      const isBlank = !Object.values(cells).some((c) =>
        getTextContent(c).trim()
      )
      if (!isHeader && !isBlank) {
        console.warn(`Skipping events table row ${index + 1}: "${dateText}"`)
      }
      continue
    }

    events.push({
      id,
      ...dates,
      title,
      group: cell(groupCol),
      location: cell(locationCol)
    })
  }

  return events
}

/**
 * Splits events into upcoming (soonest first) and past, grouped by year
 * (newest first). An event stays upcoming through its last day.
 */
export function groupEvents(
  events: SiteEvent[],
  today: string
): {
  upcoming: SiteEvent[]
  past: Array<{ year: string; events: SiteEvent[] }>
} {
  const sorted = events.toSorted((a, b) => a.start.localeCompare(b.start))
  const past: Array<{ year: string; events: SiteEvent[] }> = []

  for (const event of sorted.filter((e) => e.end < today).toReversed()) {
    const year = event.start.slice(0, 4)
    const last = past.at(-1)
    if (last?.year === year) last.events.push(event)
    else past.push({ year, events: [event] })
  }

  return { upcoming: sorted.filter((e) => e.end >= today), past }
}

/** Today's ISO date in Nebraska, where most of the events are. */
export function getToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now)
}

/** "Nov 19", or "Apr 23 – 24" for multi-day events; optionally with the year. */
export function formatEventDates(
  { start, end }: Pick<SiteEvent, 'start' | 'end'>,
  withYear = false
): string {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    ...(withYear && { year: 'numeric' })
  })
  return start === end
    ? format.format(new Date(start))
    : format.formatRange(new Date(start), new Date(end))
}
