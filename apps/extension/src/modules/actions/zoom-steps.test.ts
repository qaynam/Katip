import { describe, expect, it } from "vitest"
import { nextZoom } from "./zoom-steps"

describe("zooming a step", () => {
  it("goes through the browser's own steps", () => {
    expect([
      nextZoom(1, "In"),
      nextZoom(1.1, "In"),
      nextZoom(1, "Out"),
      nextZoom(0.9, "Out"),
    ]).toStrictEqual([1.1, 1.25, 0.9, 0.8])
  })

  it("from between two steps, goes to the next one that way", () => {
    expect([nextZoom(1.2, "In"), nextZoom(1.2, "Out")]).toStrictEqual([1.25, 1.1])
  })

  it("from a hair off a step, goes past that step", () => {
    expect([nextZoom(1.2499, "In"), nextZoom(1.1001, "Out")]).toStrictEqual([1.5, 1])
  })

  it("stays at the largest or the smallest step", () => {
    expect([nextZoom(5, "In"), nextZoom(0.25, "Out")]).toStrictEqual([5, 0.25])
  })
})
