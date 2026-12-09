import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';

import { parseDeployTarget } from './cloudflare/deployTarget';
import { workersAssets } from './cloudflare/workersAssets';
import { rootFavicons } from './integrations/rootFavicons';
import { seoGuard } from './integrations/seoGuard';
import { astroLocales, DEFAULT_LOCALE } from './src/i18n/locales';
import { legalLastmod } from './src/lib/sitemapLastmod';
import { canonicalSitemapUrl } from './src/lib/sitemapUrl';

const locales = astroLocales();
// #499: `<lastmod>` of the legal pages from their `updatedAt`; the home pages have no content date.
const lastmod = legalLastmod(new URL('./src/content/legal/', import.meta.url));

// Spec 04 §3.1–§3.2. Canonical and hreflang are always on https://chipin.one; the dev hosts get
// `X-Robots-Tag: noindex` from vercel.json instead.
export default defineConfig({
    site: 'https://chipin.one',
    output: 'static',
    trailingSlash: 'ignore',
    build: {
        format: 'directory',
        // The site CSP has `style-src 'self'`; seoGuard fails on inline styles.
        inlineStylesheets: 'never',
    },
    vite: {
        build: {
            // Astro inlines a small bundled `<script>` (e.g. the landing statistics) into the HTML;
            // the CSP would then need a build-dependent hash. Scripts stay files under `/_astro/`.
            assetsInlineLimit: (file: string) => (/\.m?js$/.test(file) ? false : undefined),
        },
    },
    // The legal texts must render word for word (C2-35): no curly quotes or dashes from `'`/`--`.
    markdown: { smartypants: false },
    i18n: {
        defaultLocale: DEFAULT_LOCALE,
        locales,
        routing: { prefixDefaultLocale: false, redirectToDefaultLocale: false },
    },
    integrations: [
        sitemap({
            i18n: {
                defaultLocale: DEFAULT_LOCALE,
                locales: Object.fromEntries(locales.map(locale => [locale, locale])),
            },
            // Invite pages are noindex (§3.5); 404 is not a page of the site.
            filter: page => !/^https:\/\/chipin\.one\/(?:404\/?$|join\/)/.test(page),
            // Sitemap URLs are the canonical ones: `/privacy`, not `/privacy/`.
            serialize: item => {
                const url = canonicalSitemapUrl(item.url);
                const date = lastmod.get(new URL(url).pathname);

                return {
                    ...item,
                    url,
                    ...(date === undefined ? {} : { lastmod: date }),
                    links: item.links?.map(link => ({
                        ...link,
                        url: canonicalSitemapUrl(link.url),
                    })),
                };
            },
        }),
        // `/favicon.svg`, `/favicon.ico` (issue 859) and `/apple-touch-icon-180x180.png` (issue 1150)
        // at the dist root, linked by BaseLayout; seoGuard checks only HTML and scripts, so the extra
        // files do not affect it.
        rootFavicons(),
        seoGuard({ vercelJson: new URL('./vercel.json', import.meta.url) }),
        // `dist/_headers` and `dist/_redirects` of a Workers deploy build; nothing without
        // CHIPIN_DEPLOY_TARGET, so the Vercel output is unchanged (workers-release-flow.md §3).
        workersAssets(parseDeployTarget(process.env.CHIPIN_DEPLOY_TARGET)),
    ],
});
