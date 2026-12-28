import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { buildLocaleMessages, buildManifest } from "./manifest"

/** The ID Chrome gives an extension loaded with this manifest: from its key, as Chrome makes it. */
const extensionIdOf = ({ key = "" }: chrome.runtime.ManifestV3) =>
  [...createHash("sha256").update(Buffer.from(key, "base64")).digest("hex").slice(0, 32)]
    .map((digit) => String.fromCharCode("a".charCodeAt(0) + Number.parseInt(digit, 16)))
    .join("")

describe("the manifest's extension ID", () => {
  it("is the same for every release build, so an update loaded from another folder keeps Katip's data", () => {
    expect([
      extensionIdOf(buildManifest("production", "1.0.0")),
      extensionIdOf(buildManifest("production", "2.0.0")),
    ]).toStrictEqual(["ipbjfhfabfhcgdaigheeomapmikalpak", "ipbjfhfabfhcgdaigheeomapmikalpak"])
  })

  it("is another one for development builds, so both can be installed side by side", () => {
    expect(extensionIdOf(buildManifest("development", "1.0.0"))).toBe(
      "hggfdjnidgfpigakapgkgolnjemijaed",
    )
  })

  it("lets no web page connect to a release build, though its ID is known to everyone", () => {
    expect(buildManifest("production", "1.0.0").externally_connectable).toBeUndefined()
  })

  it("reaches localhost only in a development build, for the photos on the site's dev server", () => {
    expect([
      buildManifest("development", "1.0.0").host_permissions,
      buildManifest("production", "1.0.0").host_permissions,
      buildManifest("chrome-web-store", "1.0.0").host_permissions,
    ]).toStrictEqual([["http://localhost/*"], undefined, undefined])
  })
})

describe("the Chrome Web Store package's manifest", () => {
  it("carries no key, which the store refuses on a new item, leaving the extension ID to the store", () => {
    expect(Object.keys(buildManifest("chrome-web-store", "1.0.0"))).not.toContain("key")
  })

  it("is otherwise the release build's, with the same name, permissions and shortcuts", () => {
    const release = buildManifest("production", "1.0.0")

    const store = buildManifest("chrome-web-store", "1.0.0")

    expect({ ...store, key: release.key }).toStrictEqual(release)
  })
})

describe("the manifest's permissions", () => {
  it("leave browsing history and notifications to be asked for when turned on in the settings", () => {
    const { permissions = [], optional_permissions = [] } = buildManifest("production", "1.0.0")

    expect({
      optional: optional_permissions.filter((permission) =>
        ["history", "notifications"].includes(permission),
      ),
      upFront: permissions.filter((permission) =>
        ["history", "notifications"].includes(permission),
      ),
    }).toStrictEqual({ optional: ["history", "notifications"], upFront: [] })
  })

  it("leave reading and opening downloads to be asked for from the sidebar's Downloads button", () => {
    const { permissions = [], optional_permissions = [] } = buildManifest("production", "1.0.0")
    const downloadPermissions = ["downloads", "downloads.open"]

    expect({
      optional: optional_permissions.filter((permission) =>
        downloadPermissions.includes(permission),
      ),
      upFront: permissions.filter((permission) => downloadPermissions.includes(permission)),
    }).toStrictEqual({ optional: ["downloads", "downloads.open"], upFront: [] })
  })
})

describe("the manifest's version", () => {
  it.each(["1", "0.1.0", "1.2.3.4", "65535.65535.65535.65535"])(
    "is the given version %s as is",
    (version) => {
      expect(buildManifest("production", version).version).toBe(version)
    },
  )

  it("is the given version in a development build too", () => {
    expect(buildManifest("development", "0.2.0").version).toBe("0.2.0")
  })

  it.each(["1.2.3-beta.1", "1.2.3+build.5", "01.2.3", "1.2.3.4.5", "65536.0.0", "1..2", ""])(
    "is refused, naming it, when Chrome can't load version %j",
    (version) => {
      expect(() => buildManifest("production", version)).toThrow(`"${version}"`)
    },
  )
})

describe("the manifest's keyboard shortcuts", () => {
  it("suggest keys for no more than 4 commands, the most Chrome loads", () => {
    const { commands = {} } = buildManifest("production", "1.0.0")

    const withKeys = Object.values(commands).filter((command) => command.suggested_key)

    expect(withKeys.length).toBeLessThanOrEqual(4)
  })

  it("are suggested by no command of a development build, which would take them from the release installed beside it", () => {
    const { commands = {} } = buildManifest("development", "1.0.0")

    expect(Object.values(commands).filter((command) => command.suggested_key)).toStrictEqual([])
  })

  it("leave every command of a development build listed, for keys assigned by hand", () => {
    expect(Object.keys(buildManifest("development", "1.0.0").commands ?? {})).toStrictEqual(
      Object.keys(buildManifest("production", "1.0.0").commands ?? {}),
    )
  })
})

describe("the manifest's translations", () => {
  const manifest = buildManifest("production", "1.0.0")
  const messages = buildLocaleMessages()
  const placeholderNames = [...JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)].flatMap(
    ([, name]) => (name === undefined ? [] : [name]),
  )

  it("leave no description to be read in a single language", () => {
    const descriptions = [
      manifest.description,
      ...Object.values(manifest.commands ?? {}).map(({ description }) => description),
    ]

    expect(descriptions.filter((text) => !/^__MSG_\w+__$/.test(text ?? ""))).toStrictEqual([])
  })

  it("are written for English, Japanese, Simplified Chinese and Spanish, defaulting to English", () => {
    expect([manifest.default_locale, Object.keys(messages)]).toStrictEqual([
      "en",
      ["en", "ja", "zh_CN", "es"],
    ])
  })

  it.each(["en", "ja", "zh_CN", "es"])("give every placeholder a message in %s", (directory) => {
    expect(
      placeholderNames.filter((name) => messages[directory]?.[name] === undefined),
    ).toStrictEqual([])
  })

  it("name messages with only the letters, digits and underscores Chrome accepts", () => {
    const names = Object.values(messages).flatMap((each) => Object.keys(each))

    expect(names.filter((name) => !/^[A-Za-z0-9_]+$/.test(name))).toStrictEqual([])
  })

  it("take each language's text from its catalog", () => {
    expect(
      Object.fromEntries(
        Object.entries(messages).map(([directory, each]) => [
          directory,
          each["manifest_command_openSidePanel"]?.message,
        ]),
      ),
    ).toStrictEqual({
      en: "Open the side panel",
      ja: "サイドパネルを開く",
      zh_CN: "打开侧边栏",
      es: "Abrir el panel lateral",
    })
  })
})

describe("the manifest's icons", () => {
  const publicFile = (path: string) => fileURLToPath(new URL(`./public/${path}`, import.meta.url))

  it("point at icon files that ship with the extension, for the store and the toolbar", () => {
    const { icons = {}, action = {} } = buildManifest("production", "1.0.0")
    const paths = [...Object.values(icons), ...Object.values(action.default_icon ?? {})]

    expect([
      Object.keys(icons),
      paths.filter((path) => !existsSync(publicFile(path))),
    ]).toStrictEqual([["16", "32", "48", "128"], []])
  })
})
