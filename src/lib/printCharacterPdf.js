import srdAttribution from '../../public/ATTRIBUTION.txt?raw'
import { characterLabel } from './characterCatalog.js'
import { ABILITIES, SKILLS, CONDITIONS } from './dataAccess.js'
import { abilityMod, formatMod, getSavingThrowMod, getSkillMod, getSkillProfLevel, getSpellAttackBonus, getSpellSaveDC, getAttackBonus, getDamageBonus, proficiencyBonus, totalLevel } from './dndCalc.js'
import { getMulticlassSpellSlots } from './multiclass.js'
import { formatDistance } from './distance.js'
import { get } from 'svelte/store'
import { toolName, t, format, locale } from '../i18n/index.js'
import { attackMastery } from './attackDetails.js'

// The sheet is drawn as four original A4 portrait SVG pages, then embedded in a
// small image-based PDF. This avoids font and layout differences between viewers.
const PAGE_W = 595
const PAGE_H = 842
const ART_W = 1240
const ART_H = 1754
const PAPER = '#f5eedc'
const INK = '#29251f'
const MUTED = '#776b59'
const RED = '#742f2c'
const GOLD = '#b18a48'
const LINE = '#c9b995'

const formatWeightKg = (weight) => `${new Intl.NumberFormat(get(locale), { maximumFractionDigits: 1 }).format(weight)} kg`

