import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { locales } from '@/i18n/config';
import { getBaseUrl } from '@/lib/config';
import type { ReactNode } from 'react';
import SetLang from '@/components/i18n/set-lang';

type Props = {
  children: ReactNode;
  params: Promise<{ locale: string }>;
};

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const safeLocale = locales.includes(locale as (typeof locales)[number]) ? locale : 'en';
  const t = await getTranslations({ locale: safeLocale, namespace: 'pages.home' });
  const title = `${t('navigation.brandName')} - Family Biography Platform`;
  const description = t('hero.subtitle');

  return {
    metadataBase: new URL(getBaseUrl()),
    title,
    description,
    alternates: {
      canonical: `/${safeLocale}`,
      languages: Object.fromEntries(locales.map((l) => [l, `/${l}`])),
    },
    openGraph: {
      title,
      description,
      url: `/${safeLocale}`,
      siteName: 'Saga',
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: Props) {
  const { locale } = await params;

  // Validate that the incoming `locale` parameter is valid
  if (!locales.includes(locale as (typeof locales)[number])) {
    notFound();
  }

  // 直接根据当前路由参数加载对应语言的文案，避免在开发模式下因 middleware 未参与而回退到默认英文
  const messages = await getMessages({ locale });

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <SetLang />
      <div data-saga-app="saga-web" data-saga-locale={locale}>
        {children}
      </div>
    </NextIntlClientProvider>
  );
}
