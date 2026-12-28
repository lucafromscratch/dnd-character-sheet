<script>
  import { tick } from 'svelte'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { characterLabel } from '../../lib/characterCatalog.js'
  import { t } from '../../i18n/index.js'
  import { diceMotion } from '../../stores/dice.js'
  import { dieSizes, rollDie, parseDice, prepareRoll, resolveRoll, validFaces, naturalCritical } from '../../lib/dice.js'
  import { formatMod } from '../../lib/dndCalc.js'
  import { bonusParts, extraDamage, rollRules, spellFormulae, targetConditions } from '../../lib/rollRules.js'
  import Modal from '../ui/Modal.svelte'
  import RuleIcon from '../ui/RuleIcon.svelte'

  export let character
  export let request
  export let history
  export let close

  const { kind, name, spell, versatile } = request
  const original = character
  const free = kind === 'free'
  const editable = free || kind === 'spell'
  const damage = kind === 'damage'
  const suggestions = spell ? spellFormulae(spell) : []
  const optional = damage ? extraDamage(character) : []
  let formula = editable ? suggestions[0] ?? (free ? '1d20' : '') : damage ? request.formula ?? '' : '1d20'
  let critical = !!request.critical
  let extra = ''
  let answers = { target: {}, near: !!request.near }
  let override = ''
  let force = false
  let manual = false
  let faces = []
  let result
  let output
  let rerolled = false
  let replacement

  $: title = [free ? $t('dice.title') : $t('dice.' + kind), name].filter(Boolean).join(' · ')
  $: rules = rollRules(character, request, answers)
  $: breakdown = bonusParts(character, request, rules.base)
  $: blocked = rules.blockReason && !force
  $: terms = parseDice(formula)
  $: first = terms?.[0]
  $: canChoose = rules.test || (free && first?.sides === 20 && first.n === 1 && first.sign === 1)
  $: mode = canChoose ? override || rules.mode : 'normal'
  $: plan = prepareRoll({ formula, extra, bonus: rules.bonus, mode, critical, damage, minimum: rules.minimum })
  $: situational = rules.effects.filter(e => e.question)
  $: recent = $history.filter(row => row.owner === character.meta.id)
  $: resetRoll(plan, manual)

  function resetRoll() {
    result = null
    faces = []
    rerolled = false
    replacement = undefined
  }

  function adjust(count) {
    formula = Math.min(100, Math.max(1, count)) + 'd' + first.sides
  }

  function setAnswer(key, value) {
    answers[key] = value
    override = ''
    force = false
  }

  function add(value) {
    extra = extra.trim() ? extra.trim() + ' + ' + value : value
  }

  async function roll(rerollIndex = -1) {
    if (!plan || blocked) return
    const values = rerollIndex < 0 ? (manual ? faces : null) : result.dice.map(d => d.value)
    rerolled = rerollIndex >= 0
    if (rerolled) {
      values[rerollIndex] = manual ? replacement : rollDie(20)
    }
    const scored = resolveRoll(plan, values)
    if (!scored) return
    result = { ...scored, critical: critical || (rules.attack && naturalCritical(scored.natural, rules.criticalAt)),
      criticalOnHit: rules.criticalOnHit && scored.natural !== 1,
      survivor: rules.survivor && scored.natural >= 18 }
    $history = [{ ...result, owner: character.meta.id, title }, ...$history].slice(0, 30)
    await tick()
    output?.scrollIntoView({ block: 'nearest' })
  }

  function finish() {
    if (result && original === character) request.onResult?.(result)
    close()
  }
</script>

