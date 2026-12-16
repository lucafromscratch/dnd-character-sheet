import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { privatePath, root } from './pack-files.mjs'
import viteConfig from '../vite.config.js'

const available = existsSync(privatePath)
if (!available) console.info('Test privati saltati. Pacchetto assente:', privatePath)
else if (!existsSync(join(root, 'tests-private'))) {
  console.info('Cartella tests-private/ assente. Eseguo i test condivisi e le verifiche del pacchetto completo.')
}

export default {
  ...viteConfig,
  test: {
    include: available ? ['tests/*.test.js', 'tests/pack/**/*.test.js', 'tests-private/**/*.test.js'] : [],
    exclude: ['tests/srd.test.js'],
    passWithNoTests: !available,
    setupFiles: ['./tests/setupPack.js'],
  },
}
