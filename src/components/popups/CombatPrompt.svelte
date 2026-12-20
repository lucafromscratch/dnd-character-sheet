<script>
  import SourceBadges from '../ui/SourceBadges.svelte'
  import Modal from '../ui/Modal.svelte'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import { t, format } from '../../i18n/index.js'
  import { formatMod } from '../../lib/dndCalc.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { distanceToFeet, feetToDistanceNumber, formatDistance } from '../../lib/distance.js'

  export let option
  export let title
  export let view
  export let apply
  export let close

  const { id, die } = option
  const distance = n => formatDistance(n, $distanceUnit)
  let trigger = ''
  let response = ''
  let roll
  let ally = false
  let amount = 1
  let remaining = feetToDistanceNumber(view.move.remaining, $distanceUnit)
  $: feet = Math.round(distanceToFeet(remaining, $distanceUnit))
  $: valid = !die || (Number.isInteger(roll) && roll >= 1 && roll <= die)
  $: hint = $t('turn.hints.' + id)
  const submit = (data = {}) => apply(id, { roll, ally, trigger, response, feet, amount, ...data })
</script>

<Modal {title} on:close={close}>
  <div class="prompt">
    {#if hint !== 'turn.hints.' + id}
      <p>{format(hint, { step: distance(5), level: option.level, speed: distance(view.move.speed) })}</p>
    {/if}
    {#if option.weapons}
      {#each option.weapons as w}
        {@const damage = id === 'attack' ? w.damage : w.extraDamage}
        <button class="btn weapon keep-label" on:click={() => submit({ weapon: w.id })}>
          <RuleIcon type={w.melee ? 'sword' : 'bow'} />
          <span>{w.name} <SourceBadges reference={w.reference} />{#if w.mastery}<small>{w.mastery}</small>{/if}</span>
          <strong>{formatMod(w.hit)} · {w.dice}{damage ? formatMod(damage) : ''}</strong>
        </button>
      {/each}
      {#if id === 'attack'}
        <button class="btn" on:click={() => submit({ weapon: 'unarmed' })}>{$t('turn.unarmed')}</button>
      {/if}
    {:else if option.spell}
      <p>{option.spell.castingTime} · {formatDistance(option.spell.range, $distanceUnit)}</p>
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
    {:else if option.sentinel}
      <p>{$t('turn.stop')}</p>
      <div class="pair">
        <button class="btn" on:click={() => submit({ hit: false })}>{$t('turn.miss')}</button>
        <button class="btn btn-accent" on:click={() => submit({ hit: true })}>{$t('turn.hit')}</button>
      </div>
    {:else}
      {#if die}
        <div class="pair">
          <label>{format($t('levelUp.hpRollValue'), { die })}
            <input type="number" min="1" max={die} inputmode="numeric" bind:value={roll} />
          </label>
          <button class="btn keep-label" on:click={() => roll = Math.floor(Math.random() * die) + 1}>
            <RuleIcon type="gem" /> {format($t('turn.roll'), { die })}
          </button>
        </div>
        {#if valid && id === 'second_wind'}
          <strong>{format($t('turn.heal'), { total: roll + option.level })}</strong>
        {/if}
      {/if}
      {#if id === 'lay_on_hands'}
        <label>{$t('combat.hp')}<input type="number" min="1" max={view.pools[option.pool].remaining} inputmode="numeric" bind:value={amount} /></label>
      {/if}
      {#if id === 'swap' || id === 'lay_on_hands'}
        <label class="ally"><input type="checkbox" bind:checked={ally} /> {$t('turn.ally')}</label>
      {/if}
      {#if id === 'tactical_mind'}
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
  .pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; align-items: end; }
  label { font-size: 14px; gap: 6px; }
  input { min-width: 0; min-height: 44px; font-size: 16px; }
  .ally { display: flex; align-items: center; }
  button.btn { min-height: 44px; }
  .weapon { text-align: left; gap: 10px; }
  .weapon span { flex: 1; }
  .weapon strong { font-variant-numeric: tabular-nums; white-space: nowrap; }
  small { display: block; color: var(--text-muted); margin-top: 3px; }
  button:disabled { opacity: .55; cursor: default; }
</style>
