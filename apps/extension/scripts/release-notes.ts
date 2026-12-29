const VERSION_HEADING = /^## (Unreleased|\d\S*)/

/**
 * The notes of `version` in a changelog: everything under its `## <version>` heading, up to the next
 * version heading. The heading may go on with the release date, as in `## 1.2.0 — 2026-11-05`.
 *
 * @throws Error when the changelog has no heading for `version`, or nothing under it.
 */
export const releaseNotesOf = (changelog: string, version: string): string => {
  const lines = changelog.split("\n")
  const start = lines.findIndex((line) => VERSION_HEADING.exec(line)?.[1] === version)
  if (start === -1) throw new Error(`CHANGELOG.md has no "## ${version}" section`)
  const end = lines.findIndex((line, index) => index > start && VERSION_HEADING.test(line))
  const notes = lines
    .slice(start + 1, end === -1 ? undefined : end)
    .join("\n")
    .trim()
  if (notes === "") throw new Error(`The "## ${version}" section of CHANGELOG.md is empty`)
  return notes
}

/** How many changes a version's notes list under each of New, Improved and Fixed. */
export interface ReleaseCounts {
  readonly new: number
  readonly improved: number
  readonly fixed: number
}

const KIND_HEADINGS: ReadonlyArray<readonly [RegExp, keyof ReleaseCounts]> = [
  [/^### .*\bNew\b/, "new"],
  [/^### .*\bImproved\b/, "improved"],
  [/^### .*\bFixed\b/, "fixed"],
]

/**
 * How many changes the English notes of `version` list under each kind: a change is a `####`
 * heading, or a `- ` item in the notes of versions written as lists, outside any such heading.
 * Null when the changelog has no notes for `version`, as between releases.
 */
export const releaseCountsOf = (changelog: string, version: string): ReleaseCounts | null => {
  let notes: string
  try {
    notes = releaseNotesOf(changelog, version)
  } catch {
    return null
  }
  const counts = { new: 0, improved: 0, fixed: 0 }
  let inEnglish = false
  let kind: keyof ReleaseCounts | null = null
  let underHeading = false
  for (const line of notes.split("\n")) {
    if (line.startsWith("## ")) {
      inEnglish = line === "## English"
      kind = null
    } else if (inEnglish && line.startsWith("### ")) {
      kind = KIND_HEADINGS.find(([heading]) => heading.test(line))?.[1] ?? null
      underHeading = false
    } else if (inEnglish && kind !== null && line.startsWith("#### ")) {
      counts[kind] += 1
      underHeading = true
    } else if (inEnglish && kind !== null && !underHeading && line.startsWith("- ")) {
      counts[kind] += 1
    }
  }
  return counts
}
