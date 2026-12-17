<script>
  import { t } from '../../i18n/index.js'
  import { manual } from './manual.js'
  import { dialogFocus } from './dialogFocus.js'
  import ReferenceTab from '../tabs/ReferenceTab.svelte'

  const close = () => manual.set(null)
</script>

{#if $manual}
  <div class="manual-backdrop" role="presentation" on:click|self={close}>
    <div class="manual-panel" use:dialogFocus={close} role="dialog" aria-modal="true" aria-label={$t('wizard.manualTitle')}>
      <ReferenceTab panel initial={$manual} on:close={close} />
    </div>
  </div>
{/if}

<style>
  .manual-backdrop { position: fixed; inset: 0; z-index: 1900; background: rgb(10 9 18 / .32); display: flex; justify-content: flex-end; }
  .manual-panel { width: clamp(510px, 44vw, 680px); height: 100dvh; overflow: auto; overflow-anchor: none; overscroll-behavior: contain; background: var(--surface); color: var(--text); box-shadow: -12px 0 45px rgb(0 0 0 / .18); }
  @media (max-width: 699px) { .manual-panel { width: 100%; } }
  @media (prefers-reduced-motion: no-preference) { .manual-panel { animation: enter .18s ease-out; } }
  @keyframes enter { from { transform: translateX(24px); opacity: .8; } }
</style>
