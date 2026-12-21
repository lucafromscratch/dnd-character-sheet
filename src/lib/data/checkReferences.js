// Controlli sul catalogo composto. I riferimenti si risolvono nella collezione
// di destinazione, mai in un unico indice globale.
export function checkReferences(data) {
  const indexes = new Map()
  function check(group, id, path) {
    if (!indexes.has(group)) {
      const rows = data[group] ?? data.equipment?.[group] ?? []
      indexes.set(group, new Set(rows.map(row => row.id)))
    }
    if (!indexes.get(group).has(id)) throw new Error(path + ': riferimento assente ' + group + '/' + id)
  }

  const items = new Set()
  for (const group of ['weapons', 'armor', 'tools', 'gear']) {
    for (const item of data.equipment?.[group] ?? []) {
      // I riferimenti "ref" delle dotazioni non indicano la sottocollezione.
      if (items.has(item.id)) throw new Error('equipment: riferimento ambiguo ' + item.id)
      items.add(item.id)
    }
  }
  function checkEquipment(options, path) {
    for (const option of options) {
      for (const { ref } of option.items ?? []) {
        if (ref && !items.has(ref)) throw new Error(path + ': riferimento assente equipment/' + ref)
      }
    }
  }

  for (const skill of data.skills ?? []) check('abilities', skill.ability, 'skills/' + skill.id)
  for (const tool of data.equipment?.tools ?? []) check('abilities', tool.ability, 'equipment.tools/' + tool.id)
  for (const weapon of data.equipment?.weapons ?? []) check('masteryRules', weapon.mastery, 'equipment.weapons/' + weapon.id)
  for (const group of ['features', 'subclassFeatures']) {
    for (const feature of data[group] ?? []) {
      if (feature.upgradeOf) check(group, feature.upgradeOf, group + '/' + feature.id)
      if (feature.sharesPool) check(group, feature.sharesPool, group + '/' + feature.id)
      for (const id of Object.keys(feature.byClass ?? {})) check('classes', id, group + '/' + feature.id)
    }
  }

  for (const cls of data.classes ?? []) {
    const path = 'classes/' + cls.id
    for (const id of [...cls.primaryAbility, ...cls.savingThrows]) check('abilities', id, path)
    for (const id of cls.skillChoices.options) check('skills', id, path)
    for (const id of cls.toolProficiencies) check('tools', id, path)
    checkEquipment(cls.startingEquipment, path)
    if (cls.spellcasting) {
      check('abilities', cls.spellcasting.ability, path)
      check('classes', cls.spellcasting.spellList, path)
    }
    for (const [index, row] of cls.levels.entries()) {
      if (row.level !== index + 1) throw new Error(path + ': atteso livello ' + (index + 1))
      if (cls.spellcasting && !row.spellSlots && !row.pactSlots) {
        throw new Error(path + ': slot assenti al livello ' + row.level)
      }
      for (const id of row.features) check('features', id, path + '/levels/' + row.level)
    }
  }
  for (const sub of data.subclasses ?? []) {
    const path = 'subclasses/' + sub.id
    check('classes', sub.classId, path)
    if (sub.spellcasting) {
      check('abilities', sub.spellcasting.ability, path)
      check('classes', sub.spellcasting.cantripList, path)
    }
    for (const [index, row] of sub.levels.entries()) {
      if (index && row.level <= sub.levels[index - 1].level) throw new Error(path + ': livelli fuori ordine o duplicati')
      for (const id of row.features) check('subclassFeatures', id, path + '/levels/' + row.level)
    }
  }
  for (const species of data.species ?? []) {
    for (const trait of species.traits) check('traits', trait.id ?? trait, 'species/' + species.id)
  }
  for (const { id, choice } of data.traits ?? []) {
    if (choice?.type === 'skill' && choice.options !== 'any') {
      for (const skill of choice.options) check('skills', skill, 'traits/' + id)
    }
    if (choice?.type === 'option') {
      for (const option of choice.options) {
        for (const grant of option.grants ?? []) {
          if (grant.spell) check('spells', grant.spell, 'traits/' + id + '/' + option.id)
        }
      }
    }
  }
  const toolOptions = new Set((data.equipment?.tools ?? []).flatMap(tool => [
    tool.id, ...(tool.variants ?? []).map(variant => tool.id + ':' + variant.id),
  ]))
  const proficiencyGroups = { skill: 'skills', tool: 'tools', savingThrow: 'abilities' }
  for (const group of ['classes', 'features', 'subclassFeatures', 'backgrounds', 'feats']) {
    for (const row of data[group] ?? []) {
      const seen = new Set()
      for (const { type, id, options } of row.proficiencyAlternatives ?? []) {
        const path = group + '/' + row.id + '/proficiencyAlternatives/' + id
        check(proficiencyGroups[type], id, path)
        if (seen.has(type + ':' + id)) throw new Error(path + ': regola duplicata')
        seen.add(type + ':' + id)
        if (options === 'artisan' && type !== 'tool') throw new Error(path + ': gruppo riservato agli strumenti')
        if (!Array.isArray(options)) continue
        if (new Set(options).size !== options.length) throw new Error(path + ': opzione duplicata')
        for (const option of options) {
          if (type === 'tool' && toolOptions.has(option)) continue
          check(proficiencyGroups[type], option, path)
        }
      }
    }
  }
  const choiceGroups = new Map([
    ['ability', 'abilities'], ['skill', 'skills'], ['spellList', 'classes'], ['spell', 'spells'],
  ])
  for (const feat of data.feats ?? []) {
    const path = 'feats/' + feat.id
    if (feat.prerequisiteFeature) check('features', feat.prerequisiteFeature, path)
    for (const ability of feat.prerequisite?.ability?.anyOf ?? []) check('abilities', ability, path)
    for (const benefit of feat.benefits ?? []) {
      if (benefit.spell) check('spells', benefit.spell, path)
      if (benefit.tool) check('tools', benefit.tool, path)
    }
    for (const choice of feat.choices ?? []) {
      if (choice.options === 'any') continue
      const group = choiceGroups.get(choice.type)
      for (const option of choice.options) {
        if (group) check(group, option, path)
        if (choice.type === 'tool' && !toolOptions.has(option)) {
          throw new Error(path + ': riferimento assente tools/' + option)
        }
      }
    }
  }
  for (const bg of data.backgrounds ?? []) {
    const path = 'backgrounds/' + bg.id
    for (const id of bg.abilityScoreOptions) check('abilities', id, path)
    for (const id of bg.skillProficiencies) check('skills', id, path)
    check('feats', bg.feat, path)
    if (bg.featChoice && !data.feats.find(f => f.id === bg.feat).variants?.some(v => v.id === bg.featChoice)) {
      throw new Error(path + ': variante assente ' + bg.feat + '/' + bg.featChoice)
    }
    if (bg.toolProficiency.id) check('tools', bg.toolProficiency.id, path)
    checkEquipment([bg.equipment.a, bg.equipment.b], path)
  }
  for (const spell of data.spells ?? []) {
    for (const id of spell.classes) check('classes', id, 'spells/' + spell.id)
  }
}
