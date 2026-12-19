/**
 * @jest-environment node
 */

describe('validateConfig', () => {
  const originalEnv = process.env

  beforeEach(() => {
    jest.resetModules()
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SUPABASE_URL: 'https://project.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
      TEXT_API_KEY: 'text-key',
      TEXT_API_BASE_URL: 'https://integrate.api.nvidia.com/v1/chat/completions',
      TEXT_MODEL: 'glm-5.1',
    }
    delete process.env.OPENROUTER_API_KEY
  })

  afterEach(() => {
    process.env = originalEnv
  })

  it('accepts TEXT_API_KEY as the required text model credential', async () => {
    const { validateConfig } = await import('../config')

    const result = validateConfig()

    expect(result.errors).not.toContain('Missing required server environment variable: OPENROUTER_API_KEY')
    expect(result.isValid).toBe(true)
  })

  it('warns when a preview deployment shares the production Supabase project', async () => {
    process.env.VERCEL_ENV = 'preview'
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://prodref.supabase.co'
    process.env.SUPABASE_PRODUCTION_PROJECT_REF = 'prodref'

    const { validateConfig } = await import('../config')
    const result = validateConfig()

    expect(result.warnings).toContain(
      'Preview deployment shares the production Supabase project; configure an isolated Preview Supabase project',
    )
  })

  it('warns when preview deployment Supabase isolation is unverified', async () => {
    process.env.VERCEL_ENV = 'preview'
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://previewref.supabase.co'
    delete process.env.SUPABASE_PRODUCTION_PROJECT_REF
    delete process.env.PRODUCTION_SUPABASE_URL

    const { validateConfig } = await import('../config')
    const result = validateConfig()

    expect(result.warnings).toContain(
      'Preview deployment Supabase isolation is unverified (set SUPABASE_PRODUCTION_PROJECT_REF or PRODUCTION_SUPABASE_URL)',
    )
  })
})

describe('extractSupabaseProjectRef', () => {
  it('extracts lowercased project refs from Supabase URLs and rejects invalid values', async () => {
    const { extractSupabaseProjectRef } = await import('../config')

    expect(extractSupabaseProjectRef('https://MyProj-1.supabase.co')).toBe('myproj-1')
    expect(extractSupabaseProjectRef(' https://abc123.supabase.co/rest/v1 ')).toBe('abc123')
    expect(extractSupabaseProjectRef('https://example.com')).toBeNull()
    expect(extractSupabaseProjectRef('ftp://abc123.supabase.co')).toBeNull()
    expect(extractSupabaseProjectRef('not-a-url')).toBeNull()
    expect(extractSupabaseProjectRef('')).toBeNull()
    expect(extractSupabaseProjectRef(undefined)).toBeNull()
  })
})

describe('assessPreviewDatabaseIsolation', () => {
  it('returns not_applicable outside preview deployments', async () => {
    const { assessPreviewDatabaseIsolation } = await import('../config')

    expect(
      assessPreviewDatabaseIsolation({
        VERCEL_ENV: 'production',
        NEXT_PUBLIC_SUPABASE_URL: 'https://prodref.supabase.co',
      } as NodeJS.ProcessEnv),
    ).toEqual({ status: 'not_applicable', previewRef: null, productionRef: null })
  })

  it('returns unverified when preview or production ref cannot be determined', async () => {
    const { assessPreviewDatabaseIsolation } = await import('../config')

    expect(
      assessPreviewDatabaseIsolation({
        VERCEL_ENV: 'preview',
        NEXT_PUBLIC_SUPABASE_URL: 'https://previewref.supabase.co',
      } as NodeJS.ProcessEnv),
    ).toEqual({ status: 'unverified', previewRef: 'previewref', productionRef: null })

    expect(
      assessPreviewDatabaseIsolation({
        VERCEL_ENV: 'preview',
        NEXT_PUBLIC_SUPABASE_URL: 'http://localhost:54321',
        SUPABASE_PRODUCTION_PROJECT_REF: 'prodref',
      } as NodeJS.ProcessEnv),
    ).toEqual({ status: 'unverified', previewRef: null, productionRef: 'prodref' })
  })

  it('detects shared_with_production via project ref or production URL', async () => {
    const { assessPreviewDatabaseIsolation } = await import('../config')

    expect(
      assessPreviewDatabaseIsolation({
        VERCEL_ENV: 'preview',
        NEXT_PUBLIC_SUPABASE_URL: 'https://prodref.supabase.co',
        SUPABASE_PRODUCTION_PROJECT_REF: 'PRODREF',
      } as NodeJS.ProcessEnv),
    ).toEqual({ status: 'shared_with_production', previewRef: 'prodref', productionRef: 'prodref' })

    expect(
      assessPreviewDatabaseIsolation({
        VERCEL_ENV: 'preview',
        NEXT_PUBLIC_SUPABASE_URL: 'https://prodref.supabase.co',
        PRODUCTION_SUPABASE_URL: 'https://prodref.supabase.co',
      } as NodeJS.ProcessEnv),
    ).toEqual({ status: 'shared_with_production', previewRef: 'prodref', productionRef: 'prodref' })
  })

  it('returns isolated when preview and production refs differ', async () => {
    const { assessPreviewDatabaseIsolation } = await import('../config')

    expect(
      assessPreviewDatabaseIsolation({
        VERCEL_ENV: 'preview',
        NEXT_PUBLIC_SUPABASE_URL: 'https://previewref.supabase.co',
        SUPABASE_PRODUCTION_PROJECT_REF: 'prodref',
      } as NodeJS.ProcessEnv),
    ).toEqual({ status: 'isolated', previewRef: 'previewref', productionRef: 'prodref' })
  })
})
