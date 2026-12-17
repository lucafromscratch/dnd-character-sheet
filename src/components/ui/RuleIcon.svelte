<script>
  export let type = 'book'
  export let size = 20

  const paths = {
    book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
    species: 'M20 3C10 3 3 7 4 14a6 6 0 0 0 6 6c7 0 10-8 10-17ZM3 21 15 9M9 15V9m0 6h6',
    class: 'm4 3 4 1 12 13-3 3L4 7 4 3Zm9 16 6-6m0 6 2 2M4 17l4-4m6-5 3-4 4-1-1 4-4 4M3 21l4-4m-2-4 6 6',
    feat: 'm12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',
    spell: 'm9 6 2 6 6 2-6 2-2 6-2-6-6-2 6-2 2-6Zm9-4 1 3 3 1-3 1-1 3-1-3-3-1 3-1 1-3Z',
    eye: 'M2 12q10-15 20 0-10 15-20 0Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    moon: 'M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Zm-3-11v6m-3-3h6',
    shield: 'M12 2 3 6v5q1 7 9 11 8-4 9-11V6L12 2Zm-4 9 3 3 5-5',
    gear: 'M4 7h16l1 14H3L4 7Zm4 1V6a4 4 0 0 1 8 0v2M4 13h16m-9 0v2h2v-2',
    background: 'M12 22c3-4 8-9 8-13a8 8 0 1 0-16 0c0 4 5 9 8 13Zm3-13a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    rule: 'M5 4h14v16H5zM9 8h6m-6 4h6m-6 4h3',
    arrow: 'M5 19 19 5M7 5h12v12',
  }
  const aliases = { classFeature: 'class', subclassFeature: 'class', subclass: 'class', trait: 'species', traitOption: 'species', weapon: 'class', armor: 'shield', tool: 'gear', condition: 'shield', elf__elven_lineage: 'species', elf__keen_senses: 'eye', gnome__gnomish_lineage: 'spell', tiefling__fiendish_legacy: 'spell', darkvision: 'eye', elf__trance: 'moon', elf__fey_ancestry: 'species' }
</script>

<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
  <path d={paths[aliases[type] ?? type] ?? paths.book}/>
</svg>
