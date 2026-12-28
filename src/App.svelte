<script>
  import { setContext } from 'svelte'
  import { character, closeCharacter, saveStatus } from './stores/character.js'
  import { askConfirm, showNotice } from './stores/dialog.js'
  import { t } from './i18n/index.js'
  import Home from './components/Home.svelte'
  import { manual } from './components/ui/manual.js'
  import DialogHost from './components/ui/DialogHost.svelte'

  export let packageManager
  setContext('packageManager', packageManager)
  // Fetch code and text concurrently, then mount with a complete catalog.
  async function withCatalog(component) {
    const [module] = await Promise.all([component, packageManager.loadDetails()])
    return module
  }

  // Il modulo della scheda include anche la stampa sincrona da tastiera.
  let workspace
  let wizard
  let restored
  let master
  let guest
  let invite
  function readInvite() {
    if (/^#tavolo(?:=|$)/.test(window.location.hash) && !master && !wizard) {
      invite = window.location.hash === '#tavolo' ? '' : window.location.href
      guest = withCatalog(import('./components/master/PlayerTable.svelte'))
      window.scrollTo({ top: 0 })
    } else guest = null
  }
  function leaveTable() {
    guest = null
    window.history.replaceState(null, '', location.pathname + location.search)
    window.scrollTo({ top: 0 })
  }
  readInvite()
  function openMaster() {
    window.scrollTo({ top: 0 })
    master = withCatalog(import('./components/master/Master.svelte'))
  }
  function closeMaster() {
    master = null
    window.scrollTo({ top: 0 })
  }
  const loadWorkspace = () => withCatalog(import('./CharacterWorkspace.svelte'))
  $: if ($character && !workspace) workspace = loadWorkspace()

  function handleStartWizard(event) {
    if (event.type === 'startWizard') restored = event.detail
    window.scrollTo({ top: 0 })
    wizard = withCatalog(import('./components/wizard/CreationWizard.svelte'))
  }

  function closeWizard() {
    wizard = null
    restored = null
    window.scrollTo({ top: 0 })
  }

  $: unsaved = ['conflict', 'quota', 'failed'].includes($saveStatus)
  async function handleHome() {
    if (!await closeCharacter()) {
      if (!unsaved) return showNotice($t('archive.error'))
      if (!await askConfirm($t('archive.confirmDiscard'), { confirmLabel: $t('archive.discard') })) return
      if (!await closeCharacter(true)) return
    }
    window.scrollTo({ top: 0 })
  }
</script>

<svelte:window on:hashchange={readInvite} />
<main>
  {#if packageManager.problem}
    <p class="package-notice no-print" role="status">{$t(`dataPackages.${packageManager.problem}`)}</p>
  {/if}
  {#if guest}
    {#await guest}
      <p class="host-message" role="status">{$t('live.connecting')}</p>
    {:then module}
      {#key invite}<svelte:component this={module.default} {invite} close={leaveTable} />{/key}
    {:catch}
      <p role="alert" class="host-message">{$t('live.offline')}
        <button class="btn" on:click={leaveTable}>{$t('common.close')}</button>
      </p>
    {/await}
  {:else if master}
    {#await master}
      <p role="status" class="host-message">{$t('master.loading')}</p>
    {:then module}
      <svelte:component this={module.default} close={closeMaster} />
    {:catch}
      <p role="alert" class="host-message">
        {$t('master.loadError')}
        <button class="btn" on:click={openMaster}>{$t('common.retry')}</button>
        <button class="btn" on:click={closeMaster}>{$t('appSection.home')}</button>
      </p>
    {/await}
  {:else if wizard}
    <div class="wizard-host">
      {#await wizard}
        <p role="status" class="host-message">{$t('home.wizardLoading')}</p>
      {:then module}
        <svelte:boundary>
          <svelte:component this={module.default} {restored} on:cancel={closeWizard} on:finish={closeWizard} />
          {#snippet failed()}
            <p role="alert" class="host-message">
              {$t(restored ? 'drafts.invalid' : 'home.wizardLoadError')}
              <button class="btn" type="button" on:click={closeWizard}>{$t('appSection.home')}</button>
            </p>
          {/snippet}
        </svelte:boundary>
      {:catch}
        <p role="alert" class="host-message">
          {$t('home.wizardLoadError')}
          <button class="btn" type="button" on:click={handleStartWizard}>{$t('common.retry')}</button>
          <button class="btn" type="button" on:click={closeWizard}>{$t('appSection.home')}</button>
        </p>
      {/await}
    </div>
  {:else if !$character}
    <Home on:startWizard={handleStartWizard} on:master={openMaster} />
  {:else}
    {#await workspace}
      <p role="status" class="host-message">{$t('home.sheetLoading')}</p>
    {:then module}
      <svelte:boundary>
        <svelte:component this={module.default} {unsaved} {handleHome} />
        {#snippet failed()}
          <p role="alert" class="host-message">
            {$t('home.sheetRenderError')}
            <button class="btn" type="button" on:click={handleHome}>{$t('appSection.home')}</button>
          </p>
        {/snippet}
      </svelte:boundary>
    {:catch}
      <p role="alert" class="host-message">
        {$t('home.sheetLoadError')}
        <button class="btn" type="button" on:click={() => workspace = loadWorkspace()}>{$t('common.retry')}</button>
        <button class="btn" type="button" on:click={handleHome}>{$t('appSection.home')}</button>
      </p>
    {/await}
  {/if}
</main>

{#if $manual}
  {#await withCatalog(import('./components/ui/ManualPanel.svelte')) then module}
    <svelte:component this={module.default} />
  {:catch}
    <p role="alert" class="host-message">
      {$t('common.loadError')}
      <button class="btn" on:click={() => manual.set(null)}>{$t('common.close')}</button>
    </p>
  {/await}
{/if}
<DialogHost />

<style>
  .package-notice {
    margin: 0; padding: 10px 16px; background: var(--surface-2); color: var(--text);
    border-bottom: 1px solid var(--border); text-align: center; font-size: 14px;
  }
  .wizard-host { min-height: 100dvh; }
  .host-message { padding: 24px; text-align: center; }
</style>
