import { describe, expect, it } from "vitest"
import { searchTerms } from "#modules/spotlight"
import { markedDetail, markedPieces } from "./marked-text"

const marks = (pieces: ReadonlyArray<{ text: string; isMarked: boolean }>) =>
  pieces.map(({ text, isMarked }) => (isMarked ? `[${text}]` : text)).join("")

describe("a title with what was typed marked", () => {
  it("marks each place a term occurs, keeping the title's own letters", () => {
    expect(marks(markedPieces("Amazon | 本, ファッション | アマゾン", searchTerms("ama")))).toBe(
      "[Ama]zon | 本, ファッション | アマゾン",
    )
  })

  it("marks every term typed", () => {
    expect(marks(markedPieces("Google Docs – Design review", searchTerms("docs rev")))).toBe(
      "Google [Docs] – Design [rev]iew",
    )
  })

  it("is the title alone, unmarked, when nothing was typed", () => {
    expect(markedPieces("Amazon", [])).toStrictEqual([{ text: "Amazon", isMarked: false }])
  })
})

describe("the line under a title with what was typed marked", () => {
  it("marks the address alone, joining the pieces with a dot", () => {
    expect(
      marks(
        markedDetail(
          [
            { text: "amazon.co.jp/s?k=コーヒー", isAddress: true },
            { text: "3 hours ago", isAddress: false },
          ],
          searchTerms("o コーヒー"),
        ),
      ),
    ).toBe("amaz[o]n.c[o].jp/s?k=[コーヒー] · 3 hours ago")
  })

  it("finds a term typed with its scheme and www. in the address listed without them", () => {
    expect(
      marks(
        markedDetail(
          [{ text: "amazon.co.jp/ref=nav_logo", isAddress: true }],
          searchTerms("https://www.amazon.co.jp"),
        ),
      ),
    ).toBe("[amazon.co.jp]/ref=nav_logo")
  })
})
