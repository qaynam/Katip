import type { MediaBackground, WallpaperName } from "./media-item"

export const COLOR_BACKGROUNDS: ReadonlyArray<string> = [
  "#ffffff",
  "#f3f0e8",
  "#e8edf3",
  "#fde2e4",
  "#e2f0cb",
  "#ffd6a5",
  "#bde0fe",
  "#cdb4db",
  "#6c757d",
  "#2a2b2f",
  "#14213d",
  "#000000",
]

export const GRADIENT_BACKGROUNDS: ReadonlyArray<Extract<MediaBackground, { _tag: "Gradient" }>> = [
  { _tag: "Gradient", from: "#fbd3c7", to: "#c9d6f6", angle: 135 },
  { _tag: "Gradient", from: "#d8f3dc", to: "#8fd3b4", angle: 135 },
  { _tag: "Gradient", from: "#a8e0f0", to: "#4f7fd6", angle: 135 },
  { _tag: "Gradient", from: "#f9d77e", to: "#ef8a5b", angle: 135 },
  { _tag: "Gradient", from: "#ffafbd", to: "#c9a0dc", angle: 120 },
  { _tag: "Gradient", from: "#84fab0", to: "#8fd3f4", angle: 120 },
  { _tag: "Gradient", from: "#f6d365", to: "#fda085", angle: 160 },
  { _tag: "Gradient", from: "#e0c3fc", to: "#8ec5fc", angle: 160 },
  { _tag: "Gradient", from: "#434343", to: "#000000", angle: 180 },
  { _tag: "Gradient", from: "#3c3f6e", to: "#151826", angle: 160 },
]

export interface Glow {
  readonly color: string
  readonly x: number
  readonly y: number
  readonly reach: number
}

export interface Wallpaper {
  readonly base: string
  readonly glows: ReadonlyArray<Glow>
}

export const WALLPAPERS: Readonly<Record<WallpaperName, Wallpaper>> = {
  Aurora: {
    base: "#0b1a2e",
    glows: [
      { color: "#1fd1b2", x: 0.15, y: 0.2, reach: 0.65 },
      { color: "#7b5cff", x: 0.85, y: 0.3, reach: 0.6 },
      { color: "#1a8cff", x: 0.5, y: 1, reach: 0.7 },
    ],
  },
  Sunset: {
    base: "#ff9a6b",
    glows: [
      { color: "#ffd36e", x: 0.1, y: 0.1, reach: 0.6 },
      { color: "#ff5e8a", x: 0.9, y: 0.4, reach: 0.65 },
      { color: "#7a4cff", x: 0.4, y: 1.05, reach: 0.7 },
    ],
  },
  Lagoon: {
    base: "#0c6e8f",
    glows: [
      { color: "#5ee7df", x: 0.2, y: 0.15, reach: 0.6 },
      { color: "#2c7be5", x: 0.85, y: 0.8, reach: 0.7 },
      { color: "#b4f8c8", x: 0.7, y: 0.05, reach: 0.4 },
    ],
  },
  Meadow: {
    base: "#9bd47a",
    glows: [
      { color: "#f9f871", x: 0.8, y: 0.15, reach: 0.55 },
      { color: "#3fa66b", x: 0.15, y: 0.9, reach: 0.65 },
      { color: "#d9f5be", x: 0.25, y: 0.2, reach: 0.45 },
    ],
  },
  Blossom: {
    base: "#ffd1dc",
    glows: [
      { color: "#ff9ec0", x: 0.85, y: 0.2, reach: 0.55 },
      { color: "#ffe5c4", x: 0.1, y: 0.75, reach: 0.6 },
      { color: "#e3c4ff", x: 0.55, y: 1, reach: 0.5 },
    ],
  },
  Dune: {
    base: "#e9c38f",
    glows: [
      { color: "#f7e1b5", x: 0.2, y: 0.1, reach: 0.6 },
      { color: "#d0864d", x: 0.85, y: 0.9, reach: 0.65 },
      { color: "#f2a65a", x: 0.6, y: 0.4, reach: 0.4 },
    ],
  },
  Nebula: {
    base: "#0d0221",
    glows: [
      { color: "#d6336c", x: 0.25, y: 0.3, reach: 0.55 },
      { color: "#3b5bdb", x: 0.8, y: 0.65, reach: 0.6 },
      { color: "#9c36b5", x: 0.55, y: 0.05, reach: 0.45 },
    ],
  },
  Glacier: {
    base: "#dff3ff",
    glows: [
      { color: "#a5d8ff", x: 0.15, y: 0.85, reach: 0.6 },
      { color: "#ffffff", x: 0.75, y: 0.15, reach: 0.55 },
      { color: "#c5f6fa", x: 0.9, y: 0.9, reach: 0.45 },
    ],
  },
  Ember: {
    base: "#2b0a0a",
    glows: [
      { color: "#ff6b35", x: 0.2, y: 0.85, reach: 0.6 },
      { color: "#c9184a", x: 0.85, y: 0.2, reach: 0.55 },
      { color: "#ffb703", x: 0.5, y: 1.1, reach: 0.45 },
    ],
  },
  Mist: {
    base: "#cfd8e3",
    glows: [
      { color: "#eef2f7", x: 0.25, y: 0.2, reach: 0.6 },
      { color: "#a9b8cc", x: 0.85, y: 0.85, reach: 0.6 },
      { color: "#dde3ec", x: 0.75, y: 0.25, reach: 0.4 },
    ],
  },
}
