import reactPlugin from 'eslint-plugin-react'

const browserGlobals = {
  window: 'readonly', document: 'readonly', navigator: 'readonly', localStorage: 'readonly', sessionStorage: 'readonly',
  HTMLElement: 'readonly', Event: 'readonly', URL: 'readonly', console: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly',
  requestAnimationFrame: 'readonly', cancelAnimationFrame: 'readonly', matchMedia: 'readonly', location: 'readonly', history: 'readonly',
  FormData: 'readonly', fetch: 'readonly', performance: 'readonly', crypto: 'readonly', Node: 'readonly',
}

export default [
  { ignores: ['dist/**', 'node_modules/**'] },
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: browserGlobals,
    },
    plugins: { react: reactPlugin },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['error', { args: 'none', ignoreRestSiblings: true, varsIgnorePattern: '^React$' }],
      'react/jsx-uses-vars': 'error',
      'react/jsx-no-undef': 'error',
    },
    settings: { react: { version: 'detect' } },
  },
]
