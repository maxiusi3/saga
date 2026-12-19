/**
 * 应用配置管理
 * 根据环境自动选择正确的URL和配置
 */

export const CANONICAL_PRODUCTION_URL = 'https://yoursaga.de5.net'

export function normalizeOriginUrl(raw?: string | null): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return parsed.origin
  } catch {
    return null
  }
}

export type PreviewDatabaseIsolationStatus =
  | 'not_applicable'
  | 'isolated'
  | 'shared_with_production'
  | 'unverified'

export function extractSupabaseProjectRef(rawUrl?: string | null): string | null {
  if (!rawUrl) return null
  const trimmed = rawUrl.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    const match = parsed.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i)
    return match ? match[1].toLowerCase() : null
  } catch {
    return null
  }
}

export function assessPreviewDatabaseIsolation(
  env: NodeJS.ProcessEnv = process.env,
): {
  status: PreviewDatabaseIsolationStatus
  previewRef: string | null
  productionRef: string | null
} {
  if (env.VERCEL_ENV !== 'preview') {
    return { status: 'not_applicable', previewRef: null, productionRef: null }
  }
  const previewRef = extractSupabaseProjectRef(env.NEXT_PUBLIC_SUPABASE_URL)
  const productionRef =
    (env.SUPABASE_PRODUCTION_PROJECT_REF?.trim().toLowerCase() || null) ??
    extractSupabaseProjectRef(env.PRODUCTION_SUPABASE_URL)

  if (!previewRef || !productionRef) {
    return { status: 'unverified', previewRef, productionRef }
  }
  if (previewRef === productionRef) {
    return { status: 'shared_with_production', previewRef, productionRef }
  }
  return { status: 'isolated', previewRef, productionRef }
}

// 获取当前环境的基础URL
export function getBaseUrl(): string {
  // 在服务器端
  if (typeof window === 'undefined') {
    // 生产环境
    if (process.env.NODE_ENV === 'production') {
      return (
        normalizeOriginUrl(process.env.NEXT_PUBLIC_SITE_URL) ||
        normalizeOriginUrl(process.env.NEXT_PUBLIC_WEB_URL) ||
        normalizeOriginUrl(process.env.NEXT_PUBLIC_APP_URL) ||
        CANONICAL_PRODUCTION_URL
      )
    }
    // 开发环境
    return 'http://localhost:3000'
  }
  
  // 在客户端，使用当前域名
  return window.location.origin
}

// 获取认证回调URL
export function getAuthCallbackUrl(): string {
  // Locale-aware callback: include the current locale segment when available
  // Fallback to defaultLocale on server side
  try {
    // Lazy import to avoid circular deps at build
    const { defaultLocale, locales } = require('../i18n/config')
    const base = getBaseUrl()
    let locale = defaultLocale as string

    if (typeof window !== 'undefined') {
      const first = (window.location.pathname.split('/')[1] || '').trim()
      locale = (locales as readonly string[]).includes(first as any) ? first : (defaultLocale as string)
    }

    return `${base}/${locale}/auth/callback`
  } catch (e) {
    // If any error occurs, gracefully fall back to non-locale path
    return `${getBaseUrl()}/auth/callback`
  }
}

// 获取邮箱验证URL
export function getEmailVerifyUrl(): string {
  try {
    const { defaultLocale, locales } = require('../i18n/config')
    const base = getBaseUrl()
    let locale = defaultLocale as string

    if (typeof window !== 'undefined') {
      const first = (window.location.pathname.split('/')[1] || '').trim()
      locale = (locales as readonly string[]).includes(first as any) ? first : (defaultLocale as string)
    }

    return `${base}/${locale}/auth/verify`
  } catch (e) {
    return `${getBaseUrl()}/auth/verify`
  }
}

// Supabase配置
export const supabaseConfig = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL!,
  anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
}

// 应用配置
export const appConfig = {
  name: 'Saga - 家族传记平台',
  description: '记录和分享您的家族故事',
  baseUrl: getBaseUrl(),
  authCallbackUrl: getAuthCallbackUrl(),
  emailVerifyUrl: getEmailVerifyUrl(),
}

// 环境变量配置验证
interface ConfigValidationResult {
  isValid: boolean
  errors: string[]
  warnings: string[]
}

