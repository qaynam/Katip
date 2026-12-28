import { Context, Effect, Layer, PubSub, Ref, Stream } from "effect"
import { Permissions, type OriginPermissionChange } from "./permissions"

/**
 * For tests: plays the user granting and revoking host access.
 * `FakePermissions.layer` provides this and {@link Permissions} sharing the same state.
 * No host is granted at first, and file URLs aren't allowed, as in a fresh install.
 */
export class FakePermissions extends Context.Service<
  FakePermissions,
  {
    grant(origins: ReadonlyArray<string>): Effect.Effect<void>
    revoke(origins: ReadonlyArray<string>): Effect.Effect<void>
    /** Grants API permissions such as `history`. */
    grantPermissions(permissions: ReadonlyArray<string>): Effect.Effect<void>
    allowFileUrls(allowed: boolean): Effect.Effect<void>
  }
>()("katip/platform/permissions/FakePermissions") {
  static readonly layer = Layer.effectContext(
    Effect.gen(function* () {
      const granted = yield* Ref.make<ReadonlySet<string>>(new Set())
      const grantedPermissions = yield* Ref.make<ReadonlySet<string>>(new Set())
      const fileUrlsAllowed = yield* Ref.make(false)
      const changes = yield* PubSub.unbounded<OriginPermissionChange>()

      const announce = (change: OriginPermissionChange) =>
        change.origins.length === 0 ? Effect.void : PubSub.publish(changes, change)

      const grant = Effect.fnUntraced(function* (origins: ReadonlyArray<string>) {
        const before = yield* Ref.getAndUpdate(granted, (all) => new Set([...all, ...origins]))
        yield* announce({ kind: "granted", origins: origins.filter((o) => !before.has(o)) })
      })

      const revoke = Effect.fnUntraced(function* (origins: ReadonlyArray<string>) {
        const before = yield* Ref.getAndUpdate(
          granted,
          (all) => new Set([...all].filter((origin) => !origins.includes(origin))),
        )
        yield* announce({ kind: "revoked", origins: origins.filter((o) => before.has(o)) })
      })

      return Context.make(
        Permissions,
        Permissions.of({
          containsOrigin: (originPattern) =>
            Effect.map(Ref.get(granted), (all) => all.has(originPattern)),
          containsPermission: (permission) =>
            Effect.map(Ref.get(grantedPermissions), (all) => all.has(permission)),
          allowsFileUrls: Ref.get(fileUrlsAllowed),
          originChanges: Stream.fromPubSub(changes),
        }),
      ).pipe(
        Context.add(
          FakePermissions,
          FakePermissions.of({
            grant,
            revoke,
            grantPermissions: (permissions) =>
              Ref.update(grantedPermissions, (all) => new Set([...all, ...permissions])),
            allowFileUrls: (allowed) => Ref.set(fileUrlsAllowed, allowed),
          }),
        ),
      )
    }),
  )
}
