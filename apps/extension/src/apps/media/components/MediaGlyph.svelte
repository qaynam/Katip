<script lang="ts" module>
  const paths = {
    back: "M10 3.25 5.25 8 10 12.75",
    copy: "M6.25 5.75h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1zM10.75 5.75v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h1.5",
    download: "M8 2.75v7.5M4.75 7.25L8 10.5l3.25-3.25M3.25 13.25h9.5",
    trash:
      "M2.75 4.25h10.5M6.25 4.25v-1.5h3.5v1.5M4.25 4.25l.6 8.1a1 1 0 0 0 1 .9h4.3a1 1 0 0 0 1-.9l.6-8.1M6.75 6.75v4M9.25 6.75v4",
    upload: "M8 10.25v-7.5M4.75 5.75L8 2.5l3.25 3.25M3.25 13.25h9.5",
  } as const

  export type MediaGlyphName = keyof typeof paths
</script>

<script lang="ts">
  const { name, size = 14 }: { name: MediaGlyphName; size?: number } = $props()
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 16 16"
  fill="none"
  stroke="currentColor"
  stroke-width="1.5"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d={paths[name]} />
</svg>
