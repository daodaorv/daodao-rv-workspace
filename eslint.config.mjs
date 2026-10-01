import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import vueParser from 'vue-eslint-parser'
import vue from 'eslint-plugin-vue'
import globals from 'globals'

const sources = [
  'backend/src/**/*.{ts,js}',
  'admin-console/src/**/*.{ts,vue}',
  'miniprogram/**/*.{ts,js,vue}',
  'mobile-admin/**/*.{js,mjs,vue}',
  'scripts/**/*.{js,mjs,mts}'
]

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/unpackage/**',
      '**/coverage/**',
      '**/._*',
      '**/static/**',
      '**/uni_modules/**',
      '**/generated/**',
      '**/vendor/**'
    ]
  },
  {
    files: sources,
    languageOptions: {
      parser: tseslint.parser,
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
        uni: 'readonly',
        wx: 'readonly',
        plus: 'readonly',
        getApp: 'readonly',
        getCurrentPages: 'readonly',
        UniApp: 'readonly'
      }
    },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      ...js.configs.recommended.rules,
      'no-undef': 'off', // TS is checked separately; JS platform globals are audited incrementally.
      'no-unused-vars': 'off',
      'no-redeclare': 'off',
      'no-irregular-whitespace': ['error', { skipStrings: true, skipTemplates: true }],
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }
      ],
      'no-debugger': 'error',
      'no-eval': 'error',
      'no-new-wrappers': 'error',
      eqeqeq: ['warn', 'always', { null: 'ignore' }]
    }
  },
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node, weex: 'readonly' } },
    rules: { 'no-undef': 'error', 'no-redeclare': 'error' }
  },
  {
    // uni-app removes inactive return branches before compilation; lint sees both branches.
    files: [
      'miniprogram/api/auth.ts',
      'miniprogram/pages/auth/composables/usePlatformLogin.ts',
      'miniprogram/utils/system.ts'
    ],
    rules: { 'no-unreachable': 'off' }
  },
  {
    files: ['**/*.vue'],
    languageOptions: {
      parser: vueParser,
      parserOptions: { parser: tseslint.parser, extraFileExtensions: ['.vue'] }
    },
    plugins: { vue },
    rules: {
      'vue/no-dupe-keys': 'error',
      'vue/no-use-v-if-with-v-for': 'error',
      'vue/no-parsing-error': 'error'
    }
  }
]
