import { Effect, ManagedRuntime, Option } from "effect"
import { forgetUpdate, untoldUpdate } from "#modules/updates"
import { Storage } from "#platform/browser"

/** The update Katip was last updated to, to tell about once. Tests swap in a fake. */
export interface UpdateAnnouncements {
  /** Resolves with the version Katip was updated to and not yet told about, or null. Never rejects. */
  readonly pending: () => Promise<string | null>
  /** Stops telling about it. */
  readonly dismiss: () => void
}

/** Tells about no update. */
export const noUpdateAnnouncements: UpdateAnnouncements = {
  pending: () => Promise.resolve(null),
  dismiss: () => {},
}

/** Reads the update the background remembered as Chrome installed it. */
export const makeStoredUpdateAnnouncements = (): UpdateAnnouncements => {
  const runtime = ManagedRuntime.make(Storage.layer)
  return {
    pending: () =>
      runtime.runPromise(
        untoldUpdate.pipe(
          Effect.map(Option.getOrNull),
          Effect.catchCause(() => Effect.succeed(null)),
        ),
      ),
    dismiss: () => void runtime.runFork(Effect.ignore(forgetUpdate)),
  }
}
