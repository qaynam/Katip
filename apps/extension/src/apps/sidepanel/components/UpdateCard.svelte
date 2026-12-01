<script lang="ts">
  import type { UpdateNews } from "../logic/update-news"
  import { getSidebarContext } from "../state/sidebar-context"
  import Icon from "./Icon.svelte"

  interface Props {
    news: UpdateNews
    onOpen: () => void
    onDismiss: () => void
  }

  const { news, onOpen, onDismiss }: Props = $props()
  const ctx = getSidebarContext()
  const t = $derived(ctx.translator.t)
  const id = $props.id()
  const titleId = `${id}-title`
  const KIND_LABELS = {
    new: "sidepanel.update.new",
    improved: "sidepanel.update.improved",
    fixed: "sidepanel.update.fixed",
  } as const
  // Only the kinds the version has: a 0 says nothing worth reading
  const counts = $derived(
    news._tag === "Updated" && news.counts !== null
      ? (["new", "improved", "fixed"] as const)
          .map((kind) => ({ kind, count: news.counts?.[kind] ?? 0 }))
          .filter(({ count }) => count > 0)
      : [],
  )
</script>

<section class="card" aria-labelledby={titleId}>
  <div class="inner">
    <span class="edge" aria-hidden="true"><span class="sweep"></span></span>
    <div class="text">
      <h2 id={titleId} class="title">
        <span class="emoji" aria-hidden="true">🎉</span>
        {news._tag === "Updated"
          ? t("sidepanel.update.updated", { version: news.version })
          : t("sidepanel.update.available", { version: news.version })}
      </h2>
      {#if counts.length > 0}
        <ul class="counts">
          {#each counts as { kind, count } (kind)}
            <li class="count">{t(KIND_LABELS[kind])} <span class="number">{count}</span></li>
          {/each}
        </ul>
      {/if}
    </div>
    <button
      class="dismiss"
      type="button"
      aria-label={t("sidepanel.update.dismiss")}
      onclick={onDismiss}
    >
      <Icon name="close" size={12} />
    </button>
    <button class="action" type="button" onclick={onOpen}>
      {news._tag === "Updated" ? t("sidepanel.update.details") : t("sidepanel.update.whatsNew")}
      <Icon name="chevronRight" size={12} />
    </button>
  </div>
</section>

<style>
  /* Frosted glass, near white on a light theme and near black on a dark one, rather than in the
     theme's colors, which the rest of the sidebar is in */
  .card {
    --frost: rgb(250 250 252 / 0.8);
    --ink: rgb(28 28 31 / 0.92);
    --ink-muted: rgb(28 28 31 / 0.6);
    --ink-faint: rgb(28 28 31 / 0.07);
    --ink-line: rgb(28 28 31 / 0.24);
    --ink-edge: rgb(28 28 31 / 0.1);
    position: relative;
    isolation: isolate;
    margin: 0 8px 8px;
    padding: 3px;
    overflow: hidden;
    border: 1px solid var(--ink-edge);
    border-radius: 20px;
    background: var(--frost);
    /* Close and far, so it stands off whatever it covers above, a row or the page's own colors */
    box-shadow:
      0 2px 6px rgb(0 0 0 / 0.12),
      0 12px 32px rgb(0 0 0 / 0.18);
    color: var(--ink);
    font-size: 12px;
    -webkit-backdrop-filter: blur(20px) saturate(1.4);
    backdrop-filter: blur(20px) saturate(1.4);
    animation: card-in 420ms cubic-bezier(0.34, 1.4, 0.64, 1);
  }

  :global(.katip-root[data-scheme="dark"]) .card {
    --frost: rgb(22 22 26 / 0.78);
    --ink: rgb(255 255 255 / 0.94);
    --ink-muted: rgb(255 255 255 / 0.64);
    --ink-faint: rgb(255 255 255 / 0.12);
    --ink-line: rgb(255 255 255 / 0.3);
    --ink-edge: rgb(255 255 255 / 0.12);
  }

  /* The sweep turns round this panel, inside the card's still line: there, it reads as part of the
     card rather than a line round it */
  .inner {
    position: relative;
    display: grid;
    gap: 10px;
    padding: 11px;
    border-radius: 16px;
  }

  .card :focus-visible {
    outline: 2px solid var(--ink-line);
    outline-offset: 1px;
  }

  /* A sweep of color turning round the panel's edge, as on Gemini's buttons. Colors of its own
     rather than the theme's, in which the card would sink into the sidebar it sits on; a sweep
     rather than a whole ring of them, so the edge stays a thin line on a light theme too */
  .edge {
    position: absolute;
    inset: 0;
    padding: 1.5px;
    overflow: hidden;
    border-radius: inherit;
    mask:
      linear-gradient(#000 0 0) content-box,
      linear-gradient(#000 0 0);
    mask-composite: exclude;
    pointer-events: none;
  }

  /* Squashed to the card's shape, so the sweep goes along its long sides no faster than its short
     ones */
  .sweep {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 140%;
    aspect-ratio: 1;
    background: conic-gradient(
      rgb(52 168 82 / 0) 10deg,
      rgb(52 168 82) 39deg,
      rgb(255 211 20) 62deg,
      rgb(255 70 65) 87deg,
      rgb(49 134 255) 107deg,
      rgb(49 134 255 / 0.5) 150deg,
      rgb(49 134 255 / 0) 200deg,
      rgb(52 168 82 / 0) 360deg
    );
    transform: translate(-50%, -50%) scaleY(0.4) rotate(var(--sweep-angle));
    animation: sweep 8s cubic-bezier(0.2, 0, 0, 1) infinite;
  }

  .emoji {
    display: inline-block;
    animation: twinkle 640ms 160ms ease-out backwards;
  }

  /* As much space on the left as the dismiss button takes on the right, so the text is centered
     in the card */
  .text {
    min-width: 0;
    padding: 0 20px;
    text-align: center;
  }

  .title {
    margin: 0;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.4;
  }

  .counts {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px;
    margin: 6px 0 0;
    padding: 0;
    list-style: none;
  }

  .count {
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--ink-faint);
    color: var(--ink-muted);
    font-size: 11px;
  }

  .number {
    color: var(--ink);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .dismiss {
    position: absolute;
    top: 10px;
    right: 10px;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    padding: 0;
    border: none;
    border-radius: 5px;
    background: none;
    opacity: 0.6;
  }

  .dismiss:hover {
    background: var(--ink-faint);
    opacity: 1;
  }

  /* Only an outline, so the glass shows through it too */
  .action {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    height: 30px;
    border: 1px solid var(--ink-line);
    border-radius: 999px;
    background: transparent;
    color: var(--ink);
    font-size: 12px;
    font-weight: 600;
  }

  .action:hover {
    background: var(--ink-faint);
  }

  @property --sweep-angle {
    syntax: "<angle>";
    inherits: false;
    initial-value: 0deg;
  }

  /* Two turns, fast then slowing, and again: ending where it started, it goes on without a jump */
  @keyframes sweep {
    to {
      --sweep-angle: 720deg;
    }
  }

  @keyframes card-in {
    from {
      opacity: 0;
      transform: translateY(14px) scale(0.96);
    }
  }

  @keyframes twinkle {
    from {
      transform: scale(0.4) rotate(-30deg);
    }
    60% {
      transform: scale(1.15) rotate(6deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .card,
    .sweep,
    .emoji {
      animation: none;
    }
  }
</style>
