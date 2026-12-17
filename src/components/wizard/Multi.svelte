<script>
  import MultiSelectPicker from '../ui/MultiSelectPicker.svelte'

  export let options = []
  export let value = []
  export let max = 1
  export let label = ''

  $: pickerOptions = max === 0 ? options.map((option) => ({ ...option, disabled: true })) : options
</script>

<MultiSelectPicker
  {label}
  value={value}
  options={pickerOptions}
  maxSelections={max}
  compact
  on:change
/>
