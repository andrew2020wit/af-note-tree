import eslint from '@eslint/js';
import angular from 'angular-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';
import typescript from 'typescript-eslint';

export default defineConfig(
  globalIgnores([
    'dist/',
    'release/',
    'coverage/',
    'test-results/',
    'video/output/',
    '.angular/',
    '.claude/worktrees/',
  ]),
  {
    files: ['**/*.js', '**/*.ts'],
    extends: [eslint.configs.recommended],
    rules: {
      curly: ['error', 'all'],
      eqeqeq: 'error',
    },
  },
  {
    files: ['**/*.ts'],
    extends: [typescript.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['src/renderer/**/*.ts'],
    extends: [angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    rules: {
      'no-restricted-properties': [
        'error',
        {
          object: 'window',
          property: 'close',
          message:
            'Electron then skips the `close` event, and unwritten text is lost. Use `closeWindow` of the bridge.',
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'close', message: 'Use `closeWindow` of the bridge, see `window.close`.' },
      ],
    },
  },
  {
    files: ['src/renderer/**/*.ts'],
    ignores: ['**/*.spec.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            ':matches(MemberExpression, Property) > Identifier[name=/^(innerHTML|outerHTML|insertAdjacentHTML|setHTMLUnsafe|createContextualFragment|parseFromString|bypassSecurityTrust.*)$/]',
          message: 'Text of notes must never be read as HTML. Use text nodes, see `writeText`.',
        },
      ],
    },
  },
  {
    files: ['src/renderer/**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'BoundAttribute[name=/^(innerHTML|outerHTML|srcdoc)$/]',
          message: 'Text of notes must never be read as HTML. Use `appNodeText`.',
        },
      ],
    },
  },
  {
    files: ['src/core/**/*.ts'],
    ignores: ['**/*.spec.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              // Only relative imports that stay inside the core.
              regex: '^(?!\\.{1,2}/)|/(main|preload|renderer|shared)/',
              message: 'The core must not depend on packages or on other parts of the application.',
            },
          ],
        },
      ],
    },
  },
);
