<script>
  import { wholePoints } from './ui/wholePoints.js'
  import RuleIcon from './ui/RuleIcon.svelte'
  import { useDice } from '../stores/dice.js'
  import { onDestroy } from 'svelte'
  import { character, updateCharacter } from '../stores/character.js'
  import { lifeState, resolveDeathSave, setHitPoints, setMaxHitPoints, stabilize, takeDamage } from '../lib/health.js'
  import { concentrationDC, resolveConcentration } from '../lib/concentration.js'
  import { t, format } from '../i18n/index.js'
  import DeathScene from './DeathScene.svelte'
  import Modal from './ui/Modal.svelte'
  import HpBar from './ui/HpBar.svelte'
  import Toggle from './ui/Toggle.svelte'

  const openDice = useDice()

  export let compact = false
  export let navHeight
  export let inScene = false
  export let onHome
  let checking = false
  let dismissed = false
  let editing = false
  let editingSheet
  let maximum
  let amount
  let critical = false
  let notice = ''
  let timer
  let history = []
  let expected
  $: c = $character
  $: state = c && lifeState(c)
  $: inScene = state === 'dying' || (state === 'dead' && !dismissed)
  $: valid = Number.isSafeInteger(amount) && amount >= 0
  $: if (c && expected && fingerprint(c) !== expected) {
    // Un riposo o un avanzamento non devono essere annullati da un vecchio tiro.
    history = []
    expected = undefined
    notice = ''
  }

  const fingerprint = ({ hp, deathSaves }) => JSON.stringify([hp, deathSaves])
  onDestroy(() => clearTimeout(timer))

  export function openHp() {
    editingSheet = c
    maximum = c.hp.max
    amount = state === 'dead' ? 1 : undefined
    critical = false
    notice = ''
    editing = true
  }

  export function openCheck() {
    if (c.concentration?.checks.length) checking = true
  }

  function confirmCheck(maintained) {
    const patch = resolveConcentration(c.concentration, maintained)
    if (!patch) return
    checking = !!patch.concentration?.checks.length
    updateCharacter(patch, c)
  }

  function report(message) {
    clearTimeout(timer)
    notice = message
    timer = setTimeout(() => notice = '', 5000)
  }

  function apply(patch, message = '') {
    editing = false
    const next = fingerprint({ ...c, ...patch })
    if (next === fingerprint(c)) return
    const previous = { hp: c.hp, deathSaves: c.deathSaves }
    const focus = 'concentration' in patch ? { before: c.concentration, after: patch.concentration } : null
    history = [...history.slice(-9), { previous, focus }]
    expected = next
    dismissed = false
    updateCharacter(patch, c)
    report(message)
  }

  function applyEdit(patch, message) {
    if (editing && editingSheet === c) apply(patch, message)
  }

  function undo() {
    if (!history.length) return
    const { previous, focus } = history.at(-1)
    // A later spell or a resolved check is independent of this HP correction.
    const restore = focus && JSON.stringify(c.concentration) === JSON.stringify(focus.after)
    checking = false
    history = history.slice(0, -1)
    expected = fingerprint(previous)
    editing = false
    dismissed = false
    updateCharacter(restore ? { ...previous, concentration: focus.before } : previous, c)
    report($t('combat.undone'))
  }

  function hurt() {
    if (editingSheet !== c) return
    const patch = takeDamage(c, amount, critical)
    if (!patch.hp) return
    const temp = c.hp.temp - patch.hp.temp
    const current = c.hp.current - patch.hp.current
    let message = format($t('combat.currentDamageTaken'), { amount: current })
    if (temp) message = current ? format($t('combat.damageSplit'), { temp, current }) : format($t('combat.tempDamageAbsorbed'), { amount: temp })
    if (c.hp.current === 0) message = format($t('combat.deathSaveDamage'), { count: critical ? 2 : 1 })
    applyEdit(patch, message)
    checking = !!patch.concentration?.checks.length
  }

  function resolve(roll, total = roll, survivor = false) {
    const message = roll === 20 ? $t('combat.naturalTwenty') : roll === 1 ? $t('combat.naturalOne')
      : $t(survivor || total >= 10 ? 'combat.success' : 'combat.failure')
    const patch = resolveDeathSave(c, roll, total, survivor)
    apply(patch, patch.deathSaves?.stable ? $t('combat.stabilized') : message)
  }

  function focusAmount(node) {
    node.focus({ preventScroll: true })
    node.select()
  }
