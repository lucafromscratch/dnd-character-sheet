<script>
  import { t } from '../../i18n/index.js'
  import { rows, cellName } from '../../lib/battleGrid.js'
  import { listMaps } from '../../lib/mapLibrary.js'
  import Modal from '../ui/Modal.svelte'
  import MapArt from '../ui/MapArt.svelte'

  export let choose
  export let close
  const maps = listMaps()
</script>

<Modal title={$t('master.pick')} on:close={close}>
  {#await maps}
    <p>{$t('master.loading')}</p>
  {:then library}
    {#each library as { grid }}
      <button class="choice" on:click={() => choose(grid)}>
        <span class="thumb"><MapArt {grid} contain /></span>
        <span><strong>{grid.name}</strong><small>{grid.size} × {rows(grid)} · {$t('master.spawn')} {cellName(grid, grid.actor)}</small></span>
      </button>
    {:else}
      <p>{$t('master.noMaps')}</p>
    {/each}
  {:catch}
    <p role="alert">{$t('master.failed')}</p>
  {/await}
</Modal>

<style>
  .choice { display: grid; grid-template-columns: 90px 1fr; gap: 14px; align-items: center;
    background: var(--surface-2); color: var(--text); width: 100%; padding: 10px 12px; cursor: pointer;
    border: 1px solid var(--border); border-radius: var(--radius); text-align: left; font-size: 15px; }
  .choice + .choice { margin-top: 8px; }
  .choice:hover { border-color: var(--accent); }
  .thumb { width: 90px; height: 72px; }
  strong { overflow-wrap: anywhere; }
  small { display: block; color: var(--text-muted); margin-top: 4px; }
</style>
