module.exports = {
  root: true,
  env: {
    browser: true,
    es2022: true,
    node: true,
    jest: true,
  },
  extends: [],
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
    ecmaFeatures: {
      jsx: true,
    },
  },
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            group: ['**/_archive_backend/**', '_archive_backend/**'],
            message: '_archive_backend is legacy and inactive; do not import from it.',
          },
        ],
      },
    ],
  },
  overrides: [
    {
      files: ['**/*.ts', '**/*.tsx'],
      parser: '@typescript-eslint/parser',
      plugins: ['@typescript-eslint'],
      rules: {},
    },
    {
      // Enforce single LLM provider entry point: only ai-runner.ts (and tests) may import `openai`.
      files: ['packages/web/src/**/*.{ts,tsx}'],
      excludedFiles: [
        'packages/web/src/lib/server/ai-runner.ts',
        '**/__tests__/**',
        '**/*.test.{ts,tsx}',
      ],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'openai',
                message:
                  'Do not construct OpenAI clients outside packages/web/src/lib/server/ai-runner.ts; define an AiTaskDefinition in @saga/shared/ai/tasks/* and call runAiTask().',
              },
            ],
            patterns: [
              {
                group: ['**/_archive_backend/**', '_archive_backend/**'],
                message: '_archive_backend is legacy and inactive; do not import from it.',
              },
            ],
          },
        ],
      },
    },
    {
      // Enforce pure domain logic in agents and public-archive modules (no network, DB, or framework I/O).
      files: [
        'packages/web/src/lib/agents/**/*.ts',
        'packages/web/src/lib/public-archive/**/*.ts',
      ],
      excludedFiles: ['**/__tests__/**', '**/*.test.ts'],
      rules: {
        'no-restricted-globals': [
          'error',
          { name: 'fetch', message: 'Keep agent/public-archive modules pure; move I/O to lib/server/* or routes.' },
          { name: 'XMLHttpRequest', message: 'Keep agent/public-archive modules pure; move I/O to lib/server/* or routes.' },
          { name: 'WebSocket', message: 'Keep agent/public-archive modules pure; move I/O to lib/server/* or routes.' },
          { name: 'localStorage', message: 'Keep agent/public-archive modules pure; no browser storage I/O.' },
          { name: 'sessionStorage', message: 'Keep agent/public-archive modules pure; no browser storage I/O.' },
          { name: 'indexedDB', message: 'Keep agent/public-archive modules pure; no browser storage I/O.' },
        ],
        'no-restricted-imports': [
          'error',
          {
            paths: [
              { name: '@supabase/supabase-js', message: 'Keep agent/public-archive modules pure (no Supabase I/O).' },
              { name: '@supabase/ssr', message: 'Keep agent/public-archive modules pure (no Supabase I/O).' },
              { name: '@supabase/auth-helpers-nextjs', message: 'Keep agent/public-archive modules pure (no Supabase I/O).' },
              { name: 'openai', message: 'Keep agent/public-archive modules pure (no LLM network I/O).' },
              { name: 'axios', message: 'Keep agent/public-archive modules pure (no HTTP I/O).' },
              { name: 'next/server', message: 'Keep agent/public-archive modules pure (no Next.js server I/O).' },
              { name: 'next/headers', message: 'Keep agent/public-archive modules pure (no Next.js server I/O).' },
              { name: 'fs', message: 'Keep agent/public-archive modules pure (no filesystem I/O).' },
              { name: 'node:fs', message: 'Keep agent/public-archive modules pure (no filesystem I/O).' },
              { name: 'http', message: 'Keep agent/public-archive modules pure (no network I/O).' },
              { name: 'https', message: 'Keep agent/public-archive modules pure (no network I/O).' },
              { name: '@/lib/supabase', message: 'Keep agent/public-archive modules pure (no Supabase I/O).' },
              { name: '@/lib/api', message: 'Keep agent/public-archive modules pure (no API I/O).' },
              { name: '@/lib/api-http', message: 'Keep agent/public-archive modules pure (no API I/O).' },
              { name: '@/lib/api-supabase', message: 'Keep agent/public-archive modules pure (no API I/O).' },
            ],
            patterns: [
              {
                group: ['@/lib/server/*', '../server/*', '**/_archive_backend/**'],
                message: 'Keep agent/public-archive modules pure; do not import server I/O or legacy backend code.',
              },
            ],
          },
        ],
      },
    },
    {
      // Prevent inline LLM system prompts inside API routes; prompts must live in @saga/shared/ai/tasks/*.
      files: ['packages/web/src/app/api/**/route.ts'],
      rules: {
        'no-restricted-syntax': [
          'error',
          {
            selector: "Property[key.name='role'][value.value='system']",
            message:
              'Do not inline LLM system prompts in API routes; define a versioned AiTaskDefinition in @saga/shared/ai/tasks/* and invoke runAiTask().',
          },
        ],
      },
    },
    {
      // Keep public-archive contribution strictly separate from stories.is_public visibility.
      files: [
        'packages/web/src/lib/public-archive/**/*.{ts,tsx}',
        'packages/web/src/lib/server/public-archive*.ts',
        'packages/web/src/app/api/**/public-archive/**/*.{ts,tsx}',
        'packages/web/src/components/public-archive/**/*.{ts,tsx}',
      ],
      excludedFiles: ['**/__tests__/**', '**/*.test.{ts,tsx}'],
      rules: {
        'no-restricted-syntax': [
          'error',
          {
            selector: "Identifier[name='is_public']",
            message:
              'Do not overload stories.is_public for public-archive contribution; use dedicated public-archive tables and status models.',
          },
          {
            selector: "Literal[value='is_public']",
            message:
              'Do not overload stories.is_public for public-archive contribution; use dedicated public-archive tables and status models.',
          },
        ],
      },
    },
  ],
};
