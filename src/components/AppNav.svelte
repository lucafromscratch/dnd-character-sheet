<script>
  import { t } from '../i18n/index.js'
  import GlobalSettings from './ui/GlobalSettings.svelte'
  import Modal from './ui/Modal.svelte'

  // `primary`: sempre visibili (barra in basso su telefono). `secondary`: nel menu "Altro" su telefono,
  // direttamente nella barra laterale da tablet in su.
  export let primary = []
  export let secondary = []
  export let active = ''
  export let onSelect = () => {}
  export let onHome = () => {}

  let moreOpen = false
  const choose = (id) => { moreOpen = false; onSelect(id) }

  const ICONS = {
    abilities: 'M12 3 4 7v5c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V7l-8-4Z',
    combat: 'M14.5 4.5 20 4l-.5 5.5L9 20l-5-5L14.5 4.5Zm-3 3 5 5M4 20l3-3',
    spells: 'm12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Zm7 11 .8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14Z',
    features: 'm12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z',
    inventory: 'M8 7V5a4 4 0 0 1 8 0v2M6 7h12l1 13H5L6 7Zm3 5h6',
    biography: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Zm3 12h11M9 8h6',
    notes: 'M6 3h9l4 4v14H6V3Zm9 0v4h4M9 12h7M9 16h7',
    encyclopedia: 'M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1V5Zm8 1v14',
    home: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 9c0-4 3.6-6 8-6s8 2 8 6',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
  }
</script>

<nav class="app-nav no-print" aria-label={$t('appSection.navigation')}>
  <div class="nav-brand font-heading">{$t('app.short')}</div>
  {#each primary as item}
    <button type="button" class="nav-item" class:active={active === item.id} aria-current={active === item.id ? 'page' : undefined} on:click={() => onSelect(item.id)}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><path d={ICONS[item.id]} /></svg>
      <span>{item.label}</span>
    </button>
  {/each}
  <button type="button" class="nav-item nav-more" class:active={secondary.some((i) => i.id === active)} aria-haspopup="dialog" on:click={() => moreOpen = true}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><path d={ICONS.more} stroke-width="3.2" /></svg>
    <span>{$t('appSection.more')}</span>
  </button>
  <div class="nav-divider" aria-hidden="true"></div>
  {#each secondary as item}
    <button type="button" class="nav-item nav-secondary" class:active={active === item.id} aria-current={active === item.id ? 'page' : undefined} on:click={() => onSelect(item.id)}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><path d={ICONS[item.id]} /></svg>
      <span>{item.label}</span>
    </button>
  {/each}
  <button type="button" class="nav-item nav-secondary nav-home" on:click={onHome}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><path d={ICONS.home} /></svg>
    <span>{$t('appSection.home')}</span>
  </button>
  <div class="nav-settings nav-secondary"><GlobalSettings /></div>
</nav>

{#if moreOpen}
  <Modal title={$t('appSection.more')} on:close={() => moreOpen = false}>
    <div class="more-list">
      {#each secondary as item}
        <button type="button" class="more-item" class:active={active === item.id} on:click={() => choose(item.id)}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><path d={ICONS[item.id]} /></svg>
          <span>{item.label}</span>
        </button>
      {/each}
      <button type="button" class="more-item" on:click={() => { moreOpen = false; onHome() }}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><path d={ICONS.home} /></svg>
        <span>{$t('appSection.home')}</span>
      </button>
      <div class="more-settings"><GlobalSettings labelled /></div>
    </div>
  </Modal>
{/if}

<style>
  svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; flex: none; }
  /* Telefono: barra in basso, con spazio per la safe area (notch/gesture bar) */
  .app-nav {
    position: fixed; inset: auto 0 0 0; z-index: 30; display: flex; align-items: stretch; justify-content: space-around;
    padding: 0 4px env(safe-area-inset-bottom, 0px); background: var(--surface); border-top: 1px solid var(--border);
    box-shadow: 0 -2px 10px rgb(0 0 0 / 6%);
  }
  .app-nav .nav-brand, .app-nav .nav-divider, .app-nav .nav-secondary, .app-nav .nav-settings { display: none; }
  .nav-item {
    flex: 1 1 0; min-width: 0; min-height: 56px; display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 3px; padding: 6px 2px; border: 0; background: none; color: var(--text-muted); font: 600 10.5px/1.1 var(--font-body); cursor: pointer;
  }
  .nav-item span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nav-item.active { color: var(--accent); }
  .nav-item:focus-visible { outline: 2px solid var(--accent); outline-offset: -3px; border-radius: var(--radius); }

  .more-list { display: grid; gap: 6px; }
  .more-item {
    display: flex; align-items: center; gap: 14px; min-height: 54px; padding: 0 14px; border: 1px solid var(--border); border-radius: var(--radius);
    background: var(--surface-2); color: var(--text); font: 600 15px var(--font-body); text-align: left; cursor: pointer;
  }
  .more-item.active { border-color: var(--accent); color: var(--accent); }
  .more-settings { display: contents; }

  /* Tablet e desktop: barra laterale */
  @media (min-width: 900px) {
    .app-nav {
      position: sticky; inset: 0 auto auto 0; top: 0; align-self: start; height: 100dvh; width: var(--rail-width);
      flex-direction: column; justify-content: flex-start; gap: 4px; padding: 16px 10px; border-top: 0; border-right: 1px solid var(--border); box-shadow: none; overflow-y: auto;
    }
    .app-nav .nav-brand { display: block; padding: 4px 10px 14px; font-size: 17px; font-weight: 700; color: var(--accent); }
    .app-nav .nav-more { display: none; }
    .app-nav .nav-divider { display: block; height: 1px; margin: 8px 6px; background: var(--border); }
    .app-nav .nav-secondary { display: flex; }
    .app-nav .nav-settings { display: block; margin-top: auto; padding-top: 10px; }
    .nav-item { flex: none; flex-direction: row; justify-content: flex-start; gap: 12px; min-height: 44px; padding: 0 12px; border-radius: var(--radius); font-size: 14px; }
    .nav-item:hover { background: var(--surface-2); }
    .nav-item.active { background: color-mix(in srgb, var(--accent) 14%, transparent); }
    .nav-home { margin-top: 4px; }
  }
</style>
