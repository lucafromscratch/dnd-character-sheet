<script>
  import { createEventDispatcher } from 'svelte'
  import { t } from '../../i18n/index.js'
  import MultiSelectPicker from '../ui/MultiSelectPicker.svelte'
  import Benefit from '../ui/Benefit.svelte'
  import Choice from '../ui/Choice.svelte'

  export let items = []
  const dispatch = createEventDispatcher()
  const issues = {
    'class-skills': 'skills skillConflict', 'class-tools': 'tools',
    'weapon-masteries': 'masteries', 'epic-boon': 'boon',
  }
  const issueFor = id => issues[id] ?? id.replace(/^prof-(skill|tool):/, 'prof:')
</script>

<ul class="info-list">
  {#each items as item}
    {@const simple = item.controls?.length === 1 && item.controls[0].max > 1 && item.controls[0].label === item.title && !item.description}
    <li class="info-card" class:simple class:interactive={item.controls?.length || item.asi}>
      {#if !simple}
        {#if item.description}
          <Benefit title={item.title} reference={item.reference} description={item.description} />
        {:else}
          <strong>{item.title}</strong>
        {/if}
      {/if}

      {#if item.controls?.length || item.asi}
        <div class="info-selection">
          {#each item.controls ?? [] as control (control.id)}
            {#if control.max === 1}
              <Choice compact issue={control.value?.length ? '' : issueFor(control.id)} label={control.label} options={control.options} value={control.value?.[0] ?? ''}
                on:change={(event) => dispatch('selectionChange', { id: control.id, value: [event.detail] })} />
            {:else}
              <div data-issue={issueFor(control.id)}>
                <MultiSelectPicker compact showMaxCount label={control.label} options={control.options} value={control.value} maxSelections={control.max} searchPlaceholder={$t('common.searchOptions')}
                  on:change={(event) => dispatch('selectionChange', { id: control.id, value: event.detail })} />
              </div>
            {/if}
          {/each}

          {#if item.asi}
            <Choice compact issue={`asi:${item.asi.level}`} label={$t('reference.types.feat')} options={item.asi.options} value={item.asi.value}
              on:change={(event) => dispatch('selectionChange', { id: 'asi', level: item.asi.level, field: 'choice', value: event.detail })} />
            {#if item.asi.pick.choice !== 'feat'}
              <Choice compact label={$t('wizard.asi')} value={item.asi.pick.mode}
                options={[{ value: 'plus2', label: '+2' }, { value: 'split', label: '+1 / +1' }]}
                on:change={(event) => dispatch('selectionChange', { id: 'asi', level: item.asi.level, field: 'mode', value: event.detail })} />
              <Choice compact label={$t('wizard.asiFirst')} value={item.asi.pick.a ?? ''} options={item.asi.abilityOptions}
                on:change={(event) => dispatch('selectionChange', { id: 'asi', level: item.asi.level, field: 'a', value: event.detail })} />
              {#if item.asi.pick.mode !== 'plus2'}
                <Choice compact label={$t('wizard.asiSecond')} value={item.asi.pick.b ?? ''} options={item.asi.abilityOptions.map((option) => ({ ...option, disabled: option.value === item.asi.pick.a }))}
                  on:change={(event) => dispatch('selectionChange', { id: 'asi', level: item.asi.level, field: 'b', value: event.detail })} />
              {/if}
            {/if}
          {/if}
        </div>
      {/if}
    </li>
  {/each}
</ul>

<style>
  .info-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
  @container (min-width: 600px) {
    .info-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .interactive { grid-column: 1 / -1; }
  }
  .info-card { min-width: 0; display: grid; gap: 3px; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
  strong { font: 600 14px/1.3 var(--font-body); color: var(--text); }
  .info-selection { display: grid; gap: 8px; margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--border); }
  .simple .info-selection { margin: 0; padding: 0; border-top: 0; }
  .info-selection :global(.multi-picker-trigger) { min-height: 44px; }
</style>
