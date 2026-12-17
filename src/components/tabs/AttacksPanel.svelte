<script>
  import Choice from '../ui/Choice.svelte'
  import { v4 as uuidv4 } from 'uuid'
  import { character, addArrayItem, removeArrayItem, updateArrayItem } from '../../stores/character.js'
  import { ABILITIES, MASTERY_RULES } from '../../lib/dataAccess.js'
  import { attackMastery, propertyEntries } from '../../lib/attackDetails.js'
  import InfoChips from '../ui/InfoChips.svelte'
  import { getAttackBonus, getDamageBonus, formatMod } from '../../lib/dndCalc.js'
  import { getAttacksPerAttackAction } from '../../lib/resources.js'
  import { t, format, abilityName, locale, gameDataText } from '../../i18n/index.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance, distanceTextToFeet } from '../../lib/distance.js'
  import { attackFromWeapon, isWeaponProficient } from '../../lib/characterBuilder.js'
  import ItemPicker from '../popups/ItemPicker.svelte'
  import Toggle from '../ui/Toggle.svelte'
  import AddActions from '../ui/AddActions.svelte'

  $: c = $character
  // Extra Attack family (Fighter 5/11/20, and any future feature granting it).
  $: attacksPerAction = getAttacksPerAttackAction(c)

  let expandedId = null

  // Etichette sotto il nome: gittata, proprietà dell'arma e maestria (se attiva), consultabili con un tocco.
  const chipItems = (atk, mastery) => [
    ...(atk.range ? [{ key: 'range', label: `${$t('attacks.range')} ${formatDistance(atk.range, $distanceUnit)}` }] : []),
    ...propertyEntries(atk, { unit: $distanceUnit, t: $t, format }),
    ...(mastery?.active ? [{
      key: 'mastery', tone: 'mastery',
      label: `${$t('attacks.mastery')}: ${gameDataText('masteryRules', mastery.id, 'name', $locale) || mastery.name}`,
      title: gameDataText('masteryRules', mastery.id, 'name', $locale) || mastery.name,
      text: gameDataText('masteryRules', mastery.id, 'description', $locale) || mastery.description,
    }] : []),
  ]

  const emptyAttack = () => ({
    id: uuidv4(),
    name: '',
    ability: 'str',
    proficient: true,
    extraBonus: 0,
    damageDice: '1d6',
    extraDamageBonus: 0,
    damageType: '',
    range: '',
    properties: '',
    notes: '',
  })

  let showPicker = false
  const addFromCatalog = (weapon) => {
    const proficient = c.weaponProficiencies.includes(weapon.category) || c.classes.some((e) => isWeaponProficient(e.classId, weapon))
    addArrayItem('attacks', attackFromWeapon(weapon, c.abilities, proficient))
  }

  const addAttack = () => {
    const a = emptyAttack()
    addArrayItem('attacks', a)
    expandedId = a.id
  }
</script>

