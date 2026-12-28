<script>
  import { wholePoints } from '../ui/wholePoints.js'
  import { useDice } from '../../stores/dice.js'
  import { character } from '../../stores/character.js'
  import { attackInTurn, spellAttack } from '../../lib/rollRules.js'
  import { rollDie } from '../../lib/dice.js'
  import SourceBadges from '../ui/SourceBadges.svelte'
  import Modal from '../ui/Modal.svelte'
  import GroundPosition from '../ui/GroundPosition.svelte'
  import GroundDirection from '../ui/GroundDirection.svelte'
  import { straightRoute } from '../../lib/battleGrid.js'
  import { offset } from '../../lib/combatGround.js'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import { t, format } from '../../i18n/index.js'
  import { formatMod } from '../../lib/dndCalc.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { distanceToFeet, feetToDistanceNumber, formatDistance } from '../../lib/distance.js'
  import { requiresConcentration } from '../../lib/concentration.js'

  const openDice = useDice()

  export let concentration
  export let preview = false
  export let option
  export let title
  export let view
  export let apply
  export let close
  export let initialWeapon = ''
  export let initialHand
  export let aim = null

  const { id } = option
  const original = $character
  const fixedWeapon = initialWeapon || (option.weapons?.length === 1 && !option.unarmed ? option.weapons[0].id : '')
  let weapon = fixedWeapon
  let throwing = aim?.mode === 'throw'
  let useBoth = false
  let chosenHand
  let landingFeet
  let direction = 'n'
  const groundId = option.pickup?.location.source.groundId
  let relentless = option.relentless && !view.pools[option.pool].remaining
  $: die = relentless ? 8 : option.die
  const distance = n => formatDistance(n, $distanceUnit)
  let trigger = ''
  let response = ''
  let roll
  let ally = false
  let amount = 1
  let remaining = feetToDistanceNumber(view.move.remaining, $distanceUnit)
  $: feet = Math.round(distanceToFeet(remaining, $distanceUnit))
  $: chosen = option.weapons?.find(w => w.id === weapon)
  $: throwable = option.allowThrow && chosen?.throwing
  $: thrown = throwable && (!chosen.melee || throwing)
  $: twoHands = !!(chosen?.versatile && !thrown && useBoth)
  $: supply = thrown ? throwable : option.supply ?? chosen?.supply
  $: swapOnMap = id === 'swap' && $character.combat?.grid
  $: swapRoute = swapOnMap && straightRoute(swapOnMap, offset(5, direction), view.move)
  $: valid = (!option.weapons || chosen || (option.unarmed && weapon === 'unarmed'))
    && (!swapOnMap || (swapRoute && swapRoute.cost <= view.move.remaining))
    && (!thrown || aim || landingFeet != null)
    && (!die || (Number.isInteger(roll) && roll >= 1 && roll <= die))
    && (!option.potion || roll == null || (Number.isInteger(roll) && roll >= 4 && roll <= 10))
  let attackResult
  let damageResult
  $: selectedAttack = chosen || weapon === 'unarmed'
    ? attackInTurn($character, chosen, option, thrown, twoHands) : null
  $: resetResults(weapon, thrown, twoHands, chosenHand)
  function resetResults() {
    attackResult = damageResult = null
  }
  function attackRoll() {
    const request = option.spell ? spellAttack($character, option.spell) : selectedAttack
    openDice({ name: $t('turn.unarmed'), ...request,
      ...(aim && { longRange: aim.long, near: aim.feet <= 5 }),
      onResult: result => {
      attackResult = result
      damageResult = null
    } })
  }
  function damageRoll(confirm = false) {
    const request = option.spell ? { kind: 'spell', spell: option.spell, name: option.spell.name }
      : { name: $t('turn.unarmed'), ...selectedAttack, kind: 'damage', type: chosen?.damageType }
    openDice({ ...request, critical: attackResult?.critical || attackResult?.criticalOnHit,
      confirmLabel: confirm ? $t('dice.confirmHit') : undefined,
      skip: confirm ? () => submit({ hit: true }) : undefined,
      onResult: result => {
        damageResult = result
        if (confirm) submit({ hit: true })
      },
    })
  }
  function logRoll(label, result) {
    if (!result) return ''
    return [label, result.formula, result.mode !== 'normal' && $t('dice.' + result.mode),
      result.calculation + (result.clamped ? ' → ' : ' = ') + result.total, result.critical && $t('dice.critical')].filter(Boolean).join(' · ')
  }
  $: hint = $t('turn.hints.' + id)
  const submit = (data = {}) => original === $character && apply(id, { weapon, hand: initialHand ?? chosenHand, twoHands,
    landingFeet: thrown ? landingFeet : undefined, direction, groundId,
    mode: throwable ? (thrown ? 'throw' : 'melee') : undefined,
    attackRoll: logRoll($t(option.spell ? 'dice.spellAttack' : 'dice.attack'), attackResult),
    damageRoll: logRoll($t(option.spell ? 'dice.spell' : 'dice.damage'), damageResult),
    relentless, roll, ally, trigger, response, feet, amount, ...data })
