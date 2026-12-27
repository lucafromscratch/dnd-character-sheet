<script>
  import { t } from '../../i18n/index.js'
  import { importMapImage } from '../../lib/mapImage.js'
  import { showNotice } from '../../stores/dialog.js'
  import RuleIcon from '../ui/RuleIcon.svelte'

  export let choose
  export let busy
  export let replace = false
  let input
  async function load() {
    const file = input.files[0]
    if (!file || busy) return
    input.value = ''
    busy = true
    let image
    try {
      image = await importMapImage(file)
    } catch {
      await showNotice($t('master.invalidImage'))
    } finally { busy = false }
    if (image) choose(image, file.name.replace(/\.[^.]+$/, '').slice(0, 80))
  }
</script>

<input hidden type="file" accept="image/png,image/jpeg,image/webp" bind:this={input} on:change={load} />
<button class="btn keep-label" disabled={busy} on:click={() => input.click()}>
  <RuleIcon type="upload" size={18} />
  {replace ? $t('master.changeImage') : $t('master.import')}
</button>
