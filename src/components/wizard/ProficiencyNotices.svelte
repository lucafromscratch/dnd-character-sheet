<script>
  import { t, format, abilityName, skillName, toolName } from '../../i18n/index.js'
  import Choice from '../ui/Choice.svelte'

  export let draft
  export let warnings

  const label = (type, id, translate) => type === 'savingThrow'
    ? format(translate('wizard.saveProficiency'), { ability: abilityName(id) })
    : type === 'skill' ? skillName(id) : toolName(id)

  function choose(key, value) {
    const proficiencyReplacements = { ...draft.proficiencyReplacements }
    if (value) proficiencyReplacements[key] = value
    else delete proficiencyReplacements[key]
    draft = { ...draft, proficiencyReplacements }
  }
</script>

{#each warnings as warning (warning.key)}
  {@const name = label(warning.type, warning.id, $t)}
  <section class="notice" class:resolved={warning.selected}>
    <div role="status">
      <strong>{format($t('wizard.proficiencyOverlap'), { name })}</strong>
      <p>{warning.first || $t('wizard.previousProficiencies')} · {warning.source}</p>
      {#if !warning.options}
        <p>{$t('wizard.noReplacement')}</p>
      {:else if !warning.options.length}
        <p>{$t('wizard.noFreeReplacement')}</p>
      {:else}
        <p>{format($t('wizard.replacementAllowed'), { source: warning.source })}</p>
      {/if}
    </div>
    {#if warning.options?.length}
      <Choice label={format($t('wizard.replaceProficiency'), { name })}
        value={warning.selected ?? ''}
        options={warning.options.map(value => ({
          value, label: label(warning.type, value, $t),
          reference: warning.type === 'tool' ? { type: 'tool', id: value.split(':')[0] } : undefined,
        }))}
        on:change={event => choose(warning.key, event.detail)} />
      {#if warning.selected}
        <button type="button" class="btn" on:click={() => choose(warning.key, '')}>{$t('wizard.undoReplacement')}</button>
      {/if}
    {/if}
  </section>
{/each}

<style>
  .notice { --tone: var(--warning); display: grid; gap: 10px; padding: 12px 14px; margin-bottom: 14px; border-left: 3px solid var(--tone); border-radius: var(--radius); background: color-mix(in srgb, var(--tone) 8%, var(--surface)); font-size: 14px; }
  .resolved { --tone: var(--success); }
  p { margin: 4px 0 0; line-height: 1.4; }
  button { justify-self: start; }
</style>
