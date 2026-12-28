<script lang="ts" generics="T extends string | number">
  interface Choice {
    readonly value: T
    readonly label: string
    readonly swatch?: string | null
  }

  let {
    legend,
    choices,
    value,
    onchange,
  }: {
    legend: string
    choices: ReadonlyArray<Choice>
    value: T
    onchange: (value: T) => void
  } = $props()
</script>

<div class="group">
  <span class="legend" aria-hidden="true">{legend}</span>
  <div class="choices" role="radiogroup" aria-label={legend}>
    {#each choices as choice (choice.value)}
      {@const isSwatch = choice.swatch !== undefined}
      <button
        class="choice"
        class:swatch-choice={isSwatch}
        type="button"
        role="radio"
        aria-checked={choice.value === value}
        aria-label={isSwatch ? choice.label : undefined}
        title={isSwatch ? choice.label : undefined}
        onclick={() => onchange(choice.value)}
      >
        {#if isSwatch}
          <span
            class="swatch"
            class:see-through={choice.swatch === null}
            style:background={choice.swatch ?? undefined}
          ></span>
        {:else}
          {choice.label}
        {/if}
      </button>
    {/each}
  </div>
</div>

<style>
  .group {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .legend {
    color: var(--text-muted);
    font-size: 12px;
    font-weight: 600;
  }

  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    padding: 2px;
    border: 0.5px solid var(--control-edge);
    border-radius: 9px;
    background: var(--surface-hover);
  }

  .choice {
    display: grid;
    flex: 1 0 auto;
    place-items: center;
    min-width: 0;
    height: 26px;
    padding: 0 10px;
    border: none;
    border-radius: 7px;
    background: none;
    color: var(--text-muted);
    font-size: 12px;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .choice:hover {
    color: var(--text);
  }

  .choice[aria-checked="true"] {
    background: var(--control-face);
    box-shadow: var(--shadow-active);
    color: var(--text);
  }

  .swatch-choice {
    flex: none;
    width: 30px;
    padding: 0;
  }

  .swatch {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 0.5px var(--control-edge);
  }

  .see-through {
    background: repeating-conic-gradient(var(--divider) 0 25%, transparent 0 50%) 50% / 8px 8px;
  }
</style>
