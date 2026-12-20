<script>
  import { createEventDispatcher } from 'svelte'
  import { t, format } from '../../i18n/index.js'
  import { distanceUnit } from '../../stores/distance.js'
  import { formatDistance } from '../../lib/distance.js'
  import { speciesBenefits, optionGrants } from '../../lib/speciesGrants.js'
  import SourceBadges from '../ui/SourceBadges.svelte'
  import RuleIcon from '../ui/RuleIcon.svelte'
  import Choice from '../ui/Choice.svelte'
  import GrantTable from '../ui/GrantTable.svelte'

  export let entry
  export let index
  export let page

  const dispatch = createEventDispatcher()
  const subtitles = ['class', 'spell', 'feat', 'weapon', 'armor', 'tool', 'gear', 'rule']
  $: progression = ['class', 'subclass'].includes(entry.type)
  $: benefits = speciesBenefits(entry.species, page.choices)
  $: sections = entry.options?.length
    ? [{ id: entry.traitId, options: entry.options, title: entry.name, description: entry.description, standalone: true }]
    : [...entry.sections].sort((a, b) => Boolean(a.options?.length) - Boolean(b.options?.length))
</script>

<article class="reference-detail">
  <header>
    <div class="emblem"><RuleIcon type={entry.type} size={27} /></div>
    <div>
      <div class="chapter">
        {$t('reference.types.' + entry.type)} <SourceBadges sources={entry.sources} />
        {#if entry.page}<span> · {$t('reference.page')} {entry.page}</span>{/if}
      </div>
      <h2 tabindex="-1">{entry.name}</h2>
      {#if entry.subtitle && subtitles.includes(entry.type)}
        <div class="subtitle">{entry.subtitle}</div>
      {/if}
    </div>
  </header>

  {#if entry.fields.length}
    <dl class="facts" class:stats={['species', 'spell'].includes(entry.type)} class:species={entry.type === 'species'}>
      {#each entry.fields as field}
        <div class:wide={field.links?.length || String(field.value).length > 60}>
          <dt>{field.label}</dt>
          <dd>
            {#if field.link && index.has(field.link)}
              <button type="button" data-ref={field.link} on:click={() => dispatch('navigate', field.link)}>
                {field.value} <SourceBadges sources={index.get(field.link).sources} /> <RuleIcon type="arrow" size={14} />
              </button>
            {:else if field.links?.length && field.links.every(key => index.has(key))}
              {#each field.links as key}
                <button type="button" data-ref={key} on:click={() => dispatch('navigate', key)}>
                  {index.get(key).name} <SourceBadges sources={index.get(key).sources} /> <RuleIcon type="arrow" size={14} />
                </button>
              {/each}
            {:else}
              {formatDistance(field.speed ? benefits.speed : String(field.value), $distanceUnit)}
            {/if}
          </dd>
        </div>
      {/each}
    </dl>
  {/if}

  {#if entry.description && !entry.options?.length}
    {#each entry.description.split(/\n+/) as paragraph}
      <p>{formatDistance(paragraph, $distanceUnit)}</p>
    {/each}
  {:else if !entry.fields.length && !sections.length}
    <p>{$t('common.noDescription')}</p>
  {/if}

  {#if progression}
    <h3>{$t('reference.progression')}</h3>
    {#each sections as section}
      {@const active = section.id === page.anchor}
      <details class="reference-section" data-section={section.id} open={active}>
        <summary data-target={active && !page.feature ? 'level' : undefined}>
          {section.title}
          {#if section.children.length}<small>{section.children.map(child => child.title).join(' · ')}</small>{/if}
        </summary>
        {#if section.fields?.length}
          <dl class="level-stats">
            {#each section.fields as field}
              <div><dt>{field.label}</dt><dd>{field.value}</dd></div>
            {/each}
          </dl>
        {/if}
        {#each section.children as child, i}
          {@const target = active && section.featureIds[i] === page.feature}
          <section class:highlight={target} data-target={target ? 'feature' : undefined} tabindex="-1">
            <h4>{child.title} <SourceBadges reference={{ type: entry.type, id: entry.id.slice(entry.type.length + 1), feature: section.featureIds[i] }} /></h4>
            <p>{formatDistance(child.description, $distanceUnit)}</p>
          </section>
        {/each}
      </details>
    {/each}
  {:else}
    {#if entry.species}<h3>{$t('reference.speciesTraits')}</h3>{/if}
    {#each sections as section}
      {@const active = !section.standalone && section.id && section.id === page.anchor}
      {@const selected = section.options?.find(item => item.id === page.choices[section.id])}
      {@const description = section.id === 'darkvision' ? benefits.traits.find(tr => tr.id === section.id)?.description : section.description}
      <section class="trait" class:highlight={active} data-target={active ? 'trait' : undefined} tabindex="-1">
        {#if !section.standalone}
          <h4>
            {#if entry.species}<RuleIcon type={section.id} size={18} />{/if}
            {section.title}
            {#if entry.species}<SourceBadges reference={{ type: 'species', id: entry.species.id, anchor: section.id }} />{/if}
            {#if section.level > 1}<small>{format($t('reference.level'), { level: section.level })}</small>{/if}
          </h4>
        {/if}
        {#if section.options?.length}
          {#if section.options.some(item => item.grants || item.rule || item.summary)}
            <div class="variants">
              <Choice compact persistent label={section.title}
                options={section.options.map(item => ({ value: item.id, label: item.name }))}
                value={page.choices[section.id] ?? ''}
                on:change={event => dispatch('select', { ...page.choices, [section.id]: event.detail })} />
              {#if selected}
                {#if selected.rule}<p>{formatDistance(selected.rule, $distanceUnit)}</p>{/if}
                {#if selected.grants?.length}
                  <GrantTable inManual grants={optionGrants(selected, entry.species)} on:navigate />
                {:else if selected.summary && !selected.rule}
                  <p>{formatDistance(selected.summary, $distanceUnit)}</p>
                {/if}
              {:else}
                <small>{$t('reference.chooseBenefit')}</small>
              {/if}
            </div>
          {:else}
            <ul>
              {#each section.options as item}
                <li class:chosen={selected?.id === item.id}>{item.name}</li>
              {/each}
            </ul>
          {/if}
        {/if}
        {#if description}<p>{formatDistance(description, $distanceUnit)}</p>{/if}
      </section>
    {/each}
  {/if}
</article>

<style>
  article { max-width: 780px; margin: 0 auto; padding: 24px var(--page-padding) calc(36px + env(safe-area-inset-bottom, 0px)); background: var(--surface); color: var(--text); font: 400 15px/1.6 var(--font-body); border-radius: var(--radius); }
  header { display: flex; gap: 16px; align-items: center; margin-bottom: 20px; }
  .emblem { width: 52px; height: 52px; flex: none; display: grid; place-items: center; color: var(--ink); background: var(--selected-bg); border-radius: 50%; }
  .chapter { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: var(--ink); }
  .chapter span, small, .subtitle, dt { color: var(--text-muted); }
  h2, h3 { margin: 0; font: 600 clamp(28px, 6cqi, 36px)/1.2 Georgia, serif; }
  h3 { font-size: 23px; margin: 26px 0 12px; }
  h4 { display: flex; gap: 8px; align-items: center; margin: 0 0 5px; font: 700 16px/1.4 var(--font-body); }
  h4 :global(svg) { flex: none; color: var(--ink); }
  small, .subtitle { font-weight: 400; font-size: 14px; }
  h4 small { margin-left: auto; }
  p { margin: 0; white-space: pre-line; }
  p + p { margin-top: 10px; }
  dl, dd { margin: 0; }
  .facts { margin-bottom: 20px; border-block: 1px solid var(--border); }
  .facts:not(.stats) > div { display: grid; align-items: baseline; gap: 12px; grid-template-columns: minmax(100px, 32%) minmax(0, 1fr); padding: 9px 0; }
  .facts:not(.stats) > div + div { border-top: 1px solid var(--border); }
  .stats, .level-stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; padding: 16px 0; }
  .level-stats { display: flex; flex-wrap: wrap; padding: 12px; border-radius: var(--radius); background: var(--surface-2); }
  .wide { grid-column: 1 / -1; }
  dt { font-weight: 500; font-size: 13px; }
  dd { line-height: 1.5; }
  .stats dd { font-weight: 600; }
  button { color: var(--ink); border: none; cursor: pointer; padding: 5px 0; margin: -5px 10px -5px 0; font: 600 15px/1.6 var(--font-body); background: transparent; text-align: left; }
  button:hover { text-decoration: underline; }
  @media (pointer: coarse) { button { min-height: 44px; margin-block: 0; } }
  button :global(svg) { vertical-align: middle; }
  section { padding: 15px 0; }
  section:focus, h2:focus { outline: none; }
  .trait, details { border-top: 1px solid var(--border); }
  .highlight { border: 0; border-left: 3px solid var(--accent); background: var(--selected-bg); padding: 15px 14px; border-radius: 0 var(--radius) var(--radius) 0; }
  ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); padding: 0; gap: 6px; list-style: none; }
  .chosen { font-weight: 700; color: var(--ink); }
  .variants { margin: 12px 0; display: grid; gap: 12px; }
  summary { padding: 14px 0; font-weight: 700; cursor: pointer; color: var(--ink); }
  summary small { display: block; padding-left: 19px; line-height: 1.45; }
  details[open] summary small { display: none; }
  @container (min-width: 480px) { .species { grid-template-columns: 1fr 1.4fr .7fr; } }
  @container (max-width: 479px) { .species > div:nth-child(2) { grid-row: 2; grid-column: 1 / -1; } }
  @container (max-width: 360px) {
    .facts:not(.stats) > div { grid-template-columns: 1fr; gap: 2px; }
    header { gap: 10px; }
    .emblem { width: 40px; height: 40px; }
  }
</style>
