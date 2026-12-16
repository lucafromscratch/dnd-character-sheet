<script>
  import { onMount } from 'svelte'
  import { v4 as uuidv4 } from 'uuid'
  import { character, updateCharacter, addArrayItem, removeArrayItem, updateArrayItem } from '../../stores/character.js'
  import { t, format, gameDataText, gameDataTextById, gameDataSourceName, locale } from '../../i18n/index.js'
  import { getCharacterResourcePools, getSpent, getResourceFeatureRecord, getFeatureClassLevel } from '../../lib/resources.js'
  import { FIGHTING_STYLES, MANEUVERS, loadSpells } from '../../lib/dataAccess.js'
  import { characterLabel } from '../../lib/characterCatalog.js'
  import { featureRecord } from '../../lib/featureRecord.js'
  import { createCustomFeat, customFeatSummary } from '../../lib/customFeat.js'
  import CustomFeatEditor from '../ui/CustomFeatEditor.svelte'
  import MultiSelectPicker from '../ui/MultiSelectPicker.svelte'
  import PanelEditToggle from '../ui/PanelEditToggle.svelte'

  $: c = $character
  let expandedId = null
  let editingFeatureId = null
  let spells = []

  onMount(async () => { spells = await loadSpells() })

  $: pools = getCharacterResourcePools(c)
  $: poolById = Object.fromEntries(pools.map(pool => [pool.id, pool]))

  const spendPoint = (pool, index) => {
    const spent = getSpent(c, pool.id)
    const remaining = pool.total - spent
    // Tapping a filled pip spends one use, tapping a spent pip gives one back.
    const used = index < remaining ? Math.min(pool.total, spent + 1) : Math.max(0, spent - 1)
    updateCharacter({ resources: { ...c.resources, [pool.id]: { ...(c.resources?.[pool.id] || {}), used } } })
  }

  // Le scelte puntano a un catalogo indicato dal privilegio (stili di combattimento, manovre…).

  // Any feature that grants "choose N from a catalog" is offered here, so it
  // works the same whether the feature came from the wizard, the class manager
  // or a level up.
  const CATALOGS = { fightingStyles: () => FIGHTING_STYLES, maneuvers: () => MANEUVERS }

  const featureText = (feat) => {
    const description = typeof feat.description === 'string' && feat.description.trim() !== 'undefined' ? feat.description.trim() : ''
    return description || featureRecord(feat.id, typeof feat.source === 'string' ? feat.source.split(':')[1] : undefined)?.description || ''
  }

  const toggleFeature = (id) => {
    expandedId = expandedId === id ? null : id
    editingFeatureId = null
  }

  const choiceMeta = (featureId) => getResourceFeatureRecord(featureId)?.choice

  const choiceTotal = (feature) => {
    const meta = choiceMeta(feature.id)
    if (!meta?.catalog) return 0
    const level = getFeatureClassLevel(c, feature.id)
    let total = meta.count || 0
    for (const [key, extra] of Object.entries(meta.byLevel || {})) {
      if (level >= Number(key)) total += extra
    }
    return total
  }

  const choiceOptions = (feature) => {
    const meta = choiceMeta(feature.id)
    const catalog = CATALOGS[meta?.catalog]
    if (!catalog) return []
    const chosen = c.featureChoices?.[feature.id] || []
    return catalog()
      .filter(entry => !chosen.includes(entry.id) || true)
      .map(entry => ({ value: entry.id, label: gameDataText(meta.catalog, entry.id, 'name', $locale) }))
  }

  const addChoice = (featureId, optionId) => {
    if (!optionId) return
    const current = c.featureChoices?.[featureId] || []
    if (current.includes(optionId)) return
    updateCharacter({ featureChoices: { ...c.featureChoices, [featureId]: [...current, optionId] } })
  }

  const addChoices = (featureId, optionIds) => {
    updateCharacter({ featureChoices: { ...c.featureChoices, [featureId]: optionIds } })
  }

  const addManualFeature = () => {
    const f = { id: uuidv4(), name: '', description: '', source: $t('features.otherSource') }
    addArrayItem('features', f)
    expandedId = f.id
  }

  const addCustomFeat = () => {
    const feat = { ...createCustomFeat(), customFeat: true, source: $t('features.otherSource') }
    addArrayItem('features', feat)
    expandedId = feat.id
    editingFeatureId = feat.id
  }

  // Group by source for readability (e.g. "Fighter", "Champion", "Elf", "Manual")
  $: grouped = c.features.reduce((acc, f) => {
    const key = f.source || $t('features.otherSource')
    acc[key] = acc[key] || []
    acc[key].push(f)
    return acc
  }, {})
