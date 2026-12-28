import { Option } from "effect"

export interface UrlInput {
  readonly url: string
  readonly isExplicit: boolean
}

// Only schemes that open a page. Opening javascript: and the like would run a script just because
// it was pasted in
const openableScheme = /^(https?|file|ftp|chrome|chrome-extension|about|view-source):/i

// Only localhost, IPv4 addresses and domain names ending in a label of two or more letters.
// IPv6 addresses and dotless intranet host names open only when the scheme is spelled out
const localHost = /^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?([/?#].*)?$/i
const domainName = /^([\p{L}\p{N}-]+\.)+\p{L}{2,}(:\d+)?([/?#].*)?$/u

// Not // at the start, which begins a URL without its scheme, nor ~, which only a shell expands
const unixPath = /^\/(?!\/)/
const windowsPath = /^[a-z]:[\\/]/i

// Not refused for its spaces as other input is: file names hold them, and a copied path or file
// URL keeps them unescaped. Tabs and line breaks still mark the input as text
const onlySpacesBetween = (input: string) => !/[^\S ]/.test(input)

export const isFileUrl = (url: string): boolean => /^file:/i.test(url)

const parseable = (url: string): Option.Option<string> =>
  URL.canParse(url) ? Option.some(url) : Option.none()

const fileUrl = (url: string): Option.Option<string> =>
  Option.map(parseable(url), (parsed) => new URL(parsed).href)

// Not parsed as typed: a # or ? in a file name would end its path, and a % would start an escape
const fileUrlOfPath = (path: string): Option.Option<string> => {
  const escaped = (windowsPath.test(path) ? `/${path.replaceAll("\\", "/")}` : path).replace(
    /[%#?]/g,
    encodeURIComponent,
  )
  return fileUrl(`file://${escaped}`)
}

/** The URL to open when the input looks like one, or none when it doesn't. */
export const urlFromInput = (input: string): Option.Option<UrlInput> => {
  const trimmed = input.trim()
  if (trimmed === "") return Option.none()
  const explicit = (url: Option.Option<string>) =>
    Option.map(url, (opened) => ({ url: opened, isExplicit: true }))
  if (unixPath.test(trimmed) || windowsPath.test(trimmed)) {
    return onlySpacesBetween(trimmed) ? explicit(fileUrlOfPath(trimmed)) : Option.none()
  }
  if (isFileUrl(trimmed)) {
    return onlySpacesBetween(trimmed) ? explicit(fileUrl(trimmed)) : Option.none()
  }
  if (/\s/.test(trimmed)) return Option.none()
  if (openableScheme.test(trimmed)) return explicit(parseable(trimmed))
  const withScheme = localHost.test(trimmed)
    ? Option.some(`http://${trimmed}`)
    : domainName.test(trimmed)
      ? Option.some(`https://${trimmed}`)
      : Option.none<string>()
  return withScheme.pipe(
    Option.flatMap(parseable),
    Option.map((url) => ({ url, isExplicit: false })),
  )
}
