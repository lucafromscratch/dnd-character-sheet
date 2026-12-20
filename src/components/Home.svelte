<script>
  import { showNotice } from '../stores/dialog.js'
  import { libraryError } from '../stores/customLibrary.js'
  import { createEventDispatcher } from 'svelte'
  import { character, normalizeCharacter, createBlankCharacter, importCharacterJson, recentCharacters, removeRecentCharacter } from '../stores/character.js'
  import { characterLabel, inspectCharacterCatalog } from '../lib/characterCatalog.js'
  import { t, format } from '../i18n/index.js'
  import { classTheme } from '../lib/classTheme.js'
  import CharacterAvatar from './ui/CharacterAvatar.svelte'
  import GlobalSettings from './ui/GlobalSettings.svelte'
  import RuleIcon from './ui/RuleIcon.svelte'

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
    input.onchange = async (e) => {
      const file = e.target.files[0]
      if (!file) return
      try {
        const result = await importCharacterJson(await file.text())
        if (!result) showNotice($t('home.invalidJson'))
        else if (result.conflicts) showNotice(format($t('home.homebrewConflict'), { count: result.conflicts }))
      } catch (error) {
        showNotice(error instanceof SyntaxError ? $t('home.invalidJson') : libraryError(error, $t))
      }
    }
    input.click()
  }

  const actions = [
    { title: 'home.guidedCreation', hint: 'home.guidedHint', icon: 'wand', run: handleGuided },
    { title: 'home.create', hint: 'home.createHint', icon: 'feather', run: handleCreate },
    { title: 'home.importJson', hint: 'home.importHint', icon: 'upload', run: handleImport },
  ]
</script>

