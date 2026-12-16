<script>
  import { hpBarColor } from '../../lib/dndCalc.js'

  // Barra dei punti ferita. Larghezza e colore sono dati calcolati: passano come
  // variabili CSS, tutta la presentazione sta nelle classi.
  export let hp
  export let mini = false

  $: pct = hp.max > 0 ? Math.max(0, Math.min(1, hp.current / hp.max)) * 100 : 0
</script>

<span class="hp-bar" class:mini>
  <span class="hp-bar-fill" style="--hp-pct: {pct}%; --hp-color: {hpBarColor(hp.current, hp.max)}"></span>
</span>

<style>
  .mini { width: 70px; }
</style>
