import nx from '@nx/eslint-plugin';

// =============================================================================
// PWIP — Root ESLint Flat Configuration
// =============================================================================
// Provides the workspace-wide baseline (Nx base + TypeScript + JavaScript
// rule sets) and enforces Nx's module-boundary rules across every project.
// Individual projects extend this root config via their own
// `eslint.config.mjs` and layer on framework-specific rules as needed.
// =============================================================================

export default [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    ignores: [
      '**/dist',
      '**/vite.config.*.timestamp*',
      '**/vitest.config.*.timestamp*',
      '**/.storybook',
      '**/storybook-static',
    ],
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: true,
          allow: ['^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$'],
          depConstraints: [
            {
              sourceTag: '*',
              onlyDependOnLibsWithTags: ['*'],
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    // Override or add rules here
    rules: {},
  },
];
