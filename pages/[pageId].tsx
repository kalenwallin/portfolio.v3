import type { GetStaticProps } from 'next'

import { NotionPage } from '@/components/NotionPage'
import { domain, pageUrlOverrides } from '@/lib/config'
import { getSiteMap, getSiteMetadata } from '@/lib/get-site-map'
import { resolveNotionPage } from '@/lib/resolve-notion-page'
import type { PageProps, Params } from '@/lib/types'

// Recheck soon, so a post visited just before it's published doesn't stay a 404
const NOT_FOUND = { notFound: true, revalidate: 10 } as const

export const getStaticProps: GetStaticProps<PageProps, Params> = async (
  context
) => {
  const rawPageId = context.params?.pageId as string

  try {
    // Paths that weren't built are rendered on demand, so only allow the ones a
    // build would include. Notion page IDs also resolve, even for private posts.
    const { canonicalPageMap } = await getSiteMetadata()
    if (
      !Object.hasOwn(canonicalPageMap, rawPageId) &&
      !Object.hasOwn(pageUrlOverrides, rawPageId)
    ) {
      return NOT_FOUND
    }

    const props = await resolveNotionPage(domain, rawPageId)
    if (props.error?.statusCode === 404) return NOT_FOUND

    return { props }
  } catch (err) {
    console.error('page error', domain, rawPageId, err)

    // we don't want to publish the error version of this page, so
    // let next.js know explicitly that incremental SSG failed
    throw err
  }
}

export async function getStaticPaths() {
  const siteMap = await getSiteMap()

  // Combine sitemap paths with URL overrides (e.g., /articles, /notes)
  // URL overrides might not be in the sitemap if not directly linked from root
  const allPageIds = [
    ...new Set([
      ...Object.keys(siteMap.canonicalPageMap),
      ...Object.keys(pageUrlOverrides)
    ])
  ]

  const staticPaths = {
    paths: allPageIds.map((pageId) => ({ params: { pageId } })),
    // Posts are listed as soon as they're published, before the rebuild finishes
    fallback: 'blocking' as const
  }

  return staticPaths
}

export default function NotionDomainDynamicPage(props: PageProps) {
  return <NotionPage {...props} />
}
