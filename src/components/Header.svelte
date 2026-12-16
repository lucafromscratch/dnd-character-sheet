<script>
  import { character, updateCharacter, exportCharacterJson } from '../stores/character.js'
  import { characterLabel } from '../lib/characterCatalog.js'
  import { proficiencyBonus, totalLevel, formatMod, getSkillMod, getPassiveScore } from '../lib/dndCalc.js'
  import { t } from '../i18n/index.js'
  import { distanceUnit } from '../stores/distance.js'
  import { formatDistance } from '../lib/distance.js'
  import { onMount } from 'svelte'
  import Modal from './ui/Modal.svelte'
  import Toggle from './ui/Toggle.svelte'
  import HpBar from './ui/HpBar.svelte'
  import LevelUpModal from './popups/LevelUpModal.svelte'

  export let blockLevelUp = false
  export let onOpenCombat = () => {}
  let hero
  let showMini = false
  let showLevelUp = false
  let printError = ''
  let printStatus = ''
  let showPrintOptions = false

  $: c = $character
  $: level = c ? totalLevel(c) : 0
  $: pb = proficiencyBonus(level)
  $: passivePerception = c ? getPassiveScore(getSkillMod('perception', 'wis', c)) : 10
  $: classSummary = c
    ? c.classes.map(cl => `${characterLabel(c, 'classes', cl.classId)} ${cl.level}`).join(' / ')
    : ''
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

  const printCharacter = async () => {
    if (!c) return
    printError = ''
    printStatus = ''
    try {
      const { downloadCharacterPdf } = await import('../lib/printCharacterPdf.js') // si carica solo quando serve
      await downloadCharacterPdf(c, $distanceUnit)
      printStatus = $t('header.pdfGenerated')
      showPrintOptions = false
    } catch (error) {
      console.error('Could not prepare the custom character sheet PDF.', error)
      printError = $t('header.printError')
    }
  }
