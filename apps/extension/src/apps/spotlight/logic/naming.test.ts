import { describe, expect, it } from "vitest"
import { makeTranslator } from "#modules/i18n"
import type { SpotlightResult } from "#protocol"
import { namingOnChoosing, namingPlaceholderOf, namingResultsOf } from "./naming"

const en = makeTranslator("en")

const command = (action: Extract<SpotlightResult, { _tag: "Action" }>["action"], title: string) =>
  ({ _tag: "Action", action, title, shortcut: null }) as const

const renameTab = namingOnChoosing(command({ _tag: "RenameTab", name: "Notes" }, "Rename Tab"))
const createSpace = namingOnChoosing(command({ _tag: "CreateSpace", name: "" }, "Create Space"))
const renameSpace = namingOnChoosing(command({ _tag: "RenameSpace", name: "Home" }, "Rename Space"))

describe("asking for a name", () => {
  it("is for renaming a tab, creating a Space and renaming one, starting from the name they have", () => {
    expect([renameTab, createSpace, renameSpace]).toStrictEqual([
      { action: { _tag: "RenameTab", name: "Notes" }, title: "Rename Tab" },
      { action: { _tag: "CreateSpace", name: "" }, title: "Create Space" },
      { action: { _tag: "RenameSpace", name: "Home" }, title: "Rename Space" },
    ])
  })

  it("is for no other command, nor anything but a command", () => {
    expect([
      namingOnChoosing(command({ _tag: "CloseTab" }, "Close Tab")),
      namingOnChoosing({ _tag: "SearchWeb", query: "rename" }),
    ]).toStrictEqual([null, null])
  })

  it("says in the field what name is asked for", () => {
    expect(
      [renameTab, createSpace, renameSpace].map((naming) =>
        naming === null ? null : namingPlaceholderOf(naming, en),
      ),
    ).toStrictEqual([
      "Tab name, or nothing for the page’s title",
      "Name of the new Space",
      "Space name",
    ])
  })
})

describe("what choosing does with the name typed", () => {
  const offered = (naming: typeof renameTab, typed: string) =>
    naming === null
      ? []
      : namingResultsOf(naming, typed, en).map((result) =>
          result._tag === "Action" ? [result.title, result.action] : null,
        )

  it("runs the command with the name, without the spaces around it", () => {
    expect(offered(renameTab, "  Reading list ")).toStrictEqual([
      ["Rename to “Reading list”", { _tag: "RenameTab", name: "Reading list" }],
    ])
  })

  it("for a tab given no name, gives it back the page's title", () => {
    expect(offered(renameTab, " ")).toStrictEqual([
      ["Go Back to the Page’s Title", { _tag: "RenameTab", name: "" }],
    ])
  })

  it("for a Space created with no name, creates it with the next numbered name", () => {
    expect([offered(createSpace, "Work"), offered(createSpace, "")]).toStrictEqual([
      [["Create “Work”", { _tag: "CreateSpace", name: "Work" }]],
      [["Create Without Naming It", { _tag: "CreateSpace", name: "" }]],
    ])
  })

  it("for a Space renamed to no name, offers nothing, keeping the name it has", () => {
    expect(offered(renameSpace, "")).toStrictEqual([])
  })

  it("is said in the display language", () => {
    expect(
      renameSpace === null ? [] : namingResultsOf(renameSpace, "仕事", makeTranslator("ja")),
    ).toStrictEqual([
      {
        _tag: "Action",
        action: { _tag: "RenameSpace", name: "仕事" },
        title: "名前を「仕事」に変更",
        shortcut: null,
      },
    ])
  })
})
