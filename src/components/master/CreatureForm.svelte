<script>
  import { wholePoints } from '../ui/wholePoints.js'
  import Modal from '../ui/Modal.svelte'
  import SpellEditor from './SpellEditor.svelte'
  import Defenses from './Defenses.svelte'
  import DamageSelect from './DamageSelect.svelte'
  import { isMelee } from '../../lib/tableReactions.js'
  import { ARMORS } from '../../lib/dataAccess.js'
  import { armorSpec, categories, shieldSlot } from '../../lib/tableArmor.js'
  import { handSides } from '../../lib/combatHands.js'
  import { ammoLimit, correctAmmo, counterLimit } from '../../lib/tableGear.js'
  import { lifeOf } from '../../lib/tableLife.js'
  import { t } from '../../i18n/index.js'
  import { archiveRows, normalizeCharacter } from '../../stores/archive.js'
  import { fullCharacter } from '../../lib/characterArchive.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { distanceToFeet, feetToDistanceNumber } from '../../lib/distance.js'
  import { blankCreature, detached, fromSheet, integer, modes, sizes, teams, validCreature } from '../../lib/creatures.js'

  export let initial = null
  export let template = false
  export let catalog = []
  export let participants = []
  export let ground = []
  export let busy
  export let submit
  export let close
  const adding = !template && !initial
  const copy = p => ({ ...blankCreature(p.team), ...structuredClone(p) })
  let p = copy(initial ?? blankCreature('hero'))
  let count = 1
  let source = ''
  let link = true
  let sourceRow
  let loading = false
  let selection = 0
  let problem = ''
  const armorSetup = p => ({ dex: p.armorProfile?.dex ?? 0, str: p.armorProfile?.str ?? 10,
    trained: [...(p.armorProfile?.trained ?? categories)], items: [] })
  let armor = armorSetup(p)
  let protection = ARMORS[0]
  $: configure = manual && (!round || adding) && p.worn == null && shieldSlot(p) == null
  let choices = { right: '', left: '' }
  let objects = { right: '', left: '' }
  let material = 'diamond', value = 300, quantity = 1
  export let round = 0
  let age = initial?.deathRound == null ? undefined : round - initial.deathRound
  $: manual = !p.binding && !p.sheetId
  function addMaterial() {
    p.counters = [...(p.counters ?? []), { effect: 'component', material, value, type: 'item',
      name: $t('returning.' + material), cost: 'free', total: quantity, remaining: quantity }]
  }
  $: sheets = $archiveRows.filter(r => !r.trashedAt && !participants.some(other => other.sheetId === r.sheet.meta.id))
  $: valid = validCreature(p) && integer(count, 1, 50)
  function changeTeam(team) {
    selection++
    loading = false
    choices = { right: '', left: '' }
    source = ''
    sourceRow = null
    count = 1
    problem = ''
    p = blankCreature(team)
    armor = armorSetup(p)
  }
  async function load(value) {
    const request = ++selection
    loading = false
    choices = { right: '', left: '' }
    source = value
    sourceRow = null
    count = 1
    problem = ''
    if (!source) p = blankCreature(p.team)
    else if (p.team === 'hero') {
      const card = sheets.find(r => r.sheet.meta.id === source)
      loading = true
      try {
        const row = await fullCharacter(card)
        if (request !== selection) return
        p = fromSheet(normalizeCharacter(row.sheet), $t)
        sourceRow = card
      } catch {
        if (request !== selection) return
        problem = 'live.syncFailed'
        source = ''
        p = blankCreature('hero')
      } finally { if (request === selection) loading = false }
    }
    else p = { ...copy(catalog.find(r => r.id === source).creature), team: p.team }
    armor = armorSetup(p)
  }
  function maximum(value) {
    // A numeric input is temporarily empty while replacing its contents.
    // A template has no separate current-HP field to correct afterwards.
    if (template || !Number.isFinite(p.hp) || p.hp === p.maxHp || p.hp > value) p.hp = value
    p.maxHp = value
  }
  const feet = value => value === '' ? null : Math.round(distanceToFeet(value, $distanceUnit))
  async function save() {
    if (!valid || busy || loading) return
    const creature = structuredClone(p)
    if (manual && !p.load?.length && handSides.some(side => choices[side])) {
      creature.grip = { right: null, left: null }
      creature.load = []
      for (const side of handSides) {
        const choice = choices[side]
        if (!choice) continue
        const attack = creature.attacks[Number(choice)]
        if (!attack && !objects[side]?.trim()) { problem = 'encounter.formProblem'; return }
        const slot = creature.load.length
        if (attack) attack.weapon = slot
        creature.load.push(attack ? { kind: 'weapon', qty: 1, name: attack.name, weapon: slot } :
          { kind: 'object', qty: 1, name: objects[side].trim() })
        creature.grip[side] = slot
      }
    }
    if (configure) {
      creature.armorProfile = { dex: armor.dex, str: armor.str, trained: armor.trained,
        unarmored: p.ac, withShield: p.ac, armoredBonus: 0 }
      if (armor.items.length) {
        creature.grip ??= { right: null, left: null }
        creature.load = [...(creature.load ?? []), ...armor.items.map(record => ({
          name: record.name, ref: record.id, weight: record.weight, qty: 1, armor: armorSpec(record),
          kind: record.category === 'shields' ? 'shield' : 'armor',
        }))]
      }
    }
    if (!p.hp && age != null && (!initial?.deathTurn || age !== round - initial.deathRound)) {
      creature.deathRound = (round || 1) - age
      creature.deathTurn = null
    }
    const profile = sourceRow && !link ? detached(creature) : creature
    const success = await submit({ ...profile, name: p.name.trim() }, count, link && sourceRow)
    if (success) close()
    else problem = 'encounter.formProblem'
  }
