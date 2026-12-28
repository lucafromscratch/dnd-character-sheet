<script>
  import { t, format } from '../../i18n/index.js'
  import { combatRecovery, validRecoveryGroup } from '../../lib/combatSupplies.js'
  import Modal from '../ui/Modal.svelte'
  import RuleIcon from '../ui/RuleIcon.svelte'

  export let character
  export let confirm
  export let close
  export let resting = false

  const original = character
  const groups = combatRecovery(original)
  const available = groups.some(group => group.limit)
  let amounts = Object.fromEntries(groups.flatMap(group => group.rows.map(row => [row.ref, row.suggested])))
  $: valid = groups.every(group => validRecoveryGroup(group, amounts))
  $: any = Object.values(amounts).some(qty => qty > 0)
  $: title = $t(resting ? 'combat.finishRest' : 'turn.finish')
</script>

<Modal {title} stale={original !== character} on:close={close}>
  {#if resting}<p>{$t('turn.restEndsCombat')}</p>{/if}
  {#each groups as plan}
    {@const total = plan.rows.reduce((sum, row) => sum + (amounts[row.ref] ?? 0), 0)}
    {@const ok = validRecoveryGroup(plan, amounts)}
    {#if plan.limit}
      <h3><RuleIcon type={plan.weapons ? 'dagger' : 'hourglass'} /> {$t(plan.weapons ? 'turn.recoverWeapons' : 'turn.recoverAmmo')}</h3>
      <p>{$t(plan.weapons ? 'turn.weaponRecoveryRule' : 'turn.recoveryRule')}</p>
      {#if !plan.weapons}
        <div class="summary">
          <span>{format($t('turn.ammoUsed'), { n: plan.used })}</span>
          <strong>{format($t('turn.ammoLimit'), { n: plan.limit })}</strong>
        </div>
      {/if}
      {#each plan.rows as row (row.ref)}
        <label>
          <span>
            <strong>{row.name}</strong>
            <small>{format($t(plan.weapons ? 'turn.throwCount' : 'turn.ammoUsed'), { n: row.used })} · {$t('turn.inBag')} {row.current}
              {#if ok} → {row.current + amounts[row.ref]}{/if}
            </small>
          </span>
          <input type="number" inputmode="numeric" min="0" max={Math.min(plan.limit, row.used)} required
            aria-label={format($t('turn.ammoQuantity'), { name: row.name })} bind:value={amounts[row.ref]} />
        </label>
      {/each}
      <p role="status" class:invalid={!ok}>
        {#if ok}{format($t('turn.ammoResult'), { count: total, lost: plan.used - total })}
        {:else}{format($t(plan.weapons ? 'turn.weaponRecoveryError' : 'turn.ammoError'), { n: plan.limit })}{/if}
      </p>
    {:else}
      <p>{plan.rows[0].name} ×1 · {$t('turn.noRecovery')}</p>
    {/if}
  {/each}
  <div class="modal-actions">
    <button class="btn" on:click={close}>{$t('common.cancel')}</button>
    {#if available}
      <button class="btn" on:click={() => confirm()}>{$t(resting ? 'turn.skipAndRest' : 'turn.skipAndFinish')}</button>
      <button class="btn btn-accent" disabled={!valid || !any} on:click={() => confirm(amounts)}>
        {$t(resting ? 'turn.recoverAndRest' : 'turn.recoverAndFinish')}
      </button>
    {:else}
      <button class="btn btn-accent" on:click={() => confirm()}>{title}</button>
    {/if}
  </div>
</Modal>

<style>
  h3, .summary, label { display: flex; align-items: center; gap: 10px; }
  h3 { margin: 0; color: var(--ink); font: 700 17px/1.35 var(--font-title); }
  p, small { color: var(--text-muted); line-height: 1.5; }
  p { font-size: 14px; margin: 8px 0 12px; }
  .summary, label { font-size: 14px; justify-content: space-between; font-variant-numeric: tabular-nums; }
  .summary { background: var(--selected-bg); color: var(--ink); padding: 10px 12px; border-radius: var(--radius); flex-wrap: wrap; }
  label { padding: 12px 0; border-bottom: 1px solid var(--border); }
  small { display: block; margin-top: 3px; font-size: 13px; }
  input { width: 76px; min-height: 44px; font-size: 16px; text-align: center; }
  .invalid { color: var(--danger); }
  .btn { min-height: 44px; letter-spacing: normal; }
  button:disabled { opacity: .5; cursor: not-allowed; }
  @media (max-width: 550px) {
    .modal-actions { display: grid; grid-template-columns: 1fr; }
  }
</style>
