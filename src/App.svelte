<script>
  import { setContext } from 'svelte'
  import { character, closeCharacter, saveStatus } from './stores/character.js'
  import { askConfirm, showNotice } from './stores/dialog.js'
  import { t } from './i18n/index.js'
  import Home from './components/Home.svelte'
  import ManualPanel from './components/ui/ManualPanel.svelte'
  import DialogHost from './components/ui/DialogHost.svelte'

  export let packageManager
  setContext('packageManager', packageManager)

  // Il modulo della scheda include anche la stampa sincrona da tastiera.
  let workspace
  let wizard
  const loadWorkspace = () => import('./CharacterWorkspace.svelte')
  $: if ($character && !workspace) workspace = loadWorkspace()

  function handleStartWizard() {
    window.scrollTo({ top: 0 })
    wizard = import('./components/wizard/CreationWizard.svelte')
  }

  function closeWizard() {
    wizard = null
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

<main>
  {#if packageManager.problem}
    <p class="package-notice no-print" role="status">{$t(`dataPackages.${packageManager.problem}`)}</p>
  {/if}
  {#if wizard}
    <div class="wizard-host">
      {#await wizard}
        <p role="status" class="host-message">{$t('home.wizardLoading')}</p>
      {:then module}
        <svelte:component this={module.default} on:cancel={closeWizard} on:finish={closeWizard} />
      {:catch}
        <p role="alert" class="host-message">
          {$t('home.wizardLoadError')}
          <button class="btn" type="button" on:click={handleStartWizard}>{$t('common.retry')}</button>
          <button class="btn" type="button" on:click={closeWizard}>{$t('appSection.home')}</button>
        </p>
      {/await}
    </div>
  {:else if !$character}
    <Home on:startWizard={handleStartWizard} />
  {:else}
    {#await workspace}
      <p role="status" class="host-message">{$t('home.sheetLoading')}</p>
    {:then module}
      <svelte:component this={module.default} {unsaved} {handleHome} />
    {:catch}
      <p role="alert" class="host-message">
        {$t('home.sheetLoadError')}
        <button class="btn" type="button" on:click={() => workspace = loadWorkspace()}>{$t('common.retry')}</button>
        <button class="btn" type="button" on:click={handleHome}>{$t('appSection.home')}</button>
      </p>
    {/await}
  {/if}
</main>

<ManualPanel />
<DialogHost />

<style>
  .package-notice {
    margin: 0; padding: 10px 16px; background: var(--surface-2); color: var(--text);
    border-bottom: 1px solid var(--border); text-align: center; font-size: 14px;
  }
  .wizard-host { min-height: 100dvh; }
  .host-message { padding: 24px; text-align: center; }
</style>