<div class="card pad">
  <div class="row panel-head wrap">
    <div class="section-title flush">{$t('combat.attacks')}</div>
    <div class="row gap-m">
      {#if attacksPerAction > 1}
        <span class="attacks-per-action ">{format($t('attacks.perAction'), { count: attacksPerAction })}</span>
      {/if}
      <AddActions on:manual={() => showPicker = true} on:custom={addAttack} />
    </div>
  </div>

  {#if c.attacks.length === 0}
    <p class="note-empty">{$t('attacks.noAttacksYet')}</p>
  {/if}

  <div class="stack gap-s">
    {#each c.attacks as atk (atk.id)}
      {@const attackBonus = getAttackBonus(atk, c)}
      {@const damageBonus = getDamageBonus(atk, c)}
      {@const mastery = attackMastery(atk, c)}
      <div class="card ">
        <button
          class="print-value attack-head"
          aria-expanded={expandedId === atk.id}
          aria-label={`${atk.name || $t('common.unnamed')}: ${$t('attacks.expand')}`}
          on:click={() => expandedId = expandedId === atk.id ? null : atk.id}
        >
          <span class="attack-top">
            <span class="item-title attack-name">{atk.name || $t('common.unnamed')}</span>
            <span class="attack-stats">
              <span class="attack-stat"><strong>{formatMod(attackBonus)}</strong><small>{$t('attacks.toHit')}</small></span>
              <span class="attack-stat"><strong>{atk.damageDice}{damageBonus !== 0 ? formatMod(damageBonus) : ''}</strong>{#if atk.damageType}<small>{atk.damageType}</small>{/if}</span>
            </span>
            <svg class="attack-chevron" class:open={expandedId === atk.id} viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6" /></svg>
          </span>
        </button>
        <div class="attack-info">
          <InfoChips items={chipItems(atk, mastery)} />
        </div>

        {#if expandedId === atk.id}
          <div class="attack-body">
            <div class="grid-2col gap-m mt-m">
              <div>
                <span class="field-label">{$t('attacks.name')}</span>
                <input class="fill" value={atk.name} on:change={(e) => updateArrayItem('attacks', atk.id, { name: e.target.value })} />
              </div>
              <div>
                <span class="field-label">{$t('attacks.damageDice')}</span>
                <input class="fill" value={atk.damageDice} on:change={(e) => updateArrayItem('attacks', atk.id, { damageDice: e.target.value })} placeholder="1d8" />
              </div>
              <div>
                <span class="field-label">{$t('attacks.damageType')}</span>
                <input class="fill" value={atk.damageType} on:change={(e) => updateArrayItem('attacks', atk.id, { damageType: e.target.value })} placeholder={$t('attacks.placeholderDamageType')} />
              </div>
              <div>
                <span class="field-label">{$t('attacks.range')}</span>
                <input class="fill" value={formatDistance(atk.range, $distanceUnit)} on:change={(e) => updateArrayItem('attacks', atk.id, { range: distanceTextToFeet(e.target.value) })} placeholder={$distanceUnit === 'm' ? '1,5 m / 9 m' : '5 ft / 30 ft'} />
              </div>
              <div>
                <span class="field-label">{$t('attacks.properties')}</span>
                <input class="fill" value={atk.properties || ''} on:change={(e) => updateArrayItem('attacks', atk.id, { properties: e.target.value })} />
              </div>
              <div>
                <span class="field-label">{$t('attacks.mastery')}</span>
                <Choice compact label={$t('attacks.mastery')} value={atk.mastery || ''}
                  options={[{ value: '', label: $t('attacks.masteryNone') }, ...MASTERY_RULES.map(rule => ({
                    value: rule.id, label: gameDataText('masteryRules', rule.id, 'name', $locale) || rule.name, reference: { type: 'rule', id: rule.id },
                  }))]} on:change={event => updateArrayItem('attacks', atk.id, { mastery: event.detail })} />
              </div>
            </div>

            {#if mastery}
              <p class="attack-mastery-note meta">
                {gameDataText('masteryRules', mastery.id, 'description', $locale) || mastery.description}
                {#if !mastery.active}<em>{$t('attacks.masteryInactive')}</em>{/if}
              </p>
            {/if}

            <div class="card attack-calc mt-m">
              <div class="field-label mb-xs">{$t('attacks.bonusCalcTitle')}</div>
              <div class="grid-2col gap-m">
                <div>
                  <span class="field-label">{$t('attacks.abilityUsed')}</span>
                  <Choice compact label={$t('attacks.abilityUsed')} value={atk.ability}
                    options={ABILITIES.map(ab => ({ value: ab.id, label: abilityName(ab.id, $locale) }))}
                    on:change={event => updateArrayItem('attacks', atk.id, { ability: event.detail })} />
                </div>
                <div class="align-end">
                  <Toggle checked={atk.proficient} on:change={(e) => updateArrayItem('attacks', atk.id, { proficient: e.detail })}>{$t('attacks.proficientCheckbox')}</Toggle>
                </div>
                <div>
                  <span class="field-label">{$t('attacks.extraAttackBonus')}</span>
                  <input class="fill" type="number" value={atk.extraBonus} on:change={(e) => updateArrayItem('attacks', atk.id, { extraBonus: Number(e.target.value) })} />
                </div>
                <div>
                  <span class="field-label">{$t('attacks.extraDamageBonus')}</span>
                  <input class="fill" type="number" value={atk.extraDamageBonus} on:change={(e) => updateArrayItem('attacks', atk.id, { extraDamageBonus: Number(e.target.value) })} />
                </div>
              </div>
              <div class="mt-s meta">
                {format($t('attacks.resultFormula'), { pb: atk.proficient ? $t('attacks.resultProf') : '' })}
                <strong class="text-main">{formatMod(attackBonus)} {$t('attacks.toHit')}</strong>,
                <strong class="text-main">{atk.damageDice}{formatMod(damageBonus)}</strong> {$t('attacks.damage')}
              </div>
            </div>

            <div class="mt-s">
              <span class="field-label">{$t('attacks.notes')}</span>
              <textarea class="fill" rows="2" value={atk.notes} on:change={(e) => updateArrayItem('attacks', atk.id, { notes: e.target.value })}></textarea>
            </div>

            <button class="btn btn-danger btn-compact mt-s" on:click={() => removeArrayItem('attacks', atk.id)}>{$t('common.delete')}</button>
          </div>
        {/if}
      </div>
    {/each}
  </div>
</div>

{#if showPicker}
  <ItemPicker kinds={['weapon']} title={$t('attacks.pickerTitle')} on:add={(e) => addFromCatalog(e.detail)} on:close={() => showPicker = false} />
{/if}

<style>
  .attacks-per-action { font-size: 11px; font-weight: 600; color: var(--accent); border: 1px solid var(--accent); border-radius: var(--radius-pill); padding: 3px 8px; white-space: nowrap; }
  .attack-head { display: grid; gap: 8px; width: 100%; padding: 10px 12px; background: none; border: none; cursor: pointer; color: var(--text); text-align: left; container-type: inline-size; }
  /* Stretta (telefono): nome e freccia sopra, bonus e danni sotto a tutta larghezza. */
  .attack-top { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: "name chevron" "stats stats"; align-items: center; gap: 8px 12px; }
  .attack-name { grid-area: name; min-width: 0; font-size: 15px; }
  .attack-stats { grid-area: stats; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .attack-stat { display: grid; gap: 1px; min-width: 0; padding: 5px 10px; border-radius: var(--radius-sm); background: var(--surface-2); text-align: center; }
  /* Larga (tablet, desktop): tutto su una riga. */
  @container (min-width: 380px) {
    .attack-top { grid-template-columns: minmax(0, 1fr) auto auto; grid-template-areas: "name stats chevron"; }
    .attack-stats { display: flex; }
    .attack-stat { min-width: 76px; }
  }
  .attack-stat strong { font: 700 16px/1.2 var(--font-heading); }
  .attack-stat small { color: var(--text-muted); font-size: 11px; line-height: 1.2; }
  .attack-chevron { grid-area: chevron; flex: 0 0 18px; color: var(--text-muted); transition: transform .15s ease; }
  .attack-chevron.open { transform: rotate(180deg); }
  .attack-mastery-note { margin: 10px 0 0; }
  .attack-mastery-note em { display: block; margin-top: 4px; }
  .item-title { font-weight: 600; font-size: 13px; }
  .attack-info { padding: 0 12px 10px; }
  .attack-info:empty { display: none; }
  .attack-body { padding: 0 10px 10px; border-top: 1px solid var(--border); }
  .attack-calc { padding: 8px; background: var(--surface-2); }
</style>
