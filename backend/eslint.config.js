const nodeGlobals = Object.fromEntries([
  'process', 'Buffer', 'console', 'URL', 'URLSearchParams', 'fetch', 'Headers',
  'Request', 'Response', 'AbortController', 'AbortSignal', 'TextEncoder', 'TextDecoder',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate',
  'crypto', 'structuredClone', 'queueMicrotask', 'global', 'globalThis', 'performance',
].map(name => [name, 'readonly']))

export default [
  { ignores: ['src/generated/**', 'node_modules/**'] },
  {
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: nodeGlobals },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['error', { args: 'none', ignoreRestSiblings: true, varsIgnorePattern: '^_' }],
    },
  },
]
