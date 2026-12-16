<script>
  import { createEventDispatcher, onMount, tick } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import { character } from '../../stores/character.js'
  import { normalizeCharacter } from '../../lib/characterModel.js'
  import { getBackground, getClass, getSpecies, loadSpells } from '../../lib/dataAccess.js'
  import { createDraft, validateStep, buildCharacter, autofillDraft, getSpellRequirements } from '../../lib/characterBuilder.js'
  import { buildReferenceEntries } from '../../lib/reference.js'
  import Modal from '../ui/Modal.svelte'
  import ReferenceTab from '../tabs/ReferenceTab.svelte'
  import StepSpecies from './StepSpecies.svelte'
  import StepClass from './StepClass.svelte'
  import StepBackground from './StepBackground.svelte'
  import StepAbilities from './StepAbilities.svelte'
  import StepSpells from './StepSpells.svelte'
  import StepReview from './StepReview.svelte'

  const dispatch = createEventDispatcher()

  let draft = createDraft()
  let index = 0
  let spells = []
  let scroller
  let manualOpen = false
  let manualRequest = null

  onMount(async () => { spells = await loadSpells() })

  // Il passo "Incantesimi" esiste solo per chi lancia incantesimi.
  $: steps = ['species', 'class', 'background', 'abilities', ...(getSpellRequirements(draft) ? ['spells'] : []), 'review']
  $: step = steps[Math.min(index, steps.length - 1)]
  $: manualType = ['species', 'class', 'background', 'spells'].includes(step) ? step : step === 'abilities' ? 'rule' : 'all'
  $: manualQuery = step === 'species' ? getSpecies(draft.speciesId)?.name ?? ''
    : step === 'class' ? getClass(draft.classId)?.name ?? ''
      : step === 'background' ? getBackground(draft.backgroundId)?.name ?? '' : ''
  $: errors = validateStep(draft, step)
  $: canAutofill = Boolean(draft.speciesId || draft.classId || draft.backgroundId)
  $: isLast = index >= steps.length - 1
  $: missing = errors.length ? $t(`wizard.missing.${errors[0].split(':')[0]}`) : ''
  $: manualDetailTitle = manualRequest
    ? buildReferenceEntries(spells).find((entry) => entry.id === `${manualRequest.type}:${manualRequest.id}`)?.name ?? ''
    : $t('wizard.manualTitle')

  const goTo = async (i) => {
    index = Math.max(0, Math.min(steps.length - 1, i))
    await tick()
    scroller?.scrollTo({ top: 0 })
    window.scrollTo({ top: 0 })
  }
  const next = () => (isLast ? finish() : goTo(index + 1))
  const autofill = () => { draft = { ...autofillDraft(draft, spells), name: draft.name } }
  const openManual = (request = null) => {
    manualRequest = request
    manualOpen = true
  }
  const finish = () => {
    const finalDraft = draft.name.trim() ? draft : { ...draft, name: $t('wizard.unnamed') }
    if (validateStep(finalDraft, 'review').length) return
    character.set(normalizeCharacter(buildCharacter(finalDraft, spells, { strictFeatChoices: true })))
    dispatch('finish')
  }
</script>

