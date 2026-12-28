const twoDigits = (value: number) => String(value).padStart(2, "0")

// Not left to the browser, which would name every one "download.png"
export const mediaFileName = (title: string, takenAt: Date): string => {
  const name =
    title
      // eslint-disable-next-line no-control-regex -- control characters are among those to replace
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 100)
      .trim() || "Screenshot"
  const date = [
    takenAt.getFullYear(),
    twoDigits(takenAt.getMonth() + 1),
    twoDigits(takenAt.getDate()),
  ].join("-")
  const time = [takenAt.getHours(), takenAt.getMinutes(), takenAt.getSeconds()]
    .map(twoDigits)
    .join(".")
  return `${name} ${date} ${time}.png`
}

export const pngSizeOf = (
  bytes: Uint8Array,
): { readonly width: number; readonly height: number } | null => {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (bytes.length < 24 || signature.some((byte, index) => bytes[index] !== byte)) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return { width: view.getUint32(16), height: view.getUint32(20) }
}
