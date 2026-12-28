import type { PhotoName } from "./media-item"

// Not from Katip's site in a development build: there they're read from apps/web's `astro dev`, so
// photos added to it are seen before they're deployed
const PHOTO_SITE =
  import.meta.env.MODE === "development"
    ? "http://localhost:4321/wallpapers/"
    : "https://katip.qaynam.dev/wallpapers/"

export const PHOTO_CREDITS_URL = "https://katip.qaynam.dev/credits/"

export interface Photo {
  readonly file: string
  readonly author: string
  readonly tone: string
}

export const PHOTOS: Readonly<Record<PhotoName, Photo>> = {
  Waves: { file: "waves", author: "Martin Martz", tone: "#6d4a58" },
  Flow: { file: "flow", author: "Richard Horvath", tone: "#1d2991" },
  Yosemite: { file: "yosemite", author: "Sam Forrest", tone: "#636e6a" },
  Dolomites: { file: "dolomites", author: "Cristina Gottardi", tone: "#707e83" },
  MountainLayers: { file: "mountain-layers", author: "Tobias Rademacher", tone: "#84878c" },
  Orbit: { file: "orbit", author: "NASA", tone: "#7a8795" },
  DuskRidges: { file: "dusk-ridges", author: "Wilfredo Rodríguez", tone: "#5b6171" },
  MistyForest: { file: "misty-forest", author: "Mar Mkrtchyan", tone: "#415c54" },
  CloudSea: { file: "cloud-sea", author: "NASA", tone: "#666c6f" },
  NoctilucentClouds: { file: "noctilucent-clouds", author: "NASA", tone: "#16181b" },
}

export type PhotoSize = "Full" | "Small"

export const photoUrlOf = (name: PhotoName, size: PhotoSize): string =>
  `${PHOTO_SITE}${PHOTOS[name].file}${size === "Small" ? "-small" : ""}.webp`
