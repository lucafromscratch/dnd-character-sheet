import { abilityName, gameDataSourceName, skillName, format } from '../i18n/index.js'
import { getSpecies, findFeat, findTrait, findFeature, findSubclassFeature, provider, relatedId, visibleId } from './dataAccess.js'
import { featureRecord, pickLabel } from './featureRecord.js'
import { speciesBenefits, optionGrants } from './speciesGrants.js'
import { traitSection, localFeatReference } from './reference.js'
import { customReference, referenceKey, sourceAddress } from './catalogChoices.js'
import { characterLabel } from './characterCatalog.js'
import { totalLevel } from './dndCalc.js'
import { baseId, phbId } from './data/sourceIndex.js'

// Per i pacchetti con regole sconosciute si usa l'estratto del manuale.
export function masteryHint(id, translate) {
  const key = 'sheet.mastery.' + id
  const hint = translate(key)
  return provider('masteryRules', id) || hint === key ? '' : hint
}

function classHint(character, owner, id, translate) {
  const packageId = provider('features', id)?.packageId ?? character.meta?.catalogRefs?.['feature/' + id]?.packageId
  if (packageId && packageId !== phbId) return ''
  const level = character.classes.find(cl => cl.classId === owner)?.level
  if (!level) return ''
  if (id === 'weapon_mastery' && character.weaponMasteries?.length) {
    return character.weaponMasteries.map(key => characterLabel(character, 'weapons', key)).join(' · ')
  }
  if (owner === 'wizard') {
    const levels = Math.ceil(level / 2)
    if (id === 'arcane_recovery') return levels === 1
      ? translate('sheet.arcaneRecoveryOne') : format(translate('sheet.arcaneRecovery'), { levels })
    if (id === 'spellcasting_wizard') return translate('sheet.wizardSpells')
  }
  if (owner === 'fighter') {
    if (id === 'second_wind') return format(translate('sheet.secondWind'), { level })
    if (id === 'action_surge') return translate('sheet.actionSurge')
    if (id === 'tactical_mind') return translate('sheet.tacticalMind')
  }
  return ''
}

export function sheetFeatReference(feature, index, translate) {
  if (!feature.customFeat) return { type: 'feat', id: feature.id }
  if (feature.customRef?.group === 'feats') {
    const ref = customReference('feats', feature.customRef)
    if (index.has(referenceKey(ref.type, ref.id))) return ref
  }
  return localFeatReference(feature, translate)
}

// A pinned feature may come from a different book than its class or species.
// In that case open its own article instead of a different version in the chapter.
function matchesChapter(parent, owner, group, id) {
  return !id.includes('@') || relatedId(parent, owner, group, baseId(id)) === visibleId(group, id)
}

// Una scelta effettuata al momento della creazione non è una regola generica.
// Le voci del manuale sono risolte per ID e provenienza, mai per nome.
export function featureGroups(character, index, translate) {
  const groups = new Map()
  const choices = character.speciesChoices ?? {}
  const species = getSpecies(character.speciesId)
  const benefits = speciesBenefits(species, choices, totalLevel(character))
  const order = ['class', 'subclass', 'species', 'background', 'feat', 'personal']

  for (const feature of character.features) {
    const source = feature.source || ''
    const [kind, owner] = source.split(':')
    const typed = owner && order.includes(kind)
    const groupId = typed ? source : 'personal'
    const chapter = typed && index.get(referenceKey(kind, owner))
    if (!groups.has(groupId)) {
      groups.set(groupId, {
        id: groupId, kind: typed ? kind : 'personal',
        name: typed ? gameDataSourceName(source, null, character) : translate('sheet.personal'),
        saved: typed ? character.meta?.catalogRefs?.[sourceAddress(kind, owner).join('/')] : null,
        reference: chapter ? { type: kind, id: owner, choices } : null,
        items: [],
      })
    }

    const id = feature.id
    const record = featureRecord(id, owner)
    const official = !feature.customFeat && !feature.custom && Boolean(record || typed)
    let title = feature.name || record?.name || translate('common.unnamed')
    let description = feature.description && feature.description !== 'undefined' ? feature.description : record?.description ?? ''
    let summary = ''
    let reference = null
    let icon = 'feat'
    let grants = []
    const picks = (feature.picks ?? []).flatMap(pick => (pick.values ?? []).map(value => pickLabel(character, pick.type, value)))

    if (feature.customFeat || (official && findFeat(id))) {
      reference = sheetFeatReference(feature, index, translate)
      if (official) description = index.get(referenceKey('feat', id))?.description || description
    } else if (official && findTrait(id)) {
      const traitId = baseId(id)
      const trait = species && matchesChapter('species', species.id, 'traits', id)
        && benefits.traits.find(tr => tr.id === traitId)
      icon = traitId
      reference = trait ? { type: 'species', id: species.id, anchor: traitId, choices } : { type: 'trait', id }
      if (trait?.id === 'darkvision' && trait.range) {
        description = trait.description
        summary = format(translate('reference.visionShort'), { distance: trait.range + ' m' })
      }
      if (trait?.choice?.type === 'skill' && choices[traitId]) {
        title = trait.name
        description = format(translate('sheet.skillGranted'), { skill: skillName(choices[traitId]) })
      }
      if (trait?.choice?.type === 'option') {
        const option = traitSection(trait).options.find(item => item.id === choices[traitId])
        if (option) {
          grants = optionGrants(option, species, { wizard: true })
          const cantrip = character.speciesSpellChoices?.[traitId]
          if (cantrip) grants.unshift({ spell: cantrip })
          const ability = character.speciesSpellcastingAbility
          if (ability && ['elf__elven_lineage', 'gnome__gnomish_lineage'].includes(traitId)) {
            summary = format(translate('sheet.lineageAbility'), { ability: abilityName(ability) })
          } else if (option.rule) summary = option.rule
          else if (grants.length) {
            const key = 'reference.traitHints.' + traitId
            if (translate(key) !== key) summary = translate(key)
          }
        }
      }
    } else if (official && record) {
      icon = id.startsWith('spellcasting_') || id === 'arcane_recovery' ? 'spell' : id === 'ritual_adept' ? 'book' : 'class'
      if (kind === 'class') summary = classHint(character, owner, id, translate)
      const anchor = 'level-' + feature.level
      const section = chapter?.sections?.find(section => section.id === anchor)
      const group = kind === 'subclass' ? 'subclassFeatures' : 'features'
      if (section?.featureIds?.includes(baseId(id)) && matchesChapter(sourceAddress(kind, owner)[0], owner, group, id)) {
        reference = { type: kind, id: owner, anchor, feature: baseId(id) }
      } else if (findFeature(id) || findSubclassFeature(id)) {
        reference = { type: findFeature(id) ? 'classFeature' : 'subclassFeature', id }
      }
    }
    if (feature.customRef && !feature.customFeat) reference = customReference(feature.customRef.group, feature.customRef)
    if (reference && !reference.article && !index.has(referenceKey(reference.type, reference.id))) reference = null
    const chosen = character.featureChoices[id] ?? []
    const choicesList = chosen.map(value => {
      const type = record?.choice?.catalog === 'maneuvers' ? 'rule' : 'feat'
      return { id: value, name: characterLabel(character, 'choice', value), reference: { type, id: value } }
    })
    groups.get(groupId).items.push({
      feature, title, description, summary, official, icon, reference, grants, picks, choices: choicesList,
    })
  }
  return [...groups.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
}