</script>
{#if c}
  <section class="hero card" bind:this={hero}>
    <div class="hero-top">
      <div class="identity">
        <input
          class="input-plain font-heading character-name" bind:value={c.name}
          on:change={() => updateCharacter({ name: c.name })} placeholder={$t('header.name')} aria-label={$t('header.name')}
        />
        <div class="character-summary">
          {#if classSummary}<span>{classSummary}</span>{/if}
          {#if speciesLabel}<span>{speciesLabel}</span>{/if}
          {#if backgroundLabel}<span>{backgroundLabel}</span>{/if}
        </div>
      </div>
      <div class="hero-actions no-print" role="toolbar" aria-label={$t('header.utilityActions')}>
        <button class="btn icon-btn" on:click={() => exportCharacterJson(c)} aria-label={$t('header.exportJson')} title={$t('header.exportJson')}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><path d="M12 15V3m-5 5 5-5 5 5" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg>
        </button>
        <button class="btn icon-btn" on:click={() => showPrintOptions = true} aria-label={$t('header.printPdf')} title={$t('header.printPdf')}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><path d="M6 9V3h12v6M6 17H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" /><path d="M6 14h12v7H6zM17 12h1" /></svg>
        </button>
      </div>
    </div>
    {#if printError}<p role="alert" class="hero-msg err">{printError}</p>{:else if printStatus}<p role="status" class="hero-msg ok">{printStatus}</p>{/if}

    <div class="stats">
      <div class="stat level-stat">
        <div><span class="stat-value">{level}</span><span class="stat-label">{$t('header.level')}</span></div>
        <button class="btn level-up" disabled={blockLevelUp} type="button" on:click={openLevelUp}
          aria-label={c.classes.length ? $t('header.levelUp') : $t('header.addClass')} title={blockLevelUp ? $t('missingContent.levelUp') : c.classes.length ? $t('header.levelUp') : $t('header.addClass')}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"><path d="M12 19V5m-7 7 7-7 7 7" /></svg>
        </button>
      </div>
      <div class="stat"><span class="stat-value">{c.ac}</span><span class="stat-label">{$t('combat.ac')}</span></div>
      <div class="stat"><span class="stat-value">+{pb}</span><span class="stat-label">{$t('header.proficiencyBonus')}</span></div>
      <div class="stat"><span class="stat-value">{formatMod(c.initiativeBonus)}</span><span class="stat-label">{$t('combat.initiative')}</span></div>
      <div class="stat"><span class="stat-value">{passivePerception}</span><span class="stat-label">{$t('abilities.passivePerception')}</span></div>
      <div class="stat"><span class="stat-value">{formatDistance(c.speed, $distanceUnit)}</span><span class="stat-label">{$t('combat.speed')}</span></div>
    </div>

    <div class="hp-row">
      <button type="button" class="hp-block" on:click={onOpenCombat} aria-label={$t('combat.hp')}>
        <span class="hp-head"><span class="stat-label">{$t('combat.hp')}</span>
          <span class="hp-text">{c.hp.current} / {c.hp.max}{c.hp.temp > 0 ? ` (+${c.hp.temp})` : ''}</span></span>
        <HpBar hp={c.hp} />
      </button>
      <Toggle class="inspiration" checked={c.inspiration} on:change={(e) => updateCharacter({ inspiration: e.detail })}>
        <span class="inspiration-icon" aria-hidden="true">✦</span>
        <span class="stat-label">{$t('header.inspiration')}</span>
      </Toggle>
    </div>
  </section>

  {#if showMini}
    <button type="button" class="mini-bar no-print" on:click={onOpenCombat} aria-label={$t('combat.hp')}>
      <span class="mini-name">{c.name || $t('common.unnamed')}</span>
      <span class="mini-hp"><HpBar hp={c.hp} mini />
        <b>{c.hp.current}/{c.hp.max}</b></span>
      <span class="mini-ac"><b>{c.ac}</b> {$t('combat.ac')}</span>
    </button>
  {/if}
{/if}

<style>
  svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .hero { padding: 12px 14px 14px; }
  .hero-top { display: flex; align-items: flex-start; gap: 8px; }
  .identity { flex: 1; min-width: 0; }
  .character-name { width: 100%; min-width: 0; font: 700 22px/1.25 var(--font-heading); }
  .character-summary { display: flex; flex-wrap: wrap; gap: 2px 14px; color: var(--text-muted); font: 500 13px/1.5 var(--font-body); }
  .character-summary span + span { position: relative; }
  .character-summary span + span::before { position: absolute; left: -9px; color: var(--border-strong); content: '·'; }
  .hero-actions { display: flex; gap: 6px; }
  .icon-btn { width: 44px; min-width: 44px; min-height: 44px; padding: 0; display: grid; place-items: center; }
  .hero-msg { margin: 6px 0 0; font-size: 12px; }
  .hero-msg.err { color: var(--danger); }
  .hero-msg.ok { color: var(--success); }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 12px; }
  .stat { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-height: 58px; padding: 6px 4px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface-2); text-align: center; }
  .stat-value { color: var(--text); font: 700 20px/1.2 var(--font-heading); }
  .stat-label { display: block; color: var(--text-muted); font: 600 10px/1.3 var(--font-body); letter-spacing: .035em; text-transform: uppercase; }
  .level-stat { flex-direction: row; justify-content: space-between; padding: 6px 6px 6px 10px; text-align: left; }
  .level-stat > div { display: flex; flex-direction: column; align-items: center; flex: 1; }
  .level-up:disabled { opacity: .5; cursor: not-allowed; }
  .level-up { width: 40px; min-width: 40px; min-height: 40px; padding: 0; display: grid; place-items: center; }
  .hp-row { display: flex; align-items: stretch; gap: 8px; margin-top: 8px; }
  .hp-block { flex: 1; display: flex; flex-direction: column; gap: 6px; min-height: 54px; padding: 8px 12px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface-2); color: var(--text); font: inherit; text-align: left; cursor: pointer; }
  .print-error { color: var(--danger); }
  .hp-head { display: flex; justify-content: space-between; align-items: baseline; }
  .hp-text { font: 700 15px var(--font-body); }
  .hp-row :global(.toggle.inspiration) { flex-direction: column; gap: 2px; min-width: 76px; padding: 6px; border-radius: var(--radius); }
  .inspiration-icon { font-size: 18px; line-height: 1; color: var(--text-muted); }
  :global(.toggle.inspiration.selected) .inspiration-icon { color: var(--accent); }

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
    .stats { grid-template-columns: repeat(6, 1fr); }
    .character-name { font-size: 26px; }
    .hero { padding: 16px 18px; }
  }
  @media (min-width: 900px) {
    .mini-bar { left: var(--rail-width); padding-left: 28px; padding-right: 28px; }
  }
</style>
{#if showLevelUp && !blockLevelUp}
  <LevelUpModal on:close={() => showLevelUp = false} />
{/if}

{#if showPrintOptions}
  <Modal title={$t('printOptions.title')} on:close={() => showPrintOptions = false}>
    {#if printError}<p role="alert" class="print-error">{printError}</p>{/if}
    <div class="row modal-actions">
      <button class="btn" on:click={() => showPrintOptions = false}>{$t('common.cancel')}</button>
      <button class="btn btn-accent" on:click={printCharacter}>{$t('printOptions.create')}</button>
    </div>
  </Modal>
{/if}
