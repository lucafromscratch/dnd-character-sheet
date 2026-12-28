<script>
  import { t, format } from '../../i18n/index.js'
  import { archiveRows } from '../../stores/archive.js'
  import { askConfirm } from '../../stores/dialog.js'

  export let sync
  export let participant
  export let owner
  export let participants = []
  export let disconnect = null
  export let associate = null
  export let busy = false
  let choice = ''
  let failed = false
  let picker
  $: sheets = $archiveRows.filter(row => !row.trashedAt &&
    !participants.some(p => p !== participant && p.sheetId === row.sheet.meta.id))
  $: status = $sync[participant.binding] ?? (disconnect && !participant.binding && { state: 'syncDetached' })
  $: outdated = status?.state === 'syncOutdated'
  $: error = outdated || status && ['syncConflict', 'syncFailed'].includes(status.state)

  async function unlink() {
    const pawn = participant
    if (!await askConfirm($t('live.unlinkConfirm'), { confirmLabel: $t('live.unlink') }) || pawn !== participant) return
    if (disconnect) await disconnect(pawn)
    else sync.disconnect(pawn.binding, owner)
  }
  async function connect() {
    const pawn = participant
    const row = sheets.find(r => r.sheet.meta.id === choice)
    if (!row || busy) return
    const message = format($t('live.associateConfirm'), { pawn: pawn.name, name: row.sheet.name || $t('common.unnamed'),
      hp: row.sheet.hp?.current ?? '—', max: row.sheet.hp?.max ?? '—' })
    if (!await askConfirm(message, { confirmLabel: $t('live.associate') })) return
    if (pawn !== participant || !associate || !sheets.some(r => r.revision === row.revision && r.sheet.meta.id === choice)) {
      failed = true
      return
    }
    try { failed = !await associate(pawn, row) }
    catch { failed = true }
    if (!failed) {
      choice = ''
      if (picker) picker.open = false
    }
  }
</script>

{#if status}
  <div class="sync" class:error class:detached={status.state === 'syncDetached'}>
    <span role={error ? 'alert' : 'status'}>{$t('live.' + status.state)}{status.name ? ' · ' + status.name : ''}</span>
    {#if !outdated && status.state !== 'syncing'}
      {#if error}<button class="btn" disabled={busy} on:click={() => sync.sync(owner, participant, true)}>{$t('common.retry')}</button>{/if}
      {#if participant.sheetId || status.state !== 'syncDetached'}
        <button class="btn" disabled={busy} on:click={unlink}>{$t('live.unlink')}</button>
      {/if}
    {/if}
    {#if associate && !outdated}
      <details bind:this={picker}>
        <summary>{$t('live.associate')}</summary>
        {#if sheets.length}
          <label>{$t('encounter.sheet')}
            <select bind:value={choice} disabled={busy} on:change={() => failed = false}>
              <option value="">{$t('live.choose')}</option>
              {#each sheets as row}
                <option value={row.sheet.meta.id}>{row.sheet.name || $t('common.unnamed')}</option>
              {/each}
            </select>
          </label>
          <button class="btn" disabled={busy || !choice || status.state === 'syncing'} on:click={connect}>{$t('live.associate')}</button>
        {:else}<p>{$t('live.noSheets')}</p>{/if}
        {#if failed}<p class="error" role="alert">{$t('live.associateFailed')}</p>{/if}
      </details>
    {/if}
  </div>
{/if}

<style>
  .sync { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; font-size: 13px; color: var(--success); }
  span { flex: 1 1 120px; overflow-wrap: anywhere; }
  .error { color: var(--danger); }
  .detached { color: var(--text-muted); }
  details { color: var(--ink); min-width: 0; max-width: 100%; }
  details[open] { flex-basis: 100%; }
  summary { cursor: pointer; color: var(--accent); padding-block: 8px; }
  label { display: grid; gap: 5px; margin-bottom: 6px; }
  select { min-width: 0; max-width: 100%; }
  .btn { font-size: 12px; min-height: 34px; padding: 5px 8px; letter-spacing: normal; }
</style>
