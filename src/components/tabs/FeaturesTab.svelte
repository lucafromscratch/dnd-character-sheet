<script>
  import CustomLabel from '../ui/CustomLabel.svelte'
  import { customLibrary } from '../../stores/customLibrary.js'
  import { customChoices } from '../../lib/catalogChoices.js'
  import { fromCustomModel } from '../../lib/sheetEntries.js'
  import CatalogPicker from '../ui/CatalogPicker.svelte'
  import { normalizeSearch } from '../ui/selection.js'
  import Choice from '../ui/Choice.svelte'
  import { revealEntry } from '../ui/revealEntry.js'
  import { manualCatalog } from '../ui/manual.js'
  import { totalLevel } from '../../lib/dndCalc.js'
  import { featureGroups } from '../../lib/sheetFeatures.js'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import ManualInfoButton from '../ui/ManualInfoButton.svelte'
  import RuleLink from '../ui/RuleLink.svelte'
  import GrantTable from '../ui/GrantTable.svelte'
  import Benefit from '../ui/Benefit.svelte'
  import EntryActions from '../ui/EntryActions.svelte'
  import EntryEditor from '../ui/EntryEditor.svelte'
  import { character, updateCharacter, addArrayItem, removeArrayItem, updateArrayItem } from '../../stores/character.js'
  import { t, format, gameDataText, locale } from '../../i18n/index.js'
  import { getCharacterResourcePools, getSpent, getResourceFeatureRecord, getFeatureClassLevel } from '../../lib/resources.js'
  import { FIGHTING_STYLES, MANEUVERS, SPELLS } from '../../lib/dataAccess.js'
  import { characterLabel } from '../../lib/characterCatalog.js'
  import { customFeatSummary } from '../../lib/customFeat.js'
  import MultiSelectPicker from '../ui/MultiSelectPicker.svelte'
  import PanelEditToggle from '../ui/PanelEditToggle.svelte'

  $: c = $character
  let editing = false
  let editor = null
  let groupsRoot
  let picker = false
  let query = ''
  $: custom = customChoices($customLibrary, ['traits', 'feats'])
  $: results = custom.filter(row => normalizeSearch(row.name).includes(normalizeSearch(query)))
  function addModel(row) {
    picker = false
    const entry = fromCustomModel(row.customGroup, row.model)
    addArrayItem('features', entry)
    revealEntry(groupsRoot, entry.id)
  }
  $: groups = featureGroups(c, manualCatalog($t).index, $t)
  $: classGroups = groups.filter(group => ['class', 'subclass'].includes(group.kind))
  $: otherGroups = groups.filter(group => !classGroups.includes(group))
  $: columns = [classGroups, otherGroups].filter(column => column.length)

  function jump(id) {
    const target = [...groupsRoot.querySelectorAll('[data-group]')].find(el => el.dataset.group === id)
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'start' })
  }

  function save(entry) {
    if (editor.copy || !editor.entry) addArrayItem('features', entry)
    else updateArrayItem('features', entry.id, entry)
    editor = null
    revealEntry(groupsRoot, entry.id)
  }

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

  const choiceMeta = (featureId) => getResourceFeatureRecord(featureId)?.choice

  const choiceTotal = (c, feature) => {
    const meta = choiceMeta(feature.id)
    if (!meta?.catalog) return 0
    const level = getFeatureClassLevel(c, feature.id)
    let total = meta.count || 0
    for (const [key, extra] of Object.entries(meta.byLevel || {})) {
      if (level >= Number(key)) total += extra
    }
    return total
  }

  const choiceOptions = (feature, chosen) => {
    const meta = choiceMeta(feature.id)
    const catalog = CATALOGS[meta?.catalog]
    const available = (catalog?.() ?? []).map(entry => ({
      value: entry.id, label: gameDataText(meta.catalog, entry.id, 'name', $locale),
      reference: { type: meta.catalog === 'maneuvers' ? 'rule' : 'feat', id: entry.id },
    }))
    const missing = chosen.filter(id => !available.some(option => option.value === id))
    return [...missing.map(id => ({ value: id, label: characterLabel(c, 'choice', id), disabled: true })), ...available]
  }

  const addChoices = (featureId, optionIds) => {
    updateCharacter({ featureChoices: { ...c.featureChoices, [featureId]: optionIds } })
  }