</script>

<Modal {title} stale={original !== $character} on:close={close}>
  <div class="prompt">
    {#if aim}
      <strong class="supply">{$t('turn.map.target')} {aim.name} · {distance(aim.feet)}
        · {$t(aim.mode === 'ranged' ? 'turn.map.ranged' : 'turn.' + aim.mode)}
        {#if aim.long} · {$t('dice.longRange')}{/if}
      </strong>
    {/if}
    {#if preview}
      <p>{$t('dice.preview')}</p>
    {:else if hint !== 'turn.hints.' + id}
      <p>{format(hint, { step: distance(5), level: option.level, speed: distance(view.move.speed) })}</p>
    {:else if option.description}
      <p>{formatDistance(option.description, $distanceUnit)}</p>
    {/if}
    {#if option.dc}<strong>{format($t('turn.saveDC'), { dc: option.dc })}</strong>{/if}
    {#if option.damage != null}<strong>{$t('attacks.damage')} · {option.damage}</strong>{/if}
    {#if option.weapons}
      {#each option.weapons.filter(w => !initialWeapon || w.id === initialWeapon) as w}
        {@const baseDamage = option.mastery === 'cleave' ? w.cleaveDamage : ['light', 'nick'].includes(id) ? w.extraDamage : w.damage}
        {@const damage = baseDamage + (thrown && weapon === w.id ? w.throwing.bonus : 0)}
        <button class="btn weapon keep-label" class:selected={weapon === w.id} disabled={!!fixedWeapon}
          aria-pressed={weapon === w.id} on:click={() => { weapon = w.id; throwing = false; useBoth = false; chosenHand = undefined }}>
          <RuleIcon type={w.icon} />
          <span>{w.name} <SourceBadges reference={w.reference} />{#if w.mastery}<small>{w.mastery}</small>{/if}
            {#if !chosen && w.supply}<small>{w.supply.name} ×{w.supply.remaining}</small>{/if}
          </span>
          <strong>{formatMod(w.hit)} · {twoHands && weapon === w.id ? w.versatile : w.dice}{damage ? formatMod(damage) : ''}<small>{w.damageType || ''}</small></strong>
        </button>
      {/each}
      {#if option.unarmed && (!initialWeapon || initialWeapon === 'unarmed')}
        <button class="btn" class:selected={weapon === 'unarmed'} disabled={!!fixedWeapon} aria-pressed={weapon === 'unarmed'}
          on:click={() => weapon = 'unarmed'}>{$t('turn.unarmed')}</button>
      {/if}
      {#if option.sentinel}<p>{$t('turn.stop')}</p>{/if}
    {/if}
    {#if throwable}
      {#if chosen.melee && !aim}
        <div class="pair">
          <button class="btn keep-label" class:selected={!thrown} aria-pressed={!thrown} on:click={() => throwing = false}>
            <RuleIcon type="sword" /> {$t('turn.melee')}
          </button>
          <button class="btn keep-label" class:selected={thrown} aria-pressed={!!thrown} on:click={() => throwing = true}>
            <RuleIcon type="target" /> {$t('turn.throw')}
          </button>
        </div>
      {/if}
      {#if thrown}
        <p>{$t('turn.throw')}{#if throwable.range} · {$t('attacks.range')} {formatDistance(throwable.range, $distanceUnit)}{/if}
          {#if throwable.bonus} · {$t('attacks.damage')} +{throwable.bonus}{/if}</p>
        {#if throwable.standalone}<p>{$t('turn.trackThrow')}</p>{/if}
        {#if aim}<p>{format($t('turn.map.lands'), { cell: aim.name })}</p>
        {:else if !preview}<GroundPosition bind:feet={landingFeet} bind:direction />{/if}
      {/if}
    {/if}
    {#if id === 'swap' && (swapOnMap || view.ground.length)}
      <GroundDirection bind:direction movement />
      {#if swapOnMap}
        <p>{!swapRoute ? $t('turn.map.blocked') : swapRoute.cost > view.move.remaining
          ? $t('turn.reasons.noMove') : format($t('turn.cost'), { distance: distance(swapRoute.cost) })}</p>
      {/if}
    {/if}
    {#if chosen?.held.length > 1 && !['light', 'nick'].includes(id)}
      <div class="pair">
        {#each chosen.held as side}
          <button class="btn keep-label" class:selected={(chosenHand ?? chosen.held[0]) === side}
            aria-pressed={(chosenHand ?? chosen.held[0]) === side} on:click={() => chosenHand = side}>
            {$t('turn.hands.' + side)}
          </button>
        {/each}
      </div>
    {/if}
    {#if chosen?.versatile && !thrown}
      <label class="ally"><input type="checkbox" bind:checked={useBoth} />
        {$t('turn.hands.both')} · {chosen.versatile}</label>
    {/if}
    {#if supply && !preview}
      <strong class="supply" aria-live="polite">
        {thrown ? $t('inventory.equipped') : supply.name || $t(supply.charges ? 'turn.kitUses' : 'turn.inBag')} · {supply.remaining} → {supply.remaining - 1}
      </strong>
    {/if}
    {#if selectedAttack || option.spell}
      <div class="pair rolls">
        {#if selectedAttack || spellAttack($character, option.spell)}
          <button type="button" class="btn keep-label" aria-haspopup="dialog" on:click={attackRoll}>
            <RuleIcon type="dice" size={18} /> {$t(option.spell ? 'dice.spellAttack' : 'dice.attack')}
            {#if attackResult}<b>{attackResult.total}</b>{/if}
          </button>
        {/if}
        <button type="button" class="btn keep-label" aria-haspopup="dialog" on:click={() => damageRoll()}>
          <RuleIcon type="dice" size={18} /> {$t(option.spell ? 'dice.spell' : 'dice.damage')}
          {#if damageResult}<b>{damageResult.total}</b>{/if}
        </button>
      </div>
      {#if attackResult?.critical}<strong>{$t('dice.critical')}</strong>
      {:else if attackResult?.natural === 1}<strong>{$t('dice.miss')}</strong>{/if}
    {/if}
    {#if preview}
      <button class="btn" on:click={close}>{$t('common.close')}</button>
    {:else if option.operation}
      <p>{$t(option.handItem?.shield ? 'turn.hands.shield' : 'turn.pickupAction')}</p>
      {#if option.pickup}
        <strong class="supply">{$t('turn.inBag')} · {option.pickup.current} → {option.pickup.current + 1}</strong>
      {/if}
      {#if option.canStartAttack}
        <button class="btn btn-accent keep-label" on:click={() => submit({ payment: 'attack' })}>
          {$t('turn.pickupAttack')} · {format($t('turn.attacks'), { n: view.attackCount })}
        </button>
      {/if}
      <button class="btn keep-label" on:click={() => submit({ payment: 'use' })}>
        {$t('turn.names.use')} · {title}
      </button>
    {:else if option.spell}
      <p>{option.spell.castingTime} · {formatDistance(option.spell.range, $distanceUnit)}</p>
      {#if requiresConcentration(option.spell)}
        <strong>{concentration ? format($t('turn.replaceFocus'), { name: concentration.name }) : $t('turn.needsFocus')}</strong>
      {/if}
      {#each option.ways as payment}
        <button class="btn" on:click={() => submit({ payment: payment.key })}>
          {#if payment.key === 'free'}{$t('turn.freeCasts')}
          {:else if payment.key === 'cantrip'}{$t('turn.cast')}
          {:else}{payment.key === 'pact' ? $t('spells.pact') : $t('spells.slots')} · {payment.level}°{/if}
        </button>
      {/each}
    {:else if id === 'ready'}
      <label>{$t('turn.trigger')}<input maxlength="120" bind:value={trigger} placeholder={$t('turn.triggerExample')} /></label>
      <label>{$t('turn.response')}<input maxlength="120" bind:value={response} placeholder={$t('turn.responseExample')} /></label>
      <button class="btn btn-accent" disabled={!trigger.trim() || !response.trim()} on:click={() => submit()}>{title}</button>
    {:else if id === 'correct'}
      <label>{$t('turn.remaining')} ({$distanceUnit})
        <input type="number" step="any" min="0" max={feetToDistanceNumber(view.move.total, $distanceUnit)} bind:value={remaining} />
      </label>
      <button class="btn btn-accent" disabled={remaining == null || remaining < 0 || feet > view.move.total}
        on:click={() => submit()}>{format($t('turn.set'), { value: distance(feet) })}</button>
    {:else}
      {#if option.relentless}
        <label class="ally"><input type="checkbox" disabled={!view.pools[option.pool].remaining} bind:checked={relentless} />
          {$t('turn.relentless')}</label>
      {/if}
      {#if die}
        <div class="pair">
          <label>{format($t('levelUp.hpRollValue'), { die })}
            <input use:wholePoints={'roll'} type="number" min="1" max={die} inputmode="numeric" bind:value={roll} />
          </label>
          <button class="btn keep-label" on:click={() => roll = rollDie(die)}>
            <RuleIcon type="gem" /> {format($t('turn.roll'), { die })}
          </button>
        </div>
        {#if valid && id === 'second_wind'}
          <strong>{format($t('turn.heal'), { total: roll + option.level })}</strong>
        {/if}
      {/if}
      {#if id === 'lay_on_hands'}
        <label>{$t('combat.hp')}<input use:wholePoints type="number" min="1" max={view.pools[option.pool].remaining} inputmode="numeric" bind:value={amount} /></label>
      {/if}
      {#if option.potion}
        <div class="pair">
          <label>{$t('turn.potionRoll')}
            <input use:wholePoints={'roll'} type="number" min="4" max="10" inputmode="numeric" placeholder="4–10" bind:value={roll} />
          </label>
          <button class="btn keep-label" on:click={() => roll = rollDie(4) + rollDie(4) + 2}><RuleIcon type="gem" /> 2d4 + 2</button>
        </div>
        <p>{$t('turn.potionHint')}</p>
      {/if}
      {#if id === 'swap' || id === 'lay_on_hands' || option.potion}
        <label class="ally"><input type="checkbox" bind:checked={ally} /> {$t('turn.ally')}</label>
      {/if}
      {#if option.weapons || id === 'precision_attack'}
        {#if id === 'precision_attack'}<p>{$t('turn.afterPrecision')}</p>{/if}
        <div class="pair">
          <button class="btn" disabled={!valid} on:click={() => submit({ hit: false })}>{$t('turn.miss')}</button>
          <button class="btn btn-accent" disabled={!valid} on:click={() => selectedAttack && !damageResult ? damageRoll(true) : submit({ hit: true })}>{$t('turn.hit')}</button>
        </div>
      {:else if id === 'tactical_mind'}
        <div class="pair">
          <button class="btn" disabled={!valid} on:click={() => submit({ success: false })}>{$t('turn.failed')}</button>
          <button class="btn btn-accent" disabled={!valid} on:click={() => submit({ success: true })}>{$t('turn.passed')}</button>
        </div>
      {:else}
        <button class="btn btn-accent" disabled={!valid || (id === 'lay_on_hands' && (!Number.isInteger(amount) || amount < 1 || amount > view.pools[option.pool].remaining))}
          on:click={() => submit()}>{title}</button>
      {/if}
    {/if}
  </div>
</Modal>

<style>
  .prompt, label { display: grid; min-width: 0; gap: 12px; }
  .prompt { grid-template-columns: minmax(0, 1fr); }
  p { margin: 0; font-size: 14px; line-height: 1.5; color: var(--text-muted); }
  .rolls button { flex-wrap: wrap; min-width: 0; height: 100%; padding-inline: 5px; }
  .rolls b { font-size: 19px; }
  .pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; align-items: end; }
  label { font-size: 14px; gap: 6px; }
  input { min-width: 0; min-height: 44px; font-size: 16px; }
  .ally { display: flex; align-items: center; }
  button.btn { min-height: 44px; }
  .selected { color: var(--ink); background: var(--selected-bg); border-color: var(--ink); }
  .supply { color: var(--ink); font-size: 14px; font-variant-numeric: tabular-nums; }
  .weapon { text-align: left; gap: 10px; }
  .weapon span { flex: 1; }
  .weapon strong { font-variant-numeric: tabular-nums; white-space: nowrap; }
  small { display: block; color: var(--text-muted); margin-top: 3px; }
  button:disabled { opacity: .55; cursor: default; }
  button.selected:disabled { opacity: 1; }
</style>
