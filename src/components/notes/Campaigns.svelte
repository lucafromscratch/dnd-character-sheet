<script>
  import Modal from '../ui/Modal.svelte'
  import { t, format } from '../../i18n/index.js'
  import { askConfirm, showNotice } from '../../stores/dialog.js'
  import { journals, saveJournals } from '../../stores/notes.js'
  import { importCampaign, normalizeCampaign, fold } from '../../lib/journal.js'
  import Icon from './JournalIcon.svelte'

  export let close
  let picker
  let saving = false
  async function importFile() {
    const file = picker.files[0]
    picker.value = ''
    if (!file) return
    let campaign
    try {
      campaign = importCampaign(JSON.parse(await file.text()), $journals.campaigns,
        $t('notes.defaultCampaign'), $t('notes.importedTitle'))
    } catch { /* report invalid or unreadable files below */ }
    if (!campaign) return showNotice($t('archive.invalidJournal'))
    const preview = { name: campaign.name, entries: campaign.entries.length,
      npcs: campaign.npcs.length, places: campaign.places.length }
    if (!await askConfirm(format($t('archive.confirmJournal'), preview),
      { danger: false, confirmLabel: $t('archive.importJournal') })) return
    const next = { activeId: campaign.id, campaigns: [...$journals.campaigns, campaign] }
    saving = true
    const saved = await saveJournals(next, { importing: true })
    saving = false
    if (!saved) return showNotice($t('archive.journalFailed'))
    close()
  }

  let editing = ''
  let original
  let name = ''
  $: display = c => c.name || $t('notes.defaultCampaign')
  $: duplicate = $journals.campaigns.some(c => c.id !== editing && fold(display(c)) === fold(name))

  function choose(activeId, campaigns = $journals.campaigns) {
    saveJournals({ campaigns, activeId })
    close()
  }

  function submit() {
    if (!name.trim() || duplicate) return
    if (editing) {
      if (!$journals.campaigns.includes(original)) {
        editing = ''
        name = ''
        return showNotice($t('notes.staleCampaign'))
      }
      choose($journals.activeId, $journals.campaigns.map(c => c.id === editing ? { ...c, name: name.trim() } : c))
    } else {
      const campaign = normalizeCampaign({ name: name.trim() })
      choose(campaign.id, [...$journals.campaigns, campaign])
    }
  }

  async function remove(campaign) {
    if ($journals.campaigns.length < 2 || !await askConfirm(format($t('notes.removeCampaign'), { name: display(campaign) }))) return
    if (!$journals.campaigns.includes(campaign) || $journals.campaigns.length < 2) return showNotice($t('notes.staleCampaign'))
    const keep = $journals.campaigns.filter(c => c.id !== campaign.id)
    choose(campaign.id === $journals.activeId ? keep[0].id : $journals.activeId, keep)
  }
</script>

<Modal title={$t('notes.campaigns')} on:close={() => !saving && close()}>
  <div inert={saving} aria-busy={saving}>
  <p>{$t('notes.campaignHint')}</p>
  {#each $journals.campaigns as c (c.id)}
    <div class="line">
      <button class="pick" class:selected={c.id === $journals.activeId} aria-pressed={c.id === $journals.activeId} on:click={() => choose(c.id)}>
        {display(c)}{#if c.id === $journals.activeId}<Icon name="check" />{/if}
      </button>
      <button class="icon" title={$t('notes.rename')} aria-label={$t('notes.rename') + ' ' + display(c)}
        on:click={() => { original = c; editing = c.id; name = display(c) }}><Icon name="edit" /></button>
      {#if $journals.campaigns.length > 1}
        <button class="icon danger" title={$t('common.delete')} aria-label={$t('common.delete') + ' ' + display(c)}
          on:click={() => remove(c)}><Icon name="trash" /></button>
      {/if}
    </div>
  {/each}
  <input hidden type="file" accept=".json,application/json" bind:this={picker} on:change={importFile} />
  <button class="btn" on:click={() => picker.click()}>{$t('archive.importJournal')}</button>
  <form on:submit|preventDefault={submit}>
    <label for="campaign-name">{editing ? $t('notes.rename') : $t('notes.newCampaign')}</label>
    <div class="line">
      <input id="campaign-name" placeholder={$t('notes.campaignName')} bind:value={name} maxlength="100" />
      {#if editing}
        <button type="button" class="icon" aria-label={$t('common.cancel')} on:click={() => { editing = ''; name = '' }}><Icon name="close" /></button>
      {/if}
      <button class="btn btn-accent" disabled={duplicate || !name.trim()}>{editing ? $t('notes.save') : $t('notes.create')}</button>
    </div>
    {#if duplicate}<p role="alert">{$t('notes.unique')}</p>{/if}
  </form>
  </div>
</Modal>

<style>
  p { color: var(--text-muted); font-size: 14px; line-height: 1.5; }
  .line { display: flex; align-items: center; gap: 5px; margin: 6px 0; }
  .pick, input { flex: 1; min-width: 0; }
  .pick { display: flex; align-items: center; gap: 6px; justify-content: space-between; padding: 10px; }
  form { margin-top: 20px; font-size: 14px; }
  .icon { width: 40px; height: 40px; color: var(--text-muted); background: transparent; border: 0; cursor: pointer; }
  .icon:hover { color: var(--ink); }
  .danger:hover { color: var(--danger); }
  button:disabled { opacity: .5; }
</style>
