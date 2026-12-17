<script>
  // Blocco compatto di una scelta: titolo e contatore opzionale.
  export let issue = ''
  export let hint = ''
  export let title = ''
  export let count = ''
  export let done = false
</script>

<section class="wsec" data-issue={issue}>
  <header>
    <h3>{title}</h3>
    {#if count !== ''}<span class="count" class:done aria-label={`${count}`}>{count}</span>{/if}
  </header>
  {#if hint}<p>{hint}</p>{/if}
  <slot />
</section>

<style>
  p { margin: 0; color: var(--text-muted); font: 400 13px/1.45 var(--font-body); }
  .wsec { min-width: 0; grid-template-columns: minmax(0, 1fr); align-content: start; overflow-wrap: anywhere; display: grid; gap: 10px; padding: 14px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface-2); }
  header { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  h3 { margin: 0; font: 700 15px/1.3 var(--font-body); }
  .count { flex: none; padding: 2px 10px; border-radius: var(--radius-pill); background: color-mix(in srgb, var(--warning) 15%, transparent); color: var(--warning); font: 700 12px var(--font-body); }
  .count.done { background: color-mix(in srgb, var(--success) 20%, transparent); color: var(--success); }
</style>
