<script>
  import { useDice } from '../../stores/dice.js'
  import { weaponRequest } from '../../lib/rollRules.js'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import CustomLabel from '../ui/CustomLabel.svelte'
  import Choice from '../ui/Choice.svelte'
  import { revealEntry } from '../ui/revealEntry.js'
  import { personalWeaponPatch } from '../../lib/sheetEntries.js'
  import EntryActions from '../ui/EntryActions.svelte'
  import EntryEditor from '../ui/EntryEditor.svelte'
  import RuleLink from '../ui/RuleLink.svelte'
  import PanelEditToggle from '../ui/PanelEditToggle.svelte'
  import { character, updateCharacter, addArrayItem, removeArrayItem, updateArrayItem } from '../../stores/character.js'
  import { ABILITIES, getWeapon } from '../../lib/dataAccess.js'
  import { attackDetails, attackIcon, attackMastery, propertyEntries } from '../../lib/attackDetails.js'
  import { getAttackBonus, getDamageBonus, formatMod } from '../../lib/dndCalc.js'
  import { getAttacksPerAttackAction } from '../../lib/resources.js'
  import { t, format, abilityName, locale, gameDataText } from '../../i18n/index.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { attackFromWeapon, isWeaponProficient, customWeaponFor } from '../../lib/characterBuilder.js'
  import ItemPicker from '../popups/ItemPicker.svelte'
  import Toggle from '../ui/Toggle.svelte'
  import AddActions from '../ui/AddActions.svelte'

  const openDice = useDice()

  $: c = $character
  // Extra Attack family (Fighter 5/11/20, and any future feature granting it).
  $: attacksPerAction = getAttacksPerAttackAction(c)

  let editing = false
  let editor = null
  let attacks
  const save = entry => {
    updateCharacter(personalWeaponPatch(c, entry))
    editor = null
    revealEntry(attacks, entry.id)
  }

  let showPicker = false
  const addFromCatalog = (item) => {
    if (item.customGroup) {
      showPicker = false
      editor = { adding: true, entry: customWeaponFor(c, item.model) }
      return
    }
    const weapon = getWeapon(item.id)
    const proficient = c.weaponProficiencies.includes(weapon.category) || c.classes.some((e) => isWeaponProficient(e.classId, weapon))
    addArrayItem('attacks', attackFromWeapon(weapon, c.abilities, proficient))
  }

</script>

