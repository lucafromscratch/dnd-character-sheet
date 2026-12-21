<script context="module">
  // Mostra la prima frase una volta, poi alterna gli epitaffi senza ripetizioni consecutive.
  const epitaphs = ['combat.epitaphDM', 'combat.epitaphTavern', 'combat.epitaphCleric', 'combat.epitaphFootprints', 'combat.epitaphBook']
  let lastEpitaph = -1
  function nextEpitaph(count) {
    lastEpitaph = lastEpitaph < 0 ? 0 : (lastEpitaph + 1 + Math.floor(Math.random() * (count - 1))) % count
    return lastEpitaph
  }
</script>

<script>
  import { onDestroy } from 'svelte'
  import { useDice, diceMotion } from '../stores/dice.js'
  import { character } from '../stores/character.js'
  import { t } from '../i18n/index.js'
  import { classTheme } from '../lib/classTheme.js'
  import ClassLandscape from './ui/ClassLandscape.svelte'
  import { dialogFocus } from './ui/dialogFocus.js'

  const openDice = useDice()

  export let state
  export let notice
  export let resolve
  export let canUndo
  export let undo
  export let onStable
  export let onHp
  export let onDismiss
  export let onHome

  let rolling = false
  let timer
  let face
  let epitaph
  $: c = $character
  $: theme = classTheme(c.classes)
  $: dead = state === 'dead'
  $: balance = c.deathSaves.successes - c.deathSaves.failures
  $: if (dead) epitaph = nextEpitaph(epitaphs.length)
  $: if (!dead && !notice) face = undefined
  $: title = $t(dead ? 'combat.youDied' : 'combat.deathSaves')
  const escape = () => { if (dead) onDismiss() }
  onDestroy(() => clearTimeout(timer))

  function roll() {
    if (rolling) return
    openDice({ kind: 'death', onResult: ({ natural, total, survivor }) => {
      face = natural
      const animate = $diceMotion && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      rolling = animate
      timer = setTimeout(() => {
        rolling = false
        resolve(natural, total, survivor)
      }, animate ? 780 : 0)
    } })
  }

  function manual(n) {
    face = n === 20 || n === 1 ? n : undefined
    resolve(n)
  }
</script>

