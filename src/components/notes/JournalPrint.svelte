<script>
  import { t } from '../../i18n/index.js'
  export let campaign
  export let index
</script>

<div class="print-only">
  <h1>{$t('notes.title')} · {campaign.name || $t('notes.defaultCampaign')}</h1>
  {#each ['entries', 'npcs', 'places'] as kind}
    {#if index[kind].length}
      <h2>{$t('notes.' + kind)}</h2>
      {#each index[kind] as n (n.key)}
        <article>
          <h3>{n.label}</h3>
          {#if n.meta}<p class="meta">{n.meta}</p>{/if}
          {#each n.item.tags || [] as tag}
            <p class="meta">{tag.type ? $t('notes.tagType_' + tag.type) + ' · ' : ''}{tag.name || tag}</p>
          {/each}
          <p>{n.content}</p>
          {#each n.item.clues || [] as clue}
            <p>{clue.done ? '☑' : '☐'} {clue.text}</p>
          {/each}
          {#if n.neighbors.size}
            <p class="meta">{$t('notes.related')} · {[...n.neighbors.keys()].map(k => index.nodes.get(k).label).join(' · ')}</p>
          {/if}
        </article>
      {/each}
    {/if}
  {/each}
</div>

<style>
  .print-only { color: #111; font: 11pt/1.45 Arial, sans-serif; overflow-wrap: anywhere; }
  h1 { margin: 0 0 18px; font-size: 22pt; }
  h2 { margin: 18px 0 8px; padding-bottom: 4px; border-bottom: 1px solid #888; font-size: 15pt; }
  article { margin: 0 0 12px; }
  h3 { margin: 0 0 4px; font-size: 12pt; }
  h2, h3 { break-after: avoid; }
  p { margin: 3px 0; white-space: pre-wrap; }
  .meta { color: #555; font-size: 9pt; }
</style>
