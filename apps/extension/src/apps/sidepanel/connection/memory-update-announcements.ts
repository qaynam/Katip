import type { UpdateAnnouncements } from "./update-announcements"

/** A fake that tells about Katip updated to `version`, null for none, until dismissed. */
export interface MemoryUpdateAnnouncements extends UpdateAnnouncements {
  readonly isDismissed: () => boolean
}

export const createMemoryUpdateAnnouncements = (
  version: string | null,
): MemoryUpdateAnnouncements => {
  let dismissed = false
  return {
    pending: () => Promise.resolve(dismissed ? null : version),
    dismiss: () => {
      dismissed = true
    },
    isDismissed: () => dismissed,
  }
}