<div class="wizard" bind:this={scroller}>
  <header class="topbar">
    <button type="button" class="icon" on:click={() => dispatch('cancel')} aria-label={$t('wizard.cancel')}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><path d="M6 6l12 12M18 6 6 18" /></svg>
    </button>
    <div class="title">
      <strong class="font-heading">{$t(`wizard.steps.${step}`)}</strong>
      <small>{format($t('wizard.stepOf'), { current: index + 1, total: steps.length })}</small>
    </div>
    <div class="tools">
      <button type="button" class="icon manual" on:click={() => openManual()} aria-label={$t('wizard.consultManual')} title={$t('wizard.consultManual')}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16ZM4 5.5v16M8 7h8M8 11h8" /></svg>
      </button>
      <button type="button" class="icon auto" disabled={!canAutofill} on:click={autofill} aria-label={$t('wizard.autofill')} title={$t('wizard.autofill')}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Zm7 11 .8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14Z" /></svg>
      </button>
    </div>
    <div class="progress" role="progressbar" aria-valuemin="1" aria-valuemax={steps.length} aria-valuenow={index + 1}>
      <span style="--progress: {((index + 1) / steps.length) * 100}%"></span>
    </div>
  </header>

  <main class="content">
    {#if step === 'species'}<StepSpecies bind:draft on:manualLookup={(event) => openManual(event.detail)} />
    {:else if step === 'class'}<StepClass bind:draft on:manualLookup={(event) => openManual(event.detail)} />
    {:else if step === 'background'}<StepBackground bind:draft {spells} on:manualLookup={(event) => openManual(event.detail)} />
    {:else if step === 'abilities'}<StepAbilities bind:draft />
    {:else if step === 'spells'}<StepSpells bind:draft {spells} on:manualLookup={(event) => openManual(event.detail)} />
    {:else}<StepReview bind:draft {spells} />
    {/if}
  </main>

  <footer class="actions">
    {#if missing}<p class="missing" role="status">{missing}</p>{/if}
    <div class="buttons">
      {#if index > 0}<button type="button" class="btn back" on:click={() => goTo(index - 1)}>{$t('wizard.back')}</button>{/if}
      <button type="button" class="btn btn-accent forward" disabled={errors.length > 0} on:click={next}>
        {isLast ? $t('wizard.create') : $t('wizard.next')}
      </button>
    </div>
  </footer>
</div>

{#if manualOpen}
  <Modal title={manualDetailTitle} overlayLevel={1500} on:close={() => manualOpen = false}>
    <ReferenceTab
      initialType={manualRequest?.type ?? manualType}
      initialQuery={manualRequest?.query ?? manualQuery}
      initialEntryId={manualRequest ? `${manualRequest.type}:${manualRequest.id}` : ''}
      detailOnly={Boolean(manualRequest)}
      detailDescription={manualRequest?.range ? `Hai Scurovisione con gittata ${manualRequest.range} metri: nell'oscurità fioca vedi come se fosse luce intensa e nell'oscurità come se fosse luce fioca.` : ''}
    />
  </Modal>
{/if}

<style>
  svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .wizard { display: flex; flex-direction: column; min-height: 100dvh; max-width: 760px; margin: 0 auto; background: var(--bg); }
  .topbar {
    position: sticky; top: 0; z-index: 10; display: grid; grid-template-columns: 48px 1fr 96px; align-items: center; gap: 4px;
    padding: calc(6px + env(safe-area-inset-top, 0px)) 8px 8px; background: var(--surface); border-bottom: 1px solid var(--border);
  }
  .icon { width: 48px; height: 48px; display: grid; place-items: center; border: 0; border-radius: var(--radius); background: transparent; color: var(--text); cursor: pointer; }
  .icon:disabled { opacity: .35; }
  .icon.auto { color: var(--accent); }
  .tools { display: flex; }
  .title { display: grid; justify-items: center; text-align: center; }
  .title strong { font-size: 17px; }
  .title small { color: var(--text-muted); font-size: 12px; }
  .progress { grid-column: 1 / -1; height: 3px; margin-top: 4px; background: var(--border); border-radius: 2px; overflow: hidden; }
  .progress span { display: block; width: var(--progress, 0%); height: 100%; background: var(--accent); transition: width .25s; }
  .content { flex: 1; padding: 14px 14px 24px; }
  .actions {
    position: sticky; bottom: 0; z-index: 10; display: grid; gap: 6px; padding: 10px 14px calc(10px + env(safe-area-inset-bottom, 0px));
    background: var(--surface); border-top: 1px solid var(--border); box-shadow: 0 -2px 10px rgb(0 0 0 / 6%);
  }
  .missing { margin: 0; text-align: center; color: var(--text-muted); font-size: 13px; }
  .buttons { display: grid; grid-template-columns: auto 1fr; gap: 10px; }
  .buttons .back { min-height: 52px; padding: 0 22px; }
  .buttons .forward { grid-column: 2; min-height: 52px; font-size: 16px; }
  .buttons:has(.back) { grid-template-columns: auto 1fr; }
  .buttons:not(:has(.back)) { grid-template-columns: 1fr; }
  .buttons:not(:has(.back)) .forward { grid-column: 1; }
  .btn-accent:disabled { opacity: .45; cursor: not-allowed; }
  @media (min-width: 900px) {
    .wizard { border-inline: 1px solid var(--border); }
    .content { padding: 22px 28px 32px; }
  }
</style>
