<script lang="ts">
  import type { DetailRow } from "../logic/details"

  const { rows, label }: { rows: ReadonlyArray<DetailRow>; label: string } = $props()
</script>

<dl class="card" aria-label={label}>
  {#each rows as row (row.label)}
    <div class="row">
      <dt>{row.label}</dt>
      <dd>
        {#if row.href === undefined}
          {row.value}
        {:else}
          <a href={row.href} target="_blank" rel="noreferrer">{row.value}</a>
        {/if}
      </dd>
    </div>
  {/each}
</dl>

<style>
  .card {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 4px 12px;
    border: 0.5px solid var(--control-edge);
    border-radius: 10px;
    background: var(--surface-hover);
  }

  .row {
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr);
    gap: 12px;
    padding: 7px 0;
    border-bottom: 0.5px solid var(--sheet-edge);
  }

  .row:last-child {
    border-bottom: none;
  }

  dt {
    color: var(--text-muted);
    font-size: 11.5px;
  }

  dd {
    min-width: 0;
    margin: 0;
    font-size: 11.5px;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
    user-select: text;
  }

  dd a {
    display: -webkit-box;
    overflow: hidden;
    color: inherit;
    text-decoration: underline;
    text-decoration-color: var(--divider);
    text-underline-offset: 3px;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  dd a:hover {
    text-decoration-color: currentColor;
  }
</style>
