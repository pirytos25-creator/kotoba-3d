import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import hooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import ts from 'typescript-eslint';

export default ts.config(
  { ignores: ['dist', '.cache', 'tools/extract/.venv', 'playwright-report', 'test-results'] },
  js.configs.recommended,
  ts.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: {
        projectService: { allowDefaultProject: ['eslint.config.js'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  { files: ['src/**/*.tsx'], ...hooks.configs.flat.recommended },
  // Obiekty three.js z założenia zmienia się w miejscu, także te z useThree.
  { files: ['src/app/**/*.tsx'], rules: { 'react-hooks/immutability': 'off' } },
  {
    // Język i nauka nie mogą zależeć od sceny 3D ani od Reacta.
    files: [
      'src/language/**',
      'src/data/**',
      'src/learning/**',
      'src/storage/**',
      'src/lexicon/**',
      'src/sim/**',
      'src/semantics/**',
      'src/content/**',
    ],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['react', 'react-dom', 'three', '@react-three/*', '**/app/*'] }],
    },
  },
  { files: ['**/*.js'], ...ts.configs.disableTypeChecked },
  prettier,
);
