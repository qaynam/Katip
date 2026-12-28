const ZOOM_STEPS = [
  0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5,
] as const
const SMALLEST = ZOOM_STEPS[0]
const LARGEST = ZOOM_STEPS[ZOOM_STEPS.length - 1] ?? SMALLEST

// Not compared exactly: a zoom set from a step can come back a hair off it
const NEAR = 0.005

export const nextZoom = (current: number, direction: "In" | "Out"): number =>
  direction === "In"
    ? (ZOOM_STEPS.find((step) => step > current + NEAR) ?? LARGEST)
    : ([...ZOOM_STEPS].reverse().find((step) => step < current - NEAR) ?? SMALLEST)
