import { describe, it, expect } from 'vitest'
import { toolName, toolIdFromText } from '../src/i18n/index.js'
import { TOOLS } from '../src/lib/dataAccess.js'

describe('toolIdFromText', () => {
  it('riporta il nome visibile all\'id dello strumento (round trip)', () => {
    for (const tool of TOOLS) expect(toolIdFromText(toolName(tool.id))).toBe(tool.id)
  })
  it('gestisce le varianti, per esempio gli strumenti musicali', () => {
    const tool = TOOLS.find((t) => t.variants?.length)
    expect(tool).toBeTruthy()
    const id = `${tool.id}:${tool.variants[0].id}`
    expect(toolIdFromText(toolName(id))).toBe(id)
  })
  it('lascia invariati gli id e i testi personalizzati', () => {
    expect(toolIdFromText(TOOLS[0].id)).toBe(TOOLS[0].id)
    expect(toolIdFromText('  Attrezzi del nonno ')).toBe('Attrezzi del nonno')
    expect(toolIdFromText('   ')).toBe('')
  })
})
