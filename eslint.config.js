const tseslint = require('@typescript-eslint/eslint-plugin');
const tsparser = require('@typescript-eslint/parser');
const prettier = require('eslint-plugin-prettier');
const prettierConfig = require('eslint-config-prettier');
const importPlugin = require('eslint-plugin-import');
const vitest = require('eslint-plugin-vitest');

const testTitlePattern = '^should \\S';

module.exports = [
  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        project: './tsconfig.json',
        tsconfigRootDir: __dirname,
        sourceType: 'module',
      },
      globals: {
        node: true,
      },
    },
    plugins: {
      '@typescript-eslint': tseslint,
      prettier: prettier,
      import: importPlugin,
      vitest,
    },
    rules: {
      ...prettierConfig.rules,
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
      '@typescript-eslint/interface-name-prefix': 'off',
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        {
          prefer: 'type-imports',
          fixStyle: 'separate-type-imports',
        },
      ],
      // consistent-type-imports does not flag inline `import { value, type T }` (TS 4.5+); this rule does.
      'import/consistent-type-specifier-style': ['error', 'prefer-top-level'],
      'prettier/prettier': 'error',
      // Check all TypeScript filenames so forbidden names cannot bypass the test-only rules.
      'vitest/consistent-test-filename': [
        'error',
        {
          allTestPattern: '\\.(?:test|spec|e2e-spec)\\.',
          pattern: '^(?!.*\\.(?:spec|e2e-spec)\\.).*\\.test\\.ts$',
        },
      ],
    },
  },
  {
    files: ['**/*.test.ts'],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        project: './tsconfig.json',
        tsconfigRootDir: __dirname,
        sourceType: 'module',
      },
      globals: {
        node: true,
        ...vitest.configs.env.languageOptions.globals,
      },
    },
    plugins: {
      vitest,
    },
    rules: {
      ...vitest.configs.recommended.rules,
      'vitest/consistent-test-it': [
        'error',
        { fn: 'it', withinDescribe: 'it' },
      ],
      'vitest/valid-title': [
        'error',
        { mustMatch: { it: testTitlePattern, test: testTitlePattern } },
      ],
      'vitest/no-identical-title': 'error',
      'vitest/no-focused-tests': 'error',
    },
  },
  {
    ignores: ['.eslintrc.js', '*debug.*', 'dist', 'node_modules'],
  },
];
