import { tick } from 'svelte'

// Dopo la chiusura dell'editor rendi visibile la voce salvata anche negli elenchi lunghi.
export async function revealEntry(container, id) {
  await tick()
  container?.querySelector('[data-id="' + CSS.escape(id) + '"]')?.scrollIntoView({ block: 'nearest' })
}
