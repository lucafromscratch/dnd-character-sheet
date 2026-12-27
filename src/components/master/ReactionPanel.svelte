<script>
  import { t } from '../../i18n/index.js'
  import { cellName } from '../../lib/battleGrid.js'
  import { formatMod } from '../../lib/dndCalc.js'
  import { pawn } from '../../lib/tableEffects.js'
  import DamageInfo from './DamageInfo.svelte'
  import { tick } from 'svelte'
  export let state
  export let ready
  export let submit
  export let me = null
  $: prompt = state.interrupt
  $: spirit = prompt?.trigger === 'spirit'
  $: trading = prompt?.trigger === 'gift'
  $: proposal = me ? me.giftOffer : prompt
  $: reactor = prompt && pawn(state, prompt.id)
  $: source = prompt && pawn(state, prompt.source)
  $: choices = me ? me.responseOptions : prompt?.options
  let banner
  $: if (prompt && choices?.length) tick().then(() => banner?.scrollIntoView({ block: 'nearest' }))
</script>

{#if prompt}
  <section class="reaction" bind:this={banner} aria-live="polite">
    <div class="title">
      {#if trading}
        <b>{$t('trade.title')} · {source.name} → {reactor.name}</b>
        {#if proposal?.gift}
          <strong>{proposal.gift.name} × {proposal.gift.amount}</strong>
          {#if proposal.gift.armor}
            <span>{$t('combat.armor_' + proposal.gift.armor.category)} · {$t('encounter.ac')}
              {proposal.gift.armor.ac.base ?? '+' + proposal.gift.armor.ac.bonus}</span>
            <small>{$t('outfit.receive')}</small>
          {/if}
          {#if proposal.gift.charges}<span>{$t('trade.charges')} {proposal.gift.charges}</span>{/if}
          {#if proposal.gift.value}<span>{proposal.gift.value} {$t('inventory.coin.gp')}</span>{/if}
          {#if proposal.exchange}<span>⇄ {proposal.exchange.name} × {proposal.exchange.amount}</span>{/if}
        {/if}
      {:else}
        <b>{reactor.name} · {$t(spirit ? 'returning.spirit' : 'turn.reaction')}</b>
        <span>{source.name} · {$t(spirit ? 'returning.call' : 'responses.trigger.' + prompt.trigger)}</span>
      {/if}
      {#if prompt.to != null}<strong>→ {cellName(state.grid, prompt.to)}</strong>{/if}
      {#if prompt.spell}<span>{prompt.spell}</span>{/if}
      {#if prompt.total != null}<span>{$t('encounter.hit')} {prompt.total}</span>{/if}
      {#if prompt.damage}<span>{prompt.damage} {$t('encounter.hp')}</span>{/if}
    </div>
    {#if choices?.length}
      <div class="buttons">
        {#each choices as choice, i}
          <button class="btn btn-accent" disabled={!ready} on:click={() => submit(i)}>
            {#if trading}
              {$t('trade.' + choice.key)}{choice.name ? ' ' + choice.name : ''}{choice.side ? ' · ' + $t('turn.hands.' + choice.side) : ''}
            {:else if choice.attack != null}
              {$t('responses.' + choice.key)} · {choice.name || $t('turn.unarmed')} {formatMod(choice.hit)} · {choice.damage}
            {:else}
              {choice.name || $t('responses.' + choice.key)}
            {/if}
            {#if choice.cost} · {choice.cost}{/if}
            {#if choice.die} · d{choice.die}{choice.free ? ' · ' + $t('responses.free') : ''}{/if}
          </button>
        {/each}
        <button class="btn" disabled={!ready} on:click={() => submit(-1)}>{$t(trading ? 'trade.decline' : spirit ? 'returning.refuse' : 'responses.pass')}</button>
      </div>
      {#if trading && (proposal?.exchange || choices.some(c => c.key === 'swap'))}
        <small>{$t('trade.cost')}</small>
      {/if}
    {:else}
      <small>{$t(trading ? 'trade.wait' : spirit ? 'returning.wait' : 'responses.waiting')} · {reactor.name}</small>
    {/if}
  </section>
{/if}
{#if state.reactionLog?.length}
  <div class="log" role="status">
    {#each state.reactionLog as row}
      <div><b>{row.actor}</b> · {row.name && !['opportunity','riposte'].includes(row.key) ? row.name : $t('responses.' + row.key)}
        {#if row.countered} · {$t('responses.countered')}{/if}
        {#if row.reduced != null} · −{row.reduced} {$t('dice.damage')}{/if}
        {#if row.save} · {$t('powers.save')} {$t('powers.stats.' + row.save.ability)} {row.save.total ?? '—'} ·
          {$t('powers.dc')} {row.save.dc} · {$t(row.save.success ? 'powers.success' : 'powers.failure')}{/if}
        {#if row.damage != null} · −{row.damage} {$t('encounter.hp')} <DamageInfo details={row.details}/>{/if}
      </div>
    {/each}
  </div>
{/if}

<style>
  .reaction { padding: 10px 12px; background: var(--selected-bg); border: 1px solid var(--accent);
    border-radius: var(--radius); display: grid; gap: 8px; font-size: 14px; overflow-wrap: anywhere; }
  .title, .buttons { display: flex; gap: 6px 12px; align-items: center; flex-wrap: wrap; }
  .title b { color: var(--accent); }
  .buttons .btn { font-size: 13px; letter-spacing: normal; white-space: normal; padding: 8px 11px; }
  .log { font-size: 13px; overflow-wrap: anywhere; max-height: 90px; overflow-y: auto; flex: none; }
</style>
