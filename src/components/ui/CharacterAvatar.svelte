<script>
  import { isPortrait } from '../../lib/portrait.js'

  export let theme
  export let portrait = ''
  let failed = ''
  $: showImage = isPortrait(portrait) && failed !== portrait
</script>

{#if showImage}
  <img src={portrait} alt="" on:error={event => failed = event.currentTarget.src} />
{:else}
  <svg aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="currentColor">
    <circle cx="24" cy="24" r="22.5" stroke-dasharray="1 3" opacity=".65" />
    <path d="M24 0l2 3-2 3-2-3Zm0 42 2 3-2 3-2-3ZM0 24l3-2 3 2-3 2Zm42 0 3-2 3 2-3 2Z" fill="currentColor" stroke="none"/>
    <path transform="translate(8 8)" d={theme.emblem} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/if}

<style>
  svg, img { display: block; width: 100%; height: 100%; color: #ffdf97; }
  img { object-fit: cover; border-radius: 50%; }
</style>