</script>

{#if c && inScene}
  <DeathScene {state} {notice} {resolve} {undo} canUndo={history.length > 0} {onHome}
    onStable={() => apply(stabilize(), $t('combat.stabilized'))} onHp={openHp}
    onDismiss={() => { dismissed = true; notice = '' }} />
{:else if notice && !checking}
  <div class="feedback no-print" class:compact style:--nav-height={navHeight + 'px'} role="status">{notice}
    {#if history.length}<button type="button" on:click={undo}>{$t('combat.undo')}</button>{/if}
  </div>
{/if}

{#if checking && c?.concentration?.checks.length && !inScene}
  {@const effect = c.concentration}
  {@const damage = effect.checks[0]}
  <Modal title={$t('turn.focus')} on:close={() => checking = false}>
    <strong>{effect.name}</strong>
    <p>{format($t('turn.checkDamage'), { damage })}</p>
    <p class="dc">{format($t('turn.saveDC'), { dc: concentrationDC(damage) })}</p>
    {#if effect.checks.length > 1}<p>{format($t('turn.checksLeft'), { count: effect.checks.length })}</p>{/if}
    <button class="btn keep-label" aria-haspopup="dialog"
      on:click={() => openDice({ kind: 'save', ability: 'con', concentration: true, name: $t('turn.focus'), dc: concentrationDC(damage) })}>
      <RuleIcon type="dice" /> {$t('dice.save')} · {$t('turn.focus')}
    </button>
    <div class="checks">
      <button class="btn loss" on:click={() => confirmCheck(false)}>{$t('turn.lost')}</button>
      <button class="btn btn-accent" on:click={() => confirmCheck(true)}>{$t('turn.maintained')}</button>
      <button class="btn quiet" on:click={() => checking = false}>{$t('turn.later')}</button>
    </div>
  </Modal>
{/if}

{#if editing && c}
  <Modal stale={editingSheet !== c} title={$t(state === 'dead' ? 'combat.revive' : 'combat.hp')} on:close={() => editing = false}>
    <div class="summary">
      <strong>{c.hp.current} / {c.hp.max} {$t('combat.hpShort')}</strong>
      <span>{$t('combat.temp')} +{c.hp.temp}</span>
    </div>
    <HpBar hp={c.hp} />
    <label for="hp-amount">{$t(state === 'dead' ? 'combat.reviveHint' : 'combat.hpAmountPrompt')}</label>
    <input use:wholePoints id="hp-amount" type="number" inputmode="numeric" min="0" step="1" placeholder="0" bind:value={amount} use:focusAmount />
    {#if state === 'dead'}
      <button type="button" class="btn btn-accent fill" disabled={!valid || amount < 1 || amount > c.hp.max}
        on:click={() => applyEdit(setHitPoints(c, amount))}>{$t('combat.revive')}</button>
      <button type="button" class="btn quiet fill" on:click={() => { dismissed = false; editing = false }}>{$t('combat.showDeath')}</button>
    {:else}
      {#if c.hp.current === 0}
        <Toggle bind:checked={critical}>{$t('combat.criticalHit')}</Toggle>
      {/if}
      <div class="hp-actions">
        <button type="button" class="btn loss" disabled={!valid || amount === 0} on:click={hurt}>− {$t('combat.hurt')}</button>
        <button type="button" class="btn heal" disabled={!valid || amount === 0 || c.hp.current >= c.hp.max}
          on:click={() => applyEdit(setHitPoints(c, c.hp.current + amount))}>+ {$t('combat.cure')}</button>
        <button type="button" class="btn temporary" disabled={!valid}
          on:click={() => applyEdit({ hp: { ...c.hp, temp: amount } })}>{$t('combat.setTemp')}</button>
      </div>
    {/if}
    <div class="meta-actions">
      {#if state !== 'dead'}
        <button type="button" class="btn quiet" disabled={!valid || amount > c.hp.max}
          on:click={() => applyEdit(setHitPoints(c, amount))}>{$t('combat.setHp')}</button>
      {/if}
      {#if history.length}
        <button type="button" class="btn quiet" on:click={undo}>↶ {$t('combat.undoLast')}</button>
      {/if}
    </div>
    {#if state === 'alive'}
      <details>
        <summary>{$t('combat.editMax')}</summary>
        <label for="hp-max">{$t('combat.maxHint')}</label>
        <input use:wholePoints id="hp-max" type="number" min="1" step="1" inputmode="numeric" bind:value={maximum} />
        <button type="button" class="btn fill" disabled={!Number.isSafeInteger(maximum) || maximum < 1 || maximum === c.hp.max}
          on:click={() => applyEdit(setMaxHitPoints(c, maximum))}>{$t('sheet.save')}</button>
      </details>
    {/if}
  </Modal>
{/if}

<style>
  .dc { font-weight: 700; color: var(--ink, var(--text)); }
  .checks { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .checks .quiet { grid-column: 1 / -1; }
  @media (max-width: 559px), (max-width: 699px) and (min-height: 481px) {
    .feedback.compact { bottom: calc(var(--nav-height) + 72px); }
  }
  details { margin-top: 10px; }
  summary { cursor: pointer; color: var(--text-muted); padding: 8px; font-size: 13px; }
  .summary, .meta-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 8px; }
  .summary span, label { color: var(--text-muted); font: 14px/1.45 var(--font-body); }
  label { display: block; margin: 20px 0 6px; }
  input { width: 100%; font-size: 26px; font-weight: 650; text-align: center; margin-bottom: 12px; }
  .hp-actions { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 8px; margin-top: 6px; }
  .btn { min-height: 46px; padding: 8px; letter-spacing: 0; }
  .btn:disabled { opacity: .5; cursor: not-allowed; }
  .heal, .loss { color: color-mix(in srgb, var(--tone) 75%, var(--text)); background: color-mix(in srgb, var(--tone) 10%, var(--surface)); border-color: color-mix(in srgb, var(--tone) 42%, var(--surface)); font-size: 15px; }
  .heal { --tone: var(--success); }
  .loss { --tone: var(--danger); }
  .heal:enabled:hover, .loss:enabled:hover { border-color: var(--tone); }
  .meta-actions { margin: 12px 0 0; padding-top: 6px; border-top: 1px solid var(--border); }
  .meta-actions:empty { display: none; }
  .quiet { background: transparent; border: 0; color: var(--text-muted); }
  .feedback { position: fixed; bottom: calc(80px + env(safe-area-inset-bottom, 0px)); left: 50%; transform: translateX(-50%); z-index: 45;
    display: flex; align-items: center; gap: 8px; width: max-content; max-width: 94%; padding: 4px 12px; border-radius: var(--radius);
    background: var(--text); color: var(--surface); box-shadow: var(--shadow); font-size: 14px; }
  .feedback button { padding: 6px; background: none; border: none; color: inherit; text-decoration: underline; font: inherit; min-height: 42px; cursor: pointer; }
  @media (min-width: 900px) { .feedback { bottom: 20px; } }
  @media (max-width: 480px) {
    .hp-actions { grid-template-columns: 1fr 1fr; }
    .temporary { grid-column: 1 / -1; }
    .meta-actions { justify-content: center; }
  }
</style>
