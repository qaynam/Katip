import { Option, Schema } from "effect"
import { MediaId } from "#modules/media"

export const MEDIA_PAGE_PATH = "media/index.html"

export const mediaPageUrl = (extensionOrigin: string, id: Option.Option<MediaId>): string =>
  new URL(
    Option.match(id, {
      onNone: () => MEDIA_PAGE_PATH,
      onSome: (shown) => `${MEDIA_PAGE_PATH}#${encodeURIComponent(shown)}`,
    }),
    extensionOrigin,
  ).href

const decodeMediaId = Schema.decodeUnknownOption(MediaId)

export const mediaIdOfHash = (hash: string): Option.Option<MediaId> => {
  const named = decodeURIComponent(hash.replace(/^#/, ""))
  return named === "" ? Option.none() : decodeMediaId(named)
}
