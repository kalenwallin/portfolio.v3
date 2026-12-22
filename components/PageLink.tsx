import Link from 'next/link'
import type * as React from 'react'

type PageLinkProps = React.ComponentPropsWithoutRef<'a'>

/**
 * Navigates client-side from collection cards, so that a card's cover can morph
 * into the page's cover. react-notion-x ignores `nextLink` for page links, so
 * they'd otherwise load a new document.
 */
export function PageLink({ href, children, ...props }: PageLinkProps) {
  const isCard = props.className?.split(' ').includes('notion-collection-card')

  if (!isCard || !href) {
    return (
      <a href={href} {...props}>
        {children}
      </a>
    )
  }

  // Without viewport prefetching, Next.js still prefetches on hover and touch
  return (
    <Link href={href} prefetch={false} {...props}>
      {children}
    </Link>
  )
}
