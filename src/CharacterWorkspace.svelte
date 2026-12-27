<script>
  import { createDice } from './stores/dice.js'
  import DiceRoller from './components/popups/DiceRoller.svelte'
  import { onDestroy } from 'svelte'
  import { character, updateCharacter, exportCharacterJson, retrySave, saveAsCopy, saveStatus } from './stores/character.js'
  import { createCombatSession } from './stores/combatSession.js'
  import { isCaster } from './lib/dndCalc.js'
  import { inspectCharacterCatalog } from './lib/characterCatalog.js'
  import MissingContent from './components/ui/MissingContent.svelte'
  import Header from './components/Header.svelte'
  import HealthControls from './components/HealthControls.svelte'
  import AppNav from './components/AppNav.svelte'
  import { t, format } from './i18n/index.js'
  import AbilitiesTab from './components/tabs/AbilitiesTab.svelte'
  import CombatTab from './components/tabs/CombatTab.svelte'
  import SpellsTab from './components/tabs/SpellsTab.svelte'
  import InventoryTab from './components/tabs/InventoryTab.svelte'
  import FeaturesTab from './components/tabs/FeaturesTab.svelte'
  import BiographyTab from './components/tabs/BiographyTab.svelte'
  import NotesTab from './components/tabs/NotesTab.svelte'
  import { journals, loadJournals, notesProblem } from './stores/notes.js'
  import ReferenceTab from './components/tabs/ReferenceTab.svelte'

  const { request, history } = createDice()

  export let unsaved
  export let handleHome

  // Sezione attiva: una scheda del personaggio (abilities, combat, spells, features, inventory, biography),
  // oppure il diario (notes) o il manuale (encyclopedia).
  const session = createCombatSession(character, updateCharacter)
  onDestroy(session.destroy)
  $: active = $session.tab
  $: if (active === 'notes') loadJournals()
  $: compact = active === 'combat' && !!$character?.combat && $session.compact
  let navHeight = 57
  let warningHeight = 0
  let health
  let inScene = false

  function selectTab(id) {
    session.selectTab(id)
    window.scrollTo({ top: 0 })
  }

  $: c = $character
  $: catalogStatus = c && inspectCharacterCatalog(c)
  $: showSpells = c && (isCaster(c) || c.spellcasting.spells.length > 0)
  // Se la scheda Magia sparisce (es. il personaggio non lancia più incantesimi) si torna alle caratteristiche.
  $: if (!showSpells && active === 'spells') session.selectTab('abilities')

  $: primary = [
    { id: 'abilities', label: $t('abilities.title'), short: $t('nav.short.abilities') },
    { id: 'combat', label: $t('nav.combat'), short: $t('nav.short.combat') },
    ...(showSpells ? [{ id: 'spells', label: $t('spells.spellList'), short: $t('nav.short.spells') }] : []),
    { id: 'features', label: $t('features.title'), short: $t('nav.short.features') },
    { id: 'inventory', label: $t('nav.inventory'), short: $t('nav.short.inventory') },
  ]
  $: secondary = [
    { id: 'biography', label: $t('nav.biography') },
    { id: 'notes', label: $t('appSection.notes') },
    { id: 'encyclopedia', label: $t('appSection.encyclopedia') },
  ]
</script>