<section class="card pad attacks" bind:this={attacks}>
  <header class="row panel-head wrap">
    <h2 class="section-title"><RuleIcon type="class" /> {$t('combat.attacks')}</h2>
    {#if attacksPerAction > 1}
      <small>{format($t('attacks.perAction'), { count: attacksPerAction })}</small>
    {/if}
    <PanelEditToggle {editing} on:toggle={event => editing = event.detail} />
  </header>
  {#if editing || !c.attacks.length}
    <AddActions on:manual={() => showPicker = true} on:custom={() => editor = {}} />
  {/if}
  {#each c.attacks as attack (attack.id)}
    {@const damage = getDamageBonus(attack, c)}
    {@const mastery = attackMastery(attack, c)}
    {@const name = attack.name || $t('common.unnamed')}
    {@const details = attackDetails(attack, $distanceUnit)}
    {@const properties = propertyEntries(attack, { unit: $distanceUnit, t: $t, format })}
    <article data-id={attack.id}>
      <div class="attack-top">
        <span class="emblem"><RuleIcon type={attackIcon(attack)} size={29} /></span>
        <div class="name">
          {#if attack.weaponId}
            <RuleLink reference={{ type: 'weapon', id: attack.weaponId }} {name} />
          {:else}
            <strong>{name}</strong> <CustomLabel entry={attack} />
          {/if}
          <div class="meta">{abilityName(attack.ability)} · {attack.proficient ? $t('abilities.proficient') : $t('abilities.notProficient')}</div>
        </div>
        <div class="stats">
          <button type="button" aria-haspopup="dialog" aria-label={$t('dice.attack') + ' · ' + name}
            on:click={() => openDice(weaponRequest(attack))}>
            <strong><RuleIcon type="dice" size={16} /> {formatMod(getAttackBonus(attack, c))}</strong><small>{$t('attacks.toHit')}</small>
          </button>
          <button type="button" aria-haspopup="dialog" aria-label={$t('dice.damage') + ' · ' + name}
            on:click={() => openDice(weaponRequest(attack, true))}>
            <strong><RuleIcon type="dice" size={16} /> {attack.damageDice}{damage ? formatMod(damage) : ''}</strong><small>{attack.damageType || $t('attacks.damage')}</small>
          </button>
        </div>
      </div>
      <div class="properties">
        {#if details.range}<span>{$t('attacks.range')} {details.range}</span>{/if}
        {#each properties as prop}
          <RuleLink reference={prop.reference} name={prop.label} />
        {/each}
        {#if mastery?.active}
          <span class="mastery">
            <RuleLink reference={{ type: 'rule', id: mastery.id }}
              name={$t('attacks.mastery') + ' · ' + gameDataText('masteryRules', mastery.id, 'name', $locale)} />
          </span>
        {/if}
      </div>
      {#if attack.description}<p>{attack.description}</p>{/if}
      {#if details.notes}<p>{details.notes}</p>{/if}
      {#if editing}
        {#if attack.weaponId}
          <details>
            <summary>{$t('sheet.configure')}</summary>
            <Choice compact label={$t('attacks.abilityUsed')} value={attack.ability}
              options={ABILITIES.map(ab => ({ value: ab.id, label: abilityName(ab.id) }))}
              on:change={e => updateArrayItem('attacks', attack.id, { ability: e.detail })} />
            <Toggle checked={attack.proficient} on:change={e => updateArrayItem('attacks', attack.id, { proficient: e.detail })}>{$t('attacks.proficientCheckbox')}</Toggle>
            <label>{$t('sheet.notes')}
              <textarea rows="2" value={attack.notes} on:input={e => updateArrayItem('attacks', attack.id, { notes: e.currentTarget.value })}></textarea>
            </label>
          </details>
        {/if}
        <EntryActions official={!!attack.weaponId} {name} on:copy={() => editor = { entry: attack, copy: true }}
          on:edit={() => editor = { entry: attack, gear: c.equipment.find(item => item.id === attack.equipmentId && item.custom) }} on:remove={() => removeArrayItem('attacks', attack.id)} />
      {/if}
    </article>
  {:else}
    <p class="note-empty">{$t('attacks.noAttacksYet')}</p>
  {/each}
</section>

{#if editor}
  <EntryEditor kind="attack" {...editor} on:save={e => save(e.detail)} on:close={() => editor = null} />
{/if}
{#if showPicker}
  <ItemPicker kinds={['weapon']} title={$t('attacks.pickerTitle')} on:add={(e) => addFromCatalog(e.detail)} on:close={() => showPicker = false} />
{/if}

<style>
  .attacks { container-type: inline-size; min-width: 0; }
  article { padding: 14px 0; border-top: 1px solid var(--border); overflow-wrap: anywhere; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; scroll-margin-block: 60px 100px; }
  article:last-child { padding-bottom: 0; }
  header small { margin-right: auto; }
  .attack-top { display: grid; align-items: center; grid-template-columns: 48px minmax(0, 1fr) minmax(220px, 30%); gap: 14px; }
  .emblem { display: grid; place-items: center; width: 48px; height: 48px; color: var(--ink); background: var(--selected-bg); border-radius: var(--radius); }
  .name { min-width: 0; font-size: 17px; }
  .name :global(.rule-link) { min-height: 28px; color: var(--text); font-size: 17px; font-weight: 700; flex-direction: row-reverse; }
  .name :global(.rule-link svg) { color: var(--ink); }
  .meta { font-size: 13px; margin-top: 2px; }
  .stats { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr); font-variant-numeric: tabular-nums; align-items: center; }
  .stats button:hover { background: var(--selected-bg); }
  .stats button { border: 0; background: none; color: inherit; cursor: pointer; min-width: 0; min-height: 44px; display: grid; gap: 3px; padding: 3px 8px; text-align: center; }
  .stats button + button { border-left: 1px solid var(--border); }
  .stats strong { font: 700 22px/1.2 var(--font-heading); }
  .stats button:first-child strong { color: var(--ink); }
  .properties, article > p { padding-left: 62px; }
  .properties:empty { display: none; }
  .properties :global(.rule-link) { min-height: 30px; font-size: 13px; font-weight: 500; color: var(--text-muted); }
  .mastery :global(.rule-link), .mastery { color: var(--ink); font-weight: 650; }
  .mastery { background: color-mix(in srgb, var(--accent) 9%, var(--surface)); padding: 0 8px; border-radius: var(--radius-sm); }
  small, p { color: var(--text-muted); font: 400 13px/1.45 var(--font-body); margin: 0; white-space: pre-line; }
  .properties { display: flex; align-items: center; gap: 4px 14px; flex-wrap: wrap; font-size: 13px; }
  details { margin-bottom: 6px; }
  summary { padding: 10px 0; cursor: pointer; font-weight: 600; }
  label { display: grid; gap: 6px; font-size: 14px; }
  textarea { min-width: 0; }
  details :global(.toggle) { margin-block: 10px; }
  @container (min-width: 720px) {
    .attack-top { display: contents; }
    article { grid-template-columns: 48px minmax(0,1fr) minmax(220px,27%); gap: 4px 14px; align-items: center; }
    article > * { grid-column: 1 / -1; }
    .emblem { grid-area: 1 / 1 / 3; }
    .name { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; }
    .stats { grid-area: 1 / 3 / 3; }
    article > .properties { grid-column: 2; padding-left: 0; }
  }
  @media (pointer: coarse) {
    .name :global(.rule-link), .properties :global(.rule-link) { min-height: 44px; }
  }
  @container (max-width: 530px) {
    .attack-top { grid-template-columns: 42px minmax(0,1fr); gap: 10px; }
    .emblem { height: 42px; width: 42px; }
    .stats { grid-column: 1 / -1; padding-block: 6px; border-radius: var(--radius); background: var(--surface-2); }
    .stats button { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: center; gap: 3px 6px; }
    .stats strong { font-size: 18px; }
    .stats small { font-size: 12px; }
    .properties, article > p { padding-left: 0; }
  }
</style>
