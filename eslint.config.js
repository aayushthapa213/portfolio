import js from '@eslint/js';
import tseslint from 'typescript-eslint';

/** No 3D code in Phase 1. In Phase 2 only src/experience/** may import these. */
const THREE = ['three', 'three/*', '@react-three/*'];
const dir = (name) => [`**/${name}`, `**/${name}/**`];
const restrict = (patterns, message) => ({
  'no-restricted-imports': ['error', { patterns: [{ group: patterns, message }] }],
});
const UI = ['app', 'components', 'features', 'hooks'];

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'coverage'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    rules: { '@typescript-eslint/consistent-type-imports': 'error' },
  },
  {
    files: ['scripts/**/*.mjs', 'eslint.config.js'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly' } },
  },
  // data -> nothing else in the app (see ARCHITECTURE.md)
  {
    files: ['src/data/**'],
    rules: restrict(
      [...THREE, 'react', 'react-dom', 'zustand', ...[...UI, 'stores', 'utils'].flatMap(dir)],
      'data imports nothing outside data',
    ),
  },
  // stores -> zustand and data
  {
    files: ['src/stores/**'],
    rules: restrict([...THREE, 'react', 'react-dom', ...[...UI, 'utils'].flatMap(dir)], 'stores import zustand and data only'),
  },
  // utils -> data
  {
    files: ['src/utils/**'],
    rules: restrict([...THREE, 'react', 'react-dom', ...[...UI, 'stores'].flatMap(dir)], 'utils are framework free'),
  },
  // UI -> never app, never the 3D layer, never the zod schema (build/test only)
  {
    files: ['src/components/**', 'src/features/**', 'src/hooks/**'],
    rules: restrict([...THREE, ...dir('app'), ...dir('experience'), '**/schema', '**/schema.ts', 'zod'], 'UI never imports app, 3D or zod'),
  },
  {
    files: ['src/app/**'],
    rules: restrict([...THREE, '**/schema', '**/schema.ts', 'zod'], 'no 3D in Phase 1; zod stays out of the bundle'),
  },
);
