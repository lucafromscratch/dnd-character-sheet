import { ABILITIES, SKILLS, TOOLS, getBackground, pinnedId } from './dataAccess.js'

const list = value => [value].flat().filter(Boolean)
const toolIds = tools => tools.flatMap(tool => tool.variants?.length
  ? tool.variants.map(variant => tool.id + ':' + variant.id)
  : [tool.id])
const pools = {
  tool: toolIds(TOOLS),
  skill: SKILLS.map(skill => skill.id),
  savingThrow: ABILITIES.map(ability => ability.id),
}
const artisan = toolIds(TOOLS.filter(tool => tool.group === 'artisan'))
const effectTypes = {
  grantToolProficiency: 'tool', grantSkillProficiency: 'skill', grantSavingThrowProficiency: 'savingThrow',
}

// Il manuale v2 descrive Mente di Ferro nel testo del privilegio.
// Un pacchetto con concessioni strutturate resta la fonte prioritaria.
export function featureTraining(feature) {
  if (!feature.grants?.savingThrows && feature.id.startsWith('gloom_stalker__iron_mind') &&
      pinnedId('subclassFeatures', feature.id) === 'gloom_stalker__iron_mind@phb-2024-it') {
    return {
      grants: { ...feature.grants, savingThrows: ['wis'] },
      proficiencyAlternatives: feature.proficiencyAlternatives ?? [{ type: 'savingThrow', id: 'wis', options: ['int', 'cha'] }],
    }
  }
  return feature
}

function featTraining(feat, selections) {
  if (feat.model) return feat.model.benefits
  const benefits = feat.benefits
  if (!Array.isArray(benefits)) return {
    tools: benefits?.toolProficiency, skills: benefits?.skillProficiency,
  }
  const fixed = benefits.filter(b => !b.choice)
  return {
    tools: fixed.filter(b => b.type === 'toolProficiency').flatMap(b => b.tool ?? b.target ?? b.values),
    skills: fixed.filter(b => b.type === 'skillProficiency').flatMap(b => b.skill ?? b.target ?? b.values),
    savingThrows: benefits.filter(b => b.type === 'grantSavingThrowProficiency')
      .flatMap(b => b.choice ? selections[b.choice] : b.savingThrow ?? b.target),
  }
}

const featLevel = key => key?.startsWith('asi:') ? Number(key.split(':')[1]) : key?.startsWith('boon:') ? 19 : 1

// Una riga per fonte effettiva. Un livello successivo non deve riproporre i
// privilegi già acquisiti, né contare due volte lo stesso privilegio ricorrente.
function trainingSources(draft, progression, feats) {
  const sources = []
  const add = (key, name, level, grants, rules = []) => {
    if (grants) sources.push({ key, name, level, grants, rules })
  }
  const cls = progression?.cls
  const bg = getBackground(draft.backgroundId)
  add('known', '', 0, {
    tools: draft.knownBenefits?.tools, skills: draft.knownSkills, savingThrows: draft.knownSavingThrows,
  })
  if (cls && !(draft.fromLevel > 1)) {
    add('class:' + cls.id, cls.name, 1, {
      tools: draft.multiclass ? cls.multiclass.tools : cls.toolProficiencies,
      savingThrows: draft.multiclass ? [] : cls.savingThrows,
    }, cls.proficiencyAlternatives)
  }
  if (bg) {
    const tool = bg.toolProficiency
    add('background:' + bg.id, bg.name, 1, {
      tools: tool.choice || tool.variant ? [] : tool.id, skills: bg.skillProficiencies,
    }, bg.proficiencyAlternatives)
  }
  for (const feature of progression?.features ?? []) {
    if (feature.level < (draft.fromLevel ?? 1)) continue
    const { grants, proficiencyAlternatives } = featureTraining(feature)
    add(feature.id, feature.name, feature.level, grants, proficiencyAlternatives)
  }
  for (const { feat, key, selections } of feats) {
    const grants = featTraining(feat, selections)
    if (grants) sources.push({
      key: 'feat:' + feat.id, name: feat.name, level: featLevel(key), grants,
      rules: feat.proficiencyAlternatives ?? [], selectionKey: key,
      choosesSave: Array.isArray(feat.benefits) && feat.benefits.some(b => b.type === 'grantSavingThrowProficiency' && b.choice),
    })
  }
  return sources.sort((a, b) => a.level - b.level)
}

// Le scelte modificabili riservano le opzioni, ma non danno diritto a sostituzioni.
export function fixedProficiencies(draft, progression, feats, chosen) {
  const owners = { tool: new Map(), skill: new Map(), savingThrow: new Map() }
  const warnings = []
  for (const source of trainingSources(draft, progression, feats)) {
    for (const [type, grants] of Object.entries(owners)) {
      for (const id of new Set(list(source.grants[type + 's']))) {
        const first = grants.get(id)
        if (!first) {
          grants.set(id, source)
          continue
        }
        if (first.key === source.key || (type === 'savingThrow' && source.choosesSave)) continue
        const key = [first.key, source.key, type, id].join('|')
        if (warnings.some(w => w.key === key)) continue
        const rule = source.rules.find(rule => rule.type === type && rule.id === id)
        const pool = rule?.options === 'any' ? pools[type] : rule?.options === 'artisan' ? artisan : rule?.options
        warnings.push({ key, type, id, first: first.name, source: source.name, sourceKey: source.key, level: source.level, pool })
      }
    }
  }

  const taken = {
    tool: new Set([...owners.tool.keys(), ...chosen.tools]),
    skill: new Set([...owners.skill.keys(), ...chosen.skills]),
    savingThrow: new Set(owners.savingThrow.keys()),
  }
  const tools = new Set(owners.tool.keys())
  // Un talento che dà tutte le abilità (es. Dono della Competenza) non può
  // rendere impossibili le scelte di abilità dei livelli precedenti.
  const skills = new Set()
  for (const [id, source] of owners.skill) {
    if (source.selectionKey && pools.skill.every(skill => source.grants.skills.includes(skill))) continue
    skills.add(id)
  }
  for (const warning of warnings) {
    const { type, key, pool } = warning
    const selected = draft.proficiencyReplacements?.[key]
    if (!pool?.includes(selected) || taken[type].has(selected)) continue
    warning.selected = selected
    taken[type].add(selected)
    if (type === 'tool') tools.add(selected)
    if (type === 'skill') skills.add(selected)
    if (type === 'savingThrow') owners.savingThrow.set(selected, { level: warning.level })
  }
  for (const warning of warnings) {
    const { type, selected, pool } = warning
    warning.options = pool?.filter(id => id === selected || !taken[type].has(id))
  }
  return {
    tools, skills, warnings,
    // Resiliente può precedere o seguire un privilegio che concede un tiro salvezza.
    savingThrowsFor(key) {
      return [...owners.savingThrow].filter(([, source]) =>
        source.level <= featLevel(key) && (!source.selectionKey || source.selectionKey !== key)
      ).map(([id]) => id)
    },
    // Cambia solo il destinatario della concessione che autorizza l'alternativa.
    resolveEffects(effects) {
      if (!warnings.some(w => w.selected)) return effects
      return effects.map(effect => {
        const type = effectTypes[effect.type]
        const match = warnings.find(w => w.selected && w.type === type && w.id === effect.target &&
          (w.sourceKey === effect.source || w.sourceKey === effect.choiceId))
        return match ? { ...effect, target: match.selected } : effect
      })
    },
  }
}