<div class="scene no-print" class:dead class:hope={balance > 0} class:peril={balance < 0} use:dialogFocus={escape} role="dialog" aria-modal="true" aria-label={title}
  style:--night={theme.night} style:--sky={theme.sky} style:--horizon={theme.horizon}>
  <div class="sky" aria-hidden="true">
    <div class="horizon"><ClassLandscape scene={theme.id} /></div>
    <div class="veil"></div>
    {#each Array(64) as _, i}
      <i style:left={(i * 37.37) % 100 + '%'} style:bottom={(i * 58.73) % 100 + '%'}
        style:animation-delay={-i * .68 + 's'} style:animation-duration={7 + i % 8 + 's'}></i>
    {/each}
  </div>
  <div class="moment">
    <div class="identity"><span>{c.name || $t('common.unnamed')}</span><b>0 {$t('combat.hpShort')}</b></div>
    {#if dead}
      <div class="ending">
        <svg class="memorial" aria-hidden="true" viewBox="0 0 300 218" stroke="currentColor" fill="none" stroke-linejoin="round">
          <defs>
            <linearGradient id="sword-gold" x2="0" y2="1">
              <stop stop-color="#fff5c3"/><stop offset=".6" stop-color="#dc995d"/><stop offset="1" stop-color="#a3593a"/>
            </linearGradient>
            <g id="laurel" stroke-width="1.3">
              <path d="M140 183Q65 156 85 77M96 148Q66 136 65 116q24 4 31 32ZM84 119Q59 99 68 82q17 12 16 37Zm-1-24q-9-23 10-40 8 21-10 40Zm11 47q-5-23 15-37 1 24-15 37Zm14 20q-5-18 7-30 9 15-7 30Zm11 9q-24 2-36-16 20-2 36 16Z"/>
              <path d="M98 85q9-22 24-27M99 77q-1-21 16-33-2 21-16 33Zm3-5q15-2 21-15"/>
            </g>
          </defs>
          <circle cx="150" cy="106" r="85" opacity=".3"/>
          <circle cx="150" cy="106" r="91" opacity=".45" stroke-dasharray="1 6"/>
          <use href="#laurel"/><use href="#laurel" transform="translate(300 0) scale(-1 1)"/>
          <path fill="#2a1522" stroke="url(#sword-gold)" stroke-width="2.4" d="m150 7 8 10-4 8v41l40 6 6 9-41-3v75l-9 32-9-32V78l-41 3 6-9 40-6V25l-4-8Z"/>
          <path d="M150 91v85l-6-23V85Z" fill="url(#sword-gold)" stroke="none"/>
          <path d="m146 28 8 4-8 5 8 5-8 5 8 5-8 5 8 5m-4 4 8 8-8 8-8-8ZM49 198q66-1 101-14 40 14 101 14M93 207h114m-71 7h28"/>
          <path fill="#fff3c2" stroke="none" d="m150 69 5 5-5 5-5-5Zm-30 12 3 11 11 3-11 3-3 11-3-11-11-3 11-3Z"/>
        </svg>
        <h1 role="status">{title}</h1>
        <p class="epitaph">{$t(epitaphs[epitaph])}</p>
        <p class="cause">{c.deathSaves.massive ? $t('combat.massiveDamage') : $t('combat.threeFailures')}</p>
        <div class="links">
          {#if canUndo}<button type="button" on:click={undo}>↶ {$t('combat.undoLast')}</button>{/if}
          <button type="button" class="gold" on:click={onDismiss}>{$t('combat.viewSheet')}</button>
        </div>
      </div>
    {:else}
      <h1>{title}</h1>
      <div class="trial">
        {#each ['successes', 'failures'] as key, i}
          {#if i === 1}
            <button type="button" class="die" class:rolling aria-disabled={rolling} on:click={roll} aria-label={$t('combat.roll')}>
              <svg aria-hidden="true" viewBox="0 0 160 174">
                <defs>
                  <linearGradient id="die-edge" x2=".8" y2="1"><stop stop-color="#fff8d5"/><stop offset=".6" stop-color="#f8cb88"/><stop offset="1" stop-color="#af634b"/></linearGradient>
                  <linearGradient id="die-glass" x2=".4" y2="1"><stop stop-color="#ab5f62"/><stop offset="1" stop-color="#291727"/></linearGradient>
                </defs>
                <g stroke="url(#die-edge)" stroke-width="1.8" stroke-linejoin="round">
                  <path fill="url(#die-glass)" d="M80 5 151 46v82l-71 41-71-41V46Z"/>
                  <path d="M9 46 80 5v25Zm0 0 34 68-34 14Zm142 0-34 68 34 14ZM43 114h74l-37 55Z" fill="#260d294f"/>
                  <path d="M80 30 151 46l-34 68Z" fill="#fac89633"/>
                  <path d="m80 30 37 84H43Z" fill="#31182c"/>
                  <path d="m80 5 71 41v82l-71 41-71-41V46Z" stroke-width="3" fill="none"/>
                </g>
                <text x="80" y="98" font-family="Georgia,serif" text-anchor="middle" fill="#ffeac4" font-size="29">{face || '✦'}</text>
              </svg>
              <span>{$t('combat.roll')}</span>
            </button>
          {/if}
          <div class="tally" class:fail={i === 1}>
            <span>{$t('combat.' + key)}</span>
            <div class="gems" role="img" aria-label={c.deathSaves[key] + ' / 3'}>
              {#each [1,2,3] as n}<i class:lit={n <= c.deathSaves[key]}></i>{/each}
            </div>
          </div>
        {/each}
      </div>
      <p class="outcome" role="status">{rolling ? '…' : notice || $t('combat.manualRoll')}</p>
      <div class="manual">
        <button type="button" disabled={rolling} on:click={() => manual(1)} aria-label={$t('combat.naturalOne')}>1 {$t('combat.natural')}</button>
        <button type="button" disabled={rolling} on:click={() => manual(5)}>{$t('combat.failure')}</button>
        <button type="button" disabled={rolling} on:click={() => manual(10)}>{$t('combat.success')}</button>
        <button type="button" disabled={rolling} on:click={() => manual(20)} aria-label={$t('combat.naturalTwenty')}>20 {$t('combat.natural')}</button>
      </div>
      <div class="links">
        <button type="button" disabled={rolling || !canUndo} on:click={() => { face = undefined; undo() }}>↶ {$t('combat.undo')}</button>
        <button type="button" disabled={rolling} on:click={onStable}>{$t('combat.stabilize')}</button>
        <button type="button" disabled={rolling} on:click={() => { face = undefined; onHp() }}>{$t('combat.hpActions')}</button>
      </div>
    {/if}
    <button type="button" class="home" disabled={rolling} on:click={onHome}>← {$t('appSection.home')}</button>
  </div>
</div>

<style>
  .scene {
    position: fixed; inset: 0; z-index: 900; isolation: isolate; overflow: auto; overscroll-behavior: contain;
    display: flex; padding: max(24px,env(safe-area-inset-top)) 12px max(24px,env(safe-area-inset-bottom));
    text-align: center; color: #fff3da; background: #100e19; font-family: var(--font-body);
    --glow: color-mix(in srgb, var(--sky) 48%, #301426);
  }
  .hope { --glow: #25504c; --aura: #75ffce; }
  .peril { --glow: #732f37; --aura: #ff7654; }
  .sky, .veil { position: fixed; inset: 0; pointer-events: none; overflow: hidden; }
  .sky { z-index: -1; background: radial-gradient(ellipse at 50% 42%, var(--glow), #1b1423 48%, #0d0b14 85%); }
  .horizon { position: absolute; inset: auto 0 0; height: max(160px, 26vh, 13.34vw); isolation: isolate; opacity: .66; mask-image: linear-gradient(transparent, #000 65%); }
  .horizon :global(svg) { height: 100%; min-width: 100%; right: 18%; transform: translateX(26%); }
  .veil { background: radial-gradient(ellipse at 50% 55%, #120b18b5, transparent 70%), linear-gradient(transparent 62%, #0a071080); }
  .dead .horizon { filter: grayscale(.7); opacity: .5; }
  .sky i { position: absolute; width: 2px; height: 2px; border-radius: 50%; background: #ffda95; opacity: .57; box-shadow: 0 0 6px #ffc266; }
  .sky i:nth-child(4n) { width: 3px; height: 3px; }
  .moment { margin: auto; width: min(660px,100%); min-width: 0; position: relative; }
  .identity, .links, .trial, .gems { display: flex; justify-content: center; align-items: center; }
  .identity { gap: 12px; color: #f5cd96; font-size: 13px; font-weight: 600; letter-spacing: .13em; text-transform: uppercase; }
  .identity span { overflow-wrap: anywhere; }
  .identity b { white-space: nowrap; border-left: 1px solid #e8c98670; padding-left: 12px; }
  h1 { font: 500 clamp(29px, 6vw, 48px)/1.14 Georgia, serif; margin: 20px 0 0; text-wrap: balance; text-shadow: 0 2px 20px #ec895936; }
  .trial { margin: clamp(16px,4vh,42px) auto 0; gap: clamp(10px,4vw,36px); }
  .tally { width: 24%; max-width: 115px; font-size: clamp(12px,3vw,16px); color: #f4e3e7; --gem: #89f0cc; }
  .tally.fail { --gem: #ff725e; }
  .gems { margin-top: 16px; gap: clamp(8px,2.4vw,16px); }
  .gems i { width: clamp(12px,3vw,19px); aspect-ratio: 1; background: #3a2a3e; box-shadow: inset 0 0 0 1px #90778b; transform: rotate(45deg); border-radius: 2px; }
  .gems .lit { background: var(--gem); box-shadow: 0 0 18px color-mix(in srgb,var(--gem) 60%,transparent); }
  button { cursor: pointer; min-height: 44px; border: 1px solid transparent; background: transparent; padding: 8px; border-radius: 9px; color: inherit; font: 550 14px/1.3 var(--font-body); }
  button:enabled:hover, button:focus-visible { color: #ffdc97; border-color: #e4bb79; outline-color: #e4bb79; }
  button:disabled { opacity: .48; cursor: default; }
  .die { position: relative; width: clamp(88px,24vw,162px); padding: 0; color: #fbd693; perspective: 580px; }
  .die:enabled:hover { border-color: transparent; color: #fff3d4; }
  .die svg { display: block; width: 100%; margin-bottom: 12px; filter: drop-shadow(0 0 16px #ee85685c); }
  .die::before { content: ''; position: absolute; inset: 0 0 auto; aspect-ratio: 1; border-radius: 50%; background: var(--aura, #ec9d55); opacity: .2; filter: blur(26px); }
  .die::after { content: ''; position: absolute; inset: -10% -12% auto; aspect-ratio: 1; border-radius: 50%; border: 1px dashed #ffd49150; box-shadow: 0 0 0 5px #ffd49109; pointer-events: none; }
  .outcome { color: #ffe4ab; font-size: 15px; line-height: 1.5; margin: 24px auto 16px; }
  .manual { display: grid; grid-template-columns: 1fr 1.45fr 1.45fr 1fr; max-width: 510px; gap: 8px; margin: auto; }
  .manual button { color: #ffc0b7; border-color: #995759; background: #44212c; min-height: 52px; }
  .manual button:nth-child(n+3) { color: #adf1d7; border-color: #548978; background: #193333; }
  .links { flex-wrap: wrap; margin-top: 18px; gap: 4px; color: #f5e1e4; }
  .links button { font-size: 13px; }
  .home { margin-top: 20px; font-size: 13px; color: #decedc; }
  .memorial { width: min(280px, 70%, 38vh); display: block; color: #e8b778; margin: 14px auto 0; filter: drop-shadow(0 0 18px #ffa8616b); }
  .dead h1 { font-size: clamp(40px,7vw,68px); color: #ffd59b; margin-top: 12px; }
  .epitaph { font: italic 400 clamp(18px,3vw,23px)/1.5 Georgia, serif; margin: 16px auto; max-width: 490px; text-wrap: balance; }
  .cause { color: #e2bac0; font-size: 14px; max-width: 400px; margin: 16px auto; line-height: 1.5; }
  .gold { color: #ffdb9c; padding-inline: 20px; border-color: #b38354; background: #351f29; }
  @media (max-width: 460px) {
    .manual { gap: 5px; }
    .manual button { padding: 6px 3px; font-size: 12px; }
    .links { gap: 0; }
    .links button { padding-inline: 6px; font-size: 12px; }
    .identity { font-size: 11px; }
  }
  @media (prefers-reduced-motion: no-preference) {
    .scene { animation: veil .5s ease-out; }
    .sky i { animation: ember 9s linear infinite; }
    .die::before { animation: breathe 2.8s ease-in-out infinite alternate; }
    .die::after { animation: orbit 70s linear infinite; }
    .peril .die::before { animation-duration: 1.3s; }
    .rolling svg { animation: tumble .76s cubic-bezier(.18,.66,.28,1) both; }
    .gems .lit { animation: ignite .42s ease-out; }
    .ending { animation: arrive 1s ease-out; }
    .memorial { animation: descend 1.25s ease-out; }
    @keyframes veil { from { opacity: 0; } }
    @keyframes orbit { to { transform: rotate(360deg); } }
    @keyframes breathe { to { opacity: .42; transform: scale(1.13); } }
    @keyframes ember { 0%,100% { opacity: 0; } 45% { opacity: .8; } to { transform: translate(22px,-96px); } }
    @keyframes tumble { 0% { transform: rotateX(-230deg) rotateY(180deg) scale(.8); } 50% { transform: translateY(-12px) rotateZ(25deg) scale(1.12); } 85% { transform: translateY(3px) rotateZ(-5deg); } }
    @keyframes ignite { from { transform: rotate(135deg) scale(.2); } 60% { transform: rotate(45deg) scale(1.3); } }
    @keyframes arrive { from { opacity: 0; transform: translateY(10px); } }
    @keyframes descend { from { opacity: .1; transform: translateY(-30px); } }
  }
</style>
