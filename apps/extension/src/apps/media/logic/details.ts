import type { Translator } from "#modules/i18n"
import type { MediaItem } from "#modules/media"

export interface DetailRow {
  readonly label: string
  readonly value: string
  readonly href?: string
}

const SYSTEMS: Readonly<Record<string, string>> = {
  mac: "macOS",
  win: "Windows",
  linux: "Linux",
  cros: "ChromeOS",
  android: "Android",
  openbsd: "OpenBSD",
  fuchsia: "Fuchsia",
}

// Not as Chrome names it, `mac arm64`: as people know the system, with the processor after it
const systemNameOf = (system: string) => {
  const [os = "", arch = ""] = system.split(" ")
  const name = SYSTEMS[os] ?? os
  return arch === "" ? name : `${name} (${arch})`
}

const STATES = ["maximized", "fullscreen", "minimized"] as const

const whenTold = <A>(
  value: A | null | undefined,
  row: (told: A) => DetailRow | null,
): DetailRow | null => (value === null || value === undefined ? null : row(value))

export const detailRowsOf = (item: MediaItem, translator: Translator): ReadonlyArray<DetailRow> => {
  const { t, languageTag } = translator
  const number = new Intl.NumberFormat(languageTag, { maximumFractionDigits: 2 })
  const sizeOf = (bytes: number) =>
    new Intl.NumberFormat(languageTag, {
      style: "unit",
      unit: bytes >= 1_000_000 ? "megabyte" : "kilobyte",
      maximumFractionDigits: 1,
    }).format(bytes >= 1_000_000 ? bytes / 1_000_000 : bytes / 1_000)
  const languageOf = (tag: string) => {
    try {
      return new Intl.DisplayNames([languageTag], { type: "language" }).of(tag) ?? tag
    } catch {
      return tag
    }
  }
  const context = item.context
  // Not in the time zone the page is read in: it's told as the clock showed it when it was taken
  const takenAt = new Intl.DateTimeFormat(languageTag, {
    dateStyle: "medium",
    timeStyle: "medium",
    ...(context?.timeZone == null ? {} : { timeZone: context.timeZone }),
  }).format(item.createdAt)
  const publishedOn = (told: string) => {
    const time = Date.parse(told)
    // Not left to Date.parse alone: it reads words such as `Winter 2026` as a day of its choosing
    if (!/^\d{4}-\d{2}-\d{2}/.test(told) || Number.isNaN(time)) return told
    // Not in the time zone it was taken in for a date alone: it's read as midnight in UTC, which is
    // the day before west of it
    const timeZone = /^\d{4}-\d{2}-\d{2}$/.test(told) ? "UTC" : context?.timeZone
    return new Intl.DateTimeFormat(languageTag, {
      dateStyle: "medium",
      ...(timeZone == null ? {} : { timeZone }),
    }).format(time)
  }
  const pairOf = (size: { readonly width: number; readonly height: number }) =>
    `${number.format(size.width)} × ${number.format(size.height)}`
  const rows: Array<DetailRow | null> = [
    item.title === "" ? null : { label: t("media.details.pageTitle"), value: item.title },
    item.pageUrl === ""
      ? null
      : { label: t("media.details.address"), value: item.pageUrl, href: item.pageUrl },
    whenTold(context?.canonicalUrl, (canonicalUrl) =>
      canonicalUrl === item.pageUrl
        ? null
        : {
            label: t("media.details.canonicalUrl"),
            value: canonicalUrl,
            ...(/^https?:\/\//.test(canonicalUrl) ? { href: canonicalUrl } : {}),
          },
    ),
    whenTold(context?.siteName, (siteName) => ({
      label: t("media.details.siteName"),
      value: siteName,
    })),
    whenTold(context?.author, (author) => ({ label: t("media.details.author"), value: author })),
    whenTold(context?.publishedAt, (publishedAt) => ({
      label: t("media.details.published"),
      value: publishedOn(publishedAt),
    })),
    whenTold(context?.description, (description) => ({
      label: t("media.details.description"),
      value: description,
    })),
    { label: t("media.details.taken"), value: takenAt },
    {
      label: t("media.details.picture"),
      value: [`${pairOf(item)} px`, ...(context === null ? [] : [sizeOf(context.fileSize)])].join(
        " · ",
      ),
    },
    whenTold(context?.pixelRatio, (ratio) => ({
      label: t("media.details.pixelRatio"),
      value: `@${number.format(ratio)}x`,
    })),
    whenTold(context?.viewport, (viewport) => ({
      label: t("media.details.viewport"),
      value: `${pairOf(viewport)} px`,
    })),
    whenTold(context?.window, (window) => ({
      label: t("media.details.window"),
      value: [
        pairOf(window),
        ...STATES.filter((state) => state === window.state).map((state) =>
          t(`media.details.windowState.${state}`),
        ),
      ].join(" · "),
    })),
    whenTold(context?.scroll, (scroll) => ({
      label: t("media.details.scroll"),
      value: `${number.format(scroll.top)} / ${number.format(scroll.height)} px`,
    })),
    whenTold(context?.zoom, (zoom) => ({
      label: t("media.details.zoom"),
      value: new Intl.NumberFormat(languageTag, { style: "percent" }).format(zoom),
    })),
    whenTold(context?.colorScheme, (scheme) => ({
      label: t("media.details.colorScheme"),
      value: t(`media.frameScheme.${scheme}`),
    })),
    whenTold(context?.language, (language) => ({
      label: t("media.details.language"),
      value: languageOf(language),
    })),
    whenTold(context?.spaceName, (spaceName) => ({
      label: t("media.details.space"),
      value: spaceName,
    })),
    whenTold(context?.browser, (browser) => ({
      label: t("media.details.browser"),
      value: browser,
    })),
    whenTold(context?.system, (system) => ({
      label: t("media.details.system"),
      value: systemNameOf(system),
    })),
    whenTold(context?.timeZone, (timeZone) => ({
      label: t("media.details.timeZone"),
      value: timeZone,
    })),
  ]
  return rows.filter((row) => row !== null)
}
