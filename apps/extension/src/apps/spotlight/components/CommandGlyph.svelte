<script lang="ts" module>
  import type { ActionGlyph } from "../logic/action-glyph"

  // Drawn on the 16px grid and stroke of the side panel's icons, so commands sit in their tiles the
  // way favicons do
  const paths: Readonly<Record<ActionGlyph, string>> = {
    link: "M6.6 9.4l2.8-2.8M7.3 4.5l.9-.9a2.6 2.6 0 0 1 3.7 3.7l-.9.9M8.7 11.5l-.9.9a2.6 2.6 0 0 1-3.7-3.7l.9-.9",
    markdown:
      "M2.5 3.75h11a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-6.5a1 1 0 0 1 1-1zM4 10.25v-4.5l1.75 2.25 1.75-2.25v4.5M11.25 5.75v4.5M9.75 8.75l1.5 1.5 1.5-1.5",
    pin: "M5.5 2.75h5M6.5 2.75v3.5L4.75 8.5v.75h6.5V8.5L9.5 6.25v-3.5M8 9.25v4",
    duplicate:
      "M6.25 5.75h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1zM10.75 5.75v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h1.5",
    split:
      "M2.5 3.75h11a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-6.5a1 1 0 0 1 1-1zM8 3.75v8.5",
    close:
      "M3.75 2.75h8.5a1 1 0 0 1 1 1v8.5a1 1 0 0 1-1 1h-8.5a1 1 0 0 1-1-1v-8.5a1 1 0 0 1 1-1zM6.25 6.25l3.5 3.5M9.75 6.25l-3.5 3.5",
    speaker:
      "M2.75 6.25H5L8 3.75v8.5L5 9.75H2.75zM10.5 6a2.8 2.8 0 0 1 0 4M12.25 4.25a5.3 5.3 0 0 1 0 7.5",
    move: "M9.75 2.75h2.5a1 1 0 0 1 1 1v8.5a1 1 0 0 1-1 1h-2.5M2.75 8h7.5M7.5 5.25L10.25 8 7.5 10.75",
    sweep: "M2.75 4h10.5M2.75 8h5.5M2.75 12h4M10.25 9.5l3 3M13.25 9.5l-3 3",
    sidebar:
      "M3.75 3.25h8.5a1.5 1.5 0 0 1 1.5 1.5v6.5a1.5 1.5 0 0 1-1.5 1.5h-8.5a1.5 1.5 0 0 1-1.5-1.5v-6.5a1.5 1.5 0 0 1 1.5-1.5zM6.25 3.25v9.5M3.9 5.75h.85M3.9 7.75h.85",
    archive:
      "M2.75 3.25h10.5v2.5H2.75zM3.75 5.75v6.5a1 1 0 0 0 1 1h6.5a1 1 0 0 0 1-1v-6.5M6.5 8.5h3",
    download: "M8 2.75v7.5M4.75 7.25L8 10.5l3.25-3.25M3.25 13.25h9.5",
    clock: "M8 2.75a5.25 5.25 0 1 1 0 10.5a5.25 5.25 0 1 1 0-10.5zM8 5.25V8l1.85 1.35",
    settings: "M2.75 5h6M12.25 5h1M2.75 11h1M7.25 11h6M10.75 3.25v3.5M5.5 9.25v3.5",
    camera:
      "M2.75 5.25h2l1-1.5h4.5l1 1.5h2a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1H2.75a1 1 0 0 1-1-1v-5.5a1 1 0 0 1 1-1zM8 6.75a2 2 0 1 1 0 4a2 2 0 1 1 0-4z",
    star: "M8 2.5l1.7 3.45 3.8.55-2.75 2.68.65 3.78L8 11.18l-3.4 1.78.65-3.78L2.5 6.5l3.8-.55z",
    rename: "M10.25 3.25l2.5 2.5L6 12.5H3.5V10zM8.75 4.75l2.5 2.5",
    reload: "M12.6 9.25A4.75 4.75 0 1 1 11.35 4.6M12 2.5v2.5H9.5",
    zoom: "M7 2.75a4.25 4.25 0 1 1 0 8.5a4.25 4.25 0 1 1 0-8.5zM10.1 10.1l3.15 3.15M5.25 7h3.5M7 5.25v3.5",
    window:
      "M2.75 3.25h10.5a1 1 0 0 1 1 1v7.5a1 1 0 0 1-1 1H2.75a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1zM1.75 6h12.5",
    code: "M5.75 4.75L2.5 8l3.25 3.25M10.25 4.75L13.5 8l-3.25 3.25M9 3.5l-2 9",
    moon: "M12.75 9.75A5 5 0 1 1 6.25 3.25a4 4 0 0 0 6.5 6.5z",
    plus: "M8 3.25v9.5M3.25 8h9.5",
    drop: "M8 2.75c2.4 2.9 3.75 5 3.75 6.75a3.75 3.75 0 0 1-7.5 0C4.25 7.75 5.6 5.65 8 2.75z",
    image:
      "M3.25 2.75h9.5a1 1 0 0 1 1 1v8.5a1 1 0 0 1-1 1h-9.5a1 1 0 0 1-1-1v-8.5a1 1 0 0 1 1-1zM2.25 11l3.25-3.25 2.5 2.5 1.75-1.75 3.75 3.5M10.25 5.25a1 1 0 1 1 0 2a1 1 0 1 1 0-2z",
  }
</script>

<script lang="ts">
  interface Props {
    glyph: ActionGlyph
    size?: number
  }

  const { glyph, size = 16 }: Props = $props()
</script>

<svg
  class="glyph"
  width={size}
  height={size}
  viewBox="0 0 16 16"
  fill="none"
  stroke="currentColor"
  stroke-width="1.4"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  data-glyph={glyph}
>
  <path d={paths[glyph]} />
</svg>

<style>
  .glyph {
    display: block;
    flex: none;
  }
</style>
