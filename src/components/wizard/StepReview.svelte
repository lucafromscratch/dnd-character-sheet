<script>
  import { t, format, className, speciesName, backgroundName, abilityName } from '../../i18n/index.js'
  import { getSubclass, RULES as rules } from '../../lib/dataAccess.js'
  import { abilityMod } from '../../lib/dndCalc.js'
  import { ABILITY_IDS, buildCharacter } from '../../lib/characterBuilder.js'
  import Section from './Section.svelte'

  export let draft
  export let spells = []

  $: preview = buildCharacter(draft, spells)
  $: subclass = draft.subclassId ? getSubclass(draft.subclassId)?.name : ''
  const sign = (n) => (n >= 0 ? `+${n}` : `${n}`)
</script>

<div class="step">
  <Section title={$t('wizard.identity')}>
    <label class="field-row">
      <span>{$t('wizard.name')}</span>
      <input type="text" bind:value={draft.name} placeholder={$t('wizard.namePlaceholder')} autocomplete="off" />
    </label>
    <label class="field-row">
      <span>{$t('wizard.alignment')}</span>
      <select bind:value={draft.alignment}>
        <option value="">{$t('wizard.noAlignment')}</option>
        {#each rules.alignments as a}<option value={a.id}>{a.name}</option>{/each}
      </select>
    </label>
  </Section>

  <section class="sheet card" aria-label={$t('wizard.preview')}>
    <h3 class="font-heading">{draft.name || $t('wizard.unnamed')}</h3>
    <p class="line">{className(draft.classId)}{subclass ? ` (${subclass})` : ''} {draft.level} · {speciesName(draft.speciesId)} · {backgroundName(draft.backgroundId)}</p>
    <div class="vitals">
      <div><b>{preview.hp.max}</b><span>{$t('combat.hp')}</span></div>
      <div><b>{preview.ac}</b><span>{$t('combat.ac')}</span></div>
      <div><b>{format($t('wizard.speedValue'), { value: Math.round(preview.speed * 0.3 * 10) / 10 })}</b><span>{$t('combat.speed')}</span></div>
    </div>
    <div class="scores">
      {#each ABILITY_IDS as id}
        <div><span>{abilityName(id)}</span><b>{preview.abilities[id]}</b><small>{sign(abilityMod(preview.abilities[id]))}</small></div>
      {/each}
    </div>
    <p class="line"><strong>{$t('wizard.languages')}:</strong> {preview.languages}</p>
    <p class="line"><strong>{$t('wizard.featuresCount')}:</strong> {preview.features.length} · <strong>{$t('wizard.spells')}:</strong> {preview.spellcasting.spells.length} · <strong>{$t('wizard.items')}:</strong> {preview.equipment.length} · {preview.currency.gp} {$t('inventory.coin.gp')}</p>
  </section>
</div>

<style>
  .step { display: grid; gap: 14px; }
  .field-row { display: grid; gap: 6px; }
  .field-row span { font-size: 13px; color: var(--text-muted); font-weight: 600; }
  .field-row input, .field-row select { width: 100%; min-height: 48px; font-size: 16px; }
  .sheet { padding: 16px; display: grid; gap: 12px; }
  .sheet h3 { margin: 0; font-size: 22px; }
  .line { margin: 0; font-size: 14px; line-height: 1.5; color: var(--text-muted); }
  .line strong { color: var(--text); }
  .vitals { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .vitals div, .scores div { display: grid; justify-items: center; gap: 2px; padding: 8px 4px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface-2); }
  .vitals b { font: 700 22px var(--font-heading); }
  .vitals span, .scores span { font-size: 12px; color: var(--text-muted); }
  .scores { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .scores b { font: 700 20px var(--font-heading); }
  .scores small { color: var(--accent); font-weight: 700; }
  @media (min-width: 700px) { .scores { grid-template-columns: repeat(6, 1fr); } }
</style>