export function validateConfig(): ConfigValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  // 必需的环境变量
  const requiredEnvVars = [
    'NEXT_PUBLIC_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  ]

  // 服务端必需的环境变量
  const serverRequiredEnvVars = [
    'SUPABASE_SERVICE_ROLE_KEY',
  ]

  // 可选但推荐的环境变量
  const optionalEnvVars = [
    'NEXT_PUBLIC_GOOGLE_CLIENT_ID',
    'NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY',
    'NEXT_PUBLIC_ANALYTICS_ID',
    'NEXT_PUBLIC_SENTRY_DSN',
  ]

  // 检查必需的环境变量
  requiredEnvVars.forEach(envVar => {
    if (!process.env[envVar]) {
      errors.push(`Missing required environment variable: ${envVar}`)
    } else if (process.env[envVar]?.includes('your_') || process.env[envVar]?.includes('_here')) {
      errors.push(`Environment variable ${envVar} contains placeholder value`)
    }
  })

  // 检查服务端必需的环境变量（仅在服务端）
  if (typeof window === 'undefined') {
    serverRequiredEnvVars.forEach(envVar => {
      if (!process.env[envVar]) {
        errors.push(`Missing required server environment variable: ${envVar}`)
      } else if (process.env[envVar]?.includes('your_') || process.env[envVar]?.includes('_here')) {
        errors.push(`Server environment variable ${envVar} contains placeholder value`)
      }
    })

    if (!process.env.TEXT_API_KEY && !process.env.OPENROUTER_API_KEY) {
      errors.push('Missing required server environment variable: TEXT_API_KEY or OPENROUTER_API_KEY')
    }
  }

  // 检查可选环境变量
  optionalEnvVars.forEach(envVar => {
    if (!process.env[envVar] || process.env[envVar]?.trim() === '') {
      warnings.push(`Optional environment variable ${envVar} is not configured`)
    }
  })

  // 验证 Supabase URL 格式 - 更宽松的验证
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (supabaseUrl && !supabaseUrl.startsWith('https://') && !supabaseUrl.includes('supabase')) {
    errors.push('NEXT_PUBLIC_SUPABASE_URL format is invalid (should be https://xxx.supabase.co)')
  }

  // 验证 OpenRouter API Key 格式
  const openrouterKey = process.env.OPENROUTER_API_KEY
  if (openrouterKey && !openrouterKey.startsWith('sk-or-v1-')) {
    errors.push('OPENROUTER_API_KEY format is invalid (should start with sk-or-v1-)')
  }

  // 检查环境特定配置
  const nodeEnv = process.env.NODE_ENV
  if (nodeEnv === 'production') {
    // 生产环境额外检查
    if (!process.env.NEXT_PUBLIC_SENTRY_DSN) {
      warnings.push('NEXT_PUBLIC_SENTRY_DSN not configured for production error tracking')
    }
    if (!process.env.NEXT_PUBLIC_ANALYTICS_ID) {
      warnings.push('NEXT_PUBLIC_ANALYTICS_ID not configured for production analytics')
    }
  }

  const previewIsolation = assessPreviewDatabaseIsolation(process.env)
  if (previewIsolation.status === 'shared_with_production') {
    warnings.push(
      'Preview deployment shares the production Supabase project; configure an isolated Preview Supabase project',
    )
  } else if (previewIsolation.status === 'unverified') {
    warnings.push(
      'Preview deployment Supabase isolation is unverified (set SUPABASE_PRODUCTION_PROJECT_REF or PRODUCTION_SUPABASE_URL)',
    )
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings
  }
}

// 在应用启动时验证配置
export function validateConfigOnStartup() {
  const result = validateConfig()

  if (!result.isValid) {
    console.error('❌ Configuration validation failed:')
    result.errors.forEach(error => console.error(`  - ${error}`))
    // In development, do not throw to allow local UI preview
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Invalid configuration. Please check your environment variables.')
    }
  }

  if (result.warnings.length > 0) {
    console.warn('⚠️ Configuration warnings:')
    result.warnings.forEach(warning => console.warn(`  - ${warning}`))
  }

  console.log('✅ Configuration validation passed or warnings logged')
  return result
}

// 在应用启动时验证配置
if (typeof window === 'undefined') {
  validateConfig()
}
