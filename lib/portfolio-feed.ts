import type { Decoration, ExtendedRecordMap } from 'notion-types'
import {
  getBlockTitle,
  getBlockValue,
  getPageProperty,
  getTextContent
} from 'notion-utils'

import { host, includeNotionIdInUrls, rootNotionPageId } from './config'
import { applyCollectionFilters } from './filter-collection-view'
import { getCanonicalPageId } from './get-canonical-page-id'
import { mapImageUrl } from './map-image-url'
import {
  ABOUT_TAB,
  ALL_TABS,
  buildTabSections,
  EVENTS_TAB,
  getTabView
} from './page-sections'
import {
  formatEventDates,
  getToday,
  groupEvents,
  parseEventsTable,
  type SiteEvent
} from './parse-events'
import { stripListMarker } from './strip-list-marker'

// The home page's content as plain JSON, so the older portfolios (v1, v2 and
// v5) can show the same categories and posts without copies of their own.
// They're deployed separately: only add fields here, don't rename or remove.

export interface FeedPost {
  slug: string
  url: string
  title: string
  description: string
  /** YYYY-MM-DD, or null when the post has no date */
  published: string | null
  tags: string[]
  cover: string | null
}

export interface FeedEvent {
  /** Display date, like "Nov 19, 2026" */
  date: string
  title: string
  url: string | null
  /** Group and location, like "NebraskaJS · Improving, Omaha, NE" */
  details: string
}

export interface FeedCategory {
  id: string
  name: string
  posts: FeedPost[]
  /** Empty for every category but Events */
  upcoming: FeedEvent[]
  past: FeedEvent[]
}

export interface FeedText {
  text: string
  url: string | null
}

export interface PortfolioFeed {
  categories: FeedCategory[]
  about: {
    intro: string
    /** Newest first */
    timeline: Array<{
      year: string
      entries: Array<{ when: string; text: FeedText[] }>
    }>
  }
}

// Wide enough for a card on a high-density screen
const COVER_WIDTH = '800'

export function buildPortfolioFeed(
  rawRecordMap: ExtendedRecordMap,
  rootBlockId: string = getRootBlockId(rawRecordMap),
  today: string = getToday()
): PortfolioFeed {
  const recordMap = applyCollectionFilters(rawRecordMap)
  const sections = buildTabSections(recordMap, rootBlockId)
  // An empty feed would blank the older sites, so fail and let them keep the
  // last good copy
  if (!sections) throw new Error('No tab sections found on the home page')

  const categories = ALL_TABS.filter((tab) => tab.id !== ABOUT_TAB.id).map(
    (tab): FeedCategory => {
      const blocks = sections.tabBlocks.filter((b) => b.tabId === tab.id)
      const events =
        tab.id === EVENTS_TAB.id
          ? blocks.flatMap((b) => parseEventsTable(recordMap, b.blockId))
          : []
      const { upcoming, past } = groupEvents(events, today)

      return {
        id: tab.id,
        name: tab.label,
        posts:
          tab.id === EVENTS_TAB.id
            ? []
            : blocks.flatMap((b) => getPosts(recordMap, b.blockId)),
        upcoming: upcoming.map(toFeedEvent),
        past: past.flatMap((year) => year.events).map(toFeedEvent)
      }
    }
  )

  return { categories, about: getAbout(recordMap, sections.aboutBlockIds) }
}

function getRootBlockId(recordMap: ExtendedRecordMap): string {
  const id = Object.keys(recordMap.block).find(
    (key) => key.replaceAll('-', '') === rootNotionPageId
  )
  if (!id) throw new Error('Home page is missing from its own record map')
  return id
}

