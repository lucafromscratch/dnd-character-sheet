<script>
  import { useDice } from '../stores/dice.js'
  import { combatArmorClass } from '../lib/combatState.js'
  import { character, updateCharacter, exportCharacterJson } from '../stores/character.js'
  import { characterLabel } from '../lib/characterCatalog.js'
  import { proficiencyBonus, totalLevel, formatMod, getInitiative, getSkillMod, getPassiveScore } from '../lib/dndCalc.js'
  import { t } from '../i18n/index.js'
  import { distanceUnit } from '../stores/distance.js'
  import { formatDistance } from '../lib/distance.js'
  import { onMount } from 'svelte'
  import { classTheme } from '../lib/classTheme.js'
  import ClassLandscape from './ui/ClassLandscape.svelte'
  import CharacterAvatar from './ui/CharacterAvatar.svelte'
  import PortraitEditor from './popups/PortraitEditor.svelte'
  import PrintOptions from './popups/PrintOptions.svelte'
  import CharacterPrint from './CharacterPrint.svelte'
  import RuleLink from './ui/RuleLink.svelte'
  import Toggle from './ui/Toggle.svelte'
  import RuleIcon from './ui/RuleIcon.svelte'
  import CombatStats from './popups/CombatStats.svelte'
  import Rest from './popups/Rest.svelte'
  import { lifeState } from '../lib/health.js'
  import HpBar from './ui/HpBar.svelte'
  import LevelUpModal from './popups/LevelUpModal.svelte'

  const openDice = useDice()

  export let compact = false
  export let blockLevelUp = false
  export let onOpenHp
  export let inScene
  let editingStats = false
  let resting = false
  let hero
  let showMini = false
  let showLevelUp = false
  let showPrintOptions = false
  let previewSheet
  let editingPortrait = false

  $: c = $character
  $: status = c && lifeState(c)
  $: stateLabel = status === 'stable' ? $t('combat.stable') : status === 'dead' ? $t('combat.dead') : ''
  $: hpText = c && `${c.hp.current} / ${c.hp.max}${c.hp.temp > 0 ? ' (+' + c.hp.temp + ')' : ''}`
  $: banner = classTheme(c?.classes)
  $: portraitAction = $t(c?.portrait ? 'portrait.edit' : 'portrait.add')
  $: level = c ? totalLevel(c) : 0
  $: pb = proficiencyBonus(level)
  $: passivePerception = c ? getPassiveScore(getSkillMod('perception', 'wis', c)) : 10
  $: speciesLabel = c?.speciesId ? characterLabel(c, 'species', c.speciesId) : ''
  $: backgroundLabel = c?.backgroundId ? characterLabel(c, 'backgrounds', c.backgroundId) : ''

  // La mini-barra con PF e CA compare quando la testata esce dallo schermo.
  onMount(() => {
    if (!hero || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => { showMini = !entry.isIntersecting }, { threshold: 0 })
    observer.observe(hero)
    return () => observer.disconnect()
  })

  // Lo stesso modale gestisce l'avanzamento, il multiclasse e la scelta della prima classe di una scheda vuota.
  const openLevelUp = () => { if (c && !blockLevelUp) showLevelUp = true }
