/** How many screenshots are kept that haven't been seen on the Media page yet. */
export interface NewMedia {
  /** Calls `listener` with the count at once, and again whenever it changes. */
  readonly watch: (listener: (count: number) => void) => () => void
}

export const noNewMedia: NewMedia = {
  watch: (listener) => {
    listener(0)
    return () => {}
  },
}

/** For tests: a count that changes only when it's set. */
export const createMemoryNewMedia = (initial: number) => {
  let count = initial
  const listeners = new Set<(count: number) => void>()
  return {
    watch: (listener: (count: number) => void) => {
      listeners.add(listener)
      listener(count)
      return () => void listeners.delete(listener)
    },
    set: (next: number) => {
      count = next
      listeners.forEach((listener) => listener(count))
    },
  } satisfies NewMedia & { readonly set: (next: number) => void }
}
