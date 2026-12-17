import { getClass, getSubclass, findFeat, findTrait, getRecord, SPELLS } from '../dataAccess.js'
import { getCharacterResourcePools, getSpent } from '../resources.js'
import { characterLabel } from '../characterCatalog.js'
import { featureRecord } from '../featureRecord.js'
import { customFeatSummary } from '../customFeat.js'
import { format, gameDataSourceName } from '../../i18n/index.js'
import { clean } from './layout.js'

// Saved features include both user edits and older entries that only carry an
// ID. Never add features just because a class table lists them.
export function sheetFeatures(c, tr) {
  const pools = getCharacterResourcePools(c)
  const limits = tr('printPdf.featLimits')
  const feats = [], traits = [], groups = []
  const classOrder = c.classes.map(entry => entry.classId)

  function addFeature(classId, entry) {
    const { source, sourceName, level } = entry
    const key = classId || source
    let group = groups.find(g => g.key === key && g.level === level)
    if (!group) {
      const className = classId ? characterLabel(c, 'classes', classId) : sourceName || tr('features.otherSource')
      group = { key, level, className, rows: [] }
      groups.push(group)
    }
    let row = group.rows.find(r => r.source === source)
    if (!row) {
      row = { source, name: sourceName || group.className, subclass: source.startsWith('subclass:'), items: [] }
      group.rows.push(row)
    }
    row.items.push(entry)
  }

  for (const f of c.features) {
    const source = clean(f.source)
    const [kind, id] = source.split(':')
    const subclass = kind === 'subclass'
    const owner = subclass ? getSubclass(id) : kind === 'class' ? getClass(id) : null
    const classId = subclass ? owner?.classId || c.classes.find(entry => entry.subclassId === id)?.classId
      : kind === 'class' ? id : null
    const ref = c.meta?.catalogRefs?.['feature/' + f.id]
    const collection = ref?.collection
    const feat = f.customFeat || findFeat(f.id) || collection === 'feats' || kind === 'feat' || kind === 'background'
    const trait = !feat && (kind === 'species' || findTrait(f.id) || collection === 'traits')
    const catalog = f.customFeat ? null : featureRecord(f.id, classId)
    const sourceName = gameDataSourceName(source, null, c)
    const name = clean(f.name) || catalog?.name || characterLabel(c, 'feature', f.id) || tr('printPdf.feature')
    const stored = clean(f.description)
    const description = stored && stored !== 'undefined' ? stored : catalog?.description
    const pool = pools.find(p => p.id === f.id && p.source === f.source)
    const uses = pool ? Math.max(0, pool.total - getSpent(c, f.id)) + '/' + pool.total + (pool.die ? ' ' + pool.die : '') : ''
    // Several SRD feats have a frequency in the prose but no spendable pool.
    // Don't infer remaining uses or override a custom or imported rule.
    const frequency = !uses && !ref?.packageId && description === catalog?.description && catalog &&
      Object.hasOwn(limits, f.id) ? limits[f.id] : ''
    const selected = c.featureChoices?.[f.id]
    const choices = (Array.isArray(selected) ? selected : []).map(choiceId => {
      const row = getRecord(catalog?.choice?.catalog === 'maneuvers' ? 'maneuvers' : 'feats', choiceId)
        || getRecord('maneuvers', choiceId)
      return { name: row?.name || characterLabel(c, 'choice', choiceId), description: row?.description }
    })
    const origin = kind === 'background' || kind === 'species'
    const level = Number(f.level) || (origin ? catalog?.level || 1 : owner?.levels.find(l => l.features.includes(f.id))?.level)
    const benefits = f.customFeat ? customFeatSummary(f.benefits, SPELLS) : []
    const entry = {
      id: f.id, name, uses, frequency, choices, level, source, sourceName, picks: f.picks,
      description: [description, ...benefits].filter(Boolean).join('\n'),
      expertise: catalog?.choice?.type === 'expertise',
    }
    if (feat) feats.push(entry)
    else if (trait) traits.push(entry)
    else {
      addFeature(classId, entry)
      // Expertise is stored once even when the class grants additional
      // picks later. Report the extra allowance, not a guessed skill order.
      if (entry.expertise) {
        const current = c.classes.find(cl => cl.classId === classId)?.level
        for (const [lv, count] of Object.entries(catalog.choice.byLevel ?? {})) {
          if (current >= Number(lv) && Number(lv) > level) {
            addFeature(classId, { source, sourceName, level: Number(lv), name, choices: [],
              description: format(tr('printPdf.additionalExpertise'), { count }) })
          }
        }
      }
    }
  }
  for (const choice of c.abilityChoices ?? []) {
    if (!choice?.classId || !choice.bonuses) continue
    const bonuses = Object.entries(choice.bonuses).map(([id, n]) => characterLabel(c, 'abilities', id) + ' +' + n)
    addFeature(choice.classId, {
      source: 'class:' + choice.classId, level: choice.level, choices: [],
      name: tr('wizard.asi'), description: bonuses.join(', '), detailOnly: true,
    })
  }
  for (const group of groups) group.rows.sort((a, b) => Number(a.subclass) - Number(b.subclass))
  const byLevel = (a, b) => (a.level || Infinity) - (b.level || Infinity)
  groups.sort((a, b) => byLevel(a, b) || classOrder.indexOf(a.key) - classOrder.indexOf(b.key))
  return { feats: feats.sort(byLevel), traits: traits.sort(byLevel), groups }
}
