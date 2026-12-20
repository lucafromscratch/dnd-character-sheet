<script>
  import { customSource, savedSources } from '../../lib/data/sourceIndex.js'
  import { referenceSources } from '../../lib/catalogChoices.js'
  export let sources = null
  export let reference = null
  export let saved = null
  $: badges = sources ?? referenceSources(reference)
</script>

{#each badges.length ? badges : savedSources(saved) as source}
  <span class="source" class:custom={source.id === customSource.id} title={source.name}>{source.label}</span>
{/each}

<style>
  .source {
    display: inline-block; vertical-align: middle; margin: 2px 0 2px 4px; padding: 2px 6px;
    background: var(--surface-2); border: 1px solid var(--border); border-radius: 5px;
    font: 600 10px/1.35 var(--font-body); letter-spacing: .04em; color: var(--text-muted);
    overflow-wrap: anywhere; max-width: 100%;
  }
  .custom { background: var(--selected-bg); color: var(--accent); }
</style>
