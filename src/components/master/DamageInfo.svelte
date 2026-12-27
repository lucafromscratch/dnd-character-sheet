<script>
  import { t } from '../../i18n/index.js'
  export let details
</script>

{#each details ?? [] as part}
  <span class="damage-type">
    {$t('wards.types.' + part.type)}
    {#if part.modifiers.length}
      · {part.modifiers.map(k => $t('wards.' + k)).join(' · ')} · {part.raw} → {part.amount}
    {:else if details.length > 1}
      · {part.amount}
    {/if}
  </span>
{/each}

<style>
  .damage-type { font-size: 12px; color: var(--text-muted); overflow-wrap: anywhere; }
</style>
