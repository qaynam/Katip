import type { Action } from "#modules/actions"
import type { SpotlightMessageKey, Translator } from "#modules/i18n"
import type { SpotlightResult } from "#protocol"

type NamingAction = Extract<Action, { readonly _tag: "RenameTab" | "CreateSpace" | "RenameSpace" }>

export interface Naming {
  readonly action: NamingAction
  readonly title: string
}

const namesSomething = (action: Action): action is NamingAction =>
  action._tag === "RenameTab" || action._tag === "CreateSpace" || action._tag === "RenameSpace"

export const namingOnChoosing = (result: SpotlightResult): Naming | null =>
  result._tag === "Action" && namesSomething(result.action)
    ? { action: result.action, title: result.title }
    : null

const placeholders = {
  RenameTab: "spotlight.naming.tab.placeholder",
  CreateSpace: "spotlight.naming.newSpace.placeholder",
  RenameSpace: "spotlight.naming.space.placeholder",
} as const satisfies Record<NamingAction["_tag"], SpotlightMessageKey>

export const namingPlaceholderOf = (
  naming: Naming,
  translator: Translator<SpotlightMessageKey>,
): string => translator.t(placeholders[naming.action._tag])

export const namingResultsOf = (
  naming: Naming,
  typed: string,
  translator: Translator<SpotlightMessageKey>,
): ReadonlyArray<SpotlightResult> => {
  const name = typed.trim()
  const title = (() => {
    switch (naming.action._tag) {
      case "RenameTab":
        return name === ""
          ? translator.t("spotlight.naming.pageTitle")
          : translator.t("spotlight.naming.rename", { name })
      case "CreateSpace":
        return name === ""
          ? translator.t("spotlight.naming.createUnnamed")
          : translator.t("spotlight.naming.create", { name })
      case "RenameSpace":
        return name === "" ? null : translator.t("spotlight.naming.rename", { name })
    }
  })()
  return title === null
    ? []
    : [{ _tag: "Action", action: { ...naming.action, name }, title, shortcut: null }]
}
