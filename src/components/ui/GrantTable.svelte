<script>
  import SourceBadges from './SourceBadges.svelte'
  import { createEventDispatcher } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { manualCatalog, openManual } from './manual.js'
  import { referenceKey } from '../../lib/catalogChoices.js'
  import RuleIcon from './RuleIcon.svelte'

  export let grants
  export let inManual = false
  export let currentLevel = Infinity

  const dispatch = createEventDispatcher()
  $: index = manualCatalog($t).index
  $: levels = [...new Set(grants.map(grant => grant.level ?? 1))].sort((a, b) => a - b)
</script>

{#if levels.length}
  <table>
    <thead><tr><th>{$t('wizard.level')}</th><th>{$t('reference.benefits')}</th></tr></thead>
    <tbody>
      {#each levels as level}
        <tr class:future={level > currentLevel}>
          <th scope="row">{level > currentLevel ? format($t('sheet.fromLevel'), { level }) : level}</th>
          <td>
            {#each grants.filter(grant => (grant.level ?? 1) === level) as grant}
              {@const key = grant.spell && referenceKey('spell', grant.spell)}
              {#if grant.spell && index.has(key)}
                <button type="button" aria-haspopup={inManual ? undefined : 'dialog'} data-ref={key}
                  on:click={event => inManual ? dispatch('navigate', key) : openManual(key, event.currentTarget)}>
                  <RuleIcon type={inManual ? 'arrow' : 'book'} size={16} /> <span>{index.get(key).name} <SourceBadges sources={index.get(key).sources} /></span>
                </button>
              {:else if grant.speedChange}
                <span>{$t('reference.movement')} {grant.speedChange > 0 ? '+' : ''}{formatDistance(grant.speedChange, $distanceUnit)}</span>
              {:else if grant.spellChoice}
                {format($t('reference.cantripChoice'), { name: index.get(referenceKey('class', grant.spellChoice.class))?.name ?? grant.spellChoice.class })}
              {:else}
                <span>{formatDistance(grant.text ?? grant.spell, $distanceUnit)}</span>
              {/if}
              {#if grant.note || grant.spellChoice?.note}
                <small>({grant.note ?? grant.spellChoice.note})</small>
              {/if}
            {/each}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<style>
  table { width: 100%; text-align: left; border-collapse: collapse; font: 400 14px/1.5 var(--font-body); }
  th, td { padding: 3px 8px; border-bottom: 1px solid var(--border); }
  th:first-child { width: 1%; white-space: nowrap; text-align: center; padding-right: 18px; }
  thead th { padding-block: 6px; color: var(--text-muted); font-weight: 600; font-size: 13px; }
  .future th { color: var(--text-muted); font-weight: 400; font-size: 12px; }
  span { display: block; padding-block: 4px; }
  small { color: var(--text-muted); font-size: 13px; }
  button { display: flex; align-items: center; gap: 7px; cursor: pointer; min-height: 38px; text-align: left; padding: 0; font: inherit; font-weight: 600; color: color-mix(in srgb, var(--accent) 72%, var(--text)); border: 0; background: transparent; }
  button:hover { text-decoration: underline; }
  button :global(svg) { flex-shrink: 0; }
  tr:last-child > * { border-bottom: none; }
  @media (pointer: coarse) { button { min-height: 44px; } }
</style>