<Modal {title} stale={!!request.onResult && original !== character} overlayLevel={1500} on:close={close}>
  <div class="roller">
    {#if editable || (damage && (!parseDice(request.formula) || request.editable))}
      {#if free}
        <div class="sizes">
          {#each dieSizes as n}
            <button type="button" class="btn" aria-pressed={first?.sides === n} on:click={() => formula = '1d' + n}>d{n}</button>
          {/each}
        </div>
      {:else if spell}
        <p>{$t('dice.spellHint')}</p>
        <div class="chips">
          {#each suggestions as value}
            <button type="button" class="btn btn-compact" aria-pressed={value === formula} on:click={() => formula = value}>{value}</button>
          {/each}
        </div>
      {/if}
      <div class="builder">
        <label>{$t('dice.formula')}<input maxlength="180" placeholder="2d6 + 1d8 + 3" bind:value={formula} /></label>
        {#if free && first?.sides && first.sign === 1 && terms.length === 1}
          <div class="stepper">
            <button class="btn" disabled={first.n === 1} aria-label={$t('dice.count') + ' −'} on:click={() => adjust(first.n - 1)}>−</button>
            <button class="btn" disabled={first.n >= 100} aria-label={$t('dice.count') + ' +'} on:click={() => adjust(first.n + 1)}>+</button>
          </div>
        {/if}
      </div>
    {/if}

    {#if damage && versatile}
      <label class="line"><input type="checkbox" checked={formula === versatile}
        on:change={e => formula = e.currentTarget.checked ? versatile : request.formula} />
        {$t('turn.hands.both')} · {versatile}</label>
    {/if}
    {#if damage || kind === 'spell'}
      <label class="line"><input type="checkbox" bind:checked={critical} />{$t('dice.critical')}</label>
      {#if critical}<p>{$t('dice.critHint')}</p>{/if}
    {/if}
    {#if rules.attack}
      <details>
        <summary>{$t('dice.targetConditions')}</summary>
        <div class="chips">
          {#each targetConditions as id}
            <button type="button" class="btn btn-compact" aria-pressed={!!answers.target[id]}
              on:click={() => setAnswer('target', { ...answers.target, [id]: !answers.target[id] })}>
              {id === 'invisible' ? $t('dice.invisibleTarget') : characterLabel(character, 'conditions', id)}
            </button>
          {/each}
        </div>
        {#if answers.target.prone || answers.target.paralyzed || answers.target.unconscious}
          <label class="line"><input type="checkbox" checked={answers.near} on:change={e => setAnswer('near', e.currentTarget.checked)} />
            {formatDistance($t('dice.near'), $distanceUnit)}</label>
        {/if}
      </details>
    {/if}
    {#if situational.length}
      <fieldset>
        <legend>{$t('dice.applies')}</legend>
        {#each situational as e}
          <label class="line">
            <input type="checkbox" checked={e.enabled} on:change={event => setAnswer(e.question, event.currentTarget.checked)} />
            <span>{formatDistance($t('dice.' + e.question), $distanceUnit)} <small> · {$t(e.name)}</small></span>
          </label>
        {/each}
      </fieldset>
    {/if}

    <div class="summary">
      <strong class="formula">{blocked ? $t('dice.' + rules.blockReason) : plan?.formula ?? '—'}</strong>
      {#each breakdown as part}
        <div class="reason"><span>{part.name || $t(part.label)}</span><b>{formatMod(part.value)}</b></div>
      {/each}
      {#each rules.effects.filter(e => e.enabled) as e}
        <div class="reason" class:bad={['disadvantage', 'fail', 'blocked'].includes(e.type)}>
          <span>{e.target ? $t('dice.target') + ' · ' : ''}{$t(e.name)}</span><b>{e.type === 'bonus' ? formatMod(e.amount) : $t('dice.' + e.type) + (e.amount ? ' ' + e.amount : '')}</b>
        </div>
      {/each}
      {#if rules.criticalOnHit}<p>{$t('dice.criticalOnHit')}</p>{/if}
      {#if rules.cancelled}<p>{$t('dice.cancelled')}</p>{/if}
      {#if damage && request.type}<p>{request.type}</p>{/if}
    </div>

    {#if rules.blockReason}
      <label class="line"><input type="checkbox" bind:checked={force} />{$t('dice.overrideBlock')}</label>
    {/if}
    {#if !blocked}
      {#if canChoose}
        <div class="modes">
          {#each ['normal', 'advantage', 'disadvantage'] as value}
            <button type="button" class="btn" aria-pressed={mode === value} on:click={() => override = rules.mode === value ? '' : value}>
              {$t('dice.' + value)}
            </button>
          {/each}
        </div>
        {#if override}
          <div class="reason">{$t('dice.override')} <button class="btn btn-compact" on:click={() => override = ''}>{$t('dice.reset')}</button></div>
        {/if}
      {/if}
      <div class="builder">
        <label>{$t('dice.extra')}<input maxlength="180" bind:value={extra} placeholder="+2, −1, 1d4…" /></label>
        <select aria-label={$t('dice.add')} on:change={e => { if (e.currentTarget.value) add(e.currentTarget.value); e.currentTarget.value = '' }}>
          <option value="">+ {$t('dice.short')}</option>
          {#each dieSizes as n}<option value={'1d' + n}>+ d{n}</option>{/each}
        </select>
      </div>
      {#if optional.length}
        <div class="chips">
          {#each optional as option}
            <button class="btn btn-compact" on:click={() => add(option.formula)}>{option.name} + {option.formula}</button>
          {/each}
        </div>
        <p>{$t('dice.extras')}</p>
      {/if}
      {#if !plan}
        <p class="bad" role="alert">{$t('dice.invalid')}</p>
      {:else}
        {#if manual && plan.dice.length}
          <p>{$t('dice.manualHint')}</p>
          <div class="inputs">
            {#each plan.dice as die, i}
              <label>{i+1} · d{die.sides}
                <input type="number" min="1" max={die.sides} step="1" inputmode="numeric" bind:value={faces[i]} on:input={() => result = null} />
              </label>
            {/each}
          </div>
        {/if}
        <div class="actions">
          <button type="button" class="btn btn-accent keep-label" disabled={manual && !validFaces(plan, faces)} on:click={() => roll()}>
            <RuleIcon type="dice" size={22} /> {manual || !plan.dice.length ? $t('dice.compute') : $t('dice.roll')}
          </button>
          {#if plan.dice.length}
            <button type="button" class="btn" aria-pressed={manual} on:click={() => manual = !manual}>{$t('dice.manual')}</button>
          {/if}
        </div>
      {/if}
      <div bind:this={output} role="status">
        {#if result}
          {#key result}
            <div class="output" class:motion={$diceMotion && !manual}>
              <div class="faces">
                {#each result.dice as die, i}
                  <div class="face" class:discarded={die.discarded}>
                    <small>d{die.sides}</small><b>{die.value}</b>
                    {#if die.discarded}<small>{$t('dice.discarded')}</small>{/if}
                    {#if rules.luck && !rerolled && die.value === 1 && i < (plan.pair ? 2 : 1)}
                      {#if manual}
                        <input type="number" aria-label={$t('dice.again')} min="1" max="20" inputmode="numeric" bind:value={replacement} />
                      {/if}
                      <button class="btn btn-compact" disabled={manual && !(Number.isInteger(replacement) && replacement >= 1 && replacement <= 20)} on:click={() => roll(i)}>{rules.luck} · {$t('dice.again')}</button>
                    {/if}
                  </div>
                {/each}
              </div>
              <strong class="total">{result.total}</strong>
              <span>{result.calculation} {result.clamped ? '→' : '='} {result.total}</span>
              {#if kind === 'death'}
                <b>{result.survivor ? $t('dice.survivor') : result.natural === 20 ? $t('combat.naturalTwenty')
                  : result.natural === 1 ? $t('combat.naturalOne') : $t(result.total >= 10 ? 'combat.success' : 'combat.failure')}</b>
              {/if}
              {#if result.critical}<b>{$t('dice.critical')}</b>
              {:else if rules.attack && result.natural === 1}<b>{$t('dice.miss')}</b>{/if}
              {#if request.dc}<b>{$t(result.total >= request.dc ? 'turn.passed' : 'turn.failed')} · {request.dc}</b>{/if}
              <button type="button" class="btn keep-label" on:click={finish}>
                {request.confirmLabel || $t(request.onResult ? 'dice.use' : 'common.close')}
              </button>
            </div>
          {/key}
        {/if}
      </div>
      {#if request.skip && !result}
        <button class="btn" on:click={() => { request.skip(); close() }}>{$t('dice.skipDamage')}</button>
      {/if}
    {/if}
    {#if recent.length}
      <details>
        <summary>{$t('dice.history')} · {recent.length}</summary>
        {#each recent as row}
          <div class="history">
            <b>{row.title} · {row.total}</b>
            <small>{row.formula} {row.mode !== 'normal' ? ' · ' + $t('dice.' + row.mode) : ''} {row.critical ? ' · ' + $t('dice.critical') : ''}</small>
            <span>{row.calculation} {row.clamped ? '→' : '='} {row.total}</span>
            {#each row.dice.filter(d => d.discarded) as die}
              <small>{$t('dice.discarded')} · {die.value}</small>
            {/each}
          </div>
        {/each}
      </details>
    {/if}
  </div>
</Modal>

<style>
  .roller { display: grid; gap: 12px; grid-template-columns: minmax(0, 1fr); font-size: 14px; font-variant-numeric: tabular-nums; }
  .roller .btn { font-family: var(--font-body); letter-spacing: normal; min-width: 0; padding-inline: 8px; }
  .roller [aria-pressed=true] { border-color: var(--accent); color: var(--accent); background: var(--selected-bg); box-shadow: inset 0 0 0 1px var(--accent); }
  p, small, summary, legend { margin: 0; color: var(--text-muted); line-height: 1.4; font-size: 13px; }
  .builder, .stepper, .chips, .reason, .line, .faces, .actions { display: flex; align-items: center; gap: 8px; }
  .builder { align-items: end; }
  .builder label, .actions button { flex: 1; }
  label { display: grid; min-width: 0; gap: 5px; font-size: 13px; }
  input:not([type=checkbox]) { min-height: 42px; min-width: 0; width: 100%; font-size: 16px; }
  select { min-height: 42px; max-width: 34%; font-size: 15px; }
  .stepper button { min-width: 38px; min-height: 42px; }
  .line { cursor: pointer; min-height: 36px; }
  .line input { flex: none; width: 18px; height: 18px; accent-color: var(--accent); }
  fieldset { border-radius: var(--radius); min-width: 0; border: 1px solid var(--border); padding: 4px 10px; }
  .summary, .output { padding: 12px 14px; display: grid; gap: 6px; border-radius: var(--radius); background: var(--surface-2); }
  .formula { font: 700 24px/1.3 var(--font-heading); text-align: center; }
  .reason { justify-content: space-between; font-size: 13px; }
  .reason b { text-align: right; }
  .bad { color: var(--danger); }
  .sizes, .modes, .inputs { display: grid; grid-template-columns: repeat(7,minmax(0,1fr)); gap: 4px; }
  .modes { grid-template-columns: repeat(3,minmax(0,1fr)); }
  .modes button, .sizes button { padding-inline: 1px; font-size: clamp(11px,3.3vw,14px); }
  .inputs { grid-template-columns: repeat(auto-fit,minmax(76px,1fr)); gap: 10px; }
  .chips, .faces { flex-wrap: wrap; }
  .faces { justify-content: center; align-items: start; }
  .output { text-align: center; background: var(--selected-bg); border: 1px solid var(--accent); gap: 9px; }
  .face { display: grid; justify-items: center; gap: 3px; }
  .face input { max-width: 90px; }
  .face b { display: grid; place-items: center; min-width: 42px; height: 42px; padding: 0 6px; border-radius: 9px; color: var(--accent-text); background: var(--accent); font-size: 20px; }
  .discarded b { text-decoration: line-through; opacity: .6; }
  .total { font: 700 44px/1 var(--font-heading); }
  .history { display: grid; gap: 3px; padding: 10px 0; border-top: 1px solid var(--border); }
  summary { cursor: pointer; padding: 6px 0; }
  [role=status]:empty { display: none; }
  @media (prefers-reduced-motion: no-preference) {
    .motion .face b { animation: toss .36s ease-out; }
  }
  @keyframes toss { from { transform: translateY(-12px) rotate(-60deg) scale(.8); } 70% { transform: rotate(8deg); } }
</style>