function getPosts(recordMap: ExtendedRecordMap, blockId: string): FeedPost[] {
  const view = getTabView(blockId, recordMap)
  const data =
    view &&
    (recordMap.collection_query[view.collectionId]?.[view.viewId] as any)
  const ids: string[] =
    data?.collection_group_results?.blockIds ?? data?.blockIds ?? []

  return ids.flatMap((id) => {
    const block = getBlockValue(recordMap.block[id])
    const slug = block && getCanonicalPageId(id, recordMap, { uuid: false })
    if (
      !block ||
      !slug ||
      !(getPageProperty<boolean | null>('Public', block, recordMap) ?? true)
    ) {
      return []
    }
    // A date range comes back as [start, end]
    const [published] = [
      getPageProperty<number | number[]>('Published', block, recordMap)
    ].flat()
    const tags = getPageProperty<string[]>('Tags', block, recordMap)

    return {
      slug,
      // Has the Notion ID too in local development, like the site's own links
      url: `${host}/${getCanonicalPageId(id, recordMap, { uuid: includeNotionIdInUrls })}`,
      title: getBlockTitle(block, recordMap).trim(),
      description:
        getPageProperty<string>('Description', block, recordMap) || '',
      published: published
        ? new Date(published).toISOString().slice(0, 10)
        : null,
      tags: Array.isArray(tags) ? tags.filter(Boolean) : [],
      cover: getCover((block as any).format?.page_cover, block)
    }
  })
}

function getCover(
  source: string | undefined,
  block: Parameters<typeof mapImageUrl>[1]
): string | null {
  const mapped = source && mapImageUrl(source, block)
  if (!mapped) return null
  const url = new URL(mapped, host)
  if (url.hostname === 'www.notion.so' && url.pathname.startsWith('/image/')) {
    url.searchParams.set('width', COVER_WIDTH)
  }
  return url.toString()
}

function toFeedEvent(event: SiteEvent): FeedEvent {
  return {
    date: formatEventDates(event, true),
    title: getTextContent(event.title).trim(),
    url: event.title.map(getLink).find(Boolean) ?? null,
    details: [event.group, event.location]
      .map((value) => getTextContent(value).trim())
      .filter(Boolean)
      .join(' · ')
  }
}

function getLink(decoration: Decoration): string | null {
  const href = decoration[1]?.find(([type]) => type === 'a')?.[1]
  if (typeof href !== 'string') return null
  try {
    const url = new URL(href, host)
    return /^(https?|mailto):$/.test(url.protocol) ? url.toString() : null
  } catch {
    return null
  }
}

function getAbout(
  recordMap: ExtendedRecordMap,
  aboutBlockIds: string[]
): PortfolioFeed['about'] {
  const blocks = aboutBlockIds.map(
    (id) => getBlockValue(recordMap.block[id]) as any
  )
  const table = blocks.find((block) => block?.type === 'table')
  // The first real paragraph; the short lines above it are contact links
  const intro = blocks
    .filter((block) => block?.type === 'text')
    .map((block) => getTextContent(block.properties?.title).trim())
    .find((text) => text.length > 80)

  const [yearCol, monthCol, textCol] =
    table?.format?.table_block_column_order ?? []
  const timeline = (table?.content ?? []).flatMap((id: string) => {
    const cells: Record<string, Decoration[]> =
      (getBlockValue(recordMap.block[id]) as any)?.properties ?? {}
    const year = getTextContent(cells[yearCol]).trim()
    if (!/^\d{4}$/.test(year)) return []

    const months = splitLines(cells[monthCol])
    const lines = splitLines(cells[textCol])
    const entries = lines.map((text, i) => ({
      when: (months[i] ?? []).map((part) => part.text).join(''),
      text
    }))
    return { year, entries: entries.toReversed() }
  })

  return { intro: intro ?? '', timeline }
}

/** Splits a table cell into its bulleted lines, keeping links. */
function splitLines(cell: Decoration[] = []): FeedText[][] {
  const lines: FeedText[][] = [[]]
  for (const decoration of cell) {
    const url = getLink(decoration)
    for (const [i, text] of decoration[0].split('\n').entries()) {
      if (i > 0) lines.push([])
      if (text) lines.at(-1)!.push({ text, url })
    }
  }
  return lines
    .filter((line) => line.some((part) => part.text.trim()))
    .map((line) => {
      const [first, ...rest] = line as [FeedText, ...FeedText[]]
      const parts = [{ ...first, text: stripListMarker(first.text) }, ...rest]
      const last = parts.at(-1)!
      parts[parts.length - 1] = { ...last, text: last.text.trimEnd() }
      return parts
    })
}
