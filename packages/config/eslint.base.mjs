import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export function createBaseEslintConfig(ignores = []) {
  return tseslint.config(
    { ignores: ['dist/**', 'node_modules/**', 'coverage/**', ...ignores] },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
      rules: {
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
        ],
        '@typescript-eslint/no-explicit-any': 'warn',
        'no-console': ['warn', { allow: ['warn', 'error'] }],
      },
    },
  );
}
