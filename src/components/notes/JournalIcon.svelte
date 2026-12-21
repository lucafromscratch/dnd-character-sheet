<script module>
  const paths = {
    entries: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
    places: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
    npcs: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a6 6 0 0 1 6-5h4a6 6 0 0 1 6 5v2',
    clues: 'M5 5h14v16l-7-5-7 5zM9 2h6',
    map: 'M9 5a3 3 0 1 1 6 0 3 3 0 0 1-6 0ZM2 18a3 3 0 1 1 6 0 3 3 0 0 1-6 0ZM16 18a3 3 0 1 1 6 0 3 3 0 0 1-6 0ZM6 15l5-7m2 0 5 7m-10 3h8',
    link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2m3 6a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
    add: 'M12 5v14M5 12h14', close: 'M6 6l12 12M6 18 18 6',
    down: 'm6 9 6 6 6-6', prev: 'm15 6-6 6 6 6', next: 'm9 6 6 6-6 6',
    back: 'M20 12H4m7-7-7 7 7 7', check: 'm4 12 5 5L20 6',
    trash: 'M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7',
    list: 'M8 6h13M8 12h13M8 18h13M3 6h.4M3 12h.4M3 18h.4',
    export: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    print: 'M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zM17 11h1',
    panel: 'M3 4h18v16H3zM15 4v16',
    edit: 'm4 15 12-12 5 5L9 20l-6 1Zm10-9 4 4',
  }
</script>

<script>
  export let name
  export let size = 18
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d={paths[name]} />
</svg>

<style>
  svg { flex: none; }
</style>
