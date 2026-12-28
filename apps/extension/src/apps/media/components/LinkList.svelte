<script lang="ts">
  import type { LinkGroups, ShownLink } from "../logic/page-links"

  const {
    groups,
    internalLabel,
    externalLabel,
  }: { groups: LinkGroups; internalLabel: string; externalLabel: string } = $props()

  const shownGroups: ReadonlyArray<readonly [string, ReadonlyArray<ShownLink>]> = $derived(
    (
      [
        [internalLabel, groups.internal],
        [externalLabel, groups.external],
      ] as const
    ).filter(([, links]) => links.length > 0),
  )
</script>

{#each shownGroups as [label, links] (label)}
  <section class="group" aria-label={label}>
    <h4>{label}<span class="count">{links.length}</span></h4>
    <ul class="links">
      {#each links as link (link.href)}
        <li>
          <a href={link.href} target="_blank" rel="noreferrer">
            <span class="text">{link.text}</span>
            <span class="place">{link.place}</span>
          </a>
        </li>
      {/each}
    </ul>
  </section>
{/each}

<style>
  .group {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  h4 {
    display: flex;
    gap: 6px;
    margin: 0;
    color: var(--text-muted);
    font-size: 11.5px;
    font-weight: 500;
  }

  .count {
    font-variant-numeric: tabular-nums;
    font-weight: 400;
  }

  .links {
    display: flex;
    flex-direction: column;
    max-height: 240px;
    margin: 0;
    padding: 4px;
    overflow-y: auto;
    border: 0.5px solid var(--control-edge);
    border-radius: 10px;
    background: var(--surface-hover);
    list-style: none;
  }

  a {
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 5px 8px;
    border-radius: 6px;
    color: inherit;
    text-decoration: none;
  }

  a:hover {
    background: var(--surface-active);
  }

  .text,
  .place {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .text {
    font-size: 11.5px;
  }

  .place {
    color: var(--text-muted);
    font-size: 10.5px;
    font-weight: 400;
  }
</style>