</script>

<div class="card pad">
  <div class="row panel-head">
    <div class="section-title flush">{$t('features.title')}</div>
    <div class="add-actions">
      <button type="button" class="btn btn-compact" on:click={addManualFeature}>{$t('features.addManual')}</button>
      <button type="button" class="btn btn-accent btn-compact" on:click={addCustomFeat}>{$t('customFeat.add')}</button>
    </div>
  </div>

  {#if c.features.length === 0}
    <p class="note-empty">
      {$t('features.noFeaturesYet')}
    </p>
  {/if}

  {#each Object.entries(grouped) as [source, feats]}
    <div class="feature-group">
      <div class="source-label">{gameDataSourceName(source, $locale, c)}</div>
      <div class="stack gap-xs">
        {#each feats as feat (feat.id)}
          {@const pool = poolById[feat.id]}
          {@const spent = pool ? getSpent(c, pool.id) : 0}
          {@const remaining = pool ? pool.total - spent : 0}
          {@const chosen = c.featureChoices?.[feat.id] || []}
          {@const customBenefits = feat.customFeat ? customFeatSummary(feat.benefits, spells, $locale) : []}
          <article class="card feature-card">
            <div class="feature-heading">
              <button type="button" class="feature-expander" aria-expanded={expandedId === feat.id} on:click={() => toggleFeature(feat.id)}>
                <span>{gameDataTextById(feat.id, 'name', $locale, feat.name || $t('common.unnamed'))}</span>
                <span class="feature-chevron" aria-hidden="true">{expandedId === feat.id ? '▲' : '▼'}</span>
              </button>
              {#if expandedId === feat.id}
                <PanelEditToggle editing={editingFeatureId === feat.id} on:toggle={(event) => editingFeatureId = event.detail ? feat.id : null} />
              {/if}
            </div>

            {#if pool}
              <div class="resource-row">
                <span class="resource-pool-label">
                  {#if pool.kind === 'dice'}{$t('features.dicePool')} · {remaining}/{pool.total} {pool.die}{:else}{$t('features.usesPool')} · {remaining}/{pool.total}{/if}
                </span>
                <div class="resource-pips" role="group" aria-label={gameDataTextById(feat.id, 'name', $locale, feat.name)}>
                  {#each Array(pool.total) as _, index}
                    <button
                      type="button"
                      class="resource-pip {index < remaining ? 'available' : 'spent'}"
                      aria-pressed={index >= remaining}
                      aria-label={format($t('features.pipLabel'), { index: index + 1, total: pool.total })}
                      on:click={() => spendPoint(pool, index)}
                    >{pool.kind === 'dice' ? pool.die.replace('d', '') : index + 1}</button>
                  {/each}
                </div>
                <span class="resource-recharge">{$t('features.rechargeOn')} {$t(`features.recharge_${pool.recharge}`)}</span>
              </div>
            {/if}

            {#if chosen.length}
              <div class="resource-row choice-list">
                <span class="resource-pool-label">{$t('features.chosen')}</span>
                <span class="choice-summary">{chosen.map(optionId => characterLabel(c, 'choice', optionId)).join(', ')}</span>
              </div>
            {/if}

            {#if choiceMeta(feat.id)?.catalog && choiceTotal(feat) - chosen.length > 0}
              <div class="resource-row choice-add">
                {#if choiceTotal(feat) === 1 && chosen.length === 0}
                  <span class="resource-pool-label">{$t('features.chooseOne')}</span>
                  <select class="choice-select" on:change={(e) => addChoice(feat.id, e.target.value)}>
                    <option value="">—</option>
                    {#each choiceOptions(feat) as opt}<option value={opt.value}>{opt.label}</option>{/each}
                  </select>
                {:else}
                  <span class="resource-pool-label">{format($t('features.chooseRemaining'), { count: choiceTotal(feat) - chosen.length })}</span>
                  <MultiSelectPicker
                    label={$t('features.chooseOptions')}
                    value={chosen}
                    options={choiceOptions(feat)}
                    maxSelections={choiceTotal(feat)}
                    minSelections={0}
                    searchPlaceholder={$t('common.searchOptions')}
                    on:change={(event) => addChoices(feat.id, event.detail)}
                  />
                {/if}
              </div>
            {/if}

            {#if expandedId === feat.id}
              <div class="feature-body">
                {#if editingFeatureId === feat.id}
                  {#if feat.customFeat}
                    <CustomFeatEditor value={feat} {spells}
                      on:change={(event) => updateArrayItem('features', feat.id, event.detail)} />
                  {:else}
                    <label class="feature-field">
                      <span class="field-label">{$t('features.nameLabel')}</span>
                      <input value={feat.name || ''} on:change={(e) => updateArrayItem('features', feat.id, { name: e.currentTarget.value })} />
                    </label>
                    <label class="feature-field">
                      <span class="field-label">{$t('features.descriptionLabel')}</span>
                      <textarea rows="4" value={feat.description === 'undefined' ? '' : (feat.description || '')} on:change={(e) => updateArrayItem('features', feat.id, { description: e.currentTarget.value })}></textarea>
                    </label>
                  {/if}
                  <button type="button" class="btn btn-danger feature-delete" on:click={() => removeArrayItem('features', feat.id)}>{$t('features.deleteButton')}</button>
                {:else}
                  {#if featureText(feat)}
                    <p class="feature-description">{featureText(feat)}</p>
                  {:else}
                    <p class="feature-description note-empty">{$t('common.noDescription')}</p>
                  {/if}
                  {#each customBenefits as benefit}
                    <p class="feature-description custom-benefit">{benefit}</p>
                  {/each}
                {/if}
              </div>
            {/if}
          </article>
        {/each}
      </div>
    </div>
  {/each}
</div>

<style>
  .add-actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:6px; }
  .feature-card { min-width:0; overflow:hidden; border:1px solid var(--border); }
  .feature-heading { display:flex; align-items:center; gap:8px; min-width:0; padding:6px 8px; }
  .feature-expander { display:flex; align-items:center; justify-content:space-between; gap:12px; flex:1 1 auto; min-width:0; padding:4px 2px; border:0; background:transparent; color:var(--text); font:600 13px var(--font-body); text-align:left; cursor:pointer; }
  .feature-expander > span:first-child { min-width:0; overflow-wrap:anywhere; }
  .feature-chevron { flex:0 0 auto; color:var(--text-muted); font-size:11px; }
  .feature-body { display:grid; gap:10px; min-width:0; padding:10px; border-top:1px solid var(--border); }
  .feature-description { min-width:0; margin:0; color:var(--text-muted); font-size:13px; line-height:1.5; white-space:pre-line; overflow-wrap:anywhere; }
  .custom-benefit { color:var(--text); }
  .feature-field { display:grid; gap:4px; min-width:0; }
  .feature-field input, .feature-field textarea { box-sizing:border-box; width:100%; min-width:0; max-width:100%; }
  .feature-field textarea { resize:vertical; }
  .feature-delete { justify-self:start; min-height:40px; }
  .resource-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    padding: 0 10px 10px;
  }
  .resource-pool-label {
    font-family: var(--font-heading);
    font-size: 10px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .resource-pips { display: flex; gap: 6px; flex-wrap: wrap; }
  .resource-pip {
    min-width: var(--pip);
    min-height: var(--pip);
    padding: 0;
    border-radius: 50%;
    border: 2px solid var(--border-strong);
    background: transparent;
    color: var(--text-muted);
    font: 700 12px var(--font-body);
    cursor: pointer;
  }
  .resource-pip.available { border-color: var(--accent); background: var(--accent); color: var(--accent-text); }
  .resource-pip.spent { border-style: dashed; opacity: 0.65; }
  .resource-recharge { font-size: 11px; color: var(--text-muted); }
  @media (pointer: coarse) {
    .resource-pip { min-width: var(--pip-touch); min-height: var(--pip-touch); font-size: 14px; }
  }
  @media (max-width:600px) {
    .feature-heading { padding:6px; }
    .feature-body { padding:9px; }
    .resource-row { align-items:flex-start; gap:8px; }
    .resource-pool-label { flex:1 1 100%; }
  }
  .feature-group { margin-bottom: 14px; }
  .source-label { margin-bottom: 6px; color: var(--text-muted); font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; }
  .resource-row.choice-list { justify-content: flex-start; gap: 6px; }
  .resource-row.choice-add { justify-content: flex-start; gap: 8px; }
  .choice-summary { font-size: 12px; }
  .choice-select { flex: 1; min-width: 180px; }
</style>
