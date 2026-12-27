<script module>
  const paths = {
    network: 'M12 8v5M5 16v-3h14v3M9 2h6v6H9zM2 16h6v6H2zM16 16h6v6h-6z',
    map: 'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3ZM9 2v17M15 5v17',
    dice: 'M12 2 22 8v9l-10 5-10-5V8ZM2 8l10 1 10-1M12 2v7L6 17h12l-6-8m-6 8L2 8m16 9 4-9M6 17l6 5 6-5',
    expand: 'M4 10V4h6M14 4h6v6M20 14v6h-6M10 20H4v-6',
    compact: 'M10 4v6H4M20 10h-6V4M14 20v-6h6M4 14h6v6',
    undo: 'M9 5l-6 6 6 6M4 11h10a7 7 0 0 1 7 7v1',
    archive: 'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
    settings: 'M10.4 2h3.2l.6 2.6 1.5.6 2.3-1.4 2.2 2.2-1.4 2.3.6 1.5 2.6.6v3.2l-2.6.6-.6 1.5 1.4 2.3-2.2 2.2-2.3-1.4-1.5.6-.6 2.6h-3.2l-.6-2.6-1.5-.6L6 20.2 3.8 18l1.4-2.3-.6-1.5-2.6-.6v-3.2l2.6-.6.6-1.5L3.8 6 6 3.8l2.3 1.4 1.5-.6ZM15.25 12a3.25 3.25 0 1 1-6.5 0 3.25 3.25 0 1 1 6.5 0Z',
    edit: 'm4 15 12-12 5 5L9 20l-6 1Zm10-9 4 4',
    bow: 'M4 3q17-1 17 17L4 3Zm-1 18L20 4m-4 0h4v4M3 18v3h3',
    crossbow: 'M3 10Q16 8 14 21M3 10l5 8 6 3M5 19 21 3m-6 0h6v6M3 21l3-1 2-3-1-1-3 2Z',
    axe: 'M4 21 18 3m-5 2q-4 5-9 4 0-5 5-7l4 3 5 4 4 3q0 6-7 9 2-6-2-9',
    spear: 'M3 21 16 8m-3 2 2-6 7-2-2 7-6 2Zm-3 1 3 3',
    hammer: 'm3 19 10-10 2 2L5 21Zm6-14 3-3 10 10-3 3ZM7 7l2-2 10 10-2 2Z',
    dagger: 'm8 13 6-7 8-4-4 8-7 6m-5-5 7 7m-5-2-5 5m-1-2 3 3',
    staff: 'M4 22 16 6m-4 1 1-4 5-2 4 4-2 5-5 1-3-4Zm3 1 3-4 1 3-3 2M5 17l3 2',
    target: 'M19 11a8 8 0 1 1-6-6m1 6a4 4 0 1 0 1 3m-4-1L22 2m-5 5V3m0 4h4',
    sword: 'm9 12 9-9h3v3l-9 9M6 9l9 9M9 15l-5 5m-1-2 3 3m6-9 5-5',
    feather: 'M6 17C3 8 11 2 21 3c0 3-.8 6-2 8l-5 1 3 2c-2 3-6 5-11 3Zm-3 4L15 9',
    heart: 'M12 21C10 19 2 14 2 8.5a5 5 0 0 1 10-1 5 5 0 0 1 10 1C22 14 14 19 12 21ZM6 12h3l2-3 2 6 2-3h3',
    crown: 'm3 7 5 4 4-7 4 7 5-4-2 10H5Zm3 13h12m-6-8v1',
    flag: 'M5 22V4q4-3 8 0t8 0l-2 4 2 5q-4 3-8 0t-8 0',
    hourglass: 'M5 3h14M5 21h14M7 3v3q0 3 5 6-5 3-5 6v3m10-18v3q0 3-5 6 5 3 5 6v3M9 7h6m-5 11h4',
    skull: 'M8 21v-4a8 8 0 1 1 8 0v4Zm3 0v-2m2 2v-2M9 9a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm6 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3ZM12 14v1',
    coins: 'M15 9A6.5 6.5 0 1 1 2 9a6.5 6.5 0 1 1 13 0ZM18 9a6.5 6.5 0 1 1-9 9M7 9h3m-1.5-1.5v3M17 15l-2 2',
    gem: 'M3 9l4-5h10l4 5-9 12ZM3 9h18M12 4 8 9l4 12 4-12Z',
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
    arrowRight: 'M4 12h16m-7-7 7 7-7 7',
    wand: 'M2 19 14 7l3 3L5 22Zm9-9 3 3M5 3v5M2.5 5.5h5M19 1v5m-2.5-2.5h5M19 14v6m-3-3h6',
    upload: 'M12 16V3m-6 6 6-6 6 6M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4',
  }
  const aliases = {
    str: 'sword', dex: 'feather', con: 'heart', int: 'book', wis: 'eye', cha: 'crown',
    classFeature: 'class', subclassFeature: 'class', subclass: 'class', trait: 'species', traitOption: 'species',
    weapon: 'class', armor: 'shield', tool: 'gear', condition: 'shield',
    elf__elven_lineage: 'species', elf__keen_senses: 'eye', gnome__gnomish_lineage: 'spell',
    tiefling__fiendish_legacy: 'spell', darkvision: 'eye', elf__trance: 'moon', elf__fey_ancestry: 'species',
  }
</script>

<script>
  export let type = 'book'
  export let size = 20
</script>

<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
  <path d={paths[aliases[type] ?? type] ?? paths.book}/>
</svg>
