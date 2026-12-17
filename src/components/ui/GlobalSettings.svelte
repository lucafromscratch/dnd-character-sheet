<script>
  import { locale, availableLocales, t } from '../../i18n/index.js'
  import { theme, THEMES } from '../../stores/theme.js'
  import { distanceUnit } from '../../stores/distance.js'
  import Modal from './Modal.svelte'
  import DataPackages from './DataPackages.svelte'

  // `labelled`: pulsante a tutta larghezza con etichetta (nel menu "Altro"); altrimenti solo icona su telefono.
  export let labelled = false
  let open = false
  $: languageOptions = availableLocales.map(value => ({ value, label: $t(`language.${value}`) }))
  $: themeOptions = THEMES.map(value => ({ value, label: $t(`theme.${value}`) }))
  $: distanceOptions = [
    { value: 'm', label: $t('distance.meters') },
    { value: 'ft', label: $t('distance.feet') },
  ]

  const select = (store, value) => store.set(value)
</script>

<div class="settings-control no-print">
  <button class="settings-trigger" class:labelled type="button" aria-label={$t('appSettings.title')} title={$t('appSettings.title')} aria-haspopup="dialog" aria-expanded={open} on:click={() => open = true}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
      <path d="M10.5 2.75a.75.75 0 0 1 .75-.75h1.5a.75.75 0 0 1 .75.75v1.08a6.95 6.95 0 0 1 1.48.57l.77-.77a.75.75 0 0 1 1.06 0l1.06 1.06a.75.75 0 0 1 0 1.06l-.77.77c.25.46.45.96.57 1.48h1.08a.75.75 0 0 1 .75.75v1.5a.75.75 0 0 1-.75.75h-1.08a6.95 6.95 0 0 1-.57 1.48l.77.77a.75.75 0 0 1 0 1.06l-1.06 1.06a.75.75 0 0 1-1.06 0l-.77-.77c-.46.25-.96.45-1.48.57v1.08a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1-.75-.75v-1.08a6.95 6.95 0 0 1-1.48-.57l-.77.77a.75.75 0 0 1-1.06 0L6.38 18.8a.75.75 0 0 1 0-1.06l.77-.77c-.25-.46-.45-.96-.57-1.48H5.5a.75.75 0 0 1-.75-.75v-1.5a.75.75 0 0 1 .75-.75h1.08c.12-.52.32-1.02.57-1.48l-.77-.77a.75.75 0 0 1 0-1.06l1.06-1.06a.75.75 0 0 1 1.06 0l.77.77c.46-.25.96-.45 1.48-.57V2.75Z"/>
      <circle cx="12" cy="12" r="3.5"/>
    </svg>
    <span>{$t('appSettings.title')}</span>
  </button>
</div>

{#if open}
  <Modal wide title={$t('appSettings.title')} on:close={() => open = false}>
    <div class="settings-groups">
      {#each [
        { key: 'language', value: $locale, options: languageOptions, store: locale },
        { key: 'theme', value: $theme, options: themeOptions, store: theme },
        { key: 'distance', value: $distanceUnit, options: distanceOptions, store: distanceUnit },
      ] as group (group.key)}
        <section class="settings-group" aria-label={$t(`appSettings.${group.key}`)}>
          <h3>{$t(`appSettings.${group.key}`)}</h3>
          <div class="settings-options">
            {#each group.options as option (option.value)}
              <button type="button" class:selected={group.value === option.value} aria-pressed={group.value === option.value} on:click={() => select(group.store, option.value)}>
                {option.label}
              </button>
            {/each}
          </div>
        </section>
      {/each}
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
  .settings-options { display: flex; flex-wrap: wrap; gap: 8px; }
  .settings-options button { flex: 1 1 110px; min-height: 46px; padding: 9px 12px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface-2); color: var(--text); font: 600 14px var(--font-body); cursor: pointer; }
  .settings-options button.selected { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 11%, var(--surface)); color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
  .settings-options button:focus-visible { outline: 3px solid color-mix(in srgb, var(--accent) 40%, transparent); outline-offset: 2px; }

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
