/** A license a wallpaper is offered under, with where its terms are written. */
export interface WallpaperLicense {
  readonly name: string
  readonly url: string
}

const UNSPLASH: WallpaperLicense = { name: "Unsplash License", url: "https://unsplash.com/license" }
const CC0: WallpaperLicense = {
  name: "CC0 1.0",
  url: "https://creativecommons.org/publicdomain/zero/1.0/",
}
const NASA: WallpaperLicense = {
  name: "Public domain (NASA)",
  url: "https://www.nasa.gov/nasa-brand-center/images-and-media/",
}

/**
 * A photo the extension offers as a screenshot's background. It is served from
 * `/wallpapers/<file>.webp`, 3840 pixels wide, and from `/wallpapers/<file>-small.webp` for the
 * picker.
 */
export interface Wallpaper {
  readonly file: string
  readonly title: string
  readonly author: string
  readonly source: string
  readonly license: WallpaperLicense
  readonly note?: string
}

/** The wallpapers in the order the extension offers them. */
export const WALLPAPERS: ReadonlyArray<Wallpaper> = [
  {
    file: "waves",
    title: "Blue and orange waves",
    author: "Martin Martz",
    source: "https://unsplash.com/photos/W0NRebXbsjM",
    license: UNSPLASH,
  },
  {
    file: "flow",
    title: "Blue and purple flow",
    author: "Richard Horvath",
    source: "https://unsplash.com/photos/_nWaeTF6qo0",
    license: UNSPLASH,
  },
  {
    file: "yosemite",
    title: "Yosemite Valley",
    author: "Sam Forrest",
    source: "https://unsplash.com/photos/1sQMDxS-cfw",
    license: UNSPLASH,
  },
  {
    file: "dolomites",
    title: "Dolomites",
    author: "Cristina Gottardi",
    source: "https://unsplash.com/photos/CSpjU6hYo_0",
    license: UNSPLASH,
  },
  {
    file: "mountain-layers",
    title: "Misty mountain layers",
    author: "Tobias Rademacher",
    source: "https://unsplash.com/photos/NuBvAE6VfSM",
    license: UNSPLASH,
  },
  {
    file: "orbit",
    title: "Earth from orbit",
    author: "NASA",
    source: "https://unsplash.com/photos/yZygONrUBe8",
    license: UNSPLASH,
  },
  {
    file: "dusk-ridges",
    title: "Ridges at dusk",
    author: "Wilfredo Rodríguez",
    source:
      "https://commons.wikimedia.org/wiki/File:Layered_mountain_landscape_in_Rio_de_Janeiro_state,_Brazil.jpg",
    license: CC0,
  },
  {
    file: "misty-forest",
    title: "Misty forest",
    author: "Mar Mkrtchyan",
    source: "https://commons.wikimedia.org/wiki/File:Misty_forest_on_a_green_slope.jpg",
    license: CC0,
  },
  {
    file: "cloud-sea",
    title: "Sea of clouds",
    author: "NASA, ISS Expedition 34 crew",
    source:
      "https://commons.wikimedia.org/wiki/File:ISS034E016601_-_Stratocumulus_Clouds_-_Pacific_Ocean.jpg",
    license: NASA,
    note: "Edited by Julian Herzog",
  },
  {
    file: "noctilucent-clouds",
    title: "Noctilucent clouds",
    author: "NASA Johnson Space Center",
    source:
      "https://commons.wikimedia.org/wiki/File:Noctilucent_clouds_are_pictured_above_the_North_Pacific_Ocean_(iss073e0257194).jpg",
    license: NASA,
  },
]
