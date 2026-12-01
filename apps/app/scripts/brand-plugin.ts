// Spec 05 §6 (05-2b, D23 as amended by D31): the brand marks and colours come from
// `@chipin/tokens`. `favicon.svg` lives in `packages/tokens/assets/` (not in `public/`), so this
// plugin serves it at `/favicon.svg` in dev and emits it to the `dist` root in a build (where the
// Workbox `globPatterns` precache it). `<meta name="theme-color">` is injected from `BRAND_COLORS`
// into the SPA shell `index.html` (spec 05 §6), so the HTML and the Vite config hold no colour
// literal: one per colour scheme, the light and the dark page (#1092).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename } from 'node:path';

import { BRAND_COLORS } from '@chipin/tokens/theme';
import { THEME_INIT_SCRIPT } from '@chipin/tokens/theme-init';
import type { HtmlTagDescriptor, Plugin } from 'vite';

export const FAVICON_FILE = 'favicon.svg';

/** The HTML entry that gets the `<meta name="theme-color">` tags: the SPA shell. */
export const THEME_COLOR_ENTRY = 'index.html';

/** The absolute path of the favicon source in the tokens package. */
export const FAVICON_SOURCE = createRequire(import.meta.url).resolve(
    `@chipin/tokens/assets/${FAVICON_FILE}`,
);

/**
 * The `<meta name="theme-color">` tags of the HTML entries (#1092): the light page and the dark
 * page, each for its `prefers-color-scheme`. The manifest has no `theme_color` (#1132).
 */
export const THEME_COLOR_METAS: HtmlTagDescriptor[] = [
    {
        tag: 'meta',
        attrs: {
            name: 'theme-color',
            media: '(prefers-color-scheme: light)',
            content: BRAND_COLORS.pwaThemeColor,
        },
        injectTo: 'head',
    },
    {
        tag: 'meta',
        attrs: {
            name: 'theme-color',
            media: '(prefers-color-scheme: dark)',
            content: BRAND_COLORS.pwaThemeColorDark,
        },
        injectTo: 'head',
    },
];

export const brandPlugin = (): Plugin => ({
    name: 'chipin-brand',
    configureServer(server) {
        server.middlewares.use((request, response, next) => {
            if (request.url?.split('?')[0] !== `/${FAVICON_FILE}`) {
                next();
                return;
            }
            response.setHeader('Content-Type', 'image/svg+xml');
            response.end(readFileSync(FAVICON_SOURCE));
        });
    },
    generateBundle() {
        this.emitFile({
            type: 'asset',
            fileName: FAVICON_FILE,
            source: readFileSync(FAVICON_SOURCE),
        });
    },
    transformIndexHtml: (_html, { filename }) =>
        basename(filename) === THEME_COLOR_ENTRY ? THEME_COLOR_METAS : [],
});

// Spec 05 §2 (05-3): the anti-FOUC theme script runs as the first element of `<head>` of the SPA
// shell `index.html`, before any CSS or app code, so a dark reload never shows a light frame. The
// script text is inserted as is (Vite serialises string `children` verbatim
// and does not rewrite an inline classic script), so its CSP hash THEME_INIT_SCRIPT_SHA256 matches
// the `script-src` of vercel.json (theme-init.test.ts checks it).
/** The HTML entry that gets the theme script: the SPA shell. */
export const THEME_INIT_ENTRY = 'index.html';

export const THEME_INIT_TAG: HtmlTagDescriptor = {
    tag: 'script',
    children: THEME_INIT_SCRIPT,
    injectTo: 'head-prepend',
};

export const themeInitPlugin = (): Plugin => ({
    name: 'chipin-theme-init',
    transformIndexHtml: {
        // Late (`post`), after Vite's own processing: the tag stays first in `<head>` as long as no
        // hook that runs after it uses `head-prepend` (none does: VitePWA, an `enforce: 'post'` plugin that runs later, does not).
        order: 'post',
        handler: (_html, { filename }) =>
            basename(filename) === THEME_INIT_ENTRY ? [THEME_INIT_TAG] : [],
    },
});
