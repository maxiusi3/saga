const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const assert = require('node:assert/strict')
const { ESLint } = require('eslint')

const rootDir = path.resolve(__dirname, '../..')

function read(relativePath) {
  return fs.readFileSync(path.join(rootDir, relativePath), 'utf8')
}

function walkFiles(dir, predicate = () => true) {
  const results = []
  if (!fs.existsSync(dir)) return results
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'dist') continue
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, predicate))
    } else if (predicate(fullPath)) {
      results.push(fullPath)
    }
  }
  return results.sort()
}

function rel(fullPath) {
  return path.relative(rootDir, fullPath).split(path.sep).join('/')
}

test('repo root has no stray src/ directory and workspaces never import _archive_backend', () => {
  assert.equal(
    fs.existsSync(path.join(rootDir, 'src')),
    false,
    'Repo root must not contain a stray src/ directory; the web app lives in packages/web/src.',
  )

  const sourceFiles = [
    ...walkFiles(path.join(rootDir, 'packages/shared/src'), (f) => /\.(ts|tsx|js|cjs|mjs)$/.test(f)),
    ...walkFiles(path.join(rootDir, 'packages/web/src'), (f) => /\.(ts|tsx|js|cjs|mjs)$/.test(f)),
  ]
  for (const file of sourceFiles) {
    const content = fs.readFileSync(file, 'utf8')
    assert.doesNotMatch(
      content,
      /(?:from|require\()\s*['"][^'"]*_archive_backend/,
      `${rel(file)} must not import from legacy _archive_backend`,
    )
  }
})

test('packages/web/next.config.js enforces strict TypeScript and ESLint checks during builds', () => {
  const nextConfig = read('packages/web/next.config.js')
  assert.match(nextConfig, /eslint:\s*\{[\s\S]*?ignoreDuringBuilds:\s*false/)
  assert.match(nextConfig, /typescript:\s*\{[\s\S]*?ignoreBuildErrors:\s*false/)
})

test('App Router top-level entries under packages/web/src/app/ isolate pages inside [locale]/', () => {
  const entries = fs
    .readdirSync(path.join(rootDir, 'packages/web/src/app'))
    .filter((name) => !name.startsWith('.'))
    .sort()

  assert.deepEqual(
    entries,
    ['[locale]', 'api', 'globals.css', 'layout.tsx', 'robots.ts', 'route.ts', 'sitemap.ts'],
    'All user-facing App Router pages must live under packages/web/src/app/[locale]/',
  )
})

test('every AI task module in packages/shared/src/ai/tasks/ is exported and registered', () => {
  const taskFiles = walkFiles(
    path.join(rootDir, 'packages/shared/src/ai/tasks'),
    (f) => f.endsWith('.ts') && !f.endsWith('.test.ts'),
  )
  assert.ok(taskFiles.length > 0, 'Expected at least one AI task module')

  const aiIndex = read('packages/shared/src/ai/index.ts')
  for (const file of taskFiles) {
    const base = path.basename(file, '.ts')
    assert.match(
      aiIndex,
      new RegExp(`from '\\./tasks/${base}'`),
      `AI task module packages/shared/src/ai/tasks/${base}.ts must be exported and registered in packages/shared/src/ai/index.ts`,
    )
  }
})

test('LLM provider client is restricted to ai-runner.ts and text AI routes use runAiTask', () => {
  const webSourceFiles = walkFiles(
    path.join(rootDir, 'packages/web/src'),
    (f) => /\.(ts|tsx)$/.test(f) && !f.includes('__tests__') && !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'),
  )

  for (const file of webSourceFiles) {
    const relative = rel(file)
    if (relative === 'packages/web/src/lib/server/ai-runner.ts') continue
    const content = fs.readFileSync(file, 'utf8')
    assert.doesNotMatch(
      content,
      /from\s+['"]openai['"]/,
      `${relative} must not import openai directly; route LLM calls through runAiTask()`,
    )
  }

  const aiRoutes = walkFiles(
    path.join(rootDir, 'packages/web/src/app/api/ai'),
    (f) => path.basename(f) === 'route.ts',
  )
  const nonTextAiRoutes = new Set([
    'packages/web/src/app/api/ai/health/route.ts',
    'packages/web/src/app/api/ai/transcribe/route.ts',
  ])

  for (const routeFile of aiRoutes) {
    const relative = rel(routeFile)
    if (nonTextAiRoutes.has(relative)) continue
    const content = fs.readFileSync(routeFile, 'utf8')
    assert.match(content, /\brequireAiRequest\b/, `${relative} must call requireAiRequest`)
    assert.match(content, /\bparseAiJsonObject\b/, `${relative} must parse JSON bodies via parseAiJsonObject (400 on malformed/non-object JSON)`)
    assert.doesNotMatch(content, /\brequest\.json\(/, `${relative} must use parseAiJsonObject instead of raw request.json()`)
    assert.match(content, /\bresolveRouteAiAudit\b/, `${relative} must call resolveRouteAiAudit`)
    assert.match(content, /\brunAiTask\b/, `${relative} must invoke runAiTask`)
    assert.doesNotMatch(
      content,
      /\brole\s*:\s*['"]system['"]/,
      `${relative} must not inline LLM system prompts`,
    )
  }
})

test('agent and public-archive domain modules stay pure and never overload stories.is_public', () => {
  const pureFiles = [
    ...walkFiles(path.join(rootDir, 'packages/web/src/lib/agents'), (f) => f.endsWith('.ts') && !f.includes('__tests__')),
    ...walkFiles(path.join(rootDir, 'packages/web/src/lib/public-archive'), (f) => f.endsWith('.ts') && !f.includes('__tests__')),
  ]
  assert.ok(pureFiles.length > 0, 'Expected agent/public-archive modules')

  const forbiddenImportPattern =
    /from\s+['"](?:@supabase\/|openai|axios|next\/server|next\/headers|node:fs|fs|http|https|@\/lib\/server\/|@\/lib\/supabase|@\/lib\/api)/

  for (const file of pureFiles) {
    const content = fs.readFileSync(file, 'utf8')
    assert.doesNotMatch(content, forbiddenImportPattern, `${rel(file)} must remain pure (no I/O imports)`)
  }

  const publicArchiveFiles = walkFiles(
    path.join(rootDir, 'packages/web/src'),
    (f) =>
      /\.(ts|tsx)$/.test(f) &&
      !f.includes('__tests__') &&
      !f.endsWith('.test.ts') &&
      !f.endsWith('.test.tsx') &&
      rel(f).includes('public-archive'),
  )
  assert.ok(publicArchiveFiles.length > 0, 'Expected public-archive modules')

  for (const file of publicArchiveFiles) {
    const content = fs.readFileSync(file, 'utf8')
    assert.doesNotMatch(
      content,
      /\bis_public\b/,
      `${rel(file)} must not overload stories.is_public for public-archive contribution`,
    )
  }
})

test('every API route enforces an approved auth/verification guard or is explicitly allowlisted', () => {
  // Intentionally public or fail-closed disabled endpoints must be explicitly listed here.
  const PUBLIC_OR_DISABLED_API_ROUTES = new Set([
    'packages/web/src/app/api/health/route.ts',
    'packages/web/src/app/api/ai/health/route.ts',
    'packages/web/src/app/api/first-story/preview/route.ts', // public IP-rate-limited 60s preview (2MB cap, no DB writes)
    'packages/web/src/app/api/admin/cleanup-invitations/route.ts', // disabled 503 via invitationSenderUnavailable()
    'packages/web/src/app/api/invitations/check-pending/route.ts', // disabled 503 static response
  ])

  const AUTH_GUARD_PATTERNS = [
    /\bgetAuthenticatedUser\b/,
    /\bgetAuthenticatedClient\b/,
    /\brequireAiRequest\b/,
    /\brequireCronSecret\b/,
    /\breceivePaymentEvent\b/, // verifies stripe-signature header
    /\bauth\.getUser\b/,
    /\bhandleInvitation\w*\b/,
    /\bGET as accessAsset\b/, // delegates directly to authorized access route
  ]

  const routeFiles = walkFiles(
    path.join(rootDir, 'packages/web/src/app/api'),
    (f) => path.basename(f) === 'route.ts',
  )
  assert.ok(routeFiles.length >= 70, `Expected API routes, found ${routeFiles.length}`)

  for (const file of routeFiles) {
    const relative = rel(file)
    if (PUBLIC_OR_DISABLED_API_ROUTES.has(relative)) continue
    const content = fs.readFileSync(file, 'utf8')
    const hasGuard = AUTH_GUARD_PATTERNS.some((pattern) => pattern.test(content))
    assert.ok(
      hasGuard,
      `${relative} is missing an approved auth guard (getAuthenticatedUser / getAuthenticatedClient / requireAiRequest / requireCronSecret / etc.). Add an auth guard or explicitly document it in PUBLIC_OR_DISABLED_API_ROUTES.`,
    )
  }
})

test('ESLint architectural rules actively catch synthetic violations', async () => {
  const eslint = new ESLint({ cwd: rootDir })

  const cases = [
    {
      name: 'direct openai import in API route',
      filePath: path.join(rootDir, 'packages/web/src/app/api/ai/fake/route.ts'),
      code: "import OpenAI from 'openai'\nexport const x = OpenAI\n",
      expectedRule: 'no-restricted-imports',
    },
    {
      name: 'inline system prompt in API route',
      filePath: path.join(rootDir, 'packages/web/src/app/api/ai/fake/route.ts'),
      code: "export const msg = { role: 'system', content: 'hi' }\n",
      expectedRule: 'no-restricted-syntax',
    },
    {
      name: 'Supabase I/O import in pure agent module',
      filePath: path.join(rootDir, 'packages/web/src/lib/agents/fake-agent.ts'),
      code: "import { createClient } from '@supabase/supabase-js'\nexport const c = createClient\n",
      expectedRule: 'no-restricted-imports',
    },
    {
      name: 'fetch global in pure agent module',
      filePath: path.join(rootDir, 'packages/web/src/lib/agents/fake-agent.ts'),
      code: "export const run = () => fetch('/api/x')\n",
      expectedRule: 'no-restricted-globals',
    },
    {
      name: 'is_public usage inside public-archive module',
      filePath: path.join(rootDir, 'packages/web/src/lib/public-archive/fake.ts'),
      code: 'export const check = (s: { is_public: boolean }) => s.is_public\n',
      expectedRule: 'no-restricted-syntax',
    },
    {
      name: 'import from legacy _archive_backend',
      filePath: path.join(rootDir, 'packages/web/src/lib/fake.ts'),
      code: "import x from '../../../_archive_backend/foo'\nexport const y = x\n",
      expectedRule: 'no-restricted-imports',
    },
  ]

  for (const tc of cases) {
    const [result] = await eslint.lintText(tc.code, { filePath: tc.filePath })
    const ruleIds = result.messages.map((m) => m.ruleId)
    assert.ok(
      ruleIds.includes(tc.expectedRule),
      `Expected ESLint to flag ${tc.name} with ${tc.expectedRule}, got: ${JSON.stringify(ruleIds)}`,
    )
  }
})

test('source files never hardcode foreign saga-web.vercel.app domain', () => {
  const sourceFiles = [
    ...walkFiles(
      path.join(rootDir, 'packages/shared/src'),
      (f) => /\.(ts|tsx|js|cjs|mjs)$/.test(f) && !f.includes('__tests__'),
    ),
    ...walkFiles(
      path.join(rootDir, 'packages/web/src'),
      (f) => /\.(ts|tsx|js|cjs|mjs)$/.test(f) && !f.includes('__tests__'),
    ),
  ]
  for (const file of sourceFiles) {
    const content = fs.readFileSync(file, 'utf8')
    assert.doesNotMatch(
      content,
      /saga-web\.vercel\.app/i,
      `${rel(file)} must not hardcode the foreign saga-web.vercel.app domain`,
    )
  }
})

test('locale files do not contain fabricated statistics, testimonials, or unfulfilled trial claims', () => {
  const localeFiles = walkFiles(
    path.join(rootDir, 'packages/web/public/locales'),
    (f) => f.endsWith('.json'),
  )
  assert.ok(localeFiles.length > 0, 'Expected locale JSON files')
  const forbiddenClaims = [
    /1,200\+/i,
    /1,200以上/,
    /Sarah Johnson/i,
    /Michael Chen/i,
    /Emily Rodriguez/i,
    /Emma Rodriguez/i,
    /No credit card required/i,
  ]
  for (const file of localeFiles) {
    const content = fs.readFileSync(file, 'utf8')
    for (const pattern of forbiddenClaims) {
      assert.doesNotMatch(
        content,
        pattern,
        `${rel(file)} contains fabricated or unfulfilled claim matching ${pattern}`,
      )
    }
  }
})

test('web app and components contain no raw dangerouslySetInnerHTML or innerHTML assignments outside chart.tsx', () => {
  const ALLOWLISTED_HTML_FILES = new Set([
    'packages/web/src/components/ui/chart.tsx',
  ])
  const uiFiles = [
    ...walkFiles(
      path.join(rootDir, 'packages/web/src/app'),
      (f) => /\.(ts|tsx)$/.test(f) && !f.includes('__tests__') && !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'),
    ),
    ...walkFiles(
      path.join(rootDir, 'packages/web/src/components'),
      (f) => /\.(ts|tsx)$/.test(f) && !f.includes('__tests__') && !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'),
    ),
  ]

  for (const file of uiFiles) {
    const relative = rel(file)
    if (ALLOWLISTED_HTML_FILES.has(relative)) continue
    const content = fs.readFileSync(file, 'utf8')
    assert.doesNotMatch(
      content,
      /\bdangerouslySetInnerHTML\b/,
      `${relative} must not use dangerouslySetInnerHTML; render safe React nodes instead`,
    )
    assert.doesNotMatch(
      content,
      /\.innerHTML\s*=/,
      `${relative} must not assign innerHTML directly`,
    )
  }
})

test('web UI contains no hardcoded fake validity dates or placeholder export stubs', () => {
  const uiFiles = [
    ...walkFiles(
      path.join(rootDir, 'packages/web/src/app'),
      (f) => /\.(ts|tsx)$/.test(f) && !f.includes('__tests__') && !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'),
    ),
    ...walkFiles(
      path.join(rootDir, 'packages/web/src/components'),
      (f) => /\.(ts|tsx)$/.test(f) && !f.includes('__tests__') && !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'),
    ),
  ]
  const forbiddenPlaceholders = [
    'Jan 15, 2024',
    'Jan 15, 2025',
    '287 ',
    'Audio/photo export coming soon',
  ]
  for (const file of uiFiles) {
    const relative = rel(file)
    const content = fs.readFileSync(file, 'utf8')
    for (const marker of forbiddenPlaceholders) {
      assert.equal(
        content.includes(marker),
        false,
        `${relative} contains forbidden fake placeholder text: ${JSON.stringify(marker)}`,
      )
    }
  }
})

test('Tailwind config defines the sage design token palette used by project and story views', () => {
  const tailwindConfig = read('packages/web/tailwind.config.js')
  assert.match(tailwindConfig, /\bsage\s*:\s*\{[\s\S]*?50:\s*'#[0-9A-Fa-f]{6}'[\s\S]*?600:\s*'#[0-9A-Fa-f]{6}'/)
})

test('layout and navigation reuse canonical 8-locale localizePath helper without hardcoded locale subsets', () => {
  const helper = read('packages/web/src/lib/i18n/locale-path.ts')
  assert.match(helper, /from\s+'@\/i18n\/config'/)
  assert.match(helper, /export function localizePath\b/)

  for (const file of [
    'packages/web/src/app/[locale]/dashboard/layout.tsx',
    'packages/web/src/components/layout/navigation.tsx',
  ]) {
    const content = read(file)
    assert.match(content, /\blocalizePath\b/, `${file} must reuse localizePath`)
    assert.doesNotMatch(
      content,
      /seg === 'en' \|\| seg === 'zh-CN' \|\| seg === 'zh-TW'/,
      `${file} must not hardcode a truncated 3-locale subset`,
    )
  }

  const uiFiles = [
    ...walkFiles(
      path.join(rootDir, 'packages/web/src/app'),
      (f) => /\.(ts|tsx)$/.test(f) && !f.includes('__tests__') && !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'),
    ),
    ...walkFiles(
      path.join(rootDir, 'packages/web/src/components'),
      (f) => /\.(ts|tsx)$/.test(f) && !f.includes('__tests__') && !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'),
    ),
  ]
  for (const file of uiFiles) {
    const relative = rel(file)
    const content = fs.readFileSync(file, 'utf8')
    assert.doesNotMatch(
      content,
      /const withLocale = \(path: string\) => \{/,
      `${relative} must delegate withLocale to localizePath instead of defining a custom multi-line helper`,
    )
  }
})
