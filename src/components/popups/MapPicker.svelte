<script>
  import { t } from '../../i18n/index.js'
  import { rows, cellName } from '../../lib/battleGrid.js'
  import { listMapCards, mapForCard, MapConflict } from '../../lib/mapLibrary.js'
  import { showNotice } from '../../stores/dialog.js'
  import Modal from '../ui/Modal.svelte'
  import MapPreview from '../ui/MapPreview.svelte'

  export let choose
  export let close
  let maps = listMapCards()
  let busy = false
  async function pick(card) {
    if (busy) return
    busy = true
    try { choose((await mapForCard(card)).grid) }
    catch (error) {
      await showNotice($t(error instanceof MapConflict ? 'master.changed' : 'master.failed'))
      maps = listMapCards()
    } finally { busy = false }
  }
</script>

<Modal title={$t('master.pick')} on:close={() => !busy && close()}>
  {#await maps}
    <p>{$t('master.loading')}</p>
  {:then library}
    {#each library as card (card.id)}
      {@const grid = card.grid}
      <button class="choice" disabled={busy} on:click={() => pick(card)}>
        <span class="thumb"><MapPreview {card} /></span>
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