<div class="home">
  <header class="home-hero">
    <img class="landscape" src="{import.meta.env.BASE_URL}twilight-valley.webp" alt="" fetchpriority="high" />
    <div class="home-top">
      <div class="brand" title={$t('app.title')}>
        <img src="{import.meta.env.BASE_URL}grimoire.svg" width="36" height="36" alt="" />
        {$t('app.short')}
      </div>
      <GlobalSettings />
    </div>
    <div class="heading">
      <svg class="crest" viewBox="0 0 280 60" aria-hidden="true" fill="none" stroke="currentColor">
        <path d="M140 3 164 16.5v27L140 57l-24-13.5v-27ZM140 3v11l-18 25h36l-18-25-24 2.5 6 22.5-6 4.5M140 14l24 2.5-6 22.5 6 4.5M122 39l18 18 18-18" stroke-linejoin="round" stroke-width="1.8"/>
        <path d="M8 30h77m110 0h77" opacity=".7"/>
        <path fill="currentColor" stroke="none" d="M97 22q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8Zm86 0q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8ZM5 27l3 3-3 3-3-3zm270 0 3 3-3 3-3-3Z"/>
      </svg>
      <h1>{$t('home.title')}</h1>
    </div>
  </header>

  <div class="home-content">
    <div class="home-actions" class:compact={$recentCharacters.length > 0}>
      {#each actions as action, index}
        <button class="action" class:guided={index === 0} type="button" on:click={action.run}
          aria-labelledby="action-title-{index}" aria-describedby="action-hint-{index}">
          <span class="action-icon"><RuleIcon type={action.icon} size={30} /></span>
          <span class="action-title" id="action-title-{index}">{$t(action.title)}</span>
          <span class="action-hint" id="action-hint-{index}">{$t(action.hint)}</span>
          <span class="action-arrow"><RuleIcon type="arrowRight" size={21} /></span>
        </button>
      {/each}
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
                <span class="recent-info">
                  <span class="recent-name">{recent.name || $t('common.unnamed')}</span>
                  <span class="recent-meta">
                    {recent.classes?.length ? recent.classes.map((cl) => `${characterLabel(recent, 'classes', cl.classId)} ${cl.level}`).join(' / ') : $t('home.noClass')}
                    {recent.speciesId ? ` · ${characterLabel(recent, 'species', recent.speciesId)}` : ''}
                  </span>
                  {#if inspectCharacterCatalog(recent).missing.length}
                    <strong class="recent-warning">{$t('missingContent.title')}</strong>
                  {/if}
                </span>
              </button>
              <button class="recent-remove" type="button" aria-label={format($t('home.removeRecent'), { name: recent.name || $t('common.unnamed') })} on:click={() => removeRecentCharacter(recent.meta?.id ?? recent.id)}>×</button>
            </li>
          {/each}
        </ul>
      </section>
    {:else}
      <section class="empty">
        <svg width="104" height="74" viewBox="0 0 104 74" aria-hidden="true" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path fill="currentColor" opacity=".12" d="M8 34q21-2 44 12 23-14 44-12v27q-27-1-44 8Q35 60 8 61Z"/>
          <path d="M13 34H8v27q25-1 44 8 19-9 44-8V34h-5"/>
          <path fill="var(--surface)" d="M52 64Q37 54 15 54V28q20 0 37 12 17-12 37-12v26q-22 0-37 10Z"/>
          <path d="M52 40v24M23 37q12 1 21 7m-21 1q12 1 21 7m37-15q-12 1-21 7m21 1q-12 1-21 7" opacity=".6"/>
          <path d="M52 3q1 12 11 13-10 1-11 13-1-12-11-13Q51 15 52 3Z"/>
          <path d="M28 12v8m-4-4h8m41-7v6m-3-3h6m-9 10v.5m-29 1v.5"/>
        </svg>
        <h2>{$t('home.empty')}</h2>
        <p>{$t('home.emptyHint')}</p>
      </section>
    {/if}
  </div>
</div>

<style>
  .home {
    --font-title: 'Iowan Old Style', 'Palatino Linotype', Georgia, 'Noto Serif', serif;
    --ink: color-mix(in srgb, var(--accent) 70%, var(--text));
    --line: color-mix(in srgb, var(--accent) 12%, var(--border));
    --gutter: clamp(16px, 4vw, 48px);
    min-height: 100dvh;
    background: color-mix(in srgb, var(--accent) 3%, var(--bg));
  }

  .home-hero {
    position: relative;
    min-height: clamp(310px, 30vw, 500px);
    padding-top: env(safe-area-inset-top, 0px);
    background: #211b54;
  }
  .landscape {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 50% 40%;
  }
  .home-top, .home-content {
    padding-left: max(var(--gutter), env(safe-area-inset-left));
    padding-right: max(var(--gutter), env(safe-area-inset-right));
    margin-inline: auto;
  }
  .home-top {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-block: clamp(14px, 1.8vw, 28px);
  }
  .brand, .heading { color: #fffaf3; text-shadow: 0 2px 12px #130d3b99; }
  .brand { display: flex; align-items: center; gap: 10px; font: 700 21px/1.2 var(--font-title); }
  .home-top :global(.settings-trigger) {
    background: rgb(25 18 58 / 68%);
    color: white;
    border-color: rgb(255 255 255 / 36%);
    backdrop-filter: blur(8px);
  }
  .home-top :global(.settings-trigger:hover) { background: #312661; border-color: white; }
  .home-top :global(.settings-trigger:focus-visible) { outline-color: white; }
  .heading {
    position: absolute;
    inset: 36% 0 auto;
    transform: translateY(-50%);
    display: grid;
    justify-items: center;
    gap: clamp(10px, 1.2vw, 18px);
    pointer-events: none;
  }
  .crest { color: #ffd997; width: clamp(186px, 20vw, 310px); }
  h1 { margin: 0; font: 700 clamp(34px, 4.1vw, 70px)/1.12 var(--font-title); letter-spacing: -.025em; }

  .home-content {
    position: relative;
    max-width: 1120px;
    margin-top: clamp(-74px, -4.5vw, -42px);
    padding-bottom: calc(32px + env(safe-area-inset-bottom, 0px));
  }
  .home-actions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: clamp(12px, 1.5vw, 20px); }
  .action {
    display: grid;
    grid-template-columns: 1fr auto;
    grid-template-areas: 'icon arrow' 'title title' 'hint hint';
    align-content: start;
    align-items: center;
    row-gap: 6px;
    padding: clamp(18px, 1.9vw, 28px);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 5px 16px rgb(23 14 51 / 8%), 0 1px 3px rgb(23 14 51 / 6%);
    text-align: left;
    overflow-wrap: anywhere;
    cursor: pointer;
    transition: border-color .15s, box-shadow .15s;
  }
  .action-icon { grid-area: icon; display: flex; color: var(--ink); }
  .action-arrow { grid-area: arrow; display: flex; color: var(--text-muted); }
  .action-title { grid-area: title; margin-top: 10px; font: 700 clamp(20px, 1.8vw, 24px)/1.2 var(--font-title); text-wrap: balance; }
  .action-hint { grid-area: hint; font: 400 15px/1.5 var(--font-body); text-wrap: balance; color: var(--text-muted); }
  .guided {
    background: linear-gradient(115deg, #6741c9, #5132b0);
    color: white;
    border-color: #8969e8;
  }
  .guided .action-icon { color: #ffe2a6; }
  .guided .action-arrow { color: white; }
  .guided .action-hint { color: #f0ebff; }
  .action:hover, .recent-item:has(.recent-open:hover) {
    border-color: var(--accent);
    box-shadow: 0 6px 18px rgb(44 24 99 / 16%), 0 0 0 1px var(--accent);
  }
  .action:active { box-shadow: none; }

  .empty {
    display: grid;
    justify-items: center;
    margin: clamp(36px, 6vh, 76px) auto 0;
    text-align: center;
  }
  .empty svg { color: color-mix(in srgb, var(--ink) 70%, var(--border)); }
  h2 { margin: 0; font: 700 22px/1.3 var(--font-title); }
  .empty h2 { margin-top: 14px; }
  .empty p { margin: 7px 0 0; font-size: 15px; line-height: 1.5; color: var(--text-muted); text-wrap: balance; }

  .recent-panel { margin-top: clamp(28px, 3.2vw, 44px); }
  .recent-header { display: flex; align-items: center; gap: 16px; }
  .recent-header::after { content: ''; flex: 1; height: 1px; background: var(--line); }
  .recent-list { list-style: none; margin: 16px 0 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .recent-item {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    padding-right: 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .recent-item:only-child { grid-column: 1 / -1; }
  .recent-open, .recent-remove { border: 0; border-radius: var(--radius); background: transparent; cursor: pointer; }
  .recent-open {
    display: flex;
    align-items: center;
    gap: 14px;
    height: 100%;
    padding: 14px 16px;
    color: var(--text);
    text-align: left;
    font: 400 14px/1.4 var(--font-body);
  }
  .recent-portrait { flex: none; width: 48px; height: 48px; border-radius: 50%; }
  .recent-info { display: grid; gap: 3px; overflow-wrap: anywhere; }
  .recent-name { font: 700 18px/1.3 var(--font-title); }
  .recent-meta { color: var(--text-muted); }
  .recent-warning { color: color-mix(in srgb, var(--warning) 55%, var(--text)); }
  .recent-remove { width: 44px; height: 44px; color: var(--text-muted); font-size: 22px; }
  .recent-remove:hover { color: var(--danger); background: var(--surface-2); }

  @media (max-width: 930px) {
    /* Prolunga il cielo sopra il panorama senza tagliare il gruppo e il castello ai lati. */
    .home-hero { background: #211b54 url('/twilight-valley.webp') center top / auto 185% no-repeat; }
    .landscape {
      top: auto;
      height: auto;
      mask-image: linear-gradient(transparent, black 34%);
    }
    .heading { top: 34%; }
  }
  @media (max-width: 760px) {
    .home-hero { min-height: calc(164px + 28vw + env(safe-area-inset-top, 0px)); }
    .landscape { height: 38vw; object-position: center bottom; }
    .brand { font-size: 18px; gap: 8px; }
    .brand img { width: 32px; height: 32px; }
    .heading { top: calc(68px + env(safe-area-inset-top, 0px)); transform: none; gap: 6px; }
    .crest { width: 164px; }
    h1 { font-size: clamp(27px, 7.6vw, 36px); }
    .home-content { max-width: 580px; margin-top: -5vw; }
    .home-actions:not(.compact) { grid-template-columns: 1fr; gap: 10px; }
    .action {
      grid-template-columns: auto 1fr auto;
      grid-template-areas: 'icon title arrow' 'icon hint arrow';
      gap: 4px clamp(10px, 3.6vw, 16px);
      padding: clamp(12px, 4vw, 16px);
    }
    .action-title { margin-top: 0; font-size: clamp(18px, 5.2vw, 20px); }
    .action-hint, .empty p { font-size: 14px; }
    .home-actions.compact { gap: 8px; }
    .compact .action {
      display: flex;
      flex-direction: column;
      gap: 9px;
      padding: 14px 6px;
      text-align: center;
    }
    .compact .action-title { font-size: clamp(14px, 4vw, 16px); }
    .compact .action-arrow, .compact .action-hint { display: none; }
    .empty { margin-top: 30px; }
    .empty svg { width: 82px; height: auto; }
    h2 { font-size: 19px; }
    .recent-list { grid-template-columns: 1fr; gap: 10px; }
    .recent-open { padding: 12px; gap: 10px; }
    .recent-name { font-size: 17px; }
  }
</style>
