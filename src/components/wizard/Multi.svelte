<script>
  import { createEventDispatcher } from 'svelte'
  import { t } from '../../i18n/index.js'
  import MultiSelectPicker from '../ui/MultiSelectPicker.svelte'

  export let options = []
  export let value = []
  export let max = 1
  export let label = ''

  const dispatch = createEventDispatcher()
  $: pickerOptions = max === 0 ? options.map((option) => ({ ...option, disabled: true })) : options
</script>

<MultiSelectPicker
  {label}
  value={value}
  options={pickerOptions}
  maxSelections={max}
  minSelections={0}
  searchPlaceholder={$t('common.searchOptions')}
  compact
  showMaxCount
  on:change={(event) => dispatch('change', event.detail)}
  on:manualLookup={(event) => dispatch('manualLookup', event.detail)}
/>
