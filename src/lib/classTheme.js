import { baseId } from './data/sourceIndex.js'

// The first class is the starting class, including when a later class gains more levels.
// Keep themes independent of the installed rule books and the interface language.
const themes = {
  adventurer: {
    night: '#241d46', sky: '#7361b1', horizon: '#f1a995',
    emblem: 'M16 3 28 10v12L16 29 4 22V10ZM16 3v7L4 22h24L16 10 4 10m12 0h12M16 29l-4-7m4 7 4-7',
  },
  wizard: {
    night: '#241d50', sky: '#7460c6', horizon: '#f9b398',
    emblem: 'M16 15Q10 11 3 13v13q7-2 13 2 6-4 13-2V13q-7-2-13 2v13M7 17l5 1m-5 3 5 1m8-4 5-1m-5 5 5-1M16 2l1.5 4.5L22 8l-4.5 1.5L16 14l-1.5-4.5L10 8l4.5-1.5Z',
  },
  barbarian: {
    night: '#411d24', sky: '#c2442d', horizon: '#ffc469',
    emblem: 'M16 3v26m-3 0h6M5 5q5 5 11 3 6 2 11-3 5 8-1 16-2-7-10-6-8-1-10 6Q0 13 5 5ZM9 8l-2 6m16-6 2 6M14 20l4 2-4 2 4 2',
  },
  bard: {
    night: '#4d1f42', sky: '#c35478', horizon: '#ffc585',
    emblem: 'M6 4c7 0 2 8 0 12-3 7 3 10 10 10s13-3 10-10c-2-4-7-12 0-12M9 10h14m-11 0v11m4-11v12m4-12v11m-9 8h10M16 2l1 2 2 1-2 1-1 2-1-2-2-1 2-1Z',
  },
  cleric: {
    night: '#30304d', sky: '#967497', horizon: '#ffe28f',
    emblem: 'M16 2v5m0 18v5M2 16h5m18 0h5M6 6l4 4m12 12 4 4M6 26l4-4M22 10l4-4M16 9a7 7 0 1 1 0 14 7 7 0 1 1 0-14Zm0 3v8m-3-5h6',
  },
  druid: {
    night: '#103733', sky: '#398d70', horizon: '#ffdc85',
    emblem: 'M16 29V16M7 29q9-2 9-7 0 5 9 7M10 15l6 5 6-5M9 22a6 6 0 0 1-2-11q0-5 5-5a5 5 0 0 1 9 1q5 0 5 6a5 5 0 0 1-3 9M12 11l4 5 4-5',
  },
  fighter: {
    night: '#352334', sky: '#ad5360', horizon: '#f6ac6a',
    emblem: 'M4 3l5 1 16 18-3 3L4 9ZM18 26l8-8m-2 6 5 5m-2 1 3-3M5 18l9 9m-4-3 5-6m-7 5-5 6m-1-2 3 3M17 11l6-7 5-1-1 6-7 6',
  },
  rogue: {
    night: '#151f38', sky: '#40598c', horizon: '#88cad6',
    emblem: 'M4 6q12 4 24 0v12q-1 4-6 4l-6-3-6 3q-5 0-6-4ZM8 12q5 0 5 4-5 0-5-4Zm16 0q-5 0-5 4 5 0 5-4ZM10 26l6 3 6-3',
  },
  monk: {
    night: '#482139', sky: '#d96965', horizon: '#ffdd90',
    emblem: 'M16 25Q6 16 16 4q10 12 0 21Zm-5-10L4 11q-1 13 12 14 13-1 12-14l-7 4M5 22l-3 1q7 8 14 2 7 6 14-2l-3-1',
  },
  paladin: {
    night: '#21344e', sky: '#5486a1', horizon: '#ffe797',
    emblem: 'M16 3q5 4 12 4v9q-1 8-12 14Q5 24 4 16V7q7 0 12-4ZM16 7l3 5-3 9-3-9ZM10 20h12m-6 0v5',
  },
  ranger: {
    night: '#123340', sky: '#318790', horizon: '#fbd9a3',
    emblem: 'M6 4q22 0 22 22L6 4ZM4 28 27 5m-6 0h6v6M4 23v5h5m-2-8v5h5',
  },
  sorcerer: {
    night: '#39184a', sky: '#ae4299', horizon: '#ff937b',
    emblem: 'M15 29C2 25 4 14 10 10q-1 5 3 5 5-6 1-13 10 4 8 14l5-4q5 14-10 17 6-5 0-11-7 8-2 11Z',
  },
  warlock: {
    night: '#221633', sky: '#694398', horizon: '#f0658d',
    emblem: 'M2 16Q16-2 30 16 16 34 2 16Zm14-6a6 6 0 1 1 0 12 6 6 0 1 1 0-12Zm0 4v4M16 2v4M6 5l3 4m17-4-3 4m-7 17v4M6 27l3-4m17 4-3-4',
  },
}

export function classTheme(classes) {
  const first = classes?.[0]?.classId
  const key = typeof first === 'string' ? baseId(first) : ''
  const id = Object.hasOwn(themes, key) ? key : 'adventurer'
  return { id, ...themes[id] }
}
