import type { MetadataRoute } from 'next'
import { getBaseUrl } from '@/lib/config'
import { locales } from '@/i18n/config'

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = getBaseUrl()
  const now = new Date()

  const localeHomeEntries: MetadataRoute.Sitemap = locales.flatMap((locale) => [
    {
      url: `${baseUrl}/${locale}`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: locale === 'en' || locale === 'zh-CN' ? 1.0 : 0.8,
    },
    {
      url: `${baseUrl}/${locale}/first-story`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: locale === 'en' || locale === 'zh-CN' ? 0.9 : 0.7,
    },
  ])

  const legalPaths = [
    '/en/privacy-pledge',
    '/en/privacy',
    '/en/terms',
    '/zh-CN/privacy-pledge',
    '/zh-CN/privacy',
    '/zh-CN/terms',
  ]

  const legalEntries: MetadataRoute.Sitemap = legalPaths.map((path) => ({
    url: `${baseUrl}${path}`,
    lastModified: now,
    changeFrequency: 'monthly',
    priority: 0.4,
  }))

  return [...localeHomeEntries, ...legalEntries]
}
