<script>
  import { showNotice } from '../stores/dialog.js'
  import { createEventDispatcher } from 'svelte'
  import { character, normalizeCharacter, createBlankCharacter, importCharacterJson, recentCharacters, removeRecentCharacter } from '../stores/character.js'
  import { characterLabel, inspectCharacterCatalog } from '../lib/characterCatalog.js'
  import { t, format } from '../i18n/index.js'
  import { classTheme } from '../lib/classTheme.js'
  import CharacterAvatar from './ui/CharacterAvatar.svelte'
  import GlobalSettings from './ui/GlobalSettings.svelte'

  const dispatch = createEventDispatcher()

  const handleCreate = () => {
    createBlankCharacter()
  }

  const handleGuided = () => {
    dispatch('startWizard')
  }

  const openRecentCharacter = (item) => {
    if (!item) return
    character.set(normalizeCharacter(item))
  }

  const handleImport = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json'
    input.onchange = (e) => {
      const file = e.target.files[0]
      if (!file) return
      const reader = new FileReader()
      reader.onload = (ev) => {
        const ok = importCharacterJson(ev.target.result)
        if (!ok) showNotice($t('home.invalidJson'))
      }
      reader.readAsText(file)
    }
    input.click()
  }
</script>
<div class="home" class:with-recent={$recentCharacters.length > 0}>
  <div class="home-top no-print"><GlobalSettings /></div>
  <header class="home-hero">
    <h1 class="font-heading">{$t('app.title')}</h1>
    <p>{$t('home.subtitle')}</p>
  </header>

  <div class="home-actions">
    <button class="btn btn-accent cta" type="button" on:click={handleGuided}>
      <span class="cta-title">{$t('home.guidedCreation')}</span>
      <span class="cta-hint">{$t('home.guidedHint')}</span>
    </button>
    <div class="secondary-actions">
      <button class="btn" type="button" on:click={handleCreate}>{$t('home.create')}</button>
      <button class="btn" type="button" on:click={handleImport}>{$t('home.importJson')}</button>
    </div>
  </div>

  {#if $recentCharacters.length}
    <section class="recent-panel" aria-labelledby="recent-title">
      <h2 id="recent-title" class="recent-header">{$t('home.recent')}</h2>
      <ul class="recent-list">
        {#each $recentCharacters as recent}
          {@const theme = classTheme(recent.classes)}
          <li class="recent-item">
            <button class="recent-open" type="button" on:click={() => openRecentCharacter(recent)}>
              <span class="recent-portrait" style:background={theme.night}>
                <CharacterAvatar {theme} portrait={recent.portrait} />
              </span>
              <span class="recent-name">{recent.name || $t('common.unnamed')}</span>
              <span class="recent-meta">
                {recent.classes?.length ? recent.classes.map((cl) => `${characterLabel(recent, 'classes', cl.classId)} ${cl.level}`).join(' / ') : $t('home.noClass')}
                {recent.speciesId ? ` · ${characterLabel(recent, 'species', recent.speciesId)}` : ''}
              </span>
              {#if inspectCharacterCatalog(recent).missing.length}
                <strong class="recent-meta">{$t('missingContent.title')}</strong>
              {/if}
            </button>
            <button class="recent-remove" type="button" aria-label={format($t('home.removeRecent'), { name: recent.name || $t('common.unnamed') })} on:click={() => removeRecentCharacter(recent.meta?.id ?? recent.id)}>×</button>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</div>

<style>
  .home { display: flex; flex-direction: column; align-items: center; gap: 24px; min-height: 100dvh; width: 100%; max-width: 640px; margin: 0 auto; padding: calc(12px + env(safe-area-inset-top, 0px)) 16px calc(24px + env(safe-area-inset-bottom, 0px)); }
  .home-top { align-self: flex-end; }
  .home-hero { text-align: center; padding-top: 8px; }
  .home-hero h1 { margin: 0 0 8px; color: var(--accent); font-size: 26px; letter-spacing: .04em; }
  .home-hero p { margin: 0; color: var(--text-muted); font-style: italic; }
  .home-actions { display: grid; gap: 12px; width: 100%; }
  .cta { display: grid; gap: 2px; min-height: 72px; padding: 14px 20px; text-align: center; }
  .cta-title { font: 700 18px var(--font-body); }
  .cta-hint { font: 400 13px var(--font-body); opacity: .85; }
  .secondary-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .secondary-actions .btn { min-height: 48px; }
  .recent-panel { width: 100%; display: grid; gap: 10px; }
  .recent-header { margin: 0; color: var(--text-muted); font: 700 12px/1.2 var(--font-body); letter-spacing: .08em; text-transform: uppercase; }
  .recent-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .recent-item { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 8px; padding: 4px 8px 4px 4px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
  .recent-open { min-width: 0; overflow-wrap: anywhere; display: grid; grid-template-columns: 44px minmax(0, 1fr); gap: 3px 12px; min-height: 56px; padding: 8px 12px; border: 0; background: transparent; color: var(--text); text-align: left; cursor: pointer; }
  .recent-portrait { grid-row: 1 / span 3; align-self: center; width: 44px; height: 44px; border-radius: 50%; }
  .recent-open:hover .recent-name { color: var(--accent); }
  .recent-remove { display: grid; place-items: center; width: 44px; height: 44px; border: 0; border-radius: var(--radius); background: transparent; color: var(--text-muted); font-size: 22px; cursor: pointer; }
  .recent-remove:hover { color: var(--danger); }
  .recent-name { font: 700 16px/1.3 var(--font-body); }
  .recent-meta { color: var(--text-muted); font-size: 13px; }
  @media (min-width: 700px) { .home { justify-content: center; } .home-hero h1 { font-size: 32px; } }
  @media (min-width: 900px) {
    .home.with-recent {
      display: grid; max-width: 1100px; grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-template-rows: auto auto 1fr; align-content: center; column-gap: 48px;
      padding: clamp(32px, 10vh, 112px) 32px;
    }
    .with-recent .home-top { grid-column: span 2; justify-self: end; }
    .with-recent .home-hero { text-align: left; }
    .with-recent .home-actions { align-self: start; }
    .recent-panel { grid-column: 2; grid-row: 2 / 4; align-self: start; }
  }
</style>
