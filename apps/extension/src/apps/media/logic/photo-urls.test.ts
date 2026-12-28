import { describe, expect, it, vi } from "vitest"
import { photoUrlsOf } from "./photo-urls"

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

const accessCounting = () => {
  let made = 0
  const released: Array<string> = []
  return {
    released,
    access: {
      urlOf: () => `blob:photo-${++made}`,
      release: (url: string) => void released.push(url),
    },
  }
}

describe("photoUrlsOf", () => {
  it("shows a photo once it's loaded, loading each size of it only once", async () => {
    const fileOf = vi.fn(() => Promise.resolve(new Blob(["photo"])))
    const photos = photoUrlsOf({ fileOf }, accessCounting().access)

    const before = photos.urlOf("Waves", "Small")
    photos.load("Waves", "Small")
    photos.load("Waves", "Small")
    await settle()
    photos.load("Waves", "Small")

    expect([
      before,
      photos.urlOf("Waves", "Small"),
      photos.urlOf("Waves", "Full"),
      fileOf.mock.calls.length,
    ]).toStrictEqual([null, "blob:photo-1", null, 1])
  })

  it("tells when a photo couldn't be loaded, and tries it again when asked", async () => {
    const fileOf = vi
      .fn<(url: string) => Promise<Blob>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(new Blob(["photo"]))
    const photos = photoUrlsOf({ fileOf }, accessCounting().access)

    photos.load("Flow", "Small")
    await settle()
    const failedFirst = photos.hasFailed()
    photos.load("Flow", "Small")
    await settle()

    expect([failedFirst, photos.hasFailed(), photos.urlOf("Flow", "Small")]).toStrictEqual([
      true,
      false,
      "blob:photo-1",
    ])
  })

  it("lets go of the addresses it made, and of a photo that arrives after", async () => {
    let arrive = (_file: Blob) => {}
    const fileOf = vi
      .fn<(url: string) => Promise<Blob>>()
      .mockResolvedValueOnce(new Blob(["photo"]))
      .mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)))
    const { access, released } = accessCounting()
    const photos = photoUrlsOf({ fileOf }, access)

    photos.load("Orbit", "Small")
    await settle()
    photos.load("Orbit", "Full")
    photos.release()
    arrive(new Blob(["late"]))
    await settle()

    expect([released, photos.urlOf("Orbit", "Small"), photos.urlOf("Orbit", "Full")]).toStrictEqual(
      [["blob:photo-1"], null, null],
    )
  })
})
