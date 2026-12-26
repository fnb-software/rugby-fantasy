import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  globalIgnores([
    // Past competitions, left as they were
    '2023/**',
    '2026/**',
    'app/2023/**',
    'app/2026/**',
    // Generated or copied
    '2027/top14/data/**',
    'public/**',
    'extension/.output/**',
    'extension/.wxt/**',
    'extension/web-ext-artifacts/**',
    // Not the project's source
    '.claude/**',
    '.history/**',
    '.vercel/**',
  ]),
]);