const textBytes = (text) => new TextEncoder().encode(text)
const concatBytes = (chunks) => {
  const size = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const out = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length }
  return out
}
const clean = (value) => String(value ?? '').trim()
const esc = (value) => clean(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
const wrap = (value, maxChars) => {
  const result = []
  for (const paragraph of clean(value).split(/\r?\n/)) {
    let line = ''
    for (const word of paragraph.split(/\s+/)) {
      if (!word) continue
      if (line && `${line} ${word}`.length > maxChars) { result.push(line); line = word }
      else line = line ? `${line} ${word}` : word
    }
    if (line) result.push(line)
  }
  return result
}

function makePage(char, pageNumber, title, subtitle = '', distanceUnit = 'ft') {
  const tr = get(t)
  const out = []
  const headingFamily = 'Georgia,serif'
  const rect = (x, y, w, h, fill = '#fbf8ef', stroke = LINE, radius = 16) => out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`)
  const line = (x1, y1, x2, y2, color = LINE, width = 2) => out.push(`<path d="M${x1} ${y1} L${x2} ${y2}" fill="none" stroke="${color}" stroke-width="${width}"/>`)
  const text = (value, x, y, size = 26, color = INK, weight = 400, family = 'Georgia,serif', anchor = 'start') => {
    const v = esc(value)
    if (v) out.push(`<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}">${v}</text>`)
  }
  const paragraph = (value, x, y, width, size = 23, color = INK, maxLines = 6, leading = 1.35) => {
    const lines = wrap(value, Math.floor(width / (size * 0.53))).slice(0, maxLines)
    lines.forEach((item, index) => text(item, x, y + index * size * leading, size, color))
    return y + lines.length * size * leading
  }
  const labelValue = (label, value, x, y, width, valueSize = 28) => {
    text(label.toUpperCase(), x, y, 17, MUTED, 700, 'Arial,sans-serif')
    paragraph(value || '—', x, y + 34, width, valueSize, INK, 2)
  }
  const cardTitle = (value, x, y, size = 28) => text(value, x, y, size, RED, 700, headingFamily)
  const base = (pgTitle, pgSubtitle) => {
    out.push(`<rect width="${ART_W}" height="${ART_H}" fill="${PAPER}"/>`)
    out.push(`<rect x="24" y="24" width="1192" height="1706" rx="22" fill="none" stroke="${RED}" stroke-width="4"/>`)
    out.push(`<rect x="34" y="34" width="1172" height="1686" rx="18" fill="none" stroke="${GOLD}" stroke-width="1.5"/>`)
    text('✦', 62, 83, 30, GOLD, 700)
    text('✦', 1175, 83, 30, GOLD, 700, 'Georgia,serif', 'end')
    text(pgTitle.toUpperCase(), 86, 85, 22, RED, 700, headingFamily)
    text(clean(char.name) || tr('wizard.unnamed'), 620, 88, 25, INK, 700, headingFamily, 'middle')
    text(pgSubtitle, 86, 121, 18, MUTED, 400, 'Arial,sans-serif')
    line(58, 143, 1182, 143, GOLD, 2)
    line(58, 1680, 1182, 1680, GOLD, 2)
    text(tr('printPdf.brand'), 62, 1710, 15, MUTED, 700, 'Arial,sans-serif')
    text(format(tr('printPdf.pageOf'), { page: pageNumber, total: 4 }), 1178, 1710, 15, MUTED, 700, 'Arial,sans-serif', 'end')
  }

  const level = totalLevel(char)
  const pb = proficiencyBonus(level)
  const classText = (char.classes || []).map(entry => {
    const cls = characterLabel(char, 'classes', entry.classId)
    const subclass = characterLabel(char, 'subclasses', entry.subclassId)
    return `${cls} ${entry.level}${subclass ? ` · ${subclass}` : ''}`
  }).join(' / ')
  const species = characterLabel(char, 'species', char.speciesId)
  const background = characterLabel(char, 'backgrounds', char.backgroundId)
  const skillsByAbility = Object.fromEntries(ABILITIES.map(ab => [ab.id, SKILLS.filter(skill => skill.ability === ab.id)]))

  if (pageNumber === 1) {
    base(title, subtitle)
    rect(58, 166, 1124, 170, '#eee3ca', GOLD)
    labelValue(tr('printPdf.characterName'), char.name, 82, 207, 470, 33)
    labelValue(tr('printPdf.classSubclass'), classText, 82, 286, 480, 25)
    labelValue(tr('header.level'), level || '', 590, 286, 115, 27)
    labelValue(tr('printPdf.race'), species, 748, 286, 180, 25)
    labelValue(tr('biography.background'), background, 970, 286, 180, 25)
    const x0 = 58, y0 = 362, gapX = 22, gapY = 20, cardW = 551, cardH = 390
    ABILITIES.forEach((ab, index) => {
      const col = index % 2, row = Math.floor(index / 2)
      const x = x0 + col * (cardW + gapX), y = y0 + row * (cardH + gapY)
      rect(x, y, cardW, cardH)
      const score = Number(char.abilities?.[ab.id] ?? 10)
      const mod = formatMod(abilityMod(score))
      text(ab.name.toUpperCase(), x + 22, y + 43, 23, RED, 700, 'Arial,sans-serif')
      text(score, x + cardW - 104, y + 64, 45, INK, 700, 'Georgia,serif', 'middle')
      text(mod, x + cardW - 42, y + 64, 30, RED, 700, 'Georgia,serif', 'middle')
      line(x + 20, y + 82, x + cardW - 20, y + 82)
      const save = char.savingThrowProfs?.[ab.id] ? '●' : '○'
      text(`${tr('printPdf.savingThrow')}   ${save}   ${formatMod(getSavingThrowMod(ab.id, char))}`, x + 22, y + 113, 20, MUTED, 600, 'Arial,sans-serif')
      skillsByAbility[ab.id].forEach((skill, skillIndex) => {
        const sy = y + 151 + skillIndex * 43
        const prof = getSkillProfLevel(skill.id, char)
        text(`${prof ? (prof === 2 ? '◆' : '●') : '○'}  ${skill.name}`, x + 24, sy, 21, INK, 400, 'Arial,sans-serif')
        text(formatMod(getSkillMod(skill.id, skill.ability, char)), x + cardW - 26, sy, 21, INK, 700, 'Arial,sans-serif', 'end')
      })
    })
    rect(58, 1592, 1124, 62, '#eee3ca', GOLD, 12)
    text(`${tr('header.proficiencyBonus').toUpperCase()}   +${pb}`, 80, 1632, 22, RED, 700, 'Arial,sans-serif')
    text(`${tr('wizard.alignment')}: ${clean(char.alignment) || '—'}     ${tr('printPdf.experience')}: ${char.xp || 0} ${tr('printPdf.xpUnit')}`, 430, 1632, 20, INK, 400, 'Arial,sans-serif')
  }

  if (pageNumber === 2) {
    base(title, subtitle)
    const stats = [
      [tr('combat.ac'), char.ac], [tr('combat.initiative'), formatMod(char.initiativeBonus || 0)], [tr('abilities.passivePerception'), 10 + getSkillMod('perception', 'wis', char)], [tr('combat.speed'), formatDistance(char.speed, distanceUnit)],
      [tr('combat.hp'), `${char.hp?.current ?? 0} / ${char.hp?.max ?? 0}`], [tr('combat.temp'), char.hp?.temp || 0], [tr('combat.hitDice'), (char.hitDice || []).map(d => `${d.current}/${d.total} ${d.die}`).join(' · ') || '—'],
    ]
    stats.forEach((item, i) => {
      const cardW = 267, cardGap = 18
      const x = 58 + (i % 4) * (cardW + cardGap), y = 166 + Math.floor(i / 4) * 138
      rect(x, y, cardW, 112, i === 4 ? '#eee3ca' : '#fbf8ef', i === 4 ? GOLD : LINE)
      text(item[0].toUpperCase(), x + 17, y + 32, 15, MUTED, 700, 'Arial,sans-serif')
      text(item[1] ?? '—', x + 17, y + 80, 32, RED, 700)
    })
    rect(58, 462, 1124, 405)
    cardTitle(tr('printPdf.attacks'), 82, 505)
    const headers = [[tr('printPdf.colWeapon'), 84], [tr('printPdf.colBonus'), 544], [tr('printPdf.colDamage'), 675], [tr('printPdf.colRange'), 865]]
    headers.forEach(([label, x]) => text(label.toUpperCase(), x, 545, 16, MUTED, 700, 'Arial,sans-serif'))
    line(80, 565, 1160, 565)
    const masteryText = (attack, character) => {
      const m = attackMastery(attack, character)
      return m?.active ? `${tr('attacks.mastery')}: ${m.name}` : ''
    }
    ;(char.attacks || []).slice(0, 7).forEach((attack, i) => {
      const y = 605 + i * 37
      text(attack.name || '—', 84, y, 21)
      text(formatMod(getAttackBonus(attack, char)), 544, y, 21, INK, 600)
      text(`${attack.damageDice || ''}${getDamageBonus(attack, char) ? formatMod(getDamageBonus(attack, char)) : ''} ${attack.damageType || ''}`, 675, y, 20)
      text([formatDistance(attack.range, distanceUnit), attack.properties, masteryText(attack, char), attack.notes].filter(Boolean).join(' · '), 865, y, 17, MUTED, 400, 'Arial,sans-serif')
      line(80, y + 13, 1160, y + 13, '#ded4c0', 1)
    })
    rect(58, 891, 540, 285)
    cardTitle(tr('printPdf.deathSaves'), 82, 935, 25)
    text(`${tr('combat.successes')}: ${'● '.repeat(Math.min(3, char.deathSaves?.successes || 0))}${'○ '.repeat(Math.max(0, 3 - (char.deathSaves?.successes || 0)))}`, 85, 995, 22, INK, 400, 'Arial,sans-serif')
    text(`${tr('combat.failures')}: ${'● '.repeat(Math.min(3, char.deathSaves?.failures || 0))}${'○ '.repeat(Math.max(0, 3 - (char.deathSaves?.failures || 0)))}`, 85, 1045, 22, INK, 400, 'Arial,sans-serif')
    text(`${tr('header.inspiration')}: ${char.inspiration ? tr('common.yes') : tr('common.no')}     ${tr('printPdf.exhaustionLabel')}: ${char.exhaustion || 0}`, 85, 1100, 19, INK, 400, 'Arial,sans-serif')
    rect(620, 891, 562, 285)
    cardTitle(tr('printPdf.proficienciesLanguages'), 644, 935, 25)
    paragraph([...new Set([...(char.armorProficiencies || []), ...(char.weaponProficiencies || []), ...(char.toolProficiencies || []).map(toolName)])].join(', ') || tr('printPdf.noProficiencies'), 644, 980, 505, 20, INK, 5)
    paragraph(char.languages || tr('printPdf.noLanguages'), 644, 1095, 505, 20, MUTED, 2)
    rect(58, 1200, 1124, 454)
    cardTitle(tr('printPdf.features'), 82, 1243)
    ;(char.features || []).slice(0, 11).forEach((feature, i) => {
      const col = i < 6 ? 0 : 1, row = i < 6 ? i : i - 6
      const x = 84 + col * 548, y = 1283 + row * 61
      text(feature.name || tr('printPdf.feature'), x, y, 20, RED, 700)
      paragraph(feature.description || feature.source || '', x, y + 25, 500, 16, INK, 1)
    })
  }

  if (pageNumber === 3) {
    base(title, subtitle)
    const spellAbility = ABILITIES.find(item => item.id === char.spellcasting?.ability)
    rect(58, 166, 1124, 178, '#eee3ca', GOLD)
    labelValue(tr('customFeat.spellAbility'), spellAbility?.name, 82, 207, 315, 26)
    labelValue(tr('printPdf.saveDC'), getSpellSaveDC(char) ?? '', 460, 207, 220, 28)
    labelValue(tr('printPdf.spellAttackBonus'), getSpellAttackBonus(char) == null ? '' : formatMod(getSpellAttackBonus(char)), 760, 207, 370, 28)
    cardTitle(tr('spells.slots'), 82, 317, 24)
    const classSlots = char.classes?.length > 1 ? getMulticlassSpellSlots(char.classes) : null
    for (let n = 1; n <= 9; n++) {
      const x = 82 + (n - 1) * 119
      const stored = char.spellcasting?.slots?.[n] || { total: 0, used: 0 }
      const total = classSlots ? classSlots[n - 1] : stored.total
      rect(x, 368, 100, 92, '#fbf8ef', LINE, 12)
      text(format(tr('printPdf.slotLevel'), { level: n }), x + 50, 399, 15, MUTED, 700, 'Arial,sans-serif', 'middle')
      text(total ? `${stored.used || 0} / ${total}` : '—', x + 50, 438, 23, RED, 700, 'Georgia,serif', 'middle')
    }
    rect(58, 490, 550, 1164)
    cardTitle(tr('printPdf.knownSpells'), 82, 533)
    const spells = char.spellcasting?.spells || []
    spells.slice(0, 27).forEach((spell, i) => {
      const y = 583 + i * 38
      text(`L${spell.level || 0}`, 84, y, 17, RED, 700, 'Arial,sans-serif')
      text(spell.name || '—', 145, y, 19, INK, 600)
      text([formatDistance(spell.range, distanceUnit), spell.duration, spell.concentration ? 'C' : '', spell.ritual ? 'R' : ''].filter(Boolean).join(' · '), 145, y + 18, 13, MUTED, 400, 'Arial,sans-serif')
      line(82, y + 26, 584, y + 26, '#ded4c0', 1)
    })
    if (!spells.length) paragraph(tr('printPdf.noSpells'), 82, 590, 480, 22, MUTED, 4)
    if (spells.length > 27) text(format(tr('printPdf.moreSpells'), { count: spells.length - 27 }), 82, 1615, 16, MUTED, 400, 'Arial,sans-serif')

    rect(632, 490, 550, 827)
    cardTitle(tr('inventory.equipment'), 656, 533)
    const equipment = char.equipment || []
    let equipmentY = 580
    for (const [index, item] of equipment.slice(0, 24).entries()) {
      const y = equipmentY
      if (y > 1274) {
        text(format(tr('printPdf.moreItems'), { count: equipment.length - index }), 658, 1292, 16, MUTED, 400, 'Arial,sans-serif')
        break
      }
      text(`${item.name || tr('printPdf.item')}${Number(item.qty) > 1 ? ` ×${item.qty}` : ''}`, 658, y, 18, INK, 600)
      text(item.weight ? formatWeightKg(item.weight) : '', 1148, y, 15, MUTED, 400, 'Arial,sans-serif', 'end')
      if (item.notes) {
        text(item.notes, 680, y + 18, 13, MUTED, 400, 'Arial,sans-serif')
        line(656, y + 28, 1158, y + 28, '#ded4c0', 1)
        equipmentY += 39
      } else {
        line(656, y + 8, 1158, y + 8, '#ded4c0', 1)
        equipmentY += 28
      }
    }
    if (equipment.length > 24 && equipmentY < 1274) text(format(tr('printPdf.moreItems'), { count: equipment.length - 24 }), 658, equipmentY + 20, 16, MUTED, 400, 'Arial,sans-serif')
    if (!equipment.length) paragraph(tr('printPdf.noItems'), 656, 585, 490, 21, MUTED, 2)
    rect(632, 1340, 550, 314, '#eee3ca', GOLD)
    cardTitle(tr('printPdf.purse'), 656, 1383, 25)
    const coins = char.currency || {}
    const coinRows = [[tr('printPdf.coin.copper'), 'cp'], [tr('printPdf.coin.silver'), 'sp'], [tr('printPdf.coin.electrum'), 'ep'], [tr('printPdf.coin.gold'), 'gp'], [tr('printPdf.coin.platinum'), 'pp']]
    coinRows.forEach(([name, key], i) => {
      const x = 660 + (i % 2) * 244, y = 1432 + Math.floor(i / 2) * 65
      text(name.toUpperCase(), x, y, 15, MUTED, 700, 'Arial,sans-serif')
      text(coins[key] || 0, x, y + 31, 26, RED, 700)
    })
  }

  if (pageNumber === 4) {
    base(title, subtitle)
    rect(58, 166, 1124, 229, '#eee3ca', GOLD)
    cardTitle(tr('biography.appearance'), 82, 208)
    const appearance = [[tr('biography.age'), char.age], [tr('biography.height'), char.height], [tr('biography.weight'), char.weight], [tr('biography.eyes'), char.eyes], [tr('biography.hair'), char.hair], [tr('biography.skin'), char.skin]]
    appearance.forEach((item, i) => labelValue(item[0], item[1], 84 + (i % 3) * 355, 251 + Math.floor(i / 3) * 72, 320, 22))
    rect(58, 420, 1124, 333)
    cardTitle(tr('printPdf.backstory'), 82, 462)
    paragraph(char.backstory, 84, 505, 1065, 21, INK, 10, 1.45)
    rect(58, 778, 542, 216)
    cardTitle(tr('printPdf.personalityTraits'), 82, 820, 24)
    paragraph(char.personalityTraits, 84, 862, 490, 20, INK, 5)
    rect(620, 778, 562, 216)
    cardTitle(tr('biography.ideals'), 644, 820, 24)
    paragraph(char.ideals, 646, 862, 510, 20, INK, 5)
    rect(58, 1017, 542, 216)
    cardTitle(tr('biography.bonds'), 82, 1059, 24)
    paragraph(char.bonds, 84, 1101, 490, 20, INK, 5)
    rect(620, 1017, 562, 216)
    cardTitle(tr('biography.flaws'), 644, 1059, 24)
    paragraph(char.flaws, 646, 1101, 510, 20, INK, 5)
    rect(58, 1256, 542, 300)
    cardTitle(tr('combat.conditions'), 82, 1298, 24)
    // Le condizioni arrivano dai dati di gioco (ID inglesi e nomi italiani); `char.conditions` usa gli stessi id.
    // L'esaurimento è un valore numerico separato, quindi resta una voce speciale con etichetta tradotta.
    const conditionList = [...CONDITIONS, { id: 'exhaustion', name: tr('printPdf.exhausted') }]
    const active = char.conditions || []
    conditionList.forEach((condition, i) => {
      const x = 84 + (i % 2) * 248, y = 1342 + Math.floor(i / 2) * 27
      const enabled = active.includes(condition.id) || (condition.id === 'exhaustion' && char.exhaustion > 0)
      text(`${enabled ? '☒' : '☐'}  ${condition.name}`, x, y, 19, enabled ? RED : INK, enabled ? 700 : 400, 'Arial,sans-serif')
    })
    rect(620, 1256, 562, 300)
    cardTitle(tr('printPdf.notes'), 644, 1298, 24)
    const entries = char.notesData?.entries || []
    const npcNotes = (char.notesData?.npcs || []).slice(0, 3).map(npc => `${npc.name || tr('notes.npcs')}${npc.role ? ` · ${npc.role}` : ''}${npc.location ? ` · ${npc.location}` : ''}`)
    const placeNotes = (char.notesData?.places || []).slice(0, 3).map(place => place.name).filter(Boolean)
    const noteText = [
      ...(entries.length ? entries.slice(0, 4).map(entry => {
        const tags = (entry.tags || []).map(tag => typeof tag === 'string' ? tag : tag.name).filter(Boolean).join(', ')
        return `${entry.title || entry.type || tr('printPdf.note')}${tags ? ` [${tags}]` : ''}: ${entry.body || ''}`
      }) : [char.notes || '']),
      npcNotes.length ? `${tr('notes.npcs')}: ${npcNotes.join('; ')}` : '',
      placeNotes.length ? `${tr('notes.places')}: ${placeNotes.join(', ')}` : '',
    ].filter(Boolean).join('\n')
    paragraph(noteText || tr('printPdf.notesPlaceholder'), 646, 1342, 510, 17, INK, 12, 1.08)
    const credit = srdAttribution.split(/\r?\n/)[0] + ' Testi adattati per la scheda.'
    wrap(credit, 115).forEach((row, i) => text(row, 62, 1580 + i * 19, 17, INK, 400, 'Arial,sans-serif'))
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ART_W}" height="${ART_H}" viewBox="0 0 ${ART_W} ${ART_H}"><style>text{font-kerning:normal}</style>${out.join('')}</svg>`
}