{#if unsaved}
  <aside class="save-warning no-print" bind:offsetHeight={warningHeight} role="alert">
    <span>{$t('archive.' + $saveStatus)}</span>
    {#if $saveStatus === 'conflict'}
      <button class="btn" on:click={() => saveAsCopy(format($t('archive.copyName'), { name: c.name || $t('common.unnamed') }))}>{$t('archive.asCopy')}</button>
    {:else}
      <button class="btn" on:click={retrySave}>{$t('common.retry')}</button>
    {/if}
    <button class="btn" on:click={() => exportCharacterJson(c)}>{$t('header.exportJson')}</button>
    <button class="btn btn-danger" on:click={handleHome}>{$t('archive.discard')}</button>
  </aside>
{/if}
<div class="app-shell" class:compact style:--nav-height={navHeight + 'px'}
  style:--warning-height={(unsaved ? warningHeight : 0) + 'px'} inert={inScene}>
  <AppNav bind:navHeight {primary} {secondary} {active} onSelect={selectTab} onHome={handleHome} />
  <div class="shell-main">
    {#if active === 'encyclopedia'}
      <h1 class="section-heading font-heading">{$t('appSection.encyclopedia')}</h1>
      <ReferenceTab />
    {:else if active === 'notes'}
      {#if $journals}
        <NotesTab />
      {:else if $notesProblem}
        <p role="alert">{$t('notes.loadError')} <button class="btn" on:click={loadJournals}>{$t('common.retry')}</button></p>
      {:else}
        <p role="status">{$t('notes.loading')}</p>
      {/if}
    {:else}
      {#if catalogStatus.missing.length}
        <div class="no-print"><MissingContent status={catalogStatus} automaticArmor={c.acMode === 'automatic'} /></div>
      {/if}
      <Header {compact} blockLevelUp={catalogStatus.blockLevelUp} {inScene} onOpenHp={() => health.openHp()} />
      <div class="screen-only tab-content">
        {#if active === 'abilities'}<AbilitiesTab />
        {:else if active === 'combat'}<CombatTab {session} onOpenHp={() => health.openHp()} onCheck={() => health.openCheck()} />
        {:else if active === 'spells'}<SpellsTab onCheck={() => health.openCheck()} />
        {:else if active === 'inventory'}<InventoryTab />
        {:else if active === 'features'}<FeaturesTab />
        {:else if active === 'biography'}<BiographyTab />
        {/if}
      </div>
      {#if !unsaved}
        <p class="app-footer no-print"><strong>{$t('archive.' + $saveStatus)}</strong> · {$t('header.footerReminder')}</p>
      {/if}
    {/if}
  </div>
</div>
{#key c.meta.id}
  <HealthControls {compact} {navHeight} bind:this={health} bind:inScene onHome={handleHome} />
{/key}
{#if $request}
  {#key $request}
    <DiceRoller character={c} request={$request} {history} close={() => request.set(null)} />
  {/key}
{/if}

<style>
  .app-shell {
    --rail-width: 220px;
    --font-title: 'Iowan Old Style', 'Palatino Linotype', Georgia, 'Noto Serif', serif;
    --ink: color-mix(in srgb, var(--accent) 65%, var(--text));
    min-height: 100dvh;
    background: color-mix(in srgb, var(--accent) 3%, var(--bg));
  }
  .save-warning {
    position: sticky; top: 0; z-index: 80; display: flex; flex-wrap: wrap; align-items: center;
    justify-content: center; gap: 8px; padding: 12px; background: var(--surface);
    color: var(--danger); border-bottom: 2px solid currentColor; font-size: 14px;
  }
  .save-warning span { flex: 1 1 300px; max-width: 550px; }
  .shell-main {
    width: 100%; min-width: 0; max-width: 1280px; margin: 0 auto; padding: 10px 12px calc(76px + env(safe-area-inset-bottom, 0px));
  }
  .compact .tab-content { padding-top: 0; }
  .compact .shell-main { padding-top: 0; }
  @media (max-width: 559px), (max-width: 699px) and (min-height: 481px) {
    .compact .shell-main { padding-bottom: calc(var(--nav-height) + 82px); }
  }
  .section-heading { margin: 6px 0 10px; font-size: 22px; }
  .tab-content { padding-top: 16px; }
  .tab-content :global(.section-title) {
    display: flex;
    align-items: center;
    gap: 8px;
    font: 700 19px/1.3 var(--font-title);
    letter-spacing: 0;
    text-transform: none;
    color: var(--text);
  }
  .tab-content :global(.section-title > svg) { flex: none; color: var(--ink); }
  .tab-content :global(.card) { min-width: 0; border-color: color-mix(in srgb, var(--accent) 12%, var(--border)); }
  .tab-content :global(.panel-head .section-title) { margin: 0; }
  .app-footer { margin-top: 24px; font-size: 11px; font-style: italic; text-align: center; color: var(--text-muted); }
  @media (min-width: 700px) {
    .shell-main { padding: 16px 20px calc(76px + env(safe-area-inset-bottom, 0px)); }
  }
  @media (min-width: 900px) {
    .app-shell { display: grid; grid-template-columns: var(--rail-width) minmax(0, 1fr); }
    .shell-main { padding: 20px 28px 40px; }
  }
  @media print {
    .app-shell { display: block; min-height: 0; background: none; }
    .shell-main { max-width: none; padding: 0; }
  }
</style>
