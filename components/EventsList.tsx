import type { Decoration, ExtendedRecordMap } from 'notion-types'
import { getBlockValue, getTextContent } from 'notion-utils'
import * as React from 'react'
import { Text } from 'react-notion-x'

import {
  formatEventDates,
  getToday,
  groupEvents,
  parseEventsTable,
  type SiteEvent
} from '@/lib/parse-events'

import styles from './EventsList.module.css'

/**
 * Renders the events table from Notion as upcoming and past lists. Events move
 * to the past list by date. Must be rendered inside a NotionRenderer, and only
 * on the client, since the split depends on today's date.
 */
export function EventsList({
  recordMap,
  tableId
}: {
  recordMap: ExtendedRecordMap
  tableId: string
}) {
  const { upcoming, past } = React.useMemo(
    () => groupEvents(parseEventsTable(recordMap, tableId), getToday()),
    [recordMap, tableId]
  )
  const block = getBlockValue(recordMap.block[tableId])!

  const renderText = (value: Decoration[]) => (
    <Text value={value} block={block} />
  )

  const renderEvents = (events: SiteEvent[], withYear = false) => (
    <ul className={styles.list}>
      {events.map((event) => {
        const details = [event.group, event.location].filter((value) =>
          getTextContent(value).trim()
        )
        return (
          <li key={event.id} className={styles.event}>
            <time dateTime={event.start} className={styles.date}>
              {formatEventDates(event, withYear)}
            </time>
            <div>
              <div className={styles.title}>{renderText(event.title)}</div>
              {details.length > 0 && (
                <div className={styles.details}>
                  {details.map((value, i) => (
                    <React.Fragment key={i}>
                      {i > 0 && ' · '}
                      {renderText(value)}
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )

  return (
    <div className={styles.events}>
      <h2 className={styles.heading}>Upcoming</h2>
      {upcoming.length > 0 ? (
        renderEvents(upcoming, true)
      ) : (
        <p className={styles.empty}>Nothing on the calendar right now.</p>
      )}

      {past.length > 0 && <h2 className={styles.heading}>Past</h2>}
      {past.map(({ year, events }) => (
        <section key={year}>
          <h3 className={styles.year}>{year}</h3>
          {renderEvents(events)}
        </section>
      ))}
    </div>
  )
}
