interface ImportMetaEnv {
  /** When the commit the build was made from was committed, in ISO 8601. Empty when unknown. */
  readonly KATIP_COMMITTED_AT: string
  /**
   * Whether this build is updated by hand from Katip's GitHub releases, so Katip tells about newer
   * ones. False in the Chrome Web Store's package, which the store updates.
   */
  readonly KATIP_UPDATED_FROM_GITHUB: boolean
  /**
   * How many changes the notes of the version built list under New, Improved and Fixed, from
   * CHANGELOG.md. Null when it has no notes for the version.
   */
  readonly KATIP_RELEASE_COUNTS: {
    readonly new: number
    readonly improved: number
    readonly fixed: number
  } | null
}