</script>
{#if c}
  <section class="hero card no-print" hidden={compact} bind:this={hero}>
    <div class="banner" data-class={banner.id} style:--night={banner.night} style:--sky={banner.sky} style:--horizon={banner.horizon}>
      {#if !inScene && !compact}<ClassLandscape scene={banner.id} />{/if}
      <button type="button" class="portrait" aria-label={portraitAction} title={portraitAction}
        aria-haspopup="dialog" on:click={() => editingPortrait = true}>
        <CharacterAvatar theme={banner} portrait={c.portrait} />
        <span class="portrait-action">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="15" height="15">
            {#if c.portrait}
              <path d="m14 5 5 5M4 20l5-1L21 7l-4-4L5 15Z" />
            {:else}
              <path d="M12 4v16M4 12h16" />
            {/if}
          </svg>
        </span>
      </button>
      <div class="identity">
        <input
          class="input-plain font-heading character-name" value={c.name}
          on:input={e => updateCharacter({ name: e.target.value })} placeholder={$t('header.name')} aria-label={$t('header.name')} title={c.name}
        />
      </div>
      <div class="hero-actions no-print" role="toolbar" aria-label={$t('header.utilityActions')}>
        <button class="btn icon-btn" on:click={() => exportCharacterJson(c)} aria-label={$t('header.exportJson')} title={$t('header.exportJson')}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><path d="M12 15V3m-5 5 5-5 5 5" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg>
        </button>
        <button class="btn icon-btn" on:click={() => showPrintOptions = true} aria-label={$t('header.printPdf')} title={$t('header.printPdf')}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><path d="M6 9V3h12v6M6 17H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" /><path d="M6 14h12v7H6zM17 12h1" /></svg>
        </button>
      </div>

      {#if c.classes.length || speciesLabel || backgroundLabel}
        <div class="character-summary">
          {#each c.classes as cl}
            <RuleLink reference={{ type: 'class', id: cl.classId }}
              name={characterLabel(c, 'classes', cl.classId) + ' ' + cl.level} />
            {#if cl.subclassId}
              <RuleLink reference={{ type: 'subclass', id: cl.subclassId }} name={characterLabel(c, 'subclasses', cl.subclassId)} />
            {/if}
          {/each}
          {#if speciesLabel}
            <RuleLink reference={{ type: 'species', id: c.speciesId, choices: c.speciesChoices }} name={speciesLabel} />
          {/if}
          {#if backgroundLabel}
            <RuleLink reference={{ type: 'background', id: c.backgroundId }} name={backgroundLabel} />
          {/if}
        </div>
      {/if}
    </div>

    <div class="stats">
      <div class="stat level-stat">
        <div><span class="stat-value">{level}</span><span class="stat-label">{$t('header.level')}</span></div>
        <button class="btn level-up" disabled={blockLevelUp || status !== 'alive'} type="button" on:click={openLevelUp}
          aria-label={c.classes.length ? $t('header.levelUp') : $t('header.addClass')} title={blockLevelUp ? $t('missingContent.levelUp') : c.classes.length ? $t('header.levelUp') : $t('header.addClass')}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"><path d="M12 19V5m-7 7 7-7 7 7" /></svg>
        </button>
      </div>
      <button type="button" class="stat" aria-haspopup="dialog" on:click={() => editingStats = true}>
        <span class="stat-value">{combatArmorClass(c)} <RuleIcon type="edit" size={13} /></span><span class="stat-label">{$t('combat.ac')}</span>
      </button>
      <div class="stat"><span class="stat-value">+{pb}</span><span class="stat-label">{$t('header.proficiencyBonus')}</span></div>
      <div class="stat initiative">
        <button type="button" aria-haspopup="dialog" on:click={() => openDice({ kind: 'initiative' })}>
          <span class="stat-value">{formatMod(getInitiative(c))} <RuleIcon type="dice" size={16} /></span>
          <span class="stat-label">{$t('combat.initiative')}</span>
        </button>
        <button type="button" class="edit-init" aria-label={$t('common.edit') + ' · ' + $t('combat.initiative')}
          aria-haspopup="dialog" on:click={() => editingStats = true}><RuleIcon type="edit" size={14} /></button>
      </div>
      <div class="stat"><span class="stat-value">{passivePerception}</span><span class="stat-label">{$t('abilities.passivePerception')}</span></div>
      <button type="button" class="stat" aria-haspopup="dialog" on:click={() => editingStats = true}>
        <span class="stat-value">{formatDistance(c.speed, $distanceUnit)} <RuleIcon type="edit" size={13} /></span><span class="stat-label">{$t('combat.speed')}</span>
      </button>
    </div>

    <div class="hp-row">
      <button type="button" class="hp-block" on:click={onOpenHp} aria-haspopup="dialog" aria-label={[$t('combat.hp'), hpText, stateLabel].join(' ')}>
        <span class="hp-head"><span class="stat-label">{stateLabel || $t('combat.hp')}</span>
          <span class="hp-text">{hpText}</span></span>
        <HpBar hp={c.hp} />
      </button>
      <button type="button" class="btn rest" aria-haspopup="dialog" disabled={status !== 'alive'} on:click={() => resting = true}>
        <span class="moon"><RuleIcon type="moon" /></span> {$t('combat.rest')}
      </button>
      <Toggle class="inspiration" checked={c.inspiration} on:change={(e) => updateCharacter({ inspiration: e.detail })}>
        <span class="inspiration-icon" aria-hidden="true">✦</span>
        <span class="stat-label">{$t('header.inspiration')}</span>
      </Toggle>
    </div>
  </section>

  {#if showMini && !compact}
    <button type="button" class="mini-bar no-print" on:click={onOpenHp} aria-haspopup="dialog" aria-label={[$t('combat.hp'), hpText, stateLabel].join(' ')}>
      <span class="mini-name">{c.name || $t('common.unnamed')}</span>
      <span class="mini-hp"><HpBar hp={c.hp} mini />
        <b>{stateLabel || hpText}</b></span>
      <span class="mini-ac"><b>{combatArmorClass(c)}</b> {$t('combat.ac')}</span>
    </button>
  {/if}
{/if}

{#if editingStats}<CombatStats on:close={() => editingStats = false} />{/if}
{#if resting}<Rest on:close={() => resting = false} />{/if}

<style>
  svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .hero { --inset: 14px; container-type: inline-size; }
  .banner {
    position: relative; isolation: isolate; overflow: hidden;
    display: grid; align-items: center; grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas: 'portrait name actions' 'portrait summary actions'; column-gap: 18px;
    padding: 14px var(--inset); background: var(--night); color: #fffaf1;
    border-radius: calc(var(--radius) - 1px) calc(var(--radius) - 1px) 0 0;
  }
  .banner:not(:has(.character-summary)) { grid-template-areas: 'portrait name actions'; }
  .banner::before {
    content: ''; position: absolute; inset: 0; z-index: -1;
    background: linear-gradient(90deg, var(--night) 30%, color-mix(in srgb, var(--night) 85%, transparent) 46%, transparent 68%);
  }
  .portrait {
    position: relative; grid-area: portrait; width: 76px; height: 76px; padding: 2px;
    display: grid; place-items: center; border-radius: 50%; border: 1.5px solid #ffdf97;
    box-shadow: 0 0 0 3px var(--night), 0 0 0 4px #ffdf9766;
    background: radial-gradient(ellipse at bottom, var(--sky), var(--night) 85%); cursor: pointer;
  }
  .portrait:hover { box-shadow: 0 0 0 3px var(--night), 0 0 0 4px #ffdf97; }
  .portrait-action {
    display: grid; place-items: center; position: absolute; bottom: -3px; right: -3px;
    width: 24px; height: 24px; color: var(--night); background: #ffdf97; border-radius: 50%; border: 2px solid var(--night);
  }
  .portrait-action svg { stroke-width: 2.5; }
  .identity { grid-area: name; min-width: 0; }
  .identity, .character-summary { max-width: 70%; }
  .identity:focus-within { max-width: none; }
  .character-name { border: 0; width: 100%; min-width: 0; text-overflow: ellipsis; color: inherit; font: 700 clamp(20px, 4cqi, 30px)/1.25 var(--font-title); }
  .character-name::placeholder { color: #ddd6f6; }
  .character-name:focus { background: var(--night); outline-color: #ffdd93; border-radius: var(--radius-sm); }
  .character-summary { grid-area: summary; display: flex; flex-wrap: wrap; align-items: center; gap: 0 14px; font-size: 14px; color: #ede8ff; overflow-wrap: anywhere; }
  .character-summary :global(.rule-link) { font-size: 13px; color: inherit; }
  .character-summary :global(svg) { color: #ffdb91; }
  .banner :global(button:focus-visible) { outline-color: #ffdd93; }
  .hero-actions { grid-area: actions; align-self: start; display: flex; gap: 6px; }
  .icon-btn { width: 44px; min-width: 44px; min-height: 44px; padding: 0; display: grid; place-items: center; background: color-mix(in srgb, var(--night) 70%, transparent); color: #fffaf1; border-color: #ffffff52; }
  .icon-btn:hover { background: var(--night); border-color: #ffdd93; }
  .stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); row-gap: 12px; padding: 14px 4px; }
  .stats > :not(:nth-child(3n+1)) { border-left: 1px solid var(--border); }
  .stat { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; padding-inline: 5px; text-align: center; overflow-wrap: anywhere; }
  .initiative { flex-direction: row; padding: 0; gap: 0; }
  .initiative button { display: grid; gap: 3px; align-content: center; cursor: pointer; border: 0; background: none; color: var(--ink); padding: 0; min-height: 44px; }
  .initiative button:hover { background: var(--selected-bg); }
  .edit-init { min-width: 24px; justify-content: center; }
  button.stat { cursor: pointer; background: transparent; border: 0; min-height: 44px; }
  button.stat:hover { background: var(--selected-bg); }
  .stat-value :global(svg), .rest :global(svg) { color: var(--ink); }
  .rest { border-radius: var(--radius); background: var(--surface); }
  .moon { display: flex; }
  .rest:disabled { opacity: .55; cursor: not-allowed; }
  .stat-value { color: var(--text); font: 700 20px/1.2 var(--font-heading); }
  .stat-label { display: block; color: var(--text-muted); font: 600 10px/1.3 var(--font-body); letter-spacing: .035em; text-transform: uppercase; }
  .level-stat { flex-direction: row; gap: clamp(4px, 1.5cqi, 20px); }
  .level-stat > div { display: flex; flex-direction: column; align-items: center; gap: 3px; }
  .level-up:disabled { opacity: .5; cursor: not-allowed; }
  .level-up { width: 38px; min-width: 38px; min-height: 40px; padding: 0; display: grid; place-items: center; color: var(--ink); background: var(--selected-bg); border-color: transparent; }
  .level-up:hover { border-color: var(--accent); }
  .hp-row { display: flex; align-items: stretch; gap: 8px; padding: 0 var(--inset) 12px; }
  .hp-block { flex: 1; display: flex; flex-direction: column; gap: 6px; min-height: 54px; padding: 8px 12px; border: 1px solid transparent; border-radius: var(--radius); background: color-mix(in srgb, var(--accent) 6%, var(--surface)); color: var(--text); font: inherit; text-align: left; cursor: pointer; }
  .hp-block:hover { border-color: var(--accent); }
  .hp-head { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 3px 6px; }
  .hp-text { font: 700 15px var(--font-body); }
  .hp-row :global(.toggle.inspiration) { flex-direction: column; gap: 2px; min-width: 76px; padding: 6px; border-radius: var(--radius); }
  .inspiration-icon { font-size: 18px; line-height: 1; color: var(--text-muted); }
  :global(.toggle.inspiration.selected) .inspiration-icon { color: var(--warning); }
  @container (max-width: 820px) {
    .banner { column-gap: 14px; }
    .banner::before { background: linear-gradient(90deg, var(--night), color-mix(in srgb, var(--night) 76%, transparent) 56%, transparent); }
    .identity, .character-summary { max-width: none; }
    .portrait { width: 64px; height: 64px; }
  }
  @container (max-width: 600px) {
    .banner {
      grid-template-areas: 'portrait name actions' 'summary summary summary';
      padding-block: 12px 6px; row-gap: 4px; column-gap: 12px;
    }
    .banner::before { background: linear-gradient(90deg, var(--night) 6%, color-mix(in srgb, var(--night) 72%, transparent) 82%, transparent); }
    .portrait { width: 50px; height: 50px; }
    .portrait-action { width: 21px; height: 21px; bottom: -4px; right: -4px; }
    .hero-actions { align-self: center; gap: 4px; }
    .banner input.character-name { font-size: clamp(16px, 5cqi, 21px) !important; }
    .character-summary { gap: 0 10px; }
    .character-summary :global(.rule-link) { font-size: 12px; }
  }
  @container (max-width: 410px) {
    .hp-row { gap: 5px; }
    .hp-block { padding: 7px; justify-content: center; min-width: 0; }
    .hp-row :global(.toggle.inspiration) { min-width: 44px; padding: 4px; }
    .hp-row :global(.inspiration .stat-label) { position: absolute; clip-path: inset(50%); }
    .rest { flex-direction: column; gap: 2px; padding: 4px 8px; font-size: 11px; }
    .hp-text { font-size: 13px; overflow-wrap: anywhere; }
    .banner { grid-template-areas: 'portrait name actions' 'summary summary actions'; }
    .banner:not(:has(.character-summary)) { padding-block: 8px; }
    .hero-actions { flex-direction: column; }
    .character-summary { column-gap: 6px; }
    .character-summary :global(.rule-link) { gap: 3px; }
    .character-summary :global(.rule-link svg) { width: 14px; }
  }
  @container (max-width: 330px) {
    .level-stat { padding-inline: 0; gap: 2px; }
    .level-up { width: 36px; min-width: 36px; }
    .banner { column-gap: 8px; padding-inline: 12px; }
  }

  .mini-bar {
    position: fixed; top: 0; left: 0; right: 0; z-index: 25; display: flex; align-items: center; gap: 12px;
    padding: calc(6px + env(safe-area-inset-top, 0px)) 14px 6px; border: 0; border-bottom: 1px solid var(--border);
    background: color-mix(in srgb, var(--surface) 94%, transparent); backdrop-filter: blur(8px); color: var(--text); font: inherit; cursor: pointer;
    box-shadow: 0 2px 8px rgb(0 0 0 / 8%);
  }
  .mini-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 700 15px var(--font-heading); text-align: left; }
  .mini-hp { display: flex; align-items: center; gap: 8px; font-size: 13px; }
  .mini-ac { font-size: 12px; color: var(--text-muted); white-space: nowrap; }
  .mini-ac b { font-size: 15px; color: var(--text); }

  @media (min-width: 700px) {
    .stats { grid-template-columns: repeat(6, minmax(0, 1fr)); padding: 16px 10px; }
    .stat:nth-child(4) { border-left: 1px solid var(--border); }
    .hero { --inset: 20px; }
    .character-summary { margin-top: -6px; }
    .stat-label { font-size: 11px; }
    .stat-value { font-size: 22px; }
  }
  @media (min-width: 900px) {
    .mini-bar { left: var(--rail-width); padding-left: 28px; padding-right: 28px; }
  }
</style>
{#if editingPortrait && c}
  <PortraitEditor portrait={c.portrait} original={c.portraitOriginal} frame={c.portraitFrame}
    theme={banner} on:close={() => editingPortrait = false} />
{/if}
{#if showLevelUp && !blockLevelUp}
  <LevelUpModal on:close={() => showLevelUp = false} />
{/if}

<CharacterPrint character={c} preview={previewSheet} />
{#if showPrintOptions}
  <PrintOptions character={c} distanceUnit={$distanceUnit} bind:sheet={previewSheet}
    on:close={() => { showPrintOptions = false; previewSheet = undefined }} />
{/if}
