<script>
  import { customLibrary } from '../../stores/customLibrary.js'
  import { draftFeat } from '../../lib/libraryFeats.js'
  import { createEventDispatcher, onMount, tick } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import { character, flushCharacterSave } from '../../stores/character.js'
  import { askConfirm, showNotice } from '../../stores/dialog.js'
  import { draftWriter } from '../../lib/editorDrafts.js'
  import { normalizeCharacter } from '../../lib/characterModel.js'
  import { getTrait, findFeature, findSubclassFeature, loadSpells } from '../../lib/dataAccess.js'
  import { buildCharacter, autofillDraft } from '../../lib/characterBuilder.js'
  import { wizardDraft, wizardState } from './wizardState.js'
  import Modal from '../ui/Modal.svelte'
  import { openManual } from '../ui/manual.js'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import WizardSummary from './WizardSummary.svelte'
  import ProficiencyNotices from './ProficiencyNotices.svelte'
  import StepSpecies from './StepSpecies.svelte'
  import StepClass from './StepClass.svelte'
  import StepBackground from './StepBackground.svelte'
  import StepAbilities from './StepAbilities.svelte'
  import StepSpells from './StepSpells.svelte'
  import StepReview from './StepReview.svelte'

  const dispatch = createEventDispatcher()
  export let restored
  let { draft, step, visited } = wizardDraft(restored, $customLibrary.data.feats)
  let status = restored ? 'saved' : ''
  let leaving = false
  const writer = draftWriter('wizard', restored, value => status = value)
  let initial = true
  function remember({ libraryFeats, ...choices }, step, visited) {
    if (!initial && !leaving) writer.update({ draft: choices, step, visited })
    initial = false
  }
  $: remember(draft, step, visited)
  async function cancel() {
    if (leaving) return
    leaving = true
    if (await writer.flush() || await askConfirm($t('drafts.leaveFailed'))) dispatch('cancel')
    else leaving = false
  }
  let spells = []
  let content
  let sidebar
  let summaryOpen = false

  onMount(async () => { spells = await loadSpells() })

  function issueLabel(code, translate) {
    const [type, id] = code.split(':')
    if (type === 'asi') return format(translate('wizard.asiAtLevel'), { level: id })
    if (type === 'trait') return getTrait(id).name
    if (type === 'style') return (findFeature(id) ?? findSubclassFeature(id))?.name ?? translate('wizard.missing.style')
    const name = type === 'featChoices' ? draftFeat(draft, id)?.name
      : type === 'prof' ? (findFeature(id) ?? findSubclassFeature(id))?.name : ''
    return [name, translate(`wizard.missing.${type}`)].filter(Boolean).join(' · ')
  }

  $: state = wizardState(draft, step, visited)
  $: ({ steps, index } = state)
  $: issues = state.issues.map(issue => ({ ...issue, label: issueLabel(issue.code, $t) }))
  $: preview = state.canPreview ? buildCharacter(draft, spells) : null
  $: isLast = step === 'review'
  $: canAutofill = Boolean(draft.speciesId || draft.classId || draft.backgroundId)
  function consult(event) {
    const id = { species: draft.speciesId, class: draft.classId, background: draft.backgroundId }[step]
    const type = step === 'abilities' ? 'rule' : step === 'spells' ? 'spell' : isLast ? 'all' : step
    openManual({ type, id, choices: step === 'species' ? draft.speciesChoices : {} }, event.currentTarget)
  }

  async function goTo(target) {
    summaryOpen = false
    step = target
    if (!visited.includes(target)) visited = [...visited, target]
    await tick()
    sidebar.scrollTop = 0
    window.scrollTo({ top: 0 })
    content.focus({ preventScroll: true })
  }

  async function locate({ step: target, code }) {
    if (step !== target) await goTo(target)
    summaryOpen = false
    await tick()
    const field = content.querySelector(`[data-issue~="${CSS.escape(code)}"]`) ?? content
    const details = field.closest('details')
    if (details) details.open = true
    const control = field.querySelector('input:enabled') ?? field.querySelector('button:enabled:not(.manual-info)')
    const focus = control ?? field
    focus.focus({ preventScroll: true })
    focus.scrollIntoView({ block: 'center' })
  }

  async function next() {
    if (issues.length || leaving) return
    if (!isLast) return goTo(steps[index + 1])
    character.set(normalizeCharacter(buildCharacter(draft, spells, { strictFeatChoices: true })))
    leaving = true
    if (await flushCharacterSave()) {
      try { await writer.discard() } catch { await showNotice($t('drafts.removeFailed')) }
    }
    dispatch('finish')
  }
  const autofill = () => { draft = { ...autofillDraft(draft, spells), name: draft.name } }
</script>

