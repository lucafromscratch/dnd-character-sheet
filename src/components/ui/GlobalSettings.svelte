<script>
  import { diceMotion } from '../../stores/dice.js'
  import Toggle from './Toggle.svelte'
  import Choice from './Choice.svelte'
  import { locale, availableLocales, setLocale, t } from '../../i18n/index.js'
  import { offlineStatus, enableOffline } from '../../stores/offline.js'
  import { theme, THEMES } from '../../stores/theme.js'
  import { distanceUnit } from '../../stores/distance.js'
  import Modal from './Modal.svelte'
  import RuleIcon from './RuleIcon.svelte'
  import DataPackages from './DataPackages.svelte'

  // `labelled`: pulsante a tutta larghezza con etichetta (nel menu "Altro"); altrimenti solo icona su telefono.
  export let labelled = false
  let open = false
  let languageError = false
  async function changeLanguage(language) {
    languageError = false
    try { await setLocale(language) } catch { languageError = true }
  }

  $: languageOptions = availableLocales.map(value => ({ value, label: $t(`language.${value}`) }))
  $: themeOptions = THEMES.map(value => ({ value, label: $t(`theme.${value}`) }))
  $: distanceOptions = [
    { value: 'm', label: $t('distance.meters') },
    { value: 'ft', label: $t('distance.feet') },
  ]

</script>

<div class="settings-control no-print">
  <button class="settings-trigger" class:labelled type="button" aria-label={$t('appSettings.title')} title={$t('appSettings.title')} aria-haspopup="dialog" aria-expanded={open} on:click={() => open = true}>
    <RuleIcon type="settings" size={20} />
    <span>{$t('appSettings.title')}</span>
  </button>
</div>

{#if open}
  <Modal wide title={$t('appSettings.title')} on:close={() => open = false}>
    <div class="settings-groups">
      {#each [
        { key: 'language', value: $locale, options: languageOptions, change: changeLanguage },
        { key: 'theme', value: $theme, options: themeOptions, change: theme.set },
        { key: 'distance', value: $distanceUnit, options: distanceOptions, change: distanceUnit.set },
      ] as group (group.key)}
        <section class="settings-group" aria-label={$t(`appSettings.${group.key}`)}>
          <h3>{$t(`appSettings.${group.key}`)}</h3>
          <Choice compact label={$t(`appSettings.${group.key}`)} value={group.value} options={group.options}
            on:change={event => group.change(event.detail)} />
          {#if group.key === 'language' && languageError}<p role="alert">{$t('language.loadError')}</p>{/if}
        </section>
      {/each}
      <div><Toggle bind:checked={$diceMotion}>{$t('dice.motion')}</Toggle></div>
      {#if $offlineStatus}
        <section class="settings-group">
          <h3>{$t('offline.title')}</h3>
          <div role="status">{$t('offline.' + $offlineStatus)}</div>
          {#if $offlineStatus === 'failed'}
            <button type="button" class="btn" on:click={enableOffline}>{$t('common.retry')}</button>
          {/if}
        </section>
      {/if}
      {#await import('./CustomLibrary.svelte') then module}
        <svelte:component this={module.default} />
      {:catch}
        <p role="alert">{$t('common.loadError')}</p>
      {/await}
      <DataPackages />
      <a class="attribution" href="./ATTRIBUTION.txt" target="_blank" rel="noopener noreferrer">{$t('appSettings.attribution')}</a>
    </div>
  </Modal>
{/if}

<style>
  .settings-control {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 44px;
    height: 100%;
  }
  .settings-trigger {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 40px;
    height: 40px;
    padding: 7px 12px;
    border: 1px solid color-mix(in srgb, var(--border-strong) 70%, transparent);
    border-radius: var(--radius);
    background: color-mix(in srgb, var(--surface-2) 72%, var(--surface));
    color: var(--text);
    font: 600 13px var(--font-body);
    cursor: pointer;
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 6%);
    transition: border-color .15s ease, background .15s ease, transform .15s ease;
    margin: 0 auto;
    align-self: center;
  }
  .settings-trigger:hover {
    border-color: var(--border-strong);
    background: var(--surface-2);
    transform: translateY(-1px);
  }
  .settings-trigger span { white-space: nowrap; }
  .attribution { color: var(--text-muted); font-size: 13px; }
  .settings-groups { display: grid; gap: 18px; }
  .settings-group h3 { margin: 0 0 8px; color: var(--text-muted); font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; }
  @media (max-width: 600px) {
    .settings-trigger {
      min-width: 44px;
      min-height: 44px;
      padding-inline: 10px;
    }
    .settings-trigger:not(.labelled) span {
      display: none;
    }
  }
  .settings-trigger.labelled { width: 100%; justify-content: flex-start; gap: 14px; min-height: 54px; padding-inline: 14px; border-radius: var(--radius); font-size: 15px; }
</style>
