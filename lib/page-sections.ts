import type { ExtendedRecordMap } from 'notion-types'
import { getBlockValue, getTextContent } from 'notion-utils'

export interface Tab {
  id: string
  label: string
}

// ---------------------------------------------------------------------------
// Tab configuration
// Mapping from Notion collection_view name → tab label + id.
// Collection views whose names aren't listed here are excluded from tabs, and
// their sections fall through to About.
// ---------------------------------------------------------------------------
const COLLECTION_VIEW_TAB_MAP: Record<string, Tab> = {
  // Has no tab in ALL_TABS, so listing it here just keeps it out of About. The
  // Notion section has to stay, since it holds the Posts database.
  Featured: { id: 'featured', label: 'Featured' },
  Blog: { id: 'blog', label: 'Blog' },
  'Side Projects': { id: 'projects', label: 'Projects' },
  // Shares the Projects tab, below the side projects
  School: { id: 'projects', label: 'Projects' },
  Work: { id: 'work', label: 'Work' }
}

// Built from a Notion table rather than a collection, so that each event doesn't
// become a page of its own on the site.
export const EVENTS_TAB: Tab = { id: 'events', label: 'Events' }

export const ABOUT_TAB: Tab = { id: 'about', label: 'About' }

// Shown when the URL has no (or an unknown) tab hash
export const DEFAULT_TAB: Tab = { id: 'projects', label: 'Projects' }

export const ALL_TABS: Tab[] = [
  DEFAULT_TAB,
  EVENTS_TAB,
  { id: 'work', label: 'Work' },
  { id: 'blog', label: 'Blog' },
  ABOUT_TAB
]

/**
 * Returns the view that puts a collection_view block in a tab, and that tab, or
 * undefined if unmatched.
 */
export function getTabView(
  blockId: string,
  recordMap: ExtendedRecordMap
): { tab: Tab; viewId: string; collectionId: string } | undefined {
  const block = getBlockValue(recordMap.block[blockId]) as any
  if (block?.type !== 'collection_view') return undefined
  for (const viewId of block.view_ids ?? []) {
    const view = getBlockValue(
      recordMap.collection_view?.[viewId] as any
    ) as any
    const tab = COLLECTION_VIEW_TAB_MAP[view?.name ?? '']
    if (tab) {
      const collectionId =
        block.collection_id ?? view.format?.collection_pointer?.id
      return { tab, viewId, collectionId }
    }
  }
  return undefined
}

function isHeadingBlock(type: string): boolean {
  return (
    type === 'header' ||
    type === 'sub_header' ||
    type === 'sub_sub_header' ||
    type.startsWith('heading_')
  )
}

/** The events section is a heading titled "(Upcoming) Events" and its table. */
function isEventsHeading(blockId: string, recordMap: ExtendedRecordMap) {
  const block = getBlockValue(recordMap.block[blockId]) as any
  return (
    isHeadingBlock(block?.type ?? '') &&
    /^(Upcoming )?Events\b/.test(getTextContent(block.properties?.title))
  )
}

/**
 * Splits the root block's content array into:
 *   - aboutBlockIds: blocks not belonging to any tab section
 *   - tabBlocks: { blockId, tabId, leaderBlockIds }[] for each tab
 *
 * A "tab section" is detected by finding a heading block where:
 *   - the next collection_view encountered is a matched (tab) collection, or
 *     the next table when it's the events heading, AND
 *   - no other heading block appears between them.
 * All blocks from that heading through the collection or table form the tab's
 * content.
 * Everything else (before the first section, after the last, trailing blocks)
 * goes into the About tab.
 *
 * Returns null when the recordMap has no root block content.
 */
export function buildTabSections(
  recordMap: ExtendedRecordMap,
  rootBlockId: string
): {
  aboutBlockIds: string[]
  tabBlocks: Array<{
    blockId: string
    tabId: string
    leaderBlockIds: string[]
  }>
} | null {
  const rootBlock = getBlockValue(recordMap.block[rootBlockId]) as any
  const content: string[] = rootBlock?.content ?? []
  if (!content.length) return null

  // Find all tab section ranges: [startPos, endPos, tabId]
  const sectionRanges: Array<{
    start: number
    end: number
    tabId: string
  }> = []

  for (let i = 0; i < content.length; i++) {
    const blockType =
      (getBlockValue(recordMap.block[content[i]!]) as any)?.type ?? ''
    if (!isHeadingBlock(blockType)) continue
    const isEvents = isEventsHeading(content[i]!, recordMap)

    // Look ahead for the section's last block, stopping at another heading
    let found: { pos: number; tabId: string } | null = null
    for (let j = i + 1; j < content.length; j++) {
      const jType =
        (getBlockValue(recordMap.block[content[j]!]) as any)?.type ?? ''
      if (isEvents && jType === 'table') {
        found = { pos: j, tabId: EVENTS_TAB.id }
        break
      }
      if (jType === 'collection_view') {
        const tabInfo = getTabView(content[j]!, recordMap)?.tab
        if (tabInfo) found = { pos: j, tabId: tabInfo.id }
        break // stop at first collection regardless
      }
      if (isHeadingBlock(jType)) break // intervening heading → not a section start
    }

    if (found) {
      sectionRanges.push({ start: i, end: found.pos, tabId: found.tabId })
      // Skip ahead past this section so we don't double-count inner headings
      i = found.pos
    }
  }

  if (!sectionRanges.length) return null

  // Build a set of positions belonging to tab sections
  const tabPositions = new Set<number>()
  for (const r of sectionRanges) {
    for (let k = r.start; k <= r.end; k++) tabPositions.add(k)
  }

  // About = all positions not in any tab section
  const aboutBlockIds = content.filter((_, i) => !tabPositions.has(i))

  // Tab sections: leaderBlockIds = heading + text before the last block
  const tabBlocks = sectionRanges.map((r) => ({
    blockId: content[r.end]!,
    tabId: r.tabId,
    leaderBlockIds: content.slice(r.start, r.end)
  }))

  return { aboutBlockIds, tabBlocks }
}
