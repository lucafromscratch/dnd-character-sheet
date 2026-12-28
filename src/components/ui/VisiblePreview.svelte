<script context="module" lang="ts">
  const callbacks = new WeakMap<Element, (visible: boolean) => void>()
  const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
    for (const entry of entries) callbacks.get(entry.target)?.(entry.isIntersecting)
  }, { rootMargin: '120px' })
</script>

<script lang="ts">
  let visible = !observer
  function observe(element: HTMLElement) {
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
