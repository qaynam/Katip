<script lang="ts">
  import type { SpaceId } from "#modules/space"
  import type { SpaceView } from "#protocol"
  import { edgeAt, slotAt } from "../logic/drag-drop"
  import { unseenBadgeText } from "../logic/live-folders"
  import { pointRect } from "../logic/menu-position"
  import { newSpaceDraft } from "../logic/space-draft"
  import { getSidebarContext } from "../state/sidebar-context"
  import DownloadsButton from "./DownloadsButton.svelte"
  import Icon from "./Icon.svelte"
  import { spaceMenuEntries } from "./menus"

  interface Props {
    spaces: ReadonlyArray<SpaceView>
    activeSpaceId: SpaceId
  }

  const { spaces, activeSpaceId }: Props = $props()
  const ctx = getSidebarContext()
  const t = $derived(ctx.translator.t)

  const isDraftShown = $derived(ctx.spaceDraft.isShownWith(activeSpaceId))

  let newMediaCount = $state(0)
  $effect(() => ctx.newMedia.watch((count) => (newMediaCount = count)))
  const mediaLabel = $derived(
    newMediaCount === 0
      ? t("sidepanel.media.open")
      : t("sidepanel.media.openWithNew", { count: newMediaCount }),
  )

  const switchTo = (spaceId: SpaceId) => {
    ctx.spaceDraft.discard()
    void ctx.run({ _tag: "SwitchSpace", windowId: ctx.view.windowId, spaceId })
  }

  const openNewSpace = () =>
    ctx.spaceDraft.open(newSpaceDraft(spaces, ctx.translator), activeSpaceId)

  const openSpaceMenu = (event: MouseEvent, space: SpaceView) => {
    event.preventDefault()
    ctx.tooltip.hide()
    ctx.menu.open({
      label: t("sidepanel.space.menu"),
      anchor: pointRect({ x: event.clientX, y: event.clientY }),
      entries: spaceMenuEntries(ctx, space),
      trigger: null,
    })
  }

  const onMarkDragOver = (
    event: DragEvent & { currentTarget: HTMLElement },
    key: string,
    index: number,
  ) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    const edge = edgeAt(event.clientX - bounds.left, bounds.width)
    ctx.drag.offer(event, key, edge, { _tag: "SpaceBar", slot: slotAt(index, edge) })
  }

  const onListDragOver = (event: DragEvent) => {
    if (event.target !== event.currentTarget) {
      ctx.drag.keep(event)
      return
    }
    ctx.drag.offer(event, "space-bar-end", "after", { _tag: "SpaceBar", slot: spaces.length })
  }

  let markList = $state<HTMLUListElement>()
  // Reading activeSpaceId directly would rerun on every view update, even if unchanged
  const currentSpaceId = $derived(activeSpaceId)
  $effect(() => {
    for (const mark of markList?.querySelectorAll<HTMLElement>("[data-space-id]") ?? []) {
      if (mark.dataset["spaceId"] === currentSpaceId) {
        mark.scrollIntoView({ block: "nearest", inline: "nearest" })
      }
    }
  })

  // Horizontal scrolling of the marks must not be taken for the sidebar-wide swipe that switches
  // Spaces. The vertical wheel scrolls horizontally, since the marks sit in a single row
  const scrollHorizontally = (list: HTMLElement) => {
    const onWheel = (event: WheelEvent) => {
      event.stopPropagation()
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      event.preventDefault()
      list.scrollLeft += event.deltaY
    }
    list.addEventListener("wheel", onWheel, { passive: false })
    return () => list.removeEventListener("wheel", onWheel)
  }

  const showName = (event: PointerEvent, space: SpaceView) =>
    ctx.tooltip.schedule({ title: space.name }, { x: event.clientX, y: event.clientY })
</script>