</script>

<Modal title={template ? $t('encounter.profile') : adding ? $t('encounter.add') : $t('encounter.edit')} on:close={close}>
  <form on:submit|preventDefault={save}>
    {#if adding}
      <div class="teams">
        {#each teams as team}
          <button type="button" class="btn" aria-pressed={p.team === team} on:click={() => changeTeam(team)}>{$t('encounter.' + team)}</button>
        {/each}
      </div>
      <label>{p.team === 'hero' ? $t('encounter.sheet') : $t('encounter.bestiary')}
        <select value={source} on:change={e => load(e.currentTarget.value)}>
          <option value="">{$t('encounter.manual')}</option>
          {#if p.team === 'hero'}
            {#each sheets as row}
              <option value={row.sheet.meta.id}>{row.sheet.name || $t('common.unnamed')}</option>
            {/each}
          {:else}
            {#each catalog as record}
              <option value={record.id}>{record.creature.name}{record.builtin ? ' · SRD' : ''}</option>
            {/each}
          {/if}
        </select>
      </label>
      {#if p.team === 'hero'}<small>{$t('encounter.sheetHint')}</small>{/if}
      {#if sourceRow}
        <label class="link"><input type="checkbox" bind:checked={link} /> {$t('live.link')}</label>
      {/if}
    {/if}
    <div class="fields">
      <label class="wide">{$t('attacks.name')}<input maxlength="80" required bind:value={p.name} /></label>
      <label>{$t('reference.size')}
        <select bind:value={p.size}>
          {#each sizes as size}<option value={size}>{$t('encounter.' + size)}</option>{/each}
        </select>
      </label>
      <label>{$t('encounter.ac')}<input type="number" min="0" max="99" bind:value={p.ac} required /></label>
      <label>{$t('encounter.maxHp')}<input use:wholePoints type="number" min="1" max="99999" value={p.maxHp}
        on:input={e => maximum(e.currentTarget.valueAsNumber)} required /></label>
      <label>{$t('encounter.speed')} ({$distanceUnit})<input type="number" step="any" min="0"
        value={feetToDistanceNumber(p.speed, $distanceUnit)} on:change={e => p.speed = feet(e.currentTarget.value)} required /></label>
      {#if !template}
        <label>{$t('encounter.hp')}<input use:wholePoints type="number" min="0" max={p.maxHp} required bind:value={p.hp} /></label>
        <label>{$t('encounter.temp')}<input use:wholePoints type="number" min="0" max="99999" required bind:value={p.temp} /></label>
        {#if adding && p.team === 'monster'}
          <label>{$t('encounter.quantity')}<input type="number" min="1" max="50" required bind:value={count} /></label>
        {/if}
      {/if}
      <label>{$t('encounter.bonus')}<input type="number" min="-99" max="99" required bind:value={p.bonus} /></label>
      {#if p.team === 'hero'}
        <label>{$t('live.limit')}<input type="number" min="1" max="20" required bind:value={p.attacksPerTurn} /></label>
      {/if}
      <label class="wide">{$t('encounter.die')}
        <select bind:value={p.mode}>
          {#each modes as mode}<option value={mode}>{$t('dice.' + mode)}</option>{/each}
        </select>
      </label>
    </div>
    {#if count > 1}<small>{$t('encounter.groupHint')}</small>{/if}
    {#if p.team !== 'hero'}
      <label class="link"><input type="checkbox" bind:checked={p.deathChecks}/> {$t('rescue.checks')}</label>
    {/if}
    <label>{$t('attacks.notes')}<textarea rows="2" maxlength="1600" bind:value={p.notes}></textarea></label>
    <SpellEditor bind:p />
    {#if !template && ['dead', 'defeated'].includes(lifeOf(p))}
      <label>{$t('returning.elapsed')}<input type="number" min="0" max="2000000000" bind:value={age}/></label>
      <label class="link"><input type="checkbox" bind:checked={p.undead}/>{$t('returning.undead')}</label>
      <label class="link"><input type="checkbox" bind:checked={p.oldAge}/>{$t('returning.oldAge')}</label>
      <label class="link"><input type="checkbox" bind:checked={p.missingVital}/>{$t('returning.vital')}</label>
      <label class="link"><input type="checkbox" bind:checked={p.noBody}/>{$t('returning.noBody')}</label>
    {/if}
    {#if configure}
      <details>
        <summary>{$t('outfit.setup')}</summary>
        <small>{$t('outfit.base')}</small>
        <div class="fields">
          <label>{$t('outfit.str')}<input type="number" min="1" max="30" required bind:value={armor.str}/></label>
          <label>{$t('outfit.dex')}<input type="number" min="-5" max="10" required bind:value={armor.dex}/></label>
        </div>
        <b>{$t('combat.armorProficiency')}</b>
        {#each categories as category}
          <label class="link"><input type="checkbox" value={category} bind:group={armor.trained}/>{$t('combat.armor_' + category)}</label>
        {/each}
        <label>{$t('outfit.pick')}
          <select bind:value={protection}>
            {#each ARMORS as record}<option value={record}>{record.name}</option>{/each}
          </select>
        </label>
        <button type="button" class="btn" disabled={!protection}
          on:click={() => armor.items = [...armor.items, protection]}>{$t('outfit.add')}</button>
        {#each armor.items as record, i}
          <button type="button" class="btn" on:click={() => armor.items = armor.items.filter((_, n) => n !== i)}>
            {$t('common.remove')} · {record.name}
          </button>
        {/each}
      </details>
    {/if}
    {#if manual}
      <details>
        <summary>{$t('returning.setup')}</summary>
        {#if !p.load?.length}
          {#each handSides as side}
            <label>{$t('turn.hands.' + side)}
              <select bind:value={choices[side]}>
                <option value="">{$t('turn.hands.free')}</option>
                <option value="object">{$t('reference.item')}</option>
                {#each p.attacks as attack, i}
                  <option value={String(i)} disabled={choices[side === 'right' ? 'left' : 'right'] === String(i)}>{attack.name}</option>
                {/each}
              </select>
            </label>
            {#if choices[side] === 'object'}
              <label>{$t('reference.item')}<input maxlength="100" required bind:value={objects[side]}/></label>
            {/if}
          {/each}
        {/if}
        <label>{$t('returning.component')}
          <select bind:value={material}><option value="diamond">{$t('returning.diamond')}</option>
            <option value="oil">{$t('returning.oil')}</option></select>
        </label>
        <div class="fields">
          <label>{$t('returning.value')}<input type="number" min="1" bind:value={value}/></label>
          <label>{$t('returning.units')}<input type="number" min="1" max="9999" bind:value={quantity}/></label>
        </div>
        <button type="button" class="btn" on:click={addMaterial}
          disabled={!integer(value, 1, 999999) || !integer(quantity, 1, 9999)}>{$t('returning.add')}</button>
      </details>
    {/if}
    <Defenses edit bind:p />
    {#if p.counters?.length}
      <details>
        <summary>{$t('live.counters')}</summary>
        <div class="fields">
          {#each p.counters as counter, i}
            {@const limit = counterLimit(p, i, ground)}
            <label>{counter.name} · /{limit}
              <input type="number" min="0" max={limit} required bind:value={counter.remaining} />
            </label>
          {/each}
        </div>
      </details>
    {/if}
    {#each p.attacks as attack, index}
      <div class="fields attack">
        <label class="wide">{$t('dice.attack')}<input required maxlength="60" bind:value={attack.name}/></label>
        <label>{$t('encounter.hit')}<input type="number" min="-99" max="99" required bind:value={attack.hit}/></label>
        <label>{$t('dice.damage')}<input required placeholder="1d6+2" bind:value={attack.damage}/></label>
        <label>{$t('wards.type')}<DamageSelect bind:value={attack.damageType}/></label>
        <label class="link"><input type="checkbox" checked={isMelee(attack)}
          on:change={e => attack.melee = e.currentTarget.checked} />{$t('responses.melee')}</label>
        <label>{$t('attacks.range')} ({$distanceUnit})<input type="number" min="0.3" step="any" required
          value={feetToDistanceNumber(attack.range, $distanceUnit)} on:change={e => {
            attack.range = feet(e.currentTarget.value)
            if (attack.long < attack.range) attack.long = attack.range
          }}/></label>
        <label>{$t('encounter.long')} ({$distanceUnit})<input type="number" min="0.3" step="any" required
          value={feetToDistanceNumber(attack.long, $distanceUnit)} on:change={e => attack.long = feet(e.currentTarget.value)}/></label>
        {#if attack.stock && !(attack.stock.startsWith('throw/') && p.load)}
          <label>{$t('encounter.quantity')}<input type="number" min="0" max={ammoLimit(p, attack.stock)} required value={attack.remaining}
            on:change={e => p = correctAmmo(p, attack.stock, e.currentTarget.valueAsNumber)} /></label>
        {/if}
        <button type="button" class="btn btn-danger full" on:click={() => p.attacks = p.attacks.filter((_, i) => i !== index)}>{$t('encounter.removeAttack')}</button>
      </div>
    {/each}
    <button class="btn" type="button" on:click={() => p.attacks = [...p.attacks, { name: '', hit: 0, damage: '1d6', range: 5, long: 5 }]}>
      {$t('encounter.addAttack')}
    </button>
    {#if problem}<small role="alert">{$t(problem)}</small>
    {:else if p.name.trim() && !valid}<small role="alert">{$t('encounter.invalid')}</small>{/if}
    <footer>
      <button type="button" class="btn" disabled={busy} on:click={close}>{$t('common.cancel')}</button>
      <button class="btn btn-accent" disabled={loading || busy || !valid}>{adding ? $t('encounter.join') : $t('encounter.save')}</button>
    </footer>
  </form>
</Modal>

<style>
  form, label, .fields { display: grid; gap: 10px; min-width: 0; }
  form { grid-template-columns: minmax(0, 1fr); }
  summary { cursor: pointer; margin-bottom: 10px; }
  .fields { grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: end; }
  .wide { grid-column: span 2; }
  .full { grid-column: 1 / -1; }
  .attack { padding: 10px; border: 1px solid var(--border); border-radius: var(--radius); }
  .teams, footer { display: flex; gap: 6px; justify-content: flex-end; }
  .teams button { flex: auto; min-width: 0; }
  .btn { padding-inline: 8px; letter-spacing: normal; }
  button[aria-pressed=true] { border-color: var(--accent); color: var(--accent); background: var(--selected-bg); }
  label { font-size: 13px; font-weight: 600; gap: 4px; }
  small { font-size: 13px; line-height: 1.4; color: var(--text-muted); }
  [role=alert] { color: var(--danger); }
  input, select, textarea { width: 100%; min-width: 0; font-size: 15px; }
  .link { display: flex; align-items: center; }
  .link input { width: 18px; height: 18px; flex-shrink: 0; }
  footer { position: sticky; bottom: 0; padding-block: 8px; background: var(--surface); }
  @media (max-width: 495px) {
    .fields { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .teams button { font-size: 12px; padding-inline: 5px; }
  }
</style>
