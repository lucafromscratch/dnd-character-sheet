<script>
  import { wholePoints } from '../ui/wholePoints.js'
  import { customLibrary } from '../../stores/customLibrary.js'
  import ClassRemoval from './ClassRemoval.svelte'
  import { createEventDispatcher, onMount } from 'svelte'
  import { character, updateCharacter } from '../../stores/character.js'
  import { t, format, className, abilityName } from '../../i18n/index.js'
  import { CLASSES, getClass, findFeature, findSubclassFeature } from '../../lib/dataAccess.js'
  import {
    levelUpDraft, multiclassDraft, firstClassDraft, multiclassOptions, hpGain, applyLevelUp, validateLevelUp, newFeatures,
    totalLevel,
  } from '../../lib/levelUp.js'
  import Modal from '../ui/Modal.svelte'
  import { featureReference } from '../ui/manual.js'
  import Benefit from '../ui/Benefit.svelte'
  import Choice from '../ui/Choice.svelte'
  import Section from '../wizard/Section.svelte'
  import ClassChoices from '../wizard/ClassChoices.svelte'

  const dispatch = createEventDispatcher()

  const c = $character
  $: atMax = c && totalLevel(c) >= 20
  $: isFirst = c && c.classes.length === 0

  // `target` è la classe scelta; `draft` raccoglie le scelte del nuovo livello.
  let target = ''
  let draft = null
  let hpMethod = 'average'
  let roll = 1

  const pick = (classId) => {
    target = classId
    const owned = c.classes.some((e) => e.classId === classId)
    draft = owned ? levelUpDraft(c, classId, $customLibrary.data.feats) : isFirst ? firstClassDraft(c, classId) : multiclassDraft(c, classId)
    roll = 1
  }

  // Con una sola classe non serve chiedere quale avanza.
  onMount(() => { if (c && !atMax && c.classes.length === 1) pick(c.classes[0].classId) })

  $: errors = draft ? validateLevelUp(draft) : ['class']
  $: gain = target ? hpGain(c, target, { method: hpMethod, roll }) : 0
  $: dieSize = Number(getClass(target)?.hitDie.slice(1) ?? 0)
  $: gained = draft && c ? newFeatures(c, draft) : []
  $: options = c ? multiclassOptions(c, CLASSES) : []
  $: multipleClasses = Boolean(c) && c.classes.length > 1
  $: newTarget = Boolean(c && target) && !c.classes.some((e) => e.classId === target)
  $: spellcaster = Boolean(target && getClass(target)?.spellcasting)

  const requirement = (cls) => format($t('levelUp.requires'), { abilities: cls.primaryAbility.map(abilityName).join(cls.primaryMode === 'or' ? ' / ' : ' + ') })

  const confirm = () => {
    if (c !== $character || errors.length || gain == null) return
    const patch = applyLevelUp(c, draft, gain, { keepHp: isFirst && hpMethod === 'keep' })
    if (updateCharacter(patch, c)) dispatch('close')
  }
  let removing = null
  function cancelRemoval() {
    if (c !== $character) dispatch('close')
    else removing = null
  }
</script>

