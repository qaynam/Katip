import { describe, expect, it } from "vitest"
import { browserNameOf } from "./screenshot-context"

const chromeAgent =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36"

describe("the browser a screenshot was taken in", () => {
  it("goes by the name the browser gives itself among its brands, rather than Chromium's", () => {
    expect(
      browserNameOf(
        [
          { brand: "Not)A;Brand", version: "8" },
          { brand: "Chromium", version: "156" },
          { brand: "Brave", version: "156" },
        ],
        chromeAgent,
      ),
    ).toBe("Brave 156")
  })

  it("is Chromium for a browser that gives no name of its own among its brands", () => {
    expect(
      browserNameOf(
        [
          { brand: "Chromium", version: "156" },
          { brand: "Not_A Brand", version: "24" },
        ],
        chromeAgent,
      ),
    ).toBe("Chromium 156")
  })

  it("without brands, is read from the user agent, or is unknown", () => {
    expect([
      browserNameOf(undefined, chromeAgent),
      browserNameOf(undefined, "Node.js/24"),
    ]).toStrictEqual(["Chrome 156", null])
  })
})
