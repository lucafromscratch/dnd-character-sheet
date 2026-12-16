import { v5 } from 'uuid'

// Keep exact matches for the historical English and Italian IDs without
// including the old titles in the SRD catalog. Each key is UUIDv5(URL, oldId).
const aliases = new Map([
  ['81af27b6-1bdd-558d-bd8d-acdd6d7cc532', 'floating_disk'],
  ['1285077f-aad5-54f7-b694-d41a216cd58e', 'floating_disk'],
  ['876589d7-ccc7-5483-a25f-4bbd7f88b461', 'hideous_laughter'],
  ['fd6dff8d-f60a-5954-a6d8-25aead3b3198', 'hideous_laughter'],
  ['64c90410-b458-5cad-aa27-84a0daaa4c0d', 'arcanists_magic_aura'],
  ['b8eeffec-638e-59b5-9e83-e60f79b77af7', 'arcanists_magic_aura'],
  ['be536929-3cd8-5037-9809-22946c2ab56a', 'acid_arrow'],
  ['f5baa0df-fc8b-5844-8091-38ebffa1b847', 'acid_arrow'],
  ['d8e59b05-baf8-58f0-8a1c-48786876c3dd', 'tiny_hut'],
  ['8a06278c-3167-5fd7-af97-5b1d26ae740e', 'tiny_hut'],
  ['89350762-6208-5667-8f9b-aa45dbbf2fee', 'private_sanctum'],
  ['6f9e28d6-76ed-5ef2-b25e-908252ead8eb', 'private_sanctum'],
  ['31941840-80fb-50e1-8458-ac247fb673b3', 'secret_chest'],
  ['9f9296f1-0469-576e-8bd7-c8a23ddd3b20', 'secret_chest'],
  ['f98a1e08-b4cc-507c-b27c-8cac3dc8c53b', 'faithful_hound'],
  ['00512b0f-d676-5cbd-a129-cd56840f3419', 'faithful_hound'],
  ['a801be28-74e1-5738-9fee-4f5f7402a992', 'resilient_sphere'],
  ['81bf7e0b-6abc-5e7d-83ad-cc490e590b62', 'resilient_sphere'],
  ['70eeca0d-edbf-50f4-8080-76100a598ee6', 'black_tentacles'],
  ['11caf885-8e49-5931-94f3-035d641b8091', 'black_tentacles'],
  ['e94c28d1-4e78-5933-b741-4e98612f8191', 'telepathic_bond'],
  ['f81d2195-3584-578e-b255-91fdaa7cd67f', 'telepathic_bond'],
  ['56d653f2-369a-5478-beb6-de1f6968f0e6', 'arcane_hand'],
  ['51cd6556-2740-55f6-b1d7-267c0c98ca86', 'arcane_hand'],
  ['d97c733a-1909-5b23-8ec2-8c3024ae25dc', 'irresistible_dance'],
  ['26b61e3e-6eb9-5a87-a136-6299b4f5b729', 'irresistible_dance'],
  ['83f65ebd-d283-5f7f-b215-999e5878c8e9', 'instant_summons'],
  ['d905c69f-9c6f-54e1-b9af-d4a9aa0a76dc', 'instant_summons'],
  ['b1737a27-cb6d-5e20-9804-4cefb1bad18f', 'freezing_sphere'],
  ['dea768a7-87cc-5924-8bdf-871a010c9e28', 'freezing_sphere'],
  ['cafd9dde-1832-5203-b3b5-98f2aaaa76eb', 'magnificent_mansion'],
  ['f5d3eee7-9e0f-5f53-b938-89f16c5da13a', 'magnificent_mansion'],
  ['2d844752-29cd-5adc-a281-d5a9c1565853', 'arcane_sword'],
  ['b64ba243-8f8e-5f82-b116-15b4fc1c0cdb', 'arcane_sword'],
])

export function canonicalSpellId(id) {
  if (typeof id !== 'string' || !id.includes('_')) return id
  return aliases.get(v5(id, v5.URL)) ?? id
}