{#if removing}
  <ClassRemoval original={c} entry={removing} on:cancel={cancelRemoval} on:save={() => dispatch('close')} />
{:else}
<Modal wide title={$t('levelUp.title')} stale={c !== $character} on:close={() => dispatch('close')}>
  {#if !c}
    <p>—</p>
  {:else}
    <div class="levelup">
      {#if atMax}
        <p>{$t('levelUp.maxLevel')}</p>
      {:else if !isFirst}
        <!-- Con una sola classe la scelta è ovvia: si parte dalle cose che si ottengono. -->
        {#if multipleClasses || newTarget}
          <Section title={$t('levelUp.pickClass')}>
            <Choice label={$t('levelUp.existingClasses')} value={target}
              options={c.classes.map((e) => ({ value: e.classId, reference: { type: 'class', id: e.classId }, label: format($t('levelUp.goesTo'), { name: className(e.classId), from: e.level, to: e.level + 1 }) }))}
              on:change={(e) => pick(e.detail)} />
          </Section>
        {/if}
        {#if options.length}
          <details class="newclass" open={newTarget}>
            <summary>{$t('levelUp.addNewClass')}</summary>
            <Choice compact label={$t('levelUp.newClass')} value={target}
              options={options.map((o) => ({ value: o.cls.id, reference: { type: 'class', id: o.cls.id }, label: o.cls.name, hint: o.allowed ? '' : requirement(o.cls), disabled: !o.allowed }))}
              on:change={(e) => pick(e.detail)} />
          </details>
        {/if}
      {:else}
        <Section title={$t('levelUp.firstClass')}>
          <Choice compact label={$t('levelUp.firstClass')} value={target} options={CLASSES.map((cl) => ({ value: cl.id, reference: { type: 'class', id: cl.id }, label: cl.name }))}
            on:change={(e) => pick(e.detail)} />
        </Section>
      {/if}

      {#if !atMax && draft}
        <Section title={$t('levelUp.hp')} hint={isFirst || gain == null ? '' : format($t('levelUp.hpGain'), { total: gain })}>
          {#if isFirst}
            <Choice compact label={$t('levelUp.hp')} value={hpMethod}
              options={[{ value: 'average', label: format($t('levelUp.firstHp'), { total: gain }) },
                { value: 'keep', label: format($t('levelUp.keepHp'), { total: c.hp.max }) }]}
              on:change={(e) => hpMethod = e.detail} />
          {:else}
            <Choice compact label={$t('levelUp.hp')} value={hpMethod}
              options={[{ value: 'average', label: format($t('levelUp.hpAverage'), { value: Math.floor(dieSize / 2) + 1 }) }, { value: 'roll', label: $t('levelUp.hpRoll') }]}
              on:change={(e) => hpMethod = e.detail} />
            {#if hpMethod === 'roll'}
              <label class="roll"><span>{format($t('levelUp.hpRollValue'), { die: dieSize })}</span>
                <input use:wholePoints={'roll'} type="number" inputmode="numeric" min="1" max={dieSize} step="1" required
                  aria-invalid={gain == null} bind:value={roll} /></label>
              {#if gain == null}
                <p class="missing" role="status">{format($t('levelUp.invalidRoll'), { die: dieSize })}</p>
              {/if}
            {/if}
          {/if}
        </Section>

        <ClassChoices bind:draft />

        <Section title={$t('levelUp.newFeatures')}>
          {#if gained.length}
            {#each gained as feature}
              {@const record = findFeature(feature.id, target) ?? findSubclassFeature(feature.id)}
              {#if record?.description}
                <Benefit title={feature.name} reference={featureReference(feature)} description={record.description} />
              {:else}
                <strong>{feature.name}</strong>
              {/if}
            {/each}
          {:else}<p class="none">{$t('levelUp.nothingNew')}</p>{/if}
          {#if spellcaster}<p class="none">{$t('levelUp.spellsReminder')}</p>{/if}
        </Section>

        {#if errors.length}<p class="missing" role="status">{$t(`levelUp.missing.${errors[0].split(':')[0]}`)}</p>{/if}
      {/if}

      {#if multipleClasses || atMax}
        <details class="manage" open={atMax}>
          <summary>{$t('levelUp.manage')}</summary>
          {#each c.classes as e}
            <button type="button" class="btn" on:click={() => removing = e}>{format($t('levelUp.remove'), { name: className(e.classId) })}</button>
          {/each}
        </details>
      {/if}
    </div>
    <div class="footer">
      <button type="button" class="btn" on:click={() => dispatch('close')}>{$t('levelUp.cancel')}</button>
      {#if !atMax}
        <button type="button" class="btn btn-accent" disabled={!draft || errors.length > 0 || gain == null} on:click={confirm}>
          {draft ? format($t('levelUp.classLevel'), { name: className(target), level: draft.level }) : $t('levelUp.confirm')}
        </button>
      {/if}
    </div>
  {/if}
</Modal>
{/if}

<style>
  .levelup { display: grid; gap: 14px; }
  .newclass { padding: 0 12px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface-2); }
  .newclass summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; font-size: 14px; font-weight: 600; color: var(--text-muted); }
  .newclass[open] summary { color: var(--text); }
  .newclass[open] { padding-bottom: 12px; }
  .roll { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .roll input { width: 96px; min-height: 44px; text-align: center; font-size: 16px; }
  .none { margin: 0; color: var(--text-muted); font-size: 13px; }
  .missing { margin: 0; text-align: center; color: var(--text-muted); font-size: 13px; }
  .manage { padding: 8px 0; }
  .manage summary { cursor: pointer; font-size: 13px; color: var(--text-muted); min-height: 36px; display: flex; align-items: center; }
  .manage .btn { display: block; width: 100%; margin-top: 8px; }
  .footer {
    position: sticky; bottom: 0; display: grid; grid-template-columns: auto 1fr; gap: 10px; margin: 14px -4px 0; padding: 10px 4px calc(6px + env(safe-area-inset-bottom, 0px));
    background: var(--surface); border-top: 1px solid var(--border);
  }
  .footer .btn { min-height: 50px; }
  .btn-accent:disabled { opacity: .45; cursor: not-allowed; }
</style>
