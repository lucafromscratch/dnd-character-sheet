<script>
  import { t, format } from '../../i18n/index.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { pickupReach } from '../../lib/combatGround.js'
  import GroundPosition from '../ui/GroundPosition.svelte'
  import Modal from '../ui/Modal.svelte'
  import RuleIcon from '../ui/RuleIcon.svelte'

  export let view
  export let turn
  export let apply
  export let select
  export let relocate = null
  let editing
  let direction
  let feet

  function edit(location) {
    if (relocate) return relocate(location)
    feet = location.distance ?? undefined
    direction = location.direction || 'n'
    editing = location
  }

  function save() {
    // The displayed bearing is rounded to eight directions. Preserve the
    // exact coordinates if the user reopens the editor and changes nothing.
    if (feet !== editing.distance || direction !== (editing.direction || 'n')) {
      apply('locate', { groundId: editing.source.groundId, feet, direction })
    }
    editing = null
  }
</script>

<section class="ground" aria-label={$t('turn.ground.title')}>
  <h3><RuleIcon type="target" size={16} /> {$t('turn.ground.title')}
    <small>{format($t('turn.ground.reach'), { distance: formatDistance(pickupReach, $distanceUnit) })}</small>
  </h3>
  {#each view.ground as item, index (item.source.groundId)}
    {@const pickup = item.pickupId && view.options.find(o => o.id === item.pickupId)}
    {@const name = item.name || $t('common.unnamed')}
    {@const partial = item.feet < item.needed}
    {@const distance = item.distance == null ? $t('turn.ground.unknown') : formatDistance(item.distance, $distanceUnit)}
    {@const description = 'weapon-position-' + index}
    <div class="location">
      <button class="edit" type="button" disabled={relocate && turn.waiting} on:click={() => edit(item)}
        aria-label={$t('turn.names.locate') + ' · ' + name} aria-describedby={description}>
        <span><strong>{name}{item.source.used > 1 ? ' ×' + item.source.used : ''}</strong>
          <small id={description}>{distance}{item.direction ? ' · ' + $t('turn.ground.' + item.direction) : ''}</small>
        </span>
        <RuleIcon type="edit" size={14} />
      </button>
      {#if item.distance == null}
        <button class="btn keep-label" disabled={relocate && turn.waiting} on:click={() => edit(item)}>{$t('turn.ground.set')}</button>
      {:else if pickup}
        <button class="btn keep-label" aria-describedby={description} disabled={!!pickup.reason} on:click={() => select(pickup)}>
          <span>{$t('turn.names.pickup')} · {name}</span>
          <small>{$t(pickup.reason ? 'turn.reasons.' + pickup.reason : 'turn.pickupTiming.' + pickup.timing)}</small>
        </button>
      {:else}
        <button class="btn keep-label" aria-describedby={description} disabled={!item.feet || turn.waiting}
          on:click={() => apply('approach', { groundId: item.source.groundId })}>
          <span>{$t(partial ? 'turn.names.approach' : 'turn.ground.reachWeapon')} · {name}</span>
          <small>
            {#if turn.waiting}{$t('turn.reasons.waiting')}
            {:else if item.blocked}{$t('turn.map.' + item.blocked)}
            {:else if !item.feet}{$t('turn.reasons.noMove')}
            {:else}
              {format($t('turn.cost'), { distance: formatDistance(item.cost, $distanceUnit) })}
              {#if partial} · {format($t('turn.ground.left'), { distance: formatDistance(item.needed - item.feet, $distanceUnit) })}{/if}
            {/if}
          </small>
        </button>
      {/if}
    </div>
  {/each}
</section>

{#if editing}
  <Modal title={$t('turn.names.locate') + ' · ' + editing.name} on:close={() => editing = null}>
    <p>{$t('turn.ground.correction')}</p>
    <GroundPosition bind:feet bind:direction />
    <div class="modal-actions">
      <button class="btn" on:click={() => editing = null}>{$t('common.cancel')}</button>
      <button class="btn btn-accent" disabled={feet == null} on:click={save}>{$t('sheet.save')}</button>
    </div>
  </Modal>
{/if}

<style>
  .ground { margin: 10px 0; border-block: 1px solid var(--border); padding-block: 8px; }
  h3, .edit, .location { display: flex; align-items: center; gap: 7px; }
  h3 { margin: 0 0 5px; font: 700 16px/1.35 var(--font-title); flex-wrap: wrap; }
  h3 small { margin-left: auto; }
  .location + .location { margin-top: 6px; }
  .edit { flex: 1; background: none; border: 0; text-align: left; cursor: pointer; color: var(--ink); padding: 4px; font-size: 14px; }
  .edit :global(svg) { flex-shrink: 0; }
  .location button { min-width: 0; min-height: 44px; overflow-wrap: anywhere; }
  .location .btn { flex-direction: column; gap: 2px; width: 52%; max-width: 300px; padding: 6px 8px; font-size: 13px; letter-spacing: normal; }
  .location .btn:disabled { opacity: .8; color: var(--text-muted); cursor: default; }
  small { display: block; color: var(--text-muted); font: 500 12px/1.4 var(--font-body); }
  p { color: var(--text-muted); font-size: 14px; line-height: 1.5; margin-top: 0; }
</style>
