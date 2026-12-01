import type { Catalog, MessageKey } from "./catalog"
import { common as enCommon } from "./catalogs/en/common"
import { switcher as enSwitcher } from "./catalogs/en/switcher"
import { common as esCommon } from "./catalogs/es/common"
import { switcher as esSwitcher } from "./catalogs/es/switcher"
import { common as jaCommon } from "./catalogs/ja/common"
import { switcher as jaSwitcher } from "./catalogs/ja/switcher"
import { common as zhCommon } from "./catalogs/zh/common"
import { switcher as zhSwitcher } from "./catalogs/zh/switcher"
import type { Locale } from "./locale"

/** The keys of the messages the tab switcher shows. */
export type SwitcherMessageKey = Extract<MessageKey, `switcher.${string}` | `common.${string}`>

/**
 * The part of each catalog the tab switcher shows.
 *
 * @remarks
 * Built into its script, for the reason the Command Palette's are (see spotlight-catalogs.ts).
 */
export const switcherCatalogs: {
  readonly [L in Locale]: Pick<Catalog, SwitcherMessageKey>
} = {
  en: { ...enCommon, ...enSwitcher },
  es: { ...esCommon, ...esSwitcher },
  ja: { ...jaCommon, ...jaSwitcher },
  zh: { ...zhCommon, ...zhSwitcher },
}
