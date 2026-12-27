<script>
  import { t } from '../../i18n/index.js'
  import DamageInfo from './DamageInfo.svelte'
  export let strike
</script>

<div class="result" role="status">
  <strong>{strike.actor} → {strike.target}</strong>
  {#if strike.reaction}<span>{$t('responses.' + strike.reaction)}</span>{/if}
  <span>{strike.weapon || $t('turn.unarmed')} · {strike.total}{strike.mode !== 'normal' ? ' (' + $t('dice.' + strike.mode) + ')' : ''}</span>
  <b>{strike.critical ? $t('encounter.critical') : strike.hit ? $t('turn.hit') : $t('turn.miss')}
    {strike.hit ? ' · ' + strike.damage + ' ' + $t('encounter.hp') : ''}</b>
  {#if strike.hit}<DamageInfo details={strike.details}/>{/if}
  {#if strike.reduced}<span>{$t('powers.effects.resistance')} · −{strike.reduced}</span>{/if}
  <small>{$t('encounter.round')} {strike.round}</small>
</div>

<style>
  .result { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; padding: 8px 12px;
    background: var(--selected-bg); color: var(--text); font-size: 13px; border-radius: var(--radius); overflow-wrap: anywhere; }
  small { margin-left: auto; color: var(--text-muted); }
</style>
