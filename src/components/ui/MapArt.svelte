<script>
  import { v4 as uuid } from 'uuid'
  import { rows, terrain } from '../../lib/battleGrid.js'

  export let grid
  export let lines = true
  export let spawn = true
  export let cursor = null
  export let contain = false
  const id = 'art-' + uuid()
  const fill = key => 'url(#' + id + '-' + key + ')'
  $: w = grid.size
  $: h = rows(grid)
  $: bg = grid.background
  $: paths = terrainPaths(grid)

  // One SVG path per material keeps thumbnails and large painted maps light.
  function terrainPaths({ size, tiles }) {
    const paths = {}
    for (const [cell, tile] of Object.entries(tiles)) {
      paths[tile] = (paths[tile] ?? '') + 'M' + (cell % size) + ' ' + Math.floor(cell / size) + 'h1v1h-1z'
    }
    return paths
  }
</script>

<svg viewBox={'0 0 ' + w + ' ' + h} preserveAspectRatio={contain ? 'xMidYMid meet' : 'none'} aria-hidden="true">
  <defs>
    <pattern id={id + '-grid'} width="1" height="1" patternUnits="userSpaceOnUse">
      <path d="M1 0H0V1" fill="none" stroke="#fff9dc" stroke-opacity=".58" stroke-width=".08"/>
      <path d="M1 0H0V1" fill="none" stroke="#1b1930" stroke-opacity=".72" stroke-width=".045"/>
    </pattern>
    <pattern id={id + '-wall'} width="1" height="1" patternUnits="userSpaceOnUse">
      <rect width="1" height="1" fill="#35333e"/>
      <path d="M0 .48H1M0 0H1M.28 0v.48M.77 .48V1" stroke="#1f1e25" stroke-width=".07"/>
      <path d="M0 .54H1M0 .06H1" stroke="#676570" stroke-width=".05"/>
    </pattern>
    <pattern id={id + '-stone'} width="1" height="1" patternUnits="userSpaceOnUse">
      <rect width="1" height="1" fill="#b9b5b4"/>
      <path d="M.03 .97V.03H.97" stroke="#e0ddda" fill="none" stroke-width=".06"/>
      <path d="M.2 .78l.16-.07M.54 .29l.12-.06" stroke="#9e999d" stroke-width=".06"/>
    </pattern>
    <pattern id={id + '-grass'} width="1" height="1" patternUnits="userSpaceOnUse">
      <rect width="1" height="1" fill="#9dbb87"/>
      <path d="M.25 .52l.16.21.08-.32m.13-.08.09-.13" stroke="#5c8656" stroke-width=".06" fill="none"/>
    </pattern>
    <pattern id={id + '-water'} width="1" height="1" patternUnits="userSpaceOnUse">
      <rect width="1" height="1" fill="#619eb9"/>
      <path d="M0 .34q.25-.18.5 0t.5 0M0 .72q.25-.18.5 0t.5 0" fill="none" stroke="#bce6ed" stroke-width=".06"/>
    </pattern>
    <pattern id={id + '-rough'} width="1" height="1" patternUnits="userSpaceOnUse">
      <rect width="1" height="1" fill="#d89642" opacity=".65"/>
      <path d="M0 1L1 0M0 .5L.5 0M.5 1L1 .5" stroke="#754a28" stroke-width=".085"/>
    </pattern>
    <pattern id={id + '-hazard'} width="1" height="1" patternUnits="userSpaceOnUse">
      <rect width="1" height="1" fill="#e67656" opacity=".75"/>
      <path d="M.5 .12L.92 .84H.08Z" fill="#963b26" stroke="#ffe0a2" stroke-width=".05"/>
      <path d="M.5 .38v.22m0 .06v.08" stroke="white" stroke-width=".08"/>
    </pattern>
    {#each ['door', 'openDoor'] as door}
      <pattern id={id + '-' + door} width="1" height="1" patternUnits="userSpaceOnUse">
        <rect width="1" height="1" fill="#edc58e" opacity=".75" />
        <path d="M.12 .92V.1H.88V.92" stroke="#432d24" stroke-width=".12" fill="none"/>
        {#if door === 'door'}
          <path d="M.19 .16H.81V.92H.19Z" fill="#8d4b28"/>
          <circle cx=".66" cy=".55" r=".075" fill="#ffe89a"/>
        {:else}
          <path d="M.19 .16L.36 .3V.99L.19 .92Z" fill="#965334"/>
        {/if}
      </pattern>
    {/each}
  </defs>
  <rect width={w} height={h} fill="#ede4cf"/>
  {#if bg}
    <image href={bg.src} x={bg.x} y={bg.y} width={bg.width} height={bg.height}
      opacity={bg.opacity} preserveAspectRatio="none"/>
  {/if}
  {#each terrain as tile}
    {#if paths[tile]}<path d={paths[tile]} fill={fill(tile)}/>{/if}
  {/each}
  {#if lines}<rect width={w} height={h} fill={fill('grid')}/>{/if}
  {#if spawn}
    <g transform={'translate(' + (grid.actor % w) + ' ' + Math.floor(grid.actor / w) + ')'}>
      <circle cx=".5" cy=".5" r=".46" fill="#432d89" stroke="#fff5c3" stroke-width=".06"/>
      <path d="M.34 .81V.2L.76 .37.34 .54" fill="#ffda82" stroke="#ffda82" stroke-width=".07" stroke-linejoin="round"/>
    </g>
  {/if}
  {#if cursor != null}
    <rect x={cursor % w + .04} y={Math.floor(cursor / w) + .04} width=".92" height=".92"
      fill="#7658ff" fill-opacity=".26" stroke="#482ad6" stroke-width=".08"/>
  {/if}
</svg>

<style>
  svg { display: block; width: 100%; height: 100%; pointer-events: none; user-select: none; }
</style>
