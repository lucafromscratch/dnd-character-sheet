<script>
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { tick } from 'svelte'
  import { t } from '../../i18n/index.js'
  import { dialogFocus } from './dialogFocus.js'
  import { manualEntry, manualPreview, previewText } from './manual.js'
  import CloseButton from './CloseButton.svelte'
  import ReferenceTab from '../tabs/ReferenceTab.svelte'

  let full = false
  let panel
  $: entry = manualEntry($manualPreview?.reference, $t)

  $: description = entry && previewText(entry)

  function close() {
    full = false
    manualPreview.set(null)
  }

  function position(node) {
    const anchor = $manualPreview.anchor
    function place() {
      const rect = anchor.getBoundingClientRect()
      const left = rect.right + 8 + node.offsetWidth < window.innerWidth
        ? rect.right + 8 : rect.left - 8 - node.offsetWidth
      const top = rect.top + (rect.height - node.offsetHeight) / 2
      node.style.setProperty('--left', Math.max(12, Math.min(left, window.innerWidth - node.offsetWidth - 12)) + 'px')
      node.style.setProperty('--top', Math.max(12, Math.min(top, window.innerHeight - node.offsetHeight - 12)) + 'px')
    }
    const observer = new ResizeObserver(place)
    observer.observe(node)
    window.addEventListener('resize', place)
    return { destroy() { observer.disconnect(); window.removeEventListener('resize', place) } }
  }

  async function readMore() {
    full = true
    await tick()
    panel.scrollTop = 0
    panel.querySelector('button').focus({ preventScroll: true })
  }
</script>

{#if $manualPreview}
  <div class="info-backdrop" class:full role="presentation" on:click|self={close}>
    <div class="preview" bind:this={panel} use:dialogFocus={close} use:position role="dialog" aria-modal="true" aria-labelledby="preview-title">
      <header>
        <h2 id="preview-title">{full ? $t('appSection.encyclopedia') : entry?.name ?? $manualPreview.name}</h2>
        <CloseButton on:click={close} />
      </header>
      {#if full}
        <ReferenceTab article={entry} />
      {:else if entry}
        {#if entry.subtitle && !['species', 'subclass'].includes(entry.type)}<small>{entry.subtitle}</small>{/if}
        {#if entry.fields.length}
          <dl>
            {#each entry.fields.slice(0, 3) as field}
              <dt>{field.label}</dt><dd>{typeof field.value === 'string' ? formatDistance(field.value, $distanceUnit) : field.value}</dd>
            {/each}
          </dl>
        {/if}
        {#if description}<p>{description}</p>{/if}
        <button type="button" class="read" on:click={readMore}>
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/></svg>
          {$t('common.readEntry')} <span aria-hidden="true">›</span>
        </button>
      {:else}
        <p>{$t('common.noDescription')}</p>
      {/if}
    </div>
  </div>
{/if}

<style>
  .info-backdrop { position: fixed; inset: 0; display: grid; place-items: center; z-index: 1900; background: rgb(0 0 0 / .18); }
  .preview { position: absolute; top: var(--top); left: var(--left); width: min(390px, 100%); max-height: calc(100dvh - 24px); overflow: auto; overscroll-behavior: contain; padding: 0 18px 14px; border: 1px solid var(--border-strong); border-radius: var(--radius-lg); color: var(--text); background: var(--surface); box-shadow: 0 12px 48px rgb(0 0 0 / .28); overflow-wrap: anywhere; }
  .full { background: rgb(0 0 0 / .5); }
  .full .preview { position: static; width: min(880px, 95vw); max-height: 92dvh; }
  header { position: sticky; top: 0; z-index: 1; background: var(--surface); display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 0 6px; }
  h2 { font: 700 20px/1.2 var(--font-heading); margin: 0; }
  small, dt { color: var(--text-muted); }
  dl { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 5px 8px; font-size: 13px; }
  dd { margin: 0; }
  p { font-size: 15px; line-height: 1.5; white-space: pre-line; }
  .read { display: flex; align-items: center; width: 100%; gap: 8px; padding: 10px 0 0; min-height: 46px; border: 0; border-top: 1px solid var(--border); background: transparent; color: color-mix(in srgb, var(--accent) 75%, var(--text)); font: 600 14px var(--font-body); cursor: pointer; }
  .read span { margin-left: auto; font-size: 22px; }
  @media (max-width: 699px) {
    .info-backdrop { align-items: end; background: rgb(0 0 0 / .5); }
    .preview, .full .preview { position: static; width: 100%; max-height: 90dvh; border-radius: var(--radius-lg) var(--radius-lg) 0 0; padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px)); }
  }
</style>
