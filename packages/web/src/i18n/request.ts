import { getRequestConfig } from 'next-intl/server';
import { locales, defaultLocale } from './config';

// next-intl >= 3.22 expects `requestLocale` and requires returning a `locale` value.
export default getRequestConfig(async ({ requestLocale }) => {
  // Determine the current locale from the request (may be null), fallback to default
  let locale = await requestLocale;
  if (!locale || !locales.includes(locale as any)) {
    locale = defaultLocale;
  }

  // Helper to safely load a JSON namespace for a given locale
  const loadJson = async (loc: string, file: string) => {
    try {
      const mod = await import(`../../public/locales/${loc}/${file}`);
      return mod.default as Record<string, unknown>;
    } catch {
      return {} as Record<string, unknown>;
    }
  };

  const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

  // Recursively merge English defaults first, then overlay target locale.
  const merge = (
    base: Record<string, unknown>,
    overlay: Record<string, unknown>,
  ): Record<string, unknown> => {
    const out: Record<string, unknown> = { ...base };
    for (const [key, value] of Object.entries(overlay)) {
      const existing = out[key];
      if (isPlainObject(existing) && isPlainObject(value)) {
        out[key] = merge(existing, value);
      } else {
        out[key] = value;
      }
    }
    return out;
  };

  return {
    locale,
    messages: {
      // Root-level namespaces from common.json
      ...merge(await loadJson('en', 'common.json'), await loadJson(locale, 'common.json')),

      // Also expose common.json under the explicit "common" namespace so
      // components using useTranslations('common') can resolve keys like
      // common.actions.purchaseMore, common.actions.manage, etc.
      common: merge(await loadJson('en', 'common.json'), await loadJson(locale, 'common.json')),

      // Dedicated namespaces
      pages: merge(await loadJson('en', 'pages.json'), await loadJson(locale, 'pages.json')),
      auth: merge(await loadJson('en', 'auth.json'), await loadJson(locale, 'auth.json')),
      errors: merge(await loadJson('en', 'errors.json'), await loadJson(locale, 'errors.json')),
      ai: merge(await loadJson('en', 'ai.json'), await loadJson(locale, 'ai.json')),
      recording: merge(await loadJson('en', 'recording.json'), await loadJson(locale, 'recording.json')),
      projects: merge(await loadJson('en', 'projects.json'), await loadJson(locale, 'projects.json')),

      // Optional namespaces (loaded if present). Fallback to English when available.
      dashboard: merge(await loadJson('en', 'dashboard.json'), await loadJson(locale, 'dashboard.json')),
      resources: merge(await loadJson('en', 'resources.json'), await loadJson(locale, 'resources.json')),
      wallet: merge(await loadJson('en', 'wallet.json'), await loadJson(locale, 'wallet.json')),
      settings: merge(await loadJson('en', 'settings.json'), await loadJson(locale, 'settings.json')),
      invitations: merge(await loadJson('en', 'invitations.json'), await loadJson(locale, 'invitations.json')),
      subscription: merge(await loadJson('en', 'subscription.json'), await loadJson(locale, 'subscription.json')),
      billing: merge(await loadJson('en', 'billing.json'), await loadJson(locale, 'billing.json')),
      toasts: merge(await loadJson('en', 'toasts.json'), await loadJson(locale, 'toasts.json')),
      
      // Page-specific namespaces
      'purchase-page': merge(await loadJson('en', 'purchase-page.json'), await loadJson(locale, 'purchase-page.json')),
      'project-settings': merge(await loadJson('en', 'project-settings.json'), await loadJson(locale, 'project-settings.json')),
      'create-project': merge(await loadJson('en', 'create-project.json'), await loadJson(locale, 'create-project.json')),
      stories: merge(await loadJson('en', 'stories.json'), await loadJson(locale, 'stories.json')),
      onboarding: merge(await loadJson('en', 'onboarding.json'), await loadJson(locale, 'onboarding.json')),
      profile: merge(await loadJson('en', 'profile.json'), await loadJson(locale, 'profile.json')),
      'notifications-page': merge(await loadJson('en', 'notifications-page.json'), await loadJson(locale, 'notifications-page.json')),
    },
  };
});
