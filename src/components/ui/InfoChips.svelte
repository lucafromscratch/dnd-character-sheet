<script>
  import { t, format } from '../../i18n/index.js'

  // Etichette (proprietà, maestrie…) che si possono toccare per leggere la descrizione.
  // Ogni voce: { key, label, title?, text?, detail?, tone? }. Con `text` diventa un
  // pulsante di espansione; senza, resta una semplice etichetta.
  export let items = []
  let openKey = null

  $: open = items.find((i) => i.key === openKey) ?? null
  const toggle = (key) => { openKey = openKey === key ? null : key }
</script>

{#if items.length}
  <div class="chips">
    {#each items as item (item.key)}
      {#if item.text}
        <button
          type="button" class="chip info {item.tone ?? ''}" class:selected={openKey === item.key}
          aria-expanded={openKey === item.key} aria-label={format($t('attacks.showDescription'), { name: item.title || item.label })}
          on:click={() => toggle(item.key)}
        >
          {item.label}
          <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>
        </button>
      {:else}
        <span class="chip {item.tone ?? ''}">{item.label}</span>
      {/if}
    {/each}
  </div>
  {#if open}
    <div class="panel" role="region" aria-label={open.title || open.label}>
      <strong>{open.title || open.label}</strong>
      <p>{open.text}</p>
      {#if open.detail}<p class="detail">{open.detail}</p>{/if}
    </div>
  {/if}
{/if}

<style>
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { display: inline-flex; align-items: center; gap: 5px; padding: 2px 9px; border: 1px solid var(--border); border-radius: var(--radius-pill); background: var(--surface); color: var(--text-muted); font: 400 12px/1.5 var(--font-body); }
  .chip.info { cursor: pointer; min-height: 44px; }
  .chip[aria-expanded="true"] svg { transform: rotate(180deg); }
  .chip.info:hover { border-color: var(--accent); }
  .chip.selected { border-color: var(--accent); background: var(--selected-bg); color: var(--accent); }
  .chip.mastery { border-color: var(--accent); background: var(--selected-bg); color: var(--accent); font-weight: 600; }
  .chip.mastery.selected { box-shadow: inset 0 0 0 1px var(--accent); }
  .panel { display: grid; gap: 4px; margin-top: 8px; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface-2); }
  .panel strong { font: 600 14px/1.3 var(--font-body); color: var(--text); }
  .panel p { margin: 0; color: var(--text-muted); font: 400 13px/1.45 var(--font-body); }
  .panel .detail { color: var(--text); font-weight: 500; }
</style>
