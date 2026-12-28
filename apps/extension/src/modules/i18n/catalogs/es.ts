import type { Catalog } from "../catalog"
import { common } from "./es/common"
import { options } from "./es/options"
import { actions } from "./es/actions"
import { sidepanel } from "./es/sidepanel"
import { spotlight } from "./es/spotlight"
import { switcher } from "./es/switcher"
import { background } from "./es/background"
import { manifest } from "./es/manifest"
import { onboarding } from "./es/onboarding"
import { media } from "./es/media"

export const es: Catalog = {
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
