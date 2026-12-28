<script lang="ts">
  import { addressShownOf, FRAME_COLORS, type MediaLayout, TRAFFIC_LIGHTS } from "#modules/media"
  import { ADDRESS_FONT, type BackgroundUrls, previewOf } from "../logic/preview"

  let {
    layout,
    pictureUrl,
    pageUrl,
    backgroundUrls,
  }: {
    layout: MediaLayout
    pictureUrl: string | null
    pageUrl: string
    backgroundUrls: BackgroundUrls
  } = $props()

  const preview = $derived(previewOf(layout, backgroundUrls))
  const colors = $derived(layout.frame === null ? null : FRAME_COLORS[layout.frame.scheme])
</script>

<div
  class="preview"
  data-testid="preview"
  style:width={preview.frameWidth}
  style:aspect-ratio={preview.aspectRatio}
>
  <div
    class="background"
    class:see-through={preview.background === null}
    style:background={preview.background ?? undefined}
    style:filter={preview.backgroundEffect?.filter}
    style:transform={preview.backgroundEffect?.transform}
  ></div>
  <div
    class="window"
    style:left={preview.window.left}
    style:top={preview.window.top}
    style:width={preview.window.width}
    style:height={preview.window.height}
    style:border-radius={preview.radius}
    style:box-shadow={preview.shadow ?? undefined}
  >
    {#if preview.frame !== null && colors !== null}
      <div
        class="title-bar"
        data-frame={preview.frame.kind}
        style:height={preview.frame.titleBar}
        style:background={colors.bar}
        style:border-bottom-color={colors.edge}
        style:padding-inline-start={preview.frame.lightInset}
        style:gap={preview.frame.lightGap}
      >
        {#each TRAFFIC_LIGHTS as light (light)}
          <span
            class="light"
            style:width={preview.frame.light}
            style:height={preview.frame.light}
            style:background={light}
          ></span>
        {/each}
        {#if preview.frame.address !== null}
          <span
            class="address"
            style:width={preview.frame.address.width}
            style:height={preview.frame.address.height}
            style:border-radius={preview.frame.address.radius}
            style:font-size={preview.frame.address.fontSize}
            style:font-family={ADDRESS_FONT}
            style:background={colors.address}
            style:color={colors.text}>{addressShownOf(pageUrl)}</span
          >
        {/if}
      </div>
    {/if}
    {#if pictureUrl !== null}<img src={pictureUrl} alt="" />{/if}
  </div>
</div>

<style>
  .preview {
    position: relative;
    flex: none;
    overflow: hidden;
    container-type: inline-size;
  }

  .background {
    position: absolute;
    inset: 0;
  }

  .see-through {
    background: repeating-conic-gradient(var(--divider) 0 25%, transparent 0 50%) 0 0 / 16px 16px;
  }

  .window {
    position: absolute;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .title-bar {
    position: relative;
    display: flex;
    flex: none;
    align-items: center;
    box-sizing: border-box;
    border-bottom: 1px solid transparent;
  }

  .light {
    flex: none;
    border-radius: 50%;
  }

  .address {
    position: absolute;
    top: 50%;
    left: 50%;
    display: grid;
    place-items: center;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    transform: translate(-50%, -50%);
  }

  img {
    display: block;
    flex: 1 1 auto;
    width: 100%;
    min-height: 0;
  }
</style>
