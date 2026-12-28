<script>
  import { onMount } from 'svelte'
  import { t } from '../i18n/index.js'
  import { askConfirm, showNotice } from '../stores/dialog.js'
  import { listDrafts, removeDraft } from '../lib/editorDrafts.js'

  export let kind
  export let resume
  export let disabled = false
  let rows = []
  let failed = false
  let busy = false
  let request = 0

  async function refresh() {
    const current = ++request
    try {
      const result = await listDrafts(kind)
      if (current === request) ({ rows, failed } = result)
    } catch { failed = true }
  }
  onMount(() => { refresh() })

  async function discard(row) {
    if (!await askConfirm($t('drafts.confirm'), { confirmLabel: $t('drafts.remove') })) return
    busy = true
    try {
      if (!await removeDraft(kind, row)) await showNotice($t('archive.staleAction'))
    } catch { await showNotice($t('drafts.removeFailed')) }
    finally { busy = false; refresh() }
  }
</script>

<svelte:window on:focus={refresh} />
{#if failed}
  <p role="alert">{$t('drafts.readFailed')} <button class="btn" on:click={refresh}>{$t('common.retry')}</button></p>
{/if}
{#if rows.length}
  <section aria-label={$t('drafts.' + kind)}>
    <h3>{$t('drafts.' + kind)}</h3>
    {#each rows as row (row.id)}
      {@const valid = row.version === 1 && row.value && (kind === 'map' || row.value.draft)}
      <div>
        <span>
          <strong>{valid ? (row.value.name || row.value.draft?.name || $t(kind === 'map' ? 'master.untitled' : 'home.guidedCreation')) : $t('drafts.invalid')}</strong>
          <small>{#if valid && kind === 'wizard'}{$t('wizard.steps.' + row.value.step)} · {/if}{new Date(row.updatedAt).toLocaleString()}</small>
        </span>
        <button class="btn btn-accent keep-label" disabled={disabled || busy || !valid} on:click={() => resume(row)}>{$t('drafts.resume')}</button>
        <button class="btn keep-label" disabled={disabled || busy} on:click={() => discard(row)}>{$t('drafts.remove')}</button>
      </div>
    {/each}
  </section>
{/if}

<style>
  section { margin-block: 18px; padding: 14px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
  h3 { margin: 0 0 4px; font-size: 17px; }
  div { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding-top: 10px; }
  span { flex: 1 1 170px; min-width: 0; overflow-wrap: anywhere; }
  small { display: block; color: var(--text-muted); margin-top: 4px; }
  button { flex: 0 1 auto; }
</style>