async function renderPage(char, page, title, subtitle, distanceUnit) {
  const svg = makePage(char, page, title, subtitle, distanceUnit)
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = ART_W
    canvas.height = ART_H
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error('Impossibile preparare una pagina della scheda.')
    context.fillStyle = PAPER
    context.fillRect(0, 0, ART_W, ART_H)
    context.drawImage(image, 0, 0)
    const jpeg = await new Promise((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error('Impossibile esportare la pagina PDF.')), 'image/jpeg', 0.94))
    return new Uint8Array(await jpeg.arrayBuffer())
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function createCharacterPdf(char, distanceUnit = 'ft') {
  const tr = get(t)
  const pageData = await Promise.all([
    renderPage(char, 1, tr('printPdf.pages.p1.title'), tr('printPdf.pages.p1.subtitle'), distanceUnit),
    renderPage(char, 2, tr('printPdf.pages.p2.title'), tr('printPdf.pages.p2.subtitle'), distanceUnit),
    renderPage(char, 3, tr('printPdf.pages.p3.title'), tr('printPdf.pages.p3.subtitle'), distanceUnit),
    renderPage(char, 4, tr('printPdf.pages.p4.title'), tr('printPdf.pages.p4.subtitle'), distanceUnit),
  ])
  const objects = []
  const addObject = (bytes) => { objects.push(bytes); return objects.length }
  addObject(textBytes('<< /Type /Catalog /Pages 2 0 R >>'))
  addObject(textBytes(''))
  const pageIds = []
  for (let index = 0; index < pageData.length; index++) {
    const pageId = objects.length + 1
    const contentId = pageId + 1
    const imageId = pageId + 2
    pageIds.push(pageId)
    addObject(textBytes(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`))
    const content = textBytes(`q\n${PAGE_W} 0 0 ${PAGE_H} 0 0 cm\n/Im0 Do\nQ\n`)
    addObject(concatBytes([textBytes(`<< /Length ${content.length} >>\nstream\n`), content, textBytes('endstream')]))
    const image = pageData[index]
    addObject(concatBytes([textBytes(`<< /Type /XObject /Subtype /Image /Width ${ART_W} /Height ${ART_H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.length} >>\nstream\n`), image, textBytes('\nendstream')]))
  }
  objects[1] = textBytes(`<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`)
  const chunks = [textBytes('%PDF-1.4\n%âãÏÓ\n')]
  const offsets = [0]
  let length = chunks[0].length
  objects.forEach((object, index) => {
    offsets.push(length)
    const wrapped = concatBytes([textBytes(`${index + 1} 0 obj\n`), object, textBytes('\nendobj\n')])
    chunks.push(wrapped)
    length += wrapped.length
  })
  const xrefOffset = length
  const xref = [`xref\n0 ${objects.length + 1}\n`, '0000000000 65535 f \n', ...offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`), `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`].join('')
  chunks.push(textBytes(xref))
  return new Blob([concatBytes(chunks)], { type: 'application/pdf' })
}

export async function downloadCharacterPdf(char, distanceUnit = 'ft') {
  const tr = get(t)
  const blob = await createCharacterPdf(char, distanceUnit)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${(char.name || tr('printPdf.fileFallback')).trim().replace(/[^\p{L}\p{N}_-]+/gu, '_')}_${tr('printPdf.fileSuffix')}.pdf`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