<footer class="bottom-bar">
  <div class="start">
    <DownloadsButton />
    <button
      class="icon-button"
      type="button"
      aria-label={mediaLabel}
      onclick={() => void ctx.run({ _tag: "OpenMediaPage", windowId: ctx.view.windowId })}
      onpointerenter={(event) =>
        ctx.tooltip.schedule({ title: mediaLabel }, { x: event.clientX, y: event.clientY })}
      onpointermove={(event) => ctx.tooltip.follow({ x: event.clientX, y: event.clientY })}
      onpointerleave={() => ctx.tooltip.hide()}
    >
      <Icon name="image" />
      {#if newMediaCount > 0}
        <span class="badge" aria-hidden="true">{unseenBadgeText(newMediaCount)}</span>
      {/if}
    </button>
  </div>

  <nav class="marks" aria-label={t("sidepanel.space.switcher")}>
    <ul bind:this={markList} ondragover={onListDragOver} {@attach scrollHorizontally}>
      {#each spaces as space, index (space.id)}
        {@const key = `space-mark:${space.id}`}
        {@const zone = ctx.drag.zoneFor(key)}
        <li
          class="mark-cell"
          class:drop-before={zone === "before"}
          class:drop-after={zone === "after"}
          class:dragged={ctx.drag.sourceKey === key}
          draggable="true"
          ondragstart={(event) =>
            ctx.drag.begin(event, key, { _tag: "SpaceMark", spaceId: space.id, index })}
          ondragend={(event) => ctx.drag.finish(event)}
          ondragover={(event) => onMarkDragOver(event, key, index)}
        >
          <button
            class="mark"
            class:active={space.id === activeSpaceId && !isDraftShown}
            type="button"
            aria-label={space.name}
            aria-current={space.id === activeSpaceId && !isDraftShown ? "true" : undefined}
            data-space-id={space.id}
            onclick={() => switchTo(space.id)}
            oncontextmenu={(event) => openSpaceMenu(event, space)}
            onpointerenter={(event) => showName(event, space)}
            onpointermove={(event) => ctx.tooltip.follow({ x: event.clientX, y: event.clientY })}
            onpointerleave={() => ctx.tooltip.hide()}
            onpointerdown={() => ctx.tooltip.hide()}
          >
            <span class="dot"></span>
          </button>
        </li>
      {/each}
      {#if isDraftShown}
        <li class="mark-cell">
          <span
            class="mark active"
            role="img"
            aria-label={t("sidepanel.space.draft")}
            aria-current="true"
          >
            <Icon name="plus" size={10} />
          </span>
        </li>
      {/if}
    </ul>
  </nav>

  <div class="end">
    <button
      class="icon-button"
      type="button"
      aria-label={t("sidepanel.space.create")}
      onclick={openNewSpace}
    >
      <Icon name="plus" />
    </button>
  </div>
</footer>

<style>
  /* Not laid out in a row: the buttons on either side differ in number, and would push the marks
     off the middle */
  .bottom-bar {
    display: grid;
    grid-template-columns: minmax(max-content, 1fr) minmax(0, auto) minmax(max-content, 1fr);
    align-items: center;
    gap: 4px;
    height: 44px;
    padding: 0 8px 4px;
  }

  .start,
  .end {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .end {
    justify-content: flex-end;
  }

  .icon-button {
    display: grid;
    flex: none;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: none;
    border-radius: 8px;
    background: none;
    color: var(--text-muted);
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .icon-button:hover {
    background: var(--surface-hover);
    color: var(--text);
  }

  .icon-button:has(.badge) {
    position: relative;
  }

  .badge {
    position: absolute;
    top: 0;
    inset-inline-end: -2px;
    box-sizing: border-box;
    min-width: 15px;
    height: 15px;
    padding: 0 4px;
    border-radius: 8px;
    background: var(--danger);
    color: rgb(255 255 255);
    font-size: 10px;
    font-weight: 700;
    line-height: 15px;
    text-align: center;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }

  .marks {
    display: flex;
    justify-content: center;
    min-width: 0;
  }

  .marks ul {
    display: flex;
    gap: 2px;
    max-width: 100%;
    margin: 0;
    padding: 0 4px;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .mark-cell {
    position: relative;
    flex: none;
    list-style: none;
  }

  .mark-cell.dragged {
    opacity: 0.4;
  }

  .mark {
    display: grid;
    place-items: center;
    width: 22px;
    height: 26px;
    padding: 0;
    border: none;
    border-radius: 6px;
    background: none;
    color: var(--text-muted);
    transition: color 120ms ease;
  }

  .mark:hover,
  .mark.active {
    color: var(--text);
  }

  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
    opacity: 0.55;
    transition:
      transform 160ms ease,
      opacity 160ms ease;
  }

  .mark:hover .dot {
    opacity: 0.85;
  }

  .mark.active .dot {
    opacity: 1;
    transform: scale(1.3);
  }

  .mark-cell.drop-before::before,
  .mark-cell.drop-after::after {
    position: absolute;
    top: 5px;
    bottom: 5px;
    width: 2px;
    border-radius: 1px;
    background: var(--drop-line);
    content: "";
    pointer-events: none;
  }

  .mark-cell.drop-before::before {
    left: -2px;
  }

  .mark-cell.drop-after::after {
    right: -2px;
  }
</style>
