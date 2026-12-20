<script>
  import { t, format } from '../../i18n/index.js'
  import { manualCatalog, manualPage, openManual } from './manual.js'
  import SourceBadges from './SourceBadges.svelte'
  import { customLibrary } from '../../stores/customLibrary.js'
  import { character } from '../../stores/character.js'
  import { sourceAddress } from '../../lib/catalogChoices.js'
  import RuleIcon from './RuleIcon.svelte'

  export let reference
  export let name
  $: available = reference && manualPage(manualCatalog($t, $customLibrary).index, reference)
</script>

{#if available}
  <button type="button" class="rule-link" aria-haspopup="dialog" aria-label={format($t('reference.openEntry'), { name })}
    on:click={event => openManual(reference, event.currentTarget)}>
    <RuleIcon size={16} /><span>{name}
      <SourceBadges {reference} />
    </span>
  </button>
{:else}
  <span>{name}
    {#if reference?.id}
      <SourceBadges saved={$character?.meta?.catalogRefs?.[sourceAddress(reference.type, reference.id).join('/')]}/>
    {/if}
  </span>
{/if}

<style>
  button { display: inline-flex; align-items: center; text-align: left; min-height: 40px; gap: 6px; padding: 2px 0; border: 0; background: transparent; color: color-mix(in srgb, var(--accent) 70%, var(--text)); font: 600 14px/1.35 var(--font-body); cursor: pointer; overflow-wrap: anywhere; }
  button:hover span { text-decoration: underline; }
  button :global(svg) { flex-shrink: 0; }
  @media (pointer: coarse) { button { min-height: 44px; } }
</style>