<svelte:window on:pagehide={writer.suspend} on:beforeunload={writer.suspend} />
<svelte:document on:visibilitychange={() => document.hidden && writer.suspend()} />
<div class="wizard" inert={leaving}>
  <header class="topbar">
    <div class="toolbar">
      <button type="button" class="tool" on:click={cancel} aria-label={$t('wizard.cancel')}
        title={$t(status ? 'drafts.keep' : 'wizard.cancel')}>
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
      <h1>
        <span class="desktop-title">{$t('wizard.title')}</span>
        <span class="mobile-title">{$t(`wizard.steps.${step}`)}<small>{format($t('wizard.stepOf'), { current: index + 1, total: steps.length })}</small></span>
      </h1>
      <button type="button" class="tool show-summary" aria-label={$t('wizard.summary')} aria-haspopup="dialog" on:click={() => summaryOpen = true}>
        <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2Z"/></svg>
        <span>{$t('wizard.summary')}</span>
      </button>
      <button type="button" class="tool" on:click={consult} aria-haspopup="dialog" aria-label={$t('wizard.consultManual')} title={$t('wizard.consultManual')}>
        <RuleIcon />
        <span>{$t('appSection.encyclopedia')}</span>
      </button>
      <button type="button" class="tool auto" disabled={!canAutofill} on:click={autofill} aria-label={$t('wizard.autofill')} title={$t('wizard.autofill')}>
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Zm7 11 .8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14Z" /></svg>
        <span>{$t('wizard.fill')}</span>
      </button>
    </div>

    <nav aria-label={$t('wizard.title')}>
      {#each steps as item, i}
        {@const complete = visited.includes(item) && !state.errors[item].length && step !== item}
        <button type="button" class:complete disabled={!state.reachable.includes(item)} aria-current={step === item ? 'step' : undefined} on:click={() => goTo(item)}>
          <span>{complete ? '✓' : i + 1}</span> {$t(`wizard.steps.${item}`)}
        </button>
        {#if i < steps.length - 1}<div class="line" class:past={i < index}></div>{/if}
      {/each}
    </nav>
    <div class="progress" role="progressbar" aria-label={$t('wizard.title')} aria-valuemin="1" aria-valuemax={steps.length} aria-valuenow={index + 1}>
      <span style:width={`${((index + 1) / steps.length) * 100}%`}></span>
    </div>
  </header>

  <div class="workspace">
    <section class="content" bind:this={content} tabindex="-1" aria-label={$t(`wizard.steps.${step}`)}>
      <ProficiencyNotices bind:draft warnings={state.warnings} />
      {#if step === 'species'}<StepSpecies bind:draft {spells} />
      {:else if step === 'class'}<StepClass bind:draft {spells} />
      {:else if step === 'background'}<StepBackground bind:draft {spells} />
      {:else if step === 'abilities'}<StepAbilities bind:draft {preview} />
      {:else if step === 'spells'}<StepSpells bind:draft {spells} />
      {:else if preview}<StepReview bind:draft {preview} {steps} on:navigate={(event) => goTo(event.detail)} />
      {/if}
    </section>
    <aside bind:this={sidebar}>
      <WizardSummary {draft} {preview} {state} {issues} on:navigate={(event) => goTo(event.detail)} on:locate={(event) => locate(event.detail)} />
    </aside>
  </div>

  <footer class="actions">
    {#if index > 0}<button type="button" class="btn back" on:click={() => goTo(steps[index - 1])}>← {$t('wizard.back')}</button>{/if}
    <div class="status" role="status">
      {#if status}<small>{$t('drafts.' + status)}</small>{/if}
      {#if issues.length}
        <button type="button" class="missing" on:click={() => locate(issues[0])}>{issues[0].label}</button>
      {/if}
    </div>
    <button type="button" class="btn btn-accent forward" disabled={issues.length > 0} on:click={next}>
      {isLast ? $t('wizard.create') : $t('wizard.next') + ' →'}
    </button>
  </footer>
</div>

{#if summaryOpen}
  <Modal title={$t('wizard.summary')} on:close={() => summaryOpen = false}>
    <WizardSummary mobile {draft} {preview} {state} {issues} on:navigate={(event) => goTo(event.detail)} on:locate={(event) => locate(event.detail)} />
  </Modal>
{/if}

<style>
  .wizard { --gutter: 14px; display: flex; flex-direction: column; min-height: 100dvh; }
  .topbar, .actions { position: sticky; z-index: 10; padding-inline: max(var(--gutter), (100% - 1280px) / 2 + var(--gutter)); background: var(--surface); }
  .topbar { top: 0; border-bottom: 1px solid var(--border); padding-top: env(safe-area-inset-top, 0px); }
  .toolbar { display: flex; align-items: center; min-height: 60px; margin-inline: -8px; }
  h1 { margin: 0 auto 0 6px; font-size: 16px; letter-spacing: -.025em; }
  small { display: block; color: var(--text-muted); font: 400 12px var(--font-body); letter-spacing: normal; }
  .desktop-title, .tool span, nav, aside { display: none; }
  svg { height: 21px; width: 21px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .tool, nav button, .missing { border: 0; background: transparent; color: var(--text); font: 600 14px var(--font-body); cursor: pointer; }
  .tool { display: flex; gap: 8px; align-items: center; justify-content: center; min-height: 44px; min-width: 44px; padding: 0; border-radius: var(--radius); }
  .tool:enabled:hover, nav button:enabled:hover { background: var(--surface-2); }
  .tool.auto { color: var(--accent); }
  .tool:disabled, .forward:disabled { opacity: .48; cursor: not-allowed; }
  .progress { height: 3px; margin-inline: calc(-1 * var(--gutter)); background: var(--border); }
  .progress span { display: block; height: 100%; background: var(--accent); }
  .workspace { flex: 1; width: 100%; max-width: 1280px; margin: 0 auto; padding: 20px var(--gutter) 26px; }
  .content { min-width: 0; overflow-wrap: anywhere; outline: none; container-type: inline-size; }
  .content :global(:is(button, input, summary)) { scroll-margin-block: 86px 120px; }
  .actions { bottom: 0; display: flex; align-items: center; gap: 10px; padding-block: 10px calc(10px + env(safe-area-inset-bottom, 0px)); border-top: 1px solid var(--border); }
  .status { flex: 1; text-align: center; }
  .missing { padding: 4px; color: var(--text-muted); font-weight: 500; text-decoration: underline dotted; text-underline-offset: 3px; }
  .missing:hover { color: var(--accent); }
  .actions .btn { transition-property: background-color, border-color, color; min-height: 48px; font-size: 15px; border-radius: var(--radius); }
  .forward { flex: 1; }
  @media (max-width: 699px) {
    .actions { flex-wrap: wrap; row-gap: 4px; padding-top: 6px; }
    .status { order: -1; flex-basis: 100%; }
    .status:empty { display: none; }
    .missing { font-size: 13px; }
  }
  @media (min-width: 700px) {
    .wizard { --gutter: 24px; }
    .toolbar { min-height: 66px; gap: 4px; }
    h1 { font-size: 20px; }
    .desktop-title, .tool span { display: inline; }
    .mobile-title, .progress { display: none; }
    .tool { padding-inline: 10px; }
    nav { display: flex; align-items: center; gap: 6px; padding-block: 6px 12px; }
    nav button { display: flex; align-items: center; gap: 7px; padding: 6px; min-height: 42px; border-radius: var(--radius); font-size: clamp(12px, 1.3vw, 15px); }
    nav button:disabled { color: var(--text-muted); cursor: default; font-weight: 500; }
    nav button span { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; border: 1px solid var(--border-strong); font-size: 13px; }
    nav button[aria-current] { color: var(--accent); }
    nav button[aria-current] span { color: var(--accent-text); background: var(--accent); border-color: var(--accent); }
    .complete span { background: var(--selected-bg); color: var(--accent); border-color: transparent; }
    .line { height: 1px; flex: 1; background: var(--border); }
    .line.past { background: var(--accent); }
    .workspace { padding-block: 28px 40px; }
    .content :global(:is(button, input, summary)) { scroll-margin-block: 150px 92px; }
    .actions { padding-block: 14px; }
    .actions .btn { padding-inline: 26px; }
    .forward { flex: 0 0 auto; min-width: 170px; }
  }
  @media (min-width: 700px) and (max-width: 819px) {
    .show-summary span { display: none; }
    nav { gap: 3px; }
    nav button { padding-inline: 3px; gap: 4px; }
  }
  @media (min-width: 1024px) {
    .wizard { --gutter: 32px; }
    .show-summary { display: none; }
    nav { gap: 14px; }
    nav button { gap: 10px; }
    nav button span { width: 30px; height: 30px; }
    .workspace { display: grid; grid-template-columns: minmax(0, 1fr) clamp(284px, 25vw, 336px); gap: 32px; align-items: start; }
    aside { display: block; position: sticky; top: 156px; max-height: calc(100dvh - 252px); overflow: auto; }
  }
  @media (min-width: 1024px) and (max-width: 1130px) {
    .wizard { --gutter: 24px; }
    .workspace { gap: 22px; }
  }
  @media (max-height: 540px) {
    .topbar, aside { position: static; max-height: none; }
    .content :global(:is(button, input, summary)) { scroll-margin-top: 12px; }
  }
</style>
