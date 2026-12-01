/** How many changes a version's notes list under each of New, Improved and Fixed. */
export interface ReleaseCounts {
  readonly new: number
  readonly improved: number
  readonly fixed: number
}

/** What the update card at the bottom of the sidebar tells about. */
export type UpdateNews =
  /** A release on GitHub later than the version installed, for Katip updated by hand from there. */
  | { readonly _tag: "Available"; readonly version: string; readonly pageUrl: string }
  /** The version Katip was just updated to. */
  | {
      readonly _tag: "Updated"
      readonly version: string
      readonly pageUrl: string
      /** How many changes its notes list of each kind; null when unknown. */
      readonly counts: ReleaseCounts | null
    }
