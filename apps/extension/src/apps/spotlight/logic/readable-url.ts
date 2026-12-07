import { Option } from "effect"

// Left escaped: an ASCII character, which may be a reserved one such as / or ?, written escaped so
// as not to act as one; and spaces, controls and invisible characters, which would let one address
// pass for another
const showsUnescaped = (character: string) => /^[^\p{ASCII}\p{C}\p{Z}]$/u.test(character)

// How many bytes the UTF-8 character starting with `lead` takes, or 0 for a byte no character
// starts with
const utf8LengthOf = (lead: number): number => {
  if (lead < 0x80) return 1
  if (lead < 0xc0) return 0
  if (lead < 0xe0) return 2
  if (lead < 0xf0) return 3
  return lead < 0xf8 ? 4 : 0
}

const characterOf = (escapes: string): string | null => {
  try {
    return decodeURIComponent(escapes)
  } catch {
    return null
  }
}

// A character at a time, each left as it was written unless shown. An escape that doesn't start a
// UTF-8 character stays as it is, and the escapes after it are read on their own
const unescapedForReading = (run: string): string => {
  const escapes = run.match(/%[0-9a-f]{2}/gi) ?? []
  let shown = ""
  let at = 0
  while (at < escapes.length) {
    const length = utf8LengthOf(Number.parseInt(escapes[at]?.slice(1) ?? "", 16))
    const written = escapes.slice(at, at + length).join("")
    const character = length === 0 ? null : characterOf(written)
    if (character === null) {
      shown += escapes[at] ?? ""
      at += 1
    } else {
      shown += showsUnescaped(character) ? character : written
      at += length
    }
  }
  return shown
}

/**
 * `url` with its escaped letters shown as the letters, as the browser's address bar shows them:
 * `/%E3%82%B3` as `/コ`. Escapes of ASCII characters, spaces, controls and invisible characters
 * stay as they are.
 */
export const readableAddress = (url: string): string =>
  url.replace(/(?:%[0-9a-f]{2})+/gi, unescapedForReading)

/**
 * The URL as listed: as {@link readableAddress} shows it, without the http(s) scheme, a leading www.
 * or a trailing /.
 */
export const readableUrl = (url: string): string =>
  readableAddress(url)
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/$/, "")

export const hostOf = (url: string): Option.Option<string> =>
  URL.canParse(url)
    ? Option.filter(Option.some(new URL(url).hostname), (host) => host !== "")
    : Option.none()
