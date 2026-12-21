<script>
  import { character } from '../../stores/character.js'
  import { t } from '../../i18n/index.js'
  import CombatTurn from './CombatTurn.svelte'
  import CombatConditions from './CombatConditions.svelte'
  import AttacksPanel from './AttacksPanel.svelte'

  export let session
  export let onOpenHp
  export let onCheck
  $: compact = !!$character.combat && $session.compact
</script>

{#if !compact}<CombatConditions />{/if}
<CombatTurn {session} {compact} {onOpenHp} {onCheck} />
{#if !compact || $session.panel === 'hands'}
  <details class="profiles">
    <summary>{$t('turn.manageAttacks')} ({$character.attacks.length})</summary>
    <AttacksPanel />
  </details>
{/if}

<style>
  .profiles summary { padding: 12px 4px; cursor: pointer; color: var(--ink); font: 600 14px var(--font-body); }
</style>
