import type { Catalog, EnglishMessage, MessageKey } from "./catalog"
import { languageTagOf, type Locale, type TextDirection, textDirectionOf } from "./locale"
import type { Message, MessageParams, PlaceholderNames } from "./message"

/**
 * A message without placeholders takes only the key; one with placeholders takes a value for every
 * name in the English message.
 */
export type MessageArgs<K extends MessageKey> = [PlaceholderNames<EnglishMessage<K>>] extends [
  never,
]
  ? []
  : [params: MessageParams<EnglishMessage<K>>]

type ParamValues = Readonly<Record<string, string | number>>

const PLACEHOLDER = /\{(\w+)\}/g

export interface Duration {
  readonly value: number
  readonly unit: "minute" | "hour" | "day" | "week"
}

const durationMessages = {
  minute: "common.duration.minute",
  hour: "common.duration.hour",
  day: "common.duration.day",
  week: "common.duration.week",
} as const satisfies Record<Duration["unit"], MessageKey>

type DurationKey = (typeof durationMessages)[Duration["unit"]]

/** Translates the keys `K`, every key unless narrowed. */
export interface Translator<K extends MessageKey = MessageKey> {
  readonly locale: Locale
  /** The language tag for `<html lang>` and `lang` attributes. */
  readonly languageTag: string
  /** The direction the language is written in, for `<html dir>` and `dir` attributes. */
  readonly textDirection: TextDirection
  t<Key extends K>(key: Key, ...args: MessageArgs<Key>): string
  /**
   * A negative `value` is in the past, a positive one in the future. Where the language has a
   * wording without a number, such as "yesterday" or "now", that wording is used.
   */
  relativeTime(value: number, unit: Intl.RelativeTimeFormatUnit): string
  /** A length of time written as a number and a unit, such as "6 hours". */
  duration(duration: Duration): string
  /** The name of `locale`'s language, written in this translator's language. */
  languageName(locale: Locale): string
}

/**
 * A translator into `locale`, from that language's catalog or the part of it holding the keys `K`.
 */
export const translatorOf = <K extends MessageKey>(
  locale: Locale,
  catalog: Pick<Catalog, K | DurationKey>,
): Translator<K> => {
  const languageTag = languageTagOf(locale)
  const messages: Readonly<Record<K | DurationKey, Message>> = catalog
  const pluralRules = new Intl.PluralRules(languageTag)
  const numberFormat = new Intl.NumberFormat(languageTag)
  // Not made with the translator: the first of each in a process takes milliseconds to set up, and
  // most translators never write a relative time or a language's name
  let relativeTimeFormat: Intl.RelativeTimeFormat | undefined
  let languageNames: Intl.DisplayNames | undefined

  const textFor = (message: Message, params: ParamValues): string => {
    if (typeof message === "string") return message
    const count = params["count"]
    const selected = typeof count === "number" ? message[pluralRules.select(count)] : undefined
    return selected ?? message.other
  }

  const fillPlaceholders = (text: string, params: ParamValues) =>
    text.replace(PLACEHOLDER, (placeholder, name: string) => {
      const value = params[name]
      if (value === undefined) return placeholder
      return typeof value === "number" ? numberFormat.format(value) : value
    })

  const t = (key: K | DurationKey, params: ParamValues = {}) =>
    fillPlaceholders(textFor(messages[key], params), params)

  return {
    locale,
    languageTag,
    textDirection: textDirectionOf(locale),
    t,
    relativeTime: (value, unit) => {
      relativeTimeFormat ??= new Intl.RelativeTimeFormat(languageTag, { numeric: "auto" })
      return relativeTimeFormat.format(value, unit)
    },
    duration: ({ value, unit }) => t(durationMessages[unit], { count: value }),
    languageName: (named) => {
      languageNames ??= new Intl.DisplayNames([languageTag], { type: "language" })
      return languageNames.of(languageTagOf(named)) ?? languageTagOf(named)
    },
  }
}
