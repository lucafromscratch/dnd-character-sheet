<script>
  import { t, format } from '../../i18n/index.js'
  import { combatArmorClass } from '../../lib/combatState.js'
  import { classTheme } from '../../lib/classTheme.js'
  import CharacterAvatar from '../ui/CharacterAvatar.svelte'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import HpBar from '../ui/HpBar.svelte'

  export let character
  export let view
  export let session
  export let navigate
  export let onOpenHp
  export let toggleView
  export let advance
  export let openLog
  export let undo
  $: turn = character.combat
  $: theme = classTheme(character.classes)
  $: hp = character.hp
  $: hpText = hp.current + ' / ' + hp.max + (hp.temp ? ' +' + hp.temp : '')
</script>

<div class="dock" style:--night={theme.night} style:--sky={theme.sky}>
  <div class="summary">
    <div class="identity">
      <span class="avatar"><CharacterAvatar {theme} portrait={character.portrait} /></span>
      <div>
        <span class="name">{character.name || $t('common.unnamed')}</span>
        <h2>{format($t('turn.number'), { n: turn.turn })}</h2>
      </div>
    </div>
    <button class="hp" on:click={onOpenHp} aria-haspopup="dialog" aria-label={$t('combat.hp') + ' ' + hpText}>
      <span><RuleIcon type="heart" size={16} /> {hpText}</span>
      <HpBar {hp} />
    </button>
    <div class="ac" title={$t('combat.ac')}><RuleIcon type="shield" size={17} /> {combatArmorClass(character)}</div>
    <button class="expand" on:click={toggleView} aria-label={$t('turn.fullView')} title={$t('turn.fullView')}>
      <RuleIcon type="expand" size={19} />
    </button>
  </div>
  <div class="status" role="group" aria-label={$t('turn.title')}>
    {#each ['action', 'bonus', 'reaction'] as key}
      {@const action = key === 'action'}
      {@const attacks = action && !turn.waiting && turn.attacks}
      {@const available = !view.disabled && (key === 'reaction' || !turn.waiting) && (action ? view.actions > 0 || attacks > 0 : !turn[key])}
      <button class:available aria-pressed={$session.panel === key} aria-controls="turn-panel"
        disabled={turn.waiting && key !== 'reaction'} on:click={() => navigate(key)}>
        <span class="dot" aria-hidden="true"></span>
        {key === 'bonus' ? $t('turn.shortBonus') : $t('turn.' + key)}
        {#if action}
          {#if attacks}<b><RuleIcon type="sword" size={14} />{attacks}</b>
          {:else}<b>{turn.waiting ? 0 : view.actions}/{turn.surge ? 2 : 1}</b>{/if}
        {/if}
        <span class="sr-only">{$t(available ? 'turn.available' : 'turn.unavailable')}</span>
      </button>
    {/each}
  </div>
  <div class="commands">
    <button class="undo" disabled={!$session.canUndo} on:click={undo}>
      <RuleIcon type="undo" size={18} /> {$t('combat.undo')}
    </button>
    <button class="log" aria-label={$t('turn.log')} title={$t('turn.log')} on:click={openLog} aria-haspopup="dialog">
      <RuleIcon type="book" size={19} />{#if turn.log.length}<small>{turn.log.length}</small>{/if}
    </button>
    <button class="advance" on:click={advance} aria-label={$t(turn.waiting ? 'turn.next' : 'turn.end')}>
      {$t(turn.waiting ? 'turn.shortNext' : 'turn.end')} <RuleIcon type="arrowRight" size={18} />
    </button>
  </div>
</div>

<style>
  .dock { position: sticky; top: var(--warning-height, 0px); z-index: 24; display: grid; grid-template-columns: minmax(0,1fr);
    gap: 7px; background: var(--surface); padding: 8px; border-bottom: 1px solid var(--border);
    border-radius: var(--radius) var(--radius) 0 0; }
  .summary, .identity, .ac, button, .hp > span, b { display: flex; align-items: center; }
  .summary { min-width: 0; padding: 6px 6px 6px 12px; color: #fffaf1;
    border-radius: var(--radius); gap: clamp(6px, 2vw, 18px); font-variant-numeric: tabular-nums;
    background: linear-gradient(112deg, var(--night) 17%, color-mix(in srgb,var(--sky) 44%,var(--night)), var(--night)); }
  .identity { gap: 9px; flex: 1; min-width: 0; }
  .avatar { flex: none; width: 38px; height: 38px; border: 1px solid #ffdf97; border-radius: 50%; overflow: hidden; }
  .identity div { min-width: 0; }
  .name { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font: 600 12px/1.35 var(--font-body); color: #ffe4ab; }
  h2 { margin: 0; color: inherit; font: 700 20px/1.15 var(--font-title); }
  button { justify-content: center; cursor: pointer; color: inherit; gap: 6px; border-radius: var(--radius-sm);
    background: transparent; padding: 4px; min-height: 44px; border: 1px solid transparent; font: 650 14px/1.25 var(--font-body); }
  button:focus-visible { outline: 2px solid currentColor; outline-offset: -3px; }
  button:disabled { cursor: default; }
  button :global(svg) { flex-shrink: 0; }
  .hp { flex-direction: column; min-width: 85px; max-width: 40%; font-size: 15px; }
  .hp > span, .ac { justify-content: center; gap: 5px; }
  .hp :global(.hp-bar) { height: 6px; background: #ffffff3b; }
  .hp :global(svg) { color: #ffb6b9; }
  .ac { font: 700 16px var(--font-body); }
  .ac :global(svg) { color: #ffe4ab; }
  .expand { width: 44px; background: #ffffff12; }
  .summary button:hover { background: #ffffff24; }
  .status { display: grid; grid-template-columns: 1.15fr .85fr 1fr; gap: 5px; }
  .status button { background: var(--surface-2); color: var(--text-muted); min-width: 0; font-size: 13px; }
  .status button.available { color: var(--text); }
  .status button[aria-pressed=true] { border-color: var(--ink); background: var(--selected-bg); color: var(--ink); }
  .dot { width: 9px; height: 9px; border: 1.5px solid var(--text-muted); border-radius: 50%; flex: none; }
  .available .dot { background: var(--success); border-color: var(--success); }
  .sr-only { position: absolute; width: 1px; height: 1px; clip-path: inset(50%); overflow: hidden; }
  .commands { display: grid; grid-template-columns: 1fr auto 1.4fr; gap: 7px; }
  .commands button { border-color: var(--border); }
  .commands .advance { color: var(--accent-text); background: var(--ink); border-color: var(--ink); }
  .commands .advance:hover { background: var(--accent); }
  .log { min-width: 46px; }
  .undo:disabled { color: var(--text-muted); opacity: .7; }
  @media (min-width: 700px) {
    .dock { grid-template-columns: minmax(0,1.3fr) minmax(265px,1fr); align-items: center; padding: 12px; }
    .summary { grid-column: 1 / -1; }
  }
  @media (max-width: 699px) {
    .dock { padding-top: max(7px,env(safe-area-inset-top,0px)); }
    .commands { position: fixed; z-index: 26; bottom: var(--nav-height); left: 0; right: 0; padding: 8px 12px;
      background: var(--surface); border-top: 1px solid var(--border); box-shadow: 0 -3px 12px #0000000a; }
    .commands button { min-height: 46px; }
  }
  @media (max-width: 410px) {
    .summary { gap: 5px; padding-left: 9px; }
    .avatar { width: 32px; height: 32px; }
    .identity { gap: 6px; }
    .hp { font-size: 13px; }
    h2 { font-size: 17px; }
    .status button { gap: 4px; padding: 4px 2px; font-size: 12px; }
  }
  @media (max-width: 360px) {
    .avatar, .hp :global(svg) { display: none; }
    .status button { gap: 3px; }
    .hp { min-width: 68px; }
  }
  /* Keep the middle of short landscape screens free for actions. */
  @media (min-width: 560px) and (max-height: 480px) {
    .dock { grid-template-columns: minmax(0, 1fr) minmax(224px, .85fr); }
    .summary { grid-column: 1; padding-inline: 5px; gap: 5px; }
    .avatar { display: none; }
    .commands { grid-column: 2; grid-row: 1; position: static; padding: 0; gap: 4px; box-shadow: none; border: 0; }
    .commands button { font-size: 12px; gap: 3px; }
    .status { grid-column: 1 / -1; }
    .hp { min-width: 72px; font-size: 13px; }
    h2 { font-size: 16px; }
  }
  @media (max-height: 480px) {
    .summary { padding-block: 0; }
    .dock { gap: 4px; padding-block: 3px; }
  }
</style>
