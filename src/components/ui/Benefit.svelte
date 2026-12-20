<script>
  import SourceBadges from './SourceBadges.svelte'
  import { t, format } from '../../i18n/index.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { ruleSummary } from './manual.js'
  import ManualInfoButton from './ManualInfoButton.svelte'
  import RuleIcon from './RuleIcon.svelte'

  export let title
  export let description = ''
  export let summary = ''
  export let reference
  export let icon = ''
  export let level = null
  export let saved = null

  $: book = reference?.type === 'feat' || reference?.id?.startsWith('~')
  $: full = (description || '').trim()
  $: excerpt = reference ? summary || ruleSummary(full, 190) : full
</script>

<div class="benefit">
  {#if icon}
    <span class="symbol"><RuleIcon type={icon} /></span>
  {/if}
  <div>
    <div class="heading">
      <strong>{title} <SourceBadges {reference} {saved} /></strong>
      {#if level}<small>{format($t('reference.level'), { level })}</small>{/if}
      {#if book}<ManualInfoButton {reference} name={title} />{/if}
    </div>
    {#if excerpt}<p>{formatDistance(excerpt, $distanceUnit)}</p>{/if}
    <slot />
    {#if reference && !book && full && excerpt !== full}
      <ManualInfoButton link {reference} name={title} />
    {/if}
  </div>
</div>

<style>
  .benefit { display: flex; gap: 12px; align-items: flex-start; }
  :global(.benefit) + .benefit { border-top: 1px solid var(--border); padding-top: 12px; }
  .symbol { display: grid; place-items: center; flex: none; width: 34px; height: 34px; border-radius: 50%; color: color-mix(in srgb, var(--accent) 72%, var(--text)); background: var(--selected-bg); }
  .benefit > div { flex: 1; min-width: 0; }
  .heading { display: flex; align-items: center; gap: 8px; line-height: 1.4; font-size: 15px; }
  strong { margin-right: auto; min-width: 0; overflow-wrap: anywhere; }
  small { flex: none; font-size: 12px; color: var(--text-muted); }
  p { margin: 3px 0 0; white-space: pre-line; font: 400 14px/1.53 var(--font-body); }
</style>
