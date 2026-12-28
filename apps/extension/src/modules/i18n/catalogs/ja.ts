import type { Catalog } from "../catalog"
import { common } from "./ja/common"
import { options } from "./ja/options"
import { actions } from "./ja/actions"
import { sidepanel } from "./ja/sidepanel"
import { spotlight } from "./ja/spotlight"
import { switcher } from "./ja/switcher"
import { background } from "./ja/background"
import { manifest } from "./ja/manifest"
import { onboarding } from "./ja/onboarding"
import { media } from "./ja/media"

export const ja: Catalog = {
  ...common,
  ...options,
  ...actions,
  ...sidepanel,
  ...spotlight,
  ...switcher,
  ...background,
  ...manifest,
  ...onboarding,
  ...media,
}