</script>

<div class="features">
  <div class="tools">
    <h2>{$t('features.title')}</h2>
    <PanelEditToggle {editing} on:toggle={event => editing = event.detail} />
  </div>
  {#if editing || !groups.length}
    <div class="actions">
      {#if custom.length}
        <button type="button" class="btn" on:click={() => { query = ''; picker = true }}>{$t('custom.choose')}</button>
      {/if}
      <button type="button" class="btn" on:click={() => editor = {}}>{$t('sheet.newFeature')}</button>
      <button type="button" class="btn btn-accent" on:click={() => editor = { feat: true }}>{$t('customFeat.add')}</button>
    </div>
  {/if}
  {#if !groups.length}
    <p class="note-empty">{$t('features.noFeaturesYet')}</p>
  {:else if groups.length > 1}
    <nav aria-label={$t('sheet.jump')}>
      {#each groups as group}
        <button type="button" on:click={() => jump(group.id)}>{group.name}</button>
      {/each}
    </nav>
  {/if}

  <div class="columns" class:split={columns.length > 1} bind:this={groupsRoot}>
    {#each columns as column}
      <div class="column">
        {#each column as group (group.id)}
          <section class="card feature-group" tabindex="-1" data-group={group.id}>
            <header>
              <RuleIcon type={group.kind === 'personal' ? 'feat' : group.kind} />
              <h3>{group.name}</h3>
              <span class="count">{group.items.length === 1 ? $t('sheet.oneEntry') : format($t('sheet.entries'), { count: group.items.length })}</span>
              {#if group.reference}<ManualInfoButton reference={group.reference} name={group.name} />{/if}
            </header>
            {#each group.items as item}
              {@const feat = item.feature}
              {@const pool = poolById[feat.id]}
              {@const remaining = pool ? pool.total - getSpent(c, pool.id) : 0}
              {@const chosen = c.featureChoices[feat.id] ?? []}
              {@const limit = choiceTotal(c, feat)}
              <article class="feature-card" data-id={feat.id}>
                <Benefit title={item.title} icon={item.icon} description={item.description}
                  summary={item.summary} reference={item.reference} level={feat.level}>
                  {#if feat.customRef}<CustomLabel entry={feat} />{/if}
                  {#if item.picks.length}<p class="selection">{item.picks.join(' · ')}</p>{/if}
                  {#if feat.customFeat}
                    <small>{$t('customFeat.defaultName')}</small>
                    {#each customFeatSummary(feat.benefits, SPELLS, $locale) as line}<p class="selection">{line}</p>{/each}
                  {/if}
                </Benefit>
                {#if item.grants.length}<GrantTable grants={item.grants} currentLevel={totalLevel(c)} />{/if}
                {#if pool}
                  <div class="resource-row">
                    <div class="resource-pool-label">
                      {pool.kind === 'dice' ? $t('features.dicePool') : $t('features.usesPool')} · {remaining}/{pool.total} {pool.die ?? ''}
                    </div>
                    <div class="resource-pips" role="group" aria-label={item.title}>
                      {#each Array(pool.total) as _, i}
                        <button type="button" class="resource-pip" class:available={i < remaining} class:spent={i >= remaining}
                          aria-pressed={i >= remaining} aria-label={format($t('features.pipLabel'), { index: i + 1, total: pool.total })}
                          on:click={() => spendPoint(pool, i)}>{pool.kind === 'dice' ? pool.die?.replace('d', '') : i + 1}</button>
                      {/each}
                    </div>
                    <span class="resource-recharge">
                      {#if pool.shortRestRegain && pool.shortRestRegain < pool.total}
                        {format($t('sheet.regainSome'), { count: pool.shortRestRegain })}
                      {:else}
                        {$t('features.rechargeOn')} {$t('features.recharge_' + pool.recharge)}
                      {/if}
                    </span>
                  </div>
                {/if}
                {#if editing && limit}
                  {#if limit === 1}
                    <Choice compact label={$t('features.chooseOne')} value={chosen[0] ?? ''} options={choiceOptions(feat, chosen)}
                      on:change={event => addChoices(feat.id, [event.detail])} />
                  {:else}
                    <MultiSelectPicker compact showMaxCount label={$t('features.chooseOptions')} value={chosen}
                      options={choiceOptions(feat, chosen)} maxSelections={limit}
                      on:change={event => addChoices(feat.id, event.detail)} />
                  {/if}
                {:else if item.choices.length}
                  <div class="choices">
                    {#each item.choices as option}
                      <RuleLink reference={option.reference} name={option.name} />
                    {/each}
                  </div>
                {:else if limit}
                  <button type="button" class="btn" on:click={() => editing = true}>{$t('features.chooseOptions')}</button>
                {/if}
                {#if editing}
                  <EntryActions official={item.official} name={item.title} removable={!item.official}
                    on:edit={() => editor = { entry: feat }}
                    on:copy={() => editor = { entry: { ...feat, name: item.title, description: item.description }, copy: true }}
                    on:remove={() => removeArrayItem('features', feat.id)} />
                {/if}
              </article>
            {/each}
          </section>
        {/each}
      </div>
    {/each}
  </div>
</div>

{#if picker}
  <CatalogPicker title={$t('custom.title')} placeholder={$t('custom.search')} bind:query {results}
    addedNames={[]} count={0} owned={new Set()} filtered={false} describe={row => $t('custom.' + row.customGroup)}
    on:add={e => addModel(e.detail)} on:close={() => picker = false} />
{/if}
{#if editor}
  <EntryEditor kind="feature" {...editor} on:save={event => save(event.detail)} on:close={() => editor = null} />
{/if}

<style>
  .features { container-type: inline-size; --ink: color-mix(in srgb, var(--accent) 70%, var(--text)); }
  .tools, header, .actions, .choices, nav { display: flex; align-items: center; gap: 10px; }
  .tools { justify-content: space-between; margin-bottom: 12px; }
  h2 { font: 700 21px/1.3 var(--font-title); margin: 0; }
  .actions, .choices { flex-wrap: wrap; margin-bottom: 10px; }
  nav {
    position: sticky; top: calc(34px + env(safe-area-inset-top, 0px)); z-index: 4;
    background: var(--bg); overflow-x: auto; scrollbar-width: thin; padding: 6px 0 10px;
  }
  nav button { white-space: nowrap; border: 1px solid var(--border); background: var(--surface); color: var(--ink); font: 600 14px var(--font-body); border-radius: var(--radius-pill); padding: 8px 14px; cursor: pointer; min-height: 42px; }
  nav button:hover { border-color: var(--accent); }
  .columns, .column, article { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; align-items: start; min-width: 0; }
  .feature-group { scroll-margin-block: 62px 96px; padding: 0 16px; overflow-wrap: anywhere; }
  header { color: var(--ink); padding: 10px 0; min-height: 56px; }
  h3 { font: 700 18px var(--font-title); margin: 0; }
  .count { flex: none; margin-right: auto; font-size: 13px; color: var(--text-muted); }
  article { gap: 8px; border-top: 1px solid var(--border); padding-block: 16px; scroll-margin-block: 60px 100px; }
  .selection { margin: 6px 0; font-size: 14px; font-weight: 600; }
  small { color: var(--text-muted); }
  @container (max-width: 809px) {
    .feature-group, article { scroll-margin-block-start: calc(106px + env(safe-area-inset-top, 0px)); }
  }
  @container (min-width: 810px) {
    .split { grid-template-columns: minmax(0, 1.18fr) minmax(0, 1fr); }
    .feature-group { padding: 0 20px; }
    nav { display: none; }
  }
  .resource-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    padding: 10px; background: var(--surface-2); border-radius: var(--radius);
  }
  .resource-pool-label {
    font-family: var(--font-heading);
    font-size: 12px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .resource-pips { display: flex; gap: 6px; flex-wrap: wrap; }
  .resource-pip {
    min-width: max(36px, var(--pip));
    min-height: max(36px, var(--pip));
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
  .resource-recharge { font-size: 13px; color: var(--text-muted); }
  @media (pointer: coarse) {
    .resource-pip { min-width: var(--pip-touch); min-height: var(--pip-touch); font-size: 14px; }
  }
  @media (max-width:600px) {
    .resource-row { align-items:flex-start; gap:8px; }
    .resource-pool-label { flex:1 1 100%; }
  }
</style>
