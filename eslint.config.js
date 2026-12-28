import js from '@eslint/js'
import { defineConfig } from 'eslint/config'
import svelte from 'eslint-plugin-svelte'
import globals from 'globals'
import ts from 'typescript-eslint'

const unused = ['error', { args: 'after-used', argsIgnorePattern: '^_', ignoreRestSiblings: true }]

export default defineConfig(
  { files: ['**/*.{js,mjs,ts,svelte}'], extends: [js.configs.recommended],
    rules: { 'no-unused-vars': unused } },
  { files: ['src/**/*'], languageOptions: { globals: globals.browser } },
  { files: ['src/service-worker.js'], languageOptions: { globals: { __OFFLINE_ASSETS__: 'readonly' } } },
  { files: ['**/*.mjs', '*.js', 'tests/**/*'], languageOptions: { globals: globals.node } },
  { files: ['e2e/**/*', 'tests/**/*'], languageOptions: { globals: globals.browser } },
  { files: ['**/*.ts'], extends: [ts.configs.recommended], rules: { '@typescript-eslint/no-unused-vars': unused } },
  ...svelte.configs.recommended,
  {
    files: ['**/*.svelte'],
    plugins: { '@typescript-eslint': ts.plugin },
    languageOptions: { parserOptions: { parser: ts.parser } },
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': unused,
      // Static lists need no key. Legacy $: blocks can read their own
      // previous value and depend on subscriptions to constant stores.
      'svelte/require-each-key': 'off',
      'svelte/no-immutable-reactive-statements': 'off',
      'svelte/no-reactive-functions': 'off',
      'no-useless-assignment': 'off',
    },
  },
)
