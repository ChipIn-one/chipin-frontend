import { localizedPath, SUPPORTED_LOCALES, type SupportedLocale } from '../i18n/locales';
import { messages } from '../i18n/ui';

import { TELEGRAM_URL } from './siteLinks';

// #941: the home page JSON-LD (schema.org) for search engines and AI assistants. Only facts the
// landing states: the product is free ("Free · No credit card required"), it is a web app in every
// site locale, its one public profile is the footer's Telegram channel. No Premium offer (not
// public), no FAQPage (the home page shows no FAQ), no ratings or reviews.

/**
 * The brand logo at a stable root path: a 512x512 PNG emitted by integrations/rootFavicons.ts.
 * #499: Google documents a raster logo of at least 112x112 px for Organization markup.
 */
const LOGO_PATH = '/logo.png';

interface Offer {
    '@type': 'Offer';
    price: string;
    priceCurrency: string;
}

interface Organization {
    '@type': 'Organization';
    '@id': string;
    name: string;
    url: string;
    logo: string;
    sameAs: string[];
}

interface WebSite {
    '@type': 'WebSite';
    '@id': string;
    name: string;
    url: string;
    inLanguage: SupportedLocale[];
    publisher: { '@id': string };
}

interface WebApplication {
    '@type': 'WebApplication';
    '@id': string;
    name: string;
    url: string;
    applicationCategory: 'FinanceApplication';
    operatingSystem: 'Web';
    description: string;
    inLanguage: SupportedLocale[];
    offers: Offer;
    publisher: { '@id': string };
}

interface HomeStructuredData {
    '@context': 'https://schema.org';
    '@graph': [Organization, WebSite, WebApplication];
}

/** The JSON-LD of a locale's home page; `site` is the canonical origin (https://chipin.one). */
const homeStructuredData = ({
    locale,
    site,
}: {
    locale: SupportedLocale;
    site: URL;
}): HomeStructuredData => {
    const { meta } = messages(locale);
    const root = new URL('/', site).href;
    const organizationId = `${root}#organization`;

    return {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'Organization',
                '@id': organizationId,
                name: meta.brand,
                url: root,
                logo: new URL(LOGO_PATH, site).href,
                sameAs: [TELEGRAM_URL],
            },
            {
                '@type': 'WebSite',
                '@id': `${root}#website`,
                name: meta.brand,
                url: root,
                inLanguage: [...SUPPORTED_LOCALES],
                publisher: { '@id': organizationId },
            },
            {
                '@type': 'WebApplication',
                '@id': `${root}#webapplication`,
                name: meta.brand,
                url: root,
                applicationCategory: 'FinanceApplication',
                operatingSystem: 'Web',
                description: meta.home.description,
                inLanguage: [...SUPPORTED_LOCALES],
                offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
                publisher: { '@id': organizationId },
            },
        ],
    };
};

interface ListItem {
    '@type': 'ListItem';
    position: number;
    name: string;
    item: string;
}

interface BreadcrumbStructuredData {
    '@context': 'https://schema.org';
    '@type': 'BreadcrumbList';
    itemListElement: ListItem[];
}

/**
 * #147 (KB SITE-041): the JSON-LD of the use cases and comparison pages, only their breadcrumb
 * (home, then the page) as the page shows it. No review, rating or product markup.
 */
const breadcrumbStructuredData = ({
    locale,
    site,
    slug,
    home,
    name,
}: {
    locale: SupportedLocale;
    site: URL;
    slug: string;
    /** The breadcrumb's name of the home page. */
    home: string;
    name: string;
}): BreadcrumbStructuredData => ({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
        {
            '@type': 'ListItem',
            position: 1,
            name: home,
            item: new URL(localizedPath(locale, ''), site).href,
        },
        {
            '@type': 'ListItem',
            position: 2,
            name,
            item: new URL(localizedPath(locale, slug), site).href,
        },
    ],
});

/**
 * JSON for a `<script type="application/ld+json">` body: `<`, `>` and `&` as `\u` escapes, so no
 * text can close the script or open a comment, and U+2028/U+2029, which older parsers reject.
 */
const serializeJsonLd = (data: unknown): string =>
    JSON.stringify(data)
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');

export { breadcrumbStructuredData, homeStructuredData, LOGO_PATH, serializeJsonLd };
export type { BreadcrumbStructuredData, HomeStructuredData };
