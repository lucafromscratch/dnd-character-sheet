<script>
  import CloseButton from './CloseButton.svelte'
  import { tick } from 'svelte'
  import { createEventDispatcher } from 'svelte'
  import { t } from '../../i18n/index.js'

  export let label = ''
  export let value = ''
  export let options = []
  export let icon = 'language'

  let root
  let open = false
  const dispatch = createEventDispatcher()
  $: selected = options.find(option => option.value === value) || options[0]

  const closeDialog = () => {
    open = false
    root?.querySelector('.option-picker-trigger')?.focus()
  }

  const choose = (option) => {
    value = option.value
    dispatch('select', option.value)
    closeDialog()
  }

  const toggleDialog = async () => {
    open = !open
    if (open) {
      await tick()
      root?.querySelector('[aria-checked="true"]')?.focus()
    }
  }

  const handleKeys = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeDialog()
      return
    }
    if (event.key === 'Tab') {
      const buttons = [...(root?.querySelectorAll('.option-picker-dialog button') || [])]
      if (!buttons.length) return
      const first = buttons[0], last = buttons[buttons.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const items = [...(root?.querySelectorAll('[role="radio"]') || [])]
    if (!items.length) return
    event.preventDefault()
    const current = items.indexOf(document.activeElement)
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? items.length - 1
        : (Math.max(current, 0) + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length
    items[next].focus()
  }
</script>

<div class="option-picker" bind:this={root}>
  <button
    type="button"
    class="btn option-picker-trigger"
    aria-label={`${label}: ${selected?.label}`}
    aria-haspopup="dialog"
    aria-expanded={open}
    on:click={toggleDialog}
  >
    <span class="picker-icon" aria-hidden="true">
      {#if icon === 'language'}
        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>
      {:else}
        {#if icon === 'distance'}
          <svg viewBox="0 0 24 24"><path d="M3 7.5 7.5 3 21 16.5 16.5 21 3 7.5Z"/><path d="m7.5 7.5 2-2m1 5 2-2m1 5 2-2"/></svg>
        {:else}
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>
        {/if}
      {/if}
    </span>
    <span>{selected?.label}</span>
  </button>

  {#if open}
    <div class="option-picker-backdrop">
      <div class="option-picker-dialog" role="dialog" aria-modal="true" aria-label={label}>
        <header>
          <h2>{label}</h2>
          <CloseButton on:click={closeDialog} on:keydown={handleKeys} />
        </header>
        <div class="option-picker-options" role="radiogroup" aria-label={label}>
          {#each options as option}
            <button
              type="button"
              role="radio"
              aria-checked={value === option.value}
              class="pick"
              class:selected={value === option.value}
              on:click={() => choose(option)}
              on:keydown={handleKeys}
            >
              <span>{option.label}</span>
            </button>
          {/each}
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  .option-picker { position: relative; }
  .option-picker-trigger { min-width: 0; justify-content: flex-start; gap: 9px; }
  .picker-icon { display: inline-grid; flex: 0 0 18px; place-items: center; width: 18px; height: 18px; }
  .picker-icon svg { display: block; width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  .option-picker-backdrop { position: fixed; z-index: 1300; inset: 0; display: grid; place-items: center; padding: 18px; background: rgba(0,0,0,.56); }
  .option-picker-dialog { width: min(420px, 100%); padding: 18px; border: 1px solid var(--border-strong); border-radius: var(--radius-lg); background: var(--surface); color: var(--text); box-shadow: 0 18px 50px rgba(0,0,0,.32); }
  .option-picker-dialog header { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
  .option-picker-dialog h2 { margin: 0; color: var(--accent); font: 700 18px var(--font-heading); }
  .option-picker-options { display: grid; gap: 9px; }
  .option-picker-options button { display: flex; align-items: center; justify-content: center; box-sizing: border-box; width: 100%; min-height: 58px; padding: 12px 14px; font: 600 15px var(--font-body); }
  @media (max-width: 600px) {
    .option-picker-backdrop { padding: 14px; }
    .option-picker-dialog { padding: 14px; }
    .option-picker-options button { min-height: 60px; font-size: 16px; }
  }
</style>
