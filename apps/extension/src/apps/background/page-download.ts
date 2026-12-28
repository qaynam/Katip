// Not using helpers from outside the function: Chrome sends it to the page as source text
export const downloadFromPage = (dataUrl: string, fileName: string): void => {
  // Not the data URL itself as the link: Chrome won't follow one that long
  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(",") + 1)), (c) =>
    c.charCodeAt(0),
  )
  const type = /^data:([^;,]+)/.exec(dataUrl)?.[1] ?? "application/octet-stream"
  const link = document.createElement("a")
  link.href = URL.createObjectURL(new Blob([bytes], { type }))
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1_000)
}
