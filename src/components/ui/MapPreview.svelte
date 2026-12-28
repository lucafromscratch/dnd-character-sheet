<script>
  import { t } from '../../i18n/index.js'
  import { previewGrid } from '../../lib/mapLibrary.js'
  import MapArt from './MapArt.svelte'
  import VisiblePreview from './VisiblePreview.svelte'

  export let card
</script>

<VisiblePreview>
  {#key card.revision}
    {#await previewGrid(card) then grid}
      <MapArt {grid} contain spawn={!!card.grid} />
    {:catch}
      <small>{$t('master.changed')}</small>
    {/await}
  {/key}
</VisiblePreview>
