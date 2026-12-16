<script>
  import { createEventDispatcher } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import MultiSelectPicker from '../ui/MultiSelectPicker.svelte'
  import ManualInfoButton from '../ui/ManualInfoButton.svelte'
  import Choice from './Choice.svelte'

  export let items = []
  const dispatch = createEventDispatcher()
</script>

<ul class="info-list">
  {#each items as item}
    <li class="info-card">
      <div class="info-card-heading">
        <strong>{item.title}</strong>
        {#if item.reference}
          <ManualInfoButton reference={item.reference} label={format($t('wizard.consultManualEntry'), { name: item.title })}
            on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
        {/if}
      </div>

      {#if item.selection || item.controls?.length || item.asi}
        <div class="info-selection">
          {#each item.controls ?? (item.selection ? [item.selection] : []) as control (control.id)}
            {#if control.value?.length}
              <p class="selection-current">{control.label}: {control.options.filter((option) => control.value.includes(option.value)).map((option) => option.label).join(', ')}</p>
            {/if}
            <MultiSelectPicker compact showMaxCount label={control.label} options={control.options} value={control.value} maxSelections={control.max} searchPlaceholder={$t('common.searchOptions')}
              on:change={(event) => dispatch('selectionChange', { id: control.id, value: event.detail })}
              on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
          {/each}

          {#if item.asi}
            {#if item.asi.value && item.asi.value !== 'asi'}
              <p class="selection-current">Talento scelto: {item.asi.options.find((option) => option.value === item.asi.value)?.label}</p>
            {/if}
            <MultiSelectPicker compact showMaxCount label={$t('reference.types.feat')} options={item.asi.options} value={item.asi.value ? [item.asi.value] : []} maxSelections={1} searchPlaceholder={$t('common.searchOptions')}
              on:change={(event) => dispatch('selectionChange', { id: 'asi', level: item.asi.level, field: 'choice', value: event.detail[0] ?? 'asi' })}
              on:manualLookup={(event) => dispatch('manualLookup', event.detail)} />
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
  .info-card { display: grid; gap: 3px; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
  .info-card-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 32px; }
  strong { font: 600 14px/1.3 var(--font-body); color: var(--text); }
  .info-selection { display: grid; gap: 8px; margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--border); }
  .info-selection :global(.multi-picker-trigger) { min-height: 44px; }
  .selection-current { margin: 0 0 8px; color: var(--text-muted); font-size: 12px; }
</style>
