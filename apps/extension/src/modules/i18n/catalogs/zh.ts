import type { Catalog } from "../catalog"
import { common } from "./zh/common"
import { options } from "./zh/options"
import { actions } from "./zh/actions"
import { sidepanel } from "./zh/sidepanel"
import { spotlight } from "./zh/spotlight"
import { switcher } from "./zh/switcher"
import { background } from "./zh/background"
import { manifest } from "./zh/manifest"
import { onboarding } from "./zh/onboarding"
import { media } from "./zh/media"

export const zh: Catalog = {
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
