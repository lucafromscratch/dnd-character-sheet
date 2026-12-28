<script>
  import { createEventDispatcher } from 'svelte'
  import { character, updateCharacter } from '../../stores/character.js'
  import { t } from '../../i18n/index.js'
  import { changeFeat, chosenBenefits, libraryFeat, previousFeat, revokeFeat, sheetKnowledge } from '../../lib/libraryFeats.js'
  import { FeatChoiceError } from '../../lib/effectAdapter.js'
  import Modal from '../ui/Modal.svelte'
  import FeatChoiceFields from '../wizard/FeatChoiceFields.svelte'

  export let model
  export let entry = null
  const dispatch = createEventDispatcher()
  const original = $character
  const previous = entry ?? previousFeat($character, model)
  let selections = previous?.acquired.selections ?? {}
  const base = previous ? revokeFeat(original, previous) : original
  $: known = sheetKnowledge(base)
  $: feat = libraryFeat(model, known)
  $: duplicate = known.feats.includes(feat.id)
  $: state = { skillProficiencies: known.skills, skillExpertise: known.expertise }
  $: valid = complete(feat, selections, state)
  function complete(feat, picks, state) {
    try {
      chosenBenefits(feat, picks, state)
      return true
    } catch (error) {
      if (error instanceof FeatChoiceError) return false
      throw error
    }
  }

  function confirm() {
    if (!valid || duplicate) return
    if (updateCharacter(changeFeat(original, model, selections, previous), original)) dispatch('save', feat.id)
  }
</script>

<Modal stale={original !== $character} title={model.name} wide on:close>
  {#if duplicate}
    <p>{$t('custom.alreadyLearned')}</p>
  {:else}
    {#if previous && !entry}<p>{$t('custom.convert')}</p>{/if}
    {#if !feat.choices.length}<p>{$t('custom.noChoices')}</p>{/if}
    <FeatChoiceFields {feat} {selections} selectionKey={feat.id} {...state}
      on:change={e => selections = e.detail.selections} />
  {/if}
  <div class="modal-actions">
    <button class="btn" on:click={() => dispatch('close')}>{$t('common.cancel')}</button>
    {#if !duplicate}
      <button class="btn btn-accent" disabled={!valid} on:click={confirm}>{$t('sheet.save')}</button>
    {/if}
  </div>
</Modal>
