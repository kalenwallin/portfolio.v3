import type { NextApiRequest, NextApiResponse } from 'next'

import { contentCache } from '@/lib/cache'
import { rootNotionPageId } from '@/lib/config'
import { notion } from '@/lib/notion-api'
import { buildPortfolioFeed } from '@/lib/portfolio-feed'

/**
 * The home page's categories, posts, events and timeline as JSON. The older
 * portfolios read this, v1 from the browser, so any origin can fetch it.
 */
export default async function portfolio(
  req: NextApiRequest,
  res: NextApiResponse
) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    return res.status(405).send({ error: 'method not allowed' })
  }

  try {
    const feed = await contentCache.get('portfolio', {}, 300_000, async () =>
      buildPortfolioFeed(
        await notion.getPage(rootNotionPageId, { signFileUrls: false })
      )
    )
    // Serve a stale copy while refreshing, or when Notion is unavailable
    res.setHeader(
      'Cache-Control',
      'public, max-age=0, s-maxage=300, stale-while-revalidate=86400, stale-if-error=86400'
    )
    return res.status(200).json(feed)
  } catch (err: any) {
    console.error('portfolio feed failed', err?.message)
    res.setHeader('Cache-Control', 'no-store')
    return res.status(502).send({ error: 'content unavailable' })
  }
}
