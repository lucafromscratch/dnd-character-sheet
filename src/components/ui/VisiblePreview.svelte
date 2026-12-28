<script context="module">
  const callbacks = new WeakMap()
  const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
    for (const entry of entries) callbacks.get(entry.target)?.(entry.isIntersecting)
  }, { rootMargin: '120px' })
</script>

<script>
  let visible = !observer
  function observe(element) {
    if (!observer) return
    callbacks.set(element, value => visible = value)
    observer.observe(element)
    return { destroy() {
      observer.unobserve(element)
      callbacks.delete(element)
    } }
  }
</script>

<span use:observe>
  {#if visible}<slot />{/if}
</span>

<style>
  span { display: block; width: 100%; height: 100%; }
</style>
