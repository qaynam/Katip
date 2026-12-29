import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { inlineHtml, releasesIn } from "./changelog.ts"

const CHANGELOG_MD = readFileSync(new URL("../../../CHANGELOG.md", import.meta.url), "utf8")

const notes = (body: string) => `# Changelog\n\nIntro.\n\n${body}`

describe("releasesIn", () => {
  it("reads every released version of CHANGELOG.md, newest first", () => {
    const releases = releasesIn(CHANGELOG_MD)

    expect(releases.at(-1)).toMatchObject({ version: "1.0.0", date: "2026-11-03" })
    expect(releases.map((release) => release.date)).toEqual(
      releases
        .map((release) => release.date)
        .toSorted()
        .toReversed(),
    )
    for (const release of releases) {
      expect(release.summary).not.toBe("")
      expect(release.groups.length).toBeGreaterThan(0)
    }
  })

  it("keeps the English notes only", () => {
    const text = JSON.stringify(releasesIn(CHANGELOG_MD))

    expect(text).not.toMatch(/[ぁ-んァ-ン]/)
  })

  it("leaves unreleased changes out", () => {
    const releases = releasesIn(
      notes(
        "## Unreleased\n\n## English\n\nSoon.\n\n### 🚀 New\n\n- **Next** — Not out yet.\n\n" +
          "## 1.1.0 — 2026-11-04\n\n## English\n\nOut now.\n\n### 🐛 Fixed\n\n- **Done** — Shipped.\n",
      ),
    )

    expect(releases.map((release) => release.version)).toEqual(["1.1.0"])
  })

  it("groups the changes under New, Improved and Fixed, in the order they come", () => {
    const [release] = releasesIn(
      notes(
        "## 1.2.0 — 2026-11-05\n\n## English\n\nTwo lines\nof summary.\n\n" +
          "### ✨ Improved\n\n- **Faster** — It is faster.\n- **Smaller** — It is smaller.\n\n" +
          "### 🐛 Fixed\n\n- **Crash** — It no longer crashes.\n\n" +
          "## 日本語\n\n要約。\n\n### 🐛 修正\n\n- **クラッシュ** — 直りました。\n",
      ),
    )

    expect(release).toEqual({
      version: "1.2.0",
      date: "2026-11-05",
      summary: "Two lines of summary.",
      groups: [
        {
          kind: "improved",
          changes: [
            { name: "Faster", paragraphs: ["It is faster."], points: [], images: [] },
            { name: "Smaller", paragraphs: ["It is smaller."], points: [], images: [] },
          ],
        },
        {
          kind: "fixed",
          changes: [
            { name: "Crash", paragraphs: ["It no longer crashes."], points: [], images: [] },
          ],
        },
      ],
    })
  })

  it("reads a change under a heading of its own, with the paragraphs under it", () => {
    const [release] = releasesIn(
      notes(
        "## 1.2.0 — 2026-11-05\n\n## English\n\nSummary.\n\n### ✨ Improved\n\n" +
          "#### Faster\n\nIt is faster\nthan it was.\n\nTwice as **fast**.\n\n" +
          "#### Smaller\n\nIt is smaller.\n",
      ),
    )

    expect(release?.groups).toEqual([
      {
        kind: "improved",
        changes: [
          {
            name: "Faster",
            paragraphs: ["It is faster than it was.", "Twice as <strong>fast</strong>."],
            points: [],
            images: [],
          },
          { name: "Smaller", paragraphs: ["It is smaller."], points: [], images: [] },
        ],
      },
    ])
  })

  it("reads the images on Gyazo that end a change under a heading of its own", () => {
    const [release] = releasesIn(
      notes(
        "## 1.8.0 — 2026-11-07\n\n## English\n\nSummary.\n\n### ✨ Improved\n\n" +
          "#### Cards\n\nThey are one.\n\n![Before and after](https://i.gyazo.com/abc.png)\n",
      ),
    )

    expect(release?.groups[0]?.changes).toEqual([
      {
        name: "Cards",
        paragraphs: ["They are one."],
        points: [],
        images: [{ src: "https://i.gyazo.com/abc.png", alt: "Before and after" }],
      },
    ])
  })

  it("refuses an image from anywhere but Gyazo, which the site would leave out", () => {
    expect(() =>
      releasesIn(
        notes(
          "## 1.8.0 — 2026-11-07\n\n## English\n\nSummary.\n\n### ✨ Improved\n\n" +
            "#### Cards\n\nThey are one.\n\n![Before and after](https://example.com/a.png)\n",
        ),
      ),
    ).toThrow(/1\.8\.0 that can't be read: !\[Before and after\]/)
  })

  it("refuses a paragraph after a change's images, which the site shows last", () => {
    expect(() =>
      releasesIn(
        notes(
          "## 1.8.0 — 2026-11-07\n\n## English\n\nSummary.\n\n### ✨ Improved\n\n" +
            "#### Cards\n\nThey are one.\n\n![Before and after](https://i.gyazo.com/abc.png)\n\n" +
            "And more.\n",
        ),
      ),
    ).toThrow(/1\.8\.0 that can't be read: And more/)
  })

  it("refuses a change's heading with nothing under it", () => {
    expect(() =>
      releasesIn(
        notes(
          "## 1.6.0 — 2026-11-06\n\n## English\n\nSummary.\n\n### 🚀 New\n\n" +
            "#### Empty\n\n#### Full\n\nIt is here.\n",
        ),
      ),
    ).toThrow(/nothing under "Empty" in 1\.6\.0/)
  })

  it("reads the list under a change's heading, after its paragraphs and before its images", () => {
    const [release] = releasesIn(
      notes(
        "## 1.7.0 — 2026-11-06\n\n## English\n\nSummary.\n\n### 🚀 New\n\n" +
          "#### Lists\n\nIt has:\n\n- an item\n- **another** — and `more`\n\n" +
          "![The items](https://i.gyazo.com/abc.png)\n\n" +
          "#### Points\n\n- only a list\n",
      ),
    )

    expect(release?.groups[0]?.changes).toEqual([
      {
        name: "Lists",
        paragraphs: ["It has:"],
        points: ["an item", "<strong>another</strong> — and <code>more</code>"],
        images: [{ src: "https://i.gyazo.com/abc.png", alt: "The items" }],
      },
      { name: "Points", paragraphs: [], points: ["only a list"], images: [] },
    ])
  })

  it("refuses a paragraph after a change's list, which the site shows after the paragraphs", () => {
    expect(() =>
      releasesIn(
        notes(
          "## 1.7.0 — 2026-11-06\n\n## English\n\nSummary.\n\n### 🚀 New\n\n" +
            "#### Lists\n\n- an item\n\nAnd more.\n",
        ),
      ),
    ).toThrow(/1\.7\.0 that can't be read: And more/)
  })

  it("refuses a line it can't place, rather than leave it out", () => {
    expect(() =>
      releasesIn(
        notes("## 1.3.0 — 2026-11-06\n\n## English\n\nSummary.\n\n### 🚀 New\n\nA stray line.\n"),
      ),
    ).toThrow(/1\.3\.0 that can't be read: A stray line/)
  })

  it("refuses a version without a summary or changes", () => {
    expect(() =>
      releasesIn(notes("## 1.4.0 — 2026-11-06\n\n## English\n\n### 🚀 New\n\n- **A** — B.\n")),
    ).toThrow(/1\.4\.0 .* need a summary/)
    expect(() => releasesIn(notes("## 1.5.0 — 2026-11-06\n\n## English\n\nSummary.\n"))).toThrow(
      /1\.5\.0/,
    )
  })
})

describe("inlineHtml", () => {
  it("turns code spans and strong text into HTML", () => {
    expect(inlineHtml("Type `!gh katip` for **GitHub**")).toBe(
      "Type <code>!gh katip</code> for <strong>GitHub</strong>",
    )
  })

  it("shows HTML in the text as text, inside code spans too", () => {
    expect(inlineHtml("<b>bold</b> & `<i>`")).toBe(
      "&lt;b&gt;bold&lt;/b&gt; &amp; <code>&lt;i&gt;</code>",
    )
  })

  it("leaves the inside of a code span as written", () => {
    expect(inlineHtml("`**not bold**`")).toBe("<code>**not bold**</code>")
  })
})
