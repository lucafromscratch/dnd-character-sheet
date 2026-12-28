import { WEAPONS, ARMORS } from './dataAccess.js'

export { WEAPONS, ARMORS }

export const languagesOf = text => (text ?? '').split(',').map(s => s.trim()).filter(Boolean)

export const WEAPON_PROFICIENCY_OPTIONS = [
  { value: 'simple', labelKey: 'combat.simpleWeapons' },
  { value: 'martial', labelKey: 'combat.martialWeapons' },
]

export const ARMOR_PROFICIENCY_OPTIONS = [
  { value: 'light', labelKey: 'combat.armor_light' },
  { value: 'medium', labelKey: 'combat.armor_medium' },
  { value: 'heavy', labelKey: 'combat.armor_heavy' },
  { value: 'shields', labelKey: 'combat.armor_shields' },
]

export const weaponsFromCategories = (categories = []) =>
  WEAPONS.filter((weapon) => categories.includes(weapon.category)).map((weapon) => weapon.id)

const normalizeCategories = (values, allowed, items) => {
  const found = new Set(values.map((value) => String(value).toLowerCase()))
  for (const category of allowed) {
    if (values.some((value) => items.some((item) => item.id === value && item.category === category))) found.add(category)
  }
  return allowed.filter((category) => found.has(category))
}

export const normalizeWeaponProficiencies = (values = []) => normalizeCategories(values, ['simple', 'martial'], WEAPONS)
export const normalizeArmorProficiencies = (values = []) => normalizeCategories(values, ['light', 'medium', 'heavy', 'shields'], ARMORS)
