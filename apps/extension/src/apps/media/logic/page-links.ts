import type { PageLink } from "#modules/media"

export interface ShownLink {
  readonly text: string
  readonly href: string
  readonly place: string
}

export interface LinkGroups {
  readonly internal: ReadonlyArray<ShownLink>
  readonly external: ReadonlyArray<ShownLink>
}

const siteOf = (url: URL) => url.host.replace(/^www\./, "")

const FOLLOWED = new Set(["https:", "http:", "mailto:", "tel:"])

export const linkGroupsOf = (pageUrl: string, links: ReadonlyArray<PageLink>): LinkGroups => {
  const pageSite = URL.canParse(pageUrl) ? siteOf(new URL(pageUrl)) || null : null
  const internal: Array<ShownLink> = []
  const external: Array<ShownLink> = []
  for (const link of links) {
    if (!URL.canParse(link.href)) continue
    const url = new URL(link.href)
    if (!FOLLOWED.has(url.protocol)) continue
    const site = siteOf(url)
    const isInternal = pageSite !== null && site === pageSite
    const place = isInternal
      ? `${url.pathname}${url.search}${url.hash}`
      : site === ""
        ? link.href
        : site
    const shown = { text: link.text === "" ? link.href : link.text, href: link.href, place }
    ;(isInternal ? internal : external).push(shown)
  }
  return { internal, external }
}
