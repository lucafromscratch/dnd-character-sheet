<script>
  import { createEventDispatcher } from 'svelte'
  import { t } from '../../i18n/index.js'

  export let editing = false
  export let ariaLabel = ''
  export let expanded = undefined
  const dispatch = createEventDispatcher()
</script>

<button
  type="button"
  class="panel-edit-toggle"
  class:active={editing}
  aria-label={ariaLabel || (editing ? $t('common.finishEditing') : $t('common.editPanel'))}
  title={ariaLabel || (editing ? $t('common.finishEditing') : $t('common.editPanel'))}
  aria-haspopup={expanded === undefined ? undefined : 'dialog'}
  aria-expanded={expanded}
  aria-pressed={editing}
  on:click={() => dispatch('toggle', !editing)}
>
  {#if editing}
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>
  {:else}
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5.5 4 4M4 20l4.1-.9L19 8.2a2.1 2.1 0 0 0-3-3L5.1 16.1 4 20Z" /></svg>
  {/if}
</button>

<style>
  .panel-edit-toggle {
    display: inline-flex;
    box-sizing: border-box;
    align-items: center;
    justify-content: center;
    flex: 0 0 36px;
    width: 36px;
    height: 36px;
    min-width: 36px;
    padding: 0;
    line-height: 0;
    color: var(--text-muted);
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    cursor: pointer;
  }
  .panel-edit-toggle:hover, .panel-edit-toggle:focus-visible {
    color: var(--accent);
    border-color: var(--accent);
    outline: none;
  }
  .panel-edit-toggle.active {
    color: var(--accent-contrast, #fff);
    background: var(--accent);
    border-color: var(--accent);
  }
  svg { display: block; flex: 0 0 20px; width: 20px; height: 20px; margin: 0 auto; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
</style>
