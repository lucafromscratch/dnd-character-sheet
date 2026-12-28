<script>
  import { t, format } from '../../i18n/index.js'
  import { character, updateCharacter } from '../../stores/character.js'
  import { askConfirm } from '../../stores/dialog.js'
  import RuleIcon from '../ui/RuleIcon.svelte'

  export let onCheck
  $: effect = $character.concentration
  async function stop() {
    const original = $character
    const current = effect
    if (await askConfirm(format($t('turn.dropFocus'), { name: current.name }), {
      confirmLabel: $t('turn.stopFocus'),
    }) && current === effect) updateCharacter({ concentration: null }, original)
  }
</script>

{#if effect}
  <div class="focus" class:pending={effect.checks.length}>
    <RuleIcon type="spell" size={18} />
    <div><small>{$t('turn.focus')}</small><strong>{effect.name}</strong></div>
    {#if effect.checks.length}
      <button on:click={onCheck} aria-haspopup="dialog">{$t('turn.check')} · {effect.checks.length}</button>
    {:else}
      <button on:click={stop} aria-haspopup="dialog">{$t('turn.stopFocus')}</button>
    {/if}
  </div>
{/if}

<style>
  .focus { display: flex; align-items: center; gap: 8px; padding: 3px 6px 3px 10px;
    border-radius: var(--radius); background: var(--selected-bg); color: var(--ink); margin-block: 6px; }
  .focus div { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .pending { background: color-mix(in srgb, var(--warning) 16%, var(--surface)); color: var(--text); }
  small, strong { display: block; font-size: 13px; }
  small { font-size: 11px; }
  button { border: 0; background: transparent; color: inherit; min-height: 44px; cursor: pointer; font: 650 13px var(--font-body); }
</style>
