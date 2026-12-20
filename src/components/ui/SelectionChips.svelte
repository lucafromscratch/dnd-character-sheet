<script>
  import SourceBadges from './SourceBadges.svelte'
  import { createEventDispatcher, tick } from 'svelte'
  import { t } from '../../i18n/index.js'
  import ManualInfoButton from './ManualInfoButton.svelte'

  export let value
  export let options
  const dispatch = createEventDispatcher()
  let root
  $: byId = new Map(options.map(option => [option.value, option]))

  async function remove(id, index) {
    const parent = root.parentElement
    dispatch('remove', id)
    await tick()
    const remaining = root?.querySelectorAll('.remove')
    const target = remaining?.[index] ?? remaining?.[index - 1] ?? parent.querySelector('input, .tile:enabled, .multi-picker-trigger')
    target?.focus({ preventScroll: true })
  }
</script>

<div class="chips" role="group" aria-label={$t('wizard.selected')} bind:this={root}>
  {#each value as id, index (id)}
    {@const option = byId.get(id)}
    {@const name = option?.label ?? id}
    <div class="chip" class:split-option={option?.reference}>
      <button type="button" class="remove" aria-label={$t('common.remove') + ' ' + name} on:click={() => remove(id, index)}>
        <span>{name} <SourceBadges reference={option?.reference} /></span> <span aria-hidden="true">×</span>
      </button>
      {#if option?.reference}<ManualInfoButton reference={option.reference} {name} />{/if}
    </div>
  {/each}
</div>

<style>
  .chips { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; padding: 3px; margin: -3px; }
  :global(.multi-picker-dialog) .chips { max-height: 22dvh; overflow: auto; }
  .chip { display: flex; align-items: stretch; background: var(--selected-bg); border: 1px solid var(--accent); border-radius: var(--radius); max-width: 100%; }
  .remove { display: flex; align-items: center; gap: 10px; padding: 6px 12px; min-height: 44px; color: var(--text); font: 600 13px var(--font-body); border: 0; background: transparent; cursor: pointer; overflow-wrap: anywhere; }
  .remove span[aria-hidden] { color: var(--accent); font-size: 18px; }
</style>
