import { describe, expect, it } from "vitest"
import { mediaFileName, pngSizeOf } from "./media-file-name"

const takenAt = new Date(2026, 11, 27, 14, 3, 9)

describe("the file a picture is saved as", () => {
  it("is named after the page and when the picture was taken", () => {
    expect(mediaFileName("Katip", takenAt)).toBe("Katip 2026-12-27 14.03.09.png")
  })

  it("has hyphens for the characters a file name can't hold, and one space between words", () => {
    expect(mediaFileName('Guide: a/b  "draft"?', takenAt)).toBe(
      "Guide- a-b -draft-- 2026-12-27 14.03.09.png",
    )
  })

  it("for a page with no title, goes by Screenshot", () => {
    expect(mediaFileName("  ", takenAt)).toBe("Screenshot 2026-12-27 14.03.09.png")
  })

  it("keeps a long title to its first hundred characters", () => {
    expect(mediaFileName("a".repeat(150), takenAt)).toBe(
      `${"a".repeat(100)} 2026-12-27 14.03.09.png`,
    )
  })
})

describe("the size a PNG says it is", () => {
  const header = (width: number, height: number) => {
    const bytes = new Uint8Array(24)
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const view = new DataView(bytes.buffer)
    view.setUint32(16, width)
    view.setUint32(20, height)
    return bytes
  }

  it("is read from its header", () => {
    expect(pngSizeOf(header(2560, 1440))).toStrictEqual({ width: 2560, height: 1440 })
  })

  it("is none for bytes that aren't a PNG", () => {
    expect(pngSizeOf(new TextEncoder().encode("not a picture, though long enough"))).toBeNull()
  })
})
