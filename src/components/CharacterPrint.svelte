<script>
  import { flushSync } from 'svelte'
  import { characterSheet } from '../lib/pdf/sheet.js'
  import { distanceUnit } from '../stores/distance.js'
  import SheetPage from './SheetPage.svelte'

  export let character
  export let preview
  let pages = []

  // beforeprint is synchronous, including when invoked from the browser menu.
  // Mount the vector sheets only while the browser is preparing the print job.
  function prepare() {
    flushSync(() => { pages = (preview ?? characterSheet(character, $distanceUnit)).pages })
  }
</script>

<svelte:window on:beforeprint={prepare} on:afterprint={() => pages = []} />

<div class="print-only">
  {#each pages as items}
    <div class="page"><SheetPage {items} /></div>
  {/each}
</div>

<style>
  @media print {
    .page { page: character; break-inside: avoid; }
    .page + .page { break-before: page; }
    .page :global(svg) { width: 100%; max-height: 296.8mm; }
  }
</style>
