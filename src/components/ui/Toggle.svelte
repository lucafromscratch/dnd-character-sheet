<script>
  import { createEventDispatcher } from 'svelte'

  // Interruttore a bordo colorato: sostituisce le checkbox native.
  // Stesso linguaggio visivo di Choice/Multi (classe globale .pick).
  export let checked = false
  export let disabled = false
  export let title = undefined
  let className = ''
  export { className as class }

  const dispatch = createEventDispatcher()
  const toggle = () => {
    if (disabled) return
    checked = !checked
    dispatch('change', checked)
  }
</script>

<button type="button" class="pick toggle {className}" class:selected={checked} aria-pressed={checked} {disabled} {title} on:click={toggle}>
  <slot />
</button>

<style>
  .toggle {
    display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    max-width: 100%; min-height: 36px; padding: 6px 12px; border-radius: var(--radius);
    font-size: 13px; font-weight: 600; line-height: 1.25; text-align: center;
  }
  .toggle.selected { color: var(--accent); }
</style>
