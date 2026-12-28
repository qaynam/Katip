const TAKEN_WHOLE = 64
const TAKEN_AT_EACH_END = 24

// Not encodeURIComponent alone: it leaves `-` as it is, which a text directive reads as the mark of
// a prefix or a suffix
const directiveTextOf = (text: string) => encodeURIComponent(text).replaceAll("-", "%2D")

const wordsOf = (text: string) =>
  [...new Intl.Segmenter(undefined, { granularity: "word" }).segment(text)].map(
    ({ segment }) => segment,
  )

const firstWordsOf = (words: ReadonlyArray<string>) => {
  let taken = ""
  for (const word of words) {
    taken += word
    if (taken.trim().length >= TAKEN_AT_EACH_END) break
  }
  return taken.trim()
}

const lastWordsOf = (words: ReadonlyArray<string>) => {
  let taken = ""
  for (const word of [...words].reverse()) {
    taken = word + taken
    if (taken.trim().length >= TAKEN_AT_EACH_END) break
  }
  return taken.trim()
}

// Not the whole of a long text: the link would grow with it, while its first and last words are
// enough for the browser to find it
const textDirectiveOf = (text: string) => {
  const words = wordsOf(text)
  const start = firstWordsOf(words)
  const end = lastWordsOf(words)
  return text.length <= TAKEN_WHOLE || start.length + end.length >= text.length
    ? `text=${directiveTextOf(text)}`
    : `text=${directiveTextOf(start)},${directiveTextOf(end)}`
}

export const spotLinkOf = (pageUrl: string, text: string | null): string | null => {
  const found = text?.trim() ?? ""
  if (found === "" || !URL.canParse(pageUrl)) return null
  const url = new URL(pageUrl)
  if (url.protocol !== "https:" && url.protocol !== "http:") return null
  const [fragment = ""] = url.hash.split(":~:")
  url.hash = ""
  return `${url.href}${fragment === "" ? "#" : fragment}:~:${textDirectiveOf(found)}`
}
