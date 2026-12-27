<script>
  import Modal from '../ui/Modal.svelte'
  import { t } from '../../i18n/index.js'
  import { tableOrigin } from '../../stores/liveTable.js'
  import { askConfirm } from '../../stores/dialog.js'

  export let host
  export let participants
  export let close
  let address = $host.origin
  let password = ''
  let base = ''
  let copied = ''
  $: connected = $host.status === 'connected'
  $: heroes = participants.filter(p => p.team === 'hero')
  $: choices = [...$host.addresses, $host.origin]
  $: origin = choices.includes(base) ? base : choices[0]
  $: valid = tableOrigin(address)
  function start() {
    if (valid) host.start(valid, password)
  }
  async function copy(input, id) {
    input.select()
    try { await navigator.clipboard.writeText(input.value) }
    catch {
      if (!document.execCommand?.('copy')) return
    }
    copied = id
  }
  async function stop() {
    if (await askConfirm($t('live.stopConfirm'), { confirmLabel: $t('live.stop') })) host.stop()
  }
  async function rotate(id) {
    if (await askConfirm($t('live.rotateConfirm'), { confirmLabel: $t('live.rotate') })) {
      copied = ''
      host.rotate(id)
    }
  }
</script>

<Modal title={$t('live.share')} on:close={close}>
  <div class="stack">
    {#if connected}
      <strong role="status">{$t('live.connected')} · {$host.online.length}/{heroes.length}</strong>
      {#if choices.length > 1}
        <label>{$t('live.address')}
          <select value={origin} on:change={e => base = e.currentTarget.value}>
            {#each choices as url}<option value={url}>{url}</option>{/each}
          </select>
        </label>
      {/if}
      <p>{$t('live.links')}</p>
      {#each heroes as p (p.id)}
        {@const link = origin + '/#tavolo=' + $host.tokens[p.id]}
        <div class="card">
          <strong>#{p.number} {p.name}</strong>
          <small class:online={$host.online.includes(p.id)}>{$host.online.includes(p.id) ? $t('live.present') : $t('live.absent')}</small>
          <input readonly value={link} aria-label={$t('live.invite') + ' · ' + p.name} on:click={e => e.currentTarget.select()} />
          <button class="btn" on:click={e => copy(e.currentTarget.parentElement.querySelector('input'), p.id)}>
            {copied === p.id ? $t('live.copied') : $t('live.copy')}
          </button>
          <button class="btn" on:click={() => rotate(p.id)}>{$t('live.rotate')}</button>
        </div>
      {:else}
        <p>{$t('live.noHeroes')}</p>
      {/each}
    {:else}
      <p>{$t('live.setup')}</p>
      <form class="stack" on:submit|preventDefault={start}>
        <label>{$t('live.server')}<input type="url" required bind:value={address} placeholder="https://…" /></label>
        <label>{$t('live.password')}<input type="password" maxlength="160" autocomplete="off" bind:value={password}/></label>
        {#if $host.status !== 'idle'}
          <p role="status">{$t('live.' + $host.status)}</p>
        {:else if !valid}
          <p role="alert">{$t('live.invalidAddress')}</p>
        {/if}
        <button class="btn btn-accent" disabled={!valid || $host.status === 'connecting'}>{$t('live.open')}</button>
      </form>
    {/if}
    {#if $host.status !== 'idle'}
      <button class="btn btn-danger" on:click={stop}>{$t('live.stop')}</button>
    {/if}
    <button class="btn" on:click={close}>{$t('common.done')}</button>
  </div>
</Modal>

<style>
  .stack, label { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
  label { font-size: 14px; gap: 6px; }
  .card { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px; padding: 12px; margin: 0; }
  strong { overflow-wrap: anywhere; }
  .card input { grid-column: 1 / -1; }
  input, select { font-size: 15px; width: 100%; min-width: 0; }
  .btn { font-size: 13px; letter-spacing: normal; padding-inline: 8px; }
  p, small { color: var(--text-muted); font-size: 14px; line-height: 1.5; margin: 0; }
  small.online { color: var(--success); font-weight: bold; }
</style>
