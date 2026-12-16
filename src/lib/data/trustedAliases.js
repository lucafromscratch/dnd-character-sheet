import { canonicalSpellId } from './spellIds.js'

// The historical v2 export is the only migration table allowed to extend the
// bundled aliases. A package name or ID alone must never authorize save edits.
const legacyDigest = '50f8bc44235575d22ba4d3a3c157ab9080ad865bdebe649fb682c09ead217095'

export async function trustedAliases(bundled, packages) {
  if (!globalThis.crypto?.subtle) return bundled
  for (const pack of packages) {
    const ids = pack?.compatibility?.legacyIds
    if (!ids) continue
    const bytes = new TextEncoder().encode(JSON.stringify(ids))
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    if (Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('') === legacyDigest) {
      // Verify the original table first, then resolve its targets in the current catalog.
      const spells = Object.fromEntries(Object.entries(ids.spells).map(([key, id]) => [key, canonicalSpellId(id)]))
      return { ...ids, spells }
    }
  }
  return bundled
}
